'use strict';
// Reine Rechenwege ohne Oberfläche: Datum, Trainingstempo, Trainingsplan.
const Plan = (() => {
  const TAG = 86400000, MARATHON = 42.195;
  const vonIso = s => { const [j, m, t] = s.split('-').map(Number); return Date.UTC(j, m - 1, t); };
  const zuIso = ms => new Date(ms).toISOString().slice(0, 10);
  const plus = (iso, n) => zuIso(vonIso(iso) + n * TAG);
  const abstand = (a, b) => Math.round((vonIso(b) - vonIso(a)) / TAG);
  const wochentag = iso => (new Date(vonIso(iso)).getUTCDay() + 6) % 7;      // 0 = Montag
  const montag = iso => plus(iso, -wochentag(iso));
  const heute = () => { const d = new Date(); return zuIso(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); };
  const halb = x => Math.round(x * 2) / 2;
  const halbAb = x => Math.floor(x * 2 + 1e-6) / 2;

  // Leistungsformeln nach Daniels und Gilbert (Tempo in m/min, Zeit in min)
  const vo2 = v => -4.60 + 0.182258 * v + 0.000104 * v * v;
  const anteil = t => 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t);
  const form = (km, sek) => vo2(km * 1000 / (sek / 60)) / anteil(sek / 60);
  const tempoBei = o2 => { const v = (-0.182258 + Math.sqrt(0.182258 ** 2 + 4 * 0.000104 * (o2 + 4.60))) / (2 * 0.000104); return 60000 / v; };
  function zeitFuer(km, wert) {
    let a = km * 120, b = km * 900;
    for (let i = 0; i < 50; i++) { const m = (a + b) / 2; form(km, m) > wert ? a = m : b = m; }
    return (a + b) / 2;
  }
  // Tempobereiche in Sekunden je km, [schnell, langsam]
  function tempi(p) {
    const ziel = p.zielzeit / MARATHON;
    const wert = p.testZeit ? form(p.testKm, p.testZeit) : form(MARATHON, p.zielzeit);
    return {
      wert, ausTest: !!p.testZeit, prognose: zeitFuer(MARATHON, wert),
      locker: [tempoBei(0.70 * wert), tempoBei(0.62 * wert)],
      regeneration: [tempoBei(0.64 * wert), tempoBei(0.58 * wert)],
      marathon: [ziel - 3, ziel + 3],
      schwelle: [tempoBei(0.88 * wert), tempoBei(0.85 * wert)],
      intervall: [tempoBei(0.98 * wert), tempoBei(0.95 * wert)],
    };
  }

  const PHASEN = [
    [0, 'Wettkampfwoche', 'Frische Beine. Nur noch kurze Läufe.'],
    [2, 'Tapering', 'Der Umfang sinkt, das Tempo der wenigen schnellen Kilometer bleibt.'],
    [6, 'Spezifische Phase', 'Lange Läufe mit Abschnitten im Marathontempo.'],
    [10, 'Aufbau', 'Der Umfang wächst, dazu Schwellenläufe und Intervalle.'],
    [99, 'Grundlage', 'Viele lockere Kilometer, wenig Tempo.'],
  ];
  const phase = k => PHASEN.find(p => k <= p[0]);

  // Tempoeinheit in der Wochenmitte. V = Wochenumfang, k = Wochen bis zur Wettkampfwoche
  function tempoeinheit(k, V, nr) {
    const s = Math.max(4, Math.min(10, V * 0.10));        // Kilometer an der Schwelle
    const i = Math.max(3, Math.min(8, V * 0.08));         // Kilometer im Intervalltempo
    const ein = 2.5, aus = 2;
    const wdh = (n, km, art, pause, titel) => ({ km: ein + aus + n * km + (n - 1) * pause.km, hart: n * km, art, titel, teile: [`${z(ein)} km locker einlaufen`, `${n} × ${z(km)} km ${art === 'intervall' ? 'im Intervalltempo' : 'im Schwellentempo'}, dazwischen ${pause.text}`, `${z(aus)} km locker auslaufen`] });
    const trab400 = { km: 0.4, text: '400 m Trab' }, trab1 = { km: 0.3, text: '2 min Trab' };
    if (k === 0) { return { km: 6, hart: 2, art: 'marathon', titel: 'Kurzer Marathontempolauf', teile: ['2 km locker', '2 km im Marathontempo', '2 km locker'] }; }
    if (k === 1) { return { km: 8, hart: 4, art: 'marathon', titel: 'Marathontempo auffrischen', teile: ['2 km locker', '4 km im Marathontempo', '2 km locker'] }; }
    if (k === 2) return wdh(Math.max(3, Math.min(5, Math.round(s * 0.7))), 1, 'schwelle', trab1, 'Kurze Schwellenläufe');
    if (k >= 11) {
      if (nr % 2) { const n = Math.max(6, Math.min(12, Math.round(V / 6))); return { km: halb(5 + n * 0.55), hart: n * 0.25, art: 'intervall', titel: 'Fahrtspiel', teile: ['2,5 km locker einlaufen', `${n} × 1 min zügig, dazwischen 2 min locker`, '2 km locker auslaufen'] }; }
      return wdh(Math.max(2, Math.min(4, Math.round(s * 0.8 / 1.5))), 1.5, 'schwelle', trab1, 'Schwellenlauf');
    }
    if (nr % 2) return wdh(Math.max(3, Math.min(8, Math.round(i))), 1, 'intervall', trab400, '1.000-m-Intervalle');
    return wdh(Math.max(2, Math.min(4, Math.round(s / 2.5))), 2.5, 'schwelle', trab1, 'Schwellenlauf');
  }
  const z = x => String(Math.round(x * 10) / 10).replace('.', ',');

  // p: { zielzeit, testKm, testZeit, wochenKm, laengster, tage:[0..6], langTag, start, rennen, tempo }
  function erstelle(p) {
    const start = montag(p.start), ende = montag(p.rennen), renntag = wochentag(p.rennen);
    const n = Math.round(abstand(start, ende) / 7) + 1;
    if (n < 1) return [];
    const tage = [...p.tage].sort((a, b) => a - b), d = tage.length;
    const kappe = Math.max(p.wochenKm, { 3: 50, 4: 62, 5: 78, 6: 92, 7: 100 }[d] || 50);
    const verlauf = [{ datum: plus(p.start, -1), km: p.laengster }];             // lange Läufe für die 30-Tage-Regel
    const erlaubt = datum => { const w = verlauf.filter(x => abstand(x.datum, datum) <= 30 && x.datum < datum).map(x => x.km); return halbAb(1.1 * Math.max(5, ...w)); };
    let bau = p.wochenKm, langBau = 0, erste = true, spitze = p.wochenKm, langSpitze = p.laengster;
    const wochen = [];
    for (let i = 0; i < n; i++) {
      const k = n - 1 - i, mo = plus(start, 7 * i), ph = phase(k);
      const entlastung = k >= 6 && k % 4 === 2 && i > 0;
      let V, L;
      if (k <= 2) { V = spitze * [0.35, 0.55, 0.75][k]; L = langSpitze * [0, 0.42, 0.65][k]; }
      else if (entlastung) { V = bau * 0.75; L = (langBau || p.laengster) * 0.75; }
      else {
        if (!erste) bau = Math.min(kappe, bau * 1.07);
        erste = false; V = bau; L = Math.min(k >= 9 ? 28 : k === 8 ? 30 : k === 4 ? 28 : 32, V * (d <= 3 ? 0.55 : 0.5));
      }
      const einheiten = [], langDatum = plus(mo, p.langTag), passt = t => (i > 0 || plus(mo, t) >= p.start) && (k > 0 || t < renntag - 1);
      const neu = (t, e) => { const datum = plus(mo, t); if (passt(t)) einheiten.push({ datum, ...e, km: halb(e.km) }); };
      const mitte = tage.filter(t => t !== p.langTag);
      const ferne = (a, b) => Math.min((a - b + 7) % 7, (b - a + 7) % 7);
      const qTag = k === 0 ? mitte.filter(t => t <= renntag - 3).pop() : mitte.filter(t => ferne(t, p.langTag) >= 2).sort((a, b) => ferne(b, p.langTag) - ferne(a, p.langTag) || a - b)[0];

      // Langer Lauf
      let mt = 0;
      if (k > 0) {
        L = Math.max(5, halb(Math.min(L, erlaubt(langDatum))));
        if (k >= 3 && !entlastung) { langBau = Math.max(langBau, L); langSpitze = Math.max(langSpitze, L); spitze = Math.max(spitze, V); }
        if (p.tempo && k >= 3 && k <= 9 && k % 2 && !entlastung && L >= 18) mt = Math.round(Math.min(L * (k <= 6 ? 0.4 : 0.25), V * 0.16));
        neu(p.langTag, mt ? { art: 'lang', km: L, hart: mt, titel: 'Langer Lauf mit Endbeschleunigung', teile: [`${z(L - mt - 1)} km locker`, `${mt} km im Marathontempo`, '1 km locker auslaufen'] }
          : { art: 'lang', km: L, hart: 0, titel: 'Langer Lauf', teile: [`${z(L)} km locker und gleichmäßig`] });
        if (passt(p.langTag)) verlauf.push({ datum: langDatum, km: L });
      } else L = 0;

      // Tempoeinheit
      let rest = (V - L) * (i === 0 && mitte.length ? mitte.filter(passt).length / mitte.length : 1), q = null;
      if (qTag !== undefined) {
        q = tempoeinheit(k, V, i);
        const grenze = erlaubt(plus(mo, qTag));
        if (!p.tempo || q.km > grenze || q.km > Math.max(8, rest * 0.75)) { q = { art: 'locker', km: Math.min(8, grenze, Math.max(5, rest * 0.4)), hart: 0, titel: 'Dauerlauf mit Steigerungen', teile: ['Locker laufen', 'Am Ende 4–6 × 80 m flüssig steigern, dazwischen gehen'] }; if (!p.tempo) { q.titel = 'Lockerer Dauerlauf'; q.teile = ['Durchgehend locker, ohne Tempo']; } }
        neu(qTag, q); rest -= q.km;
      }
      // Lockere Läufe füllen den Rest auf
      let frei = mitte.filter(t => t !== qTag && passt(t)), min = 4;
      const nachLang = (p.langTag + 1) % 7;
      frei.sort((a, b) => (a === nachLang) - (b === nachLang) || ferne(b, p.langTag) - ferne(a, p.langTag));
      while (frei.length && rest / frei.length < min) frei.pop();
      const gewicht = frei.map(t => t === nachLang ? 0.75 : 1), summe = gewicht.reduce((a, b) => a + b, 0);
      frei.forEach((t, j) => {
        const deckel = k === 0 ? Math.min(8, erlaubt(plus(mo, t))) : Math.min(erlaubt(plus(mo, t)), Math.max(8, L * 0.65), 18);
        const km = Math.max(min, Math.min(deckel, rest * gewicht[j] / summe)), reg = t === nachLang;
        neu(t, { art: reg ? 'regeneration' : 'locker', km, hart: 0, titel: reg ? 'Regenerationslauf' : 'Lockerer Dauerlauf', teile: [reg ? 'Sehr locker, bewusst langsam' : 'Locker, Unterhalten muss möglich sein'] });
      });
      if (k === 0) {
        if (tage.length > 3 && renntag >= 1 && plus(p.rennen, -1) >= p.start) einheiten.push({ datum: plus(p.rennen, -1), art: 'regeneration', km: 3, hart: 0, titel: 'Beine lockern', teile: ['3 km sehr locker, danach 3 kurze Steigerungen', 'Wer lieber ruht, lässt den Lauf weg'] });
        einheiten.push({ datum: p.rennen, art: 'rennen', km: MARATHON, hart: MARATHON, titel: 'Marathon', teile: ['42,195 km'] });
      }
      einheiten.sort((a, b) => a.datum < b.datum ? -1 : 1);
      wochen.push({ nr: i + 1, k, montag: mo, phase: ph[1], ziel: ph[2], entlastung, einheiten, km: halb(einheiten.filter(e => e.art !== 'rennen').reduce((s, e) => s + e.km, 0)) });
    }
    return wochen;
  }
  return { MARATHON, plus, abstand, wochentag, montag, heute, form, zeitFuer, tempi, erstelle, halbAb };
})();
if (typeof module !== 'undefined') module.exports = Plan;
