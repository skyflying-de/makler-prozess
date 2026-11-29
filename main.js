// Makler-Prozess – Electron-Hauptprozess
"use strict";
const { app, BrowserWindow, ipcMain, dialog, shell, protocol, net, Menu, safeStorage, Tray, nativeImage } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");
const crypto = require("crypto");
const { pathToFileURL } = require("url");
const AdmZip = require("adm-zip");

const VERSION = require("./package.json").version;
const APPNAME = "MaklerProzess";
app.setName(APPNAME);

protocol.registerSchemesAsPrivileged([{ scheme: "mpfile", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

/* ---------------- Konfiguration ---------------- */
const CFG_DIR = path.join(app.getPath("appData"), APPNAME);
const CFG_FILE = path.join(CFG_DIR, "config.json");
const DEFAULT_DATA = path.join(app.getPath("documents"), "MaklerProzess-Daten");
let cfg = { dataDir: null, backupDir: null, autoBackup: true, keep: 14, lastAutoBackup: null, authMode: "select", mode: "local", cloud: null, deviceId: null, deviceName: null, secrets: {} };

function loadCfg() {
  try { cfg = { ...cfg, ...JSON.parse(fs.readFileSync(CFG_FILE, "utf8")) }; } catch (e) { /* erster Start */ }
  if (!cfg.deviceId) { cfg.deviceId = crypto.randomBytes(6).toString("hex"); cfg.deviceName = os.hostname(); saveCfg(); }
  cfg.secrets = cfg.secrets || {};
}
const publicCfg = () => { const { secrets, ...rest } = cfg; return { ...rest, hasSecrets: Object.keys(secrets || {}) }; };
function saveCfg() {
  fs.mkdirSync(CFG_DIR, { recursive: true });
  fs.writeFileSync(CFG_FILE, JSON.stringify(cfg, null, 2));
}
const dataFile = () => path.join(cfg.dataDir, "daten.json");
const syncFile = () => path.join(cfg.dataDir, "sync-state.json");
const filesDir = () => path.join(cfg.dataDir, "dateien");
const backupDir = () => cfg.backupDir || path.join(cfg.dataDir, "..", "MaklerProzess-Sicherungen");

/* ---------------- Speichern (atomar) ---------------- */
function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, text);
  if (fs.existsSync(file)) { try { fs.copyFileSync(file, file + ".bak"); } catch (e) {} }
  fs.renameSync(tmp, file);
}
function safeRel(rel) {
  const clean = String(rel || "").replace(/[<>:"|?*\u0000-\u001f]/g, "_").replace(/\\/g, "/").split("/").filter(s => s && s !== "." && s !== "..").map(s => s.trim().replace(/[. ]+$/, "")).join("/");
  return clean;
}
function absFromRel(rel) {
  const abs = path.resolve(filesDir(), safeRel(rel));
  if (!abs.startsWith(path.resolve(filesDir()))) throw new Error("Ungültiger Pfad");
  return abs;
}
function uniqueName(dir, name) {
  let base = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_"), ext = path.extname(base), stem = base.slice(0, base.length - ext.length), n = 1, out = base;
  while (fs.existsSync(path.join(dir, out))) out = `${stem} (${++n})${ext}`;
  return out;
}

/* ---------------- Sicherung ---------------- */
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };
function makeBackup(kind = "manuell") {
  if (!cfg.dataDir || !fs.existsSync(dataFile())) throw new Error("Keine Daten zum Sichern vorhanden.");
  const dir = backupDir(); fs.mkdirSync(dir, { recursive: true });
  const zip = new AdmZip();
  zip.addLocalFile(dataFile(), "");
  if (fs.existsSync(syncFile())) zip.addLocalFile(syncFile(), "");
  if (fs.existsSync(filesDir())) zip.addLocalFolder(filesDir(), "dateien");
  zip.addFile("sicherung.json", Buffer.from(JSON.stringify({ app: APPNAME, version: VERSION, created: new Date().toISOString(), kind, host: os.hostname(), user: os.userInfo().username, dataDir: cfg.dataDir }, null, 2)));
  const file = path.join(dir, `MaklerProzess_Sicherung_${stamp()}_${kind}.zip`);
  zip.writeZip(file);
  if (kind === "auto") pruneAuto();
  return { file, size: fs.statSync(file).size };
}
function listBackups() {
  const dir = backupDir(); if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => /^MaklerProzess_Sicherung_.*\.zip$/i.test(f)).map(f => { const st = fs.statSync(path.join(dir, f)); return { name: f, file: path.join(dir, f), size: st.size, time: st.mtimeMs, kind: /_auto\.zip$/i.test(f) ? "auto" : /_vor-restore\.zip$/i.test(f) ? "vor Wiederherstellung" : "manuell" }; }).sort((a, b) => b.time - a.time);
}
function pruneAuto() {
  const autos = listBackups().filter(b => b.kind === "auto");
  autos.slice(cfg.keep || 14).forEach(b => { try { fs.unlinkSync(b.file); } catch (e) {} });
}
function restoreBackup(file) {
  const zip = new AdmZip(file);
  const meta = zip.getEntry("sicherung.json"), data = zip.getEntry("daten.json");
  if (!meta || !data) throw new Error("Diese Datei ist keine gültige Sicherung von Makler-Prozess.");
  JSON.parse(zip.readAsText(data)); // Plausibilitätsprüfung
  let safety = null;
  if (fs.existsSync(dataFile())) safety = makeBackup("vor-restore").file;
  const tmp = path.join(cfg.dataDir, ".restore_tmp"); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
  zip.extractAllTo(tmp, true);
  fs.rmSync(filesDir(), { recursive: true, force: true });
  if (fs.existsSync(path.join(tmp, "dateien"))) fs.renameSync(path.join(tmp, "dateien"), filesDir());
  writeAtomic(dataFile(), fs.readFileSync(path.join(tmp, "daten.json"), "utf8"));
  // Sync-Zustand wird bei Wiederherstellung bewusst NICHT übernommen: der wiederhergestellte Stand
  // wird im Cloud-Modus als neue Änderung erkannt (siehe App) – alter Sync-Zustand bleibt erhalten.
  fs.rmSync(tmp, { recursive: true, force: true });
  return { safety, meta: JSON.parse(zip.readAsText(meta)) };
}
function autoBackupIfDue() {
  const today = new Date().toISOString().slice(0, 10);
  if (!cfg.autoBackup || !cfg.dataDir || !fs.existsSync(dataFile()) || cfg.lastAutoBackup === today) return null;
  try { const r = makeBackup("auto"); cfg.lastAutoBackup = today; saveCfg(); return r; } catch (e) { return { error: e.message }; }
}
function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
  }
}

/* ---------------- Fenster ---------------- */
let win, autoInfo = null;
function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 880, minWidth: 1024, minHeight: 680, title: `Makler-Prozess ${VERSION}`, backgroundColor: "#f3f4f6",
    icon: path.join(__dirname, "ui", "icon.png"), show: false, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, spellcheck: true }
  });
  win.once("ready-to-show", () => { win.maximize(); win.show(); });
  win.loadFile(path.join(__dirname, "ui", "index.html"));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^(https?|mailto):/.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.on("close", e => {
    if (win._forceClose) return;
    if (!TB.quitting && TB.mine.length && tray) { // laufende Zeit: im Infobereich weiterlaufen
      e.preventDefault(); win.hide(); TB.hidden = true;
      if (!TB.balloon && tray.displayBalloon) { try { tray.displayBalloon({ title: "Makler-Prozess läuft weiter", content: "Die Zeiterfassung läuft im Infobereich weiter. Beenden über das Uhr-Symbol → Beenden.", iconType: "info" }); } catch (x) {} TB.balloon = true; }
      return;
    }
    e.preventDefault();
    win.webContents.send("before-close");
    setTimeout(() => { win._forceClose = true; win.close(); }, 700);
  });
}

if (!app.requestSingleInstanceLock()) { app.quit(); }
app.on("second-instance", () => showWin());
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  loadCfg();
  if (cfg.dataDir && fs.existsSync(dataFile())) autoInfo = autoBackupIfDue();
  protocol.handle("mpfile", req => {
    try {
      const u = new URL(req.url); const rel = decodeURIComponent(u.pathname.replace(/^\//, ""));
      return net.fetch(pathToFileURL(absFromRel(rel)).toString());
    } catch (e) { return new Response("not found", { status: 404 }); }
  });
  createWindow();
  createTray();
});
app.on("window-all-closed", () => app.quit());
app.on("before-quit", () => { TB.quitting = true; }); // Beenden (Tray, Abmelden, Herunterfahren) schließt wirklich

/* ---------------- Taskleiste & Infobereich (Zeiterfassung) ---------------- */
let tray = null;
const TB = { mine: [], all: 0, at: Date.now(), quitting: false, hidden: false, balloon: false, tooltip: "", menu: [], overlay: null, thumbar: [] };
function bmp(size, fn) { // kleine Symbole ohne Bilddateien zeichnen (BGRA)
  const b = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const c = fn(x + .5, y + .5, size); if (!c) continue; const i = (y * size + x) * 4; b[i] = c[2]; b[i + 1] = c[1]; b[i + 2] = c[0]; b[i + 3] = c[3] === undefined ? 255 : c[3]; }
  return nativeImage.createFromBitmap(b, { width: size, height: size });
}
const ICONS = {};
function icons() {
  if (ICONS.ok) return ICONS;
  const dot = col => bmp(16, (x, y, s) => { const d = Math.hypot(x - 8, y - 8); return d < 6.2 ? col : d < 7.6 ? [255, 255, 255] : null; });
  ICONS.run = dot([31, 157, 85]); ICONS.pause = dot([230, 150, 20]);
  const W = [255, 255, 255];
  ICONS.tPause = bmp(16, x => (x > 3.5 && x < 6.5) || (x > 9.5 && x < 12.5) ? W : null);
  ICONS.tPlay = bmp(16, (x, y) => x > 4 && x < 13 && Math.abs(y - 8) < (13 - x) * 0.55 ? W : null);
  ICONS.tStop = bmp(16, (x, y) => x > 3.5 && x < 12.5 && y > 3.5 && y < 12.5 ? W : null);
  ICONS.ok = true; return ICONS;
}
const hmm = ms => { const m = Math.floor(ms / 60000); return Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0"); };
function showWin() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); TB.hidden = false; }
const runCmd = (cmd, id) => { showWin(); if (win) win.webContents.send("run-cmd", { cmd, id }); };
function createTray() {
  try {
    const img = nativeImage.createFromPath(path.join(__dirname, "ui", "icon.png")).resize({ width: process.platform === "win32" ? 16 : 22 });
    tray = new Tray(img); tray.on("click", showWin); tray.on("double-click", showWin);
  } catch (e) { tray = null; }
  updateTaskbar();
}
function updateTaskbar() {
  const el = Date.now() - TB.at, cur = TB.mine.map(m => ({ ...m, ms: m.paused ? m.ms : m.ms + el }));
  const f = cur[0];
  TB.tooltip = f ? `Makler-Prozess – ${f.paused ? "⏸" : "▶"} ${hmm(f.ms)} ${f.title} · ${f.sub}${cur.length > 1 ? ` (+${cur.length - 1})` : ""}` : "Makler-Prozess – keine Aktion aktiv";
  const items = [];
  cur.slice(0, 3).forEach(m => {
    items.push({ label: `${m.paused ? "⏸" : "▶"} ${hmm(m.ms)}  ${m.title} · ${m.sub}`, enabled: false });
    items.push(m.paused ? { label: "    Fortsetzen", click: () => runCmd("resume", m.id) } : { label: "    Pause", click: () => runCmd("pause", m.id) });
    items.push({ label: "    Stopp …", click: () => runCmd("stop", m.id) });
  });
  if (!cur.length) items.push({ label: "Keine Aktion aktiv", enabled: false });
  items.push({ type: "separator" }, { label: "Aktion erfassen …", click: () => runCmd("quick") }, { label: "Makler-Prozess öffnen", click: showWin }, { type: "separator" },
    { label: "Beenden", click: () => { TB.quitting = true; if (win) { showWin(); win.close(); } else app.quit(); } });
  TB.menu = items.map(i => i.label || "—"); TB.items = items;
  TB.overlay = f ? (cur.some(m => !m.paused) ? "läuft" : "pausiert") : null;
  TB.thumbar = f ? [f.paused ? "Fortsetzen" : "Pause", "Stopp"] : [];
  if (tray) { try { tray.setToolTip(TB.tooltip); tray.setContextMenu(Menu.buildFromTemplate(items)); } catch (e) {} }
  if (win && process.platform === "win32") {
    try {
      const I = icons();
      win.setOverlayIcon(f ? (TB.overlay === "läuft" ? I.run : I.pause) : null, TB.overlay || "");
      win.setThumbarButtons(f ? [f.paused ? { tooltip: "Fortsetzen", icon: I.tPlay, click: () => runCmd("resume", f.id) } : { tooltip: "Pause", icon: I.tPause, click: () => runCmd("pause", f.id) },
        { tooltip: "Stopp", icon: I.tStop, click: () => runCmd("stop", f.id) }] : []);
    } catch (e) {}
  }
}
ipcMain.on("runState", (ev, st) => { TB.mine = (st && st.items) || []; TB.all = (st && st.all) || 0; TB.at = Date.now(); updateTaskbar(); });
setInterval(() => { if (TB.mine.length) updateTaskbar(); }, 30000);
global.__mpTaskbar = () => ({ tooltip: TB.tooltip, menu: TB.menu, overlay: TB.overlay, thumbar: TB.thumbar, hidden: TB.hidden, tray: !!tray, visible: win ? win.isVisible() : false });
global.__mpTrayClick = idx => { const it = TB.items[idx]; if (it && it.click) { it.click(); return true; } return false; }; // nur für Tests

/* ---------------- IPC ---------------- */
const h = (name, fn) => ipcMain.handle(name, async (ev, ...a) => { try { return { ok: true, data: await fn(...a) }; } catch (e) { return { ok: false, error: e.message }; } });

h("load", () => {
  let db = null;
  if (cfg.dataDir && fs.existsSync(dataFile())) {
    try { db = JSON.parse(fs.readFileSync(dataFile(), "utf8")); }
    catch (e) { const bak = dataFile() + ".bak"; if (fs.existsSync(bak)) db = JSON.parse(fs.readFileSync(bak, "utf8")); else throw new Error("Datendatei beschädigt: " + e.message); }
  }
  const r = { db, cfg: { ...publicCfg(), backupDirEff: cfg.dataDir ? backupDir() : null, defaultData: DEFAULT_DATA }, version: VERSION, autoBackup: autoInfo, platform: process.platform, user: os.userInfo().username, host: os.hostname() };
  autoInfo = null; return r;
});
h("save", text => { if (!cfg.dataDir) throw new Error("Kein Datenordner gewählt."); writeAtomic(dataFile(), text); return true; });
h("setup", ({ dataDir }) => {
  fs.mkdirSync(dataDir, { recursive: true }); fs.mkdirSync(path.join(dataDir, "dateien"), { recursive: true });
  cfg.dataDir = dataDir; saveCfg();
  return { exists: fs.existsSync(dataFile()), backupDir: backupDir() };
});
h("pickFolder", async (title, def) => {
  const r = await dialog.showOpenDialog(win, { title, defaultPath: def || app.getPath("documents"), properties: ["openDirectory", "createDirectory"] });
  return r.canceled ? null : r.filePaths[0];
});
h("checkFolder", dir => {
  const res = { exists: fs.existsSync(dir), hasData: fs.existsSync(path.join(dir, "daten.json")), writable: false };
  try { fs.mkdirSync(dir, { recursive: true }); const t = path.join(dir, ".schreibtest"); fs.writeFileSync(t, "ok"); fs.unlinkSync(t); res.writable = true; } catch (e) { res.error = e.message; }
  return res;
});
h("moveData", ({ target, mode }) => {
  // mode: "copy" = Daten mitnehmen, "use" = dort vorhandene Daten verwenden
  if (!fs.existsSync(target)) fs.mkdirSync(target, { recursive: true });
  if (mode === "copy") {
    if (fs.existsSync(path.join(target, "daten.json"))) throw new Error("Im Zielordner liegen bereits Daten. Bitte „Dort vorhandene Daten verwenden“ wählen oder einen leeren Ordner.");
    makeBackup("vor-umzug");
    fs.copyFileSync(dataFile(), path.join(target, "daten.json"));
    if (fs.existsSync(syncFile())) fs.copyFileSync(syncFile(), path.join(target, "sync-state.json"));
    if (fs.existsSync(filesDir())) copyDir(filesDir(), path.join(target, "dateien"));
  } else if (!fs.existsSync(path.join(target, "daten.json"))) throw new Error("Im gewählten Ordner wurden keine Daten gefunden.");
  cfg.dataDir = target; saveCfg(); return { dataDir: target };
});
h("setCfg", patch => { delete patch.secrets; Object.assign(cfg, patch); saveCfg(); return { ...publicCfg(), backupDirEff: backupDir(), defaultData: DEFAULT_DATA }; });
h("backup", () => makeBackup("manuell"));
h("listBackups", () => listBackups());
h("restore", async file => {
  if (!file) { const r = await dialog.showOpenDialog(win, { title: "Sicherung wählen", defaultPath: backupDir(), filters: [{ name: "Sicherung", extensions: ["zip"] }], properties: ["openFile"] }); if (r.canceled) return null; file = r.filePaths[0]; }
  return restoreBackup(file);
});
h("openPath", rel => { const p = rel === "@data" ? cfg.dataDir : rel === "@backup" ? backupDir() : rel === "@cloud" && cfg.cloud && cfg.cloud.provider === "folder" ? fdRoot(cfg.cloud.root) : absFromRel(rel); fs.mkdirSync(fs.existsSync(p) && fs.statSync(p).isFile() ? path.dirname(p) : p, { recursive: true }); return shell.openPath(p); });
h("showItem", rel => shell.showItemInFolder(absFromRel(rel)));
h("importFiles", ({ paths, rel }) => {
  const dir = absFromRel(rel); fs.mkdirSync(dir, { recursive: true });
  return paths.map(p => { const n = uniqueName(dir, path.basename(p)); fs.copyFileSync(p, path.join(dir, n)); return { n, p: safeRel(rel + "/" + n) }; });
});
h("writeImage", ({ dataURL, rel, name }) => {
  const m = /^data:image\/(\w+);base64,(.*)$/.exec(dataURL || ""); if (!m) throw new Error("Bilddaten ungültig");
  const dir = absFromRel(rel); fs.mkdirSync(dir, { recursive: true });
  const n = uniqueName(dir, (name || crypto.randomBytes(5).toString("hex")) + "." + (m[1] === "jpeg" ? "jpg" : m[1]));
  fs.writeFileSync(path.join(dir, n), Buffer.from(m[2], "base64")); return safeRel(rel + "/" + n);
});
h("deleteFile", rel => { const p = absFromRel(rel); if (fs.existsSync(p)) fs.unlinkSync(p); return true; });
h("pdf", async ({ name, rel, open }) => {
  const buf = await win.webContents.printToPDF({ pageSize: "A4", printBackground: true, margins: { marginType: "custom", top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 } });
  let file;
  if (rel) { const dir = absFromRel(rel); fs.mkdirSync(dir, { recursive: true }); file = path.join(dir, uniqueName(dir, name)); }
  else { const r = await dialog.showSaveDialog(win, { title: "PDF speichern", defaultPath: path.join(app.getPath("documents"), name), filters: [{ name: "PDF", extensions: ["pdf"] }] }); if (r.canceled) return null; file = r.filePath; }
  fs.writeFileSync(file, buf); if (open) shell.openPath(file);
  return { file, rel: rel ? safeRel(rel + "/" + path.basename(file)) : null };
});
// fertiges PDF (z. B. Übergabeprotokoll aus der PDF-Engine) speichern: in den Ablageordner oder per Speichern-Dialog
h("pdfBytes", async ({ name, rel, open, b64 }) => {
  const buf = Buffer.from(b64 || "", "base64"); let file;
  if (rel) { const dir = absFromRel(rel); fs.mkdirSync(dir, { recursive: true }); file = path.join(dir, uniqueName(dir, name)); }
  else { const r = await dialog.showSaveDialog(win, { title: "PDF speichern", defaultPath: path.join(app.getPath("documents"), name), filters: [{ name: "PDF", extensions: ["pdf"] }] }); if (r.canceled) return null; file = r.filePath; }
  fs.writeFileSync(file, buf); if (open) shell.openPath(file);
  return { file, rel: rel ? safeRel(rel + "/" + path.basename(file)) : null };
});
h("print", () => new Promise(res => win.webContents.print({ printBackground: true }, (ok, err) => res({ ok, err }))));
h("saveText", async ({ name, text }) => {
  const r = await dialog.showSaveDialog(win, { title: "Speichern", defaultPath: path.join(app.getPath("documents"), name), filters: [{ name: "JSON", extensions: ["json"] }] });
  if (r.canceled) return null; fs.writeFileSync(r.filePath, text); return r.filePath;
});
h("mail", ({ to, subject, body, attachRel }) => {
  shell.openExternal(`mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`);
  if (attachRel) shell.showItemInFolder(absFromRel(attachRel));
  return true;
});
h("hash", text => crypto.createHash("sha256").update(String(text)).digest("hex"));
h("openManual", () => { const f = path.join(__dirname, "Anleitung.html"); if (!fs.existsSync(f)) throw new Error("Anleitung nicht gefunden"); return shell.openPath(f); });

/* ---------------- Cloud-Sync: Netzwerk, Geheimnisse, Dateien, Zustand ---------------- */
h("http", async ({ method, url, headers, bodyB64 }) => {
  let res;
  try {
    res = await net.fetch(url, { method, headers: headers || {}, body: bodyB64 ? Buffer.from(bodyB64, "base64") : undefined, redirect: "follow", bypassCustomProtocolHandlers: true });
  } catch (e) { const err = new Error("Keine Verbindung: " + e.message); throw err; }
  const buf = Buffer.from(await res.arrayBuffer());
  const hdr = {}; res.headers.forEach((v, k) => { hdr[k.toLowerCase()] = v; });
  return { status: res.status, headers: hdr, b64: buf.toString("base64") };
});
const enc = v => safeStorage.isEncryptionAvailable() ? "s:" + safeStorage.encryptString(String(v)).toString("base64") : "p:" + Buffer.from(String(v)).toString("base64");
const dec = v => !v ? null : v.startsWith("s:") ? safeStorage.decryptString(Buffer.from(v.slice(2), "base64")) : Buffer.from(v.slice(2), "base64").toString();
h("secretSet", ({ name, value }) => { if (value === null || value === undefined) delete cfg.secrets[name]; else cfg.secrets[name] = enc(value); saveCfg(); return true; });
h("secretGet", name => { try { return dec(cfg.secrets[name]); } catch (e) { return null; } });
h("secretClear", () => { cfg.secrets = {}; saveCfg(); return true; });
h("fileStat", rel => { try { const st = fs.statSync(absFromRel(rel)); return { size: st.size, mtime: st.mtimeMs }; } catch (e) { return null; } });
h("readB64", rel => fs.readFileSync(absFromRel(rel)).toString("base64"));
h("writeB64", ({ rel, b64 }) => { const p = absFromRel(rel); fs.mkdirSync(path.dirname(p), { recursive: true }); const tmp = p + ".dl"; fs.writeFileSync(tmp, Buffer.from(b64, "base64")); fs.renameSync(tmp, p); return true; });
h("loadSync", () => { try { return fs.existsSync(syncFile()) ? fs.readFileSync(syncFile(), "utf8") : null; } catch (e) { return null; } });
h("saveSync", text => { writeAtomic(syncFile(), text); return true; });
h("dropSync", () => { if (fs.existsSync(syncFile())) fs.renameSync(syncFile(), syncFile().replace(/\.json$/, `_alt_${stamp()}.json`)); return true; });
h("openExternal", url => { if (/^https:\/\//.test(url)) shell.openExternal(url); return true; });
h("deviceInfo", () => ({ id: cfg.deviceId, name: cfg.deviceName || os.hostname(), platform: "Windows", host: os.hostname(), version: VERSION }));
h("openDoc", name => { const f = path.join(__dirname, path.basename(String(name))); if (!fs.existsSync(f)) throw new Error("Datei nicht gefunden: " + name); return shell.openPath(f); });

/* ---------------- Ordner-Modus (OneDrive-Client, NAS …): Dateizugriff im gewählten Ordner ---------------- */
const fdRoot = root => { if (!root || !path.isAbsolute(String(root))) throw new Error("Ordner ungültig"); return path.resolve(String(root)); };
const fdAbs = (root, rel) => {
  const r = fdRoot(root), a = path.resolve(r, String(rel || "").replace(/\\/g, "/"));
  if (a !== r && !a.startsWith(r + path.sep)) throw new Error("Pfad außerhalb des Ordners");
  return a;
};
const fdSkip = n => n.startsWith(".") || /\.(tmp|partial|crdownload|dl)$/i.test(n) || /^~\$/.test(n);
h("fdSuggest", () => {
  const out = [], seen = new Set();
  for (const [k, l] of [["OneDriveCommercial", "OneDrive (Firma)"], ["OneDriveConsumer", "OneDrive (privat)"], ["OneDrive", "OneDrive"]]) {
    const p = process.env[k]; if (p && fs.existsSync(p) && !seen.has(path.resolve(p))) { seen.add(path.resolve(p)); out.push({ label: l, path: path.join(p, "MaklerProzess") }); }
  }
  return out;
});
h("fdPick", async def => {
  const r = await dialog.showOpenDialog(win, { title: "Gemeinsamen Ordner wählen", defaultPath: def || app.getPath("home"), properties: ["openDirectory", "createDirectory"] });
  return r.canceled ? null : { root: r.filePaths[0], label: r.filePaths[0] };
});
/* Netzlaufwerk/NAS-Freigabe außer Reichweite: Zugriffe laufen nicht-blockierend und mit Zeitgrenze.
 * Nach einem Ausfall wird der Ordner 30 Sek. gar nicht angefasst – hängende SMB-Zugriffe würden sonst
 * den Datei-Thread-Pool belegen und auch das Speichern der eigenen Daten bremsen. */
const fsp = fs.promises;
const FD_TIMEOUT = +process.env.MP_FD_TIMEOUT || 8000, FD_PAUSE = +process.env.MP_FD_PAUSE || 30000;
// nur für Tests: hängendes Netzlaufwerk nachstellen (solange die genannte Datei existiert, antwortet der Ordner nicht)
const fdTestHang = () => process.env.MP_TEST_FD_HANG && fs.existsSync(process.env.MP_TEST_FD_HANG) ? 60000 : 0;
const fdTime = (p, what) => new Promise((res, rej) => {
  const t = setTimeout(() => rej(Object.assign(new Error("Ordner nicht erreichbar – keine Antwort (" + what + ")"), { code: "ETIMEDOUT" })), FD_TIMEOUT);
  p.then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); });
});
const FDR = { root: null, ok: 0, down: 0, probe: null };
function fdReach(r, force) {
  if (FDR.root !== r || force) { FDR.root = r; FDR.ok = 0; FDR.down = 0; }
  const now = Date.now();
  if (FDR.down && now - FDR.down < FD_PAUSE) return Promise.reject(new Error("Ordner nicht erreichbar: " + r));
  if (FDR.ok && now - FDR.ok < 5000) return Promise.resolve();
  if (!FDR.probe) FDR.probe = fdTime((async () => {
    const hang = fdTestHang(); if (hang) await new Promise(x => setTimeout(x, hang));
    const st = await fsp.stat(r); if (!st.isDirectory()) throw new Error("kein Ordner");
  })(), "Prüfung").then(() => { FDR.ok = Date.now(); FDR.down = 0; }, e => { FDR.down = Date.now(); FDR.ok = 0; throw new Error("Ordner nicht erreichbar: " + r + (e.code === "ETIMEDOUT" ? " (keine Antwort)" : "")); })
    .finally(() => { FDR.probe = null; });
  return FDR.probe;
}
// Unterordner anlegen, aber nie den Ordner selbst: fehlt er (Laufwerk getrennt, Ordner verschoben), gilt er als nicht erreichbar
async function fdMkdirs(r, dir) {
  const parts = path.relative(r, dir).split(path.sep).filter(Boolean); let cur = r;
  for (const p of parts) { cur = path.join(cur, p); try { await fsp.mkdir(cur); } catch (e) { if (e.code === "EEXIST") continue; if (e.code === "ENOENT") { FDR.down = Date.now(); FDR.ok = 0; throw new Error("Ordner nicht erreichbar: " + r); } throw e; } }
}
const fdExists = p => fsp.stat(p).then(() => true, e => { if (e.code === "ENOENT") return false; throw e; });
// Umbenennen mit Wiederholung: unter Windows halten OneDrive oder der Virenscanner die Zieldatei manchmal kurz offen
const fdRename = async (tmp, dst) => {
  for (let i = 0; ; i++) {
    try { await fsp.rename(tmp, dst); return true; }
    catch (e) { if (i >= 5 || !/EPERM|EACCES|EBUSY/.test(e.code || "")) throw e; await new Promise(r => setTimeout(r, 100 * (i + 1))); }
  }
};
async function fdRun({ op, root, rel, b64 }) {
  const r = fdRoot(root);
  if (op === "test") { // ausdrückliche Prüfung im Assistenten: Sperre aufheben, Ordner ggf. anlegen, Schreibtest
    FDR.root = r; FDR.down = 0; FDR.ok = 0;
    if (!(await fdExists(r))) { if (!(await fdExists(path.dirname(r)))) throw new Error("Ordner nicht erreichbar: " + r); await fsp.mkdir(r, { recursive: true }); }
    const probe = path.join(r, `.mp-test-${process.pid}-${Date.now()}`); await fsp.writeFile(probe, "ok"); await fsp.unlink(probe); return true;
  }
  await fdReach(r);
  const a = fdAbs(r, rel);
  if (op === "list") {
    let ents; try { ents = await fsp.readdir(a, { withFileTypes: true }); } catch (e) { if (e.code === "ENOENT") return []; throw e; }
    return Promise.all(ents.filter(e => !fdSkip(e.name)).map(async e => { let size = 0; if (!e.isDirectory()) { try { size = (await fsp.stat(path.join(a, e.name))).size; } catch (x) {} } return { name: e.name, dir: e.isDirectory(), size }; }));
  }
  if (op === "read") { try { return (await fsp.readFile(a)).toString("base64"); } catch (e) { if (e.code === "ENOENT") return null; throw e; } }
  if (op === "write") {
    await fdMkdirs(r, path.dirname(a));
    const tmp = path.join(path.dirname(a), `.${path.basename(a)}.${crypto.randomBytes(4).toString("hex")}.tmp`);
    try {
      const fh = await fsp.open(tmp, "w"); try { await fh.writeFile(Buffer.from(b64 || "", "base64")); await fh.sync(); } finally { await fh.close(); }
      return await fdRename(tmp, a);
    } catch (e) { fsp.rm(tmp, { force: true }).catch(() => {}); throw e; }
  }
  if (op === "del") { await fsp.rm(a, { force: true }); return true; }
  if (op === "mkdir") { await fdMkdirs(r, a); return true; }
  throw new Error("Unbekannte Ordner-Aktion");
}
h("fd", o => fdTime(fdRun(o), o.op).catch(e => { if (e.code === "ETIMEDOUT") { FDR.down = Date.now(); FDR.ok = 0; } throw e; }));
// Ordner beobachten: fremde Änderungen sofort melden (eigene Dateien und Zwischendateien ignorieren)
let fdWatcher = null, fdTimer = null, fdWatchRoot = null;
h("fdWatch", async root => {
  if (root && fdWatcher && fdWatchRoot === root) return true; // läuft schon
  try { if (fdWatcher) fdWatcher.close(); } catch (e) {}
  fdWatchRoot = root || null;
  fdWatcher = null; if (!root) return false;
  const r = fdRoot(root); try { await fdReach(r); } catch (e) { fdWatchRoot = null; return false; }
  try {
    fdWatcher = fs.watch(r, { recursive: true }, (ev, file) => {
      const f = String(file || "").replace(/\\/g, "/"), base = f.split("/").pop();
      if (!f || fdSkip(base) || (cfg.deviceId && (f.includes("/" + cfg.deviceId + "/") || f.startsWith("devices/" + cfg.deviceId)))) return;
      clearTimeout(fdTimer); fdTimer = setTimeout(() => { if (win && !win.isDestroyed()) win.webContents.send("fd-change", f); }, 1500);
    });
    fdWatcher.on("error", () => { try { fdWatcher.close(); } catch (e) {} fdWatcher = null; fdWatchRoot = null; });
    return true;
  } catch (e) { return false; }
});
