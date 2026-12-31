'use strict';
// Karte und Streckenvorschläge. Karte: basemap.de (BKG), Wegeberechnung: brouter.de (OpenStreetMap).
const Strecken = (() => {
  const ZIELE = [   // öffentliche Orte, Koordinaten aus OpenStreetMap
    ['Rheinpark Golzheim', 51.24242, 6.76670], ['Nordpark', 51.25661, 6.74905], ['Kaiserswerth, Kaiserpfalz', 51.29967, 6.73178],
    ['Aaper Wald', 51.26439, 6.83957], ['Grafenberger Wald, Wildpark', 51.24553, 6.84093], ['Ostpark', 51.23677, 6.83400], ['Zoopark', 51.24132, 6.80548],
    ['Hofgarten', 51.23027, 6.78160], ['Volksgarten', 51.20702, 6.79954], ['Südpark', 51.20085, 6.80512],
    ['Unterbacher See', 51.19549, 6.89305], ['Elbsee', 51.18512, 6.90011], ['Schloss Benrath', 51.16104, 6.87050],
  ];
  const $ = id => document.getElementById(id);
  let karte, linie, startMarke, punkteEbene, art = 'runde', tippStart = false, punkte = [], aktuell = null, H, laeuft = false;

  const meter = (a, b) => { const r = Math.PI / 180, x = (b[1] - a[1]) * r * Math.cos((a[0] + b[0]) / 2 * r), y = (b[0] - a[0]) * r; return Math.hypot(x, y) * 6371008; };
  const laenge = p => p.slice(1).reduce((s, q, i) => s + meter(p[i], q), 0) / 1000;
  const versetzt = (p, grad, km) => { const w = grad * Math.PI / 180; return [p[0] + km * Math.cos(w) / 111.195, p[1] + km * Math.sin(w) / (111.195 * Math.cos(p[0] * Math.PI / 180))]; };

  async function wege(p, profil) {
    const ort = p.map(q => q[1].toFixed(5) + ',' + q[0].toFixed(5)).join('|');
    const stopp = new AbortController(), uhr = setTimeout(() => stopp.abort(), 25000);
    try {
      const a = await fetch(`https://brouter.de/brouter?lonlats=${encodeURIComponent(ort)}&profile=${profil}&alternativeidx=0&format=geojson`, { signal: stopp.signal });
      if (!a.ok) throw new Error('dienst');
      const f = (await a.json()).features[0];
      return { km: +f.properties['track-length'] / 1000, hm: Math.round(+f.properties['filtered ascend']) || 0, punkte: f.geometry.coordinates.map(c => [+c[1].toFixed(5), +c[0].toFixed(5)]) };
    } finally { clearTimeout(uhr); }
  }
  // Rundkurs: drei Zwischenpunkte auf einem Kreis durch den Start, Größe wird nachgestellt, bis die Länge passt
  async function runde(start, km, richtung, profil, holen = wege) {
    let r = km / (2 * Math.PI * 1.3), w = richtung, beste = null, fehler = 0;
    for (let i = 0; i < 5; i++) {
      const mitte = versetzt(start, w, r);
      let s;
      try { s = await holen([start, versetzt(mitte, w - 90, r), versetzt(mitte, w, r), versetzt(mitte, w + 90, r), start], profil); }
      catch (e) { if (++fehler > 2) break; w += 25; continue; }
      if (!beste || Math.abs(s.km - km) < Math.abs(beste.km - km)) beste = s;
      if (Math.abs(s.km - km) / km < 0.06) break;
      r *= Math.max(0.5, Math.min(1.8, km / s.km));
    }
    if (!beste) throw new Error('dienst');
    return beste;
  }

  function zeichne(s, passend = true) {
    linie.setLatLngs(s ? s.punkte : []);
    if (s && passend && s.punkte.length > 1) karte.fitBounds(linie.getBounds(), { padding: [24, 24] });
  }
  function zeigeStart() {
    const s = H.daten.start;
    if (s) { startMarke.setLatLng(s).addTo(karte); } else startMarke.remove();
    $('st-info').textContent = s ? 'Der Startpunkt ist gesetzt und nur auf diesem Handy gespeichert.' : 'Setze zuerst deinen Startpunkt, zum Beispiel vor der Haustür.';
  }
  function ergebnis(s) {
    aktuell = s;
    const e = $('st-ergebnis');
    if (!s) { e.innerHTML = ''; return; }
    const zwei = art === 'runde' && $('st-zwei').checked;
    e.innerHTML = `<div class="karte-kasten"><p class="gross">${H.z(s.km)} km${s.hm === undefined ? '' : ` <small>${s.hm} Höhenmeter</small>`}</p>
      ${zwei ? `<p>Zweimal laufen, zusammen ${H.z(s.km * 2)} km.</p>` : ''}
      <label>Name<input id="st-name" maxlength="60" value="${H.esc(s.name || '')}" placeholder="z. B. Runde Süd"></label>
      <div class="reihe"><button id="st-merken" class="haupt">Speichern</button><button id="st-gpx">Als GPX für die Uhr</button></div>
      <p class="leise">Vorschlag aus Kartendaten. Ampeln, Beleuchtung und gesperrte Wege kennt er nicht, sieh ihn dir vorher auf der Karte an.</p></div>`;
    $('st-merken').onclick = () => {
      const name = $('st-name').value.trim() || `${H.z(s.km)} km`;
      H.daten.strecken.unshift({ id: Date.now(), name, km: Math.round(s.km * 10) / 10, hm: s.hm, punkte: s.punkte });
      if (H.speichern()) { H.melde('Strecke gespeichert.'); liste(); } else H.daten.strecken.shift();
    };
    $('st-gpx').onclick = () => gpx({ ...s, name: $('st-name').value.trim() || `${H.z(s.km)} km` });
  }
  function gpx(s) {
    const x = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Marathon-Training" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${H.esc(s.name)}</name><trkseg>\n${s.punkte.map(p => `<trkpt lat="${p[0]}" lon="${p[1]}"></trkpt>`).join('\n')}\n</trkseg></trk></gpx>`;
    H.teile(x, (s.name.replace(/[^\wäöüÄÖÜß -]/g, '') || 'Strecke') + '.gpx', 'application/gpx+xml');
  }
  function liste() {
    const l = H.daten.strecken;
    $('st-liste').innerHTML = l.length ? l.map(s => `<div class="zeile"><button class="text" data-st="${s.id}"><b>${H.esc(s.name)}</b><span>${H.z(s.km)} km${s.hm === undefined ? '' : `, ${s.hm} Höhenmeter`}</span></button><button class="still" data-weg="${s.id}" aria-label="${H.esc(s.name)} löschen">Löschen</button></div>`).join('') : '<p class="leise">Noch keine. Speichere einen Vorschlag oder zeichne eine eigene Strecke.</p>';
  }
  function hand() {
    punkteEbene.clearLayers();
    punkte.forEach(p => L.circleMarker(p, { radius: 5, color: '#c4342b', fillOpacity: 1 }).addTo(punkteEbene));
    if (punkte.length > 1) { const s = { km: laenge(punkte), punkte: [...punkte] }; zeichne(s, false); ergebnis(s); } else { zeichne(null); ergebnis(null); }
  }
  function setzeStart(p) {
    H.daten.start = [+p[0].toFixed(5), +p[1].toFixed(5)]; H.speichern(); tippStart = false; zeigeStart();
    H.melde('Startpunkt gesetzt.');
  }
  function setzeArt(a) {
    art = a;
    document.querySelectorAll('#st-art button').forEach(b => { b.classList.toggle('an', b.dataset.art === a); b.setAttribute('aria-pressed', b.dataset.art === a); });
    ['runde', 'ziel', 'hand'].forEach(n => $('st-form-' + n).hidden = n !== a);
    $('st-los').textContent = { runde: 'Strecke vorschlagen', ziel: 'Weg berechnen', hand: 'Auf Wege legen' }[a];
    zeichne(null); ergebnis(null);
    if (a === 'hand') hand(); else punkteEbene.clearLayers();
  }
  async function los() {
    if (laeuft) return;
    const s = H.daten.start, profil = $('st-profil').value;
    if (art === 'hand') { if (punkte.length < 2) return H.melde('Tippe mindestens zwei Punkte auf die Karte.'); }
    else if (!s) return H.melde('Bitte zuerst den Startpunkt setzen.');
    let km = parseFloat($('st-km').value);
    if (art === 'runde' && !(km >= 2 && km <= 42.5)) return H.melde('Bitte eine Länge zwischen 2 und 42 km eingeben.');
    if (!H.daten.brouterOk) {
      if (!await H.frage('Für den Vorschlag werden Startpunkt und Zwischenpunkte an den freien Routendienst brouter.de geschickt, ohne Namen oder andere Angaben. Ist das in Ordnung? Tipp: Du kannst den Startpunkt auch an die nächste Straßenecke setzen.')) return;
      H.daten.brouterOk = true; H.speichern();
    }
    laeuft = true; $('st-los').disabled = true; $('st-los').textContent = 'Wird berechnet …';
    try {
      let e;
      if (art === 'runde') { const w = $('st-richtung').value; if ($('st-zwei').checked) km /= 2; e = await runde(s, km, w === '' ? Math.random() * 360 : +w + Math.random() * 30 - 15, profil); }
      else if (art === 'ziel') { const z = ZIELE[+$('st-ziel').value]; e = await wege([s, [z[1], z[2]], s], profil); e.name = z[0] + ' und zurück'; }
      else { e = await wege(punkte, profil); punkteEbene.clearLayers(); }
      zeichne(e); ergebnis(e);
      if (art === 'runde' && Math.abs(e.km - km) / km > 0.1) H.melde('Genau diese Länge gab das Wegenetz hier nicht her. Versuche eine andere Richtung.');
    } catch (f) { H.melde(navigator.onLine === false ? 'Keine Internetverbindung.' : 'Der Routendienst hat keine Strecke geliefert. Versuche eine andere Richtung oder später noch einmal.'); }
    finally { laeuft = false; $('st-los').disabled = false; $('st-los').textContent = { runde: 'Anderen Vorschlag holen', ziel: 'Weg berechnen', hand: 'Auf Wege legen' }[art]; }
  }
  function start(h) {
    H = h;
    if (karte) return;
    karte = L.map('karte', { attributionControl: true }).setView(H.daten.start || [51.2277, 6.7735], H.daten.start ? 14 : 12);
    karte.attributionControl.setPrefix(false);
    L.tileLayer('https://sgx.geodatenzentrum.de/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_farbe/default/GLOBAL_WEBMERCATOR/{z}/{y}/{x}.png', { maxZoom: 18, attribution: '© basemap.de / BKG, Wege © OpenStreetMap' }).addTo(karte);
    linie = L.polyline([], { color: '#c4342b', weight: 5, opacity: .85 }).addTo(karte);
    startMarke = L.circleMarker([0, 0], { radius: 9, color: '#fff', weight: 3, fillColor: '#0f2a3f', fillOpacity: 1 });
    punkteEbene = L.layerGroup().addTo(karte);
    karte.on('click', e => { const p = [e.latlng.lat, e.latlng.lng]; if (tippStart) return setzeStart(p); if (art === 'hand') { punkte.push(p); hand(); } });
    $('st-ziel').innerHTML = ZIELE.map((z, i) => `<option value="${i}">${z[0]}</option>`).join('');
    $('st-art').onclick = e => e.target.dataset.art && setzeArt(e.target.dataset.art);
    $('st-gps').onclick = () => {
      if (!navigator.geolocation) return H.melde('Dieses Gerät gibt keinen Standort frei.');
      H.melde('Standort wird gesucht …');
      navigator.geolocation.getCurrentPosition(p => { setzeStart([p.coords.latitude, p.coords.longitude]); karte.setView(H.daten.start, 15); }, () => H.melde('Kein Standort. Erlaube ihn in den Einstellungen oder tippe den Startpunkt auf der Karte an.'), { enableHighAccuracy: true, timeout: 15000 });
    };
    $('st-tipp').onclick = () => { tippStart = true; H.melde('Tippe jetzt auf der Karte auf deinen Startpunkt.'); };
    $('st-zurueck').onclick = () => { punkte.pop(); hand(); };
    $('st-schliessen').onclick = () => { if (punkte.length > 2) { punkte.push(punkte[0]); hand(); } };
    $('st-leeren').onclick = () => { punkte = []; hand(); };
    $('st-los').onclick = los;
    $('st-liste').onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.st) { const s = H.daten.strecken.find(x => x.id === +b.dataset.st); setzeArt('runde'); $('st-zwei').checked = false; zeichne(s); ergebnis(s); $('karte').scrollIntoView({ block: 'center' }); }
      if (b.dataset.weg && await H.frage('Diese Strecke löschen?', 'Löschen')) { H.daten.strecken = H.daten.strecken.filter(x => x.id !== +b.dataset.weg); H.speichern(); liste(); }
    };
  }
  function zeige(h, km) { start(h); karte.invalidateSize(); zeigeStart(); liste(); if (km) { $('st-km').value = km; setzeArt('runde'); $('st-zwei').checked = false; } }
  return { zeige, runde, laenge, versetzt };
})();
