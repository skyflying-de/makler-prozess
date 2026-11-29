// End-to-End-Test 2.7: neues Übergabeprotokoll (nur Mängel je Raum) und PDF-Engine.
// Prüft Erfassung, Übernahme, Unterschrift, Ablage, PDF-Text (keine überlagerten Wörter, keine zerschnittenen Mängel),
// Altprotokolle im neuen PDF, Browser-/Tablet-App und Mischbetrieb mit einem Gerät auf 2.6.0.
// Aufruf: node tools/build-web.js --test && xvfb-run -a node test/proto2.e2e.js <scratch> [<pfad-zur-2.6.0-app>]
const { _electron: electron, chromium } = require("playwright");
const fs = require("fs"), path = require("path"), { spawn, execFileSync } = require("child_process");
const APP = path.join(__dirname, ".."), SCR = process.argv[2] || "/tmp/mp-proto2", OLD = process.argv[3] || "";
const SHOTS = path.join(SCR, "shots"), ROOT = path.join(SCR, "nas", "MaklerProzess"), PW = "Buero-Passwort-2026";
const UA = "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
let fails = 0, checks = 0; const procs = [];
const ok = (c, m) => { checks++; if (c) console.log("  ✓ " + m); else { fails++; console.log("  ✗ " + m); } };
async function launch(name, app = APP) {
  const HOME = path.join(SCR, "home-" + name); fs.mkdirSync(path.join(HOME, "Documents"), { recursive: true });
  const a = await electron.launch({ executablePath: path.join(APP, "node_modules/electron/dist/electron"), args: ["--no-sandbox", app], env: { ...process.env, HOME } });
  const w = await a.firstWindow(), errs = [], X = { app: a, w, errs, prompt: "" };
  w.on("pageerror", e => errs.push(e.message)); w.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  w.on("dialog", d => d.type() === "prompt" ? d.accept(X.prompt) : d.accept());
  await w.setViewportSize({ width: 1366, height: 860 }); await w.waitForTimeout(900); return X;
}
async function demo(X) {
  const w = X.w; await w.click("[data-a=next]"); await w.waitForTimeout(300); await w.click("[data-s=demo]"); await w.click("[data-a=next]"); await w.waitForTimeout(200);
  await w.fill("[name=wn]", "Sandra Lugt"); await w.fill("[name=ws]", "SL"); await w.click("[data-a=next]"); await w.waitForTimeout(1200); await w.keyboard.press("Escape");
}
const shot = (X, n) => X.w.screenshot({ path: path.join(SHOTS, n + ".png") });
async function waitSync(X, t = 30000) { const t0 = Date.now(); let q = 0; while (Date.now() - t0 < t) { const s = await X.w.evaluate(() => ({ r: SY.running || SY.again, s: SY.status })); if (!s.r && s.s !== "läuft") { if (++q >= 4) return s.s; } else q = 0; await X.w.waitForTimeout(250); } return "timeout"; }
const syncNow = async X => { await waitSync(X); await X.w.evaluate(() => cloudSync("test")); return waitSync(X); };
// PDF-Prüfungen mit poppler: Text je Seite und Wort-Rahmen
const pdfPages = f => { const n = +/Pages:\s+(\d+)/.exec(execFileSync("pdfinfo", [f]).toString())[1]; return Array.from({ length: n }, (_, k) => execFileSync("pdftotext", ["-f", String(k + 1), "-l", String(k + 1), "-layout", f, "-"]).toString()); };
function overlaps(f) { // Wörter derselben Zeile, die sich horizontal überdecken
  const xml = execFileSync("pdftotext", ["-bbox", f, "-"]).toString(), out = [];
  xml.split("<page").slice(1).forEach((pg, pi) => {
    const ws = [...pg.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)].map(m => ({ x0: +m[1], y0: +m[2], x1: +m[3], y1: +m[4], t: m[5] }));
    for (let i = 0; i < ws.length; i++) for (let j = i + 1; j < ws.length; j++) {
      const a = ws[i], b = ws[j], vy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0), vx = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      if (vy > 0.5 * Math.min(a.y1 - a.y0, b.y1 - b.y0) && vx > 0.6) out.push(`S.${pi + 1}: „${a.t}“/„${b.t}“`);
    }
  });
  return out;
}
const norm = s => s.replace(/\s+/g, " ");

(async () => {
  fs.rmSync(SCR, { recursive: true, force: true }); fs.mkdirSync(SHOTS, { recursive: true }); fs.mkdirSync(ROOT, { recursive: true });
  const photo = path.join(SCR, "foto.jpg");
  { const b = await chromium.launch(), pg = await b.newPage(); await pg.setViewportSize({ width: 640, height: 480 }); await pg.setContent('<body style="margin:0;background:linear-gradient(135deg,#a86,#468);height:100vh;display:grid;place-items:center;font:48px Arial;color:#fff">Testfoto</body>'); await pg.screenshot({ path: photo, type: "jpeg" }); await b.close(); }

  console.log("1) Vorbereitung: Demo-Büro, Zimmerschlüssel am Objekt");
  const A = await launch("pc"); await demo(A); const w = A.w;
  const O = await w.evaluate(() => { const b = DB.protocols[0], c = caseBy(b.caseId), o = objBy(c.objectId), H = hoEnsure(o); H.rooms.find(r => /Kinder|Schlaf/.test(r.name)).key = "1"; save(); return { oid: o.id, cid: c.id, base: b.no, baseDefs: hoDefects(b).length, room: H.rooms.find(r => r.key).name }; });
  ok(O.baseDefs === 2, `Altprotokoll ${O.base} mit 2 Mängeln als Basis vorhanden`);

  console.log("2) Neues Protokoll aus dem Objekt anlegen (Übernahme: 1 Mangel übernehmen, 1 behoben)");
  await w.evaluate(oid => { OTAB = "uebergabe"; go("objekt", oid); }, O.oid);
  await w.click("button:has-text('Neues Protokoll')"); await w.waitForTimeout(200);
  await w.click(".hodlg [data-k=Auszug]"); await w.click(".hodlg [data-x=next]"); await w.waitForTimeout(200);
  await w.locator(".hodlg .hodef").nth(0).locator("[data-v=take]").click(); await w.locator(".hodlg .hodef").nth(1).locator("[data-v=fixed]").click();
  await w.click(".hodlg [data-x=ok]"); await w.waitForTimeout(700);
  const P = await w.evaluate(() => { const p = pById(CAP.pid); return { id: p.id, fmt: p.fmt, kind: p.kind, rooms: p2Rooms(p).map(r => r.name), taken: p2Rooms(p).reduce((a, r) => a + r.defects.length, 0), fixed: p2Rooms(p).reduce((a, r) => a + (r.fixed || []).length, 0), areas: p2Rooms(p).filter(r => r.area).map(r => r.name), secs: p.sections.map(s => s.type).join(","), keyed: p2Rooms(p).filter(r => r.key.s === "ja").map(r => r.name) }; });
  ok(P.fmt === 2 && P.kind === "Auszug", "neues Format (Mängel-Protokoll), Art Auszug");
  ok(P.taken === 1 && P.fixed === 1, "Übernahme: 1 Mangel übernommen, 1 als behoben vermerkt");
  ok(P.secs === "rooms,meters,keys" && P.areas.length >= 1, `nur Räume/Zähler/Schlüssel; Bereich(e) als Raum: ${P.areas.join(", ")}`);
  ok(P.keyed.includes(O.room), `Zimmerschlüssel aus dem Objekt vorbelegt (${O.room})`);
  ok(!(await w.locator("#cap").innerText()).includes("Energieausweis"), "kein Energieausweis in der Erfassung");

  console.log("3) Allgemeines: Uhrzeit, Anwesende, neue Anschrift");
  await w.fill("#cap [data-p2=time]", "16:00"); await w.locator("#cap [data-p2=time]").dispatchEvent("change");
  const chips = await w.locator("#cap .p2chip:not(.add)").count(); ok(chips >= 3, `Anwesende vorbelegt (${chips})`);
  await w.locator("#cap .p2chip:not(.add)").first().click(); await w.waitForTimeout(100);
  ok(await w.evaluate(() => pById(CAP.pid).head.present[0].on === false), "Antippen: Person nicht anwesend");
  await w.locator("#cap .p2chip:not(.add)").first().click(); await w.waitForTimeout(100);
  await w.click("#cap .p2chip.add"); await w.fill(".ov [name=n]", "Peter Nachbar"); await w.selectOption(".ov [name=r]", "Zeuge"); await w.click(".ov [data-x=ok]"); await w.waitForTimeout(200);
  await w.fill("#cap [data-p2=street]", "Bahnhofstraße 12"); await w.locator("#cap [data-p2=street]").dispatchEvent("change");
  await w.fill("#cap [data-p2=city]", "84130 Dingolfing"); await w.locator("#cap [data-p2=city]").dispatchEvent("change"); await w.waitForTimeout(150);
  const H = await w.evaluate(cid => { const p = pById(CAP.pid); return { t: p.head.time, n: p.head.present.length, a: p.head.newAddr, cf: caseBy(cid).data.f_newaddr }; }, O.cid);
  ok(H.t === "16:00" && H.n === chips + 1, "Uhrzeit und weitere Person gespeichert");
  ok(H.a.street === "Bahnhofstraße 12" && H.cf === "Bahnhofstraße 12, 84130 Dingolfing", "neue Anschrift im Protokoll und beim Mieter im Fall gespeichert");
  await shot(A, "a0_cap_allgemeines");

  console.log("4) Raum: Zimmerschlüssel, Mängel 1, 2, 3 mit Fotos, Vereinbarung, „geprüft – keine Mängel“");
  const k1 = await w.evaluate(() => capPages(pById(CAP.pid)).findIndex(x => x.t === "room" && x.r.name === "Küche")); await w.evaluate(k => capGo(k), k1); await w.waitForTimeout(150);
  await w.click("#cap .p2key .z:has-text('Ja')"); await w.waitForTimeout(100);
  ok(await w.locator("#cap [data-p2^='kn:']").inputValue() === "1", "Zimmerschlüssel „Ja“ → Anzahl 1");
  for (const t of ["Scharnier Terrassentür, Farbe abgeplatzt", "Speisekammer: Rollogurt lose", "Fliese hinter Herd gesprungen"]) {
    await w.click("#cap button:has-text('Mangel')"); await w.waitForTimeout(150);
    ok(await w.evaluate(() => document.activeElement && /^dt:/.test(document.activeElement.dataset.p2 || "")), `„+ Mangel“ öffnet Eingabe (Fokus)`);
    await w.keyboard.type(t); await w.locator("#cap .capttl h2").click(); await w.waitForTimeout(120);
  }
  await w.locator("#cap .p2def").nth(0).locator("input[type=file]").setInputFiles(photo); await w.waitForTimeout(500);
  await w.locator("#cap .p2def").nth(1).locator("input[type=file]").setInputFiles([photo, photo]); await w.waitForTimeout(700);
  const nums = await w.locator("#cap .p2n").allInnerTexts();
  ok(nums.join() === "1,2,3", "Mängel durchnummeriert 1, 2, 3");
  await w.locator("#cap .p2def").nth(2).locator("button[aria-label^='Mangel']").click(); await w.waitForTimeout(150);
  ok((await w.locator("#cap .p2n").allInnerTexts()).join() === "1,2", "Mangel 3 gelöscht → Nummern 1, 2");
  await w.fill("#cap [data-p2^='agr:']", "Vermieter tauscht Rollogurt bis 15.12.2026."); await w.locator("#cap [data-p2^='agr:']").dispatchEvent("change");
  const K = await w.evaluate(() => { const r = p2Rooms(pById(CAP.pid)).find(x => x.name === "Küche"); return { n: r.defects.length, ph: r.defects.map(d => d.photos.length).join(","), agr: r.agr, key: r.key.s }; });
  ok(K.n === 2 && K.ph === "1,2" && K.agr.startsWith("Vermieter") && K.key === "ja", "Küche: 2 Mängel mit 1 bzw. 2 Fotos, Vereinbarung, Schlüssel");
  await shot(A, "a1_cap_raum_maengel");
  const k2 = await w.evaluate(() => capPages(pById(CAP.pid)).findIndex(x => x.t === "room" && x.r.name === "Flur")); await w.evaluate(k => capGo(k), k2); await w.waitForTimeout(150);
  await shot(A, "a2_cap_raum_offen");
  await w.click("#cap button:has-text('Raum geprüft')"); await w.waitForTimeout(150);
  ok(await w.locator("#cap .p2ok").count() === 1, "„Raum geprüft – keine Mängel“ gesetzt (grüner Hinweis)");
  await shot(A, "a3_cap_raum_ok");
  await w.click("#cap button:has-text('Mangel')"); await w.waitForTimeout(150);
  ok(await w.evaluate(() => !p2Rooms(pById(CAP.pid)).find(x => x.name === "Flur").checked), "„+ Mangel“ hebt den Haken auf");
  await w.locator("#cap .p2def button[aria-label^='Mangel']").click(); await w.click("#cap button:has-text('Raum geprüft')"); await w.waitForTimeout(150);
  // übrige Räume: abwechselnd geprüft / ein Mangel
  await w.evaluate(() => { const p = pById(CAP.pid); p2Rooms(p).forEach((r, k) => { if (r.name === "Küche" || r.name === "Flur" || r.defects.length) return; if (k % 2) r.checked = true; else r.defects.push({ id: uid(), text: `Wand neben Tür in ${r.name} verschmutzt`, photos: [] }); }); save(); drawCap(); });

  console.log("5) Zähler: nicht vorhanden, Stand, weiterer Zähler");
  const mk = await w.evaluate(() => capPages(pById(CAP.pid)).findIndex(x => x.t === "meters")); await w.evaluate(k => capGo(k), mk); await w.waitForTimeout(150);
  await w.locator("#cap .ci").nth(3).locator(".z:has-text('nicht vorhanden')").click(); await w.waitForTimeout(100);
  await w.locator("#cap [data-p2^='mst:']").first().fill("18.950,4 kWh"); await w.locator("#cap [data-p2^='mst:']").first().dispatchEvent("change");
  await w.click("#cap button:has-text('Zähler hinzufügen')"); await w.fill(".ov [name=n]", "Strom Wärmepumpe"); await w.click(".ov [data-x=ok]"); await w.waitForTimeout(150);
  const M = await w.evaluate(() => { const s = p2Sec(pById(CAP.pid), "meters"); return { na: s.items.filter(i => (s.values[i.id] || {}).na).length, st: (s.values[s.items[0].id] || {}).stand, last: s.items[s.items.length - 1].label }; });
  ok(M.na === 1 && M.st === "18.950,4 kWh" && M.last === "Strom Wärmepumpe", "Zähler: 1× nicht vorhanden, Stand erfasst, neuer Zähler");
  await shot(A, "a4_cap_zaehler");

  console.log("6) Schlüssel: alles änderbar, Summe, fehlende Schlüssel mit Wiedervorlage");
  const kk = await w.evaluate(() => capPages(pById(CAP.pid)).findIndex(x => x.t === "keys")); await w.evaluate(k => capGo(k), kk); await w.waitForTimeout(150);
  await w.locator("#cap .p2keys tr").nth(1).locator("button[aria-label=mehr]").click(); await w.waitForTimeout(100);
  await w.locator("#cap [data-p2^='kv:']").nth(1).fill("5"); await w.locator("#cap [data-p2^='kv:']").nth(1).dispatchEvent("change"); await w.waitForTimeout(150);
  await w.locator("#cap .p2keys tr").nth(3).locator(".z:has-text('Nein')").click(); await w.waitForTimeout(100);
  await w.click("#cap button:has-text('Schlüssel / Zubehör')"); await w.fill(".ov [name=n]", "Garagentor-Sender"); await w.click(".ov [data-x=ok]"); await w.waitForTimeout(150);
  await w.fill("#cap [data-p2='x:missing']", "1 Briefkastenschlüssel"); await w.locator("#cap [data-p2='x:missing']").dispatchEvent("change");
  await w.fill("#cap [data-p2='x:missingBy']", "2026-12-15"); await w.locator("#cap [data-p2='x:missingBy']").dispatchEvent("change"); await w.waitForTimeout(150);
  const KS = await w.evaluate(() => { const p = pById(CAP.pid); return { tot: p2KeysTotal(p), shown: +document.querySelector(".p2keysum b").innerText, rk: document.querySelectorAll("#cap .p2rk").length, last: p2Sec(p, "keys").items.slice(-1)[0].label }; });
  ok(KS.tot === KS.shown && KS.rk >= 2, `Summe ${KS.tot} angezeigt, Zimmerschlüssel aus den Räumen (${KS.rk}) in der Liste`);
  ok(KS.last === "Garagentor-Sender", "Schlüssel hinzugefügt");
  const rkn = await w.locator("#cap .p2rk [data-p2^='kn:']").first().getAttribute("data-p2");
  await w.fill(`#cap [data-p2='${rkn}']`, "2"); await w.locator(`#cap [data-p2='${rkn}']`).dispatchEvent("change"); await w.waitForTimeout(150);
  ok(await w.evaluate(id => p2Rooms(pById(CAP.pid)).find(r => r.id === id).key.n, rkn.split(":")[1]) === "2", "Zimmerschlüssel hier geändert → gilt auch im Raum");
  await shot(A, "a5_cap_schluessel");

  console.log("7) Abschluss: Zustand automatisch/überschreibbar, Zusatzfelder, weitere Unterschrift, Vorschau");
  await w.evaluate(() => capGo(999)); await w.waitForTimeout(150);
  ok(await w.locator("#cap .z.on:has-text('dokumentierte Mängel')").count() === 1, "Allgemeiner Zustand automatisch: dokumentierte Mängel");
  await w.click("#cap .z:has-text('keine erkennbaren Mängel')"); await w.waitForTimeout(100);
  ok(/weicht von den erfassten Mängeln ab/.test(await w.locator("#cap").innerText()), "überschrieben → Hinweis auf Abweichung");
  await w.click("#cap a:has-text('wieder automatisch')"); await w.waitForTimeout(100);
  for (const [k, v] of [["x:notes", "Wohnung besenrein übergeben."], ["x:reno", "2024, komplett gestrichen"], ["x:attach", "Grundriss"], ["x:other", "Rauchwarnmelder geprüft."]]) { await w.fill(`#cap [data-p2='${k}']`, v); await w.locator(`#cap [data-p2='${k}']`).dispatchEvent("change"); }
  await w.click("#cap .capbtn:has-text('Unterschrift')"); await w.fill(".ov [name=n]", "Petra Zeugin"); await w.click(".ov [data-x=ok]"); await w.waitForTimeout(200);
  const sl = await w.locator("#cap .p2sig").allInnerTexts();
  ok(sl.some(x => /Vermieter/.test(x)) && sl.some(x => /Mieter/.test(x)) && sl.some(x => /Makler/.test(x)) && sl.some(x => /Petra Zeugin/.test(x)), `Unterschriften: Vermieter, Mieter, Makler + weitere (${sl.length})`);
  ok(/Fotos angefertigt[\s\S]*Ja/.test(await w.locator("#cap").innerText()), "„Fotos angefertigt: Ja“ automatisch");
  await shot(A, "a6_cap_abschluss");
  await w.click("#cap button:has-text('Druckvorschau')"); await w.waitForSelector(".ppov canvas.pppage", { timeout: 20000 });
  const pv = await w.locator(".ppov canvas.pppage").count(); ok(pv >= 2, `Vorschau zeigt ${pv} PDF-Seiten`);
  await shot(A, "a7_vorschau"); await w.click(".ppov [data-x=cl]");

  console.log("8) Unterschrift digital, Ablage, Objektdaten, Wiedervorlage");
  await w.click("#cap button:has-text('Fertig')"); await w.waitForTimeout(200);
  await w.click(".ov .choice [data-m=digital]"); await w.waitForTimeout(300);
  const pads = await w.locator(".ov canvas[data-pad]").count();
  ok(pads === sl.length, `Unterschriftsfelder für alle Parteien (${pads})`);
  await shot(A, "a8_unterschrift");
  for (let i = 0; i < pads; i++) { const b = await w.locator(`.ov canvas[data-pad="${i}"]`).boundingBox(); await w.mouse.move(b.x + 20, b.y + 60); await w.mouse.down(); for (let k = 0; k < 8; k++) await w.mouse.move(b.x + 30 + k * 25, b.y + 40 + (k % 2) * 40); await w.mouse.up(); }
  await w.check(".ov [name=ack]"); await w.click(".ov [data-x=ok]"); await w.waitForTimeout(2500);
  if (await w.locator(".ov [data-x=no]").count()) { await w.click(".ov [data-x=no]"); await w.waitForTimeout(800); }
  const S8 = await w.evaluate(pid => { const p = pById(pid); return { st: p.status, sigs: p.sigs.length, pdf: p.pdf && p.pdf.p, wv: DB.tasks.find(t => t.id === p.extra.wvTask) }; }, P.id);
  ok(S8.st === "signed" && S8.sigs === pads, "unterschrieben, alle Unterschriften gespeichert");
  ok(S8.wv && S8.wv.kind === "wv" && /Schlüssel nachreichen/.test(S8.wv.title) && new Date(S8.wv.due).getDate() === 15, "Wiedervorlage „Schlüssel nachreichen“ zum 15.12. angelegt");
  const diffTxt = await w.locator(".ov .hodiff").innerText().catch(() => "");
  ok(/Letzte Renovierung/.test(diffTxt) && !/Neuer Raum „Einbauküche/.test(diffTxt), "nach Unterschrift: letzte Renovierung zur Übernahme ins Objekt, Bereiche nicht als neue Räume");
  if (await w.locator(".ov [data-x=ok]").count()) { await w.click(".ov [data-x=ok]"); await w.waitForTimeout(300); }
  ok(await w.evaluate(oid => hoEnsure(objBy(oid)).reno, O.oid) === "2024, komplett gestrichen", "letzte Renovierung am Objekt gespeichert (Vorbelegung fürs nächste Protokoll)");
  const dataDir = await w.evaluate(() => ENV.cfg.dataDir), pdfFile = path.join(dataDir, "dateien", S8.pdf || "x");
  ok(fs.existsSync(pdfFile), "unterschriebenes PDF im Fall abgelegt");

  console.log("9) PDF-Inhalt: echter Text, keine Überlagerungen");
  const pages = pdfPages(pdfFile), all = norm(pages.join(" "));
  for (const t of ["Wohnungsübergabeprotokoll – Auszug", "16:00 Uhr", "Neue Anschrift", "Bahnhofstraße 12, 84130 Dingolfing", "Allgemeiner Zustand bei der Übergabe", "Scharnier Terrassentür, Farbe abgeplatzt", "Keine Mängel festgestellt.", "Behoben seit", "Zimmerschlüssel: Ja", "Insgesamt übergebene Schlüssel", "1 Briefkastenschlüssel", "Nachreichung bis 15.12.2026", "Letzte Renovierung", "Fotos angefertigt", "Dieses Protokoll dokumentiert", "Petra Zeugin", "Fotoanhang", "Küche · Mangel 2", `Seite 1 von ${pages.length}`, "Nicht vorhanden"])
    ok(all.includes(t), `PDF enthält „${t}“`);
  ok(!/Energieausweis/i.test(all), "PDF ohne Energieausweis");
  const ov1 = overlaps(pdfFile); ok(ov1.length === 0, "keine überlagerten Wörter im PDF" + (ov1.length ? ": " + ov1.slice(0, 4).join(", ") : ""));
  ok(pages.filter(p => /Unterschriften/.test(p)).length === 1 && pages.some(p => /Unterschriften/.test(p) && /Makler/.test(p) && /Petra Zeugin/.test(p)), "Unterschriftenblock vollständig auf einer Seite");

  console.log("10) Seitenumbruch: viele lange Mängel – keiner wird zerschnitten");
  const big = await w.evaluate(async c => {
    const p = makeProtocol(DB.settings, caseBy(c), "Einzug", DB.ui.user, {}); DB.protocols.push(p);
    const txt = []; p2Rooms(p).forEach((r, k) => { for (let j = 0; j < 6; j++) { const t = `M${k}x${j} Abplatzung am Fensterrahmen links unten mit Wasserfleck daneben, Silikonfuge gerissen und Tapete angelöst, bitte vor Einzug prüfen und Termin vereinbaren`; txt.push(t.split(" ")[0]); r.defects.push({ id: uid(), text: t, photos: j % 2 ? [demoPhoto("Mangel " + j, "#775544")] : [] }); } r.agr = "Vereinbarung: " + "Arbeiten durch den Vermieter bis Ende des Monats; Mieter gewährt Zugang. ".repeat(3); });
    return { b64: ppB64(await ppPdf(p)), ids: txt };
  }, O.cid);
  const bigF = path.join(SCR, "viele_maengel.pdf"); fs.writeFileSync(bigF, Buffer.from(big.b64, "base64"));
  const bp = pdfPages(bigF).map(norm), whole = big.ids.filter(id => { const pg = bp.find(t => t.includes(id + " ")); return pg && /bitte vor Einzug prüfen und Termin vereinbaren/.test(pg.slice(pg.indexOf(id + " "), pg.indexOf(id + " ") + 400)); });
  ok(bp.length >= 4, `langes Protokoll: ${bp.length} Seiten`);
  ok(whole.length === big.ids.length, `alle ${big.ids.length} Mängel stehen vollständig auf je einer Seite` + (whole.length !== big.ids.length ? ` (zerschnitten: ${big.ids.filter(x => !whole.includes(x)).slice(0, 3).join(", ")})` : ""));
  const ov2 = overlaps(bigF); ok(ov2.length === 0, "auch hier keine überlagerten Wörter" + (ov2.length ? ": " + ov2.slice(0, 4).join(", ") : ""));
  ok(bp.every((t, k) => t.includes(`Seite ${k + 1} von ${bp.length}`)), "Fußzeile „Seite x von y“ auf jeder Seite");

  console.log("11) Bisheriges Protokoll im neuen PDF-Satz");
  const oldF = path.join(SCR, "altprotokoll.pdf");
  fs.writeFileSync(oldF, Buffer.from(await w.evaluate(async () => ppB64(await ppPdf(DB.protocols[0]))), "base64"));
  const op = norm(pdfPages(oldF).join(" "));
  ok(/Prüfpunkt/.test(op) && /Mängelübersicht/.test(op) && /Kratzer Parkett/.test(op), "Altprotokoll: Prüfpunkt-Tabellen und Mängelübersicht wie bisher");
  ok(overlaps(oldF).length === 0, "Altprotokoll ohne überlagerte Wörter");
  await w.evaluate(() => { PSEL = DB.protocols[0].id; TAB = "proto"; go("fall", DB.protocols[0].caseId); });
  await w.click("main button:has-text('Protokoll drucken')"); await w.waitForSelector(".ppov canvas.pppage", { timeout: 20000 }); await w.click(".ppov [data-x=cl]");
  ok(true, "Druck-Knopf am Altprotokoll öffnet die neue Vorschau");

  console.log("12) Ansicht am Fall (Reiter Übergabeprotokoll)");
  await w.evaluate(pid => { PSEL = pid; TAB = "proto"; go("fall", pById(pid).caseId); }, P.id); await w.waitForTimeout(200);
  const fv = await w.locator("main").innerText();
  ok(/Kopfdaten/.test(fv) && /Bahnhofstraße 12/.test(fv) && /Scharnier Terrassentür/.test(fv) && /insgesamt/.test(fv), "Fall: Kopfdaten, neue Anschrift, Mängel je Raum, Schlüssel");
  await shot(A, "a9_fall_protokoll");
  await w.evaluate(oid => { OTAB = "uebergabe"; go("objekt", oid); }, O.oid); await w.waitForTimeout(150);
  ok(/Mängel/.test(await w.locator("main").innerText()), "Objekt-Übergabe-Verlauf zeigt das neue Protokoll mit Mängeln");

  console.log("13) Browser-/Tablet-App: Erfassung und PDF");
  const st = spawn(process.execPath, [path.join(__dirname, "static.js"), path.join(APP, "www"), "1903"]); procs.push(st); await new Promise(r => st.stdout.on("data", r));
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true, userAgent: UA, serviceWorkers: "block" });
  const T = { w: await ctx.newPage(), errs: [] }; T.w.on("pageerror", e => T.errs.push(e.message)); T.w.on("dialog", d => d.accept());
  await T.w.goto("http://127.0.0.1:1903/"); await T.w.waitForTimeout(700); await T.w.click("[data-a=demo]"); await T.w.waitForTimeout(1200); await T.w.click(".login [data-u]");
  for (let r = 0; r < 2; r++) { for (const k of "1234") await T.w.click(`.login [data-k="${k}"]`); await T.w.click('.login [data-k="OK"]'); } await T.w.waitForTimeout(500);
  const tp = await T.w.evaluate(async () => { const b = DB.protocols[0], c = caseBy(b.caseId), p = makeProtocol(DB.settings, c, "Einzug", DB.ui.user, {}); DB.protocols.push(p); const r = p2Rooms(p)[1]; r.defects.push({ id: uid(), text: "Tablet: Kratzer an der Tür", photos: [demoPhoto("Tür", "#558")] }); save(); openCapture(p.id); capGo(2); return { fmt: p.fmt, n: (await ppPdf(p)).length, ui: !!document.querySelector("#cap .p2def") }; });
  ok(tp.fmt === 2 && tp.ui, "Tablet: neues Protokoll, Raumseite mit Mängelliste");
  ok(tp.n > 5000, `Tablet: PDF aus echtem Text erzeugt (${Math.round(tp.n / 1024)} KB)`);
  await T.w.screenshot({ path: path.join(SHOTS, "b0_tablet_raum.png") });
  await T.w.setViewportSize({ width: 800, height: 1280 }); await T.w.evaluate(() => drawCap()); await T.w.waitForTimeout(200); await T.w.screenshot({ path: path.join(SHOTS, "b1_tablet_hoch.png") });
  ok(T.errs.length === 0, "Tablet ohne Skriptfehler" + (T.errs.length ? ": " + T.errs.join(" | ") : ""));
  await br.close();

  console.log("13b) Grenzfälle aus der Gegenprüfung");
  const gf = await w.evaluate(async c => {
    const D = DB.settings.design, oldFoot = D.footer; D.footer = "Zeile eins der Fußzeile\nZeile zwei\nZeile drei\nZeile vier\nZeile fünf mit sehr langem Text, der früher über den Rand lief und jetzt gekürzt werden muss, damit nichts überlappt";
    const p = makeProtocol(DB.settings, caseBy(c), "Einzug", DB.ui.user, {}); DB.protocols.push(p);
    const r = p2Rooms(p); r[0].defects.push({ id: uid(), text: "Viele Fotos am Fenster", photos: Array.from({ length: 12 }, (_, k) => demoPhoto("F" + k, "#557799")) });
    r[1].agr = ("Sehr lange Vereinbarung über Renovierungsarbeiten im Bad, Austausch der Armaturen und Neuverfugung. ").repeat(70) + "ENDE-LANGTEXT";
    r[2].defects.push({ id: uid(), text: ("Langer Mangeltext ohne Ende ").repeat(160) + "ENDE-MANGEL", photos: [demoPhoto("L", "#aa5555")] });
    p.head.present = [{ name: "Łukasz Dvořák", role: "Mieter", on: true }, { name: "Şahin Öztürk 😀", role: "Mieter", on: true }];
    p.extra.other = "Ende → Übergabe ✓";
    const ks = p2Sec(p, "keys"), kid = ks.items[0].id; p2Set(p, "kv:" + kid, "0"); const okN = ks.values[kid].ok; p2Set(p, "kv:" + kid, "3"); const okJ = ks.values[kid].ok;
    // Altprotokoll mit Anmerkungen und vielen Fotos je Prüfpunkt
    const old = JSON.parse(JSON.stringify(DB.protocols[0])); old.id = uid(); old.no = "UP-ALT-NOTES"; const rs = old.sections.find(s => s.type === "rooms");
    rs.rooms[0].notes = [{ id: uid(), type: "defect", text: "Anmerkung als weiterer Mangel", photos: [] }, { id: uid(), type: "note", text: "Nur eine Anmerkung", photos: [] }];
    rs.rooms[1].values[rs.items[0].id] = { z: "Mängel", note: "drei Fotos", photos: [demoPhoto("a", "#333"), demoPhoto("b", "#666"), demoPhoto("c", "#999"), demoPhoto("d", "#444")] };
    DB.protocols.push(old);
    const a = ppB64(await ppPdf(p)), b = ppB64(await ppPdf(old)); DB.protocols = DB.protocols.filter(x => x !== old); D.footer = oldFoot; save();
    return { a, b, okN, okJ };
  }, O.cid);
  const gA = path.join(SCR, "grenzfaelle.pdf"), gB = path.join(SCR, "alt_mit_anmerkungen.pdf"); fs.writeFileSync(gA, Buffer.from(gf.a, "base64")); fs.writeFileSync(gB, Buffer.from(gf.b, "base64"));
  const gp = pdfPages(gA), gt = norm(gp.join(" "));
  ok(gt.includes("ENDE-LANGTEXT") && gt.includes("ENDE-MANGEL"), "Texte länger als eine Seite laufen vollständig über mehrere Seiten");
  ok(/weitere Fotos/.test(gt), "Mangel mit 12 Fotos: 4 Miniaturen + Hinweis auf weitere Fotos");
  ok(gt.includes("Lukasz Dvorák") && gt.includes("Sahin Öztürk") && !gt.includes("??"), "Namen mit Sonderzeichen lesbar (Łukasz Dvořák → Lukasz Dvorák), Emoji entfernt");
  ok(gt.includes("Ende -> Übergabe"), "Pfeil wird zu „->“");
  ok(gp.every(t => (t.match(/Art \/ Bezeichnung/g) || []).length <= 1 && (t.match(/Zählerart/g) || []).length <= 1), "kein doppelter Tabellenkopf nach Seitenumbruch");
  ok(gp.every(t => /Zeile eins der Fußzeile/.test(t) && /Seite \d+ von/.test(t)), "5-zeilige Fußzeile auf jeder Seite");
  const ovG = overlaps(gA); ok(ovG.length === 0, "Grenzfälle ohne überlagerte Wörter" + (ovG.length ? ": " + ovG.slice(0, 4).join(", ") : ""));
  ok(gf.okN === "nein" && gf.okJ === "ja", "Schlüssel: 0 → „Nein“, danach 3 → „Ja“");
  const gbt = norm(pdfPages(gB).join(" ")); ok(gbt.includes("Anmerkung als weiterer Mangel") && gbt.includes("Nur eine Anmerkung"), "Altprotokoll mit Anmerkungen druckbar");
  const ovB = overlaps(gB); ok(ovB.length === 0, "Altprotokoll mit 4 Fotos je Prüfpunkt ohne Überlagerung" + (ovB.length ? ": " + ovB.slice(0, 4).join(", ") : ""));
  await w.evaluate(() => { SETTAB = "design"; go("einstellungen"); }); await w.waitForTimeout(600);
  ok(A.errs.length === 0, "Design-Vorschau (Einstellungen) ohne Fehler" + (A.errs.length ? ": " + A.errs.slice(0, 2).join(" | ") : ""));

  console.log("14) Mischbetrieb: PC 2.7.0 ⇄ Gerät 2.6.0 über gemeinsamen Ordner");
  if (OLD && fs.existsSync(OLD)) {
    await w.evaluate(async r => { const cloud = { provider: "folder", root: r, label: r }, prov = await syProvider(cloud); await prov.test(); await syCreateOffice(prov, "Buero-Passwort-2026", () => {}); ENV.cfg = { ...ENV.cfg, ...await api.setCfg({ mode: "cloud", cloud, deviceName: "PC 2.7" }) }; SY.on = false; await cloudBoot(); }, ROOT);
    await waitSync(A);
    const B = await launch("alt", OLD);
    await B.w.click("[data-a=join]"); await B.w.waitForTimeout(300); await B.w.click(".wiz [data-p=folder]"); await B.w.click(".wiz [data-a=next]"); await B.w.waitForTimeout(300);
    await B.w.fill(".wiz [name=fdroot]", ROOT); await B.w.click(".wiz [data-a=next]"); await B.w.waitForSelector(".wiz [name=secret]", { timeout: 15000 });
    await B.w.fill(".wiz [name=secret]", PW); await B.w.fill(".wiz [name=dev]", "Tablet alt"); await B.w.click(".wiz [data-a=next]");
    await B.w.waitForSelector(".wiz [data-a=done]", { timeout: 60000 }); await B.w.click(".wiz [data-a=done]"); await B.w.waitForTimeout(1500);
    if (await B.w.locator(".ov .utiles [data-u]").count()) { await B.w.click(".ov .utiles [data-u=u1]"); await B.w.waitForTimeout(300); }
    ok(await B.w.evaluate(() => ENV.version) === "2.6.0", "zweites Gerät läuft mit 2.6.0");
    const draft = await w.evaluate(c => { const p = makeProtocol(DB.settings, caseBy(c), "Einzug", DB.ui.user, {}); DB.protocols.push(p); p2Rooms(p)[0].defects.push({ id: uid(), text: "Mischbetrieb-Mangel", photos: [] }); save(); return p.id; }, O.cid);
    await A.w.waitForTimeout(500); await syncNow(A); await syncNow(B);
    const bv = await B.w.evaluate(pid => { const p = DB.protocols.find(x => x.id === pid); if (!p) return null; PSEL = pid; TAB = "proto"; go("fall", p.caseId); openCapture(pid); capGo(1); capGo(99); closeCap(); return { fmt: p.fmt, defs: p.sections.find(s => s.type === "rooms").rooms[0].defects.length }; }, draft);
    ok(bv && bv.fmt === 2 && bv.defs === 1, "2.6.0 empfängt das neue Protokoll, Daten bleiben unverändert erhalten");
    const bdoc = await B.w.evaluate(pid => { const p = DB.protocols.find(x => x.id === pid); return { html: String(buildProtoDoc(p)), defs: protoStats(p).def }; }, draft);
    ok(/Mischbetrieb-Mangel/.test(bdoc.html) && bdoc.defs >= 1, "2.6.0 zeigt und druckt die Mängel des neuen Protokolls (über Anmerkungen)");
    ok(B.errs.length === 0, "2.6.0 öffnet Ansicht und Erfassung ohne Skriptfehler" + (B.errs.length ? ": " + B.errs.slice(0, 2).join(" | ") : ""));
    await B.w.evaluate(pid => { const p = DB.protocols.find(x => x.id === pid), ms = p.sections.find(s => s.type === "meters"); ms.values[ms.items[0].id] = { ...(ms.values[ms.items[0].id] || {}), stand: "4711 vom alten Gerät" }; save(); }, draft);
    await B.w.waitForTimeout(400); await syncNow(B); await syncNow(A);
    const av = await w.evaluate(pid => { const p = pById(pid), ms = p2Sec(p, "meters"); return { st: ms.values[ms.items[0].id].stand, fmt: p.fmt, defs: p2Defs(p) }; }, draft);
    ok(av.st === "4711 vom alten Gerät" && av.fmt === 2 && av.defs === 1, "Zählerstand vom 2.6.0-Gerät kommt an, Mängel bleiben erhalten");
    // nach der Unterschrift: Änderungen anderer Geräte an Kopf/Abschluss werden nicht übernommen
    await w.evaluate(pid => { const p = pById(pid); p.extra.notes = "unterschriebener Stand"; p.status = "signed"; p.signedAt = Date.now(); cloudLock(p.id); save(); }, draft);
    await A.w.waitForTimeout(400); await syncNow(A); await syncNow(B);
    await B.w.evaluate(pid => { const p = DB.protocols.find(x => x.id === pid); p.extra.notes = "nachträglich geändert"; p.head.time = "23:59"; save(); }, draft);
    await B.w.waitForTimeout(400); await syncNow(B); await syncNow(A);
    const lk = await w.evaluate(pid => { const p = pById(pid); return p.extra.notes + "|" + p.head.time; }, draft);
    ok(lk.startsWith("unterschriebener Stand|") && !lk.endsWith("23:59"), "unterschriebenes Protokoll: Kopf/Abschluss gegen spätere Änderungen gesperrt");
    await B.app.close();
  } else console.log("  (kein Pfad zu 2.6.0 – Mischbetrieb übersprungen)");

  ok(A.errs.length === 0, "PC ohne Konsolenfehler" + (A.errs.length ? ": " + A.errs.slice(0, 3).join(" | ") : ""));
  await A.app.close(); procs.forEach(p => p.kill());
  console.log(`\n${checks - fails}/${checks} Prüfungen bestanden`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ABBRUCH", e); procs.forEach(p => p.kill()); process.exit(2); });
