'use strict';
// Polteraufnahme: Eingabe, Fotos, Karte und Excel. Gerechnet wird in polter-rechnen.js.
{
const { $, bau, knopf, reihe, eingabe, blatt, blattZu, melde, zahl, db, geo, merc, gib, tag, zeichne, zeigeBox, flaecheBei, name, aufSchirm, schrift } = App;
const VS = { IS: { PH: 'PH – Papier-, Zellstoffholz', BH: 'BH – Brenn-, Energieholz', BA: 'BA – Brennholz Automaten' }, S: { VP: 'VP – Verpackung, Paletten', SB: 'SB – Säge, Bauholz' }, L: { SB: 'SB – Säge, Bauholz', VP: 'VP – Verpackung, Paletten', PH: 'PH – Papier-, Zellstoffholz', BH: 'BH – Brenn-, Energieholz' } };
const VERFAHREN = { einzel: 'Einzelstämme mit Kluppe (HVA 2.1)', M: 'Stichprobe Mittendurchmesser (HVA 2.2.1)', F: 'Stichprobe Stirnflächen (HVA 2.2.2)', foto: 'Foto der Stirnflächen (eigene Kontrolle)' };
const SEITEN = { v: 'Vorderseite', h: 'Rückseite' };
const fix = (n, st) => Number.isFinite(n) ? n.toLocaleString('de-DE', { minimumFractionDigits: st, maximumFractionDigits: st }) : '–';
const lies = s => { const n = parseFloat(String(s).trim().replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : null; };
// Höhen: „245“ sind Zentimeter, „2,45“ und einstellige Zahlen sind Meter
const liesHoehe = s => { const n = lies(s); return n == null ? null : Holz.rund(/[.,]/.test(s) || n < 10 ? n : n / 100); };
const alsText = n => n == null ? '' : String(n).replace('.', ',');
const kennung = () => Date.now() + '-' + Math.random().toString(36).slice(2, 7);

let polter = [], offen = null, frisch = null, setzen = null, uhr = null, kamera = null;

// ---------- Speichern: jede Eingabe sofort, damit im Wald nichts verloren geht ----------
async function sichere() {
  clearTimeout(uhr); uhr = null;
  try { await db('ablage', 'put', polter, 'polter'); } catch { melde('Speichern nicht möglich. Bitte Speicherplatz prüfen.'); }
}
function geaendert(p) { if (p === frisch) frisch = null; p.geaendert = Date.now(); p.gesendet = null; Holz.ordne(p); if (!uhr) uhr = setTimeout(sichere, 400); }
document.addEventListener('visibilitychange', () => { if (uhr && document.visibilityState === 'hidden') sichere(); });

// ---------- Auswertung ----------
function werte(p) {
  if (p.art === 'raum') { const hand = Holz.raum(p), foto = Holz.fotoRaum(p); return { hand, foto, menge: hand.fertig ? hand.netto : foto?.fertig ? foto.netto : null, einheit: 'rm' }; }
  const foto = p.fotos.v.length + p.fotos.h.length ? Holz.fotoStamm(p) : null;
  const hand = p.verfahren === 'einzel' ? Holz.einzeln(p) : p.verfahren === 'foto' ? { fertig: false, hinweise: [] } : Holz.stichprobe(p);
  return { hand, foto, menge: hand.fertig ? hand.fm : foto?.fertig ? foto.fm : null, einheit: 'fm' };
}
const mengeText = p => { const w = werte(p); return w.menge == null ? 'unvollständig' : `${fix(w.menge, 2)} ${w.einheit}${w.hand.fertig ? '' : ' (Foto)'}`; };
const holzText = p => p.holz.filter(h => h.proz > 0).map(h => Holz.ARTEN[h.art][0] + (h.proz < 100 ? ` ${h.proz} %` : '')).join(', ');

// ---------- Liste ----------
function zeigeListe() {
  schliesse();
  const neu = polter.filter(p => !p.gesendet), teile = [];
  if (polter.length) {
    const s = e => polter.map(werte).filter(w => w.einheit === e && w.menge != null).reduce((a, w) => a + w.menge, 0);
    teile.push(bau('p', `Zusammen ${fix(s('rm'), 2)} rm und ${fix(s('fm'), 2)} fm.`));
    teile.push(reihe(knopf(`Excel senden: alle (${polter.length})`, () => sende(polter), 'haupt'), ...(neu.length && neu.length < polter.length ? [knopf(`Excel: nur neue (${neu.length})`, () => sende(neu))] : [])));
  } else teile.push(bau('p', 'Noch keine Polter aufgenommen. Tippe unten auf „Raummaß“ oder „Stammholz“.'));
  for (const p of [...polter].sort((a, b) => b.zeit - a.zeit)) teile.push(zeile(p));
  blatt(`Polter (${polter.length})`, ...teile);
  zeichne();
}
function zeile(p) {
  const d = bau('div', null, 'bestand');
  d.append(bau('b', `${p.nr || 'ohne Nummer'}: ${mengeText(p)}`), bau('span', `${p.art === 'raum' ? 'Raummaß' : 'Stammholz'}, ${holzText(p) || 'Holzart offen'}${p.abteilung ? ', Abt. ' + p.abteilung : ''}${p.lat == null ? ', ohne Lage' : ''}${p.gesendet ? ', gesendet' : ''}`),
    reihe(knopf('Öffnen', () => zeigePolter(p)), ...(p.lat == null ? [] : [knopf('Auf Karte zeigen', () => aufKarte(p))])));
  return d;
}
function aufKarte(p) { App.folgeNicht(); const [x, y] = merc(p.lon, p.lat); kurz(p); zeigeBox([x - 150, y - 250, x + 150, y + 50]); }
function kurz(p) {
  schliesse();
  blatt('Polter ' + (p.nr || 'ohne Nummer'), bau('p', mengeText(p)), bau('p', `${holzText(p)}${p.abteilung ? ', Abteilung ' + p.abteilung : ''}`), bau('p', lageText(p), 'leise'), reihe(knopf('Öffnen', () => zeigePolter(p), 'haupt'), knopf('Alle Polter', zeigeListe)));
}
function beginne(art, stelle) {
  const letzte = polter.reduce((a, p) => !a || p.zeit > a.zeit ? p : a, null), nr = letzte && /^\d+$/.test(letzte.nr) ? String(+letzte.nr + 1).padStart(letzte.nr.length, '0') : '';
  const gleich = polter.filter(p => p.art === art).reduce((a, p) => !a || p.zeit > a.zeit ? p : a, null);
  const p = { id: kennung(), art, nr, los: letzte?.los || '', betrieb: letzte?.betrieb || '', abteilung: '', holz: gleich ? gleich.holz.map(h => ({ ...h })) : [{ art: 'Fi', proz: 100 }], sorte: gleich?.sorte || (art === 'raum' ? 'IS' : 'L'), vs: gleich?.vs || (art === 'raum' ? 'PH' : 'SB'), laenge: gleich?.laenge ?? null,
    lat: null, lon: null, genau: null, lage: '', notiz: '', fotos: { v: [], h: [] }, zeit: Date.now(), geaendert: Date.now(), gesendet: null };
  if (art === 'raum') Object.assign(p, { ls: null, vorne: { lab: null, ha: [], hb: null }, hinten: { lab: null, ha: [], hb: null }, nurVorne: false,  unterlagen: null, faktorHand: gleich?.faktorHand || null });
  else Object.assign(p, { verfahren: gleich?.verfahren || 'foto', rinde: 'auRa', rindeCm: null, stueck: null, staemme: [], strich: { v: {}, h: {} } });
  schliesse();
  polter.push(p);
  const o = App.ort();
  if (stelle) { const [lon, lat] = geo(...stelle); lageAus(p, lat, lon, null); }
  else if (o && o.genau <= 25) lageAus(p, o.lat, o.lon, o.genau);
  geaendert(p);
  navigator.storage?.persist?.();
  zeigePolter(p);
  frisch = p;
}

// ---------- Lage ----------
function lageAus(p, lat, lon, genau) {
  p.lat = lat; p.lon = lon; p.genau = genau; p.lage = genau == null ? 'Karte' : 'GPS';
  const f = flaecheBei(merc(lon, lat));
  if (f) p.abteilung = name(f);
}
const lageText = p => p.lat == null ? 'Noch keine Lage gesetzt.' : `${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}, ${p.lage === 'GPS' ? `GPS auf ± ${zahl(p.genau, 0)} m` : 'auf der Karte gesetzt'}`;

// ---------- Aufnahmeblatt ----------
function schliesse() {
  offen = null; $('blatt').classList.remove('voll');
  if (frisch) { const weg = frisch; frisch = null; polter = polter.filter(p => p !== weg); sichere(); }   // geöffnet, aber nichts eingetragen
  else if (uhr) sichere();
}
function wahl(liste, wert, tun) {
  const s = bau('select');
  for (const [w, t] of Object.entries(liste)) { const o = bau('option', t); o.value = w; s.append(o); }
  s.value = wert; s.onchange = () => tun(s.value);
  return s;
}
function feld(titel, wert, tun, art = 'decimal', platz = '') {
  const i = bau('input');
  i.type = 'text'; i.inputMode = art; i.autocomplete = 'off'; i.value = alsText(wert); i.placeholder = platz;
  i.oninput = () => tun(i.value, i);
  return titel ? eingabe(titel, i) : i;
}
const paar = (...k) => { const d = bau('div', null, 'paar'); d.append(...k); return d; };

function zeigePolter(p) {
  offen = p;
  const ergebnis = bau('div', null, 'ergebnis'), neu = () => { geaendert(p); male(); }, nochmal = () => { geaendert(p); const o = $('blattinhalt').scrollTop; zeigePolter(p); $('blattinhalt').scrollTop = o; };
  const male = () => maleErgebnis(p, ergebnis), teile = [ergebnis];
  const doppelt = bau('p', 'Diese Polternummer gibt es schon.', 'warnung');
  const pruefeNr = () => { doppelt.hidden = !p.nr || !polter.some(a => a !== p && a.nr === p.nr && a.betrieb === p.betrieb); };
  pruefeNr();
  teile.push(paar(feld('Polter-Nr.', p.nr, s => { p.nr = s.trim(); neu(); pruefeNr(); kopf(); }, 'numeric'), feld('Los-Nr.', p.los, s => { p.los = s.trim(); neu(); }, 'text')), doppelt);
  const abt = feld('', p.abteilung, s => { p.abteilung = s.trim(); neu(); }, 'text');
  teile.push(paar(feld('Betrieb', p.betrieb, s => { p.betrieb = s.trim(); neu(); pruefeNr(); }, 'text'), eingabe('Abteilung', abt)));

  // Lage
  const lage = bau('p', lageText(p), 'leise');
  teile.push(bau('h2', 'Lage'), lage, reihe(knopf('Mein Standort', () => {
    const o = App.ort();
    if (!o) { App.standortAn(); return melde('Standort wird gesucht. Tippe gleich noch einmal.'); }
    lageAus(p, o.lat, o.lon, o.genau); abt.value = p.abteilung; lage.textContent = lageText(p); neu();
    if (o.genau > 15) melde(`GPS gerade nur auf ± ${zahl(o.genau, 0)} m genau. Auf der Karte lässt es sich berichtigen.`);
  }), knopf('Auf der Karte setzen', () => {
    const q = p.lat == null ? null : merc(p.lon, p.lat);
    frisch = null; sichere(); blattZu(); setzen = p; App.folgeNicht();
    if (q) zeigeBox([q[0] - 100, q[1] - 100, q[0] + 100, q[1] + 100]);
    melde('Tippe auf die Stelle, an der das Polter liegt.');
  })));

  // Holz
  teile.push(bau('h2', 'Holz'));
  const arten = Object.fromEntries(Object.entries(Holz.ARTEN).map(([k, a]) => [k, a[0]]));
  p.holz.forEach((h, i) => teile.push(paar(eingabe(i ? `Holzart ${i + 1}` : 'Holzart', wahl(arten, h.art, w => { h.art = w; neu(); })), feld('Anteil %', h.proz, s => { h.proz = lies(s) || 0; neu(); }))));
  const mehr = [];
  if (p.holz.length < 3) mehr.push(knopf('Weitere Holzart', () => { p.holz.push({ art: 'Ki', proz: Math.max(0, 100 - p.holz.reduce((s, h) => s + h.proz, 0)) }); nochmal(); }));
  if (p.holz.length > 1) mehr.push(knopf('Letzte entfernen', () => { p.holz.pop(); if (p.holz.length === 1) p.holz[0].proz = 100; nochmal(); }));
  teile.push(reihe(...mehr));
  if (p.art === 'raum') teile.push(paar(eingabe('Sorte', wahl({ IS: 'IS – Industrieholz kurz', S: 'S – Standardlängen' }, p.sorte, w => { p.sorte = w; p.vs = Object.keys(VS[w])[0]; nochmal(); })), eingabe('Verwendung', wahl(VS[p.sorte], p.vs, w => { p.vs = w; neu(); }))));
  else teile.push(eingabe('Verwendung', wahl(VS.L, p.vs, w => { p.vs = w; neu(); })));
  teile.push(feld(p.art === 'raum' ? 'Bestelllänge in m (Poltertiefe)' : p.verfahren === 'einzel' ? 'Übliche Länge in m (Vorgabe je Stamm)' : 'Bestelllänge in m', p.laenge, s => { p.laenge = lies(s); neu(); }, 'decimal', 'z. B. 3'));

  if (p.art === 'raum') teile.push(...raumTeile(p, neu, nochmal)); else teile.push(...stammTeile(p, neu, nochmal));
  teile.push(...fotoTeile(p, neu));

  const notiz = bau('textarea');
  notiz.value = p.notiz; notiz.oninput = () => { p.notiz = notiz.value; neu(); };
  let sicher = false;
  const weg = knopf('Polter löschen', async () => {
    if (!sicher) { sicher = true; weg.textContent = 'Wirklich löschen?'; return; }
    polter = polter.filter(a => a !== p);
    for (const f of [...p.fotos.v, ...p.fotos.h]) db('ablage', 'delete', 'foto-' + f.id).catch(() => {});
    await sichere(); zeigeListe();
  }, 'weg');
  teile.push(eingabe('Bemerkung', notiz), bau('p', 'Bitte keine Namen oder andere Personendaten eintragen.', 'leise'), reihe(knopf('Fertig', zeigeListe, 'haupt'), weg));
  const kopf = () => { $('blatttitel').textContent = `${p.art === 'raum' ? 'Raummaß' : 'Stammholz'}: Polter ${p.nr || 'ohne Nummer'}`; };
  blatt('', ...teile);
  $('blatt').classList.add('voll');
  kopf(); male(); zeichne();
}

function maleErgebnis(p, ziel) {
  const w = werte(p), k = bau('div', null, 'kennzahlen'), kachel = (a, b) => { const d = bau('div'); d.append(bau('b', a), bau('span', b)); k.append(d); }, teile = [k];
  if (p.art === 'raum') {
    kachel(w.hand.fertig ? fix(w.hand.netto, 2) + ' rm' : '–', 'Handmaß netto');
    kachel(w.hand.fertig ? `${fix(w.hand.brutto, 2)} × ${fix(w.hand.faktor, 2)}` : '–', 'Brutto × Faktor');
    kachel(w.foto?.fertig ? fix(w.foto.netto, 2) + ' rm' : '–', 'Foto netto');
  } else {
    kachel(w.hand.fertig ? fix(w.hand.fm, 2) + ' fm' : '–', 'Handmaß o. R.');
    kachel(w.hand.fertig ? w.hand.stueck : w.foto?.stueck ?? w.foto?.gezaehlt ?? '–', 'Stück');
    kachel(w.foto?.fertig ? fix(w.foto.fm, 2) + ' fm' : '–', 'Foto o. R.');
  }
  const a = w.hand.fertig && w.foto?.fertig ? abweichung(p, w) : null;
  if (a != null) teile.push(bau('p', `Das Foto liegt ${fix(Math.abs(a) * 100, 1)} % ${a < 0 ? 'unter' : 'über'} dem Handmaß.`));
  if (w.hand.hva) teile.push(bau('p', 'Handmaß vollständig nach HVA V 3.1.', 'gut'));
  else if (w.foto?.fertig && !w.hand.fertig) teile.push(bau('p', 'Fotomaß: nur eigene Kontrolle, kein Verkaufs- oder Abrechnungsmaß.', 'warnung'));
  if (p.art === 'stamm' && w.foto?.fertig) teile.push(bau('p', `${w.foto.fehler ? `Erwarteter Fehler der Foto-Festmeter: etwa ± ${zahl(w.foto.fehler * 100, 0)} % (Modellrechnung, noch nicht an Poltern geprüft).` : 'Der Fehler der Foto-Festmeter lässt sich so nicht abschätzen.'}${w.foto.kontrolle >= 3 ? ` ${w.foto.berichtigung === 1 ? `Maßstab aus ${w.foto.kontrolle} gekluppten Stirnflächen.` : `Durchmesser nach ${w.foto.kontrolle} gekluppten Stirnflächen um ${fix((w.foto.berichtigung - 1) * 100, 1)} % berichtigt.`}` : ''}`));
  const q = p.art === 'stamm' && p.verfahren !== 'einzel' && (w.hand.fertig ? w.hand : w.foto?.fertig ? w.foto : null);
  if (q) teile.push(bau('p', q.holzkante ? `Die Kreise liegen auf der Holzkante, deshalb kein Rindenabzug. Mittlerer Durchmesser ohne Rinde ${fix(q.mittelD, 1)} cm.` : p.rinde === 'ohRa' ? `Ohne Rinde gemessen, kein Abzug. Mittlerer Durchmesser ${fix(q.mittelD, 1)} cm.` : `Rinde ist abgezogen: im Mittel ${fix(q.mittelR, 1)} cm mit und ${fix(q.mittelD, 1)} cm ohne Rinde (${p.rinde === 'maRa' ? 'eigener Abzug' : `${Holz.ARTEN[p.holz[0].art][0]}, HVA Tab. 9`}).`));
  const kl = (w.hand.fertig && w.hand.klassen) || w.foto?.klassen;
  if (kl) teile.push(klassenTafel(kl, w.hand.fertig ? 'Stärkeklassen ohne Rinde' : 'Stärkeklassen ohne Rinde, aus dem Foto'));
  const hin = [...(p.verfahren === 'foto' ? [] : w.hand.hinweise), ...(w.foto?.hinweise || []).map(t => 'Foto: ' + t)];
  if (hin.length) { const u = bau('ul', null, 'hinweise'); hin.forEach(t => u.append(bau('li', t))); teile.push(u); }
  ziel.replaceChildren(...teile);
}
const abweichung = (p, w) => p.art === 'raum' ? w.foto.netto / w.hand.netto - 1 : w.foto.fm / w.hand.fm - 1;
function klassenTafel(kl, titel) {
  const t = bau('table'), kopf = bau('tr'); t.append(bau('caption', titel), kopf);
  ['Klasse', 'Stück', 'fm o. R.', 'Anteil fm'].forEach(x => kopf.append(bau('th', x)));
  for (const k of kl) { const z = bau('tr'); [k.klasse, zahl(k.stueck, 1), fix(k.fm, 2), fix(k.anteilFm * 100, 0) + ' %'].forEach(x => z.append(bau('td', x))); t.append(z); }
  return t;
}

// ---------- Raummaß ----------
function raumTeile(p, neu, nochmal) {
  const teile = [bau('h2', 'Aufmaß mit Band und Messlatte'), bau('p', 'Länge an der Basis vom äußersten linken bis zum äußersten rechten Stamm. Höhen in cm, senkrecht über der Sektionsmitte, Latte am Holz ansetzen. Vorne und hinten am selben Polterende beginnen.', 'leise')];
  const kaesten = [], lsFeld = bau('div');
  const maleLs = () => {
    const soll = Holz.sektionSoll(Math.max(p.vorne.lab || 0, 0.01));
    lsFeld.replaceChildren(eingabe('Sektionslänge', wahl(Object.fromEntries([1, 2, 4, 6, 8, 10].map(x => [x, `${x} m${x === soll && p.vorne.lab ? ' (nach Tab. 19)' : ''}`])), p.ls || soll || 1, w => { p.ls = +w; neu(); kaesten.forEach(f => f()); })));
  };
  const seite = (s, titel) => {
    const kasten = bau('div', null, 'seite'), hoehen = bau('div');
    const maleHoehen = () => {
      hoehen.replaceChildren();
      if (!(s.lab > 0) || !(p.ls > 0)) return;
      const t = Holz.teilung(s.lab, p.ls);
      if (t.n > 60) return hoehen.append(bau('p', 'Zu viele Sektionen. Bitte Länge und Sektionslänge prüfen.', 'warnung'));
      if (t.n > 20) hoehen.append(bau('p', 'HEP nimmt höchstens 20 Höhen je Seite an.', 'warnung'));
      const z = (text, wert, tun) => {
        const l = bau('label', null, 'hoehe'), aus = bau('output', wert ? fix(wert, 2) + ' m' : ''), i = feld('', wert ? Math.round(wert * 100) : null, v => { const h = liesHoehe(v); tun(h); aus.textContent = h ? fix(h, 2) + ' m' : ''; l.classList.toggle('unklar', h != null && (h > 5 || h < 0.3)); neu(); }, 'decimal', 'cm');
        i.enterKeyHint = 'next';
        i.onkeydown = e => { if (e.key === 'Enter') { const a = [...$('blattinhalt').querySelectorAll('.hoehe input')], n = a[a.indexOf(i) + 1]; n ? n.focus() : i.blur(); } };
        l.append(bau('span', text), i, aus);
        hoehen.append(l);
      };
      t.mitten.forEach((m, i) => z(`${i + 1}. Mitte bei ${fix(m, 2)} m`, s.ha[i], h => { s.ha[i] = h; }));
      if (t.lb > 0) z(`Rest B (${fix(t.lb, 2)} m), Mitte bei ${fix(t.mitteB, 2)} m`, s.hb, h => { s.hb = h; });
    };
    kasten.append(bau('h3', titel), feld('Poltergesamtlänge in m', s.lab, v => {
      const n = lies(v);
      s.lab = n == null ? null : Holz.rund(n);
      if (s === p.vorne) { p.ls = Holz.sektionSoll(s.lab || 0.01) || 10; maleLs(); }
      kaesten.forEach(f => f()); neu();
    }, 'decimal', 'z. B. 18,40'), hoehen);
    kaesten.push(maleHoehen);
    return kasten;
  };
  if (p.vorne.lab && !p.ls) p.ls = Holz.sektionSoll(p.vorne.lab);
  teile.push(seite(p.vorne, 'Vorderseite'), lsFeld);
  const l = bau('label', null, 'zeile'), i = bau('input');
  i.type = 'checkbox'; i.checked = p.nurVorne; i.onchange = () => { p.nurVorne = i.checked; nochmal(); };
  l.append(i, 'Rückseite nicht gemessen (nur Kontrolle)');
  if (!p.nurVorne) teile.push(seite(p.hinten, 'Rückseite'));
  teile.push(l, feld('Unterlagen C in rm (geschätzt)', p.unterlagen, s => { p.unterlagen = lies(s); neu(); }));
  teile.push(feld('Reduktionsfaktor (leer: nach HVA Tab. 18)', p.faktorHand, s => { const n = lies(s); p.faktorHand = n > 0.5 && n <= 1 ? n : null; neu(); }, 'decimal', 'z. B. 0,96'));
  maleLs(); kaesten.forEach(f => f());
  return teile;
}

// ---------- Stammholz ----------
function stammTeile(p, neu, nochmal) {
  const teile = [bau('h2', 'Aufmaß'), eingabe('Verfahren', wahl(VERFAHREN, p.verfahren, w => { p.verfahren = w; nochmal(); }))];
  teile.push(paar(eingabe('Rinde', wahl({ auRa: 'mit Rinde, Abzug nach Tabelle', maRa: 'mit Rinde, eigener Abzug', ohRa: 'ohne Rinde gemessen' }, p.rinde, w => { p.rinde = w; nochmal(); })), ...(p.rinde === 'maRa' ? [feld('Abzug cm', p.rindeCm, s => { p.rindeCm = lies(s); neu(); })] : [])));
  if (p.verfahren !== 'einzel') teile.push(feld(p.verfahren === 'foto' ? 'Von Hand gezählt (leer: Stückzahl aus dem Foto)' : 'Gesamtstückzahl einschließlich Unterlagen', p.stueck, s => { p.stueck = Math.round(lies(s) || 0) || null; neu(); }, 'numeric'));
  if (p.verfahren === 'einzel') {
    const liste = bau('div');
    const male = () => {
      const z = p.staemme.map((s, i) => {
        const r = Holz.einzeln({ ...p, staemme: [s] }).liste[0], d = bau('div', null, 'stamm'), x = knopf('×', () => { p.staemme.splice(i, 1); neu(); male(); }, 'weg');
        x.setAttribute('aria-label', `Stamm ${i + 1} löschen`);
        d.append(bau('span', `${i + 1}. ${s.nr ? s.nr + ': ' : ''}${fix(s.l, 1)} m, ${s.d1}${s.d2 ? '/' + s.d2 : ''} cm, ${r.klasse}, ${fix(r.fm, 2)} fm${r.fehltD2 ? ', 2. Messung fehlt' : ''}`), x);
        return d;
      });
      liste.replaceChildren(...z.reverse());
    };
    const e = { nr: '', l: p.laenge, d1: null, d2: null }, nr = feld('Holz-Nr.', '', s => { e.nr = s.trim(); }, 'numeric'), la = feld('Länge m', e.l, s => { e.l = lies(s); }), d1 = feld('Ø 1 cm', null, s => { e.d1 = lies(s); }), d2 = feld('Ø 2 cm', null, s => { e.d2 = lies(s); });
    const dazu = () => {
      const lang = e.l || p.laenge;
      if (!(lang > 0) || !(e.d1 >= 5) || e.d1 > 200 || e.d2 > 200) return melde('Bitte Länge und Durchmesser prüfen.');
      p.staemme.push({ nr: e.nr, l: lang, d1: e.d1, d2: e.d2, art: p.holz[0].art });
      if (/^\d+$/.test(e.nr)) { e.nr = String(+e.nr + 1).padStart(e.nr.length, '0'); nr.querySelector('input').value = e.nr; }
      e.d1 = e.d2 = null; d1.querySelector('input').value = d2.querySelector('input').value = '';
      neu(); male(); d1.querySelector('input').focus();
    };
    d2.querySelector('input').onkeydown = v => { if (v.key === 'Enter') dazu(); };
    teile.push(bau('p', 'Mittendurchmesser mit geeichter Kluppe. Ab 20 cm o. R. zwei Messungen über Kreuz.', 'leise'), paar(nr, la), paar(d1, d2), reihe(knopf('Stamm hinzufügen', dazu, 'haupt')), liste);
    male();
  } else if (p.verfahren !== 'foto') {
    const F = p.verfahren === 'F';
    teile.push(bau('p', F ? 'Markierungslinien vorne und hinten: Abstand 0,5 m bei 60 bis 120 fm, 1 m bis 300 fm, darüber 2 m. Alle berührten Stirnflächen einmal messen, Erdstammstücke nicht.' : 'Vor dem Poltern messen. Jedes Stück der Teilmenge einmal kluppen, keines auslassen.', 'leise'), bau('p', 'Je Stück auf den Durchmesser tippen (ganze cm, abgerundet).', 'leise'));
    for (const s of F ? ['v', 'h'] : ['v']) {
      const t = p.strich[s], n = bau('span'), gitter = bau('div', null, 'striche');
      let minus = false;
      const summe = () => { n.textContent = `${F ? SEITEN[s] + ': ' : ''}${Object.values(t).reduce((a, b) => a + b, 0)} Stück gemessen`; };
      for (let d = 8; d <= 75; d++) {
        const b = knopf('', () => { t[d] = Math.max(0, (t[d] || 0) + (minus ? -1 : 1)); if (!t[d]) delete t[d]; schreib(); summe(); neu(); }), schreib = () => { b.replaceChildren(bau('b', d), bau('span', t[d] || '')); b.classList.toggle('da', !!t[d]); };
        schreib(); gitter.append(b);
      }
      const m = knopf('Abziehen', () => { minus = !minus; m.setAttribute('aria-pressed', minus); });
      const zk = bau('div', null, 'zaehlkopf'); zk.append(n, m);
      summe(); teile.push(zk, gitter);
    }
  }
  return teile;
}

// ---------- Fotos ----------
function fotoTeile(p, neu) {
  const teile = [bau('h2', p.art === 'raum' ? 'Kontrolle mit Foto' : 'Stückzahl und Durchmesser aus dem Foto'), bau('p', 'Miss vorne einmal mit dem Band die Länge zwischen zwei Stellen, die du im Foto wiedererkennst, am besten vom linken bis zum rechten Ende. Das ist der Maßstab, Kluppen ist freiwillig. Gerade von vorn mit Zoom 1× fotografieren.' + (p.art === 'stamm' ? ' Immer beide Seiten fotografieren, denn das Foto zeigt nur Stock- oder Zopfenden und nicht die Stammmitte.' : '') + ' Lange Polter in mehreren Fotos von links nach rechts: seitlich weitergehen, gleichen Abstand halten und jedes Foto um etwa ein Drittel überlappen lassen. Doppelte Stücke am Übergang rechnet die App heraus.', 'leise')], marken = [];
  const lang = (t, s, platz) => feld(t, p.front?.[s], w => { p.front = { ...p.front, [s]: lies(w) }; neu(); marken.forEach(f => f()); }, 'decimal', platz);
  teile.push(paar(lang('Gemessene Länge vorne m', 'v', p.art === 'raum' ? 'wie Gesamtlänge' : 'z. B. 14,80'), lang('hinten m', 'h', 'wie vorne')));
  if (p.art === 'stamm' && p.rinde !== 'ohRa') teile.push(eingabe('Kreise im Foto liegen auf', wahl({ holz: 'Holzkante, also schon ohne Rinde', rinde: 'Rinde außen, Abzug nach Tabelle' }, p.kante || 'holz', w => { p.kante = w; neu(); })));
  for (const s of ['v', 'h']) {
    const k = bau('div', null, 'fotos'), w = bau('input');
    w.type = 'file'; w.accept = 'image/*'; w.hidden = true;
    w.onchange = () => { const d = w.files[0]; w.value = ''; if (d) nimmFoto(p, s, d); };
    p.fotos[s].forEach((f, i) => { const b = knopf('', () => oeffneFoto(p, s, f)), marke = () => { b.textContent = `${SEITEN[s]} ${i + 1}${f.eich && Holz.masstab(f) ? '' : f.eich?.art === 'front' ? punkteOffen(p, s, f) ? ' (Punkte fehlen)' : Holz.frontLaenge(p, s) ? ' (anderes Foto offen)' : ' (Länge fehlt)' : ' (Maßstab fehlt)'}`; }; marke(); marken.push(marke); k.append(b); });
    k.append(knopf(p.fotos[s].length ? '+ weiteres Foto' : `+ Foto ${SEITEN[s]}`, () => w.click()), w);
    teile.push(k);
  }
  return teile;
}
// Brennweite (auf Kleinbild umgerechnet) aus den Bilddaten: zeigt, ob mit demselben Objektiv und Zoom fotografiert wurde
function brennweite(puffer) {
  try {
    const d = new DataView(puffer);
    if (d.getUint16(0) !== 0xFFD8) return null;
    for (let o = 2; o < d.byteLength - 12 && d.getUint8(o) === 0xFF; o += 2 + d.getUint16(o + 2)) {
      if (d.getUint16(o) !== 0xFFE1 || d.getUint32(o + 4) !== 0x45786966) continue;
      const t = o + 10, le = d.getUint16(t) === 0x4949, suche = (v, nr) => { const n = d.getUint16(v, le); for (let i = 0; i < n; i++) { const e = v + 2 + i * 12; if (d.getUint16(e, le) === nr) return e; } return null; };
      const e = suche(t + d.getUint32(t + 4, le), 0x8769), b = e && suche(t + d.getUint32(e + 8, le), 0xA405);
      return b ? d.getUint16(b + 8, le) || null : null;
    }
  } catch {}
  return null;
}
async function nimmFoto(p, s, datei) {
  const adr = URL.createObjectURL(datei);
  try {
    const i = new Image();
    i.src = adr; await i.decode();
    const k = Math.min(1, 3600 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
    c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88));
    c.width = c.height = 0;
    const f = { id: kennung(), eich: { art: p.fotos[s].at(-1)?.eich.art || 'front', pkt: {}, punkte: [], abstand: null, latte: 2, weg: null, k: kamera?.k || null, seite: Math.max(i.naturalWidth, i.naturalHeight) / i.naturalWidth, hoehe: i.naturalHeight / i.naturalWidth }, brenn: brennweite(await datei.slice(0, 262144).arrayBuffer()), kontur: [], stuecke: [] };
    await db('ablage', 'put', await b.arrayBuffer(), 'foto-' + f.id);
    p.fotos[s].push(f); geaendert(p); await sichere();
    oeffneFoto(p, s, f);
  } catch { melde('Das Foto konnte nicht gespeichert werden.'); }
  finally { URL.revokeObjectURL(adr); }
}

const leinwand = $('f-bild'), st = leinwand.getContext('2d'), finger = new Map();
const frontFotos = (p, s) => p.fotos[s].filter(f => f.eich?.art === 'front');
const plaetze = (p, s, f) => { const l = frontFotos(p, s); return Holz.stellen(l.indexOf(f), l.length); };
const punkteOffen = (p, s, f) => plaetze(p, s, f).filter(k => !f.eich.pkt?.[k]).length;
const STELLEN = { a: ['A', 'das linke Ende der gemessenen Strecke'], b: ['B', 'das rechte Ende der gemessenen Strecke'], r1: ['1', 'ein auffälliges Stück rechts, das auch im nächsten Foto zu sehen ist'], r2: ['2', 'ein zweites auffälliges Stück rechts, weit weg vom ersten und auch im nächsten Foto zu sehen'], l1: ['1', 'dasselbe Stück wie im kleinen Bild (Punkt 1 im vorigen Foto)'], l2: ['2', 'dasselbe Stück wie im kleinen Bild (Punkt 2 im vorigen Foto)'] };
const istFront = () => F.f.eich.art === 'front', gesetzt = () => plaetze(F.p, F.s, F.f).filter(k => F.f.eich.pkt[k]), offeneStelle = () => plaetze(F.p, F.s, F.f).find(k => !F.f.eich.pkt[k]);
let F = null;                                                // geöffnetes Foto: { p, s, f, bild, schritt, x, y, z, wahl, zieh }
const LATTEN = ['linker Zollstock unten', 'linker Zollstock oben', 'rechter Zollstock oben', 'rechter Zollstock unten'];
const MASS = { front: 'Gemessene Polterlänge', scheiben: 'Gekluppte Stirnflächen', strecke: 'Eigene Strecke je Foto', latten: 'Zwei Zollstöcke', abstand: 'Fester Abstand (Versuch)' };
async function oeffneFoto(p, s, f) {
  let bild;
  try {
    const roh = await db('ablage', 'get', 'foto-' + f.id), adr = URL.createObjectURL(new Blob([roh], { type: 'image/jpeg' }));
    bild = new Image(); bild.src = adr; await bild.decode(); setTimeout(() => URL.revokeObjectURL(adr), 1000);
  } catch { return melde('Das Foto ist nicht mehr lesbar.'); }
  F = { p, s, f, bild, b: bild.naturalWidth, h: bild.naturalHeight, schritt: Holz.masstab(f) ? (p.art === 'raum' ? 'umriss' : 'stuecke') : f.eich.art === 'scheiben' && f.stuecke.length ? 'stuecke' : 'mass', wahl: -1, zieh: null };
  $('foto').hidden = false;
  passeEin(); leiste();
  const l = frontFotos(p, s), v = l[l.indexOf(f) - 1];         // voriges Foto als kleines Bild für die Übergangspunkte
  if (f.eich.art === 'front' && v) try {
    const adr = URL.createObjectURL(new Blob([await db('ablage', 'get', 'foto-' + v.id)], { type: 'image/jpeg' })), b = new Image();
    b.src = adr; await b.decode(); setTimeout(() => URL.revokeObjectURL(adr), 1000);
    if (F?.f === f) { F.vor = { bild: b, f: v }; maleFoto(); }
  } catch {}
}
function passeEin() {
  const r = leinwand.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
  leinwand.width = Math.round(r.width * d); leinwand.height = Math.round(r.height * d);
  F.z = Math.min(r.width / F.b, r.height / F.h); F.x = (r.width - F.b * F.z) / 2; F.y = (r.height - F.h * F.z) / 2; F.klein = F.z;
}
function passeNach() {                                       // nach jeder Änderung der Leiste, damit Tippen und Bild zusammenpassen
  if (!F) return;
  const { klein, z } = F, r = leinwand.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
  if (Math.abs(leinwand.width - r.width * d) < 2 && Math.abs(leinwand.height - r.height * d) < 2) return;
  if (z <= klein * 1.01) passeEin(); else { leinwand.width = Math.round(r.width * d); leinwand.height = Math.round(r.height * d); }
  maleFoto();
}
new ResizeObserver(passeNach).observe(leinwand);
const hin = c => [c[0] * F.b * F.z + F.x, c[1] * F.b * F.z + F.y], her = (x, y) => [(x - F.x) / F.z / F.b, (y - F.y) / F.z / F.b];
const punkteJetzt = () => F.schritt === 'mass' ? (istFront() ? gesetzt().map(k => F.f.eich.pkt[k]) : F.f.eich.punkte) : F.schritt === 'umriss' ? F.f.kontur : null;
let fotoBestellt = false;
function maleFoto() { if (!fotoBestellt) { fotoBestellt = true; requestAnimationFrame(() => { fotoBestellt = false; if (F) maleJetzt(st, hin, Math.min(2, devicePixelRatio || 1)); }); } }
function maleJetzt(c, auf, d) {
  c.setTransform(d, 0, 0, d, 0, 0);
  c.fillStyle = '#111'; c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  c.drawImage(F.bild, F.x, F.y, F.b * F.z, F.h * F.z);
  const zug = (l, zu, farbe, breite) => { if (!l.length) return; c.beginPath(); l.forEach((q, i) => i ? c.lineTo(...auf(q)) : c.moveTo(...auf(q))); if (zu) c.closePath(); c.lineWidth = breite + 2; c.strokeStyle = '#000a'; c.stroke(); c.lineWidth = breite; c.strokeStyle = farbe; c.stroke(); };
  const griff = (q, i, farbe) => { const [x, y] = auf(q); c.beginPath(); c.arc(x, y, i === F.wahl ? 9 : 6, 0, 7); c.fillStyle = i === F.wahl ? '#fff' : farbe; c.fill(); c.lineWidth = 2.5; c.strokeStyle = i === F.wahl ? farbe : '#fff'; c.stroke(); };
  const e = F.f.eich;
  if (F.f.kontur.length) { zug(F.f.kontur, F.f.kontur.length > 2, '#ffe600', 2.5); if (F.schritt === 'umriss') F.f.kontur.forEach((q, i) => griff(q, i, '#c8102e')); }
  if (e.punkte.length) {
    if (e.art === 'strecke') zug(e.punkte, false, '#19c3ff', 3); else { zug(e.punkte.slice(0, 2), false, '#19c3ff', 3); zug(e.punkte.slice(2, 4), false, '#19c3ff', 3); }
    if (F.schritt === 'mass') e.punkte.forEach((q, i) => griff(q, i, '#0a66ff'));
  }
  if (e.art === 'front' && F.schritt === 'mass') gesetzt().forEach((k, i) => { griff(e.pkt[k], i, '#0a66ff'); const [x, y] = auf(e.pkt[k]); c.font = '700 18px system-ui'; c.lineWidth = 4; c.strokeStyle = '#000'; c.strokeText(STELLEN[k][0], x + 11, y - 9); c.fillStyle = '#fff'; c.fillText(STELLEN[k][0], x + 11, y - 9); });
  F.f.stuecke.forEach((s, i) => {
    const [x, y] = auf([s.x, s.y]), r = s.r * F.b * F.z, w = F.schritt === 'stuecke' && i === F.wahl;
    c.beginPath(); c.arc(x, y, r, 0, 7); c.lineWidth = w ? 5 : 2.5; c.strokeStyle = w ? '#fff' : s.soll ? '#19c3ff' : s.erd ? '#ff8a00' : '#39ff14'; c.stroke();
    if (w) { c.lineWidth = 2.5; c.strokeStyle = '#c8102e'; c.stroke(); }
  });
  const kl = e.art === 'front' && F.schritt === 'mass' && F.vor && !F.lupe && [gesetzt()[F.wahl], offeneStelle()].find(k => k === 'l1' || k === 'l2'), kp = kl && F.vor.f.eich.pkt['r' + kl[1]];
  if (kp) {                                                  // Ausschnitt aus dem vorigen Foto: welches Stück ist gemeint?
    const R = 66, b = F.vor.bild, q = R / (0.09 * b.naturalWidth), mx = R + 8, my = R + 8;
    c.save(); c.beginPath(); c.arc(mx, my, R, 0, 7); c.clip(); c.fillStyle = '#111'; c.fill();
    c.drawImage(b, mx - kp[0] * b.naturalWidth * q, my - kp[1] * b.naturalWidth * q, b.naturalWidth * q, b.naturalHeight * q);
    c.restore(); c.beginPath(); c.arc(mx, my, R, 0, 7); c.lineWidth = 3; c.strokeStyle = '#f2b705'; c.stroke(); c.beginPath(); c.arc(mx, my, 6, 0, 7); c.fillStyle = '#0a66ff'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke();
    c.font = '700 14px system-ui'; c.lineWidth = 4; c.strokeStyle = '#000'; c.strokeText('voriges Foto: ' + kl[1], 14, 2 * R + 26); c.fillStyle = '#fff'; c.fillText('voriges Foto: ' + kl[1], 14, 2 * R + 26);
  }
  if (F.lupe) {                                              // Lupe, weil der Finger die Stelle verdeckt
    const [px, py] = F.lupe, B = leinwand.getBoundingClientRect().width, R = 62, mx = px < B / 2 ? B - R - 10 : R + 10, q = 2.6;
    c.save(); c.beginPath(); c.arc(mx, R + 10, R, 0, 7); c.clip(); c.fillStyle = '#111'; c.fill();
    c.drawImage(F.bild, mx + (F.x - px) * q, R + 10 + (F.y - py) * q, F.b * F.z * q, F.h * F.z * q);
    c.restore(); c.beginPath(); c.arc(mx, R + 10, R, 0, 7); c.moveTo(mx - 14, R + 10); c.lineTo(mx + 14, R + 10); c.moveTo(mx, R - 4); c.lineTo(mx, R + 24); c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke();
  }
}
function leiste() {
  for (const [i, s] of [['f-mass', 'mass'], ['f-umriss', 'umriss'], ['f-stuecke', 'stuecke']]) $(i).setAttribute('aria-pressed', F.schritt === s);
  const e = F.f.eich, unten = [], da = Holz.masstab(F.f);
  if (F.schritt === 'mass') {
    const zahlfeld = (t, k) => feld(t, e[k], s => { e[k] = lies(s); geaendert(F.p); text(); if (lern) lern.hidden = !kannLernen(); });
    const kannLernen = () => e.weg > 0 && Holz.masstab(F.f) && !verdreht();
    const lern = e.art !== 'latten' ? null : knopf('Dieses Handy auf festen Abstand einstellen', () => {
      const k = durchmesser({ x: 0.5, y: F.h / F.b / 2, r: 0.01 }, Holz.masstab(F.f)) / 2 * e.seite / e.weg;   // 0,02 Bildbreiten sind d cm
      kamera = { k, brenn: F.f.brenn, zeit: Date.now() };
      db('ablage', 'put', kamera, 'kamera').then(() => melde('Gespeichert. Das gilt nur für dieses Handy und diese Zoomstufe.')).catch(() => melde('Speichern nicht möglich.'));
    });
    const art = eingabe('Maßstab', wahl(MASS, e.art, w => { e.art = w; e.pkt = e.pkt || {}; e.punkte = []; e.abstand = null; if (w === 'abstand') e.k = kamera?.k || null; F.wahl = -1; geaendert(F.p); leiste(); }));
    if (e.art === 'front') unten.push(paar(art, feld('Gemessene Länge m', Holz.frontLaenge(F.p, F.s), w => { F.p.front = { ...F.p.front, [F.s]: lies(w) }; geaendert(F.p); text(); })));
    else if (e.art === 'scheiben') unten.push(art);
    else if (e.art === 'abstand') unten.push(paar(art, zahlfeld('Handy bis Front m', 'weg')));
    else if (e.art === 'strecke') unten.push(paar(art, zahlfeld('Länge m', 'abstand')));
    else { lern.hidden = !kannLernen(); unten.push(art, paar(zahlfeld('Abstand der beiden m', 'abstand'), zahlfeld('Höhe m', 'latte'), zahlfeld('Handy bis Front m', 'weg')), lern); }
  }
  if (F.schritt === 'stuecke' && F.f.stuecke[F.wahl]) { const s = F.f.stuecke[F.wahl]; unten.push(feld('Gekluppter Ø mit Rinde in cm (abgerundet oder mit Komma)', s.soll, w => { s.soll = lies(w); geaendert(F.p); text(); maleFoto(); }, 'decimal', 'nur ausfüllen, wenn gekluppt')); }
  const kn = [];
  if (F.schritt === 'stuecke') {
    const s = F.f.stuecke[F.wahl], gr = k => knopf(k > 1 ? 'Größer' : 'Kleiner', () => { s.r *= k; fertigStueck(); });
    kn.push(knopf('Suchen', suche, 'haupt'));
    if (s) kn.push(gr(1 / 1.04), gr(1.04), knopf(s.erd ? 'Kein Erdstamm' : 'Erdstamm', () => { s.erd = !s.erd; fertigStueck(); }), knopf('Löschen', () => { F.f.stuecke.splice(F.wahl, 1); F.wahl = -1; fertigStueck(); }));
    else if (F.f.stuecke.length) kn.push(knopf('Alle löschen', v => { if (v.target.textContent === 'Alle löschen') { v.target.textContent = 'Wirklich alle?'; return; } F.f.stuecke = []; fertigStueck(); }));
  } else if (F.schritt === 'mass' && e.art === 'front') kn.push(knopf('Punkt löschen', () => { const l = gesetzt(); if (!l.length) return; delete e.pkt[l[F.wahl < 0 ? l.length - 1 : F.wahl]]; F.wahl = -1; geaendert(F.p); leiste(); }));
  else if (F.schritt === 'umriss' || e.art === 'latten' || e.art === 'strecke') kn.push(knopf('Punkt löschen', () => { const l = punkteJetzt(); if (!l.length) return; l.splice(F.wahl < 0 ? l.length - 1 : F.wahl, 1); F.wahl = l.length - 1; geaendert(F.p); leiste(); }));
  const alle = F.p.fotos[F.s], folgt = alle[alle.indexOf(F.f) + 1];
  if (folgt) kn.push(knopf('Nächstes Foto', () => { const { p, s, schritt } = F; sichere(); oeffneFoto(p, s, folgt).then(() => { if (F?.f === folgt && schritt === 'mass') { F.schritt = 'mass'; leiste(); } }); }));
  kn.push(knopf('Ganzes Bild', () => { passeEin(); maleFoto(); }), knopf('Foto löschen', async v => {
    if (v.target.textContent === 'Foto löschen') { v.target.textContent = 'Wirklich löschen?'; return; }
    const { p, s, f } = F, nb = p.fotos[s], n = nb.indexOf(f);
    for (const k of ['r1', 'r2']) delete nb[n - 1]?.eich.pkt?.[k];
    for (const k of ['l1', 'l2']) delete nb[n + 1]?.eich.pkt?.[k];
    p.fotos[s] = p.fotos[s].filter(a => a !== f); await db('ablage', 'delete', 'foto-' + f.id).catch(() => {}); geaendert(p); fotoZu();
  }));
  $('f-eingabe').replaceChildren(...unten);
  $('f-knoepfe').replaceChildren(...kn);
  function stand() { const n = F.f.stuecke.filter(s => s.soll).length, u = Holz.pruefeScheiben(F.f); return u ? 'Achtung: ' + u : n < 2 ? `Gekluppt: ${n}, nötig sind mindestens 2.` : `Gekluppt: ${n}, der Maßstab steht.`; }
  function text() {
    const m = Holz.masstab(F.f), n = e.punkte.length;
    let t;
    if (F.schritt === 'mass' && e.art === 'front') {
      const k = offeneStelle(), i = frontFotos(F.p, F.s).findIndex(f => punkteOffen(F.p, F.s, f));
      t = k ? `Tippe auf ${STELLEN[k][1]}.` : i >= 0 ? `Dieses Foto ist fertig. Im Foto ${i + 1} fehlen noch Punkte.` : !m ? 'Bitte die gemessene Länge eintragen.' : 'Maßstab steht. Weiter mit ' + (F.p.art === 'raum' ? 'dem Umriss.' : '„3 Stücke“.') + (Holz.pruefeKette(F.p.fotos[F.s])[0] ? ' ' + Holz.pruefeKette(F.p.fotos[F.s])[0].text : '');
    } else if (F.schritt === 'mass' && e.art === 'scheiben') t = 'Klupp auf dieser Seite 2 bis 3 Stirnflächen mit Rinde und markiere sie rot. Tippe sie dann unter „3 Stücke“ an und trage den Durchmesser ein. ' + stand();
    else if (F.schritt === 'mass' && e.art === 'abstand') t = !e.k ? 'Dieses Handy ist noch nicht eingestellt: einmal ein Foto mit zwei Zollstöcken und gemessenem Abstand auswerten.' : !m ? 'Bitte den gemessenen Abstand vom Handy zur Front eintragen.' : kamera?.brenn && F.f.brenn && kamera.brenn !== F.f.brenn ? 'Achtung: andere Zoomstufe als beim Einstellen. Der Maßstab stimmt nicht.' : `Maßstab steht${F.f.brenn && kamera?.brenn ? '' : ', die Zoomstufe ließ sich nicht prüfen'}. Zoom immer auf 1× lassen.`;
    else if (F.schritt === 'mass') t = e.art === 'strecke' ? (n < 2 ? `Tippe auf das ${n ? 'rechte' : 'linke'} Ende der gemessenen Strecke, zum Beispiel einen Farbpunkt.` : m ? 'Maßstab steht. Er stimmt nur, wenn du gerade von vorn fotografiert hast.' : 'Bitte die gemessene Länge eintragen.')
      : n < 4 ? `Tippe auf: ${LATTEN[n]}.` : !m ? 'Bitte den Abstand der beiden Zollstöcke eintragen.' : verdreht() ? 'Die vier Punkte liegen nicht in der richtigen Reihenfolge. Bitte prüfen.' : 'Maßstab steht. Weiter mit dem Umriss.';
    else if (F.schritt === 'umriss') { const k = F.f.kontur; t = k.length < 3 ? 'Tippe rund um die Stirnflächen entlang, dicht am Holz. Unterlagen auslassen.' : m ? `Umrissene Fläche ${fix(Holz.inhalt(k.map(c => m(...c))), 2)} m². Punkte lassen sich verschieben.` : 'Umriss steht, der Maßstab fehlt noch.'; }
    else { const s = F.f.stuecke[F.wahl], l = F.f.stuecke; t = s ? `Stück mit ${m ? fix(durchmesser(s, m), 1) + ' cm' : 'unbekanntem'} Durchmesser. ${e.art === 'front' && F.p.kante !== 'rinde' ? 'Der Kreis soll auf der Holzkante liegen, ohne Rinde.' : 'Der Kreis soll die Rinde einschließen.'}${e.art === 'scheiben' ? ' ' + stand() : ''}` : l.length ? `${l.length} Stück markiert. Fehlende antippen, falsche antippen und löschen.${e.art === 'scheiben' ? ' ' + stand() : ''}` : e.art === 'scheiben' ? 'Tippe eine Stirnfläche an, die du gekluppt hast, und trage ihren Durchmesser ein.' : 'Tippe auf „Suchen“ oder markiere die Stücke von Hand.'; }
    $('f-text').textContent = t;
    passeNach();
  }
  text(); maleFoto();
}
function verdreht() { const p = F.f.eich.punkte; return p.length === 4 && !(p[0][0] < p[3][0] && p[1][0] < p[2][0] && p[1][1] < p[0][1] && p[2][1] < p[3][1]); }
const { durchmesser } = Holz;
function fertigStueck() { geaendert(F.p); leiste(); }
function fotoZu() { const p = F.p; F = null; finger.clear(); $('foto').hidden = true; sichere(); const o = $('blattinhalt').scrollTop; zeigePolter(p); $('blattinhalt').scrollTop = o; }

// Suche der Stirnflächen im Umriss, sonst zwischen den Latten
function suche() {
  const m = Holz.masstab(F.f);
  if (!m || verdreht()) return melde(F.f.eich.art === 'scheiben' ? 'Bitte zuerst mindestens 2 gekluppte Stirnflächen antippen und ihren Durchmesser eintragen.' : 'Bitte zuerst den Maßstab setzen, sonst fehlt die Größe der Stirnflächen.');
  if (F.f.kontur.length < 3 && !F.ohneUmriss) { F.ohneUmriss = true; return melde('Umfahre besser zuerst das Polter unter „2 Umriss“, sonst zählt der Hintergrund mit. Füllt das Holz das ganze Bild, tippe noch einmal auf „Suchen“.'); }
  const { b, h } = F, k = F.f.kontur.length > 2 ? F.f.kontur : [[0, 0], [1, 0], [1, h / b], [0, h / b]], xs = k.map(c => c[0]), ys = k.map(c => c[1]);
  const x0 = Math.max(0, Math.min(...xs) * b), x1 = Math.min(b, Math.max(...xs) * b), y0 = Math.max(0, Math.min(...ys) * b), y1 = Math.min(h, Math.max(...ys) * b);
  const mitte = { x: (x0 + x1) / 2 / b, y: (y0 + y1) / 2 / b, r: 0.01 }, cmJePunkt = durchmesser(mitte, m) / (0.02 * b);
  // Auflösung so wählen, dass 7 cm Durchmesser noch 14 Bildpunkte haben, begrenzt auf 2,6 Millionen Bildpunkte
  const f = Math.min(1, 2 * cmJePunkt, Math.sqrt(2.6e6 / ((x1 - x0) * (y1 - y0)))), je = cmJePunkt / f, c = document.createElement('canvas');
  c.width = Math.round((x1 - x0) * f); c.height = Math.round((y1 - y0) * f);
  if (je > 0.9) melde('Das Foto ist für dünne Stücke zu klein aufgelöst. Näher herangehen oder in mehrere Fotos teilen.');
  $('f-text').textContent = 'Stirnflächen werden gesucht …';
  setTimeout(() => {
    if (!F) return;
    const z = c.getContext('2d', { willReadFrequently: true });
    z.drawImage(F.bild, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height);
    const eigen = k.map(q => [(q[0] * b - x0) * f, (q[1] * b - y0) * f]);
    const drin = (x, y) => { let d = false; for (let i = 0, j = eigen.length - 1; i < eigen.length; j = i++) if ((eigen[i][1] > y) !== (eigen[j][1] > y) && x < (eigen[j][0] - eigen[i][0]) * (y - eigen[i][1]) / (eigen[j][1] - eigen[i][1]) + eigen[i][0]) d = !d; return d; };
    const l = findeStirnflaechen(z.getImageData(0, 0, c.width, c.height), Math.max(4, (F.p.art === 'stamm' ? 4.5 : 3) / je), 38 / je, drin);
    // Nachgemessene und als Erdstamm gekennzeichnete Kreise bleiben stehen
    const fest = F.f.stuecke.filter(s => s.soll || s.erd), neu = l.map(s => ({ x: (s.x / f + x0) / b, y: (s.y / f + y0) / b, r: s.r / f / b })).filter(s => !fest.some(q => Math.hypot(q.x - s.x, q.y - s.y) < 0.8 * Math.max(q.r, s.r)));
    F.f.stuecke = [...fest, ...neu];
    F.wahl = -1; fertigStueck();
    melde(`${F.f.stuecke.length} Stück markiert. Bitte alle Kreise prüfen.`);
  }, 60);
}

// Angetippte Stirnfläche selbst einfangen, damit der Kreis nicht von Hand passend gezogen werden muss
function fange(q) {
  const { b, h } = F, halb = 0.09, n = 420, c = document.createElement('canvas'), z = c.getContext('2d', { willReadFrequently: true }), f = n / (2 * halb * b);
  c.width = c.height = n;
  z.drawImage(F.bild, (halb - q[0]) * b * f, (halb - q[1]) * b * f, b * f, h * f);
  const m = Holz.masstab(F.f), je = m ? durchmesser({ x: q[0], y: q[1], r: 0.01 }, m) / (0.02 * b) / f : null;
  const l = findeStirnflaechen(z.getImageData(0, 0, n, n), je ? Math.max(8, 3.5 / je) : 14, je ? Math.min(190, 32 / je) : 170, (x, y) => Math.hypot(x - n / 2, y - n / 2) < 110, 0.4, [n / 2, n / 2]).filter(s => Math.hypot(s.x - n / 2, s.y - n / 2) < 0.75 * s.r);
  const s = l[0];
  return s ? { x: q[0] + (s.x - n / 2) / f / b, y: q[1] + (s.y - n / 2) / f / b, r: s.r / f / b } : null;
}

// Bedienung des Fotos
let strecke = 0, abstand = 0;
const stelle = e => { const r = leinwand.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function vergroessere(k, px, py) { const z = Math.min(12 * F.klein, Math.max(F.klein * 0.8, F.z * k)), q = z / F.z; F.x = px - (px - F.x) * q; F.y = py - (py - F.y) * q; F.z = z; }
function treffer(px, py) {
  let best = -1, weite = 24;
  if (F.schritt === 'stuecke') F.f.stuecke.forEach((s, i) => { const [x, y] = hin([s.x, s.y]), d = Math.hypot(px - x, py - y); if (d < Math.max(12, s.r * F.b * F.z) && d < (best < 0 ? Infinity : weite)) { weite = d; best = i; } });
  else punkteJetzt().forEach((q, i) => { const [x, y] = hin(q), d = Math.hypot(px - x, py - y); if (d < weite) { weite = d; best = i; } });
  return best;
}
leinwand.addEventListener('pointerdown', e => {
  if (!F) return;
  try { leinwand.setPointerCapture(e.pointerId); } catch {}
  const s = stelle(e);
  if (!finger.size) strecke = 0;
  finger.set(e.pointerId, s);
  F.zieh = null;
  if (finger.size === 1) { const i = treffer(...s); if (i >= 0 && (F.schritt !== 'stuecke' || i === F.wahl)) F.zieh = i; }
  if (finger.size === 2) { const [a, b] = [...finger.values()]; abstand = Math.hypot(a[0] - b[0], a[1] - b[1]); strecke = 99; }
});
leinwand.addEventListener('pointermove', e => {
  if (!F || !finger.has(e.pointerId)) return;
  const alt = finger.get(e.pointerId), neu = stelle(e), n = finger.size;
  finger.set(e.pointerId, neu);
  strecke += Math.hypot(neu[0] - alt[0], neu[1] - alt[1]);
  if (strecke < 8) return;
  if (F.zieh != null) {
    const dx = (neu[0] - alt[0]) / F.z / F.b, dy = (neu[1] - alt[1]) / F.z / F.b;
    F.wahl = F.zieh;
    if (F.schritt === 'stuecke') { const s = F.f.stuecke[F.zieh]; s.x += dx; s.y += dy; F.lupe = hin([s.x, s.y]); }
    else { const q = punkteJetzt()[F.zieh]; q[0] += dx; q[1] += dy; F.lupe = hin(q); }
    return maleFoto();
  }
  F.x += (neu[0] - alt[0]) / n; F.y += (neu[1] - alt[1]) / n;
  if (n === 2) { const [a, b] = [...finger.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d > 0 && abstand > 0) vergroessere(d / abstand, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); abstand = d; }
  maleFoto();
});
const los = e => {
  if (!F || !finger.delete(e.pointerId)) return;
  F.lupe = null;
  if (F.zieh != null && strecke >= 8) { F.zieh = null; geaendert(F.p); return leiste(); }
  F.zieh = null;
  if (e.type !== 'pointerup' || finger.size || strecke >= 8) return maleFoto();
  const s = stelle(e), i = treffer(...s), q = her(...s);
  if (i >= 0) { F.wahl = F.schritt === 'stuecke' && F.wahl === i ? -1 : i; return leiste(); }
  if (q[0] < 0 || q[1] < 0 || q[0] > 1 || q[1] > F.h / F.b) return;
  if (F.schritt === 'stuecke') {
    const l = F.f.stuecke.map(x => x.r).sort((a, b) => a - b), m = Holz.masstab(F.f), fang = fange(q);
    F.f.stuecke.push(fang || { x: q[0], y: q[1], r: l.length ? l[l.length >> 1] : m ? 0.01 * 20 / durchmesser({ x: q[0], y: q[1], r: 0.01 }, m) : 0.02 });
    F.wahl = F.f.stuecke.length - 1;
  } else {
    const l = punkteJetzt();
    if (F.schritt === 'mass' && istFront()) {
      const k = offeneStelle();
      if (!k) return melde('Alle Punkte sind gesetzt. Ziehe einen Punkt, um ihn zu verschieben.');
      const da = 'ab'.includes(k) ? null : F.f.stuecke.find(x => Math.hypot(x.x - q[0], x.y - q[1]) < x.r) || fange(q);   // Übergangspunkte rasten auf die Mitte der Stirnfläche ein
      F.f.eich.pkt[k] = da ? [da.x, da.y] : q; F.wahl = -1; geaendert(F.p); return leiste();
    }
    if (F.schritt === 'mass' && ['scheiben', 'abstand'].includes(F.f.eich.art)) return;
    if (F.schritt === 'mass' && l.length >= (F.f.eich.art === 'strecke' ? 2 : 4)) return melde('Alle Punkte sind gesetzt. Ziehe einen Punkt, um ihn zu verschieben.');
    if (F.schritt === 'mass') { l.push(q); F.wahl = l.length - 1; } else { l.splice(F.wahl < 0 ? l.length : F.wahl + 1, 0, q); F.wahl = F.wahl < 0 ? l.length - 1 : F.wahl + 1; }
  }
  geaendert(F.p); leiste();
};
leinwand.addEventListener('pointerup', los);
leinwand.addEventListener('pointercancel', los);
leinwand.addEventListener('wheel', e => { e.preventDefault(); if (F) { vergroessere(e.deltaY > 0 ? 1 / 1.2 : 1.2, ...stelle(e)); maleFoto(); } }, { passive: false });
for (const [i, s] of [['f-mass', 'mass'], ['f-umriss', 'umriss'], ['f-stuecke', 'stuecke']]) $(i).onclick = () => { F.schritt = s; F.wahl = -1; leiste(); };
$('f-zu').onclick = fotoZu;

// ---------- Excel ----------
function tabellen(l) {
  const K = t => ({ w: t, s: 1 }), z2 = w => ({ w, s: 2 }), pr = w => ({ w, s: 3 }), z1 = w => ({ w, s: 7 }), ko = w => ({ w, s: 4 });
  const datum = t => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const alle = l.map(p => ({ p, w: werte(p) })), J = '\n';
  const uebersicht = [['Polter-Nr.', 'Los-Nr.', 'Betrieb', 'Abteilung', 'Datum', 'Aufnahme', 'Verfahren', 'Holzart', 'Sorte', 'Verw.', 'Bestelllänge m', 'Brutto rm', 'Red.-Faktor', 'Netto rm m. R.', 'Stück', 'Mittl. Ø o. R. cm', 'Menge fm o. R.', 'Foto: netto rm', 'Foto: Stück', 'Foto: fm o. R.', 'Foto: erwarteter Fehler ±', 'Foto: nachgemessen', 'Foto gegen Handmaß', 'Einstufung', 'Prüfhinweise', 'Breite (WGS84)', 'Länge (WGS84)', 'Lage durch', 'GPS ± m', 'Bemerkung', 'Rindenabzug', 'Foto: mittl. Ø m. R. cm', 'Foto: mittl. Ø o. R. cm', 'Foto: gemessene Länge vorne m', 'Foto: gemessene Länge hinten m'].map(K),
    ...alle.map(({ p, w: { hand: h, foto: f, menge } }) => { const r = p.art === 'raum', w = { hand: h, foto: f }; return [p.nr, p.los, p.betrieb, p.abteilung, datum(p.zeit), r ? 'Raummaß' : 'Stammholz', r ? 'Sektions-Raummaß (HVA 2.3.1)' : VERFAHREN[p.verfahren], holzText(p), p.sorte, p.vs, z2(p.laenge),
      r && h.fertig ? z2(h.brutto) : null, r && h.fertig ? z2(h.faktor) : null, r && h.fertig ? z2(h.netto) : null, !r && h.fertig ? h.stueck : null, !r && h.fertig ? z1(h.mittelD) : null, !r && h.fertig ? z2(h.fm) : null,
      r && f?.fertig ? z2(f.netto) : null, !r && f ? f.gezaehlt || null : null, !r && f?.fertig ? z2(f.fm) : null, !r && f?.fehler ? pr(f.fehler) : null, !r && f?.fertig ? f.kontrolle : null, h.fertig && f?.fertig ? pr(abweichung(p, w)) : null,
      h.hva ? 'Handmaß nach HVA vollständig' : h.fertig ? 'Handmaß, Hinweise beachten' : menge != null ? 'nur Foto, eigene Kontrolle' : 'unvollständig',
      [...(p.verfahren === 'foto' ? [] : h.hinweise), ...(f?.hinweise || []).map(t => 'Foto: ' + t)].join(' '), ko(p.lat), ko(p.lon), p.lage, p.genau == null ? null : Math.round(p.genau), p.notiz, r ? null : f?.holzkante && !h.fertig ? 'keiner, Kreise liegen auf der Holzkante' : p.rinde === 'ohRa' ? 'ohne Rinde gemessen' : p.rinde === 'maRa' ? `eigener Abzug ${alsText(p.rindeCm || 0)} cm` : `${Holz.ARTEN[p.holz[0].art][0]}, HVA Tab. 9`, !r && f?.fertig && !f.holzkante && p.rinde !== 'ohRa' ? z1(f.mittelR) : null, !r && f?.fertig ? z1(f.mittelD) : null, ...['v', 'h'].map(s => frontFotos(p, s).length ? z2(Holz.frontLaenge(p, s)) : null)]; })];
  // Spalten A bis BH wie im Blatt „Sektionsraummaß“ der Datei „Holzaufnahme HEP“, damit sich die Werte dort einfügen lassen
  const zwanzig = Array.from({ length: 20 }, (_, i) => i), sekt = [[{ w: 'Sektions-Raummaß: Messwerte', s: 5 }], ['Spaltenfolge wie im Blatt „Sektionsraummaß“ der Datei „Holzaufnahme HEP“. Werte ab Zeile 6 dort einfügen (nur Werte).'], ['L_AB und L_B sind die Werte der Vorderseite. Ein x bei „Prüfen“ heißt: Hinten wurde eine andere Länge gemessen, die App rechnet dann je Seite getrennt.'], [],
    ['Polter-Nr.', 'Los-Nr.', 'Abt.', 'HA 1', '% 1', 'HA 2', '% 2', 'HA 3', '% 3', 'Sorte', 'VS', 'Güte', 'T m', 'L_AB m', 'L_S m', ...zwanzig.map(i => 'v' + (i + 1)), ...zwanzig.map(i => 'h' + (i + 1)), 'L_B m', 'H_B vorne', 'H_B hinten', 'Unterl. C rm', 'Prüfen (x)', 'L_AB hinten m', 'Brutto rm', 'Red.-Faktor', 'Netto rm m. R.'].map(K)];
  for (const { p, w } of alle) if (p.art === 'raum') {
    const n = s => s.lab > 0 && p.ls ? Holz.teilung(s.lab, p.ls) : { n: 0, lb: null }, v = n(p.vorne), hi = p.nurVorne ? { n: 0 } : n(p.hinten), h = w.hand;
    sekt.push([p.nr, p.los, p.abteilung, ...[0, 1, 2].flatMap(i => p.holz[i]?.proz > 0 ? [p.holz[i].art, p.holz[i].proz] : [null, null]), p.sorte, p.vs, null, z2(p.laenge), z2(p.vorne.lab), p.ls, ...zwanzig.map(i => i < v.n ? z2(p.vorne.ha[i]) : null), ...zwanzig.map(i => i < hi.n ? z2(p.hinten.ha[i]) : null),
      v.lb ? z2(v.lb) : null, v.lb ? z2(p.vorne.hb) : null, hi.lb ? z2(p.hinten.hb) : null, z2(p.unterlagen), !p.nurVorne && p.hinten.lab !== p.vorne.lab ? 'x' : null, p.nurVorne ? null : z2(p.hinten.lab), h.fertig ? z2(h.brutto) : null, h.fertig ? z2(h.faktor) : null, h.fertig ? z2(h.netto) : null]);
  }
  const staemme = [['Polter-Nr.', 'Lfd.', 'Holz-Nr.', 'Holzart', 'Länge m', 'Ø 1 cm', 'Ø 2 cm', 'Ø cm gemessen', 'Ø o. R. cm', 'Stärkeklasse', 'fm o. R.'].map(K)], strich = [['Polter-Nr.', 'Quelle', 'Seite', 'Ø cm gemessen', 'Stück'].map(K)], klassen = [['Polter-Nr.', 'Quelle', 'Holzart', 'Stärkeklasse', 'Stück gemessen', 'Stück im Polter', 'Anteil Stück', 'Menge fm o. R.', 'Anteil fm'].map(K)];
  for (const { p, w: { hand, foto } } of alle) if (p.art === 'stamm') {
    if (p.verfahren === 'einzel' && hand.fertig) hand.liste.forEach((s, i) => staemme.push([p.nr, i + 1, s.nr, s.art, z2(s.l), s.d1, s.d2, s.mR, s.oR, s.klasse, z2(s.fm)]));
    if (p.verfahren === 'M' || p.verfahren === 'F') for (const s of p.verfahren === 'F' ? ['v', 'h'] : ['v']) for (const d in p.strich[s]) strich.push([p.nr, 'Stichprobe ' + p.verfahren, p.verfahren === 'F' ? SEITEN[s] : '', +d, p.strich[s][d]]);
    if (foto) for (const s of ['v', 'h']) { const z = {}; for (const x of Holz.fotoSeite(p.fotos[s]).stuecke) if (!x.erd) { const d = Math.floor(x.d * (foto.berichtigung || 1) + 1e-7); z[d] = (z[d] || 0) + 1; } for (const d in z) strich.push([p.nr, 'Foto', SEITEN[s], +d, z[d]]); }
    for (const [q, x] of [['Handmaß', hand], ['Foto', foto]]) if (x?.fertig) x.klassen.forEach(k => klassen.push([p.nr, q, p.holz[0].art, k.klasse, k.gemessen, z1(k.stueck), pr(k.anteilStueck), z2(k.fm), pr(k.anteilFm)]));
  }
  const text = ['Polteraufnahme aus der App Holzaufnahme, Fassung ' + App.FASSUNG, `Erstellt am ${new Date().toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}, ${l.length} Polter.`, '', 'Gerechnet nach der Holzvermessungsanweisung (HVA) Rheinland-Pfalz, Version 3.1 vom 22.07.2024.',
    'Sektions-Raummaß (Kap. 2.3.1): Brutto = T × (L_S × Summe der Höhen + L_B × H_B), Mittel aus vorne und hinten, plus Unterlagen C. Netto = Brutto × Reduktionsfaktor (Tab. 18). Die Unterlagen werden mit reduziert.', 'Einzelstämme (Kap. 2.1): Durchmesser und Mittel auf ganze cm abgerundet, Rindenabzug nach Tab. 9, Festmeter je Stamm auf 0,01 gekürzt.', 'Stichproben und Foto: Volumenmittelstamm (Mittel der Einzelvolumen) × Gesamtstückzahl.',
    'Maßstab der Fotos: die mit dem Band gemessene Polterlänge. Mehrere Fotos einer Seite werden über gemeinsame Stücke aneinandergelegt, doppelte Stücke am Übergang zählen einmal. Gekluppte Stirnflächen sind freiwillig und berichtigen ab 3 Stück alle Durchmesser. Ohne sie gilt die Auswahl, ob die Kreise auf der Holzkante (kein Abzug) oder außen auf der Rinde (Abzug nach Tab. 9) liegen.', 'Foto bei Stammholz: Gemessen werden die Stirnflächen beider Enden. Ihr Mittel steht für den Mittendurchmesser. Die Spreizung zwischen dickem und dünnem Ende wird mit 1 cm Verjüngung je m Länge herausgerechnet (Annahme). Ganzzahlige Kluppmaße gelten als abgerundet, für den Maßstab kommt ein halber cm dazu. Danach folgt der Rindenabzug nach Tab. 9. Das Blatt „Durchmesser“ zeigt die Stirnflächen, wie sie im Foto gemessen sind. Der erwartete Fehler stammt aus einer Modellrechnung (Abholzigkeit 1 cm/m, 5 m Länge) und ist noch nicht an Referenzpoltern geprüft.', 'Fotomaße sind nur eigene Kontrolle. Als Verkaufsmaß sind fotooptische Maße nicht zulässig (Kap. 3.1.1.2 und 3.2.3.2).', '„Handmaß nach HVA vollständig“ heißt: Alle in der App prüfbaren Vorgaben sind erfüllt. Geeichte Kluppe, bündige Polterung und Lieferlänge prüft die App nicht.', 'Maßgeblich bleibt die Berechnung in HEP.'];
  const blaetter = [{ name: 'Polter', kopfzeile: 1, breiten: [12, 10, 16, 11, 12, 12, 30, 24, 8, 8, 11, 11, 10, 12, 8, 11, 12, 12, 10, 12, 12, 12, 13, 28, 50, 14, 14, 10, 9, 30, 24, 13, 13, 13, 13], zeilen: uebersicht }];
  if (sekt.length > 5) blaetter.push({ name: 'Sektionsraummaß', kopfzeile: 5, breiten: [12, 10, 10, 7, 6, 7, 6, 7, 6, 7, 6, 7, 8, 9, 7, ...Array(40).fill(6), 8, 9, 9, 10, 9, 10, 10, 10, 11], zeilen: sekt });
  if (staemme.length > 1) blaetter.push({ name: 'Einzelstämme', kopfzeile: 1, zeilen: staemme });
  if (klassen.length > 1) blaetter.push({ name: 'Stärkeklassen', kopfzeile: 1, breiten: [12, 11, 10, 13, 11, 11, 10, 12, 10], zeilen: klassen });
  if (strich.length > 1) blaetter.push({ name: 'Durchmesser', kopfzeile: 1, breiten: [12, 15, 14, 12, 8], zeilen: strich });
  blaetter.push({ name: 'Erläuterung', breiten: [120], zeilen: text.map((t, i) => [{ w: t, s: i ? 6 : 5 }]) });
  return blaetter;
}
async function sende(l) {
  const t = new Date(), datei = new File([Excel(tabellen(l))], `Polteraufnahme_${tag()}_${String(t.getHours()).padStart(2, '0')}${String(t.getMinutes()).padStart(2, '0')}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  if (await gib(datei)) { l.forEach(p => { p.gesendet = Date.now(); }); await sichere(); zeigeListe(); }
}

// ---------- Sicherung: alle Polter mit Fotos und die Revierkarte in einer Datei ----------
// Aufbau: kurze Kopfzeile mit den Längen der Teile, dann die Daten, dann die Fotos
const SICHERUNG = 'Holzaufnahme Sicherung', KENNUNG = /^[\w-]{1,40}$/;
function sicherTeil() {
  const d = bau('div'), w = bau('input');
  let datei = null;
  const b = knopf('Sicherung erstellen', async () => {         // erst vorbereiten, dann teilen: das iPhone verlangt dafür ein eigenes Tippen
    if (datei) return gib(datei);
    b.disabled = true; b.textContent = 'Wird vorbereitet …';
    try {
      const fotos = polter.flatMap(p => [...p.fotos.v, ...p.fotos.h]).map(f => f.id), teile = [];
      for (const i of fotos) { const r = await db('ablage', 'get', 'foto-' + i); if (!r) throw new Error('Ein Foto ist nicht mehr lesbar.'); teile.push(new Blob([r])); }
      teile.unshift(new Blob([JSON.stringify({ polter, kamera, revier: App.revier(), fotos })]));
      datei = new File([JSON.stringify({ art: SICHERUNG, laengen: teile.map(t => t.size) }) + '\n', ...teile], `Holzaufnahme-Sicherung_${tag()}.json`, { type: 'application/json' });
      b.textContent = `Fertig (${zahl(datei.size / 1e6)} MB), jetzt speichern`;
    } catch (e) { b.textContent = 'Sicherung erstellen'; melde(e.message || 'Sichern nicht möglich.'); }
    b.disabled = false;
  });
  w.type = 'file'; w.hidden = true; w.id = 'sicherungsdatei';
  w.onchange = () => { const f = w.files[0]; w.value = ''; if (f) ladeSicherung(f); };
  d.append(bau('h2', 'Alles sichern'), bau('p', `Auf diesem Gerät: ${polter.length} Polter.`), bau('p', 'Alle Polter mit Fotos und die Revierkarte in einer Datei, zum Beispiel für ein neues App-Symbol oder ein neues Handy. Mit „In Dateien sichern“ ablegen.', 'leise'), reihe(b, knopf('Sicherung laden', () => w.click())), w);
  return d;
}
async function ladeSicherung(d) {                              // ergänzt nur, vorhandene Polter bleiben unverändert
  try {
    const kaputt = () => new Error('Die Sicherung ist unvollständig oder beschädigt. Es wurde nichts geändert.');
    if (!(await d.slice(0, 60).text()).startsWith(`{"art":"${SICHERUNG}"`)) throw new Error('Das ist keine Sicherung der Holzaufnahme.');
    const kopf = (await d.slice(0, 100000).text()).split('\n')[0], l = JSON.parse(kopf).laengen;
    if (!Array.isArray(l) || !l.length || !l.every(n => Number.isInteger(n) && n > 0) || kopf.length + 1 + l.reduce((a, n) => a + n, 0) !== d.size) throw kaputt();
    let ab = kopf.length + 1;
    const teil = l.map(n => d.slice(ab, ab += n)), s = JSON.parse(await teil[0].text());
    if (!Array.isArray(s.polter) || !Array.isArray(s.fotos) || s.fotos.length !== l.length - 1 || !s.polter.every(p => p && KENNUNG.test(p.id) && ['raum', 'stamm'].includes(p.art) && Array.isArray(p.holz) && p.holz.every(h => Holz.ARTEN[h.art]) && ['v', 'h'].every(k => Array.isArray(p.fotos?.[k]) && p.fotos[k].every(f => KENNUNG.test(f.id) && s.fotos.includes(f.id))))) throw kaputt();
    const neu = s.polter.filter(p => !polter.some(a => a.id === p.id));
    for (const p of neu) for (const f of [...p.fotos.v, ...p.fotos.h]) await db('ablage', 'put', await teil[1 + s.fotos.indexOf(f.id)].arrayBuffer(), 'foto-' + f.id);
    await db('ablage', 'put', [...polter, ...neu], 'polter'); polter = [...polter, ...neu];
    if (s.kamera && !kamera) { kamera = s.kamera; await db('ablage', 'put', kamera, 'kamera'); }
    if (s.revier && !App.revier()) await App.nimmRevier(s.revier);
    navigator.storage?.persist?.();
    zeigeListe();
    melde(`Geladen: ${neu.length} von ${s.polter.length} Poltern neu. Jetzt vorhanden: ${polter.length}.`);
  } catch (f) { melde(f instanceof SyntaxError ? 'Die Datei ist nicht lesbar.' : f.message || 'Laden nicht möglich.'); }
}

// ---------- Anschluss an die Karte ----------
App.polter = {
  beginne, sicherTeil,
  orte: () => polter.filter(p => p.lat != null).map(p => [p.lon, p.lat]),
  male(stift) {
    for (const p of polter) {
      if (p.lat == null) continue;
      const [x, y] = aufSchirm(merc(p.lon, p.lat));
      stift.beginPath(); stift.moveTo(x - 13, y + 8); stift.lineTo(x - 7, y - 8); stift.lineTo(x + 7, y - 8); stift.lineTo(x + 13, y + 8); stift.closePath();
      stift.fillStyle = p.art === 'raum' ? '#8a4b12' : '#d9822b'; stift.fill(); stift.lineWidth = p === offen ? 4 : 2.5; stift.strokeStyle = '#fff'; stift.stroke();
      if (App.sicht.z < 6) schrift(p.nr || '?', x, y + 19, 13);
    }
  },
  tippe(px, py) {
    const t = polter.find(p => { if (p.lat == null) return false; const [x, y] = aufSchirm(merc(p.lon, p.lat)); return Math.hypot(px - x, py - y) < 22; });
    if (t) kurz(t);
    return !!t;
  },
  setze(p) {                                                 // true, wenn der Tipp für eine Polterlage gebraucht wurde
    if (!setzen) return false;
    const [lon, lat] = geo(...p), q = setzen;
    $('meldung').hidden = true; setzen = null; lageAus(q, lat, lon, null); geaendert(q); zeigePolter(q);
    return true;
  },
  zu() { if (offen) schliesse(); $('blatt').classList.remove('voll'); }
};
$('b-polter').onclick = () => { setzen = null; zeigeListe(); };
$('b-raum').onclick = () => { setzen = null; beginne('raum'); };
$('b-stamm').onclick = () => { setzen = null; beginne('stamm'); };
(async () => {
  try { kamera = await db('ablage', 'get', 'kamera') || null; polter = await db('ablage', 'get', 'polter') || []; } catch {}
  App.start();
})();
}
