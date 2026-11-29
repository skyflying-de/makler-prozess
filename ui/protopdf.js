/* Makler-Prozess 2.7 – Protokoll-PDF aus echtem Text (jsPDF), identisch auf PC, Tablet und in der Browser-App.
 * Aufbau: Bausteine (Kopf, Tabellen, Mängelzeilen, Unterschriften, Fotos) werden vermessen und seitenweise gesetzt.
 * Regeln: Kein Baustein (Mangel samt Fotos, Tabellenzeile, Foto mit Unterschrift, Unterschriftenblock) wird getrennt,
 * Überschriften bleiben beim ersten Eintrag, Tabellenköpfe werden auf Folgeseiten wiederholt, Fußzeile „Seite x von y“.
 * Ausgabe: PDF-Bytes (jsPDF) und Vorschau (Canvas) aus denselben Zeichenbefehlen. Wird nach app.js geladen. */
"use strict";

const PP = { W: 210, H: 297, L: 15, R: 15, T: 14, B: 22 };
PP.CW = PP.W - PP.L - PP.R;
const PPMM = 0.3528; // pt → mm
let PPLIB = null, PPM = null, PPMISS = 0;
async function ppLib() {
  if (!window.jspdf) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "vendor/jspdf.umd.min.js"; s.onload = res; s.onerror = () => rej(new Error("PDF-Baustein fehlt (vendor/jspdf.umd.min.js)")); document.head.appendChild(s); });
  PPLIB = window.jspdf.jsPDF; if (!PPM) PPM = new PPLIB({ unit: "mm", format: "a4" });
  return PPLIB;
}
// Nur Zeichen, die die PDF-Standardschrift sicher darstellt (WinAnsi); Rest ersetzen statt Zeichensalat
const ppTxt = s => String(s == null ? "" : s).replace(/\r/g, "").replace(/\t/g, " ").replace(/ /g, " ")
  .replace(/[→⇒➜]/g, "->").replace(/[✓✔☑✅]/g, "x").replace(/[☐□]/g, "").replace(/[−]/g, "-")
  .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, "")
  .replace(/[^\n\x20-\x7e\xa0-\xff]/g, ch => { if (/[\u20ac\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u017d\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u017e\u0178]/.test(ch)) return ch; const b = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); return /^[\x20-\x7e]+$/.test(b) ? b : ({ "\u0142": "l", "\u0141": "L", "\u0111": "d", "\u0110": "D", "\u0131": "i", "\u00df": "ss" }[ch] || "?"); })
  .replace(/[^\n\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/g, "?");
const ppHex = h => { let x = String(h || "").replace("#", ""); if (/^[0-9a-f]{3}$/i.test(x)) x = x.split("").map(c => c + c).join(""); const m = /^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(x) || [0, "1f", "4e", "79"]; return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]; };
const ppLH = (size, f = 1.3) => size * PPMM * f;
function ppFont(size, b, i) { PPM.setFont("helvetica", b && i ? "bolditalic" : b ? "bold" : i ? "italic" : "normal"); PPM.setFontSize(size); }
function ppWrap(text, w, size, b, i) { ppFont(size, b, i); const t = ppTxt(text); if (!t.trim()) return []; return PPM.splitTextToSize(t, Math.max(4, w)); }
function ppW(text, size, b) { ppFont(size, b); return PPM.getTextWidth(ppTxt(text)); }

/* ---------- Seitensatz ---------- */
class PPDoc {
  constructor() { this.pages = []; this.newPage(); }
  newPage() { this.ops = []; this.pages.push(this.ops); this.y = PP.T; if (this.onPage) this.onPage(this); }
  get bottom() { return PP.H - (this.B || PP.B); }
  fits(h) { return this.y + h <= this.bottom + 0.01; }
  // Baustein {h, draw(ops,x,y)}; passt er nicht mehr, beginnt eine neue Seite (außer er ist größer als eine ganze Seite)
  place(b) {
    if (b.parts && b.h > this.bottom - PP.T - 2) { b.parts().forEach(x => this.place(x)); return; } // größer als eine Seite → zeilenweise
    if (!this.fits(b.h) && this.y > PP.T + 0.5) { this.newPage(); if (b.repeat) b.repeat.forEach(r => this.place(r)); }
    b.draw(this.ops, PP.L, this.y); this.y += b.h;
  }
  gap(h) { if (this.y + h <= this.bottom) this.y += h; }
}
const T = (ops, x, y, s, o = {}) => ops.push({ t: "t", x, y, s: ppTxt(s), size: o.size || 9.5, b: !!o.b, i: !!o.i, c: o.c || "#1d2330", al: o.al || "left" });
const R = (ops, x, y, w, h, o = {}) => ops.push({ t: "r", x, y, w, h, f: o.f || null, s: o.s || null, lw: o.lw || 0.2 });
const L = (ops, x1, y1, x2, y2, c = "#e3e6ea", lw = 0.2) => ops.push({ t: "l", x1, y1, x2, y2, c, lw });
const I = (ops, x, y, w, h, d) => { if (d) ops.push({ t: "i", x, y, w, h, d }); else { R(ops, x, y, w, h, { f: "#e9ecf0" }); T(ops, x + w / 2, y + h / 2 + 1, "Foto fehlt", { size: 5.5, c: "#8a93a3", al: "center" }); } };
// mehrzeiliger Text ab Oberkante y
function TL(ops, x, y, lines, o = {}) { const lh = ppLH(o.size || 9.5); lines.forEach((ln, k) => T(ops, x, y + lh * k + lh * 0.74, ln, o)); return lines.length * lh; }
const keepWith = (a, b) => !a ? b : !b ? a : { h: a.h + b.h, draw: (ops, x, y) => { a.draw(ops, x, y); b.draw(ops, x, y + a.h); }, repeat: a.repeat };
// Text auf Breite kürzen (Kopfzeilen, Unterschriftszeilen, Fußzeile)
function ppFit(t, size, w, b) { t = ppTxt(t); if (ppW(t, size, b) <= w) return t; while (t.length > 3 && ppW(t + "…", size, b) > w) t = t.slice(0, -1); return t.trimEnd() + "…"; }

/* ---------- Bilder (zugeschnitten, verkleinert, als JPEG) ---------- */
async function ppImg(ref, tw, th, cache) {
  if (!ref) return null; const key = ref + "|" + tw + "x" + th; if (cache[key] !== undefined) return cache[key];
  const load = async () => {
    let src = String(ref);
    if (!src.startsWith("data:")) {
      let b64 = null;
      try { b64 = await api.readB64(src); } catch (e) { if (typeof syFetchFile === "function") { try { await syFetchFile(src); b64 = await api.readB64(src); } catch (x) {} } }
      if (!b64) return null;
      const ext = (src.split(".").pop() || "").toLowerCase(); src = `data:image/${ext === "png" ? "png" : ext === "webp" ? "webp" : "jpeg"};base64,${b64}`;
    }
    const img = await new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
    if (!img || !img.naturalWidth) return null;
    const cv = document.createElement("canvas"); cv.width = tw; cv.height = th; const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, tw, th);
    const ir = img.naturalWidth / img.naturalHeight, tr = tw / th; let sw = img.naturalWidth, sh = img.naturalHeight, sx = 0, sy = 0;
    if (ir > tr) { sw = sh * tr; sx = (img.naturalWidth - sw) / 2; } else { sh = sw / tr; sy = (img.naturalHeight - sh) / 2; }
    g.drawImage(img, sx, sy, sw, sh, 0, 0, tw, th); return cv.toDataURL("image/jpeg", 0.82);
  };
  cache[key] = await load().catch(() => null); if (!cache[key]) PPMISS++; return cache[key];
}
async function ppLogo(d) { // Logo in Originalseitenverhältnis als PNG
  if (!d) return null;
  const img = await new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = d; });
  if (!img || !img.naturalWidth) return null;
  const s = Math.min(1, 600 / img.naturalWidth), cv = document.createElement("canvas"); cv.width = Math.round(img.naturalWidth * s); cv.height = Math.round(img.naturalHeight * s);
  cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height); return { d: cv.toDataURL("image/png"), r: cv.width / cv.height };
}

/* ---------- Bausteine ---------- */
function ppHead(D, logo) {
  const col = D.color, comp = [D.company, ...String(D.address || "").split("\n"), ...String(D.contact || "").split("\n")].filter(x => x && x.trim());
  const lh = ppLH(7.6), compH = comp.length * lh, logoH0 = logo ? ({ S: 11, M: 15, L: 21 }[D.logoSize] || 15) : 0, logoW = logo ? Math.min(70, logoH0 * logo.r) : 0, logoH = logo ? logoW / logo.r : 0;
  const center = D.logoPos === "center", right = D.logoPos === "right";
  const brandH = logo ? logoH : ppLH(D.logoSize === "L" ? 18 : D.logoSize === "M" ? 15 : 13);
  const h = (center ? brandH + 2 + lh : Math.max(brandH, compH)) + (D.header === "line" ? 4 : 3) + 4;
  return { h, draw(ops, x, y) {
    if (D.header === "band") R(ops, 0, 0, PP.W, 4, { f: col });
    const brand = (bx, al) => { if (logo) I(ops, al === "right" ? bx - logoW : al === "center" ? bx - logoW / 2 : bx, y, logoW, logoH, logo.d); else T(ops, bx, y + brandH * 0.78, D.company, { size: D.logoSize === "L" ? 18 : D.logoSize === "M" ? 15 : 13, b: true, c: col, al }); };
    if (center) { brand(PP.W / 2, "center"); T(ops, PP.W / 2, y + brandH + 2 + lh * 0.75, [D.company, String(D.address || "").replace(/\n/g, " · "), String(D.contact || "").split("\n")[0]].filter(Boolean).join(" · "), { size: 7.6, c: "#555", al: "center" }); }
    else { brand(right ? x + PP.CW : x, right ? "right" : "left"); comp.forEach((l, k) => T(ops, right ? x : x + PP.CW, y + lh * k + lh * 0.75, l, { size: 7.6, b: k === 0, c: k === 0 ? "#222" : "#555", al: right ? "left" : "right" })); }
    if (D.header === "line") L(ops, x, y + h - 4, x + PP.CW, y + h - 4, col, 0.6);
  } };
}
const ppTitle = (s, col) => ({ h: ppLH(15, 1.2) + 3, draw: (ops, x, y) => T(ops, x, y + ppLH(15, 1.2) * 0.8, s, { size: 15, b: true, c: col }) });
const ppH3 = (s, col) => ({ h: 10, draw: (ops, x, y) => { T(ops, x, y + 6.2, s, { size: 11, b: true, c: col }); L(ops, x, y + 8, x + PP.CW, y + 8, "#d3dbe5", 0.3); } });
function ppPara(text, o = {}) { // Absatz → einzelne Zeilen-Bausteine (darf über Seiten laufen)
  const size = o.size || 9.5, w = (o.w || PP.CW) - (o.indent || 0), lines = ppWrap(text, w, size, o.b, o.i), lh = ppLH(size);
  return lines.map((ln, k) => ({ h: lh + (k === lines.length - 1 ? (o.after == null ? 1.5 : o.after) : 0), draw: (ops, x, y) => T(ops, x + (o.indent || 0), y + lh * 0.74, ln, { size, b: o.b, i: o.i, c: o.c }) }));
}
function ppLabelPara(label, text, o = {}) { // „Label: Text“ in einer Zeile beginnend
  const size = o.size || 9.5, lw = ppW(label, size) + 1.6, lines = ppWrap(text, PP.CW - lw - (o.indent || 0), size), lh = ppLH(size);
  if (!lines.length) return [];
  return [{ h: lines.length * lh + 1.5, draw: (ops, x, y) => { const ix = x + (o.indent || 0); T(ops, ix, y + lh * 0.74, label, { size, c: "#6b7385" }); TL(ops, ix + lw, y, lines, { size }); },
    parts: () => lines.map((ln, k) => ({ h: lh + (k === lines.length - 1 ? 1.5 : 0), draw: (ops, x, y) => { const ix = x + (o.indent || 0); if (!k) T(ops, ix, y + lh * 0.74, label, { size, c: "#6b7385" }); T(ops, ix + lw, y + lh * 0.74, ln, { size }); } })) }];
}
function ppBox(checked) { return (ops, x, y) => R(ops, x, y - 2.5, 2.8, 2.8, { s: "#333", f: checked ? "#333" : null, lw: 0.25 }); }
// Angabentabelle: Paare (Label, Wert) zweispaltig; full = über ganze Breite
function ppKV(pairs, lwFull) {
  const out = [], lw = 27, vw = PP.CW / 2 - lw - 2, size = 9, lh = ppLH(size), lf = lwFull || lw;
  const items = pairs.filter(Boolean); let i = 0;
  const cell = (ops, x, y, lab, labLines, valLines, b, w) => { TL(ops, x + 1, y + 1.3, labLines, { size, c: "#6b7385" }); TL(ops, x + w + 2, y + 1.3, valLines.length ? valLines : ["–"], { size, b }); };
  while (i < items.length) {
    const a = items[i];
    if (a[2] || i === items.length - 1 || (items[i + 1] && items[i + 1][2])) {
      const ll = ppWrap(a[0], lf - 1, size), lines = ppWrap(a[1] || "–", PP.CW - lf - 2, size, a[3]), h = Math.max(1, ll.length, lines.length) * lh + 2.6;
      out.push({ h, draw: (ops, x, y) => { cell(ops, x, y, a[0], ll, lines, a[3], lf); L(ops, x, y + h, x + PP.CW, y + h); },
        parts: () => lines.map((ln, k) => ({ h: lh + (k === 0 ? 1.3 : 0) + (k === lines.length - 1 ? 1.3 : 0), draw: (ops, x, y) => { const oy = k === 0 ? 1.3 : 0; if (!k) TL(ops, x + 1, y + oy, ll.slice(0, 1), { size, c: "#6b7385" }); T(ops, x + lf + 2, y + oy + lh * 0.74, ln, { size, b: a[3] }); } })) });
      i++; continue;
    }
    const b = items[i + 1], lla = ppWrap(a[0], lw - 1, size), llb = ppWrap(b[0], lw - 1, size), la = ppWrap(a[1] || "–", vw, size, a[3]), lb = ppWrap(b[1] || "–", vw, size, b[3]);
    const h = Math.max(1, lla.length, llb.length, la.length, lb.length) * lh + 2.6;
    out.push({ h, draw: (ops, x, y) => { cell(ops, x, y, a[0], lla, la, a[3], lw); cell(ops, x + PP.CW / 2 + 1, y, b[0], llb, lb, b[3], lw - 1); L(ops, x, y + h, x + PP.CW, y + h); } });
    i += 2;
  }
  return out;
}
// Tabelle: cols [{label, w (Anteil), al}], rows: [[Zelle…]]; Zelle = Text | {s, c, b} | {imgs:[{d, n}]}
function ppTable(cols, rows, D, o = {}) {
  const size = o.size || 8.8, pad = 1.5, tot = cols.reduce((a, c) => a + c.w, 0), ws = cols.map(c => c.w / tot * PP.CW), col = D.color;
  const zebra = D.table === "zebra", grid = D.table === "grid" || D.table === "boxed";
  const head = { h: ppLH(size) + 2 * pad, draw: (ops, x, y) => { R(ops, x, y, PP.CW, ppLH(size) + 2 * pad, { f: col }); let cx = x; cols.forEach((c, k) => { T(ops, c.al === "right" ? cx + ws[k] - pad : cx + pad, y + pad + ppLH(size) * 0.74, c.label, { size, b: true, c: "#ffffff", al: c.al === "right" ? "right" : "left" }); cx += ws[k]; }); } };
  const TH = 10.5, TW = 14, out = [head];
  rows.forEach((row, ri) => {
    const cells = row.map((v, k) => {
      if (v && v.imgs) { const per = Math.max(1, Math.floor((ws[k] - 2 * pad + 1.2) / (TW + 1.2))); return { imgs: v.imgs, per, h: v.imgs.length ? Math.ceil(v.imgs.length / per) * (TH + 3.6) : 0 }; }
      const cv = v && typeof v === "object" ? v : { s: v };
      const lines = ppWrap(cv.s == null || cv.s === "" ? "" : cv.s, ws[k] - 2 * pad, size, cv.b, cv.i);
      return { lines, c: cv.c, b: cv.b, i: cv.i, h: lines.length * ppLH(size) };
    });
    const h = Math.max(ppLH(size), ...cells.map(c => c.h)) + 2 * pad, cl = row.cls;
    out.push({ h, repeat: [head], draw: (ops, x, y) => {
      if (cl === "def") R(ops, x, y, PP.CW, h, { f: "#fdf3f2" }); else if (zebra && ri % 2 === 1) R(ops, x, y, PP.CW, h, { f: "#f5f7fa" }); else if (cl === "sum") R(ops, x, y, PP.CW, h, { f: "#eef2f7" });
      let cx = x;
      cells.forEach((c, k) => {
        const al = cols[k].al;
        if (c.imgs) { c.imgs.forEach((im, n) => { const row = Math.floor(n / c.per), col = n % c.per, inRow = Math.min(c.per, c.imgs.length - row * c.per), ix = cx + ws[k] - pad - (inRow - col) * (TW + 1.2), iy = y + pad + row * (TH + 3.6); I(ops, ix, iy, TW, TH, im.d); if (im.n) T(ops, ix + TW / 2, iy + TH + 2.4, im.n, { size: 5.8, c: "#6b7385", al: "center" }); }); }
        else TL(ops, al === "right" ? cx + ws[k] - pad : cx + pad, y + pad, c.lines, { size, c: c.c, b: c.b, i: c.i, al: al === "right" ? "right" : "left" });
        if (grid && k) L(ops, cx, y, cx, y + h, "#d7dce3");
        cx += ws[k];
      });
      L(ops, x, y + h, x + PP.CW, y + h, grid ? "#d7dce3" : "#e8ebef");
    } });
  });
  return out;
}
function ppSigs(list, place, at, col) { // Unterschriftenblock, nie getrennt
  const cw = (PP.CW - 10) / 2, rowH = 24, rows = Math.ceil(list.length / 2), od = at ? 0 : 12, h = 11 + od + rows * rowH + 3;
  return { h, draw: (ops, x, y) => {
    T(ops, x, y + 6.2, `Unterschriften${place || at ? " · " : ""}${[place, at ? dt(at) : ""].filter(Boolean).join(", ")}`, { size: 11, b: true, c: col }); L(ops, x, y + 8, x + PP.CW, y + 8, "#d3dbe5", 0.3);
    if (!at) { T(ops, x, y + 18.5, "Ort, Datum:", { size: 9 }); L(ops, x + 20, y + 19, x + cw, y + 19, "#333", 0.3); }
    list.forEach((s, k) => {
      const sx = x + (k % 2) * (cw + 10), sy = y + 11 + od + Math.floor(k / 2) * rowH;
      if (s.img) I(ops, sx, sy, 36.6, 14, s.img);
      L(ops, sx, sy + 16, sx + cw, sy + 16, "#333", 0.3);
      T(ops, sx, sy + 19.5, ppFit(s.label + (s.name ? " – " + s.name : ""), 8, cw), { size: 8, c: "#333" });
    });
  } };
}

/* ---------- Inhalt: neues Protokoll (Mängel je Raum) ---------- */
function ppMeta(p, c, o) {
  const fv = l => fieldVal(c, l) || "", H = p.head || {};
  const pres = (H.present || []).filter(x => x.on !== false).map(x => x.name + (x.role ? ` (${x.role})` : "")).join(", ");
  const addr = H.newAddr && [H.newAddr.street, H.newAddr.city].filter(Boolean).join(", ");
  return [["Protokoll-Nr.", p.no], ["Übergabe", dt(p.date) + (H.time ? `, ${H.time} Uhr` : "")], ["Objekt", [o.no, o.title].filter(Boolean).join(" · ")], ["Adresse", objVal(o, "Adresse")],
    ["Lage / Nr.", objVal(o, "Etage") || "–"], ["Vorgang", c.no], ["Vermieter", fv("Name Vermieter")], ["Mieter", fv("Neuer Mieter")],
    pres ? ["Anwesend", pres, true] : null,
    H.rentDate ? [p.kind === "Auszug" ? "Mietende" : "Mietbeginn", dt(H.rentDate)] : null,
    p.kind === "Auszug" && addr ? ["Neue Anschrift Mieter", addr, false, true] : null];
}
async function ppBuild2(p, doc, D, cache) {
  const c = caseBy(p.caseId), o = objBy(c.objectId), col = D.color, ex = p.extra || {}, thumbs = D.showPhotos !== false, annex = D.photoAppendix !== false;
  const photos = []; // Fotoanhang [{n, cap, ref}]
  const rooms = p2Rooms(p), ms = p.sections.find(s => s.type === "meters"), ks = p.sections.find(s => s.type === "keys");
  ppMeta(p, c, o) && ppKV(ppMeta(p, c, o)).forEach(b => doc.place(b));
  doc.gap(2); if (D.intro) ppPara(D.intro).forEach(b => doc.place(b));
  // Allgemeiner Zustand
  const st = p2State(p);
  doc.place(keepWith(ppH3("Allgemeiner Zustand bei der Übergabe", col), { h: 12, draw: (ops, x, y) => {
    T(ops, x, y + 4.2, "Bei der gemeinsamen Begehung wurden:", { size: 9.5 });
    const by = y + 9.4; let cx = x + 1;
    ppBox(st === "none")(ops, cx, by); cx += 4; T(ops, cx, by, "keine erkennbaren Mängel festgestellt", { size: 9.5 }); cx += ppW("keine erkennbaren Mängel festgestellt", 9.5) + 8;
    ppBox(st === "defects")(ops, cx, by); cx += 4; T(ops, cx, by, "die nachfolgend dokumentierten Mängel / Besonderheiten festgestellt", { size: 9.5 });
  } }));
  ppLabelPara("Feststellungen / allgemeine Hinweise:", ex.notes).forEach(b => doc.place(b));
  // Zählerstände
  if (ms && ms.items.length) {
    const used = ms.items.filter(i => !(ms.values[i.id] || {}).na), na = ms.items.filter(i => (ms.values[i.id] || {}).na);
    let zn = 0; const rows = used.map(i => { const v = ms.values[i.id] || {}, ph = annex ? (v.photos || []).map(ref => { zn++; photos.push({ n: "Z" + zn, cap: "Zähler " + (i.hoLabel || i.label), ref }); return "Z" + zn; }) : []; const r = [i.label, v.nr || "", v.stand || ""]; if (annex) r.push(ph.length ? "siehe Foto " + ph.join(", ") : ""); return r; });
    if (rows.length) { const t = ppTable([{ label: "Zählerart", w: 28 }, { label: "Zählernummer", w: 30 }, { label: "Zählerstand", w: 22 }, ...(annex ? [{ label: "Foto", w: 20 }] : [])], rows, D);
      doc.place(keepWith(ppH3("Zählerstände", col), keepWith(t[0], t[1]))); t.slice(2).forEach(b => doc.place(b)); }
    else doc.place(ppH3("Zählerstände", col));
    if (na.length) ppPara("Nicht vorhanden: " + na.map(i => i.label).join(", "), { size: 8, c: "#6b7385" }).forEach(b => doc.place(b));
  }
  // Räume
  let first = true;
  const roomHead = (r, k) => ({ h: 7.6, draw: (ops, x, y) => { R(ops, x, y + 0.8, PP.CW, 6, { f: "#f1f4f8" }); const kt = r.area ? "" : "Zimmerschlüssel: " + p2KeyText(r), kw = kt ? ppW(kt, 8.5) + 6 : 0; T(ops, x + 1.5, y + 5, ppFit(`${k + 1}. ${r.name}`, 9.8, PP.CW - 3 - kw, true), { size: 9.8, b: true }); if (kt) T(ops, x + PP.CW - 1.5, y + 5, kt, { size: 8.5, c: "#6b7385", al: "right" }); } });
  let dn = 0;
  for (let k = 0; k < rooms.length; k++) {
    const r = rooms[k], blocks = [];
    for (let j = 0; j < r.defects.length; j++) {
      const df = r.defects[j], imgs = [], allN = [];
      for (const ref of (df.photos || [])) { dn++; allN.push(String(dn)); if (annex) photos.push({ n: String(dn), cap: `${r.name} · Mangel ${j + 1}`, ref }); if (thumbs && imgs.length < 4) imgs.push({ d: await ppImg(ref, 168, 126, cache), n: String(dn) }); }
      const more = allN.length - imgs.length, tw = imgs.length ? imgs.length * 15.2 + 2 : 0, lh = ppLH(9.5);
      const lines = ppWrap((df.text || "ohne Beschreibung") + (df.from ? ` (seit ${df.from})` : "") + (more > 0 ? ` (weitere Fotos: ${allN.slice(imgs.length).join(", ")}${annex ? " im Fotoanhang" : ""})` : ""), PP.CW - 9 - tw, 9.5), th = imgs.length ? 15.5 : 0;
      const h = Math.max(lines.length * lh, th) + 3;
      blocks.push({ h, draw: (ops, x, y) => { T(ops, x + 1.5, y + 1.5 + lh * 0.74, (j + 1) + ".", { size: 9.5, b: true, c: "#c0392b" }); TL(ops, x + 7.5, y + 1.5, lines, { size: 9.5 }); imgs.forEach((im, n) => { const ix = x + PP.CW - (imgs.length - n) * 15.2; I(ops, ix, y + 1.5, 14, 10.5, im.d); T(ops, ix + 7, y + 14.6, im.n, { size: 5.8, c: "#6b7385", al: "center" }); }); L(ops, x, y + h, x + PP.CW, y + h, "#eef0f3"); },
        parts: () => lines.map((ln, k) => ({ h: (k === 0 ? Math.max(lh, th) + 1.5 : lh) + (k === lines.length - 1 ? 1.5 : 0), draw: (ops, x, y) => { const oy = k === 0 ? 1.5 : 0; if (!k) { T(ops, x + 1.5, y + oy + lh * 0.74, (j + 1) + ".", { size: 9.5, b: true, c: "#c0392b" }); imgs.forEach((im, n) => { const ix = x + PP.CW - (imgs.length - n) * 15.2; I(ops, ix, y + oy, 14, 10.5, im.d); T(ops, ix + 7, y + 13.1, im.n, { size: 5.8, c: "#6b7385", al: "center" }); }); } T(ops, x + 7.5, y + oy + lh * 0.74, ln, { size: 9.5 }); } })) });
    }
    if (!r.defects.length) blocks.push(...ppPara(r.checked ? "Keine Mängel festgestellt." : "– nicht erfasst –", { i: true, c: r.checked ? "#1f8a4c" : "#8a93a3", indent: 1.5, size: 9.3 }));
    (r.fixed || []).forEach(f => blocks.push(...ppPara(`Behoben seit ${f.from}: ${f.text}`, { size: 8.4, c: "#1f8a4c", indent: 1.5, after: 0.6 })));
    if (r.agr) blocks.push(...ppLabelPara("Bemerkungen / Vereinbarungen:", r.agr, { indent: 1.5 }));
    (r.photos || []).forEach((ref, n) => { if (annex) photos.push({ n: "R" + (photos.filter(x => x.n[0] === "R").length + 1), cap: `${r.name} · Raumfoto`, ref }); });
    let head = roomHead(r, k); if (first) { head = keepWith(ppH3("Raumbezogene Feststellungen", col), head); first = false; }
    doc.place(keepWith(head, blocks[0])); blocks.slice(1).forEach(b => doc.place(b)); doc.gap(1);
  }
  // Schlüssel
  if (ks) {
    const rows = ks.items.filter(i => !(ks.values[i.id] || {}).hide).map(i => { const v = ks.values[i.id] || {}, n = parseInt(v.n) || 0, unset = !v.ok && (v.n === undefined || v.n === ""); return [i.label, unset ? "–" : v.ok === "nein" || (!v.ok && !n) ? "Nein" : "Ja", unset ? "–" : String(n), v.note || ""]; });
    rooms.filter(r => !r.area && r.key && r.key.s === "ja").forEach(r => rows.push(["Zimmerschlüssel " + r.name, "Ja", String(parseInt(r.key.n) || 0), r.key.label ? `„${r.key.label}“` : ""]));
    const sum = [{ s: "Insgesamt übergebene Schlüssel", b: true }, "", { s: String(p2KeysTotal(p)), b: true }, ""]; sum.cls = "sum"; rows.push(sum);
    const t = ppTable([{ label: "Art / Bezeichnung", w: 34 }, { label: "Übergeben", w: 13 }, { label: "Anzahl", w: 10 }, { label: "Bemerkung", w: 43 }], rows, D);
    doc.place(keepWith(ppH3("Schlüssel, Fernbedienungen und Zubehör", col), keepWith(t[0], t[1]))); t.slice(2).forEach(b => doc.place(b));
    if (ex.missing || ex.missingBy) ppKV([["Fehlende Schlüssel / Nachreichung", [ex.missing, ex.missingBy ? "Nachreichung bis " + dt(ex.missingBy) : ""].filter(Boolean).join(" · "), true]], 40).forEach(b => doc.place(b));
  }
  // Weitere Angaben
  if (annex) (p.manuals || []).forEach(m => (m.photos || []).forEach(ref => photos.push({ n: "A" + (photos.filter(x => x.n[0] === "A").length + 1), cap: "Anleitung: " + m.name, ref })));
  const nPh = annex ? photos.length : countPhotos(p), man = (p.manuals || []).map(m => `${m.name}${m.room ? " (" + m.room + ")" : ""}: ${m.form === "digital" ? "digital" : m.form === "nein" ? "nicht übergeben" : "Papier"}`);
  const more = [ex.reno ? ["Letzte Renovierung", ex.reno, true] : null, ["Fotos angefertigt", null, true, false, true],
    ex.attach || man.length ? ["Anlagen", [ex.attach, man.length ? "Bedienungsanleitungen: " + man.join("; ") : ""].filter(Boolean).join(". "), true] : null,
    ex.other ? ["Sonstige Bemerkungen", ex.other, true] : null].filter(Boolean);
  const mb = more.map(a => a[4] ? { h: ppLH(9) + 2.6, draw: (ops, x, y) => { const by = y + 1.3 + ppLH(9) * 0.74; T(ops, x + 1, by, a[0], { size: 9, c: "#6b7385" }); let cx = x + 42; ppBox(nPh > 0)(ops, cx, by); cx += 4; T(ops, cx, by, nPh ? `Ja (${nPh} Fotos${annex ? ", siehe Fotoanhang" : ""})` : "Ja", { size: 9 }); cx += ppW(nPh ? `Ja (${nPh} Fotos${annex ? ", siehe Fotoanhang" : ""})` : "Ja", 9) + 5; ppBox(!nPh)(ops, cx, by); T(ops, cx + 4, by, "Nein", { size: 9 }); L(ops, x, y + ppLH(9) + 2.6, x + PP.CW, y + ppLH(9) + 2.6); } } : ppKV([a], 40)[0]);
  doc.place(keepWith(ppH3("Weitere Angaben", col), mb[0])); mb.slice(1).forEach(b => doc.place(b));
  // Hinweis
  if (D.legal) {
    const lines = ppWrap(D.legal, PP.CW - 6, 8.8), h = lines.length * ppLH(8.8) + 5;
    if (lines.length > 30) { const pp = ppPara(D.legal, { size: 8.8, c: "#333" }); doc.place(keepWith(ppH3("Hinweis", col), pp[0])); pp.slice(1).forEach(b => doc.place(b)); }
    else doc.place(keepWith(ppH3("Hinweis", col), { h: h + 2, draw: (ops, x, y) => { R(ops, x, y, PP.CW, h, { f: "#fafbfc", s: "#d3dbe5" }); TL(ops, x + 3, y + 2.5, lines, { size: 8.8, c: "#333" }); } }));
  }
  // Unterschriften
  doc.gap(3);
  const sigs = p.sigs && p.sigs.length ? p.sigs.map(s => ({ label: s.label, name: s.name, img: s.img })) : p2SignList(p).map(s => ({ label: s.label, name: s.name }));
  doc.place(ppSigs(sigs, p.place || "", p.sigs && p.sigs.length ? (p.signedAt || p.date) : null, col));
  if (p.sigs && p.sigs.length) ppPara("Elektronisch unterschrieben am Gerät des Maklers.", { size: 7.5, c: "#6b7385" }).forEach(b => doc.place(b));
  if (annex && photos.length) await ppAnnex(doc, photos, col, cache);
}

/* ---------- Inhalt: bisheriges Protokoll (Prüfpunkte) im neuen Satz ---------- */
async function ppBuild1(p, doc, D, cache) {
  const c = caseBy(p.caseId), o = objBy(c.objectId), col = D.color, fv = l => fieldVal(c, l) || "";
  const show = v => !D.onlyFilled || (v && (v.z || v.note)), photos = [], defects = [];
  ppKV([["Protokoll-Nr.", p.no], ["Übergabedatum", dt(p.date)], ["Objekt", o.title], ["Adresse", objVal(o, "Adresse")], ["Vermieter", fv("Name Vermieter")], ["Mieter", fv("Neuer Mieter")], ["Vorgang", c.no], ["Lage / Etage", objVal(o, "Etage") || "–"]]).forEach(b => doc.place(b));
  doc.gap(2); if (D.intro) ppPara(D.intro).forEach(b => doc.place(b));
  const chk = async (s, vals, room) => {
    const its = s.items.filter(i => show(vals[i.id])); if (!its.length) return null;
    const hasPh = D.showPhotos && its.some(i => vals[i.id] && (vals[i.id].photos || []).length), rows = [];
    for (const i of its) {
      const v = vals[i.id] || {}; if (isDefect(v)) defects.push([room || s.title, i.label, (v.note || "") + (v.from ? ` (seit ${v.from})` : "")]);
      const imgs = [];
      for (const ref of (v.photos || [])) { photos.push({ n: String(photos.length + 1), cap: `${room || s.title} · ${i.label}${v.z ? " – " + v.z : ""}`, ref }); if (hasPh) imgs.push({ d: await ppImg(ref, 168, 126, cache), n: String(photos.length) }); }
      const red = isDefect(v) ? "#c0392b" : null, row = [{ s: i.label, c: red, b: !!red }, { s: v.z || "", c: red, b: !!red }, { s: v.note || "", c: red }]; if (hasPh) row.push({ imgs }); if (red) row.cls = "def"; rows.push(row);
    }
    return ppTable(hasPh ? [{ label: "Prüfpunkt", w: 30 }, { label: "Zustand", w: 18 }, { label: "Bemerkung", w: 30 }, { label: "Fotos", w: 22 }] : [{ label: "Prüfpunkt", w: 36 }, { label: "Zustand", w: 20 }, { label: "Bemerkung", w: 44 }], rows, D);
  };
  const putT = (head, t) => { if (!t) { if (head) doc.place(head); return; } doc.place(keepWith(head, keepWith(t[0], t[1]))); t.slice(2).forEach(b => doc.place(b)); };
  for (const s of p.sections) {
    if (s.type === "fields") {
      const rows = s.items.map(i => { const v = s.values[i.id]; return [i.label, i.ftype === "bool" ? (v === "true" ? "ja" : "nein") : i.ftype === "date" && v ? dt(v) : (v || ""), true]; });
      const kv = ppKV(rows); doc.place(keepWith(ppH3(s.title, col), kv[0])); kv.slice(1).forEach(b => doc.place(b));
      if (typeof pxIsManHost === "function" && pxIsManHost(p, s) && (p.manuals || []).length) putT(ppH3("Anleitungen", col), ppTable([{ label: "Bezeichnung", w: 50 }, { label: "Raum", w: 25 }, { label: "Übergeben", w: 25 }], p.manuals.map(m => [m.name, m.room || "–", m.form === "digital" ? "digital" : m.form === "nein" ? "nicht übergeben" : "Papier"]), D));
    } else if (s.type === "rooms") {
      let head = ppH3(s.title, col);
      for (const r of s.rooms) {
        const t = await chk(s, r.values, r.name), ns = (r.notes || []).filter(n => !n.fixedFrom);
        ns.forEach(n => { if (n.type === "defect") defects.push([r.name, "Weiterer Mangel", n.text + (n.from ? ` (seit ${n.from})` : "")]); (n.photos || []).forEach(ref => photos.push({ n: String(photos.length + 1), cap: `${r.name} · ${n.type === "defect" ? "Mangel" : "Anmerkung"}: ${n.text.slice(0, 40)}`, ref })); });
        if (!t && !ns.length && !r.ztk) continue;
        const rh = { h: 7.6, draw: (ops, x, y) => { T(ops, x, y + 5.4, r.name, { size: 10, b: true }); T(ops, x + PP.CW, y + 5.4, "Zimmertürschlüssel: " + (r.ztk ? "ja" : "nein"), { size: 8.5, c: "#6b7385", al: "right" }); } };
        putT(head ? keepWith(head, rh) : rh, t); head = null;
        if (ns.length) putT(null, ppTable([{ label: "Anmerkung / weiterer Mangel", w: 26 }, { label: "Beschreibung", w: 74 }], ns.map(n => { const row = [n.type === "defect" ? "Mangel" : "Anmerkung", n.text + (n.from ? ` (seit ${n.from})` : "")]; if (n.type === "defect") row.cls = "def"; return row; }), D));
      }
      if (head) doc.place(head);
    } else if (s.type === "checklist") { const t = await chk(s, s.values); if (t) putT(ppH3(s.title, col), t); }
    else if (s.type === "meters") {
      const rows = s.items.map(i => { const v = s.values[i.id] || {}; (v.photos || []).forEach(ref => photos.push({ n: String(photos.length + 1), cap: `Zähler ${i.label}${v.stand ? " – " + v.stand : ""}`, ref })); return [i.label, v.nr || "", v.stand || ""]; });
      putT(ppH3(s.title, col), ppTable([{ label: "Zähler", w: 34 }, { label: "Zählernummer", w: 36 }, { label: "Stand", w: 30 }], rows, D));
    } else if (s.type === "keys") putT(ppH3(s.title, col), ppTable([{ label: "Schlüssel", w: 36 }, { label: "Anzahl", w: 14, al: "right" }, { label: "Bemerkung", w: 50 }], s.items.map(i => { const v = s.values[i.id] || {}; return [i.label, v.n || "", v.note || ""]; }), D));
  }
  (p.manuals || []).forEach(m => (m.photos || []).forEach(ref => photos.push({ n: String(photos.length + 1), cap: "Anleitung: " + m.name, ref })));
  if (D.showDefects) {
    const fixedL = typeof hoFixed === "function" ? hoFixed(p) : [];
    if (defects.length) putT(ppH3("Mängelübersicht", col), ppTable([{ label: "Bereich", w: 24 }, { label: "Prüfpunkt", w: 26 }, { label: "Beschreibung", w: 50 }], defects.map(d => { const r = [...d]; r.cls = "def"; return r; }), D));
    else { doc.place(keepWith(ppH3("Mängelübersicht", col), ppPara("Keine Mängel festgestellt.")[0])); }
    if (fixedL.length) ppPara("Seit dem vorherigen Protokoll behoben: " + fixedL.map(f => f.area + " · " + f.i.label + (f.v.fixedNote ? " (" + f.v.fixedNote + ")" : "")).join("; "), { size: 8.8 }).forEach(b => doc.place(b));
  }
  if (D.legal) { doc.gap(2); ppPara(D.legal, { size: 8.8, c: "#444" }).forEach(b => doc.place(b)); }
  doc.gap(3);
  const sigs = p.sigs && p.sigs.length ? p.sigs.map(s => ({ label: s.label, name: s.name, img: s.img })) : String(D.sigLabels || "").split("\n").map(s => s.trim()).filter(Boolean).map(l => ({ label: l }));
  doc.place(ppSigs(sigs, p.place || "", p.sigs && p.sigs.length ? (p.signedAt || p.date) : null, col));
  if (D.photoAppendix && photos.length) await ppAnnex(doc, photos, col, cache);
}
async function ppAnnex(doc, photos, col, cache) {
  doc.newPage();
  const cw = (PP.CW - 8) / 3, ih = cw * 0.75, rows = [];
  for (let k = 0; k < photos.length; k += 3) {
    const set = photos.slice(k, k + 3), imgs = await Promise.all(set.map(f => ppImg(f.ref, 640, 480, cache)));
    const caps = set.map(f => ppWrap(f.cap, cw - ppW(f.n + ". ", 8, true), 8)), h = ih + 2 + Math.max(...caps.map(c => c.length)) * ppLH(8) + 4;
    rows.push({ h, draw: (ops, x, y) => set.forEach((f, n) => { const cx = x + n * (cw + 4); I(ops, cx, y, cw, ih, imgs[n]); T(ops, cx, y + ih + 2 + ppLH(8) * 0.74, f.n + ".", { size: 8, b: true }); TL(ops, cx + ppW(f.n + ". ", 8, true), y + ih + 2, caps[n], { size: 8 }); }) });
  }
  doc.place(keepWith(ppH3(`Fotoanhang (${photos.length})`, col), rows[0])); rows.slice(1).forEach(b => doc.place(b));
}

/* ---------- Gesamtaufbau, Fußzeile, Ausgabe ---------- */
async function ppLayout(p) {
  await ppLib();
  const D0 = DB.settings.design, D = { ...D0, ...D0.docs.proto, color: D0.color || "#1f4e79" }, cache = {};
  const c = caseBy(p.caseId), o = objBy(c.objectId), doc = new PPDoc(), foot0 = String(D0.footer || "").split("\n").filter(x => x.trim());
  doc.B = Math.max(PP.B, 12 + foot0.length * ppLH(6.4)); PPMISS = 0;
  doc.place(ppHead(D0, await ppLogo(D0.logo)));
  doc.place(ppTitle(p.kind === "Auszug" ? D.titleOut : D.titleIn, D.color));
  if (P2(p)) await ppBuild2(p, doc, D, cache); else await ppBuild1(p, doc, D, cache);
  // Fußzeile auf jeder Seite: Firmenangaben + Protokoll + Seitenzahl
  const foot = String(D0.footer || "").split("\n").filter(x => x.trim()), n = doc.pages.length, info = `${p.no} · ${o.title} · ${p.kind} ${dt(p.date)}`;
  doc.pages.forEach((ops, k) => {
    let fy = PP.H - 8 - foot.length * ppLH(6.4);
    L(ops, PP.L, fy - 1.5, PP.W - PP.R, fy - 1.5, "#e3e6ea");
    foot.forEach((l, j) => T(ops, PP.W / 2, fy + ppLH(6.4) * (j + 0.75), ppFit(l, 6.4, PP.CW), { size: 6.4, c: "#8a93a3", al: "center" }));
    T(ops, PP.L, PP.H - 5.5, ppFit(info, 7.2, PP.CW - 28), { size: 7.2, c: "#6b7385" }); T(ops, PP.W - PP.R, PP.H - 5.5, `Seite ${k + 1} von ${n}`, { size: 7.2, c: "#6b7385", al: "right" });
  });
  return doc.pages;
}
function ppRenderPdf(pages) {
  const pdf = new PPLIB({ unit: "mm", format: "a4", compress: true }), seen = {};
  pdf.setProperties({ title: "Übergabeprotokoll", creator: "Makler-Prozess " + (ENV && ENV.version || "") });
  pages.forEach((ops, k) => {
    if (k) pdf.addPage();
    ops.forEach(o => {
      if (o.t === "t") { pdf.setFont("helvetica", o.b && o.i ? "bolditalic" : o.b ? "bold" : o.i ? "italic" : "normal"); pdf.setFontSize(o.size); pdf.setTextColor(...ppHex(o.c)); pdf.text(o.s, o.x, o.y, { align: o.al, baseline: "alphabetic" }); }
      else if (o.t === "r") { if (o.f) pdf.setFillColor(...ppHex(o.f)); if (o.s) { pdf.setDrawColor(...ppHex(o.s)); pdf.setLineWidth(o.lw); } pdf.rect(o.x, o.y, o.w, o.h, o.f && o.s ? "FD" : o.f ? "F" : "S"); }
      else if (o.t === "l") { pdf.setDrawColor(...ppHex(o.c)); pdf.setLineWidth(o.lw); pdf.line(o.x1, o.y1, o.x2, o.y2); }
      else if (o.t === "i") { const fmt = /^data:image\/png/.test(o.d) ? "PNG" : "JPEG", alias = seen[o.d] || (seen[o.d] = "img" + Object.keys(seen).length); try { pdf.addImage(o.d, fmt, o.x, o.y, o.w, o.h, alias, "FAST"); } catch (e) { pdf.setDrawColor(200); pdf.rect(o.x, o.y, o.w, o.h); } }
    });
  });
  return new Uint8Array(pdf.output("arraybuffer"));
}
function ppRenderCanvas(ops, scale) { // Vorschau: dieselben Befehle auf eine Leinwand
  const cv = document.createElement("canvas"), k = scale; cv.width = Math.round(PP.W * k); cv.height = Math.round(PP.H * k);
  const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); const pend = [];
  ops.forEach(o => {
    if (o.t === "t") { g.font = `${o.i ? "italic " : ""}${o.b ? "bold " : ""}${o.size * PPMM * k}px Helvetica, Arial, sans-serif`; g.fillStyle = o.c; g.textAlign = o.al; g.textBaseline = "alphabetic"; g.fillText(o.s, o.x * k, o.y * k); }
    else if (o.t === "r") { if (o.f) { g.fillStyle = o.f; g.fillRect(o.x * k, o.y * k, o.w * k, o.h * k); } if (o.s) { g.strokeStyle = o.s; g.lineWidth = Math.max(1, o.lw * k); g.strokeRect(o.x * k, o.y * k, o.w * k, o.h * k); } }
    else if (o.t === "l") { g.strokeStyle = o.c; g.lineWidth = Math.max(0.6, o.lw * k); g.beginPath(); g.moveTo(o.x1 * k, o.y1 * k); g.lineTo(o.x2 * k, o.y2 * k); g.stroke(); }
    else if (o.t === "i") pend.push(new Promise(res => { const im = new Image(); im.onload = () => { g.drawImage(im, o.x * k, o.y * k, o.w * k, o.h * k); res(); }; im.onerror = res; im.src = o.d; }));
  });
  return Promise.all(pend).then(() => cv);
}
async function ppPdf(p) { return ppRenderPdf(await ppLayout(p)); }
const ppName = (p, suffix) => `${p.no}_${p.kind}${suffix || ""}.pdf`.replace(/[\\/:*?"<>|]+/g, "_");
const ppB64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };

// Vorschau (gleiches Bild wie das PDF) mit Speichern, Drucken / Teilen
async function ppPreview(pid) {
  const p = pById(pid); if (!p) return;
  document.querySelectorAll(".pvov").forEach(x => x.remove());
  const ov = document.createElement("div"); ov.className = "pvov ppov";
  ov.innerHTML = `<div class="pvbar"><b>Druckvorschau</b><span class="hint" style="color:#cbd5e1">${esc(p.no)} · genau so wird das PDF</span><span class="sp"></span>
   <button class="btn" data-z="-1" aria-label="Verkleinern">−</button><button class="btn" data-z="1" aria-label="Vergrößern">+</button>
   <button class="btn" data-x="pdf" disabled>${ic("doc")}Als PDF speichern</button><button class="btn pri" data-x="pr" disabled>${ic("print")}${MOBILE ? "Teilen / Drucken" : "Drucken …"}</button><button class="btn" data-x="cl">${ic("x")}Schließen</button></div>
   <div class="pvscroll"><div class="pppages"><div class="hint" style="color:#cbd5e1;padding:30px">PDF wird erstellt …</div></div></div>`;
  document.body.appendChild(ov);
  const close = () => { ov.remove(); document.removeEventListener("keydown", kd); }, kd = e => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", kd); ov.querySelector("[data-x=cl]").onclick = close;
  let pages, zoom = Math.min(1, (innerWidth - 60) / 794);
  try { pages = await ppLayout(p); } catch (e) { ov.querySelector(".pppages").innerHTML = `<div class="hint" style="color:#fca5a5;padding:30px">PDF konnte nicht erstellt werden: ${esc(e.message)}</div>`; return; }
  const box = ov.querySelector(".pppages"); box.innerHTML = PPMISS ? `<div class="banner" style="background:var(--warn-soft);color:var(--warn);max-width:760px">${PPMISS} Foto(s) sind auf diesem Gerät nicht verfügbar und erscheinen als Platzhalter („Foto fehlt“). Bitte zuerst synchronisieren.</div>` : "";
  const cvs = []; for (const ops of pages) cvs.push(await ppRenderCanvas(ops, 3.6));
  cvs.forEach((cv, k) => { cv.className = "pppage"; cv.setAttribute("aria-label", `Seite ${k + 1} von ${cvs.length}`); box.appendChild(cv); });
  const lay = () => cvs.forEach(cv => { cv.style.width = 794 * zoom + "px"; });
  lay(); ov.querySelectorAll("[data-z]").forEach(b => b.onclick = () => { zoom = Math.max(.35, Math.min(1.8, zoom + (+b.dataset.z) * .15)); lay(); });
  const bytes = () => ppRenderPdf(pages);
  ov.querySelectorAll("[data-x=pdf],[data-x=pr]").forEach(b => b.disabled = false);
  ov.querySelector("[data-x=pdf]").onclick = async () => { try { const r = await api.pdfBytes({ name: ppName(p), rel: null, open: true, b64: ppB64(bytes()) }); if (r) toast("PDF gespeichert: " + r.file); } catch (e) { toast(e.message); } };
  ov.querySelector("[data-x=pr]").onclick = async () => {
    try {
      if (MOBILE || !window.api.print) { await api.pdfBytes({ name: ppName(p), rel: null, open: false, b64: ppB64(bytes()) }); return; }
      const pa = document.getElementById("printarea"); pa.innerHTML = cvs.map(cv => `<img class="ppprint" src="${cv.toDataURL("image/jpeg", 0.92)}" alt="">`).join("");
      document.body.classList.add("pp"); await new Promise(r => setTimeout(r, 200)); try { await api.print(); } finally { document.body.classList.remove("pp"); }
    } catch (e) { toast(e.message); }
  };
}
