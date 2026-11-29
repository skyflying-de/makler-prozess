/* Makler-Prozess 2.7 – Neues Übergabeprotokoll (nur Mängel je Raum, nach Büro-Vorlage)
 * Datenformat p.fmt = 2:
 *   p.head  = { time, rentDate, present:[{name, role, on}], newAddr:{street, city}, saveAddr }
 *   Räume   = Abschnitt „rooms“ ohne Prüfpunkte; je Raum { defects:[{id,text,photos,photosFrom,from}], fixed:[{text,from}],
 *             photos:[], agr, checked, key:{s:"na"|"ja"|"nein", n, label}, area (Bereich wie Einbauküche) }
 *   Zähler  = Abschnitt „meters“ (Werte zusätzlich na = nicht vorhanden), Schlüssel = Abschnitt „keys“ (Werte zusätzlich ok = ja/nein)
 *   p.extra = { state ("" automatisch | none | defects), notes, missing, missingBy, wv, wvTask, reno, attach, other }
 *   p.sigX  = zusätzliche Unterschriften [{id, label, name}]
 * Bisherige Protokolle (ohne fmt) bleiben unverändert und laufen über die alten Wege; gedruckt wird alles über die PDF-Engine.
 * Wird nach protoextras.js und protopdf.js geladen. */
"use strict";

const P2 = p => !!(p && p.fmt === 2);
const p2Sec = (p, t) => p.sections.find(s => s.type === t);
const p2Rooms = p => { const s = p2Sec(p, "rooms"); return s ? s.rooms.map(p2Room) : []; };
function p2Room(r) { if (!r.values) r.values = {}; /* leer, aber vorhanden: Geräte mit 2.6 erwarten das Feld */ if (!r.defects) r.defects = []; if (!r.photos) r.photos = []; if (r.agr == null) r.agr = ""; if (!r.key) r.key = { s: "na", n: "", label: "" }; return r; }
const p2Defs = p => p2Rooms(p).reduce((a, r) => a + r.defects.length, 0);
const p2State = p => (p.extra && p.extra.state) || (p2Defs(p) ? "defects" : "none");
const p2KeyText = r => r.key && r.key.s === "ja" ? `Ja · ${parseInt(r.key.n) || 0}${r.key.label ? ` · „${r.key.label}“` : ""}` : r.key && r.key.s === "nein" ? "Nein" : "entfällt";
function p2KeysTotal(p) {
  let n = 0; const ks = p2Sec(p, "keys");
  if (ks) ks.items.forEach(i => { const v = ks.values[i.id] || {}; if (v.ok !== "nein") n += parseInt(v.n) || 0; });
  p2Rooms(p).forEach(r => { if (!r.area && r.key.s === "ja") n += parseInt(r.key.n) || 0; });
  return n;
}
// Namen trennen nur an „;“, „ / “ und „ und “ (nicht an Komma oder „&“: „Müller, Hans“, „Meier GmbH & Co. KG“)
const p2Split = s => String(s || "").split(/\s*;\s*|\s+\/\s+|\s+und\s+/).map(x => x.trim()).filter(Boolean);
function p2Tenants(p) {
  const c = caseBy(p.caseId), pr = ((p.head || {}).present || []).filter(x => x.on !== false && x.role === "Mieter").map(x => x.name);
  return pr.length ? pr : p2Split(fieldVal(c, "Neuer Mieter"));
}
function p2SignList(p) {
  const c = caseBy(p.caseId), pres = (p.head || {}).present || [], by = r => (pres.find(x => x.role === r && x.on !== false) || {}).name;
  const out = [{ label: "Vermieter / Vertreter", name: by("Vermieter") || fieldVal(c, "Name Vermieter") || "" }];
  const ts = p2Tenants(p); (ts.length ? ts : [""]).forEach(n => out.push({ label: "Mieter/in", name: n }));
  out.push({ label: "Makler", name: by("Makler") || (userBy(p.by) || ME()).name });
  (p.sigX || []).forEach(x => out.push({ label: x.label, name: x.name, x: x.id }));
  return out;
}

/* ---------- Neues Protokoll anlegen (immer im neuen Format) ---------- */
const _p2Make = makeProtocol;
makeProtocol = function (st, c, kind, user, opt) {
  opt = opt || {};
  if (!DB || !DB.objects || window.MP_LEGACY_PROTO) return _p2Make(st, c, kind, user, opt); // Beispieldaten vor dem Laden / Tests des Altformats
  const p = _p2Make(st, c, kind, user, { ...opt, defects: {}, closing: false });
  return p2Convert(p, st, c, kind, opt);
};
function p2Convert(p, st, c, kind, opt) {
  const o = objBy(c.objectId), H = o && typeof hoEnsure === "function" ? hoEnsure(o) : null;
  const g = p.sections.find(s => s.type === "fields"), gv = l => { const it = g && g.items.find(i => i.label.toLowerCase().startsWith(l)); return it ? (g.values[it.id] || "") : ""; };
  const present = [];
  p2Split(gv("anwesend vermieter")).forEach(n => present.push({ name: n, role: "Vermieter", on: true }));
  p2Split(gv("anwesend mieter")).forEach(n => present.push({ name: n, role: "Mieter", on: true }));
  if (gv("anwesend makler")) present.push({ name: gv("anwesend makler"), role: "Makler", on: true });
  const rd = kind === "Einzug" ? (fieldVal(c, "Mietbeginn") || fieldVal(c, "Verfügbar ab")) : "";
  p.head = { time: "", rentDate: rd ? new Date(rd + "T10:00").getTime() : null, present, newAddr: { street: "", city: "" }, saveAddr: true };
  const rs = p2Sec(p, "rooms");
  if (rs) { rs.items = []; rs.rooms = rs.rooms.map(r => { const hr = H && H.rooms.find(x => x.id === r.hoRid); const kn = hr && parseInt(hr.key); return p2Room({ id: r.id, name: r.name, hoRid: r.hoRid, checked: false, key: kn ? { s: "ja", n: String(kn), label: "" } : { s: "na", n: "", label: "" } }); }); }
  // Bereiche wie „Einbauküche & Geräte“ werden zu eigenen Mängel-Bereichen
  const areas = p.sections.filter(s => s.type === "checklist").map(s => p2Room({ id: uid(), name: s.title, area: true, checked: false }));
  if (rs) rs.rooms.push(...areas);
  p.sections = p.sections.filter(s => ["rooms", "meters", "keys"].includes(s.type));
  const ks = p2Sec(p, "keys"); if (ks) Object.values(ks.values).forEach(v => { if (v && !v.ok) v.ok = (parseInt(v.n) || 0) > 0 ? "ja" : "nein"; });
  p.extra = { state: "", notes: "", missing: "", missingBy: null, wv: true, reno: (H && H.reno) || "", attach: "", other: "" };
  p.sigX = []; p.fmt = 2; p.v = (window.ENV && ENV.version) || "2.7.0";
  // Übernahme aus Basisprotokoll (neues oder bisheriges Format)
  const base = opt.base ? DB.protocols.find(x => x.id === opt.base) : null;
  if (base && rs) {
    const dec = opt.defects || {};
    hoDefects(base).forEach(d => {
      const how = dec[d.key]; if (!how) return;
      let r = rs.rooms.find(x => d.r && d.r.hoRid && x.hoRid === d.r.hoRid) || rs.rooms.find(x => x.name === d.area);
      if (!r) { r = p2Room({ id: uid(), name: d.area, area: !d.r || !!d.r.area || (d.s && d.s.type === "checklist"), checked: false }); rs.rooms.push(r); }
      const label = d.i && d.i.label || "", note = d.v && d.v.note || "";
      const text = d.text || (/^(weiterer mangel|mangel|anmerkung)$/i.test(label) ? note : [label, note].filter(Boolean).join(": "));
      if (how === "take") { const ph = opt.withPhotos ? [...((d.v && d.v.photos) || [])] : []; r.defects.push({ id: uid(), text, photos: ph, photosFrom: [...ph], from: (d.v && d.v.from) || base.no }); }
      else (r.fixed = r.fixed || []).push({ text, from: base.no });
    });
    if (opt.closing) p.extra.other = P2(base) ? (base.extra.other || "") : hoClosing(base).map(x => x.val).join("\n");
    if (P2(base) && base.extra.reno && !p.extra.reno) p.extra.reno = base.extra.reno;
  }
  p2Mirror(p); return p;
}

/* ---------- Auswertungen für bestehende Funktionen (Übergabe-Verlauf, Statistik, Fotos) ---------- */
{
  const _d = hoDefects; hoDefects = function (p) {
    if (!P2(p)) return _d(p);
    const s = p2Sec(p, "rooms"), out = [];
    p2Rooms(p).forEach(r => r.defects.forEach((df, k) => out.push({ s, r, i: { label: "Mangel " + (k + 1) }, v: { z: "Mängel", note: df.text, photos: df.photos || [], from: df.from }, area: r.name, key: "d2|" + r.name + "|" + df.id, text: df.text })));
    return out;
  };
  const _f = hoFixed; hoFixed = function (p) { if (!P2(p)) return _f(p); const out = []; p2Rooms(p).forEach(r => (r.fixed || []).forEach(f => out.push({ area: r.name, i: { label: f.text }, v: { fixedFrom: f.from, fixedNote: "" } }))); return out; };
  const _cl = hoClosing; hoClosing = function (p) { if (!P2(p)) return _cl(p); return p.extra && p.extra.other ? [{ s: { title: "Abschluss" }, i: { label: "Sonstige Bemerkungen" }, val: p.extra.other }] : []; };
  const _t = hoTenant; hoTenant = function (p) { return P2(p) ? p2Tenants(p).join(", ") : _t(p); };
  const _st = protoStats; protoStats = function (p) {
    if (!P2(p)) return _st(p);
    let tot = 0, done = 0; const ms = p2Sec(p, "meters"), ks = p2Sec(p, "keys");
    p2Rooms(p).forEach(r => { tot++; if (r.checked || r.defects.length) done++; });
    if (ms) ms.items.forEach(i => { tot++; const v = ms.values[i.id] || {}; if (v.na || v.stand) done++; });
    if (ks) ks.items.forEach(i => { tot++; const v = ks.values[i.id] || {}; if (v.ok === "nein" || (v.n !== undefined && v.n !== "")) done++; });
    const def = p2Defs(p); return { tot, done, def, pc: tot ? Math.round(done / tot * 100) : 0 };
  };
  const _cp = countPhotos; countPhotos = function (p) {
    if (!P2(p)) return _cp(p);
    let n = 0; p2Rooms(p).forEach(r => { n += r.photos.length; r.defects.forEach(d => n += (d.photos || []).length); });
    const ms = p2Sec(p, "meters"); if (ms) Object.values(ms.values).forEach(v => { if (v && !v.na) n += (v.photos || []).length; });
    (p.manuals || []).forEach(m => n += (m.photos || []).length); return n;
  };
  // Nach der Unterschrift: Bereiche (Einbauküche …) nicht als neue Räume vorschlagen; letzte Renovierung ans Objekt
  const _diff = hoDiff; hoDiff = function (p) {
    let out = _diff(p); if (!P2(p)) return out;
    const areas = new Set(p2Rooms(p).filter(r => r.area).map(r => r.name)); out = out.filter(d => !(d.k === "radd" && areas.has(d.name)));
    const c = caseBy(p.caseId), o = c && objBy(c.objectId), H = o && hoEnsure(o);
    if (H && p.extra.reno && p.extra.reno !== (H.reno || "")) out.push({ k: "reno", label: "Letzte Renovierung", detail: `${H.reno || "–"} → ${p.extra.reno}`, val: p.extra.reno, on: true });
    return out;
  };
  const _ap = hoApply; hoApply = function (p, list) { _ap(p, list); const o = objBy(caseBy(p.caseId).objectId), H = hoEnsure(o); list.forEach(d => { if (d.k === "reno") H.reno = d.val; }); };
}

/* ---------- Ausdruck: alle Protokolle über die PDF-Engine ---------- */
// Beispielprotokolle der Design-Vorschau (nicht gespeichert) laufen weiter über die HTML-Vorschau
const P2_HTMLDOC = buildProtoDoc;
{ const _bp = buildProtoDoc; buildProtoDoc = function (p) { if (window.MP_LEGACY_PROTO || !pById(p.id)) return _bp(p); return { __pp: p.id, toString() { return ""; } }; }; }
// Einstellungen → Design: Vorschau der Gestaltung (Farben, Logo, Schrift) weiter als HTML-Muster
{ const _sd = sampleDoc; sampleDoc = function () { if (DDOC === "report") return _sd(); const p = DB.protocols.find(x => !P2(x) && x.status === "signed") || DB.protocols.find(x => !P2(x)); if (p) return P2_HTMLDOC(p); const c = DB.cases.find(x => x.type === "rent"); window.MP_LEGACY_PROTO = true; try { return P2_HTMLDOC(makeProtocol(DB.settings, c, "Einzug", DB.ui.user)); } finally { window.MP_LEGACY_PROTO = false; } }; }
// vor jedem Speichern: Spiegel für Geräte mit 2.6 aktuell halten (auch bei Änderungen außerhalb der Erfassung)
{ const _fl = flush; flush = function () { try { (DB && DB.protocols || []).forEach(p => { if (P2(p)) p2Mirror(p); }); } catch (e) {} return _fl.apply(this, arguments); }; }
{ const _pd = printDoc; printDoc = function (html, name) { if (html && typeof html === "object" && html.__pp) return ppPreview(html.__pp); return _pd(html, name); }; }
printProto = function (pid) { const p = pById(pid); if (p.status === "draft") { p.status = "ready"; save(); render(); } ppPreview(pid); };
storeSignedPdf = async function (p) {
  const c = caseBy(p.caseId), f = DB.settings.fields.rent.find(x => x.label === "Übergabeprotokoll"), rel = folderRel(c, c.type, f || { label: "Übergabeprotokoll" });
  const bytes = await ppPdf(p); if (PPMISS) toast(`Achtung: ${PPMISS} Foto(s) waren auf diesem Gerät nicht verfügbar und fehlen im abgelegten PDF.`);
  const r = await api.pdfBytes({ name: ppName(p, "_digital_signiert"), rel, open: false, b64: ppB64(bytes) });
  const ref = { n: r.file.split(/[\\/]/).pop(), p: r.rel }; p.signed = [...p.signed, ref]; p.pdf = ref;
  if (f) c.files[f.id] = [...(c.files[f.id] || []), ref]; save(); render(); return ref;
};

/* ---------- Erfassung (Touch) ---------- */
{
  const _cp = capPages; capPages = function (p) {
    if (!P2(p)) return _cp(p);
    const rs = p2Sec(p, "rooms"), ms = p2Sec(p, "meters"), ks = p2Sec(p, "keys"), pg = [{ t: "head", title: "Allgemeines", sub: p.kind === "Auszug" ? "Kopf & neue Anschrift" : "Kopfdaten" }];
    p2Rooms(p).forEach(r => pg.push({ t: "room", s: rs, r, title: r.name, sub: r.area ? "Bereich" : "Raum" }));
    if (ms) pg.push({ t: "meters", s: ms, title: ms.title || "Zählerstände", sub: "Zähler" });
    if (ks) pg.push({ t: "keys", s: ks, title: "Schlüssel", sub: "Schlüssel & Zubehör" });
    pg.push({ end: true, title: "Abschluss", sub: "Angaben & Unterschrift" }); return pg;
  };
  const _ps = pageStat; pageStat = function (pg) {
    if (!pg.t && !pg.end) return _ps(pg); if (pg.end) return null;
    const p = pById(CAP && CAP.pid); if (!p) return { t: 1, d: 0, def: 0 };
    if (pg.t === "head") return { t: 1, d: (p.head.present || []).some(x => x.on !== false) ? 1 : 0, def: 0 };
    if (pg.t === "room") return { t: 1, d: pg.r.checked || pg.r.defects.length ? 1 : 0, def: pg.r.defects.length };
    let t = 0, d = 0; pg.s.items.forEach(i => { t++; const v = pg.s.values[i.id] || {}; if (pg.t === "meters" ? (v.na || v.stand) : (v.ok === "nein" || (v.n !== undefined && v.n !== ""))) d++; });
    return { t, d, def: 0 };
  };
  const _dc = drawCap; drawCap = function () { const p = CAP && pById(CAP.pid); if (P2(p)) return p2DrawCap(p); return _dc(); };
}
const p2Inp = (key, val, o = {}) => `<input class="cin" data-p2="${key}" value="${esc(val == null ? "" : val)}" ${o.ph ? `placeholder="${esc(o.ph)}"` : ""} ${o.type ? `type="${o.type}"` : ""} ${o.mode ? `inputmode="${o.mode}"` : ""} ${o.style ? `style="${o.style}"` : ""} ${o.label ? `aria-label="${esc(o.label)}"` : ""}>`;
const p2Ta = (key, val, ph, h = 80) => `<textarea class="cin" data-p2="${key}" placeholder="${esc(ph || "")}" style="min-height:${h}px">${esc(val || "")}</textarea>`;
const p2Iso = t => t ? isoD(t) : "";
function p2DrawCap(p) {
  const c = caseBy(p.caseId), pages = capPages(p); CAP.idx = Math.max(0, Math.min(CAP.idx, pages.length - 1));
  const pg = pages[CAP.idx], st = protoStats(p), H = p.head, ex = p.extra;
  let el = document.getElementById("cap"); if (!el) { el = document.createElement("div"); el.id = "cap"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Protokollerfassung"); document.body.appendChild(el); document.body.style.overflow = "hidden"; }
  const keep = CAP.last === CAP.idx ? (el.querySelector(".capmain") || {}).scrollTop || 0 : 0; CAP.last = CAP.idx;
  let body = "";
  const old = typeof SY !== "undefined" ? p2OldDevices() : [];
  const warn = old.length ? `<div class="banner" style="background:var(--warn-soft);color:var(--warn)">${ic("bell", 'style="width:16px;flex:none"')}<span>${old.map(d => esc(d.name) + " (" + esc(d.version) + ")").join(", ")} ${old.length > 1 ? "haben" : "hat"} noch eine ältere Version. Dort dieses Protokoll bitte nicht unterschreiben oder drucken – zuerst auf 2.7 aktualisieren.</span></div>` : "";
  if (pg.t === "head") {
    body = warn + `<div class="ci"><div class="cil">Übergabe</div><div class="crow two2"><label>Datum<input class="cin" type="date" value="${p2Iso(p.date)}" data-p2="date"></label><label>Uhrzeit${p2Inp("time", H.time, { type: "time" })}</label></div></div>
     <div class="ci"><div class="cil">Anwesende Personen</div><div class="p2chips">${H.present.map((x, k) => `<button class="p2chip ${x.on !== false ? "on" : ""}" onclick="p2Present(${k})">${x.on !== false ? "✓ " : ""}${esc(x.name)}${x.role ? ` <small>${esc(x.role)}</small>` : ""}</button>`).join("")}<button class="p2chip add" onclick="p2PresentAdd()">${ic("plus", 'style="width:14px"')}Person</button></div><div class="hint">Antippen = anwesend / nicht anwesend</div></div>
     <div class="ci"><div class="cil">${p.kind === "Auszug" ? "Mietende" : "Mietbeginn"}</div>${p2Inp("rent", p2Iso(H.rentDate), { type: "date", style: "max-width:220px" })}</div>
     ${p.kind === "Auszug" ? `<div class="ci p2addr"><div class="cil">Neue Anschrift Mieter</div><div class="crow two2"><label>Straße, Hausnr.${p2Inp("street", H.newAddr.street, { ph: "z. B. Bahnhofstraße 12" })}</label><label>PLZ, Ort${p2Inp("city", H.newAddr.city, { ph: "z. B. 84130 Dingolfing" })}</label></div>
       <label class="p2chk"><input type="checkbox" data-p2="saveAddr" ${H.saveAddr ? "checked" : ""}> auch beim Mieter im Fall speichern (Falldaten → „Neue Anschrift Mieter“)</label></div>` : ""}`;
  } else if (pg.t === "room") {
    const r = pg.r, lock = false;
    body = `${r.area ? "" : `<div class="ci p2key"><div class="cil">Zimmerschlüssel</div><div class="crow" style="flex-wrap:wrap;gap:10px"><div class="zb">${[["ja", "Ja"], ["nein", "Nein"], ["na", "entfällt"]].map(([k, l]) => `<button class="z ${r.key.s === k ? "on" : ""}" onclick="p2Key('${r.id}','${k}')">${l}</button>`).join("")}</div>
       ${r.key.s === "ja" ? `<label class="p2inl">Anzahl${p2Inp("kn:" + r.id, r.key.n, { type: "number", mode: "numeric", style: "width:80px" })}</label><label class="p2inl">Bezeichnung${p2Inp("kl:" + r.id, r.key.label, { ph: "optional", style: "width:160px" })}</label>` : ""}</div></div>`}
     <h3 class="p2h">Mängel</h3>
     ${r.defects.length ? r.defects.map((d, k) => `<div class="p2def"><div class="p2defh"><span class="p2n">${k + 1}</span>${p2Ta(`dt:${r.id}:${d.id}`, d.text, "Mangel beschreiben …", 56)}<button class="ib" aria-label="Mangel ${k + 1} löschen" onclick="p2DefDel('${r.id}','${d.id}')">${ic("trash")}</button></div>
        ${d.from ? `<div class="hohint">aus ${esc(d.from)} übernommen</div>` : ""}${pxPhotoStrip(d.photos || [], `p2DefPhoto.bind(null,'${r.id}','${d.id}')`, `p2DefPhotoRm.bind(null,'${r.id}','${d.id}')`, lock, true)}</div>`).join("") : `<div class="p2empty">${r.checked ? "" : "Noch keine Mängel erfasst"}</div>`}
     ${(r.fixed || []).map(f => `<div class="hohint ok">✓ behoben seit ${esc(f.from)}: ${esc(f.text)}</div>`).join("")}
     ${r.checked && !r.defects.length ? `<div class="p2ok"><b>✓ Raum geprüft – keine Mängel</b><span class="sp"></span><button class="btn sm" onclick="p2RoomCheck('${r.id}')">rückgängig</button></div>` : ""}
     <div class="p2acts"><button class="capbig pri" onclick="p2DefAdd('${r.id}')">${ic("plus", 'style="width:20px"')}Mangel</button>${!r.defects.length && !r.checked ? `<button class="capbig ok" onclick="p2RoomCheck('${r.id}')">✓ Raum geprüft – keine Mängel</button>` : ""}</div>
     <div class="ci"><div class="cil">Fotos zum Raum <span class="hint">(optional, Zustandsdokumentation)</span></div>${pxPhotoStrip(r.photos, `p2RoomPhoto.bind(null,'${r.id}')`, `p2RoomPhotoRm.bind(null,'${r.id}')`, false, true)}</div>
     <div class="ci"><div class="cil">Bemerkungen / Vereinbarungen / noch auszuführende Arbeiten</div>${p2Ta("agr:" + r.id, r.agr, "z. B. Vermieter tauscht Rollogurt bis 15.12.")}</div>`;
  } else if (pg.t === "meters") {
    const s = pg.s;
    body = s.items.map(i => { const v = s.values[i.id] || {}; return `<div class="ci ${v.na ? "p2na" : v.stand ? "done" : ""}"><div class="crow" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><div class="cil">${esc(i.label)}</div><div class="zb"><button class="z ${!v.na ? "on" : ""}" onclick="p2MeterNa('${i.id}',false)">vorhanden</button><button class="z ${v.na ? "on" : ""}" onclick="p2MeterNa('${i.id}',true)">nicht vorhanden</button></div></div>
      ${v.na ? "" : `<div class="crow two2"><label>Zählernummer${p2Inp("mnr:" + i.id, v.nr)}</label><label>Zählerstand${p2Inp("mst:" + i.id, v.stand, { mode: "decimal" })}${hoPrevHint(v)}</label></div><div class="crow">${photoCell(p, s, i, v, "", false, true)}<span class="hint">Foto vom Zähler als Nachweis</span></div>`}</div>`; }).join("")
      + `<button class="capbtn pxadd" onclick="p2MeterAdd()">${ic("plus", 'style="width:18px"')}Zähler hinzufügen</button>`;
  } else if (pg.t === "keys") {
    const s = pg.s, rows = s.items.map(i => { const v = s.values[i.id] || {}, n = v.n === undefined || v.n === "" ? "" : parseInt(v.n) || 0; return `<tr><td><b>${esc(i.label)}</b></td><td><div class="zb sm"><button class="z ${v.ok !== "nein" && v.ok ? "on" : ""}" onclick="p2KeyOk('${i.id}','ja')">Ja</button><button class="z ${v.ok === "nein" ? "on" : ""}" onclick="p2KeyOk('${i.id}','nein')">Nein</button></div></td>
      <td><div class="step2"><button onclick="capKey('${s.id}','${i.id}',-1);p2KeyAuto('${i.id}')" aria-label="weniger">−</button>${p2Inp("kv:" + i.id, n, { type: "number", mode: "numeric", style: "width:56px;text-align:center", label: "Anzahl " + i.label })}<button onclick="capKey('${s.id}','${i.id}',1);p2KeyAuto('${i.id}')" aria-label="mehr">+</button></div></td><td>${p2Inp("kno:" + i.id, v.note, { ph: "Nr. / Bemerkung" })}</td></tr>`; });
    p2Rooms(p).filter(r => !r.area && r.key.s === "ja").forEach(r => rows.push(`<tr class="p2rk"><td>Zimmerschlüssel ${esc(r.name)} <span class="hint">(aus Raum)</span></td><td><div class="zb sm"><button class="z on">Ja</button><button class="z" onclick="p2Key('${r.id}','nein')">Nein</button></div></td>
      <td><div class="step2"><button onclick="p2KeyStep('${r.id}',-1)" aria-label="weniger">−</button>${p2Inp("kn:" + r.id, r.key.n, { type: "number", mode: "numeric", style: "width:56px;text-align:center" })}<button onclick="p2KeyStep('${r.id}',1)" aria-label="mehr">+</button></div></td><td>${p2Inp("kl:" + r.id, r.key.label, { ph: "Bezeichnung" })}</td></tr>`));
    body = `<div class="p2keysum">Insgesamt übergeben: <b>${p2KeysTotal(p)}</b></div><div class="tw"><table class="p2keys"><tr><th>Art</th><th>Übergeben</th><th>Anzahl</th><th>Bemerkung</th></tr>${rows.join("")}</table></div>
      <button class="capbtn pxadd" onclick="p2KeyAdd()">${ic("plus", 'style="width:18px"')}Schlüssel / Zubehör hinzufügen</button>
      <div class="ci"><div class="cil">Fehlende Schlüssel / Nachreichung</div><div class="crow two2"><label>Was fehlt${p2Inp("x:missing", ex.missing, { ph: "z. B. 1 Briefkastenschlüssel" })}</label><label>Nachreichung bis${p2Inp("x:missingBy", p2Iso(ex.missingBy), { type: "date" })}</label></div>
       <label class="p2chk"><input type="checkbox" data-p2="x:wv" ${ex.wv ? "checked" : ""}> Wiedervorlage im Fall anlegen</label></div>`;
  } else {
    const open = pages.filter(x => !x.end).map((x, k) => ({ x, k, st: pageStat(x) })).filter(o => o.st && o.st.d < o.st.t), auto = p2Defs(p) ? "defects" : "none", stv = p2State(p);
    body = `<div class="capsum"><div class="kpi"><div class="l">Erfasst</div><div class="v">${st.done}/${st.tot}</div></div><div class="kpi"><div class="l">Mängel</div><div class="v" style="color:${st.def ? "var(--bad)" : "inherit"}">${st.def}</div></div><div class="kpi"><div class="l">Fotos</div><div class="v">${countPhotos(p)}</div></div></div>
     ${open.length ? `<h3>Noch offen</h3><div class="capopen">${open.map(o => `<button class="capbtn" onclick="capGo(${o.k})">${esc(o.x.title)} <span>${o.st.d}/${o.st.t}</span></button>`).join("")}</div>` : `<div class="banner" style="font-size:16px">${ic("check", 'style="width:20px"')}Alle Räume, Zähler und Schlüssel erfasst.</div>`}
     <div class="ci"><div class="cil">Allgemeiner Zustand bei der Übergabe</div><div class="zb"><button class="z ${stv === "none" ? "on good" : ""}" onclick="p2SetState('none')">keine erkennbaren Mängel</button><button class="z ${stv === "defects" ? "on bad" : ""}" onclick="p2SetState('defects')">dokumentierte Mängel</button></div>
      <div class="hint">${ex.state ? `von Hand gesetzt · <a href="#" onclick="p2SetState('');return false">wieder automatisch</a>` : "automatisch aus den Räumen · antippen zum Überschreiben"}${ex.state && ex.state !== auto ? ` · <b style="color:var(--warn)">weicht von den erfassten Mängeln ab</b>` : ""}</div>
      <div style="margin-top:8px">${p2Ta("x:notes", ex.notes, "Feststellungen / allgemeine Hinweise", 60)}</div></div>
     <div class="ci"><div class="cil">Letzte Renovierung</div>${p2Inp("x:reno", ex.reno, { ph: "z. B. 2024, komplett gestrichen" })}</div>
     <div class="ci"><div class="cil">Fotos angefertigt</div><div>${countPhotos(p) ? `<b>Ja</b> · ${countPhotos(p)} Fotos (im Fotoanhang des PDF)` : "Nein – noch keine Fotos"} <span class="hint">automatisch</span></div></div>
     <div class="ci"><div class="cil">Anlagen</div>${p2Inp("x:attach", ex.attach, { ph: "z. B. Grundriss, Hausordnung" })}${pxManualsHTML(p, true)}</div>
     <div class="ci"><div class="cil">Sonstige Bemerkungen</div>${p2Ta("x:other", ex.other, "", 70)}</div>
     <div class="ci"><div class="cil">Unterschriften</div><div class="p2sigs">${p2SignList(p).map(s => `<span class="p2sig">${esc(s.label)}${s.name ? " – " + esc(s.name) : ""}${s.x ? `<button class="ib" aria-label="Unterschrift entfernen" onclick="p2SigRm('${s.x}')">${ic("x")}</button>` : ""}</span>`).join("")}</div>
      <button class="capbtn" onclick="p2SigAdd()">${ic("plus", 'style="width:18px"')}Unterschrift</button> <span class="hint">z. B. Zeuge/Zeugin, weitere anwesende Person</span></div>
     <div class="capfinal"><button class="capbig ghost" onclick="ppPreview('${p.id}')">${ic("print", 'style="width:22px"')}Druckvorschau</button><button class="capbig pri" onclick="p2Finish()">${ic("edit", 'style="width:22px"')}Fertig → Unterschrift</button></div>`;
  }
  el.innerHTML = `<div class="caphead"><button class="capx" onclick="closeCap()" aria-label="Schließen">${ic("x", 'style="width:24px;height:24px"')}</button>
    <div class="capt"><b>${esc(p.kind)}sprotokoll · ${esc(p.no)}</b><span>${esc(c.title)}</span></div><div class="capprog"><span>${st.done}/${st.tot}${st.def ? ` · <b style="color:var(--bad)">${st.def === 1 ? "1 Mangel" : st.def + " Mängel"}</b>` : ""}</span><div class="progress"><i style="width:${st.pc}%"></i></div></div>
    <button class="capbtn" onclick="capFull()" aria-label="Vollbild">⛶<span class="lbl2"> Vollbild</span></button></div>
   <div class="capbody"><nav class="capnav">${pages.map((x, k) => { const ps = pageStat(x); return `<button class="${k === CAP.idx ? "on" : ""} ${ps && ps.d === ps.t ? "ok" : ""}" onclick="capGo(${k})"><span>${esc(x.title)}<small>${esc(x.sub)}</small></span>${ps ? `<em>${ps.d === ps.t ? (ps.def ? "" : "✓") : x.t === "room" ? "offen" : ps.d + "/" + ps.t}${ps.def ? ` <b>${ps.def}!</b>` : ""}</em>` : `<em>›</em>`}</button>`; }).join("")}</nav>
    <div class="capmain"><div class="capttl"><h2>${esc(pg.title)}</h2><span>${esc(pg.sub)}</span>${pg.t === "room" ? `<button class="capbtn sm" onclick="hoRenameRoom('${p.id}','${pg.s.id}','${pg.r.id}')">${ic("edit", 'style="width:18px"')}Umbenennen</button>` : ""}${pg.t === "room" && !pg.r.defects.length ? "" : ""}</div>${body}</div></div>
   <div class="capfoot"><button class="capbig ghost" ${CAP.idx === 0 ? "disabled" : ""} onclick="capGo(${CAP.idx - 1})">◀ Zurück</button><span>${CAP.idx + 1} / ${pages.length}</span><button class="capbig pri" ${CAP.idx === pages.length - 1 ? "disabled" : ""} onclick="capGo(${CAP.idx + 1})">Weiter ▶</button></div>`;
  const m = el.querySelector(".capmain"); if (m) m.scrollTop = keep;
  const nb = el.querySelector(".capnav button.on"); if (nb) nb.scrollIntoView({ block: "nearest", inline: "center" });
  if (CAP.focus) { const f = el.querySelector(CAP.focus); CAP.focus = null; if (f) { f.focus(); f.scrollIntoView({ block: "center" }); } }
}
// Eingaben übernehmen
function p2Set(p, key, val, chk) {
  const [k, a, b] = key.split(":"), H = p.head, ex = p.extra, rs = p2Sec(p, "rooms"), room = id => rs && rs.rooms.find(r => r.id === id);
  if (k === "date") { if (val) p.date = new Date(val + "T10:00").getTime(); }
  else if (k === "time") H.time = val;
  else if (k === "rent") H.rentDate = val ? new Date(val + "T10:00").getTime() : null;
  else if (k === "street" || k === "city") { H.newAddr[k] = val.trim(); p2SaveAddr(p); }
  else if (k === "saveAddr") { H.saveAddr = chk; p2SaveAddr(p); }
  else if (k === "x") { if (a === "wv") ex.wv = chk; else if (a === "missingBy") ex.missingBy = val ? new Date(val + "T10:00").getTime() : null; else ex[a] = val; }
  else if (k === "agr") { const r = room(a); if (r) r.agr = val; }
  else if (k === "dt") { const r = room(a), d = r && r.defects.find(x => x.id === b); if (d) d.text = val; }
  else if (k === "kn") { const r = room(a); if (r) r.key.n = val === "" ? "" : String(Math.max(0, parseInt(val) || 0)); }
  else if (k === "kl") { const r = room(a); if (r) r.key.label = val; }
  else if (k === "mnr" || k === "mst") { const s = p2Sec(p, "meters"); s.values[a] = { ...(s.values[a] || {}), [k === "mnr" ? "nr" : "stand"]: val }; }
  else if (k === "kv") { const s = p2Sec(p, "keys"), n = val === "" ? "" : String(Math.max(0, parseInt(val) || 0)); s.values[a] = { ...(s.values[a] || {}), n, ok: n === "" ? "" : (+n > 0 ? "ja" : "nein") }; }
  else if (k === "kno") { const s = p2Sec(p, "keys"); s.values[a] = { ...(s.values[a] || {}), note: val }; }
  else return false;
  return true;
}
function p2SaveAddr(p) {
  const H = p.head, c = caseBy(p.caseId); if (!H.saveAddr || p.kind !== "Auszug") return;
  const f = DB.settings.fields.rent.find(x => x.id === "f_newaddr"), a = [H.newAddr.street, H.newAddr.city].filter(Boolean).join(", ");
  if (f && a) c.data[f.id] = a;
}
document.addEventListener("change", e => {
  const key = e.target.dataset && e.target.dataset.p2; if (!key) return;
  const p = CAP && pById(CAP.pid); if (!P2(p)) return;
  if (p2Set(p, key, e.target.value, e.target.checked)) { p2Mirror(p); save(); if (/^(kn|kv|saveAddr|x:wv)/.test(key) || key === "date") setTimeout(() => { if (CAP) drawCap(); }, 0); else p2Head(); }
});
function p2Head() { const p = pById(CAP.pid), st = protoStats(p), el = document.querySelector("#cap .capprog span"); if (el) el.innerHTML = `${st.done}/${st.tot}${st.def ? ` · <b style="color:var(--bad)">${st.def === 1 ? "1 Mangel" : st.def + " Mängel"}</b>` : ""}`; }
const p2P = () => pById(CAP.pid), p2R = rid => p2Rooms(p2P()).find(r => r.id === rid), p2Redraw = () => { p2Mirror(p2P()); save(); drawCap(); };
// Geräte mit 2.6 kennen das neue Format nicht: Mängel und Vereinbarungen zusätzlich als „Anmerkungen“ (r.notes) ablegen,
// damit sie dort angezeigt, gezählt und gedruckt werden. 2.7 liest bei neuen Protokollen nur r.defects / r.agr.
function p2Mirror(p) {
  if (!P2(p) || p.status === "signed") return;
  p2Rooms(p).forEach(r => {
    const want = r.defects.map(d => ({ id: "m" + d.id, type: "defect", text: d.text || "ohne Beschreibung", photos: [...(d.photos || [])], photosFrom: [...(d.photosFrom || [])], ...(d.from ? { from: d.from } : {}), at: 0, mirror: 1 }));
    if (r.agr) want.push({ id: "m-agr-" + r.id, type: "note", text: "Vereinbarungen: " + r.agr, photos: [], at: 0, mirror: 1 });
    if (r.checked && !r.defects.length) want.push({ id: "m-ok-" + r.id, type: "note", text: "Raum geprüft – keine Mängel", photos: [], at: 0, mirror: 1 });
    if (JSON.stringify(r.notes || []) !== JSON.stringify(want)) r.notes = want;
  });
}
function p2OldDevices() { return (SY && SY.devList || []).filter(d => d.id !== (SY.state && SY.state.dev) && d.version && /^2\.[0-6]\./.test(d.version) && Date.now() - (d.lastSeen || 0) < 90 * 864e5); }
function p2Present(k) { const x = p2P().head.present[k]; x.on = x.on === false; p2Redraw(); }
function p2PresentAdd() {
  modal("Anwesende Person", `<div class="form"><label>Name</label><input name="n"><label>Rolle</label><select name="r"><option value="">–</option><option>Vermieter</option><option>Mieter</option><option>Makler</option><option>Zeuge</option><option>Hausverwaltung</option></select></div>`,
    { ok: "Hinzufügen", onOk: ov => { const n = v(ov, "n").trim(); if (!n) throw new Error("Bitte einen Namen eingeben."); p2P().head.present.push({ name: n, role: v(ov, "r"), on: true }); setTimeout(drawCap, 0); } });
}
function p2RoomCheck(rid) { const r = p2R(rid); r.checked = !r.checked; p2Redraw(); }
function p2DefAdd(rid) { const r = p2R(rid), d = { id: uid(), text: "", photos: [] }; r.defects.push(d); r.checked = false; CAP.focus = `[data-p2="dt:${rid}:${d.id}"]`; p2Redraw(); }
function p2DefDel(rid, did) {
  const r = p2R(rid), d = r.defects.find(x => x.id === did); if (!d) return;
  if ((d.text || (d.photos || []).length) && !confirm("Mangel löschen?")) return;
  (d.photos || []).filter(x => !(d.photosFrom || []).includes(x)).forEach(x => { if (!String(x).startsWith("data:")) delFile(x).catch(() => {}); });
  r.defects = r.defects.filter(x => x.id !== did); p2Redraw();
}
async function p2DefPhoto(rid, did, inp) { const p = p2P(), r = p2R(rid), d = r.defects.find(x => x.id === did); d.photos = d.photos || []; await pxAddPhotos(p.id, [...inp.files], null, d.photos, `${r.name} Mangel ${r.defects.indexOf(d) + 1}`); p2Redraw(); }
function p2DefPhotoRm(rid, did, k) { if (!confirm("Foto entfernen?")) return; const d = p2R(rid).defects.find(x => x.id === did), x = d.photos.splice(k, 1)[0]; if (x && !(d.photosFrom || []).includes(x) && !String(x).startsWith("data:")) delFile(x).catch(() => {}); p2Redraw(); }
async function p2RoomPhoto(rid, inp) { const p = p2P(), r = p2R(rid); await pxAddPhotos(p.id, [...inp.files], null, r.photos, `${r.name} Raumfoto`); p2Redraw(); }
function p2RoomPhotoRm(rid, k) { if (!confirm("Foto entfernen?")) return; const x = p2R(rid).photos.splice(k, 1)[0]; if (x && !String(x).startsWith("data:")) delFile(x).catch(() => {}); p2Redraw(); }
function p2Key(rid, s) { const r = p2R(rid); r.key.s = s; if (s === "ja" && !r.key.n) r.key.n = "1"; p2Redraw(); }
function p2KeyStep(rid, d) { const r = p2R(rid); r.key.n = String(Math.max(0, (parseInt(r.key.n) || 0) + d)); p2Redraw(); }
function p2KeyOk(iid, ok) { const s = p2Sec(p2P(), "keys"), cur = s.values[iid] || {}; s.values[iid] = { ...cur, ok, n: ok === "nein" ? "0" : (cur.n && cur.n !== "0" ? cur.n : "1") }; p2Redraw(); }
function p2KeyAuto(iid) { const s = p2Sec(p2P(), "keys"), v = s.values[iid] || {}; v.ok = (parseInt(v.n) || 0) > 0 ? "ja" : "nein"; s.values[iid] = v; p2Redraw(); }
function p2Ask(title, label, ph, fn) { modal(title, `<div class="form"><label>${esc(label)}</label><input name="n" placeholder="${esc(ph)}"></div>`, { ok: "Hinzufügen", onOk: ov => { const n = v(ov, "n").trim(); if (!n) throw new Error("Bitte eine Bezeichnung eingeben."); fn(n); setTimeout(drawCap, 0); } }); }
function p2KeyAdd() { p2Ask("Schlüssel / Zubehör hinzufügen", "Bezeichnung", "z. B. Garagentor-Sender", n => { const s = p2Sec(p2P(), "keys"), id = uid(); s.items.push({ id, label: n, ftype: "text", options: "" }); s.values[id] = { n: "1", ok: "ja", note: "" }; }); }
function p2MeterNa(iid, na) { const s = p2Sec(p2P(), "meters"); s.values[iid] = { ...(s.values[iid] || {}), na: !!na }; p2Redraw(); }
function p2MeterAdd() { p2Ask("Zähler hinzufügen", "Zählerart", "z. B. Strom Wärmepumpe", n => { const s = p2Sec(p2P(), "meters"); s.items.push({ id: uid(), label: n, ftype: "text", options: "" }); }); }
function p2SetState(s) { p2P().extra.state = s; p2Redraw(); }
function p2SigAdd() {
  modal("Weitere Unterschrift", `<div class="form"><label>Rolle</label><select name="l"><option>Zeuge/Zeugin</option><option>Weitere anwesende Person</option><option>Hausverwaltung</option><option>Bevollmächtigte/r</option></select><label>Name</label><input name="n" placeholder="Vor- und Nachname"></div>`,
    { ok: "Hinzufügen", onOk: ov => { const n = v(ov, "n").trim(); if (!n) throw new Error("Bitte einen Namen eingeben."); p2P().sigX.push({ id: uid(), label: v(ov, "l"), name: n }); setTimeout(drawCap, 0); } });
}
function p2SigRm(id) { const p = p2P(); p.sigX = p.sigX.filter(x => x.id !== id); p2Redraw(); }
function p2Finish() { const p = p2P(); p2Wv(p); const id = p.id; closeCap(); chooseSign(id); }
// Wiedervorlage „Schlüssel nachreichen“ im Fall anlegen bzw. aktualisieren
function p2Wv(p) {
  const ex = p.extra; if (!ex.wv || !ex.missing || !ex.missingBy) return;
  let t = ex.wvTask && DB.tasks.find(x => x.id === ex.wvTask);
  if (!t) { t = { id: uid(), kind: "wv", title: "", caseId: p.caseId, due: ex.missingBy, dur: 0, userId: DB.ui.user, actionId: null, done: false, note: "" }; DB.tasks.push(t); ex.wvTask = t.id; }
  t.title = `Schlüssel nachreichen: ${ex.missing} (${p.no})`; t.due = ex.missingBy; save();
}

{ const _cs = chooseSign; chooseSign = function (pid) { const p = pById(pid); if (P2(p)) { p2Mirror(p); p2Wv(p); } return _cs(pid); }; }
{ const _us = uploadSigned; uploadSigned = function (pid, inp) { const p = pById(pid); if (P2(p)) p2Wv(p); return _us(pid, inp); }; }

/* ---------- Digitale Unterschrift (feste Parteien + weitere) ---------- */
{
  const _sd = signDigital; signDigital = function (pid) {
    const p = pById(pid); if (!P2(p)) return _sd(pid);
    const c = caseBy(p.caseId), list = p2SignList(p);
    const ov = modal(`Digitale Unterschrift · ${p.no}`, `<div class="hint" style="margin-bottom:10px">Bitte das Protokoll gemeinsam durchgehen. Danach unterschreibt jede Partei mit Finger, Stift oder Maus im jeweiligen Feld.</div>
     <div class="pads">${list.map((s, i) => `<div class="pad"><div class="padh"><b>${esc(s.label)}</b><button class="btn sm" type="button" data-clr="${i}">Löschen</button></div>
       <canvas data-pad="${i}" width="340" height="130" aria-label="Unterschriftsfeld ${esc(s.label)}"></canvas><input name="n${i}" value="${esc(s.name || "")}" placeholder="Name in Druckbuchstaben"></div>`).join("")}</div>
     <label style="display:flex;gap:8px;align-items:center;margin-top:12px"><input type="checkbox" name="ack"> Der Inhalt des Protokolls wurde gemeinsam durchgesehen und ist vollständig.</label>
     <div class="hint" style="margin-top:6px">Ort: <input name="place" value="${esc((objVal(objBy(c.objectId), "Adresse") || "").split(",").pop().trim().replace(/^\d+\s*/, ""))}" style="width:200px;display:inline-block"></div>
     <div class="hint" style="margin-top:6px">Weitere Unterschriften (z. B. Zeuge) vorher in der Erfassung unter „Abschluss → + Unterschrift“ hinzufügen.</div>`,
    { wide: true, ok: "Unterschriften übernehmen", onOk: ov => {
      if (!v(ov, "ack")) throw new Error("Bitte bestätigen, dass das Protokoll gemeinsam durchgesehen wurde.");
      const sigs = list.map((s, i) => { const cv = ov.querySelector(`[data-pad="${i}"]`); if (!cv._drawn) throw new Error(`Unterschrift fehlt: ${s.label}`); if (!v(ov, "n" + i).trim()) throw new Error(`Bitte Namen angeben: ${s.label}`);
        return { label: s.label, name: v(ov, "n" + i).trim(), img: cv.toDataURL("image/png"), at: Date.now() }; });
      p.sigs = sigs; p.place = v(ov, "place"); p.status = "signed"; p.signMode = "digital"; p.signedAt = Date.now(); cloudLock(p.id); p2Wv(p);
      setTimeout(async () => { try { await storeSignedPdf(p); toast("Unterschriebenes PDF abgelegt"); } catch (e) { toast("PDF konnte nicht abgelegt werden: " + e.message); } askSend(pid); }, 200);
    } });
    ov.querySelectorAll("canvas[data-pad]").forEach(cv => { const ctx = cv.getContext("2d"); ctx.lineWidth = 2.2; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#1b2a4a"; let dn = false;
      const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
      cv.addEventListener("pointerdown", e => { dn = true; cv.setPointerCapture(e.pointerId); const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); });
      cv.addEventListener("pointermove", e => { if (!dn) return; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); cv._drawn = true; });
      cv.addEventListener("pointerup", () => dn = false); cv.addEventListener("pointerleave", () => dn = false); });
    ov.querySelectorAll("[data-clr]").forEach(b => b.onclick = () => { const cv = ov.querySelector(`[data-pad="${b.dataset.clr}"]`); cv.getContext("2d").clearRect(0, 0, cv.width, cv.height); cv._drawn = false; });
  };
}

/* ---------- Ansicht am Fall (Reiter Übergabeprotokoll) ---------- */
{
  const _pv = protoView; protoView = function (c) {
    const ps = DB.protocols.filter(p => p.caseId === c.id).sort((a, b) => a.created - b.created), p = ps.find(x => x.id === PSEL) || ps[ps.length - 1];
    if (!P2(p)) return _pv(c);
    const secs = p.sections, fake = secs.slice(); fake.forEach = () => {}; p.sections = fake;
    let h; try { h = _pv(c); } finally { p.sections = secs; }
    h = h.replace(/<div class="hint">Struktur, Räume, Prüfpunkte[\s\S]*?<\/div>$/, "");
    const old = typeof SY !== "undefined" ? p2OldDevices() : [];
    if (old.length && p.status !== "signed") h += `<div class="banner" style="background:var(--warn-soft);color:var(--warn)">${ic("bell", 'style="width:16px;flex:none"')}<span>${old.map(d => esc(d.name) + " (" + esc(d.version) + ")").join(", ")}: ältere Version – neue Protokolle dort nicht unterschreiben oder drucken, zuerst auf 2.7 aktualisieren.</span></div>`;
    const lock = p.status === "signed", pages = capPages(p), go = k => lock ? "" : `onclick="openCapture('${p.id}',${k})"`, H = p.head, ex = p.extra;
    const pres = H.present.filter(x => x.on !== false).map(x => esc(x.name) + (x.role ? ` <span class="hint">(${esc(x.role)})</span>` : "")).join(", ");
    h += `<div class="card p2view"><h2>Kopfdaten<span class="sp"></span>${lock ? "" : `<button class="btn sm" ${go(0)}>${ic("edit")}Bearbeiten</button>`}</h2>
      <div class="form"><label>Übergabe</label><div>${dt(p.date)}${H.time ? ", " + esc(H.time) + " Uhr" : ""}</div><label>Anwesend</label><div>${pres || "–"}</div>
      <label>${p.kind === "Auszug" ? "Mietende" : "Mietbeginn"}</label><div>${H.rentDate ? dt(H.rentDate) : "–"}</div>
      ${p.kind === "Auszug" ? `<label>Neue Anschrift Mieter</label><div><b>${esc([H.newAddr.street, H.newAddr.city].filter(Boolean).join(", ") || "–")}</b></div>` : ""}
      <label>Allgemeiner Zustand</label><div>${p2State(p) === "defects" ? `<b style="color:var(--bad)">dokumentierte Mängel</b>` : "keine erkennbaren Mängel"}${ex.state ? ' <span class="hint">(von Hand)</span>' : ""}</div></div></div>`;
    h += `<div class="card p2view"><h2>Räume<span class="hint">${p2Rooms(p).filter(r => r.checked || r.defects.length).length}/${p2Rooms(p).length} erfasst · ${hoMg(p2Defs(p))}</span></h2>
      ${p2Rooms(p).map(r => { const k = pages.findIndex(x => x.r === r); return `<div class="p2vr"><div class="p2vrh"><b>${esc(r.name)}</b>${r.area ? "" : `<span class="hint">Zimmerschlüssel: ${esc(p2KeyText(r))}</span>`}<span class="sp"></span>${r.defects.length ? `<span class="tag bad">${hoMg(r.defects.length)}</span>` : r.checked ? `<span class="tag ok">✓ keine Mängel</span>` : `<span class="tag grey">offen</span>`}${lock ? "" : `<button class="ib" aria-label="${esc(r.name)} bearbeiten" ${go(k)}>${ic("edit")}</button>`}</div>
        ${r.defects.map((d, n) => `<div class="p2vd"><b>${n + 1}.</b><span>${esc(d.text || "ohne Beschreibung")}${d.from ? ` <span class="tag grey">seit ${esc(d.from)}</span>` : ""}</span>${(d.photos || []).map(x => `<img src="${psrc(x)}" alt="Foto" onclick="showImg(this.src)">`).join("")}</div>`).join("")}
        ${(r.fixed || []).map(f => `<div class="hohint ok">✓ behoben seit ${esc(f.from)}: ${esc(f.text)}</div>`).join("")}${r.agr ? `<div class="hint">Vereinbarungen: ${esc(r.agr)}</div>` : ""}</div>`; }).join("")}</div>`;
    const ms = p2Sec(p, "meters"), ks = p2Sec(p, "keys");
    if (ms) h += `<div class="card p2view"><h2>Zählerstände<span class="sp"></span>${lock ? "" : `<button class="btn sm" ${go(pages.findIndex(x => x.t === "meters"))}>${ic("edit")}Bearbeiten</button>`}</h2><table class="ptab"><tr><th>Zähler</th><th>Nummer</th><th>Stand</th></tr>${ms.items.map(i => { const v = ms.values[i.id] || {}; return `<tr><td>${esc(i.label)}</td><td>${v.na ? '<span class="hint">nicht vorhanden</span>' : esc(v.nr || "")}</td><td>${v.na ? "" : esc(v.stand || "")}</td></tr>`; }).join("")}</table></div>`;
    if (ks) h += `<div class="card p2view"><h2>Schlüssel<span class="hint">insgesamt ${p2KeysTotal(p)}</span><span class="sp"></span>${lock ? "" : `<button class="btn sm" ${go(pages.findIndex(x => x.t === "keys"))}>${ic("edit")}Bearbeiten</button>`}</h2>${ex.missing ? `<div class="hint" style="margin-bottom:6px">Fehlt: ${esc(ex.missing)}${ex.missingBy ? " · Nachreichung bis " + dt(ex.missingBy) : ""}</div>` : ""}
      <table class="ptab"><tr><th>Art</th><th>Übergeben</th><th>Anzahl</th><th>Bemerkung</th></tr>${ks.items.map(i => { const v = ks.values[i.id] || {}; return `<tr><td>${esc(i.label)}</td><td>${v.ok === "nein" ? "Nein" : v.ok ? "Ja" : "–"}</td><td>${esc(v.n || "")}</td><td>${esc(v.note || "")}</td></tr>`; }).join("")}${p2Rooms(p).filter(r => !r.area && r.key.s === "ja").map(r => `<tr><td>Zimmerschlüssel ${esc(r.name)}</td><td>Ja</td><td>${esc(r.key.n)}</td><td>${esc(r.key.label || "")}</td></tr>`).join("")}</table></div>`;
    h += `<div class="hint">Neues Protokoll nach Büro-Vorlage: je Raum nur Mängel. Räume, Zähler und Schlüssel kommen aus den Übergabe-Stammdaten des Objekts. Hinweistext und Layout unter Einstellungen → Design & Dokumente.</div>`;
    return h;
  };
}

/* ---------- Migration: Feld „Neue Anschrift Mieter“, Hinweistext aus der Büro-Vorlage ---------- */
const P2_LEGAL = "Dieses Protokoll dokumentiert den bei der gemeinsamen Begehung festgestellten Zustand der Mieträume und die tatsächlich erfolgte Schlüsselübergabe. Weitergehende Rechte und Ansprüche der Vertragsparteien bleiben unberührt, soweit sie nicht ausdrücklich und wirksam in diesem Protokoll geregelt werden.";
{
  const _m = migrate; migrate = function () {
    _m(); if (!DB || !DB.settings) return;
    const rent = DB.settings.fields.rent;
    if (rent && !rent.some(f => f.id === "f_newaddr")) { const k = rent.findIndex(f => f.label === "Mietbeginn"); rent.splice(k < 0 ? rent.length : k + 1, 0, { id: "f_newaddr", label: "Neue Anschrift Mieter", type: "text", options: "", required: false, active: true }); }
    const pd = DB.settings.design && DB.settings.design.docs && DB.settings.design.docs.proto;
    // einmalig und nur, wenn noch einer der bisherigen Standardtexte eingetragen ist
    const OLD_LEGAL = ["Mit ihrer Unterschrift bestätigen die Parteien den dokumentierten Zustand der Mietsache sowie die Übergabe der aufgeführten Schlüssel. Weitere Mängel wurden nicht festgestellt."];
    if (pd && !pd.legal27) { if (OLD_LEGAL.includes(pd.legal || "")) pd.legal = P2_LEGAL; pd.legal27 = 1; }
    if (pd && /^Die Mietsache wurde gemeinsam besichtigt\. Der Zustand wurde wie folgt festgestellt:$/.test(pd.intro || "")) pd.intro = "Die Mietsache wurde gemeinsam besichtigt. Der Zustand wurde wie folgt festgestellt.";
  };
}

/* ---------- Einstellungen → Übergabeprotokoll: Hinweis auf das neue Format ---------- */
{ const _vps = vProtoSettings; vProtoSettings = function () {
    return `<div class="banner" style="margin-bottom:12px">${ic("bell", 'style="width:16px;flex:none"')}<span>Neue Protokolle erfassen je Raum nur noch <b>Mängel</b> (nummeriert, mit Fotos) und Vereinbarungen. Räume, Zähler und Schlüssel kommen aus den Übergabe-Stammdaten des Objekts. Prüfpunkte und Zustandswerte unten gelten nur noch für bestehende Protokolle im bisherigen Format; Abschnitte vom Typ „Checkliste“ (z. B. Einbauküche) erscheinen als eigener Bereich mit Mängelliste. Hinweistext und Layout: <a href="#" onclick="SETTAB='design';render();return false">Design &amp; Dokumente</a>.</span></div>` + _vps();
  };
}
