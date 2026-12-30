'use strict';
// Rechenregeln der Holzvermessungsanweisung Rheinland-Pfalz (HVA) V 3.1 vom 22.07.2024. Reine Rechnung, keine Anzeige.
const Holz = (() => {
  // Holzart: [Name, Gruppe Rindenabzug (Tab. 9), Gruppe Reduktionsfaktor (Tab. 18)]
  const ARTEN = {
    Fi: ['Fichte', 'Fi', 'FT'], Dou: ['Douglasie', 'Dou', 'DK'], Ki: ['Kiefer', 'Ki', 'DK'], ELä: ['Europäische Lärche', 'EiLä', 'DK'], JLä: ['Japanische Lärche', 'EiLä', 'DK'],
    Ta: ['Tanne', 'Ta', 'FT'], Gra: ['Abies grandis', 'Ta', 'FT'], ÜNh: ['Übriges Nadelholz', 'Fi', 'DK'],
    Bu: ['Buche', 'Bu', 'LB'], Tei: ['Traubeneiche', 'EiLä', 'LB'], Sei: ['Stieleiche', 'EiLä', 'LB'], Rei: ['Roteiche', 'Bu', 'LB'], Es: ['Esche', 'Es', 'LB'], Bah: ['Bergahorn', 'Bu', 'LB'],
    Hbu: ['Hainbuche', 'Bu', 'LB'], Bir: ['Birke', 'Bu', 'LB'], Erl: ['Erle', 'EiLä', 'LB'], Kir: ['Kirsche', 'Bu', 'LB'], Pap: ['Pappel', 'EiLä', 'LB'], Asp: ['Aspe', 'Bu', 'LB'], Rob: ['Robinie', 'EiLä', 'LB'], ÜLh: ['Übriges Laubholz', 'Bu', 'LB']
  };
  // Tab. 9: Abzug 1, 2, 3 … cm jeweils ab diesem Durchmesser mit Rinde
  const RINDE = { EiLä: [0, 21, 32, 43, 54], Bu: [0, 42], Fi: [0, 27, 51], Ta: [0, 23, 39, 56], Dou: [0, 21, 38, 54, 71], Es: [0, 19, 30, 45], Ki: [0, 21, 37, 63] };
  // Tab. 18: Bestelllänge 2,00–2,49 / 2,50–2,99 / 3,00–4,00 m
  const FAKTOR = { FT: [0.96, 0.95, 0.94], MI: [0.95, 0.94, 0.93], DK: [0.94, 0.93, 0.92], LB: [0.93, 0.92, 0.91] };
  // Tab. 19: Poltergesamtlänge bis m, Sektionslänge m
  const SEKTION = [[10, 1], [20, 2], [40, 4], [60, 6], [80, 8], [100, 10]];
  const KLASSEN = [[0, '0b'], [10, '1a'], [15, '1b1'], [17, '1b2'], [20, '2a'], [25, '2b'], [30, '3a'], [35, '3b'], [40, '4a'], [45, '4b'], [50, '5a'], [55, '5b'], [60, '6'], [70, '7'], [80, '8']];
  const rund = (x, st = 2) => Math.round((x + Number.EPSILON) * 10 ** st + 1e-7) / 10 ** st;
  const ab = (x, st = 0) => Math.floor(x * 10 ** st + 1e-7) / 10 ** st;
  // Gekluppt wird auf ganze cm abgerundet, im Mittel fehlt also ein halber cm. Werte mit Nachkommastelle gelten wie eingegeben.
  const echt = d => Number.isInteger(d) ? d + 0.5 : d;
  const VERJUENGUNG = 1;                                     // Annahme: 1 cm Durchmesser je m Länge
  // Stirnflächen beider Enden streuen stärker als die Mittendurchmesser: das dicke Ende liegt darüber, das dünne darunter. Diese Spreizung wird herausgerechnet.
  function mitten(l, laenge) {
    const n = l.length, m = l.reduce((a, b) => a + b, 0) / n, v = l.reduce((a, b) => a + (b - m) ** 2, 0) / n, w = (laenge / 2 * VERJUENGUNG) ** 2;
    if (n < 20 || !(v > 0)) return l;
    const k = Math.sqrt(Math.max(0.25, 1 - w / v));
    return l.map(d => m + (d - m) * k);
  }
  const summe = l => l.reduce((a, b) => a + b, 0);

  const klasse = d => KLASSEN.reduce((a, k) => d >= k[0] ? k[1] : a, '0b');
  const sektionSoll = lab => (SEKTION.find(s => lab <= s[0] + 1e-9) || [])[1] || null;
  function abzug(art, d, rinde, hand) {
    if (rinde === 'ohRa') return 0;
    if (rinde === 'maRa') return hand || 0;
    return RINDE[ARTEN[art][1]].filter(x => Math.floor(d) >= x).length;
  }
  const mischung = holz => holz.filter(h => h.proz > 0);
  function faktor(p) {
    const t = p.laenge;
    if (!(t >= 2 && t <= 4)) return null;
    if (p.faktorHand > 0 && p.faktorHand <= 1) return p.faktorHand;
    if (p.sorte === 'S') return 0.96;
    const m = mischung(p.holz);
    if (!m.length) return null;
    return FAKTOR[m.length > 1 ? 'MI' : ARTEN[m[0].art][2]][t < 2.5 ? 0 : t < 3 ? 1 : 2];
  }
  // Einteilung in Sektionen. In Zentimetern, damit keine Rundungsreste entstehen.
  function teilung(lab, ls) {
    const L = Math.round(lab * 100), S = Math.round(ls * 100), n = S > 0 ? Math.floor(L / S) : 0;
    return { n, lb: (L - n * S) / 100, mitten: Array.from({ length: n }, (_, i) => (i + 0.5) * S / 100), mitteB: (n * S + (L - n * S) / 2) / 100 };
  }
  // Stirnfläche einer Polterseite in m² aus den Sektionshöhen, null solange Werte fehlen
  function seite(s, ls) {
    if (!(s.lab > 0) || !(ls > 0)) return null;
    const t = teilung(s.lab, ls), h = Array.from({ length: t.n }, (_, i) => s.ha[i]);
    if (h.some(x => !(x > 0)) || (t.lb > 0 && !(s.hb > 0))) return null;
    return { a: summe(h) * ls, b: t.lb > 0 ? t.lb * s.hb : 0, ...t };
  }
  function raumAus(p, flaechen) {
    const f = faktor(p), brutto = rund(summe(flaechen) / flaechen.length * p.laenge + (p.unterlagen || 0));
    return { flaeche: summe(flaechen) / flaechen.length, brutto, faktor: f, netto: f ? rund(brutto * f) : null };
  }
  // Sektions-Raummaß, HVA 2.3.1
  function raum(p) {
    const v = seite(p.vorne, p.ls), h = p.nurVorne ? null : seite(p.hinten, p.ls), hinweise = [];
    if (!(p.laenge > 0)) hinweise.push('Bestelllänge fehlt.');
    else if (p.laenge > 4) hinweise.push('Bestelllänge über 4 m: Das Sektions-Raummaß ist nicht zulässig (HVA 2.3.1).');
    else if (p.laenge < 2) hinweise.push('Bestelllänge unter 2 m: Tabelle 18 hat dafür keinen Reduktionsfaktor.');
    const proz = summe(p.holz.map(x => x.proz || 0));
    if (Math.abs(proz - 100) > 0.01) hinweise.push(`Die Holzartenanteile ergeben ${proz} statt 100 %.`);
    if (p.faktorHand > 0) { const soll = faktor({ ...p, faktorHand: null }); if (soll && soll !== p.faktorHand) hinweise.push(`Eigener Reduktionsfaktor ${String(p.faktorHand).replace('.', ',')}, nach Tab. 18 wären es ${String(soll).replace('.', ',')}.`); }
    if (!v) hinweise.push('Vorderseite unvollständig.');
    if (p.nurVorne) hinweise.push('Rückseite nicht gemessen: kein Maß nach HVA 2.3.1, nur eigene Kontrolle.');
    else if (!h) hinweise.push('Rückseite unvollständig.');
    for (const [s, n] of [[p.vorne, 'vorne'], [p.nurVorne ? {} : p.hinten, 'hinten']]) {
      const soll = s.lab > 0 && sektionSoll(s.lab);
      if (s.lab > 100) hinweise.push(`Poltergesamtlänge ${n} über 100 m: Tabelle 19 endet bei 100 m.`);
      else if (soll && p.ls > soll) hinweise.push(`Sektionslänge ${n} zu groß: höchstens ${soll} m (HVA Tab. 19).`);
    }
    const ok = v && (h || p.nurVorne) && p.laenge > 0;
    if (!ok) return { hinweise, fertig: false };
    const r = raumAus(p, h ? [v.a + v.b, h.a + h.b] : [v.a + v.b]);
    if (r.netto != null && r.netto < 20) hinweise.push('Unter 20 rm: Das Sektions-Raummaß ist als Verkaufsmaß nicht anwendbar (HVA 2.3.1).');
    return { ...r, v, h, hinweise, fertig: r.netto != null, hva: r.netto != null && !hinweise.length };
  }
  // Einzelstamm, HVA 2.1: Kluppung und Mittel auf ganze cm abgerundet, Festgehalt je Stamm auf 0,01 fm gekürzt
  function stamm(s, p) {
    const d1 = ab(s.d1), d2 = s.d2 > 0 ? ab(s.d2) : null, mR = d2 == null ? d1 : Math.floor((d1 + d2) / 2), art = s.art || p.holz[0].art;
    const oR = mR - abzug(art, mR, p.rinde, p.rindeCm);
    return { mR, oR, klasse: klasse(oR), fm: ab(Math.PI / 4 * (oR / 100) ** 2 * s.l, 2), fehltD2: d2 == null && oR >= 20 };
  }
  function verteilung(eintraege, menge, stueck) {           // eintraege: [{klasse, fm, n}]
    const n = summe(eintraege.map(e => e.n)), v = summe(eintraege.map(e => e.fm * e.n)), k = new Map();
    for (const e of eintraege) { const x = k.get(e.klasse) || { n: 0, fm: 0 }; x.n += e.n; x.fm += e.fm * e.n; k.set(e.klasse, x); }
    return KLASSEN.filter(x => k.has(x[1])).map(x => { const w = k.get(x[1]); return { klasse: x[1], gemessen: w.n, anteilStueck: w.n / n, stueck: w.n / n * stueck, anteilFm: v ? w.fm / v : 0, fm: v ? w.fm / v * menge : 0 }; });
  }
  function einzeln(p) {
    const l = p.staemme.map(s => ({ ...s, ...stamm(s, p) })), hinweise = [], n = l.length;
    if (!n) return { fertig: false, hinweise: ['Noch keine Stämme erfasst.'] };
    const offen = l.filter(s => s.fehltD2).length;
    if (offen) hinweise.push(`${offen} ${offen === 1 ? 'Stamm' : 'Stämme'} ab 20 cm o. R. nur einmal gekluppt. Vorgeschrieben sind zwei Messungen (HVA Tab. 7).`);
    const fm = rund(summe(l.map(s => s.fm)));
    return { fertig: true, liste: l, stueck: n, gemessen: n, fm, mittelD: summe(l.map(s => s.oR)) / n, mittelFm: fm / n, klassen: verteilung(l.map(s => ({ klasse: s.klasse, fm: s.fm, n: 1 })), fm, n), hinweise, hva: !hinweise.length };
  }
  // Menge aus gemessenen Durchmessern und Gesamtstückzahl. liste: [[d m. R. in ganzen cm, Anzahl]]
  function ausDurchmessern(p, liste, stueck) {
    const e = liste.filter(x => x[1] > 0).map(([d, n]) => { const oR = Math.max(0, d - abzug(p.holz[0].art, d, p.rinde, p.rindeCm)); return { d, oR, n, klasse: klasse(oR), fm: Math.PI / 4 * (oR / 100) ** 2 * p.laenge }; });
    const n = summe(e.map(x => x.n));
    if (!n || !(p.laenge > 0)) return null;
    const mittelFm = summe(e.map(x => x.fm * x.n)) / n, fm = rund(mittelFm * stueck);
    return { gemessen: n, stueck, mittelD: summe(e.map(x => x.oR * x.n)) / n, mittelR: summe(e.map(x => x.d * x.n)) / n, mittelFm, fm, klassen: verteilung(e, fm, stueck) };
  }
  const mindest = n => n <= 500 ? Math.max(50, Math.ceil(n * 0.25)) : n <= 1500 ? Math.max(125, Math.ceil(n * 0.2)) : Math.max(300, Math.ceil(n * 0.15));
  // Stichprobe, HVA 2.2.1 (M) und 2.2.2 (F)
  function stichprobe(p) {
    const hinweise = [], zaehl = {}, n = p.stueck || 0;
    for (const s of ['v', 'h']) for (const d in p.strich[s]) if (p.verfahren === 'F' || s === 'v') zaehl[d] = (zaehl[d] || 0) + p.strich[s][d];
    if (!(p.laenge > 0)) hinweise.push('Bestelllänge fehlt.');
    if (!n) hinweise.push('Gesamtstückzahl fehlt.');
    const r = n && ausDurchmessern(p, Object.entries(zaehl).map(([d, k]) => [+d, k]), n);
    if (!r) return { fertig: false, hinweise: [...hinweise, ...(Object.keys(zaehl).length ? [] : ['Noch keine Durchmesser erfasst.'])] };
    if (mischung(p.holz).length > 1) hinweise.push('Mehrere Holzarten: Je Holzart ist eine eigene Stichprobe nötig (HVA 2.2.1). Gerechnet wird mit der ersten.');
    if (p.verfahren === 'M') { if (r.gemessen < Math.min(n, mindest(n))) hinweise.push(`${r.gemessen} von mindestens ${Math.min(n, mindest(n))} Stücken gemessen (HVA Tab. 13).`); }
    else {
      if (!Object.values(p.strich.h).some(Boolean) || !Object.values(p.strich.v).some(Boolean)) hinweise.push('Vorder- und Rückseite müssen beide gemessen werden (HVA 2.2.2).');
      if (ARTEN[p.holz[0].art][2] === 'LB') hinweise.push('Das Stirnflächenverfahren gilt nur für Nadelholz (HVA 2.2.2).');
      if (p.laenge > 6.9) hinweise.push('Das Stirnflächenverfahren gilt nur bis 6,9 m Länge (HVA 2.2.2).');
      if (r.fm < 60 && r.gemessen < 2 * n) hinweise.push('Los unter 60 fm: Dann sind alle Stirnflächen beider Seiten zu messen (HVA 2.2.2). Das Maß gilt nur, wenn weitere Polter zum Los gehören.');
    }
    return { fertig: true, ...r, hinweise, hva: !hinweise.length };
  }

  // ---------- Foto: vier Eckpunkte zweier Messlatten oder eine bekannte Strecke ----------
  function loese(a, b) {                                     // lineares Gleichungssystem nach Gauß
    const n = b.length, m = a.map((z, i) => [...z, b[i]]);
    for (let i = 0; i < n; i++) {
      let g = i;
      for (let k = i + 1; k < n; k++) if (Math.abs(m[k][i]) > Math.abs(m[g][i])) g = k;
      [m[i], m[g]] = [m[g], m[i]];
      if (Math.abs(m[i][i]) < 1e-12) return null;
      for (let k = 0; k < n; k++) if (k !== i) { const f = m[k][i] / m[i][i]; for (let j = i; j <= n; j++) m[k][j] -= f * m[i][j]; }
    }
    return m.map((z, i) => z[n] / z[i]);
  }
  // Abbildung vom Foto (0…1 der Bildbreite) in Meter auf der Polterfront; x nach rechts, y nach oben
  const masstab = f => abbildung(f.eich, f.stuecke || []);
  function abbildung(e, stuecke) {
    const q = e.punkte;
    if (e.art === 'abstand') {                                 // fester Abstand: k = Meter der langen Bildseite je Meter Abstand, einmal je Handy bestimmt
      if (!(e.weg > 0) || !(e.k > 0) || !(e.seite > 0)) return null;
      const m = e.weg * e.k / e.seite;
      return (x, y) => [x * m, -y * m];
    }
    if (e.art === 'scheiben') {
      // Nachgemessene Stirnflächen als Maßstab. Bei schräger Aufnahme wächst der Maßstab quer durchs Bild, das wird ab 4 gut verteilten Stirnflächen ausgeglichen.
      const l = (stuecke || []).filter(s => s.soll > 0 && s.r > 0).map(s => [s.x - 0.5, (echt(s.soll) / 200 / s.r) ** (-2 / 3)]);
      if (l.length < 2) return null;
      const n = l.length, mx = summe(l.map(a => a[0])) / n, my = summe(l.map(a => a[1])) / n, sxx = summe(l.map(a => (a[0] - mx) ** 2));
      let b = 0;
      if (n >= 4 && Math.max(...l.map(a => a[0])) - Math.min(...l.map(a => a[0])) > 0.4) b = Math.max(-0.5 * my, Math.min(0.5 * my, summe(l.map(a => (a[0] - mx) * (a[1] - my))) / sxx));
      const c0 = my - b * mx, c = c0 ** -1.5, g = b / c0, h = 0.5 * (e.hoehe || 1);
      return (x, y) => { const w = 1 + g * (x - 0.5); return [c * (x - 0.5) / w, c * (h - y) / w]; };
    }
    if (e.art === 'strecke') {
      if (q.length < 2 || !(e.abstand > 0)) return null;
      const dx = q[1][0] - q[0][0], dy = q[1][1] - q[0][1], l = dx * dx + dy * dy;
      if (l < 1e-8) return null;
      const k = e.abstand / l;
      return (x, y) => [((x - q[0][0]) * dx + (y - q[0][1]) * dy) * k, ((x - q[0][0]) * dy - (y - q[0][1]) * dx) * k];
    }
    if (q.length < 4 || !(e.abstand > 0) || !(e.latte > 0)) return null;
    const ziel = [[0, 0], [0, e.latte], [e.abstand, e.latte], [e.abstand, 0]], a = [], b = [];   // links unten, links oben, rechts oben, rechts unten
    q.forEach(([x, y], i) => { const [u, v] = ziel[i]; a.push([x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(u, v); });
    const h = loese(a, b);
    return h && ((x, y) => { const w = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; });
  }
  // Passen die nachgemessenen Stirnflächen eines Fotos zueinander? Sonst Tippfehler, falscher Kreis oder schräge Aufnahme.
  function pruefeScheiben(f) {
    const m = f.eich?.art === 'scheiben' && masstab(f);
    if (!m) return null;
    const l = f.stuecke.filter(s => s.soll > 0).map(s => ({ s, v: echt(s.soll) / durchmesser(s, m) })).sort((a, b) => a.v - b.v), mitte = l[l.length >> 1].v;
    if (l[l.length - 1].v / l[0].v < 1.15) return null;
    if (l.length < 3) return `Die nachgemessenen Durchmesser ${l.map(x => x.s.soll).join(' und ')} cm passen nicht zusammen. Tippfehler, falscher Kreis oder schräg fotografiert?`;
    return `Die Stirnfläche mit ${String(l.reduce((a, x) => Math.abs(x.v / mitte - 1) > Math.abs(a.v / mitte - 1) ? x : a).s.soll).replace('.', ',')} cm passt nicht zu den anderen. Tippfehler, falscher Kreis oder schräg fotografiert?${l.length < 4 ? ' Schräge Fotos gleicht die App ab 4 gekluppten Stirnflächen aus.' : ''}`;
  }
  // Durchmesser (cm) des flächengleichen Kreises auf der Polterfront
  function durchmesser(s, m) {
    const h = s.r / 4, a = m(s.x + h, s.y), b = m(s.x - h, s.y), c = m(s.x, s.y + h), d = m(s.x, s.y - h);
    return 200 * s.r * Math.sqrt(Math.abs((a[0] - b[0]) * (c[1] - d[1]) - (a[1] - b[1]) * (c[0] - d[0])) / (4 * h * h));
  }
  const inhalt = p => { let s = 0; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; }); return Math.abs(s) / 2; };
  function schneide(p, grenze, rechts) {                     // Teil der Fläche links bzw. rechts einer Senkrechten
    const drin = c => rechts ? c[0] >= grenze : c[0] <= grenze, neu = [];
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length];
      if (drin(a)) neu.push(a);
      if (drin(a) !== drin(b)) neu.push([grenze, a[1] + (b[1] - a[1]) * (grenze - a[0]) / (b[0] - a[0])]);
    });
    return neu;
  }
  // Mehrere Fotos einer Seite schließen an den Latten aneinander an (von links nach rechts)
  function fotoSeite(fotos) {
    let flaeche = 0, laenge = 0, stuecke = [], fehlt = 0, ohneKontur = 0, strecke = false, fest = false;
    fotos.forEach((f, i) => {
      const m = f.eich && masstab(f);
      if (!m) { fehlt++; return; }
      if (f.eich.art === 'strecke') strecke = true;
      if (f.eich.art === 'abstand') fest = true;
      const naht = f.eich.art === 'latten' || f.eich.art === 'strecke', links = naht && i > 0, rechts = naht && i < fotos.length - 1;
      if (f.kontur?.length > 2) {
        let k = f.kontur.map(c => m(...c));
        if (links) k = schneide(k, 0, true);
        if (rechts) k = schneide(k, f.eich.abstand, false);
        flaeche += inhalt(k);
        if (k.length) laenge += Math.max(...k.map(c => c[0])) - Math.min(...k.map(c => c[0]));
      } else ohneKontur++;
      for (const s of f.stuecke || []) {
        const [x] = m(s.x, s.y);
        if ((links && x < 0) || (rechts && x >= f.eich.abstand)) continue;
        stuecke.push({ d: durchmesser(s, m), erd: !!s.erd, soll: s.soll > 0 ? s.soll : null, eigen: f.eich.art === 'scheiben' });
      }
    });
    return { flaeche, laenge, stuecke, fehlt, ohneKontur, strecke, fest, unstimmig: fotos.map(pruefeScheiben).filter(Boolean) };
  }
  function fotoRaum(p) {
    const v = fotoSeite(p.fotos.v), h = fotoSeite(p.fotos.h), hinweise = [];
    if (!p.fotos.v.length && !p.fotos.h.length) return null;
    const fertigeSeiten = [[v, p.fotos.v], [h, p.fotos.h]].filter(([s, f]) => f.length && !s.fehlt && !s.ohneKontur && s.flaeche > 0).map(x => x[0]);
    if (v.fehlt + h.fehlt) hinweise.push('Bei mindestens einem Foto fehlt der Maßstab.');
    if (v.ohneKontur + h.ohneKontur) hinweise.push('Bei mindestens einem Foto fehlt der Umriss.');
    if (!fertigeSeiten.length || !(p.laenge > 0)) return { fertig: false, hinweise };
    if (fertigeSeiten.length < 2) hinweise.push('Nur eine Seite fotografiert. Die andere kann höher oder niedriger sein.');
    if (v.strecke || h.strecke) hinweise.push('Maßstab aus einer Strecke: Bitte gerade von vorn fotografieren, Schrägaufnahmen werden nicht ausgeglichen.');
    hinweise.push(...new Set([...v.unstimmig, ...h.unstimmig]));
    if (v.fest || h.fest) hinweise.push('Maßstab aus dem Abstand: 10 cm Fehler auf 5 m sind 2 % beim Durchmesser und rund 4 % bei Fläche und Festmetern. Bei mehreren Fotos kein Stück doppelt erfassen.');
    const r = raumAus(p, fertigeSeiten.map(s => s.flaeche));
    return { fertig: r.netto != null, ...r, v, h, hinweise };
  }
  function fotoStamm(p) {
    const v = fotoSeite(p.fotos.v), h = fotoSeite(p.fotos.h), hinweise = [];
    const gezaehlt = Math.max(v.stuecke.length, h.stuecke.length), stueck = p.stueck || gezaehlt;
    if (v.fehlt + h.fehlt) hinweise.push('Bei mindestens einem Foto fehlt der Maßstab.');
    if (!stueck) return { fertig: false, hinweise: [...hinweise, 'Noch keine Stirnflächen markiert.'], gezaehlt };
    if (v.stuecke.length && h.stuecke.length && v.stuecke.length !== h.stuecke.length) hinweise.push(`Vorne ${v.stuecke.length}, hinten ${h.stuecke.length} Stück markiert. Bitte prüfen.`);
    if (p.stueck && gezaehlt && p.stueck !== gezaehlt) hinweise.push(`Von Hand gezählt ${p.stueck}, im Foto markiert ${gezaehlt}. Gerechnet wird mit der Handzählung.`);
    // Nachgemessene Stirnflächen berichtigen Maßstab und Kreisrand für alle Kreise des Polters
    const alle = [...v.stuecke, ...h.stuecke], k = alle.filter(s => s.soll).length, kontrolle = alle.filter(s => s.soll && !s.eigen);   // bei „scheiben“ stecken sie schon im Maßstab
    const berichtigung = kontrolle.length >= 3 ? summe(kontrolle.map(s => echt(s.soll))) / summe(kontrolle.map(s => s.d)) : 1;
    if (Math.abs(berichtigung - 1) > 0.08) hinweise.push(`Die Nachmessung weicht um ${Math.round(Math.abs(berichtigung - 1) * 100)} % vom Foto ab. Bitte Maßstab und Lattenabstand prüfen.`);
    const roh = alle.filter(s => !s.erd).map(s => s.d * (s.eigen ? 1 : berichtigung)), beidseits = v.stuecke.length > 0 && h.stuecke.length > 0;
    const l = (beidseits && p.laenge > 0 ? mitten(roh, p.laenge) : roh).map(d => [Math.floor(d + 1e-7), 1]), r = ausDurchmessern(p, l, stueck);
    if (!r) return { fertig: false, hinweise: [...hinweise, p.laenge > 0 ? 'Noch keine Durchmesser aus dem Foto.' : 'Bestelllänge fehlt.'], gezaehlt, stueck };
    if (!v.stuecke.length || !h.stuecke.length) hinweise.push('Nur eine Seite: Liegen dort vor allem dicke oder dünne Enden, sind die Festmeter um 10 bis 20 % falsch. Bitte auch die andere Seite fotografieren.');
    if (v.strecke || h.strecke) hinweise.push('Maßstab aus einer Strecke: Bitte gerade von vorn fotografieren, Schrägaufnahmen werden nicht ausgeglichen.');
    hinweise.push(...new Set([...v.unstimmig, ...h.unstimmig]));
    if (v.fest || h.fest) hinweise.push('Maßstab aus dem Abstand: 10 cm Fehler auf 5 m sind 2 % beim Durchmesser und rund 4 % bei Fläche und Festmetern. Bei mehreren Fotos kein Stück doppelt erfassen.');
    if (p.rinde === 'maRa' && !(p.rindeCm > 0)) hinweise.push('Eigener Rindenabzug gewählt, aber kein Wert eingetragen.');
    if (mischung(p.holz).length > 1) hinweise.push('Mehrere Holzarten: Der Rindenabzug wird nach der ersten gerechnet.');
    // Erwarteter Fehler der Festmeter (95 von 100 Poltern) aus einer Modellrechnung, noch nicht an Referenzpoltern geprüft
    const beide = v.stuecke.length > 0 && h.stuecke.length > 0, fehler = v.unstimmig.length + h.unstimmig.length || v.strecke || h.strecke || v.fest || h.fest || v.fehlt + h.fehlt || Math.abs(berichtigung - 1) > 0.08 ? null : !beide ? 0.2 : alle.some(s => s.eigen) ? (k >= 16 ? 0.05 : k >= 10 ? 0.07 : k >= 6 ? 0.09 : k >= 4 ? 0.11 : null) : k >= 10 ? 0.05 : k >= 5 ? 0.07 : 0.1;
    if (k < 10) hinweise.push('Genauer wird es, wenn du insgesamt etwa 10 Stirnflächen nachmisst, je Seite 5 und links wie rechts verteilt, und beim Kreis einträgst.');
    return { fertig: true, ...r, gezaehlt, kontrolle: k, berichtigung, fehler, hinweise };
  }
  return { masstab, pruefeScheiben, durchmesser, ARTEN, KLASSEN, klasse, abzug, faktor, sektionSoll, teilung, raum, einzeln, stichprobe, abbildung, fotoSeite, fotoRaum, fotoStamm, inhalt, mindest, rund };
})();
