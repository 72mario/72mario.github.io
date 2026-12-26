'use strict';
{
const $ = id => document.getElementById(id);
const START = [49.9, 7.5];
const FARBEN = {
  Buche: '#c99a5b', Eiche: '#e3c93f', Fichte: '#5b7fb5', Douglasie: '#a27bb8', Kiefer: '#d98a7a', Lärche: '#e58fb0', Tanne: '#3f9c9c',
  Etablierung: '#d9ecc4', Qualifizierung: '#a5d07f', Dimensionierung: '#5fa84f', Reife: '#2c7a3f', Generationenwechsel: '#b98a4a'
};
const NOTIZARTEN = ['Allgemein', 'Verkehrssicherung', 'Käferholz', 'Polter', 'Kultur und Pflege', 'Wegeschaden', 'Jagd'];
const zahl = (n, st = 1) => Number.isFinite(+n) ? (+n).toLocaleString('de-DE', { maximumFractionDigits: st }) : '–';

// ---------- Speicher auf dem Gerät ----------
const oeffnen = new Promise((ok, nein) => {
  const r = indexedDB.open('fe-mobil', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('ablage'); r.result.createObjectStore('notizen', { keyPath: 'id' }); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => nein(r.error);
});
oeffnen.catch(() => {});
async function db(lager, art, ...werte) {
  const d = await oeffnen;
  return new Promise((ok, nein) => {
    const t = d.transaction(lager, art.startsWith('get') ? 'readonly' : 'readwrite');
    const r = t.objectStore(lager)[art](...werte);
    t.oncomplete = () => ok(r.result);
    t.onerror = t.onabort = () => nein(t.error);
  });
}

// ---------- Zustand ----------
let revier, flaechen = [], notizen = [], gewaehlt = null, ort = null, wache = null, folgen = false, notizOrt = null;
let ebenen = { flaechen: true, farbe: 'baumart', namen: true, notizen: true, luftbild: false };
const sicht = { x: 0, y: 0, z: 1 };               // Mitte in Web-Mercator-Metern, Meter je Bildpunkt
const R = 6378137;
const merc = (lon, lat) => [R * lon * Math.PI / 180, R * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))];
const geo = (x, y) => [x / R * 180 / Math.PI, (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * 180 / Math.PI];
const karte = $('karte'), stift = karte.getContext('2d');
let breite = 0, hoehe = 0;
const aufSchirm = p => [(p[0] - sicht.x) / sicht.z + breite / 2, (sicht.y - p[1]) / sicht.z + hoehe / 2];
const vomSchirm = (px, py) => [sicht.x + (px - breite / 2) * sicht.z, sicht.y - (py - hoehe / 2) * sicht.z];

// ---------- Hilfen ----------
function bau(tag, text, klasse) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (klasse) e.className = klasse;
  return e;
}
function knopf(text, tun, klasse) {
  const b = bau('button', text, klasse);
  b.type = 'button';
  b.onclick = tun;
  return b;
}
function reihe(...k) { const r = bau('div', null, 'knopfreihe'); r.append(...k); return r; }
let meldeUhr;
function melde(text) {
  $('meldung').textContent = text;
  $('meldung').hidden = false;
  clearTimeout(meldeUhr);
  meldeUhr = setTimeout(() => { $('meldung').hidden = true; }, 5000);
}
function blatt(titel, ...inhalt) {
  $('blatttitel').textContent = titel;
  $('blattinhalt').replaceChildren(...inhalt);
  $('blattinhalt').scrollTop = 0;
  $('blatt').hidden = false;
}
function blattZu() { $('blatt').hidden = true; gewaehlt = null; notizOrt = null; zeichne(); }
const name = f => (f.p.abteilung || '?') + (f.p.waldort || '');

// ---------- Daten ----------
function pruefe(d) {
  if (!d || d.type !== 'FeatureCollection' || !Array.isArray(d.features) || !d.features.length) throw new Error('Die Datei ist kein GeoJSON mit Waldorten.');
  for (const f of d.features) {
    const g = f.geometry;
    if (!f.properties || !g || !['Polygon', 'MultiPolygon'].includes(g.type)) throw new Error('Die Datei enthält Objekte, die keine Waldortflächen sind.');
    for (const poly of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) for (const ring of poly) for (const c of ring)
      if (!(Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 85)) throw new Error('Die Koordinaten sind nicht in Längen- und Breitengrad (WGS84).');
  }
  return d;
}
function setzeRevier(d) {
  revier = d;
  flaechen = d.features.map(f => {
    const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map(p => p.map(r => r.map(c => merc(c[0], c[1]))));
    const alle = polys.flatMap(p => p[0]);
    const xs = alle.map(c => c[0]), ys = alle.map(c => c[1]);
    const box = [xs.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.min(a, b)), xs.reduce((a, b) => Math.max(a, b)), ys.reduce((a, b) => Math.max(a, b))];
    const bestand = Array.isArray(f.properties.bestand) ? f.properties.bestand : [];
    const haupt = bestand.reduce((a, b) => !a || +b.flaeche_ha > +a.flaeche_ha ? b : a, null);
    const flaeche = { p: f.properties, polys, box, bestand, haupt };
    flaeche.mitte = textpunkt(flaeche);
    return flaeche;
  });
  const s = $('datenstand');
  s.className = d.beispiel ? 'beispiel' : '';
  s.textContent = d.beispiel ? 'Beispieldaten – alles erfunden, nicht für den Betrieb' : `${d.name || 'Eigene Daten'}, Stand ${d.stand || 'unbekannt'}`;
}
// Beschriftungspunkt: Mitte des breitesten Schnitts, liegt immer in der Fläche
function textpunkt(f) {
  let best = [(f.box[0] + f.box[2]) / 2, (f.box[1] + f.box[3]) / 2], weit = 0;
  for (let i = 1; i < 10; i++) {
    const y = f.box[1] + (f.box[3] - f.box[1]) * i / 10;
    for (const poly of f.polys) {
      const s = [];
      for (const r of poly) for (let k = 0, j = r.length - 1; k < r.length; j = k++)
        if ((r[k][1] > y) !== (r[j][1] > y)) s.push(r[k][0] + (y - r[k][1]) / (r[j][1] - r[k][1]) * (r[j][0] - r[k][0]));
      s.sort((a, b) => a - b);
      for (let k = 0; k + 1 < s.length; k += 2) {
        const w = (s[k + 1] - s[k]) * (1 - Math.abs(i - 5) / 10);
        if (w > weit) { weit = w; best = [(s[k] + s[k + 1]) / 2, y]; }
      }
    }
  }
  return best;
}
function inFlaeche(f, [x, y]) {
  if (x < f.box[0] || x > f.box[2] || y < f.box[1] || y > f.box[3]) return false;
  return f.polys.some(poly => {
    let drin = false;
    for (const r of poly) for (let i = 0, j = r.length - 1; i < r.length; j = i++)
      if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) drin = !drin;
    return drin;
  });
}
const flaecheBei = p => flaechen.find(f => inFlaeche(f, p));

function zeigeBox(b, rand = 1.12) {
  sicht.x = (b[0] + b[2]) / 2;
  sicht.y = (b[1] + b[3]) / 2;
  sicht.z = Math.max(0.1, (b[2] - b[0]) / breite * rand, (b[3] - b[1]) / hoehe * rand);
  zeichne();
  ladeLuftbild();
}
function zeigeAlles() {
  zeigeBox(flaechen.reduce((a, f) => [Math.min(a[0], f.box[0]), Math.min(a[1], f.box[1]), Math.max(a[2], f.box[2]), Math.max(a[3], f.box[3])], [Infinity, Infinity, -Infinity, -Infinity]));
}

// ---------- Luftbild (amtliches DOP20, braucht Netz) ----------
let bild = null, bildUhr, bildNr = 0;
function ladeLuftbild() {
  clearTimeout(bildUhr);
  if (!ebenen.luftbild) return;
  bildUhr = setTimeout(() => {
    const nr = ++bildNr, [x0, y1] = vomSchirm(0, 0), [x1, y0] = vomSchirm(breite, hoehe), box = [x0, y0, x1, y1];
    const i = new Image(), f = Math.min(2, devicePixelRatio || 1);
    i.onload = () => { if (nr === bildNr) { bild = { i, box }; zeichne(); } };
    i.onerror = () => { if (nr === bildNr) melde('Luftbild nicht erreichbar. Die Karte funktioniert weiter ohne Luftbild.'); };
    i.src = 'https://geo4.service24.rlp.de/wms/rp_dop20.fcgi?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=rp_dop20&STYLES=&CRS=EPSG:3857&FORMAT=image/jpeg'
      + `&BBOX=${box.map(v => v.toFixed(2)).join(',')}&WIDTH=${Math.round(breite * f)}&HEIGHT=${Math.round(hoehe * f)}`;
  }, 350);
}

// ---------- Zeichnen ----------
let bestellt = false;
function zeichne() {
  if (bestellt) return;
  bestellt = true;
  requestAnimationFrame(() => { bestellt = false; male(); });
}
function schrift(text, x, y, groesse, farbe = '#14211b') {
  stift.font = `600 ${groesse}px -apple-system,system-ui,"Segoe UI",sans-serif`;
  stift.textAlign = 'center';
  stift.textBaseline = 'middle';
  stift.lineWidth = 4;
  stift.lineJoin = 'round';
  stift.strokeStyle = '#ffffffe6';
  stift.strokeText(text, x, y);
  stift.fillStyle = farbe;
  stift.fillText(text, x, y);
}
function male() {
  const dpr = devicePixelRatio || 1;
  stift.setTransform(dpr, 0, 0, dpr, 0, 0);
  stift.fillStyle = '#eef1ec';
  stift.fillRect(0, 0, breite, hoehe);
  const foto = ebenen.luftbild && bild;
  if (foto) {
    const [a, b] = aufSchirm([bild.box[0], bild.box[3]]), [c, d] = aufSchirm([bild.box[2], bild.box[1]]);
    stift.drawImage(bild.i, a, b, c - a, d - b);
  }
  if (ebenen.flaechen) for (const f of flaechen) {
    stift.beginPath();
    for (const poly of f.polys) for (const r of poly) {
      r.forEach((c, i) => { const [x, y] = aufSchirm(c); i ? stift.lineTo(x, y) : stift.moveTo(x, y); });
      stift.closePath();
    }
    const farbe = ebenen.farbe !== 'keine' && f.haupt && FARBEN[f.haupt[ebenen.farbe]];
    if (farbe) { stift.globalAlpha = foto ? 0.35 : 0.75; stift.fillStyle = farbe; stift.fill('evenodd'); stift.globalAlpha = 1; }
    stift.lineWidth = f === gewaehlt ? 5 : 1.5;
    stift.strokeStyle = f === gewaehlt ? '#c8102e' : foto ? '#ffe600' : '#17402f';
    stift.stroke();
  }
  if (ebenen.namen) for (const f of flaechen) {
    if ((f.box[2] - f.box[0]) / sicht.z < 26) continue;
    const [x, y] = aufSchirm(f.mitte);
    if (x > -30 && y > -30 && x < breite + 30 && y < hoehe + 30) schrift(name(f), x, y, 15);
  }
  if (ebenen.notizen) for (const n of notizen) {
    const [x, y] = aufSchirm(merc(n.lon, n.lat));
    nadel(x, y, '#c8102e');
  }
  if (notizOrt) nadel(...aufSchirm(notizOrt), '#f2b705');
  if (ort) {
    const [x, y] = aufSchirm(ort.m), r = ort.genau / Math.cos(ort.lat * Math.PI / 180) / sicht.z;
    stift.beginPath(); stift.arc(x, y, Math.max(r, 9), 0, 7); stift.fillStyle = '#0a66ff2e'; stift.fill();
    stift.beginPath(); stift.arc(x, y, 8, 0, 7); stift.fillStyle = '#0a66ff'; stift.fill();
    stift.lineWidth = 3; stift.strokeStyle = '#fff'; stift.stroke();
  }
  const lat = geo(sicht.x, sicht.y)[1], m = sicht.z * Math.cos(lat * Math.PI / 180) * 100;
  $('massstab').textContent = `1 cm Bildschirm ≈ ${zahl(m * 0.64, m < 20 ? 1 : 0)} m`;
  $('quelle').textContent = ebenen.luftbild ? '© GeoBasis-DE / LVermGeoRP 2025' : '';
}
function nadel(x, y, farbe) {
  stift.beginPath();
  stift.moveTo(x, y);
  stift.lineTo(x - 8, y - 16);
  stift.arc(x, y - 19, 9, Math.PI * 0.85, Math.PI * 0.15);
  stift.closePath();
  stift.fillStyle = farbe; stift.fill();
  stift.lineWidth = 2; stift.strokeStyle = '#fff'; stift.stroke();
}

// ---------- Bedienung der Karte ----------
const finger = new Map();
let weg = 0, abstand = 0;
const stelle = e => { const r = karte.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function zoom(faktor, px = breite / 2, py = hoehe / 2) {
  const vorher = vomSchirm(px, py);
  sicht.z = Math.min(200, Math.max(0.1, sicht.z * faktor));
  const nachher = vomSchirm(px, py);
  sicht.x += vorher[0] - nachher[0];
  sicht.y += vorher[1] - nachher[1];
  zeichne();
  ladeLuftbild();
}
karte.addEventListener('pointerdown', e => {
  try { karte.setPointerCapture(e.pointerId); } catch {}
  if (!finger.size) weg = 0;
  finger.set(e.pointerId, stelle(e));
  if (finger.size === 2) { const [a, b] = [...finger.values()]; abstand = Math.hypot(a[0] - b[0], a[1] - b[1]); weg = 99; }
});
karte.addEventListener('pointermove', e => {
  if (!finger.has(e.pointerId)) return;
  const alt = finger.get(e.pointerId), neu = stelle(e), n = finger.size;
  finger.set(e.pointerId, neu);
  weg += Math.hypot(neu[0] - alt[0], neu[1] - alt[1]);
  if (weg < 8) return;
  folgen = false;
  sicht.x -= (neu[0] - alt[0]) * sicht.z / n;
  sicht.y += (neu[1] - alt[1]) * sicht.z / n;
  if (n === 2) {
    const [a, b] = [...finger.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (d > 0 && abstand > 0) zoom(abstand / d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    abstand = d;
  }
  zeichne();
  ladeLuftbild();
});
const los = e => {
  if (!finger.delete(e.pointerId)) return;
  if (e.type === 'pointerup' && !finger.size && weg < 8) tippe(...stelle(e));
};
karte.addEventListener('pointerup', los);
karte.addEventListener('pointercancel', los);
karte.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.2 : 1 / 1.2, ...stelle(e)); }, { passive: false });
function tippe(px, py) {
  if (ebenen.notizen) for (const n of notizen) {
    const [x, y] = aufSchirm(merc(n.lon, n.lat));
    if (Math.hypot(px - x, py - (y - 14)) < 22) return zeigeNotiz(n);
  }
  const p = vomSchirm(px, py), f = flaecheBei(p);
  f ? zeigeWaldort(f, p) : blattZu();
}

// ---------- Blätter ----------
function zeigeWaldort(f, p) {
  gewaehlt = f;
  notizOrt = null;
  const k = bau('div', null, 'kennzahlen'), ha = f.bestand.reduce((s, b) => s + (+b.flaeche_ha || 0), 0);
  const mittel = feld => ha ? f.bestand.reduce((s, b) => s + (+b[feld] || 0) * (+b.flaeche_ha || 0), 0) / ha : NaN;
  for (const [wert, text] of [[zahl(f.p.flaeche_ha) + ' ha', 'Fläche'], [zahl(mittel('vorrat_vfm_ha'), 0), 'Vorrat Vfm/ha'], [zahl(mittel('einschlag_efm_ha'), 0), 'Einschlag Efm/ha']]) {
    const d = bau('div');
    d.append(bau('b', wert), bau('span', text));
    k.append(d);
  }
  const teile = [];
  if (revier.beispiel) teile.push(bau('p', 'Erfundene Beispieldaten', 'leise'));
  teile.push(k, bau('h2', 'Baumarten'));
  for (const b of f.bestand) {
    const d = bau('div', null, 'bestand'), kopf = bau('b'), i = bau('i');
    i.style.background = FARBEN[b.baumart] || '#ccc';
    kopf.append(i, `${b.baumart}, ${zahl(b.alter, 0)} Jahre`);
    d.append(kopf, bau('span', `${b.phase}, ${zahl(b.flaeche_ha)} ha. Vorrat ${zahl(b.vorrat_vfm_ha, 0)} Vfm/ha, Zuwachs ${zahl(b.zuwachs_vfm_ha)} Vfm/ha/J, geplanter Einschlag ${zahl(b.einschlag_efm_ha, 0)} Efm/ha.`));
    teile.push(d);
  }
  if (!f.bestand.length) teile.push(bau('p', 'Keine Bestandesdaten hinterlegt.'));
  if (f.p.waldfunktionen?.length) teile.push(bau('h2', 'Waldfunktionen'), bau('p', [].concat(f.p.waldfunktionen).join(', ')));
  if (f.p.kommentar) teile.push(bau('h2', 'Kommentar'), bau('p', f.p.kommentar));
  const eigene = notizen.filter(n => n.waldort === name(f));
  if (eigene.length) { teile.push(bau('h2', 'Eigene Notizen')); eigene.forEach(n => teile.push(notizzeile(n))); }
  teile.push(reihe(knopf('Notiz an dieser Stelle', () => neueNotiz(p || f.mitte), 'haupt')));
  blatt('Waldort ' + name(f), ...teile);
  zeichne();
}
const zeit = t => new Date(t).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
function notizzeile(n) {
  const d = bau('div', null, 'notiz');
  d.append(bau('b', n.art), bau('div', n.text), bau('div', `${n.waldort ? 'Waldort ' + n.waldort + ', ' : ''}${zeit(n.zeit)}`, 'leise'), reihe(knopf('Auf Karte zeigen', () => {
    const [x, y] = merc(n.lon, n.lat);
    folgen = false;
    ebenen.notizen = true;
    zeigeNotiz(n);
    zeigeBox([x - 150, y - 250, x + 150, y + 50]);
  })));
  return d;
}
function zeigeNotiz(n) {
  gewaehlt = null;
  notizOrt = null;
  let sicher = false;
  const w = knopf('Löschen', async () => {
    if (!sicher) { sicher = true; w.textContent = 'Wirklich löschen?'; return; }
    try { await db('notizen', 'delete', n.id); } catch { return melde('Löschen nicht möglich.'); }
    notizen = notizen.filter(m => m !== n);
    blattZu();
  }, 'weg');
  blatt(n.art, bau('p', n.text), bau('p', `${n.waldort ? 'Waldort ' + n.waldort + ', ' : ''}${zeit(n.zeit)}`, 'leise'), bau('p', `${n.lat.toFixed(5)}, ${n.lon.toFixed(5)}`, 'leise'), reihe(w));
  zeichne();
}
function neueNotiz(p) {
  gewaehlt = null;
  notizOrt = p;
  const f = flaecheBei(p), art = bau('select'), text = bau('textarea');
  NOTIZARTEN.forEach(a => art.append(bau('option', a)));
  text.placeholder = 'Was ist hier zu tun?';
  const feld = (t, e) => { const l = bau('label', null, 'feld'); l.append(bau('span', t), e); return l; };
  blatt('Neue Notiz', bau('p', f ? 'Waldort ' + name(f) : 'Außerhalb der Waldorte', 'leise'), feld('Art', art), feld('Text', text),
    bau('p', 'Bitte keine Namen oder andere Personendaten eintragen.', 'leise'),
    reihe(knopf('Speichern', async () => {
      if (!text.value.trim()) return melde('Bitte zuerst einen Text eingeben.');
      const [lon, lat] = geo(...p);
      const n = { id: Date.now() + '-' + Math.random().toString(36).slice(2, 7), art: art.value, text: text.value.trim(), lat, lon, waldort: f ? name(f) : '', betrieb: revier.name || '', beispiel: !!revier.beispiel, zeit: Date.now() };
      try { await db('notizen', 'put', n); } catch { return melde('Speichern nicht möglich. Ist der private Modus aktiv?'); }
      notizen.push(n);
      blattZu();
      melde('Notiz gespeichert.');
    }, 'haupt')));
  zeichne();
}
function zeigeEbenen() {
  gewaehlt = null;
  const haken = (feld, text) => {
    const l = bau('label', null, 'zeile'), i = bau('input');
    i.type = 'checkbox'; i.checked = ebenen[feld]; i.id = 'e-' + feld;
    i.onchange = () => { ebenen[feld] = i.checked; merkeEbenen(); if (feld === 'luftbild') ladeLuftbild(); };
    l.append(i, text);
    return l;
  };
  const wahl = bau('select');
  for (const [w, t] of [['baumart', 'Baumart (größter Flächenanteil)'], ['phase', 'Entwicklungsphase'], ['keine', 'Nur Grenzen']]) { const o = bau('option', t); o.value = w; wahl.append(o); }
  wahl.value = ebenen.farbe;
  const legende = bau('div');
  const legen = () => {
    const da = new Set(flaechen.map(f => f.haupt?.[ebenen.farbe]).filter(Boolean));
    legende.replaceChildren(...[...da].map(a => { const z = bau('div', null, 'bestand'), i = bau('i'); i.style.background = FARBEN[a] || '#ccc'; z.append(i, a); return z; }));
  };
  wahl.onchange = () => { ebenen.farbe = wahl.value; merkeEbenen(); legen(); };
  const l = bau('label', null, 'feld');
  l.append(bau('span', 'Einfärbung'), wahl);
  legen();
  blatt('Ebenen', haken('flaechen', 'Waldeinteilung'), haken('namen', 'Waldortbezeichnung'), haken('notizen', 'Eigene Notizen'), haken('luftbild', 'Luftbild DOP20, Juni 2025 (braucht Netz)'),
    bau('p', 'Beim Luftbild erfährt der Kartendienst des Landes, welchen Kartenausschnitt du ansiehst. Bestandesdaten und Notizen werden nicht übertragen.', 'leise'), l, legende);
  zeichne();
}
function merkeEbenen() { zeichne(); db('ablage', 'put', ebenen, 'ebenen').catch(() => {}); }
function zeigeListe() {
  gewaehlt = null;
  const l = [...notizen].sort((a, b) => b.zeit - a.zeit);
  blatt(`Notizen (${l.length})`, ...(l.length ? [reihe(knopf('Als Datei sichern', sichere, 'haupt')), ...l.map(notizzeile)] : [bau('p', 'Noch keine Notizen. Tippe unten auf „Neue Notiz“ oder auf einen Waldort.')]));
  zeichne();
}
async function sichere() {
  const inhalt = JSON.stringify({ type: 'FeatureCollection', name: 'FE mobil Notizen', features: notizen.map(({ lat, lon, ...p }) => ({ type: 'Feature', properties: { ...p, zeit: new Date(p.zeit).toISOString() }, geometry: { type: 'Point', coordinates: [lon, lat] } })) }, null, 1);
  const t = new Date(), datei = new File([inhalt], `FE-Notizen_${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [datei] })) {
    try { await navigator.share({ files: [datei] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = bau('a');
  a.href = URL.createObjectURL(datei);
  a.download = datei.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function zeigeDaten() {
  gewaehlt = null;
  const ha = flaechen.reduce((s, f) => s + (+f.p.flaeche_ha || 0), 0);
  const teile = [bau('p', `${revier.name || 'Eigene Daten'}: ${flaechen.length} Waldorte, ${zahl(ha)} ha, Stand ${revier.stand || 'unbekannt'}.`),
    bau('p', 'Eine geladene Datei bleibt auf diesem Gerät. Die App hat keinen Weg, sie ins Internet zu schicken.', 'leise'),
    bau('p', 'Echte Einrichtungsdaten erst laden, wenn das Forstamt schriftlich zugestimmt hat.'),
    reihe(knopf('Revierdatei laden', () => $('datei').click(), 'haupt'))];
  if (revier.beispiel) teile.push(bau('p', 'Zum Ausprobieren des Standorts kann der Musterwald um dich herum gelegt werden.', 'leise'), reihe(knopf('Musterwald hierher legen', () => ort ? legeBeispiel(ort.lat, ort.lon) : melde('Bitte zuerst „Mein Standort“ einschalten.'))));
  else {
    let sicher = false;
    const w = knopf('Revierdaten vom Gerät löschen', () => { if (!sicher) { sicher = true; w.textContent = 'Wirklich löschen?'; return; } legeBeispiel(...START); }, 'weg');
    teile.push(reihe(w));
  }
  blatt('Daten', ...teile);
  zeichne();
}
async function legeBeispiel(lat, lon) {
  setzeRevier(beispielrevier(lat, lon));
  try { await db('ablage', 'put', revier, 'revier'); } catch { melde('Konnte nicht dauerhaft gespeichert werden.'); }
  blattZu();
  zeigeAlles();
}
$('datei').onchange = async e => {
  const d = e.target.files[0];
  e.target.value = '';
  if (!d) return;
  try {
    const neu = pruefe(JSON.parse(await d.text()));
    await db('ablage', 'put', neu, 'revier');
    setzeRevier(neu);
    navigator.storage?.persist?.();
    blattZu();
    zeigeAlles();
    melde(`${flaechen.length} Waldorte geladen.`);
  } catch (f) { melde(f instanceof SyntaxError ? 'Die Datei ist kein gültiges GeoJSON.' : f.message || 'Laden nicht möglich.'); }
};

// ---------- Standort ----------
function standortAus(text) {
  if (wache != null) navigator.geolocation.clearWatch(wache);
  wache = null; ort = null; folgen = false;
  $('b-ort').setAttribute('aria-pressed', 'false');
  if (text) melde(text);
  zeichne();
}
$('b-ort').onclick = () => {
  if (wache != null) {
    if (!folgen && ort) { folgen = true; sicht.x = ort.m[0]; sicht.y = ort.m[1]; zeichne(); ladeLuftbild(); return; }
    return standortAus();
  }
  if (!navigator.geolocation) return melde('Dieses Gerät stellt keinen Standort bereit.');
  folgen = true;
  $('b-ort').setAttribute('aria-pressed', 'true');
  melde('Standort wird gesucht …');
  let erster = true;
  wache = navigator.geolocation.watchPosition(g => {
    const { latitude: lat, longitude: lon, accuracy: genau } = g.coords;
    ort = { lat, lon, genau, m: merc(lon, lat) };
    if (folgen) { sicht.x = ort.m[0]; sicht.y = ort.m[1]; if (erster) sicht.z = Math.min(sicht.z, 3); ladeLuftbild(); }
    if (erster) { const f = flaecheBei(ort.m); melde(`${f ? 'Du stehst in Waldort ' + name(f) : 'Du bist außerhalb der Waldorte'}, Genauigkeit etwa ${zahl(genau, 0)} m.`); erster = false; }
    zeichne();
  }, f => {
    if (f.code === 1) standortAus('Standort nicht erlaubt. Freigabe in den iPhone-Einstellungen unter Datenschutz, Ortungsdienste.');
    else melde('Standort gerade nicht verfügbar.');
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
};

// ---------- Knöpfe ----------
$('b-ebenen').onclick = zeigeEbenen;
$('b-plus').onclick = () => zoom(1 / 1.6);
$('b-minus').onclick = () => zoom(1.6);
$('b-alles').onclick = () => { folgen = false; zeigeAlles(); };
$('b-notiz').onclick = () => neueNotiz(ort ? ort.m : [sicht.x, sicht.y]);
$('b-liste').onclick = zeigeListe;
$('b-daten').onclick = zeigeDaten;
$('blattzu').onclick = blattZu;
$('suche').onsubmit = e => {
  e.preventDefault();
  const s = $('suchtext').value.toLowerCase().replace(/\s/g, '');
  if (!s) return;
  const f = flaechen.find(f => name(f).toLowerCase() === s) || flaechen.find(f => String(f.p.abteilung).toLowerCase() === s);
  if (!f) return melde(`Waldort „${$('suchtext').value}“ nicht gefunden.`);
  $('suchtext').blur();
  folgen = false;
  zeigeWaldort(f);
  const h = f.box[3] - f.box[1];
  zeigeBox([f.box[0], f.box[1] - h * 2, f.box[2], f.box[3]], 1.4);
};

// ---------- Start ----------
const groesse = new ResizeObserver(() => {
  const r = karte.getBoundingClientRect(), dpr = devicePixelRatio || 1, erst = !breite;
  breite = r.width; hoehe = r.height;
  karte.width = Math.round(breite * dpr);
  karte.height = Math.round(hoehe * dpr);
  if (revier) { erst ? zeigeAlles() : (male(), ladeLuftbild()); }
});
(async () => {
  let r;
  try {
    r = await db('ablage', 'get', 'revier');
    notizen = await db('notizen', 'getAll');
    Object.assign(ebenen, await db('ablage', 'get', 'ebenen'));
  } catch { melde('Der Gerätespeicher ist nicht verfügbar. Eingaben gehen beim Schließen verloren.'); }
  setzeRevier(r || beispielrevier(...START));
  if (breite) zeigeAlles();
})();
groesse.observe(karte);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
