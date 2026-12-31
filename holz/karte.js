'use strict';
// Holzaufnahme: Karte, Standort, Revierdatei und Gerätespeicher. Die Polteraufnahme steht in polter.js.
const App = {};
{
const $ = id => document.getElementById(id);
const START = [49.9, 7.5];
const FASSUNG = '4 (31.12.2026)';
const zahl = (n, st = 1) => Number.isFinite(+n) ? (+n).toLocaleString('de-DE', { maximumFractionDigits: st }) : '–';

// ---------- Speicher auf dem Gerät (eigene Datenbank, unabhängig von FE mobil) ----------
const oeffnen = new Promise((ok, nein) => {
  const r = indexedDB.open('holzaufnahme', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('ablage'); };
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
let revier = null, flaechen = [], gewaehlt = null, stelleWahl = null, ort = null, wache = null, folgen = false, bereit = false;
let ebenen = { flaechen: true, namen: true, grund: 'topo' };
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
  $('blatt').classList.remove('voll');
  $('blatttitel').textContent = titel;
  $('blattinhalt').replaceChildren(...inhalt);
  $('blattinhalt').scrollTop = 0;
  $('blatt').hidden = false;
}
function blattZu() { App.polter?.zu(); $('blatt').hidden = true; gewaehlt = stelleWahl = null; zeichne(); }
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
// Aus der Revierdatei wird nur übernommen, was die Karte braucht: Grenzen, Bezeichnung und Fläche. Bestandesdaten bleiben draußen.
function schlank(d) {
  return { type: 'FeatureCollection', name: d.name || '', stand: d.stand || '', features: d.features.map(f => ({ type: 'Feature', properties: { abteilung: f.properties.abteilung, waldort: f.properties.waldort, flaeche_ha: f.properties.flaeche_ha }, geometry: f.geometry })) };
}
function setzeRevier(d) {
  revier = d;
  flaechen = (d?.features || []).map(f => {
    const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map(p => p.map(r => r.map(c => merc(c[0], c[1]))));
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of polys) for (const [x, y] of p[0]) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); }
    const flaeche = { p: f.properties, polys, box };
    flaeche.mitte = textpunkt(flaeche);
    return flaeche;
  });
  $('datenstand').textContent = d ? `${d.name || 'Revierkarte'}, Stand ${d.stand || 'unbekannt'}` : 'Noch keine Revierkarte, laden unter „Daten“';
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
  const b = [Infinity, Infinity, -Infinity, -Infinity], nimm = c => { b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[2]); b[3] = Math.max(b[3], c[3]); };
  flaechen.forEach(f => nimm(f.box));
  if (!flaechen.length) for (const [lon, lat] of App.polter?.orte() || []) { const [x, y] = merc(lon, lat); nimm([x - 200, y - 200, x + 200, y + 200]); }
  if (b[0] === Infinity) { const [x, y] = merc(START[1], START[0]); nimm([x - 6000, y - 6000, x + 6000, y + 6000]); }
  zeigeBox(b);
}

// ---------- Hintergrund: Luftbild DOP20 oder Topographische Karte des Landes (braucht Netz) ----------
let bild = null, bildUhr, bildNr = 0;
function ladeLuftbild() {
  clearTimeout(bildUhr);
  if (ebenen.grund === 'ohne') return;
  bildUhr = setTimeout(() => {
    const nr = ++bildNr, [x0, y1] = vomSchirm(0, 0), [x1, y0] = vomSchirm(breite, hoehe), box = [x0, y0, x1, y1], f = Math.min(2, devicePixelRatio || 1);
    const dienst = ebenen.grund === 'luft' ? 'rp_dop20' : sicht.z < 9 ? 'rp_dtk25' : 'rp_dtk50';
    const adresse = `https://geo4.service24.rlp.de/wms/${dienst}.fcgi?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${dienst}&STYLES=&CRS=EPSG:3857&FORMAT=image/jpeg`
      + `&BBOX=${box.map(v => v.toFixed(2)).join(',')}&WIDTH=${Math.round(breite * f)}&HEIGHT=${Math.round(hoehe * f)}`;
    const hole = versuch => {
      const i = new Image();
      i.onload = () => { if (nr === bildNr) { bild = { i, box }; zeichne(); } };
      i.onerror = () => {
        if (nr !== bildNr) return;
        if (versuch < 3) setTimeout(() => { if (nr === bildNr && ebenen.grund !== 'ohne') hole(versuch + 1); }, versuch * 1200);
        else melde('Kartenbild nicht erreichbar. Die Karte funktioniert weiter ohne Hintergrund.');
      };
      i.src = adresse + (versuch > 1 ? '&VERSUCH=' + versuch : '');
    };
    hole(1);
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
  const foto = ebenen.grund !== 'ohne' && bild;
  if (foto) {
    const [a, b] = aufSchirm([bild.box[0], bild.box[3]]), [c, d] = aufSchirm([bild.box[2], bild.box[1]]);
    stift.drawImage(bild.i, a, b, c - a, d - b);
  }
  const [l0, u0] = vomSchirm(0, hoehe), [l1, u1] = vomSchirm(breite, 0);
  if (ebenen.flaechen) for (const f of flaechen) {
    if (f.box[0] > l1 || f.box[2] < l0 || f.box[1] > u1 || f.box[3] < u0) continue;
    stift.beginPath();
    for (const poly of f.polys) for (const r of poly) {
      r.forEach((c, i) => { const [x, y] = aufSchirm(c); i ? stift.lineTo(x, y) : stift.moveTo(x, y); });
      stift.closePath();
    }
    stift.lineWidth = f === gewaehlt ? 5 : 1.5;
    stift.strokeStyle = f === gewaehlt ? '#c8102e' : foto && ebenen.grund === 'luft' ? '#ffe600' : '#17402f';
    stift.stroke();
  }
  if (ebenen.namen) for (const f of flaechen) {
    if ((f.box[2] - f.box[0]) / sicht.z < 26) continue;
    const [x, y] = aufSchirm(f.mitte);
    if (x > -30 && y > -30 && x < breite + 30 && y < hoehe + 30) schrift(name(f), x, y, 15);
  }
  App.polter?.male(stift);
  if (stelleWahl) nadel(...aufSchirm(stelleWahl), '#f2b705');
  if (ort) {
    const [x, y] = aufSchirm(ort.m), r = ort.genau / Math.cos(ort.lat * Math.PI / 180) / sicht.z;
    stift.beginPath(); stift.arc(x, y, Math.max(r, 9), 0, 7); stift.fillStyle = '#0a66ff2e'; stift.fill();
    stift.beginPath(); stift.arc(x, y, 8, 0, 7); stift.fillStyle = '#0a66ff'; stift.fill();
    stift.lineWidth = 3; stift.strokeStyle = '#fff'; stift.stroke();
  }
  const lat = geo(sicht.x, sicht.y)[1], m = sicht.z * Math.cos(lat * Math.PI / 180) * 100;
  $('massstab').textContent = `1 cm Bildschirm ≈ ${zahl(m * 0.64, m < 20 ? 1 : 0)} m`;
  $('quelle').textContent = ebenen.grund === 'ohne' ? '' : `© GeoBasis-DE / LVermGeoRP ${ebenen.grund === 'topo' ? new Date().getFullYear() : 2025}`;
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
  const p = vomSchirm(px, py);
  if (App.polter?.setze(p) || App.polter?.tippe(px, py)) return;
  zeigeStelle(p);
}

// ---------- Blätter ----------
function zeigeStelle(p, f = flaecheBei(p)) {
  gewaehlt = f || null;
  stelleWahl = p;
  blatt(f ? 'Abteilung ' + name(f) : 'Stelle auf der Karte', bau('p', f ? `${zahl(f.p.flaeche_ha, 2)} ha` : flaechen.length ? 'Außerhalb der Revierkarte' : 'Keine Revierkarte geladen', 'leise'), bau('p', 'Liegt hier ein Polter?'),
    reihe(knopf('Raummaß aufnehmen', () => App.polter.beginne('raum', p), 'haupt'), knopf('Stammholz aufnehmen', () => App.polter.beginne('stamm', p), 'haupt')));
  zeichne();
}
function zeigeEbenen() {
  gewaehlt = stelleWahl = null;
  const haken = (feld, text) => {
    const l = bau('label', null, 'zeile'), i = bau('input');
    i.type = 'checkbox'; i.checked = ebenen[feld];
    i.onchange = () => { ebenen[feld] = i.checked; merkeEbenen(); };
    l.append(i, text);
    return l;
  };
  const grund = bau('select');
  for (const [w, t] of [['topo', 'Landesvermessung, Topographische Karte'], ['luft', 'Luftbild DOP20, Juni 2025'], ['ohne', 'Ohne']]) { const o = bau('option', t); o.value = w; grund.append(o); }
  grund.value = ebenen.grund;
  grund.onchange = () => { ebenen.grund = grund.value; bild = null; bildNr++; merkeEbenen(); ladeLuftbild(); };
  blatt('Karte', eingabe('Hintergrund (braucht Netz)', grund), haken('flaechen', 'Revierkarte: Grenzen'), haken('namen', 'Revierkarte: Abteilungen'),
    bau('p', 'Bei Luftbild und Landeskarte erfährt der Kartendienst des Landes, welchen Kartenausschnitt du ansiehst. Polter und Fotos werden nicht übertragen.', 'leise'));
  zeichne();
}
function merkeEbenen() { zeichne(); db('ablage', 'put', ebenen, 'ebenen').catch(() => {}); }
function tag() { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; }
async function gib(datei) {
  if (navigator.canShare?.({ files: [datei] })) {
    try { await navigator.share({ files: [datei] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = bau('a');
  a.href = URL.createObjectURL(datei);
  a.download = datei.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}
function zeigeDaten() {
  gewaehlt = stelleWahl = null;
  const teile = [bau('h2', 'Revierkarte'), bau('p', revier ? `${revier.name || 'Eigene Karte'}: ${flaechen.length} Flächen, Stand ${revier.stand || 'unbekannt'}.` : 'Noch keine geladen. Du brauchst die Datei „1 Waldeinteilung …“, dieselbe wie in FE mobil. Ohne sie geht alles andere auch.'),
    bau('p', 'Übernommen werden nur Grenzen, Bezeichnung und Fläche. Karte, Polter und Fotos bleiben auf diesem Gerät. Hinaus geht nur die Excel-Datei, wenn du sie teilst.', 'leise'),
    reihe(knopf(revier ? 'Andere Datei laden' : 'Revierdatei laden', () => $('datei').click(), 'haupt'))];
  if (revier) {
    let sicher = false;
    const w = knopf('Revierkarte löschen', async () => {
      if (!sicher) { sicher = true; w.textContent = 'Wirklich löschen?'; return; }
      try { await db('ablage', 'delete', 'revier'); } catch { return melde('Löschen nicht möglich.'); }
      setzeRevier(null); blattZu(); melde('Revierkarte gelöscht. Deine Polter sind noch da.');
    }, 'weg');
    teile.push(reihe(w));
  }
  teile.push(bau('h2', 'App'), bau('p', `Fassung ${FASSUNG}`), bau('p', 'Lösche das Symbol nicht vom Bildschirm, solange Polter darin sind, die nicht gesichert sind. Sonst sind sie weg.', 'leise'), App.polter.sicherTeil());
  blatt('Daten', ...teile);
  zeichne();
}
$('datei').onchange = async e => {
  const d = e.target.files[0];
  e.target.value = '';
  if (!d) return;
  try {
    const neu = schlank(pruefe(JSON.parse(await d.text())));
    await db('ablage', 'put', neu, 'revier');
    setzeRevier(neu);
    navigator.storage?.persist?.();
    blattZu();
    folgen = false;
    zeigeAlles();
    melde(`${flaechen.length} Flächen geladen.`);
  } catch (f) { melde(f instanceof SyntaxError ? 'Die Datei ist kein gültiges GeoJSON.' : f.message || 'Laden nicht möglich.'); }
};
const eingabe = (t, e) => { const l = bau('label', null, 'feld'); l.append(bau('span', t), e); return l; };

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
  standortAn();
};
function standortAn() {
  if (!navigator.geolocation) return melde('Dieses Gerät stellt keinen Standort bereit.');
  folgen = true;
  $('b-ort').setAttribute('aria-pressed', 'true');
  melde('Standort wird gesucht …');
  let erster = true;
  wache = navigator.geolocation.watchPosition(g => {
    const { latitude: lat, longitude: lon, accuracy: genau } = g.coords;
    ort = { lat, lon, genau, m: merc(lon, lat) };
    if (folgen) { sicht.x = ort.m[0]; sicht.y = ort.m[1]; if (erster) sicht.z = Math.min(sicht.z, 3); ladeLuftbild(); }
    if (erster) { const f = flaecheBei(ort.m); melde(`${f ? 'Du stehst in Abteilung ' + name(f) : 'Standort gefunden'}, Genauigkeit etwa ${zahl(genau, 0)} m.`); erster = false; }
    zeichne();
  }, f => {
    if (f.code === 1) standortAus('Standort nicht erlaubt. Freigabe in den iPhone-Einstellungen unter Datenschutz, Ortungsdienste.');
    else melde('Standort gerade nicht verfügbar.');
  }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
}

// ---------- Knöpfe ----------
$('b-ebenen').onclick = zeigeEbenen;
$('b-plus').onclick = () => zoom(1 / 1.6);
$('b-minus').onclick = () => zoom(1.6);
$('b-alles').onclick = () => { folgen = false; zeigeAlles(); };
$('b-daten').onclick = zeigeDaten;
$('blattzu').onclick = blattZu;
$('suche').onsubmit = e => {
  e.preventDefault();
  const s = $('suchtext').value.toLowerCase().replace(/\s/g, '');
  if (!s) return;
  const f = flaechen.find(f => name(f).toLowerCase() === s) || flaechen.find(f => name(f).toLowerCase().replace(/\?$/, '') === s) || flaechen.find(f => String(f.p.abteilung).toLowerCase() === s);
  if (!flaechen.length) return melde('Bitte zuerst unter „Daten“ die Revierkarte laden.');
  if (!f) return melde(`Abteilung „${$('suchtext').value}“ nicht gefunden.`);
  $('suchtext').blur();
  folgen = false;
  zeigeStelle(f.mitte, f);
  const h = f.box[3] - f.box[1];
  zeigeBox([f.box[0], f.box[1] - h * 2, f.box[2], f.box[3]], 1.4);
};

// ---------- Start ----------
const groesse = new ResizeObserver(() => {
  const r = karte.getBoundingClientRect(), dpr = devicePixelRatio || 1, erst = !breite;
  breite = r.width; hoehe = r.height;
  karte.width = Math.round(breite * dpr);
  karte.height = Math.round(hoehe * dpr);
  if (bereit) { erst ? zeigeAlles() : (male(), ladeLuftbild()); }
});
App.start = async () => {                                    // ruft polter.js auf, sobald die Polter gelesen sind
  try {
    setzeRevier(await db('ablage', 'get', 'revier') || null);
    Object.assign(ebenen, await db('ablage', 'get', 'ebenen'));
  } catch { setzeRevier(null); melde('Der Gerätespeicher ist nicht verfügbar. Eingaben gehen beim Schließen verloren.'); }
  bereit = true;
  if (breite) zeigeAlles();
};
groesse.observe(karte);

// ---------- Neue Fassung: beim Start und beim Zurückkehren nachsehen, geladen wird erst auf Knopfdruck ----------
if ('serviceWorker' in navigator) {
  let gewollt = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (gewollt) location.reload(); });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => {
    const zeige = () => { if (r.waiting && r.active) $('neu').hidden = false; };
    $('neu').onclick = () => { gewollt = true; r.waiting ? r.waiting.postMessage('laden') : location.reload(); };
    r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', zeige));
    zeige();
    const pruefen = () => { if (document.visibilityState === 'visible') r.update().then(zeige).catch(() => {}); };
    document.addEventListener('visibilitychange', pruefen);
    pruefen();
  }).catch(() => {});
}

// ---------- Anschluss für polter.js ----------
Object.assign(App, { $, bau, knopf, reihe, eingabe, blatt, blattZu, melde, zahl, db, geo, merc, gib, tag, zeichne, zeigeBox, flaecheBei, name, aufSchirm, schrift, sicht, standortAn, FASSUNG, ort: () => ort, revier: () => revier, nimmRevier: async d => { const neu = schlank(pruefe(d)); await db('ablage', 'put', neu, 'revier'); setzeRevier(neu); }, folgeNicht: () => { folgen = false; } });
}
