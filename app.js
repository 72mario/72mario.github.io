'use strict';
{
const $ = id => document.getElementById(id);
const START = [49.9, 7.5];
const FASSUNG = '6.4 (30.12.2026)';
const FARBEN = {
  Buche: '#c99a5b', Eiche: '#e3c93f', Fichte: '#5b7fb5', Douglasie: '#a27bb8', Kiefer: '#d98a7a', Lärche: '#e58fb0', Tanne: '#3f9c9c',
  Etablierung: '#d9ecc4', Qualifizierung: '#a5d07f', Dimensionierung: '#5fa84f', Reife: '#2c7a3f', Generationenwechsel: '#b98a4a', Zerfallsphase: '#8d6e52', 'Übriges Laubholz': '#8fbf6a', 'Übriges Nadelholz': '#6f8f8a', Blöße: '#f1efe6'
};
// Kürzel der Forsteinrichtung: [Anzeige, Gruppe für die Farbe]
const LB = 'Übriges Laubholz', NB = 'Übriges Nadelholz';
const ARTEN = {
  Bu: ['Buche', 'Buche'], TEi: ['Traubeneiche', 'Eiche'], SEi: ['Stieleiche', 'Eiche'], REi: ['Roteiche', 'Eiche'], Fi: ['Fichte', 'Fichte'], Dou: ['Douglasie', 'Douglasie'], Ki: ['Kiefer', 'Kiefer'],
  eLä: ['Europäische Lärche', 'Lärche'], jLä: ['Japanische Lärche', 'Lärche'], Ta: ['Tanne', 'Tanne'], AGr: ['Abies grandis', 'Tanne'], APr: ['Abies procera', 'Tanne'], üTa: ['Übrige Tannen', 'Tanne'], üNb: ['Übriges Nadelholz', NB],
  Hbu: ['Hainbuche', LB], BAh: ['Bergahorn', LB], SAh: ['Spitzahorn', LB], Es: ['Esche', LB], Erl: ['Erle', LB], Bir: ['Birke', LB], Kir: ['Kirsche', LB], Lin: ['Linde', LB], Asp: ['Aspe', LB], Pap: ['Pappel', LB], Wei: ['Weide', LB],
  Nus: ['Nussbaum', LB], Rob: ['Robinie', LB], Eka: ['Edelkastanie', LB], Meb: ['Mehlbeere', LB], Ülb: ['Übriges Laubholz', LB], Bloesse: ['Blöße', 'Blöße']
};
const PHASEN = { Etb: 'Etablierung', Qua: 'Qualifizierung', Dim: 'Dimensionierung', Rei: 'Reife', Reifephase: 'Reife', Blö: 'Blöße' };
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
let ebenen = { flaechen: true, farbe: 'baumart', namen: true, notizen: true, luftbild: false, zeichnungen: true, farbeLuft: false };
const sicht = { x: 0, y: 0, z: 1, c: 1, s: 0 };   // Mitte in Web-Mercator-Metern, Meter je Bildpunkt, Drehung (Kosinus, Sinus) zum Geraderichten von PDF-Karten
const R = 6378137;
const merc = (lon, lat) => [R * lon * Math.PI / 180, R * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))];
const geo = (x, y) => [x / R * 180 / Math.PI, (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * 180 / Math.PI];
const karte = $('karte'), stift = karte.getContext('2d');
let breite = 0, hoehe = 0;
const aufSchirm = p => { const x = (p[0] - sicht.x) / sicht.z, y = (sicht.y - p[1]) / sicht.z; return [x * sicht.c - y * sicht.s + breite / 2, x * sicht.s + y * sicht.c + hoehe / 2]; };
const vomSchirm = (px, py) => { const x = px - breite / 2, y = py - hoehe / 2; return [sicht.x + (x * sicht.c + y * sicht.s) * sicht.z, sicht.y - (y * sicht.c - x * sicht.s) * sicht.z]; };

// Kartenwahl: '' ist die Waldeinteilung, sonst die Kennung einer PDF-Karte. Notizen und Zeichnungen gehören immer zu genau einer Karte.
let karten = [], aktiv = '', versetzt = null, arbeitet = false, gezogen = null, ortGeaendert = null;
const blattkarte = () => karten.find(k => k.id === aktiv);
const hier = l => l.filter(e => (e.karte || '') === aktiv);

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
// Bestandesdaten stehen in der Revierdatei als Text im Kommentar. Nur vollständig lesbare Einträge werden übernommen.
const EINTRAG = /^(.+?), ([^,]+?)(?:, (–|\d+) J\.)?: ([\d.,]+) ha, Vorrat ([\d.,]+) Efm, Zuwachs ([\d.,]+) Efm\/J, (Einschlag|Ansatz) ([\d.,]+) Efm(?:\/ha)?$/;
function liesBestand(p) {
  const text = String(p.kommentar || ''), m = text.match(/^(.*?) ?Bestandesdaten für den ganzen Waldort(, Zuordnung zur Fläche unsicher)?: (.+)$/s);
  if (Array.isArray(p.bestand) || !m) return { bestand: Array.isArray(p.bestand) ? p.bestand : [], kommentar: text };
  const wert = s => +s.replace(/\./g, '').replace(',', '.'), bestand = [];
  for (const t of m[3].split(' | ')) {
    const e = t.match(EINTRAG);
    if (!e) return { bestand: [], kommentar: text };
    const ha = wert(e[4]), art = ARTEN[e[1]] || [e[1], ''], planung = wert(e[8]);
    bestand.push({ name: art[0], baumart: art[1], phase: PHASEN[e[2]] || e[2], alter: e[3] && e[3] !== '–' ? +e[3] : null, flaeche_ha: ha, vorrat: wert(e[5]), zuwachs: wert(e[6]), einschlag_efm: e[7] === 'Einschlag' ? planung : planung * ha, ansatz: e[7] === 'Ansatz' ? planung : null });
  }
  return { bestand, kommentar: m[1], ganzerWaldort: true, unsicher: !!m[2] };
}
function setzeRevier(d) {
  revier = d;
  flaechen = d.features.map(f => {
    const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map(p => p.map(r => r.map(c => merc(c[0], c[1]))));
    const alle = polys.flatMap(p => p[0]);
    const xs = alle.map(c => c[0]), ys = alle.map(c => c[1]);
    const box = [xs.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.min(a, b)), xs.reduce((a, b) => Math.max(a, b)), ys.reduce((a, b) => Math.max(a, b))];
    const gelesen = liesBestand(f.properties), bestand = gelesen.bestand;
    const haupt = bestand.reduce((a, b) => !a || +b.flaeche_ha > +a.flaeche_ha ? b : a, null);
    const flaeche = { p: f.properties, polys, box, haupt, ...gelesen };
    flaeche.mitte = textpunkt(flaeche);
    return flaeche;
  });
  kopfzeile();
}
function kopfzeile() {
  const s = $('datenstand'), k = blattkarte();
  [sicht.c, sicht.s] = k ? Karten.drehung(k) : [1, 0];
  $('suche').hidden = !!k;
  s.className = k ? 'gross' : revier.beispiel ? 'beispiel' : '';
  s.textContent = k ? k.name : revier.beispiel ? 'Beispieldaten – alles erfunden, nicht für den Betrieb' : `${revier.name || 'Eigene Daten'}, Stand ${revier.stand || 'unbekannt'}`;
  $('b-notiz').textContent = k ? 'Eintragen' : 'Neue Notiz';
  $('b-liste').textContent = k ? 'Einträge' : 'Notizen';
  $('b-alles').textContent = k ? 'Ganze Karte' : 'Revier';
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
const flaecheBei = p => aktiv ? undefined : flaechen.find(f => inFlaeche(f, p));

function zeigeBox(b, rand = 1.12) {
  sicht.x = (b[0] + b[2]) / 2;
  sicht.y = (b[1] + b[3]) / 2;
  sicht.z = Math.max(0.1, (b[2] - b[0]) / breite * rand, (b[3] - b[1]) / hoehe * rand);
  zeichne();
  ladeLuftbild();
}
function zeigeStart() { entwurf?.punkte.length ? zeigeBox(alsFlaeche(entwurf).box.map((v, i) => v + (i < 2 ? -50 : 50)), 1.3) : zeigeAlles(); }
function zeigeAlles() {
  if (aktiv) {
    const b = Karten.blick(blattkarte());
    folgen = false;
    sicht.x = b.x; sicht.y = b.y; sicht.z = Math.max(0.1, b.b / breite * 1.02, b.h / hoehe * 1.02);
    return zeichne();
  }
  zeigeBox(flaechen.reduce((a, f) => [Math.min(a[0], f.box[0]), Math.min(a[1], f.box[1]), Math.max(a[2], f.box[2]), Math.max(a[3], f.box[3])], [Infinity, Infinity, -Infinity, -Infinity]));
}

// ---------- Luftbild auf dem Gerät ----------
// Festes Kachelnetz in Web-Mercator. Stufe 0 fein (nur Wald mit Rand), 1 und 2 grob (ganzes Revier).
const DIENST = 'https://geo4.service24.rlp.de/wms/rp_dop20.fcgi?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=rp_dop20&STYLES=&CRS=EPSG:3857&FORMAT=image/jpeg';
const PIXEL = 1024, STUFEN = [0.6, 2.4, 9.6], RAND = 150, KACHELN_IM_RAM = 36;
const kante = s => STUFEN[s] * PIXEL;
const kachelbox = k => { const [s, x, y] = k.split('/').map(Number), w = kante(s); return [x * w, y * w, (x + 1) * w, (y + 1) * w]; };
let vorhanden = new Set(), bilder = new Map(), ladung = null;
const luftDb = new Promise((ok, nein) => {
  const r = indexedDB.open('fe-mobil-luftbild', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kacheln');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => nein(r.error);
});
luftDb.catch(() => {});
async function luft(art, ...werte) {
  const d = await luftDb;
  return new Promise((ok, nein) => {
    const t = d.transaction('kacheln', art.startsWith('get') ? 'readonly' : 'readwrite'), r = t.objectStore('kacheln')[art](...werte);
    t.oncomplete = () => ok(r.result);
    t.onerror = t.onabort = () => nein(t.error || new Error('Speicher'));
  });
}
function kachelnIn(s, b) {
  const w = kante(s), l = [];
  for (let x = Math.floor(b[0] / w); x * w < b[2]; x++) for (let y = Math.floor(b[1] / w); y * w < b[3]; y++) l.push(`${s}/${x}/${y}`);
  return l;
}
function beruehrt(f, b) {                           // Fläche und Rechteck überschneiden sich
  if (f.box[0] > b[2] || f.box[2] < b[0] || f.box[1] > b[3] || f.box[3] < b[1]) return false;
  if ([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].some(e => inFlaeche(f, e))) return true;
  return f.polys.some(p => p.some(r => r.some((c, i) => {   // Kante gegen Rechteck kappen
    const q = r[(i + 1) % r.length], d = [q[0] - c[0], q[1] - c[1]];
    let t0 = 0, t1 = 1;
    for (const a of [0, 1]) {
      if (!d[a]) { if (c[a] < b[a] || c[a] > b[a + 2]) return false; continue; }
      const u = (b[a] - c[a]) / d[a], v = (b[a + 2] - c[a]) / d[a];
      t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
    }
    return t0 <= t1;
  })));
}
const mitRand = (b, r) => [b[0] - r, b[1] - r, b[2] + r, b[3] + r];
function benoetigt() {
  const l = new Set(), ganz = flaechen.reduce((a, f) => [Math.min(a[0], f.box[0]), Math.min(a[1], f.box[1]), Math.max(a[2], f.box[2]), Math.max(a[3], f.box[3])], [Infinity, Infinity, -Infinity, -Infinity]);
  for (const s of [2, 1]) kachelnIn(s, mitRand(ganz, 500)).forEach(k => l.add(k));
  for (const f of flaechen) for (const k of kachelnIn(0, mitRand(f.box, RAND))) if (!l.has(k) && beruehrt(f, mitRand(kachelbox(k), RAND))) l.add(k);
  return [...l];
}
async function holeKachel(k) {
  for (let v = 1; ; v++) {
    const halt = new AbortController(), uhr = setTimeout(() => halt.abort(), 45000);
    try {
      const a = await fetch(`${DIENST}&BBOX=${kachelbox(k).map(c => c.toFixed(2)).join(',')}&WIDTH=${PIXEL}&HEIGHT=${PIXEL}`, { signal: halt.signal, credentials: 'omit' });
      if (!a.ok || !(a.headers.get('content-type') || '').startsWith('image/')) throw new Error('Kartendienst');
      return await a.arrayBuffer();
    } catch (e) {
      if (v === 3 || ladung?.halt) throw e;
      await new Promise(ok => setTimeout(ok, v * 1500));
    } finally { clearTimeout(uhr); }
  }
}
async function ladeOffline(fortschritt) {
  if (ladung) return;
  const soll = benoetigt(), offen = soll.filter(k => !vorhanden.has(k)), stand = ladung = { halt: false, fertig: soll.length - offen.length, soll: soll.length };
  let fehler = null, wach = null;
  try { wach = await navigator.wakeLock?.request('screen'); } catch {}
  await navigator.storage?.persist?.().catch(() => {});
  const arbeite = async () => {
    while (offen.length && !stand.halt && !fehler) {
      const k = offen.shift();
      try {
        const inhalt = await holeKachel(k);
        if (stand.halt) return;
        try { await luft('put', inhalt, k); } catch (e) { fehler = e?.name === 'QuotaExceededError' ? 'Der Speicher auf dem Handy reicht nicht aus.' : 'Das Luftbild ließ sich nicht speichern.'; return; }
        vorhanden.add(k);
        stand.fertig++;
        fortschritt();
      } catch { if (!stand.halt) fehler = 'Verbindung unterbrochen. Später noch einmal auf „Weiter laden“ tippen, das Geladene bleibt erhalten.'; }
    }
  };
  await Promise.all([1, 2, 3, 4].map(arbeite));
  wach?.release().catch(() => {});
  ladung = null;
  fortschritt();
  if (fehler) melde(fehler);
  else if (!stand.halt) { ebenen.luftbild = true; merkeEbenen(); melde('Fertig. Karte und Luftbild funktionieren jetzt ohne Netz.'); }
  ladeLuftbild();
  zeichne();
}
function kachelbild(k) {
  let b = bilder.get(k);
  if (b) { bilder.delete(k); bilder.set(k, b); return b.fertig ? b.i : null; }
  b = { i: new Image(), fertig: false };
  bilder.set(k, b);
  while (bilder.size > KACHELN_IM_RAM) bilder.delete(bilder.keys().next().value);
  const weg = () => { if (bilder.get(k) === b) bilder.delete(k); };
  luft('get', k).then(inhalt => {
    if (!inhalt) { vorhanden.delete(k); return weg(); }
    const url = URL.createObjectURL(new Blob([inhalt], { type: 'image/jpeg' }));
    b.i.onload = () => { URL.revokeObjectURL(url); b.fertig = true; zeichne(); };
    b.i.onerror = () => { URL.revokeObjectURL(url); weg(); };
    b.i.src = url;
  }).catch(weg);
  return null;
}
const stufeJetzt = () => sicht.z < 1.6 ? 0 : sicht.z < 6.4 ? 1 : 2;
const ausschnitt = () => { const [x0, y1] = vomSchirm(0, 0), [x1, y0] = vomSchirm(breite, hoehe); return [x0, y0, x1, y1]; };
const offlineDa = () => { const l = kachelnIn(stufeJetzt(), ausschnitt()); return l.length < 60 && l.every(k => vorhanden.has(k)); };
function maleKacheln() {
  for (let s = 2; s >= stufeJetzt(); s--) {
    const l = kachelnIn(s, ausschnitt());
    if (l.length > 60) continue;
    for (const k of l) {
      const i = vorhanden.has(k) && kachelbild(k);
      if (!i) continue;
      const b = kachelbox(k), [x0, y0] = aufSchirm([b[0], b[3]]), [x1, y1] = aufSchirm([b[2], b[1]]);
      stift.drawImage(i, x0, y0, x1 - x0 + 0.5, y1 - y0 + 0.5);
    }
  }
}

// ---------- Luftbild live (amtliches DOP20, wo nichts gespeichert ist) ----------
let bild = null, bildUhr, bildNr = 0;
function ladeLuftbild() {
  clearTimeout(bildUhr);
  if (!ebenen.luftbild || aktiv) return;
  if (offlineDa()) { bildNr++; bild = null; return; }
  bildUhr = setTimeout(() => {
    const nr = ++bildNr, [x0, y1] = vomSchirm(0, 0), [x1, y0] = vomSchirm(breite, hoehe), box = [x0, y0, x1, y1], f = Math.min(2, devicePixelRatio || 1);
    const adresse = DIENST + `&BBOX=${box.map(v => v.toFixed(2)).join(',')}&WIDTH=${Math.round(breite * f)}&HEIGHT=${Math.round(hoehe * f)}`;
    const hole = versuch => {
      const i = new Image();
      i.onload = () => { if (nr === bildNr) { bild = { i, box }; zeichne(); } };
      i.onerror = () => {
        if (nr !== bildNr) return;
        if (versuch < 3) setTimeout(() => { if (nr === bildNr && ebenen.luftbild) hole(versuch + 1); }, versuch * 1200);
        else if (!vorhanden.size) melde('Luftbild nicht erreichbar. Die Karte funktioniert weiter ohne Luftbild.');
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
  const pdf = blattkarte(), foto = !pdf && ebenen.luftbild && (bild || vorhanden.size);
  if (pdf) Karten.male(stift, pdf, [sicht.c / sicht.z, sicht.s / sicht.z, sicht.s / sicht.z, -sicht.c / sicht.z, ...aufSchirm([0, 0])], dpr, breite, hoehe, zeichne);
  if (foto) maleKacheln();
  if (foto && bild) {
    const [a, b] = aufSchirm([bild.box[0], bild.box[3]]), [c, d] = aufSchirm([bild.box[2], bild.box[1]]);
    stift.drawImage(bild.i, a, b, c - a, d - b);
  }
  const [l0, u0] = vomSchirm(0, hoehe), [l1, u1] = vomSchirm(breite, 0);
  if (!pdf && ebenen.flaechen) for (const f of flaechen) {
    if (f.box[0] > l1 || f.box[2] < l0 || f.box[1] > u1 || f.box[3] < u0) continue;
    stift.beginPath();
    for (const poly of f.polys) for (const r of poly) {
      r.forEach((c, i) => { const [x, y] = aufSchirm(c); i ? stift.lineTo(x, y) : stift.moveTo(x, y); });
      stift.closePath();
    }
    const farbe = ebenen.farbe !== 'keine' && (!foto || ebenen.farbeLuft) && f.haupt && FARBEN[f.haupt[ebenen.farbe]];
    if (farbe) { stift.globalAlpha = foto ? 0.35 : 0.75; stift.fillStyle = farbe; stift.fill('evenodd'); stift.globalAlpha = 1; }
    stift.lineWidth = f === gewaehlt ? 5 : 1.5;
    stift.strokeStyle = f === gewaehlt ? '#c8102e' : foto ? '#ffe600' : '#17402f';
    stift.stroke();
  }
  if (!pdf && ebenen.namen) for (const f of flaechen) {
    if ((f.box[2] - f.box[0]) / sicht.z < 26) continue;
    const [x, y] = aufSchirm(f.mitte);
    if (x > -30 && y > -30 && x < breite + 30 && y < hoehe + 30) schrift(name(f), x, y, 15);
  }
  if (ebenen.zeichnungen) for (const z of hier(zeichnungen)) if (z.id !== entwurf?.id) maleZeichnung(z);
  if (entwurf) maleZeichnung(entwurf, true);
  if (ebenen.notizen) for (const n of hier(notizen)) {
    const [x, y] = aufSchirm(merc(n.lon, n.lat));
    if (!pdf) { nadel(x, y, '#c8102e'); continue; }
    if (x < -60 || y < -60 || x > breite + 60 || y > hoehe + 60) continue;
    zeichen(stift, n.art, x, y, 15, n === gewaehlt || n === versetzt);
    if (n.name && sicht.z < 9) schrift(n.name, x, y + 26, 13);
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
  $('quelle').textContent = pdf ? 'Quelle siehe Kartenrand' : ebenen.luftbild ? '© GeoBasis-DE / LVermGeoRP 2025' : '';
}
// Jagdliche Zeichen: Farbe und Strichbild in einem Feld von 24 x 24
const JAGD = {
  'Kanzel': ['#17402f', 'M7 5h10v7H7zM5 5l7-3 7 3M8 12l-2 9M16 12l2 9M7 17h10'],
  'Ansitzleiter': ['#17402f', 'M9 21l3-17M15 21l3-17M10 16h6M10.6 12h6M11.3 8h6M5 8h6M5 8v5'],
  'Drückjagdbock': ['#17402f', 'M6 9h12v5H6zM7 14l-1 7M17 14l1 7M6 9V5M18 9V5'],
  'Kirrung': ['#8a4b08', 'M8 9h.1M13 7h.1M17 10h.1M7 14h.1M12 12h.1M16 15h.1M11 17h.1'],
  'Salzlecke': ['#8a4b08', 'M12 21V10M8 4h8v6H8z'],
  'Wildacker': ['#4b7d1c', 'M12 21v-9M12 14C7 14 5 11 5 7c5 0 7 3 7 7M12 11c0-4 2-6 7-6 0 4-2 7-7 7'],
  'Suhle': ['#1c5f9c', 'M3 9c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0'],
  'Wechsel': ['#6a3d9a', 'M4 8h15l-4-4M20 16H5l4 4'],
  'Wildkamera': ['#333333', 'M4 8h4l2-3h4l2 3h4v11H4zM12 10.500a3 3 0 1 0 .01 0'],
  'Wildschaden': ['#c8102e', 'M12 4v10M12 19v.1'],
  'Fallwild, Nachsuche': ['#c8102e', 'M6 6l12 12M18 6L6 18'],
  'Sammelplatz': ['#b8560b', 'M7 21V4l11 4-11 4'],
  'Parkplatz': ['#1c5f9c', 'M9 20V5h4.500a4 4 0 0 1 0 8.500H9'],
  'Sonstiges': ['#555555', 'M12 11.500v1']
};
const formen = Object.fromEntries(Object.entries(JAGD).map(([n, v]) => [n, new Path2D(v[1])]));
function zeichen(st, art, x, y, r, stark) {
  const [farbe] = JAGD[art] || JAGD.Sonstiges, m = r * 1.35 / 24;
  st.save();
  st.beginPath(); st.arc(x, y, r + (stark ? 4 : 0), 0, 7); st.fillStyle = farbe; st.fill();
  st.lineWidth = stark ? 4 : 2; st.strokeStyle = stark ? '#f2b705' : '#fff'; st.stroke();
  st.translate(x - 12 * m, y - 12 * m); st.scale(m, m);
  st.lineWidth = 2.4; st.lineCap = st.lineJoin = 'round'; st.strokeStyle = '#fff'; st.stroke(formen[art] || formen.Sonstiges);
  st.restore();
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
  ziehe = -1;
  if (entwurf && !laeuft && finger.size === 1 && $('blatt').hidden) ziehe = naherPunkt(...stelle(e));
  gezogen && finger.size > 1 ? lasseLos(false) : finger.size === 1 && greife(...stelle(e));
  if (finger.size === 2) { const [a, b] = [...finger.values()]; abstand = Math.hypot(a[0] - b[0], a[1] - b[1]); weg = 99; }
});
karte.addEventListener('pointermove', e => {
  if (!finger.has(e.pointerId)) return;
  const alt = finger.get(e.pointerId), neu = stelle(e), n = finger.size;
  finger.set(e.pointerId, neu);
  weg += Math.hypot(neu[0] - alt[0], neu[1] - alt[1]);
  if (weg < 8) return;
  if (gezogen) {
    const p = vomSchirm(neu[0] + gezogen.dx, neu[1] + gezogen.dy);
    if (gezogen.n) [gezogen.n.lon, gezogen.n.lat] = geo(...p); else { notizOrt = p; ortGeaendert?.(); }
    folgen = false;
    return zeichne();
  }
  if (ziehe >= 0) {
    entwurf.punkte[ziehe] = geo(...vomSchirm(...neu));
    punktWahl = ziehe;
    return zeigeLeiste();
  }
  folgen = false;
  const von = vomSchirm(...alt), bis = vomSchirm(...neu);
  sicht.x -= (bis[0] - von[0]) / n;
  sicht.y -= (bis[1] - von[1]) / n;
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
  if (gezogen) { const war = weg >= 8; lasseLos(e.type === 'pointerup' && war); if (war) return; }
  if (ziehe >= 0) {
    const i = ziehe;
    ziehe = -1;
    if (!entwurf) return;
    if (weg >= 8) return merkeEntwurf();
    if (i === 0 && entwurf.art === 'flaeche' && entwurf.punkte.length > 2) return melde('Die Fläche schließt sich von selbst. Tippe auf „Fertig“.');
    punktWahl = i;
    return zeigeLeiste();
  }
  if (e.type === 'pointerup' && !finger.size && weg < 8) tippe(...stelle(e));
};
karte.addEventListener('pointerup', los);
karte.addEventListener('pointercancel', los);
karte.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.2 : 1 / 1.2, ...stelle(e)); }, { passive: false });
// Das markierte Zeichen (gelbe Nadel oder gelb umrandeter Eintrag) lässt sich mit dem Finger ziehen
function greife(px, py) {
  if (!aktiv || entwurf || versetzt || $('blatt').hidden) return;
  const n = gewaehlt?.karte && 'lon' in gewaehlt ? gewaehlt : null, q = n ? merc(n.lon, n.lat) : notizOrt;
  if (!q) return;
  const [x, y] = aufSchirm(q);
  if (Math.hypot(px - x, py - (n ? y : y - 14)) < 34) gezogen = { n, dx: x - px, dy: y - py, von: n ? [n.lon, n.lat] : [...q] };
}
async function lasseLos(gilt) {
  const g = gezogen;
  gezogen = null;
  const innen = Karten.enthaelt(blattkarte(), g.n ? merc(g.n.lon, g.n.lat) : notizOrt);
  const zurueck = () => { if (g.n) [g.n.lon, g.n.lat] = g.von; else { notizOrt = g.von; ortGeaendert?.(); } zeichne(); };
  if (!gilt || !innen) { zurueck(); if (gilt) melde('Diese Stelle liegt außerhalb der Karte.'); return; }
  if (!g.n) return;
  const neu = { ...g.n, geaendert: Date.now() };
  if (!await merkeEintrag(neu)) return zurueck();
  zeigeEintrag(neu);
  melde('Verschoben und gespeichert.');
}
function tippe(px, py) {
  if (entwurf) {
    if (!$('blatt').hidden) return;
    if (laeuft) return melde('Beim Ablaufen setzt das GPS die Punkte. Zum Tippen erst „Anhalten“.');
    const [x, y] = vomSchirm(px, py);
    return setzePunkt(geo(x, y));
  }
  if (versetzt) return setzeUm(vomSchirm(px, py));
  if (aktiv && notizOrt && !$('blatt').hidden) {       // neuer Eintrag ist offen: Nadel hierher setzen
    const p = vomSchirm(px, py);
    if (!Karten.enthaelt(blattkarte(), p)) return melde('Diese Stelle liegt außerhalb der Karte.');
    notizOrt = p; ortGeaendert?.();
    return zeichne();
  }
  if (ebenen.notizen) {
    const nah = hier(notizen).map(n => { const [x, y] = aufSchirm(merc(n.lon, n.lat)); return [Math.hypot(px - x, py - (aktiv ? y : y - 14)), n]; }).filter(a => a[0] < 22).sort((a, b) => a[0] - b[0])[0];
    if (nah) return zeigeNotiz(nah[1]);
  }
  const z = ebenen.zeichnungen && [...hier(zeichnungen)].reverse().find(z => linieNah(z, px, py));
  if (z) return zeigeZeichnung(z);
  const p = vomSchirm(px, py), f = flaecheBei(p);
  if (f) return zeigeWaldort(f, p);
  const innen = ebenen.zeichnungen && hier(zeichnungen).find(z => zeichnungTrifft(z, p));
  if (innen) return zeigeZeichnung(innen);
  if (!aktiv || !$('blatt').hidden) return blattZu();
  Karten.enthaelt(blattkarte(), p) ? eintrag(p) : melde('Diese Stelle liegt außerhalb der Karte.');
}

// ---------- Blätter ----------
function zeigeWaldort(f, p) {
  gewaehlt = f;
  notizOrt = null;
  const k = bau('div', null, 'kennzahlen'), summe = tun => f.bestand.reduce((s, b) => s + (+tun(b) || 0), 0), ha = summe(b => b.flaeche_ha);
  const kopfwerte = [[zahl(f.p.flaeche_ha, f.ganzerWaldort ? 2 : 1) + ' ha', f.ganzerWaldort ? 'Diese Teilfläche' : 'Fläche']];
  if (f.ganzerWaldort) kopfwerte.push([ha ? zahl(summe(b => b.vorrat) / ha, 0) : '–', 'Vorrat Efm/ha'], [ha ? zahl(summe(b => b.einschlag_efm) / ha, 0) : '–', 'Planung Efm/ha']);
  else if (f.bestand.length) kopfwerte.push([zahl(summe(b => b.vorrat_vfm_ha * b.flaeche_ha) / ha, 0), 'Vorrat Vfm/ha'], [zahl(summe(b => b.einschlag_efm_ha * b.flaeche_ha) / ha, 0), 'Einschlag Efm/ha']);
  for (const [wert, text] of kopfwerte) {
    const d = bau('div');
    d.append(bau('b', wert), bau('span', text));
    k.append(d);
  }
  const teile = [];
  if (revier.beispiel) teile.push(bau('p', 'Erfundene Beispieldaten', 'leise'));
  teile.push(k);
  const eigeneZ = ebenen.zeichnungen && p ? hier(zeichnungen).filter(z => zeichnungTrifft(z, p)) : [];
  if (eigeneZ.length) teile.push(reihe(...eigeneZ.map(z => knopf(`${z.name}: ${kurzwert(z)}`, () => zeigeZeichnung(z)))));
  if (f.ganzerWaldort) {
    teile.push(bau('h2', 'Baumarten im ganzen Waldort'), bau('p', `${zahl(ha)} ha, Vorrat ${zahl(summe(b => b.vorrat), 0)} Efm, Zuwachs ${zahl(summe(b => b.zuwachs))} Efm/J, Planung ${zahl(summe(b => b.einschlag_efm), 0)} Efm.`));
    if (f.unsicher) teile.push(bau('p', 'Unsicher, ob diese Bestandesdaten zu dieser Fläche gehören.', 'warnung'));
  } else teile.push(bau('h2', 'Baumarten'));
  for (const b of f.bestand) {
    const d = bau('div', null, 'bestand'), kopf = bau('b'), i = bau('i');
    i.style.background = FARBEN[b.baumart] || '#ccc';
    kopf.append(i, `${b.name || b.baumart}${b.alter != null ? `, ${zahl(b.alter, 0)} Jahre` : ''}`);
    d.append(kopf, bau('span', f.ganzerWaldort
      ? `${b.phase === b.name ? '' : b.phase + ', '}${zahl(b.flaeche_ha)} ha. Vorrat ${zahl(b.vorrat, 0)} Efm, Zuwachs ${zahl(b.zuwachs)} Efm/J, Planung ${b.ansatz != null ? zahl(b.ansatz, 0) + ' Efm/ha' : zahl(b.einschlag_efm, 0) + ' Efm'}.`
      : `${b.phase}, ${zahl(b.flaeche_ha)} ha. Vorrat ${zahl(b.vorrat_vfm_ha, 0)} Vfm/ha, Zuwachs ${zahl(b.zuwachs_vfm_ha)} Vfm/ha/J, geplanter Einschlag ${zahl(b.einschlag_efm_ha, 0)} Efm/ha.`));
    teile.push(d);
  }
  if (!f.bestand.length) teile.push(bau('p', 'Keine Bestandesdaten hinterlegt.'));
  if (f.p.waldfunktionen?.length) teile.push(bau('h2', 'Waldfunktionen'), bau('p', [].concat(f.p.waldfunktionen).join(', ')));
  if (f.kommentar) teile.push(bau('h2', 'Kommentar'), bau('p', f.kommentar));
  const eigene = hier(notizen).filter(n => n.waldort === name(f));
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
  if (n.karte) return zeigeEintrag(n);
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
  if (aktiv) return eintrag(p);
  gewaehlt = null;
  notizOrt = p;
  const f = flaecheBei(p), art = bau('select'), text = bau('textarea'), feld = eingabe;
  NOTIZARTEN.forEach(a => art.append(bau('option', a)));
  text.placeholder = 'Was ist hier zu tun?';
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
// ---------- Jagdkarte: Einträge ----------
const wo = n => `${n.lat.toFixed(5)}, ${n.lon.toFixed(5)}`;
function rueckeHoch(p) {                             // Stelle über das Blatt schieben, damit sie sichtbar bleibt
  const [x, y] = aufSchirm(p), oben = innerWidth >= 800 ? hoehe : Math.max(60, $('blatt').getBoundingClientRect().top - karte.getBoundingClientRect().top);
  if (y > oben - 45) { sicht.y -= (y - oben * 0.55) * sicht.z; folgen = false; }
  if (x < 30 || x > breite - 30) { sicht.x += (x - breite / 2) * sicht.z; folgen = false; }
}
function eintrag(p, alt) {
  gewaehlt = alt || null;
  notizOrt = alt ? null : p;
  let art = alt?.art || '';
  const titel = bau('input'), text = bau('textarea'), wahl = bau('div', null, 'zeichenwahl');
  titel.maxLength = 40; titel.value = alt?.name || ''; titel.placeholder = 'z. B. Kanzel 3';
  text.value = alt?.text || ''; text.placeholder = 'Zustand, Windrichtung, was ist zu tun?';
  const dpr = devicePixelRatio || 1;
  for (const a in JAGD) {
    const b = knopf('', () => { art = a; for (const c of wahl.children) c.setAttribute('aria-pressed', c === b); }), c = bau('canvas');
    c.width = c.height = 34 * dpr;
    const st = c.getContext('2d');
    st.scale(dpr, dpr);
    zeichen(st, a, 17, 17, 15);
    b.append(c, bau('span', a));
    b.setAttribute('aria-pressed', a === art);
    wahl.append(b);
  }
  const stellentext = bau('p', null, 'leise'), hierher = knopf('Auf meinen Standort setzen', () => {
    if (!ort) return melde('Bitte zuerst „Mein Standort“ einschalten.');
    if (!Karten.enthaelt(blattkarte(), ort.m)) return melde('Du bist außerhalb dieser Karte.');
    notizOrt = [...ort.m]; ortGeaendert(); rueckeHoch(notizOrt); zeichne();
  });
  const jetzt = () => alt ? [alt.lon, alt.lat] : geo(...notizOrt);
  ortGeaendert = () => { const [lon, lat] = jetzt(); stellentext.textContent = `${wo({ lat, lon })}. Bitte keine Personendaten eintragen.`; };
  ortGeaendert();
  blatt(alt ? 'Eintrag ändern' : 'Hier eintragen', ...(alt ? [] : [bau('p', 'Die gelbe Nadel mit dem Finger verschieben oder eine andere Stelle antippen.')]), wahl, eingabe('Bezeichnung (freiwillig)', titel), eingabe('Notiz (freiwillig)', text), stellentext,
    reihe(knopf('Speichern', async () => {
      const [lon, lat] = jetzt();
      if (!art) return melde('Bitte zuerst ein Zeichen antippen.');
      const n = { ...(alt || { id: Date.now() + '-' + Math.random().toString(36).slice(2, 7), lat, lon, waldort: '', zeit: Date.now(), karte: aktiv }), art, name: titel.value.trim(), text: text.value.trim(), geaendert: Date.now() };
      if (!await merkeEintrag(n)) return;
      blattZu();
      melde(`${n.name || n.art} gespeichert.`);
    }, 'haupt'), ...(alt || !ort ? [] : [hierher])));
  if (!alt) rueckeHoch(p);
  zeichne();
}
async function merkeEintrag(n) {
  try { await db('notizen', 'put', n); } catch { melde('Speichern nicht möglich. Ist der private Modus aktiv?'); return false; }
  notizen = notizen.some(a => a.id === n.id) ? notizen.map(a => a.id === n.id ? n : a) : [...notizen, n];
  ebenen.notizen = true;
  navigator.storage?.persist?.();
  return true;
}
function zeigeEintrag(n) {
  gewaehlt = n;
  notizOrt = null;
  let sicher = false;
  const w = knopf('Löschen', async () => {
    if (!sicher) { sicher = true; w.textContent = 'Wirklich löschen?'; return; }
    try { await db('notizen', 'delete', n.id); } catch { return melde('Löschen nicht möglich.'); }
    notizen = notizen.filter(a => a.id !== n.id);
    blattZu();
  }, 'weg');
  const teile = n.name ? [bau('p', n.art)] : [], c = [n.lon, n.lat];
  if (n.text) { const t = bau('p', n.text); t.style.whiteSpace = 'pre-wrap'; teile.push(t); }
  if (ort) teile.push(bau('p', `Entfernung vom Standort: ${inM(abstandM([ort.lon, ort.lat], c))}`));
  blatt(n.name || n.art, ...teile, bau('p', 'Zum Verschieben das Zeichen auf der Karte mit dem Finger ziehen.', 'leise'), bau('p', `${wo(n)}, eingetragen ${zeit(n.zeit)}`, 'leise'), reihe(knopf('Ändern', () => eintrag(null, n), 'haupt'), knopf('Weit versetzen', () => { blattZu(); versetzt = n; zeichne(); melde('Tippe auf die neue Stelle.'); }), w));
  rueckeHoch(merc(...c));
  zeichne();
}
async function setzeUm(p) {
  const n = versetzt;
  if (!Karten.enthaelt(blattkarte(), p)) return melde('Diese Stelle liegt außerhalb der Karte.');
  versetzt = null;
  const [lon, lat] = geo(...p), neu = { ...n, lon, lat, geaendert: Date.now() };
  if (await merkeEintrag(neu)) zeigeEintrag(neu); else zeichne();
}
function zeigeEintraege() {
  gewaehlt = null;
  const reihenfolge = Object.keys(JAGD), l = [...hier(notizen)].sort((a, b) => reihenfolge.indexOf(a.art) - reihenfolge.indexOf(b.art) || (a.name || '').localeCompare(b.name || '', 'de', { numeric: true }));
  blatt(`Einträge (${l.length})`, ...(l.length ? l.map(n => {
    const d = bau('div', null, 'notiz');
    d.append(bau('b', n.name ? `${n.name} (${n.art})` : n.art), bau('div', n.text), reihe(knopf('Auf Karte zeigen', () => {
      const [x, y] = merc(n.lon, n.lat);
      folgen = false; ebenen.notizen = true;
      zeigeBox([x - 250, y - 250, x + 250, y + 250]);
      zeigeEintrag(n);
    })));
    return d;
  }) : [bau('p', 'Noch nichts eingetragen. Tippe auf die Karte oder unten auf „Eintragen“.')]));
  zeichne();
}

// ---------- Kartenwahl ----------
async function waehle(id) {
  if (entwurf) return melde('Bitte zuerst die Zeichnung abschließen.');
  aktiv = id; versetzt = null; folgen = false; bild = null;
  blattZu();
  kopfzeile();
  db('ablage', 'put', aktiv, 'aktiv').catch(() => {});
  zeigeAlles();
}
function zeigeKarten() {
  if (entwurf) return melde('Bitte zuerst die Zeichnung abschließen.');
  gewaehlt = null; notizOrt = null; versetzt = null;
  const eine = (id, titel, unten, ...mehr) => {
    const d = bau('div', null, 'karteneintrag'), b = knopf('', () => waehle(id), 'kartenknopf');
    b.append(bau('b', titel), bau('span', unten));
    b.setAttribute('aria-pressed', id === aktiv);
    d.append(b, ...mehr);
    return d;
  };
  blatt('Karten', eine('', 'Waldeinteilung', revier.beispiel ? 'Beispieldaten' : `${revier.name || 'Forsteinrichtung'}, ${flaechen.length} Waldorte`),
    ...karten.map(k => { const n = notizen.filter(a => a.karte === k.id).length, z = zeichnungen.filter(a => a.karte === k.id).length; return eine(k.id, k.name, `PDF-Karte, ${n} ${n === 1 ? 'Eintrag' : 'Einträge'}${z ? `, ${z} ${z === 1 ? 'Zeichnung' : 'Zeichnungen'}` : ''}`, knopf('Verwalten', () => verwalte(k))); }),
    reihe(knopf('PDF-Karte laden', () => holePdf(), 'haupt')),
    bau('p', 'Gebraucht wird eine georeferenzierte PDF, wie für Avenza Maps. Karte und Einträge bleiben auf diesem Gerät und funktionieren ohne Netz. Jede Karte hat ihre eigenen Einträge.', 'leise'));
  zeichne();
}
let pdfZiel = null;
function holePdf(k) { if (arbeitet) return melde('Es wird gerade eine Karte geladen.'); pdfZiel = k || null; $('pdfdatei').click(); }
$('pdfdatei').onchange = async e => {
  const d = e.target.files[0];
  e.target.value = '';
  if (!d || arbeitet) return;
  if (await istSicherung(d)) return ladeSicherung(d);
  arbeitet = true;
  const text = bau('p', 'Die Datei wird gelesen …'), balken = bau('progress');
  blatt('Karte laden', text, balken, bau('p', 'Bitte die App offen lassen. Das dauert je nach Handy bis zu einer Minute.', 'leise'));
  let wach = null;
  try { wach = await navigator.wakeLock?.request('screen'); } catch {}
  try {
    const kopf = await d.slice(0, 1024).text();
    let k, dazu = '';
    if (kopf.includes('%PDF-')) {
      const alt = pdfZiel || karten.find(a => a.datei === d.name);
      k = await Karten.ausPdf(d, merc, (i, n) => { text.textContent = `Die Karte wird aufbereitet: ${i} von ${n} Teilen.`; balken.max = n; balken.value = i; }, alt);
      dazu = alt ? ' ausgetauscht. Die Einträge sind geblieben.' : ' geladen. Tippe auf die Karte, um etwas einzutragen.';
    } else if (kopf.trimStart().startsWith('{')) {
      const inhalt = JSON.parse(await d.text());
      k = await Karten.ausDatei(inhalt);
      dazu = ` geladen, ${await uebernimm(inhalt, k.id)} Einträge und Zeichnungen übernommen.`;
    } else throw new Error(`„${d.name}“ ist keine PDF.`);
    karten = [...karten.filter(a => a.id !== k.id), k].sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
    navigator.storage?.persist?.();
    await waehle(k.id);
    melde(`„${k.name}“${dazu}`);
  } catch (f) {
    blatt('Karte nicht geladen', bau('p', f instanceof SyntaxError ? `„${d.name}“ ist keine Kartendatei.` : f.message || 'Laden nicht möglich.'), reihe(knopf('Zurück zu den Karten', zeigeKarten)));
  } finally { arbeitet = false; wach?.release().catch(() => {}); }
};
// Einträge aus einer Sicherung: Neueres gewinnt, vorhandene andere Einträge bleiben
async function uebernimm(d, id) {
  let zahlNeu = 0;
  const t = (s, n) => String(s ?? '').slice(0, n), gut = (lon, lat) => Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 85;
  const neuer = (a, b) => !b || (a.geaendert || a.zeit || 0) > (b.geaendert || b.zeit || 0);
  for (const n of Array.isArray(d.eintraege) ? d.eintraege : []) {
    if (!gut(n.lon, n.lat) || !n.id) continue;
    const da = notizen.find(a => a.id === n.id), e = { id: t(n.id, 40), karte: id, art: JAGD[n.art] ? n.art : 'Sonstiges', name: t(n.name, 40), text: t(n.text, 4000), lon: n.lon, lat: n.lat, waldort: '', zeit: +n.zeit || Date.now(), geaendert: +n.geaendert || +n.zeit || 0 };
    if ((da && da.karte !== id) || !neuer(e, da)) continue;
    if (await merkeEintrag(e)) zahlNeu++;
  }
  for (const z of Array.isArray(d.zeichnungen) ? d.zeichnungen : []) {
    if (!['flaeche', 'linie'].includes(z.art) || !z.id || !Array.isArray(z.punkte) || z.punkte.length < 2 || !z.punkte.every(c => gut(c[0], c[1]))) continue;
    const da = zeichnungen.find(a => a.id === z.id), e = { id: t(z.id, 40), karte: id, art: z.art, name: t(z.name, 60), farbe: ZFARBEN[z.farbe] ? z.farbe : 'Rot', notiz: t(z.notiz, 4000), punkte: z.punkte, zeit: +z.zeit || Date.now(), geaendert: +z.geaendert || 0 };
    if ((da && da.karte !== id) || !neuer(e, da)) continue;
    const neu = da ? zeichnungen.map(a => a.id === e.id ? e : a) : [...zeichnungen, e];
    await merkeZeichnungen(neu);
    zeichnungen = neu; zahlNeu++;
  }
  return zahlNeu;
}
function verwalte(k) {
  const titel = bau('input'), n = notizen.filter(a => a.karte === k.id), z = zeichnungen.filter(a => a.karte === k.id), summe = n.length + z.length;
  titel.maxLength = 60; titel.value = k.name;
  let sicher = false;
  const w = knopf('Karte löschen', async () => {
    if (!sicher) { sicher = true; w.textContent = summe ? `Karte und ${summe} Einträge löschen?` : 'Wirklich löschen?'; return; }
    try {
      for (const a of n) await db('notizen', 'delete', a.id);
      const rest = zeichnungen.filter(a => a.karte !== k.id);
      await merkeZeichnungen(rest);
      await Karten.loesche(k);
      notizen = notizen.filter(a => a.karte !== k.id); zeichnungen = rest; karten = karten.filter(a => a.id !== k.id);
    } catch { return melde('Löschen nicht möglich.'); }
    if (aktiv === k.id) await waehle('');
    zeigeKarten();
  }, 'weg');
  let datei = null;
  const sichern = knopf('Karte mit Einträgen sichern', async () => {      // erst vorbereiten, dann teilen: das iPhone verlangt dafür ein eigenes Tippen
    if (datei) return gib(datei);
    sichern.disabled = true; sichern.textContent = 'Wird vorbereitet …';
    try { datei = new File([await Karten.alsDatei(k, n, z)], `Karte_${k.name.replace(/[^\p{L}\d]+/gu, '-')}_${tag()}.json`, { type: 'application/json' }); sichern.textContent = 'Fertig, jetzt speichern oder senden'; }
    catch (e) { sichern.textContent = 'Karte mit Einträgen sichern'; melde(e.message || 'Sichern nicht möglich.'); }
    sichern.disabled = false;
  });
  blatt(k.name, eingabe('Name der Karte', titel), reihe(knopf('Name speichern', async () => {
    const neu = { ...k, name: titel.value.trim() || k.name };
    try { await Karten.merke(neu); } catch { return melde('Speichern nicht möglich.'); }
    karten = karten.map(a => a.id === k.id ? neu : a);
    kopfzeile(); zeigeKarten();
  }, 'haupt')),
    bau('h2', 'Neuer Kartenstand'), bau('p', 'Die PDF wird ersetzt, alle Einträge bleiben an ihrer Stelle.', 'leise'), reihe(knopf('PDF austauschen', () => holePdf(k))),
    bau('h2', 'Sichern'), bau('p', 'Eine Datei mit Karte, Einträgen und Zeichnungen. Sie lässt sich über „PDF-Karte laden“ auch auf einem anderen Handy öffnen. Vorsicht beim Weitergeben: Die Hochsitze sind enthalten.', 'leise'), reihe(sichern),
    bau('p', `Datei: ${k.datei}, geladen ${zeit(k.zeit)}. Raumbezug passt auf ${k.rest < 1 ? 'unter 1' : zahl(k.rest, 0)} m.`, 'leise'), reihe(w));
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
  if (aktiv) { blatt('Ebenen', haken('notizen', 'Einträge'), haken('zeichnungen', 'Eigene Zeichnungen'), reihe(knopf('Andere Karte wählen', zeigeKarten))); return zeichne(); }
  blatt('Ebenen', haken('flaechen', 'Waldeinteilung'), haken('namen', 'Waldortbezeichnung'), haken('notizen', 'Eigene Notizen'), haken('zeichnungen', 'Eigene Zeichnungen'), haken('luftbild', 'Luftbild DOP20, Juni 2025'), haken('farbeLuft', 'Farben auch über dem Luftbild'),
    bau('p', 'Ohne Netz ist das Luftbild nur zu sehen, wenn es vorher unter „Daten“ geladen wurde. Der Kartendienst des Landes erfährt, welcher Kartenausschnitt abgerufen wird. Bestandesdaten und Notizen werden nicht übertragen.', 'leise'), l, legende);
  zeichne();
}
function merkeEbenen() { zeichne(); db('ablage', 'put', ebenen, 'ebenen').catch(() => {}); }
function zeigeListe() {
  if (aktiv) return zeigeEintraege();
  gewaehlt = null;
  const l = [...hier(notizen)].sort((a, b) => b.zeit - a.zeit);
  blatt(`Notizen (${l.length})`, ...(l.length ? [reihe(knopf('Als Datei sichern', sichere, 'haupt')), ...l.map(notizzeile)] : [bau('p', 'Noch keine Notizen. Tippe unten auf „Neue Notiz“ oder auf einen Waldort.')]));
  zeichne();
}
async function sichere() {
  const inhalt = JSON.stringify({ type: 'FeatureCollection', name: 'FE mobil Notizen', features: hier(notizen).map(({ lat, lon, ...p }) => ({ type: 'Feature', properties: { ...p, zeit: new Date(p.zeit).toISOString() }, geometry: { type: 'Point', coordinates: [lon, lat] } })) }, null, 1);
  gib(new File([inhalt], `FE-Notizen_${tag()}.json`, { type: 'application/json' }));
}
function tag() { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; }
async function gib(datei) {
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
    bau('p', 'Eine geladene Datei bleibt auf diesem Gerät. Die App schickt sie nicht ins Internet. Weitergegeben wird sie nur, wenn du unten darauf tippst.', 'leise'),
    bau('p', 'Echte Einrichtungsdaten erst laden, wenn das Forstamt schriftlich zugestimmt hat.'),
    bau('p', `Fassung der App: ${FASSUNG}`, 'leise'),
    reihe(knopf('Revierdatei laden', () => $('datei').click(), 'haupt'), ...(revier.beispiel ? [] : [knopf('Revierdatei weitergeben', gibRevier)])),
    ...(revier.beispiel ? [] : [offlineTeil()])];
  if (revier.beispiel) teile.push(bau('p', 'Die Revierdatei muss vorher auf diesem Handy liegen, am besten in „Dateien“ unter „Downloads“.'));
  if (revier.beispiel) teile.push(bau('p', 'Zum Ausprobieren des Standorts kann der Musterwald um dich herum gelegt werden.', 'leise'), reihe(knopf('Musterwald hierher legen', () => ort ? legeBeispiel(ort.lat, ort.lon) : melde('Bitte zuerst „Mein Standort“ einschalten.'))));
  else {
    let sicher = false;
    const w = knopf('Revierdaten vom Gerät löschen', () => { if (!sicher) { sicher = true; w.textContent = 'Wirklich löschen?'; return; } legeBeispiel(...START); }, 'weg');
    teile.push(reihe(w));
  }
  teile.push(sicherTeil());
  blatt('Daten', ...teile);
  zeichne();
}
const gibRevier = () => gib(new File([JSON.stringify(revier)], `FE-Revier_${String(revier.name || 'Revier').replace(/[^\p{L}\d]+/gu, '-')}.json`, { type: 'application/json' }));
function offlineTeil() {
  const d = bau('div'), text = bau('p'), balken = bau('progress'), start = knopf('', () => {
    if (ladung) { ladung.halt = true; start.disabled = true; return; }
    ladeOffline(zeige); zeige();
  }, 'haupt');
  let sicher = false;
  const leer = knopf('Luftbild löschen', async () => {
    if (!sicher) { sicher = true; leer.textContent = 'Wirklich löschen?'; return; }
    try { await luft('clear'); } catch { return melde('Löschen nicht möglich.'); }
    vorhanden = new Set(); bilder = new Map(); sicher = false; leer.textContent = 'Luftbild löschen';
    zeige(); zeichne(); ladeLuftbild();
  }, 'weg');
  const soll = benoetigt(), mb = Math.ceil(soll.length * 0.33 / 10) * 10;
  function zeige() {
    const da = soll.filter(k => vorhanden.has(k)).length, voll = da === soll.length;
    balken.max = soll.length; balken.value = da; balken.hidden = voll || (!ladung && !da);
    text.textContent = ladung ? `Wird geladen: ${da} von ${soll.length} Kacheln. Bitte die App offen lassen.`
      : voll ? 'Karte und Luftbild sind auf diesem Handy gespeichert und funktionieren ohne Netz.'
      : da ? `Unvollständig: ${da} von ${soll.length} Kacheln gespeichert.`
      : `Die Waldeinteilung ist schon ohne Netz verfügbar, das Luftbild noch nicht. Der Download umfasst etwa ${mb} MB, am besten im WLAN.`;
    start.textContent = ladung ? 'Anhalten' : da ? 'Weiter laden' : 'Luftbild offline laden';
    start.hidden = voll && !ladung;
    start.disabled = !!ladung?.halt;
    leer.hidden = !!ladung || !vorhanden.size;
  }
  zeige();
  d.append(bau('h2', 'Ohne Netz im Wald'), text, balken, reihe(start, leer));
  return d;
}
async function legeBeispiel(lat, lon) {
  if (aktiv) await waehle('');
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
    if (await istSicherung(d)) return ladeSicherung(d);
    if ((await d.slice(0, 1024).text()).includes('%PDF-')) throw new Error('Das ist eine PDF. Karten lädst du oben unter „Karten“.');
    const neu = pruefe(JSON.parse(await d.text()));
    await db('ablage', 'put', neu, 'revier');
    if (aktiv) await waehle('');
    setzeRevier(neu);
    navigator.storage?.persist?.();
    blattZu();
    zeigeAlles();
    melde(`${flaechen.length} Waldorte geladen.`);
  } catch (f) { melde(f instanceof SyntaxError ? `„${d.name}“ ist keine Revierdatei. Gesucht ist die Datei mit deinen Revierdaten, sie endet auf .json.` : f.message || 'Laden nicht möglich.'); }
};

// ---------- Gesamtsicherung: Revierdaten, PDF-Karten, Notizen und Zeichnungen in einer Datei ----------
// Aufbau: eine kurze Kopfzeile mit den Längen der Teile, dann die Teile. So liegt nie mehr als eine Karte auf einmal im Arbeitsspeicher.
const SICHERUNG = 'FE mobil Gesamtsicherung';
const istSicherung = async d => (await d.slice(0, 80).text()).startsWith(`{"art":"${SICHERUNG}"`);
const inhaltText = (r, k, n, z) => `${r ? `${r} Waldorte` : 'keine Revierdaten'}, ${k} PDF-Karten, ${n} Notizen und Einträge, ${z} Zeichnungen`;
const inhaltJetzt = () => inhaltText(revier.beispiel ? 0 : flaechen.length, karten.length, notizen.length, zeichnungen.length);
function sicherTeil() {
  const d = bau('div');
  let datei = null;
  const b = knopf('Gesamtsicherung erstellen', async () => {      // erst vorbereiten, dann teilen: das iPhone verlangt dafür ein eigenes Tippen
    if (datei) return gib(datei);
    if (entwurf) return melde('Bitte zuerst die Zeichnung abschließen.');
    if (arbeitet) return melde('Es wird gerade eine Karte geladen.');
    arbeitet = true; b.disabled = true;
    try {
      const teile = [new Blob([JSON.stringify({ revier: revier.beispiel ? null : revier, notizen, zeichnungen, karten: karten.length })])];
      for (const k of karten) { b.textContent = `Karte ${teile.length} von ${karten.length} …`; teile.push(await Karten.alsDatei(k, [], [])); }
      datei = new File([JSON.stringify({ art: SICHERUNG, fassung: 1, laengen: teile.map(t => t.size) }) + '\n', ...teile], `FE-mobil-Gesamtsicherung_${tag()}.json`, { type: 'application/json' });
      b.textContent = `Fertig (${zahl(datei.size / 1e6)} MB), jetzt speichern`;
    } catch (e) { b.textContent = 'Gesamtsicherung erstellen'; melde(e.message || 'Sichern nicht möglich.'); }
    arbeitet = false; b.disabled = false;
  });
  d.append(bau('h2', 'Alles sichern'), bau('p', `Auf diesem Gerät: ${inhaltJetzt()}.`), bau('p', 'Alles zusammen in einer Datei, zum Beispiel für ein neues App-Symbol oder ein neues Handy. Mit „In Dateien sichern“ ablegen und nicht weitergeben. Das Luftbild ist nicht enthalten, es wird neu geladen.', 'leise'),
    reihe(b, knopf('Gesamtsicherung laden', () => arbeitet ? melde('Bitte kurz warten.') : $('sicherungsdatei').click())));
  return d;
}
$('sicherungsdatei').onchange = async e => {
  const d = e.target.files[0];
  e.target.value = '';
  if (!d) return;
  if (await istSicherung(d)) return ladeSicherung(d);
  melde('Das ist keine Gesamtsicherung aus FE mobil.');
};
// Es wird nur ergänzt. Was auf dem Gerät schon da ist, bleibt; bei gleichem Eintrag gewinnt der neuere.
async function ladeSicherung(d) {
  if (arbeitet) return melde('Bitte kurz warten.');
  if (entwurf) return melde('Bitte zuerst die Zeichnung abschließen.');
  arbeitet = true;
  const text = bau('p', 'Die Sicherung wird gelesen …');
  blatt('Gesamtsicherung laden', text, bau('p', 'Bitte die App offen lassen.', 'leise'));
  const fertig = (titel, ...zeilen) => blatt(titel, ...zeilen.map(z => bau('p', z)), reihe(knopf('Zur Karte', blattZu)));
  let begonnen = false;
  try {
    const kopf = (await d.slice(0, 20000).text()).split('\n')[0], laengen = JSON.parse(kopf).laengen, kaputt = () => new Error('Die Sicherung ist unvollständig oder beschädigt.');
    if (!Array.isArray(laengen) || !laengen.every(n => Number.isInteger(n) && n > 0) || kopf.length + 1 + laengen.reduce((a, n) => a + n, 0) !== d.size) throw kaputt();
    let ab = kopf.length + 1;
    const teil = async i => { const a = ab + laengen.slice(0, i).reduce((x, n) => x + n, 0); return JSON.parse(await d.slice(a, a + laengen[i]).text()); };
    const s = await teil(0), stelle = c => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]) && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 85, kennung = i => typeof i === 'string' && i.length > 0 && i.length < 60;
    if (s.karten !== laengen.length - 1 || !Array.isArray(s.notizen) || !Array.isArray(s.zeichnungen) || !s.notizen.every(n => n && kennung(n.id) && stelle([n.lon, n.lat])) || !s.zeichnungen.every(z => z && kennung(z.id) && ['flaeche', 'linie'].includes(z.art) && Array.isArray(z.punkte) && z.punkte.length > 1 && z.punkte.every(stelle))) throw kaputt();
    const neuesRevier = s.revier ? pruefe(s.revier) : null;
    begonnen = true;
    for (let i = 1; i < laengen.length; i++) {
      text.textContent = `Karte ${i} von ${laengen.length - 1} wird geladen …`;
      const k = await teil(i);
      if (karten.some(a => a.id === k.karte?.id)) continue;
      karten = [...karten, await Karten.ausDatei(k)].sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
    }
    const neuer = (a, b) => !b || (a.geaendert || a.zeit || 0) > (b.geaendert || b.zeit || 0);
    for (const n of s.notizen) if (neuer(n, notizen.find(a => a.id === n.id))) { await db('notizen', 'put', n); notizen = [...notizen.filter(a => a.id !== n.id), n]; }
    const z = [...zeichnungen];
    for (const a of s.zeichnungen) { const i = z.findIndex(b => b.id === a.id); if (i < 0) z.push(a); else if (neuer(a, z[i])) z[i] = a; }
    await merkeZeichnungen(z); zeichnungen = z;
    if (neuesRevier && revier.beispiel) { await db('ablage', 'put', neuesRevier, 'revier'); if (aktiv) await waehle(''); setzeRevier(neuesRevier); }
    navigator.storage?.persist?.();
    kopfzeile(); zeigeAlles();
    fertig('Sicherung geladen', `In der Sicherung: ${inhaltText(neuesRevier ? neuesRevier.features.length : 0, s.karten, s.notizen.length, s.zeichnungen.length)}.`, `Jetzt auf diesem Gerät: ${inhaltJetzt()}.`);
  } catch (f) {
    fertig('Sicherung nicht geladen', f instanceof SyntaxError ? 'Die Datei ist beschädigt.' : f.message || 'Laden nicht möglich.', begonnen ? 'Ein Teil kann schon übernommen sein. Du kannst die Sicherung gefahrlos noch einmal laden.' : 'Es wurde nichts geändert.');
  } finally { arbeitet = false; }
}

// ---------- Messen (WGS84-Ellipsoid, waagerecht) ----------
const RAD = Math.PI / 180, E2 = 0.00669437999014;
function radien(lat) {
  const w = 1 - E2 * Math.sin(lat * RAD) ** 2;
  return [R * (1 - E2) / (w * Math.sqrt(w)) * RAD, R / Math.sqrt(w) * Math.cos(lat * RAD) * RAD];  // Meter je Grad Breite, Länge
}
function abstandM(a, b) {
  const [mb, ml] = radien((a[1] + b[1]) / 2);
  return Math.hypot((b[1] - a[1]) * mb, (b[0] - a[0]) * ml);
}
function laengeM(p, zu) {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += abstandM(p[i - 1], p[i]);
  return zu && p.length > 2 ? s + abstandM(p[p.length - 1], p[0]) : s;
}
function flaecheM2(p) {                             // flächentreue Abbildung um den ersten Punkt
  if (p.length < 3) return 0;
  const q = p.map(c => [(c[0] - p[0][0]) * radien(c[1])[1], (c[1] - p[0][1]) * radien((c[1] + p[0][1]) / 2)[0]]);
  let s = 0;
  q.forEach((a, i) => { const b = q[(i + 1) % q.length]; s += a[0] * b[1] - b[0] * a[1]; });
  return Math.abs(s) / 2;
}
function kreuztSich(p) {
  const n = p.length, lage = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  if (n < 4) return false;
  for (let i = 0; i < n - 2; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const a = p[i], b = p[i + 1], c = p[j], d = p[(j + 1) % n];
    if (lage(a, b, c) * lage(a, b, d) < 0 && lage(c, d, a) * lage(c, d, b) < 0) return true;
  }
  return false;
}
const inM = m => m < 9999.5 ? zahl(m, m < 100 ? 1 : 0) + ' m' : zahl(m / 1000, 2) + ' km';
const inHa = q => (q / 10000).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: q < 10000 ? 3 : 2 }) + ' ha';
const kurzwert = z => z.art === 'flaeche' ? inHa(flaecheM2(z.punkte)) : inM(laengeM(z.punkte));
// Mittlere GPS-Genauigkeit der gelaufenen Punkte, sonst null
function gpsMittel(z) {
  const g = z.punkte.map(c => c[2]).filter(v => v != null);
  return g.length ? { mittel: g.reduce((a, b) => a + b, 0) / g.length, anzahl: g.length } : null;
}
function genauText(z) {
  const g = gpsMittel(z);
  if (!g) return 'Auf der Karte gezeichnet. Die Genauigkeit hängt davon ab, wie weit du beim Antippen hineingezoomt hast.';
  const alle = g.anzahl === z.punkte.length ? 'Alle Punkte' : `${g.anzahl} von ${z.punkte.length} Punkten`;
  const t = `${alle} per GPS, laut Handy im Mittel auf ± ${zahl(g.mittel, 0)} m genau.`;
  return z.art === 'flaeche' ? `${t} Lägen alle Punkte gleich weit zu weit außen oder innen, wären es rund ± ${inHa(laengeM(z.punkte, true) * g.mittel)}. Meist ist der Fehler kleiner.` : `${t} Schwankungen des GPS machen eine gelaufene Strecke eher zu lang.`;
}

// ---------- Zeichnungen ----------
const ZFARBEN = { Rot: '#e0142d', Blau: '#1565ff', Orange: '#ff8a00', Violett: '#9b30d9', Türkis: '#00a896' };
const GPS_GRENZE = 25;                              // Meter, ungenauere Messungen werden beim Ablaufen verworfen
const artName = a => a === 'flaeche' ? 'Fläche' : 'Strecke';
let zeichnungen = [], entwurf = null, punktWahl = -1, ziehe = -1, laeuft = false, gpsFuerZeichnung = false, wachbleiben = null;

const merkeEntwurf = () => (entwurf ? db('ablage', 'put', entwurf, 'entwurf') : db('ablage', 'delete', 'entwurf')).catch(() => {});
const merkeZeichnungen = neu => db('ablage', 'put', neu, 'zeichnungen');

function beginne(art, vorlage) {
  blattZu();
  entwurf = vorlage ? { ...vorlage, punkte: vorlage.punkte.map(c => [...c]) } : { art, punkte: [], ...(aktiv ? { karte: aktiv } : {}) };
  punktWahl = entwurf.punkte.length - 1;
  ebenen.zeichnungen = true;
  zeigeLeiste();
}
function beende() {
  halteAn();
  entwurf = null; punktWahl = ziehe = -1;
  if (gpsFuerZeichnung) standortAus();
  gpsFuerZeichnung = false;
  merkeEntwurf();
  zeigeLeiste();
}
function setzePunkt(c) {
  if (!entwurf) return;
  entwurf.punkte.splice(++punktWahl, 0, c);
  merkeEntwurf();
  zeigeLeiste();
}
// Liegen Punkte auf dem Bildschirm zu dicht, sind nur einzelne sichtbar und greifbar. Hineinzoomen zeigt alle.
function griffe() {
  let l = null;
  return entwurf.punkte.map((c, i) => {
    const [x, y] = aufSchirm(merc(c[0], c[1])), frei = !l || Math.hypot(x - l[0], y - l[1]) > 26 || i === punktWahl;
    if (frei) l = [x, y];
    return frei ? [x, y] : null;
  });
}
function naherPunkt(px, py) {
  let best = -1, weite = 24;
  griffe().forEach((g, i) => { const d = g ? Math.hypot(px - g[0], py - g[1]) : Infinity; if (d < weite) { weite = d; best = i; } });
  return best;
}
function zeigeLeiste() {
  const an = !!entwurf;
  $('zeichner').hidden = !an;
  document.querySelector('nav').hidden = an;
  if (an) {
    const p = entwurf.punkte, n = p.length, fl = entwurf.art === 'flaeche';
    $('z-wert').textContent = fl ? (n > 2 ? `${inHa(flaecheM2(p))}, Umfang ${inM(laengeM(p, true))}` : 'Fläche: noch keine 3 Punkte') : (n > 1 ? inM(laengeM(p)) : 'Strecke: noch keine 2 Punkte');
    const gps = ort ? `GPS auf ± ${zahl(ort.genau, 0)} m genau` : 'GPS wird gesucht';
    let t;
    if (laeuft) t = !ort || ort.genau > GPS_GRENZE ? ort ? `${gps}. Zu ungenau, es wird gewartet.` : `${gps}.` : `${gps}. ${n} Punkte. Bildschirm bitte anlassen.`;
    else if (fl && kreuztSich(p)) t = 'Achtung: Die Linien kreuzen sich, die Fläche stimmt so nicht.';
    else if (!n) t = 'Auf die Karte tippen, um Punkte zu setzen, oder „Ablaufen“.';
    else if (punktWahl < n - 1) t = `Punkt ${punktWahl + 1} von ${n} gewählt. Der nächste Punkt kommt dahinter.`;
    else t = `${n} ${n === 1 ? 'Punkt' : 'Punkte'}. Punkte lassen sich mit dem Finger verschieben.`;
    $('z-text').textContent = t;
    $('z-lauf').textContent = laeuft ? 'Anhalten' : 'Ablaufen';
    $('z-lauf').setAttribute('aria-pressed', laeuft);
    $('z-gps').disabled = laeuft;
    $('z-weg').disabled = laeuft || punktWahl < 0;
    $('z-ab').textContent = 'Abbrechen';
  }
  zeichne();
}
async function haltWach() {
  if (!laeuft || document.visibilityState !== 'visible') return;
  try { const w = await navigator.wakeLock?.request('screen'); if (laeuft) wachbleiben = w; else w?.release(); } catch {}
}
document.addEventListener('visibilitychange', () => {
  if (!laeuft) return;
  if (document.visibilityState === 'visible') { haltWach(); melde('Die App war im Hintergrund. In dieser Zeit wurde nichts aufgezeichnet.'); }
});
function halteAn() {
  laeuft = false;
  wachbleiben?.release().catch(() => {});
  wachbleiben = null;
}
function gpsAn() {
  if (wache != null) return true;
  standortAn();
  gpsFuerZeichnung = wache != null;
  return wache != null;
}
function gelaufen() {                               // bei jeder neuen GPS-Messung
  if (!entwurf) return;
  if (laeuft && ort.genau <= GPS_GRENZE) {
    const l = entwurf.punkte[entwurf.punkte.length - 1], c = [ort.lon, ort.lat, ort.genau];
    if (!l || abstandM(l, c) >= Math.max(4, Math.min(10, ort.genau / 2))) { punktWahl = entwurf.punkte.length - 1; return setzePunkt(c); }
  }
  zeigeLeiste();
}
$('z-lauf').onclick = () => {
  if (laeuft) { halteAn(); return zeigeLeiste(); }
  if (!gpsAn()) return;
  laeuft = folgen = true;
  punktWahl = entwurf.punkte.length - 1;
  haltWach();
  zeigeLeiste();
};
$('z-gps').onclick = () => {
  if (!ort) { if (gpsAn()) melde('Standort wird gesucht. Tippe gleich noch einmal auf „GPS-Punkt“.'); return; }
  setzePunkt([ort.lon, ort.lat, ort.genau]);
  melde(`Punkt gesetzt, laut Handy auf ± ${zahl(ort.genau, 0)} m genau.`);
};
$('z-weg').onclick = () => {
  entwurf.punkte.splice(punktWahl, 1);
  punktWahl = Math.min(Math.max(punktWahl - 1, 0), entwurf.punkte.length - 1);
  merkeEntwurf();
  zeigeLeiste();
};
$('z-ab').onclick = () => {
  if (entwurf.punkte.length && $('z-ab').textContent === 'Abbrechen') { $('z-ab').textContent = 'Verwerfen?'; return; }
  beende();
};
$('z-fertig').onclick = () => {
  const fl = entwurf.art === 'flaeche', noetig = fl ? 3 : 2;
  if (entwurf.punkte.length < noetig) return melde(`${fl ? 'Eine Fläche' : 'Eine Strecke'} braucht mindestens ${noetig} Punkte.`);
  halteAn();
  zeigeLeiste();
  angaben(entwurf, async neu => {
    await speichereZeichnung(neu);
    beende();
  });
};
async function speichereZeichnung(z) {
  const fertig = { ...z, id: z.id || Date.now() + '-' + Math.random().toString(36).slice(2, 7), zeit: z.zeit || Date.now(), geaendert: Date.now() };
  const neu = zeichnungen.some(a => a.id === fertig.id) ? zeichnungen.map(a => a.id === fertig.id ? fertig : a) : [...zeichnungen, fertig];
  await merkeZeichnungen(neu);
  zeichnungen = neu;
  navigator.storage?.persist?.();
  return fertig;
}
const eingabe = (t, e) => { const l = bau('label', null, 'feld'); l.append(bau('span', t), e); return l; };
function angaben(z, sichern) {
  const titel = bau('input'), farbe = bau('select'), text = bau('textarea');
  let nr = 1;
  while (hier(zeichnungen).some(a => a.name === `${artName(z.art)} ${nr}`)) nr++;
  titel.value = z.name || `${artName(z.art)} ${nr}`;
  titel.maxLength = 60;
  for (const f in ZFARBEN) farbe.append(bau('option', f));
  farbe.value = z.farbe || (z.art === 'flaeche' ? 'Rot' : 'Blau');
  text.value = z.notiz || '';
  text.placeholder = 'Was ist hier zu tun?';
  blatt(`${artName(z.art)}: ${kurzwert(z)}`, eingabe('Name', titel), eingabe('Farbe', farbe), eingabe('Notiz', text),
    bau('p', 'Bitte keine Namen oder andere Personendaten eintragen.', 'leise'),
    reihe(knopf('Speichern', async () => {
      const neu = { ...z, name: titel.value.trim() || `${artName(z.art)} ${nr}`, farbe: farbe.value, notiz: text.value.trim() };
      try { await sichern(neu); } catch { return melde('Speichern nicht möglich. Die Zeichnung ist noch nicht gesichert.'); }
      zeigeZeichnung(zeichnungen.find(a => a.id === neu.id) || zeichnungen[zeichnungen.length - 1]);
      melde('Zeichnung gespeichert.');
    }, 'haupt')));
}
function waldorteVon(z) {
  if (aktiv) return [];
  const l = new Set();
  for (const c of z.punkte) { const f = flaecheBei(merc(c[0], c[1])); if (f) l.add(name(f)); }
  if (z.art === 'flaeche') for (const f of flaechen) if (zeichnungTrifft(z, f.mitte)) l.add(name(f));
  return [...l];
}
const alsFlaeche = z => { const r = z.punkte.map(c => merc(c[0], c[1])), xs = r.map(c => c[0]), ys = r.map(c => c[1]); return { polys: [[r]], box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }; };
const zeichnungTrifft = (z, p) => z.art === 'flaeche' && inFlaeche(alsFlaeche(z), p);
function zeigeZeichnung(z) {
  gewaehlt = z;
  notizOrt = null;
  const k = bau('div', null, 'kennzahlen'), werte = z.art === 'flaeche' ? [[kurzwert(z), 'Fläche'], [inM(laengeM(z.punkte, true)), 'Umfang']] : [[kurzwert(z), 'Länge']];
  for (const [w, t] of [...werte, [z.punkte.length, 'Punkte']]) { const d = bau('div'); d.append(bau('b', w), bau('span', t)); k.append(d); }
  const wo = waldorteVon(z), teile = [k];
  if (z.art === 'flaeche' && kreuztSich(z.punkte)) teile.push(bau('p', 'Achtung: Die Linien kreuzen sich, die Fläche stimmt so nicht.', 'warnung'));
  if (z.notiz) { const p = bau('p', z.notiz); p.style.whiteSpace = 'pre-wrap'; teile.push(p); }
  if (wo.length) teile.push(bau('p', `Waldort ${wo.slice(0, 8).join(', ')}${wo.length > 8 ? ' und weitere' : ''}`));
  teile.push(bau('p', genauText(z) + ' Gemessen wird waagerecht, ohne Hangneigung.', 'leise'), bau('p', `${artName(z.art)}, gezeichnet ${zeit(z.zeit)}${z.geaendert - z.zeit > 60000 ? ', geändert ' + zeit(z.geaendert) : ''}`, 'leise'));
  let sicher = false;
  const w = knopf('Löschen', async () => {
    if (!sicher) { sicher = true; w.textContent = 'Wirklich löschen?'; return; }
    const neu = zeichnungen.filter(a => a.id !== z.id);
    try { await merkeZeichnungen(neu); } catch { return melde('Löschen nicht möglich.'); }
    zeichnungen = neu;
    blattZu();
  }, 'weg');
  teile.push(reihe(knopf('Name, Farbe, Notiz', () => angaben(z, speichereZeichnung), 'haupt'), knopf('Form ändern', () => { folgen = false; beginne(z.art, z); zeigeBox(alsFlaeche(z).box.map((v, i) => v + (i < 2 ? -20 : 20)), 1.4); }), w));
  blatt(z.name, ...teile);
  zeichne();
}
function zeigeZeichnungen() {
  gewaehlt = null;
  const l = [...hier(zeichnungen)].sort((a, b) => b.geaendert - a.geaendert);
  const teile = [bau('p', 'Punkte auf die Karte tippen oder die Linie mit dem Handy ablaufen.'),
    reihe(knopf('Strecke zeichnen', () => beginne('linie'), 'haupt'), knopf('Fläche zeichnen', () => beginne('flaeche'), 'haupt'))];
  if (l.length) teile.push(bau('h2', `Gespeichert (${l.length})`));
  for (const z of l) {
    const d = bau('div', null, 'bestand'), kopf = bau('b'), i = bau('i');
    i.style.background = ZFARBEN[z.farbe];
    kopf.append(i, `${z.name}: ${kurzwert(z)}`);
    d.append(kopf);
    if (z.notiz) d.append(bau('span', z.notiz));
    d.append(reihe(knopf('Auf Karte zeigen', () => { folgen = false; ebenen.zeichnungen = true; zeigeZeichnung(z); const b = alsFlaeche(z).box, h = Math.max(b[3] - b[1], 60); zeigeBox([b[0] - 20, b[1] - h * 1.8, b[2] + 20, b[3] + 20], 1.3); })));
    teile.push(d);
  }
  if (l.length || hier(notizen).length) teile.push(bau('h2', 'Auf den PC bringen'), bau('p', 'Alle Zeichnungen und Einträge dieser Karte in einer Datei für Google Earth Pro.', 'leise'), reihe(knopf('Als KML sichern', sichereKml)));
  blatt('Zeichnen und messen', ...teile);
  zeichne();
}
function kml() {
  const x = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]).replace(/[^\t\n\r -\uFFFD]/gu, '');
  const farbe = (h, a) => a + h.slice(5, 7) + h.slice(3, 5) + h.slice(1, 3), ko = p => p.map(c => `${c[0].toFixed(7)},${c[1].toFixed(7)}`).join(' ');
  const stile = Object.entries(ZFARBEN).map(([n, h], i) => `<Style id="f${i}"><LineStyle><color>${farbe(h, 'ff')}</color><width>4</width></LineStyle><PolyStyle><color>${farbe(h, '40')}</color></PolyStyle></Style>`).join('\n');
  const marken = hier(zeichnungen).map(z => {
    const fl = z.art === 'flaeche', text = [fl ? `Fläche ${kurzwert(z)}, Umfang ${inM(laengeM(z.punkte, true))}` : `Länge ${kurzwert(z)}`, z.notiz, genauText(z), `Stand ${zeit(z.geaendert)}`].filter(Boolean).join('\n');
    const form = fl ? `<Polygon><tessellate>1</tessellate><outerBoundaryIs><LinearRing><coordinates>${ko([...z.punkte, z.punkte[0]])}</coordinates></LinearRing></outerBoundaryIs></Polygon>` : `<LineString><tessellate>1</tessellate><coordinates>${ko(z.punkte)}</coordinates></LineString>`;
    return `<Placemark><name>${x(z.name)}</name><description>${x(text)}</description><styleUrl>#f${Math.max(0, Object.keys(ZFARBEN).indexOf(z.farbe))}</styleUrl>${form}</Placemark>`;
  });
  const punkte = hier(notizen).map(n => `<Placemark><name>${x(n.name ? `${n.name} (${n.art})` : n.art + (n.waldort ? ' ' + n.waldort : ''))}</name><description>${x(n.text + '\n' + zeit(n.zeit))}</description><Point><coordinates>${ko([[n.lon, n.lat]])}</coordinates></Point></Placemark>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${x(blattkarte()?.name || 'FE mobil')}</name>\n${stile}\n<Folder><name>Zeichnungen</name>\n${marken.join('\n')}\n</Folder>\n<Folder><name>Notizen</name>\n${punkte.join('\n')}\n</Folder>\n</Document></kml>\n`;
}
const sichereKml = () => gib(new File([kml()], `FE-Zeichnungen_${tag()}.kml`, { type: 'application/vnd.google-earth.kml+xml' }));
function maleZeichnung(z, aktiv) {
  const p = z.punkte.map(c => aufSchirm(merc(c[0], c[1]))), farbe = ZFARBEN[z.farbe] || ZFARBEN[z.art === 'flaeche' ? 'Rot' : 'Blau'], fl = z.art === 'flaeche';
  if (!p.length) return;
  stift.lineJoin = stift.lineCap = 'round';
  stift.beginPath();
  p.forEach(([x, y], i) => i ? stift.lineTo(x, y) : stift.moveTo(x, y));
  if (fl && p.length > 2) { stift.closePath(); stift.globalAlpha = 0.22; stift.fillStyle = farbe; stift.fill(); stift.globalAlpha = 1; }
  stift.lineWidth = z === gewaehlt ? 9 : 6; stift.strokeStyle = '#fff'; stift.stroke();
  stift.lineWidth = z === gewaehlt ? 5 : 3; stift.strokeStyle = farbe; stift.stroke();
  stift.lineCap = 'butt';
  if (aktiv) griffe().forEach((g, i) => {
    if (!g) return;
    const [x, y] = g;
    stift.beginPath(); stift.arc(x, y, i === punktWahl ? 9 : 6, 0, 7);
    stift.fillStyle = i === punktWahl ? farbe : '#fff'; stift.fill();
    stift.lineWidth = 2.5; stift.strokeStyle = i === punktWahl ? '#fff' : farbe; stift.stroke();
  });
  else {
    const xs = p.map(c => c[0]), ys = p.map(c => c[1]);
    if (Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < 40) return;
    const f = fl && alsFlaeche(z), [x, y] = fl ? aufSchirm(textpunkt(f)) : p[Math.floor(p.length / 2)];
    schrift(z.name, x, y - 9, 14); schrift(kurzwert(z), x, y + 9, 14);
  }
}
function linieNah(z, px, py) {
  const p = z.punkte.map(c => aufSchirm(merc(c[0], c[1])));
  if (z.art === 'flaeche') p.push(p[0]);
  for (let i = 1; i < p.length; i++) {
    const [ax, ay] = p[i - 1], dx = p[i][0] - ax, dy = p[i][1] - ay, l = dx * dx + dy * dy, t = l ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
    if (Math.hypot(px - ax - t * dx, py - ay - t * dy) < 16) return true;
  }
  return false;
}

// ---------- Standort ----------
function standortAus(text) {
  if (wache != null) navigator.geolocation.clearWatch(wache);
  wache = null; ort = null; folgen = false;
  if (laeuft) halteAn();
  if (entwurf) zeigeLeiste();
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
    if (erster) { const f = flaecheBei(ort.m); melde(`${aktiv ? Karten.enthaelt(blattkarte(), ort.m) ? 'Standort gefunden' : 'Du bist außerhalb dieser Karte' : f ? 'Du stehst in Waldort ' + name(f) : 'Du bist außerhalb der Waldorte'}, Genauigkeit etwa ${zahl(genau, 0)} m.`); erster = false; }
    gelaufen();
    zeichne();
  }, f => {
    if (f.code === 1) standortAus('Standort nicht erlaubt. Bitte in den Einstellungen des Handys freigeben (iPhone: Datenschutz, Ortungsdienste; Android: Standort, App-Berechtigungen).');
    else melde('Standort gerade nicht verfügbar.');
  }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
}

// ---------- Knöpfe ----------
$('b-ebenen').onclick = zeigeEbenen;
$('b-plus').onclick = () => zoom(1 / 1.6);
$('b-minus').onclick = () => zoom(1.6);
$('b-alles').onclick = () => { folgen = false; zeigeAlles(); };
$('b-notiz').onclick = () => {
  if (!aktiv) return neueNotiz(ort ? ort.m : [sicht.x, sicht.y]);
  const p = ort && folgen ? [...ort.m] : [sicht.x, sicht.y];      // wer die Karte verschoben hat, meint die Stelle in der Bildmitte
  Karten.enthaelt(blattkarte(), p) ? eintrag(p) : melde('Die Bildmitte liegt außerhalb der Karte. Bitte die Karte verschieben oder direkt auf die Stelle tippen.');
};
$('b-liste').onclick = zeigeListe;
$('b-zeichnen').onclick = zeigeZeichnungen;
$('b-daten').onclick = zeigeDaten;
$('b-karten').onclick = zeigeKarten;
$('blattzu').onclick = () => arbeitet ? melde('Die Karte wird noch geladen.') : blattZu();
$('suche').onsubmit = e => {
  e.preventDefault();
  const s = $('suchtext').value.toLowerCase().replace(/\s/g, '');
  if (!s) return;
  const f = flaechen.find(f => name(f).toLowerCase() === s) || flaechen.find(f => name(f).toLowerCase().replace(/\?$/, '') === s) || flaechen.find(f => String(f.p.abteilung).toLowerCase() === s);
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
  if (revier) { erst ? zeigeStart() : (male(), ladeLuftbild()); }
});
(async () => {
  let r;
  try {
    r = await db('ablage', 'get', 'revier');
    notizen = await db('notizen', 'getAll');
    Object.assign(ebenen, await db('ablage', 'get', 'ebenen'));
    zeichnungen = await db('ablage', 'get', 'zeichnungen') || [];
    entwurf = await db('ablage', 'get', 'entwurf') || null;
  } catch { melde('Der Gerätespeicher ist nicht verfügbar. Eingaben gehen beim Schließen verloren.'); }
  try { vorhanden = new Set(await luft('getAllKeys')); } catch {}
  try { karten = (await Karten.alle()).sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true })); aktiv = entwurf ? entwurf.karte || '' : await db('ablage', 'get', 'aktiv') || ''; } catch {}
  if (!blattkarte()) aktiv = '';
  setzeRevier(r || beispielrevier(...START));
  if (entwurf) { punktWahl = entwurf.punkte.length - 1; zeigeLeiste(); melde('Deine angefangene Zeichnung ist noch da.'); }
  if (breite) zeigeStart();
})();
groesse.observe(karte);
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  // PDF-Leser im Hintergrund holen, damit Karten auch ohne Netz geladen werden können
  if (navigator.serviceWorker.controller) setTimeout(() => ['pdf/pdf.min.mjs', 'pdf/pdf.worker.min.mjs'].forEach(d => fetch(d).catch(() => {})), 3000);
}
}
