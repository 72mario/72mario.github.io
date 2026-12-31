'use strict';
// Oberfläche. Alle Eingaben bleiben im lokalen Speicher dieses Geräts.
(() => {
  const FASSUNG = '1', SPEICHER = 'marathon-daten';
  const RENNEN = { datum: '2027-04-18', name: 'Uniper Düsseldorf Marathon' };
  const TAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'], TAGLANG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
  const THEMEN = ['Achillessehne', 'Knie', 'Schienbein', 'Fuß oder Ferse', 'Hüfte oder Leiste', 'Rücken', 'Magen und Darm', 'Asthma', 'Herz oder Kreislauf', 'Eisenmangel', 'Regel unregelmäßig oder ausgeblieben', 'Früherer Ermüdungsbruch'];
  const $ = id => document.getElementById(id), Q = Gesundheit.QUELLEN;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const z = x => String(Math.round(x * 10) / 10).replace('.', ',');
  const zwei = n => String(n).padStart(2, '0');
  const pace = s => { s = Math.round(s); return `${Math.floor(s / 60)}:${zwei(s % 60)}`; };
  const uhr = s => { s = Math.round(s); return `${Math.floor(s / 3600)}:${zwei(Math.floor(s % 3600 / 60))}:${zwei(s % 60)}`; };
  const tag = iso => `${+iso.slice(8)}.${+iso.slice(5, 7)}.`;
  const tagLang = iso => `${TAGLANG[Plan.wochentag(iso)]}, ${+iso.slice(8)}.${+iso.slice(5, 7)}.${iso.slice(0, 4)}`;
  const link = q => `<a href="${q[1]}" target="_blank" rel="noopener noreferrer">${esc(q[0])}</a>`;
  const leer = () => ({ v: 1, profil: null, log: {}, schon: null, strecken: [], start: null, brouterOk: false, essen: { g: 60, gel: 25, gewicht: null }, pruefung: null });

  let D = leer(), kaputt = false;
  try { const t = localStorage.getItem(SPEICHER); if (t) D = { ...leer(), ...JSON.parse(t) }; } catch (e) { kaputt = true; }
  let plan = [], seite = 'heute', wahlTag = Plan.heute(), wahlWoche = null;

  function speichern() { try { localStorage.setItem(SPEICHER, JSON.stringify(D)); return true; } catch (e) { melde('Der Speicher ist voll. Lösche eine gespeicherte Strecke.'); return false; } }
  let uhrMeldung;
  function melde(t) { const m = $('meldung'); m.textContent = t; m.classList.add('da'); clearTimeout(uhrMeldung); uhrMeldung = setTimeout(() => m.classList.remove('da'), 4500); }
  function frage(t, ja = 'Einverstanden') {
    return new Promise(f => { const d = $('frage'); $('frage-text').textContent = t; $('frage-ja').textContent = ja; let e = false; $('frage-ja').onclick = () => { e = true; d.close(); }; $('frage-nein').onclick = () => d.close(); d.onclose = () => f(e); d.showModal(); });
  }
  async function teile(inhalt, name, typ) {
    const datei = new File([inhalt], name, { type: typ });
    try { if (navigator.canShare && navigator.canShare({ files: [datei] })) { await navigator.share({ files: [datei] }); return true; } } catch (e) { if (e.name === 'AbortError') return false; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(datei); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return true;
  }
  const H = { get daten() { return D; }, speichern, melde, frage, teile, esc, z };

  // ---- Plan und Anpassungen ----
  const rechnen = () => { plan = D.profil ? Plan.erstelle(D.profil) : []; };
  const einheitAm = iso => { for (const w of plan) for (const e of w.einheiten) if (e.datum === iso) return e; return null; };
  function geschont(e) {   // Pause oder Schonzeit auf eine Einheit anwenden
    const s = D.schon;
    if (!e || e.art === 'rennen' || !s || e.datum < s.von || e.datum > s.bis) return e;
    if (s.modus === 'pause') return { ...e, art: 'pause', km: 0, hart: 0, titel: 'Laufpause', teile: [s.grund], geplant: e };
    return { ...e, art: 'locker', km: Math.max(3, Plan.halbAb(e.km * 0.6)), hart: 0, titel: 'Nur locker', teile: ['Kürzer und ohne Tempo: ' + s.grund], geplant: e };
  }
  function laengster30(vor) {
    const p = D.profil; let m = 0;
    for (const [d, l] of Object.entries(D.log)) { const a = Plan.abstand(d, vor); if (a > 0 && a <= 30) m = Math.max(m, l.km || 0); }
    if (Plan.abstand(p.start, vor) <= 29) m = Math.max(m, p.laengster);
    return m;
  }
  const istWoche = mo => { let s = 0; for (let i = 0; i < 7; i++) s += D.log[Plan.plus(mo, i)]?.km || 0; return s; };
  const FARBE = a => `--f:var(--${a === 'pause' ? 'rand' : a})`;
  const TEMPO = { locker: 'locker', regeneration: 'regeneration', lang: 'locker', marathon: 'marathon', schwelle: 'schwelle', intervall: 'intervall', rennen: 'marathon' };
  const NAMEN = { locker: 'locker', regeneration: 'sehr locker', marathon: 'Marathontempo', schwelle: 'Schwellentempo', intervall: 'Intervalltempo' };
  function tempoText(e) {
    if (e.art === 'pause') return '';
    const t = Plan.tempi(D.profil), n = TEMPO[e.art], s = x => `${pace(t[x][0])} bis ${pace(t[x][1])} min/km`;
    let a = `<p>${NAMEN[n]}: <span class="tempo">${s(n)}</span></p>`;
    if (['marathon', 'schwelle', 'intervall'].includes(e.art)) a += `<p class="leise">Ein- und Auslaufen locker, ${s('locker')}</p>`;
    if (e.art === 'lang' && e.hart) a += `<p>Marathontempo: <span class="tempo">${s('marathon')}</span></p>`;
    return a;
  }

  // ---- Seite Heute ----
  function seiteHeute() {
    const p = D.profil, h = Plan.heute(), rest = Plan.abstand(h, p.rennen), e = geschont(einheitAm(wahlTag)), l = D.log[wahlTag] || {};
    const mo = Plan.montag(wahlTag), w = plan.find(x => x.montag === mo);
    let warn = '';
    if (e && e.km && e.art !== 'rennen' && wahlTag >= h) {
      const m = laengster30(wahlTag > h ? Plan.plus(h, 1) : wahlTag), g = Plan.halbAb(m * 1.1);
      // Geplante Läufe bis dahin zählen mit, gewarnt wird nur, wenn Eingetragenes fehlt
      const dazwischen = plan.flatMap(x => x.einheiten).filter(x => x.datum >= h && x.datum < wahlTag).map(x => x.km);
      if (e.km > Math.max(5.5, g, 1.1 * Math.max(0, ...dazwischen)) + .01) warn = `<div class="hinweis"><b>Kürzer laufen: höchstens ${z(Math.max(5.5, g))} km.</b><p>Dein längster eingetragener Lauf der letzten 30 Tage war ${z(m)} km. Läufe, die mehr als 10 % darüber lagen, gingen in einer großen Studie häufiger mit Verletzungen einher. ${link(Q.spruenge)}</p><button data-tu="anpassen">Plan an meinen Stand anpassen</button></div>`;
    }
    const s = D.schon && h <= D.schon.bis ? D.schon : null;
    $('s-heute').innerHTML = `
      ${!installiert() ? `<div class="hinweis"><b>Erst installieren, dann eintragen.</b><p>In Safari auf Teilen tippen, dann „Zum Home-Bildschirm“. Die App auf dem Home-Bildschirm hat einen eigenen Speicher, Eingaben aus dem Browser wandern nicht mit.</p></div>` : ''}
      ${rest >= 0 ? `<h2>${rest === 0 ? 'Heute ist Marathon' : `Noch ${rest} ${rest === 1 ? 'Tag' : 'Tage'} bis zum Marathon`}</h2>` : '<h2>Der Marathon ist gelaufen</h2><p>Gönn dir Erholung. Ein neues Renndatum trägst du unter Einstellungen ein.</p>'}
      ${w ? `<p class="leise">Woche ${w.nr} von ${plan.length}, ${w.phase}${w.entlastung ? ', Entlastungswoche' : ''}: ${z(istWoche(mo))} von ${z(w.km)} km gelaufen</p>` : ''}
      ${s ? `<div class="hinweis f-${s.modus === 'pause' ? 'rot' : 'gelb'}"><b>${s.modus === 'pause' ? 'Laufpause' : 'Nur locker'} bis ${tag(s.bis)}</b><p>${esc(s.grund)}</p><button data-tu="schonEnde">Beenden</button></div>` : ''}
      <div class="tage">${TAGE.map((t, i) => { const d = Plan.plus(mo, i), x = geschont(einheitAm(d)); return `<button data-tag="${d}" class="${d === h ? 'heute' : ''} ${D.log[d]?.km ? 'fertig' : ''}" style="${x ? FARBE(x.art) : ''}" aria-label="${tagLang(d)}" aria-pressed="${d === wahlTag}">${d === wahlTag ? `<strong>${t}</strong>` : `<span>${t}</span>`}<b>${x ? (x.art === 'rennen' ? '42' : x.km ? z(x.km) : '–') : '·'}</b><i></i></button>`; }).join('')}</div>
      <div class="reihe"><button data-woche="-7">Woche zurück</button>${wahlTag !== h ? '<button data-tag="' + h + '">Heute</button>' : ''}<button data-woche="7">Woche vor</button></div>
      ${e ? `<div class="karte-kasten einheit" style="${FARBE(e.art)}"><p class="leise">${tagLang(wahlTag)}</p><h2>${esc(e.titel)}</h2>${e.km ? `<p class="gross">${z(e.km)} km</p>` : ''}
        <ol>${e.teile.map(t => `<li>${esc(t)}</li>`).join('')}</ol>${tempoText(e)}
        ${e.art === 'lang' && e.km >= 24 ? '<p class="leise">Heute Essen und Trinken wie im Rennen üben.</p>' : ''}
        ${e.km && e.art !== 'rennen' ? `<button data-tu="strecke" data-km="${e.km}">Strecke mit ${z(e.km)} km suchen</button>` : ''}</div>${warn}`
      : `<div class="karte-kasten"><p class="leise">${tagLang(wahlTag)}</p><h2>Ruhetag</h2><p>Kein Lauf geplant. Wer mag, macht leichtes Krafttraining für Beine und Rumpf.</p></div>`}
      ${wahlTag <= h ? `<form id="f-log" class="karte-kasten"><h3 style="margin-top:0">Gelaufen</h3><div class="feldpaar">
        <label>Kilometer<input name="km" type="number" inputmode="decimal" step="any" min="0" max="100" value="${l.km ?? ''}"></label>
        <label>Dauer in Minuten<input name="min" type="number" inputmode="decimal" step="any" min="0" max="900" value="${l.min ?? ''}"></label></div>
        <label>Anstrengung: <output id="o-rpe">${l.rpe ?? 5}</output> von 10<input name="rpe" type="range" min="1" max="10" value="${l.rpe ?? 5}"></label>
        <label>Schmerz: <output id="o-schmerz">${l.schmerz ?? 0}</output> von 10<input name="schmerz" type="range" min="0" max="10" value="${l.schmerz ?? 0}"></label>
        <label>Notiz<input name="notiz" maxlength="200" value="${esc(l.notiz)}"></label>
        <button class="haupt" style="width:100%">Eintragen</button>${l.km && l.min ? `<p class="leise">Schnitt ${pace(l.min * 60 / l.km)} min/km</p>` : ''}</form>` : ''}`;
    const f = $('f-log');
    if (f) {
      f.rpe.oninput = () => $('o-rpe').textContent = f.rpe.value; f.schmerz.oninput = () => $('o-schmerz').textContent = f.schmerz.value;
      f.onsubmit = ev => {
        ev.preventDefault();
        const km = parseFloat(f.km.value), min = parseFloat(f.min.value), schmerz = +f.schmerz.value;
        if (!km && !f.notiz.value.trim() && !schmerz) delete D.log[wahlTag];
        else D.log[wahlTag] = { km: km || 0, min: min || null, rpe: +f.rpe.value, schmerz, notiz: f.notiz.value.trim() };
        speichern(); zeige('heute'); melde('Eingetragen.');
        if (schmerz >= 3) { D.pruefung = { schmerz }; zeige('koerper'); melde('Ordne den Schmerz bitte kurz ein.'); }
      };
    }
  }

  // ---- Seite Plan ----
  function seitePlan() {
    const h = Plan.heute(), jetzt = plan.find(w => w.montag === Plan.montag(h)) || plan[0];
    if (!plan.length) { $('s-plan').innerHTML = '<h2>Plan</h2><p>Das Renndatum liegt in der Vergangenheit. Ändere es unter Einstellungen.</p>'; return; }
    const w = plan.find(x => x.nr === wahlWoche) || jetzt, max = Math.max(...plan.map(x => x.km)), lmax = Math.max(...plan.flatMap(x => x.einheiten).filter(e => e.art === 'lang').map(e => e.km), 0);
    const t = Plan.tempi(D.profil);
    $('s-plan').innerHTML = `<h2>Dein Weg bis zum ${tag(D.profil.rennen)}</h2>
      <p>${plan.length} Wochen. Der lange Lauf wächst schrittweise bis ${z(lmax)} km, die stärkste Woche hat ${z(max)} km.</p>
      ${lmax < 28 ? '<div class="hinweis">Bis zum Renntag reicht die Zeit nicht für lange Läufe um 30 km, ohne die Steigerung zu übertreiben. Geh das Rennen vorsichtiger an oder nimm dir ein späteres vor.</div>' : ''}
      <div class="profil" role="group" aria-label="Wochenkilometer">${plan.map(x => { const l = x.einheiten.find(e => e.art === 'lang')?.km || 0; return `<button data-wo="${x.nr}" class="${x.nr === w.nr ? 'an' : ''} ${x.entlastung ? 'ent' : ''}" aria-label="Woche ${x.nr}, ${z(x.km)} Kilometer">${Math.round(x.km)}<span style="height:${Math.round(x.km / max * 100)}px"><u style="height:${Math.round(l / max * 100)}px"></u></span></button>`; }).join('')}</div>
      <p class="leise">Kilometer je Woche, dunkler Teil: langer Lauf. Hellere Säulen sind Entlastungswochen. Antippen zeigt die Woche.</p>
      <h3>Woche ${w.nr}: ${tag(w.montag)} bis ${tag(Plan.plus(w.montag, 6))}</h3><p><b>${w.phase}${w.entlastung ? ', Entlastungswoche' : ''}.</b> ${w.ziel}</p>
      ${w.einheiten.map(geschont).map(e => `<div class="zeile"><button class="text" data-tag="${e.datum}"><b><i class="punkt" style="${FARBE(e.art)}"></i>${TAGE[Plan.wochentag(e.datum)]} ${esc(e.titel)}${e.km ? `, ${z(e.km)} km` : ''}</b><span>${D.log[e.datum]?.km ? `Gelaufen: ${z(D.log[e.datum].km)} km` : esc(e.teile.join(' · '))}</span></button></div>`).join('')}
      <h3>Deine Tempobereiche</h3><table>${['regeneration', 'locker', 'marathon', 'schwelle', 'intervall'].map(n => `<tr><td>${NAMEN[n][0].toUpperCase() + NAMEN[n].slice(1)}</td><td>${pace(t[n][0])} bis ${pace(t[n][1])} min/km</td></tr>`).join('')}</table>
      <p class="leise">${t.ausTest ? `Berechnet aus deinem letzten Wettkampf. Er entspricht rechnerisch einem Marathon in ${uhr(t.prognose)}.` : 'Berechnet aus deiner Zielzeit, weil kein aktueller Wettkampf eingetragen ist. Mit einem aktuellen Ergebnis passen die Bereiche besser.'} Formel nach Daniels und Gilbert.</p>
      ${t.ausTest && D.profil.zielzeit < t.prognose * 0.97 ? '<div class="hinweis">Deine Zielzeit ist deutlich schneller, als der letzte Wettkampf erwarten lässt. Prüfe das Ziel nach einem Testlauf im März noch einmal.</div>' : ''}
      <div class="reihe"><button data-tu="anpassen">Plan an meinen Stand anpassen</button><button data-tu="kalender">In den Kalender</button></div>
      <details><summary>Wie der Plan gerechnet ist</summary>
        <p>Der Wochenumfang steigt in Aufbauwochen um höchstens 7 %, jede vierte Woche entlastet. Kein Lauf ist mehr als 10 % länger als der längste der 30 Tage davor. ${link(Q.spruenge)}</p>
        <p>Umfang, Länge der langen Läufe und der hohe Anteil lockerer Kilometer orientieren sich an einer ${link(Q.plaene)}. Bei mittlerem Umfang liegt der längste Lauf dort im Schnitt bei 33 km.</p>
        <p>In den letzten beiden Wochen sinkt der Umfang deutlich, das Tempo bleibt. Am besten belegt ist eine Verringerung um 41 bis 60 %. ${link(Q.tapering)}</p>
        <p>Verpasste Einheiten nicht nachholen. Nach mehr als einer Woche Ausfall den Plan anpassen lassen.</p></details>`;
  }
  async function anpassen() {
    const h = Plan.heute(), mo = Plan.montag(h), p = D.profil, erste = Object.keys(D.log).filter(d => D.log[d].km).sort()[0];
    if (!erste || Plan.abstand(erste, mo) < 7) return melde('Dafür braucht die App mindestens eine volle Woche mit eingetragenen Läufen. Sonst ändere die Angaben unter Einstellungen.');
    const n = Math.min(3, Math.floor(Plan.abstand(Plan.montag(erste), mo) / 7)); let s = 0;
    for (let i = 1; i <= n; i++) s += istWoche(Plan.plus(mo, -7 * i));
    let lang = 0; for (const [d, l] of Object.entries(D.log)) if (Plan.abstand(d, h) >= 0 && Plan.abstand(d, h) <= 30) lang = Math.max(lang, l.km || 0);
    const km = Math.max(10, Math.round(s / n)); lang = Math.max(5, lang);
    if (await frage(`Der Plan wird ab heute neu gerechnet, mit ${km} km je Woche (Schnitt der letzten ${n} Wochen) und ${z(lang)} km als längstem Lauf. Dein Tagebuch bleibt erhalten.`, 'Neu rechnen')) { D.profil = { ...p, wochenKm: km, laengster: lang, start: h }; wahlWoche = null; speichern(); rechnen(); zeige(seite); melde('Plan angepasst.'); }
  }
  function kalender() {
    const t = s => s.replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n'), c = d => d.replace(/-/g, ''), stempel = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
    const v = plan.flatMap(w => w.einheiten).filter(e => e.datum >= Plan.heute()).map(e => `BEGIN:VEVENT\r\nUID:lauf-${e.datum}@marathon-training\r\nDTSTAMP:${stempel}\r\nDTSTART;VALUE=DATE:${c(e.datum)}\r\nDTEND;VALUE=DATE:${c(Plan.plus(e.datum, 1))}\r\nSUMMARY:${t(`${e.titel}, ${z(e.km)} km`)}\r\nDESCRIPTION:${t(e.teile.join('\n'))}\r\nTRANSP:TRANSPARENT\r\nEND:VEVENT`).join('\r\n');
    teile(`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Marathon-Training//DE\r\nCALSCALE:GREGORIAN\r\n${v}\r\nEND:VCALENDAR\r\n`, 'Marathon-Training.ics', 'text/calendar');
  }

  // ---- Seite Körper ----
  function seiteKoerper() {
    const p = D.profil, vor = D.pruefung || {}, h = Plan.heute(), th = p.themen || [];
    const hinweise = [];
    if (th.includes('Herz oder Kreislauf') || th.includes('Asthma')) hinweise.push('Lass dir vor Beginn der intensiven Wochen ärztlich bestätigen, dass Marathontraining in Ordnung ist.');
    if (th.includes('Früherer Ermüdungsbruch') || th.includes('Regel unregelmäßig oder ausgeblieben')) hinweise.push('Eine unregelmäßige oder ausgebliebene Regel und Knochenprobleme können auf Energiemangel im Sport hinweisen, also zu wenig Essen für das Training. Bitte ärztlich abklären, am besten sportmedizinisch. ' + link(Q.energie));
    if (th.includes('Eisenmangel')) hinweise.push('Eisenwerte ärztlich kontrollieren lassen. Eisenpräparate nicht auf eigene Faust nehmen.');
    if (th.includes('Magen und Darm')) hinweise.push('Verpflegung nur im Training Erprobtes. Beginne in den langen Läufen mit kleinen Mengen und steigere langsam.');
    const sorten = ['Achillessehne', 'Knie', 'Schienbein', 'Fuß oder Ferse', 'Hüfte oder Leiste', 'Rücken'].filter(x => th.includes(x));
    if (sorten.length) hinweise.push(`${sorten.join(', ')}: Trag nach jedem Lauf den Schmerzwert ein. Ab 3 von 10 führt dich die App hierher.`);
    const schmerzen = Object.entries(D.log).filter(([, l]) => l.schmerz > 0).sort((a, b) => a[0] < b[0] ? 1 : -1).slice(0, 8);
    $('s-koerper').innerHTML = `<h2>Kann ich heute laufen?</h2><p class="leise">Einordnung nach festen Regeln, keine Diagnose und kein Ersatz für ärztlichen Rat.</p>
      <form id="f-check" class="karte-kasten">
        <label class="schalter"><input type="checkbox" name="brust"><span>Brustschmerz, Atemnot, Herzrasen in Ruhe, Schwindel oder Ohnmacht</span></label>
        <label class="schalter"><input type="checkbox" name="fieber"><span>Fieber, Gliederschmerzen, starker Husten oder abgeschlagen</span></label>
        <label class="schalter"><input type="checkbox" name="oben"><span>Nur leichter Schnupfen oder Halskratzen</span></label>
        <label>Schmerz beim oder nach dem Laufen: <output id="o-c">${vor.schmerz || 0}</output> von 10<input name="schmerz" type="range" min="0" max="10" value="${vor.schmerz || 0}"></label>
        <label class="schalter"><input type="checkbox" name="morgens"><span>Am nächsten Morgen noch stärker als vor dem Lauf</span></label>
        <label class="schalter"><input type="checkbox" name="knochen"><span>Lässt sich mit einem Finger genau auf dem Knochen zeigen</span></label>
        <label class="schalter"><input type="checkbox" name="ruhe"><span>Schmerzt auch in Ruhe oder nachts</span></label>
        <label class="schalter"><input type="checkbox" name="hinken"><span>Ich hinke oder laufe unrund</span></label>
        <button class="haupt" style="width:100%">Einordnen</button></form><div id="urteil" aria-live="polite"></div>
      ${hinweise.length ? `<h3>Zu deinen Angaben</h3><div class="karte-kasten kasten"><ul>${hinweise.map(x => `<li>${x}</li>`).join('')}</ul></div>` : ''}
      ${p.themenText ? `<p><b>Deine Notiz:</b> ${esc(p.themenText)}</p>` : ''}
      <button data-tu="einst">Gesundheitliche Angaben ändern</button>
      ${schmerzen.length ? `<h3>Schmerzverlauf</h3><table><tr><th>Tag</th><th>Lauf</th><th>Schmerz</th></tr>${schmerzen.map(([d, l]) => `<tr><td>${tag(d)}</td><td>${z(l.km)} km</td><td>${l.schmerz} von 10</td></tr>`).join('')}</table>` : ''}
      <h3>Vorbeugen</h3><details><summary>Steigerung und Erholung</summary><p>Am besten belegt ist: keinen einzelnen Lauf plötzlich viel länger machen als alles in den letzten 30 Tagen. Der Plan hält sich daran, eigene Zusatzkilometer nicht. ${link(Q.spruenge)}</p></details>
      <details><summary>Krafttraining</summary><p>Krafttraining, vor allem mit hohen Lasten oder Sprungübungen, kann die Laufökonomie verbessern. Lege es nicht auf den Tag vor dem langen Lauf oder der Tempoeinheit und lass es in der Rennwoche weg. <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11052887/" target="_blank" rel="noopener noreferrer">Metaanalyse (2024)</a></p></details>
      <details><summary>Genug essen</summary><p>Wer viel läuft und zu wenig isst, riskiert Energiemangel mit Folgen für Leistung, Hormone und Knochen. Bleibt die Regel aus oder hält Müdigkeit an, ärztlich abklären lassen. ${link(Q.energie)}</p></details>`;
    const f = $('f-check'); f.schmerz.oninput = () => $('o-c').textContent = f.schmerz.value;
    f.onsubmit = ev => {
      ev.preventDefault(); D.pruefung = null;
      const a = { schmerz: +f.schmerz.value }; ['brust', 'fieber', 'oben', 'morgens', 'knochen', 'ruhe', 'hinken'].forEach(n => a[n] = f[n].checked);
      const u = Gesundheit.beurteile(a), bis = Plan.plus(h, u.tage);
      $('urteil').innerHTML = `<div class="hinweis f-${u.farbe}"><h3 style="margin-top:0">${u.titel}</h3>${u.text.map(t => `<p>${t}</p>`).join('')}${u.quelle ? `<p>${link(Q[u.quelle])}</p>` : ''}
        ${u.modus ? `<label>${u.modus === 'pause' ? 'Laufpause' : 'Nur locker'} im Plan bis<input id="u-bis" type="date" min="${h}" value="${bis}"></label><button id="u-ja" class="haupt" style="width:100%">In den Plan übernehmen</button>` : ''}</div>`;
      $('urteil').scrollIntoView({ block: 'center' });
      if (u.modus) $('u-ja').onclick = () => { const b = $('u-bis').value; if (!b || b < h) return melde('Bitte ein Datum ab heute wählen.'); D.schon = { modus: u.modus, von: h, bis: b, grund: u.titel }; speichern(); wahlTag = h; zeige('heute'); };
    };
  }

  // ---- Seite Rennen ----
  function seiteRennen() {
    const p = D.profil, e = D.essen, s = p.zielzeit / Plan.MARATHON, dues = p.rennen === RENNEN.datum, startSek = 9 * 3600 + 45 * 60;
    const punkte = [5, 10, 15, 20, 21.0975, 25, 30, 35, 40, Plan.MARATHON];
    const gels = e.gel > 0 ? Math.ceil(e.g * p.zielzeit / 3600 / e.gel) : 0;
    $('s-rennen').innerHTML = `<h2>${dues ? RENNEN.name : 'Dein Marathon'}</h2>
      ${dues ? `<div class="karte-kasten"><p><b>Sonntag, 18. April 2027, Start 9:45 Uhr</b> am Joseph-Beuys-Ufer. Ziel an der Unteren Rheinwerft, Zielschluss 15:45 Uhr.</p>
        <p><b>Anmeldeschluss ist der 4. April 2027.</b></p><p>Startunterlagen: Freitag, 16. April, 12 bis 20 Uhr und Samstag, 17. April, 9 bis 19 Uhr in der Merkur Spiel-Arena.</p>
        <p>Die Strecke ist weitgehend flach: Rheinufer nach Norden Richtung Messe und Nordpark, zurück in die Innenstadt, über die Oberkasseler Brücke und wieder zurück, Königsallee, Zoopark, Medienhafen, Altstadt.</p>
        <p>Verpflegung alle 5 km mit Wasser, isotonischen Getränken, Obst und Gels, dazu sechs weitere Erfrischungspunkte.</p><p class="leise">Stand 31.12.2026. Vor dem Rennen prüfen: ${link(Q.rennen)}</p></div>` : ''}
      <h3>Durchgangszeiten für ${uhr(p.zielzeit)}</h3><p>Gleichmäßig <span class="tempo">${pace(s)} min/km</span></p>
      <table><tr><th>Kilometer</th><th>Laufzeit</th>${dues ? '<th>Uhrzeit</th>' : ''}</tr>${punkte.map(k => `<tr><td>${k === 21.0975 ? 'Halbmarathon' : k === Plan.MARATHON ? 'Ziel' : k}</td><td>${uhr(k * s)}</td>${dues ? `<td>${uhr(startSek + k * s).slice(0, -3)}</td>` : ''}</tr>`).join('')}</table>
      ${dues ? '<p class="leise">Uhrzeit bei Start um 9:45 Uhr, ohne Wartezeit bis zur Startlinie.</p>' : ''}
      <h3>Essen und Trinken</h3><form id="f-essen" class="karte-kasten"><label>Kohlenhydrate je Stunde: <output id="o-g">${e.g}</output> g<input name="g" type="range" min="30" max="90" step="5" value="${e.g}"></label>
        <div class="feldpaar"><label>Gramm je Gel<input name="gel" type="number" inputmode="numeric" min="10" max="60" value="${e.gel}"></label><label>Gewicht in kg (freiwillig)<input name="gewicht" type="number" inputmode="decimal" step="any" min="35" max="150" value="${e.gewicht ?? ''}"></label></div>
        <p><b>Für ${uhr(p.zielzeit)}: rund ${Math.round(e.g * p.zielzeit / 3600)} g</b>, das sind ${gels} Gels, etwa alle ${Math.round(e.gel / e.g * 60)} Minuten. Getränke mit Kohlenhydraten zählen mit.</p>
        ${e.gewicht ? `<p><b>Am Tag davor:</b> ${Math.round(e.gewicht * 10)} bis ${Math.round(e.gewicht * 12)} g Kohlenhydrate (10 bis 12 g je kg). <b>1 bis 4 Stunden vor dem Start:</b> ${Math.round(e.gewicht)} bis ${Math.round(e.gewicht * 4)} g, je später, desto weniger.</p>` : ''}</form>
      <p>Für Belastungen über 2,5 Stunden werden 60 bis 70 g je Stunde empfohlen, bei guter Verträglichkeit bis 90 g. Das muss in den langen Läufen geübt sein.</p>
      <p>Trinke nach Durst. Als Ausgangswert nennt die Übersicht 400 bis 800 ml je Stunde. Deutlich mehr zu trinken ist gefährlich, weil der Natriumspiegel im Blut sinken kann. ${link(Q.essen)}</p>
      <h3>Letzte Tage</h3><ul><li>Nichts Neues: Schuhe, Kleidung und Gels kennst du aus den langen Läufen.</li><li>Die ersten 5 km nicht schneller als geplant.</li><li>Mit Fieber oder Infekt nicht starten.</li></ul>`;
    const f = $('f-essen'); f.g.oninput = () => $('o-g').textContent = f.g.value;
    f.onsubmit = ev => ev.preventDefault();
    f.onchange = () => { const gel = +f.gel.value, gew = parseFloat(f.gewicht.value); D.essen = { g: +f.g.value, gel: gel >= 10 && gel <= 60 ? gel : 25, gewicht: gew >= 35 && gew <= 150 ? gew : null }; speichern(); const y = scrollY; seiteRennen(); scrollTo(0, y); };
  }

  // ---- Einrichtung und Einstellungen ----
  function seiteStart() {
    const p = D.profil, neu = !p, v = p || { rennen: RENNEN.datum, tage: [], langTag: 6, tempo: true, themen: [], testKm: 21.0975 }, h = Plan.heute();
    const std = s => s ? Math.floor(s / 3600) : '', min = s => s ? Math.floor(s % 3600 / 60) : '', sek = s => s ? s % 60 : '';
    $('s-start').innerHTML = `<h2>${neu ? 'Richte deinen Plan ein' : 'Einstellungen'}</h2>
      ${neu && !installiert() ? '<div class="hinweis"><b>Erst installieren, dann eintragen.</b><p>In Safari auf Teilen tippen, dann „Zum Home-Bildschirm“ und die App von dort öffnen. Sie hat dort einen eigenen Speicher.</p></div>' : ''}
      <p class="leise">Alle Angaben bleiben auf diesem Handy. Trag ein, was du wirklich läufst, nicht was du gern laufen würdest: Daraus rechnet die App die Steigerung.</p>
      <form id="f-start" novalidate>
      <label>Vorname (freiwillig)<input name="name" maxlength="30" autocomplete="given-name" value="${esc(v.name)}"></label>
      <label>Renntag<input name="rennen" type="date" value="${v.rennen}"></label><p class="leise">Vorgabe: ${RENNEN.name}, 18.4.2027.</p>
      <fieldset><legend>Zielzeit</legend><div class="feldpaar"><label>Stunden<input name="zh" type="number" inputmode="numeric" min="2" max="6" value="${std(v.zielzeit)}"></label><label>Minuten<input name="zm" type="number" inputmode="numeric" min="0" max="59" value="${min(v.zielzeit)}"></label></div></fieldset>
      <fieldset><legend>Letzter Wettkampf, höchstens ein halbes Jahr alt (freiwillig, aber hilfreich)</legend><label>Strecke<select name="testKm">${[[5, '5 km'], [10, '10 km'], [21.0975, 'Halbmarathon'], [42.195, 'Marathon']].map(([k, n]) => `<option value="${k}" ${k === v.testKm ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <div class="feldpaar drei"><label>Std.<input name="th" type="number" inputmode="numeric" min="0" max="6" value="${std(v.testZeit)}"></label><label>Min.<input name="tm" type="number" inputmode="numeric" min="0" max="59" value="${min(v.testZeit)}"></label><label>Sek.<input name="ts" type="number" inputmode="numeric" min="0" max="59" value="${sek(v.testZeit)}"></label></div></fieldset>
      <div class="feldpaar"><label>Kilometer je Woche, Schnitt der letzten 4 Wochen<input name="wochenKm" type="number" inputmode="decimal" step="any" min="10" max="160" value="${v.wochenKm ?? ''}"></label>
      <label>Längster Lauf der letzten 30 Tage in km<input name="laengster" type="number" inputmode="decimal" step="any" min="3" max="45" value="${v.laengster ?? ''}"></label></div>
      <fieldset><legend>An welchen Tagen kannst du laufen? Mindestens 3</legend><div class="reihe" id="w-tage">${TAGE.map((t, i) => `<button type="button" class="wahl ${v.tage.includes(i) ? 'an' : ''}" data-i="${i}" aria-pressed="${v.tage.includes(i)}" aria-label="${TAGLANG[i]}">${t}</button>`).join('')}</div></fieldset>
      <label>Tag für den langen Lauf<select name="langTag">${TAGLANG.map((t, i) => `<option value="${i}" ${i === v.langTag ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Trainingsbeginn<input name="start" type="date" value="${p ? p.start : h}"></label>
      <fieldset><legend>Gesundheitliche Themen (freiwillig)</legend><div class="reihe" id="w-themen">${THEMEN.map(t => `<button type="button" class="wahl ${(v.themen || []).includes(t) ? 'an' : ''}" aria-pressed="${(v.themen || []).includes(t)}">${t}</button>`).join('')}</div></fieldset>
      <label>Weitere Hinweise für dich<textarea name="themenText" rows="3" maxlength="500">${esc(v.themenText)}</textarea></label>
      <label class="schalter"><input type="checkbox" name="ohne" ${v.tempo ? '' : 'checked'}><span>Ohne Tempoeinheiten planen, zum Beispiel nach einer Verletzung</span></label>
      <p class="leise">Mit Vorerkrankung, nach einer Verletzung oder längerer Krankheit vorher ärztlich klären, ob Marathontraining in Ordnung ist.</p>
      <button class="haupt" style="width:100%">${neu ? 'Plan erstellen' : 'Speichern und Plan neu rechnen'}</button></form>
      <h3>Datensicherung</h3><p class="leise">Wird die App gelöscht oder das Handy gewechselt, sind die Eingaben sonst weg. Die Sicherung enthält auch deine Gesundheitsangaben und den Startpunkt.</p>
      <div class="reihe">${neu ? '' : '<button data-tu="sichern">Sicherung speichern</button>'}<button data-tu="laden">Sicherung einlesen</button></div>
      <h3>Datenschutz</h3><p class="leise">Die App hat kein Konto und schickt keine Eingaben an einen Server. Die Karte kommt von basemap.de, dabei sieht der Dienst den angezeigten Kartenausschnitt und deine Internetadresse. Streckenvorschläge rechnet brouter.de, erst nach deiner Zustimmung.</p><p class="leise">Fassung ${FASSUNG}. Karte mit <a href="leaflet-LICENSE.txt">Leaflet</a>.</p>
      ${neu ? '' : '<button data-tu="zurueck">Zurück ohne Speichern</button>'}`;
    const f = $('f-start');
    const um = e => { const b = e.target.closest('button'); if (b) { b.classList.toggle('an'); b.setAttribute('aria-pressed', b.classList.contains('an')); } };
    $('w-tage').onclick = um; $('w-themen').onclick = um;
    f.onsubmit = async ev => {
      ev.preventDefault();
      const n = x => parseFloat(String(f[x].value).replace(',', '.')) || 0, tage = [...$('w-tage').querySelectorAll('.an')].map(b => +b.dataset.i), langTag = +f.langTag.value;
      const zielzeit = n('zh') * 3600 + n('zm') * 60, testZeit = n('th') * 3600 + n('tm') * 60 + n('ts'), testKm = +f.testKm.value, wochenKm = n('wochenKm'), laengster = n('laengster'), rennen = f.rennen.value, start = f.start.value;
      const fehler = !rennen || rennen < h ? 'Bitte einen Renntag in der Zukunft wählen.' : zielzeit < 7800 || zielzeit > 23400 ? 'Bitte eine Zielzeit zwischen 2:10 und 6:30 Stunden eintragen.'
        : testZeit && (testZeit / testKm < 165 || testZeit / testKm > 600) ? 'Die Wettkampfzeit passt nicht zur Strecke. Bitte prüfen.' : wochenKm < 10 || wochenKm > 160 ? 'Bitte Wochenkilometer zwischen 10 und 160 eintragen.'
          : laengster < 3 || laengster > 45 ? 'Bitte den längsten Lauf zwischen 3 und 45 km eintragen.' : tage.length < 3 ? 'Bitte mindestens 3 Lauftage wählen.' : !tage.includes(langTag) ? 'Der Tag für den langen Lauf muss einer deiner Lauftage sein.'
            : !start || start >= rennen ? 'Der Trainingsbeginn muss vor dem Renntag liegen.' : Plan.abstand(start, rennen) > 250 ? 'Der Trainingsbeginn liegt zu weit vor dem Rennen. Höchstens 35 Wochen.' : '';
      if (fehler) return melde(fehler);
      D.profil = { name: f.name.value.trim(), rennen, zielzeit, testKm, testZeit: testZeit || null, wochenKm, laengster, tage, langTag, start, tempo: !f.ohne.checked, themen: [...$('w-themen').querySelectorAll('.an')].map(b => b.textContent), themenText: f.themenText.value.trim() };
      if (!speichern()) return;
      if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
      rechnen(); wahlTag = h; wahlWoche = null; zeige(neu ? 'plan' : 'heute'); melde(neu ? 'Dein Plan steht.' : 'Gespeichert.');
    };
  }
  $('datei').onchange = async e => {
    const d = e.target.files[0]; e.target.value = ''; if (!d) return;
    try {
      const n = JSON.parse(await d.text());
      if (n.v !== 1 || !n.profil || !Array.isArray(n.profil.tage) || !n.profil.rennen || typeof n.log !== 'object' || !Array.isArray(n.strecken)) throw 0;
      Plan.erstelle(n.profil);
      if (!await frage('Die Sicherung ersetzt alle Eingaben auf diesem Handy.', 'Einlesen')) return;
      D = { ...leer(), ...n }; if (speichern()) { rechnen(); zeige('heute'); melde('Sicherung eingelesen.'); }
    } catch (x) { melde('Diese Datei ist keine Sicherung dieser App.'); }
  };

  // ---- Navigation ----
  const installiert = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const SEITEN = { start: seiteStart, heute: seiteHeute, plan: seitePlan, koerper: seiteKoerper, rennen: seiteRennen };
  function zeige(s, km) {
    if (!D.profil) s = 'start';
    const gleich = s === seite; seite = s;
    for (const n of ['start', 'heute', 'plan', 'strecken', 'koerper', 'rennen']) $('s-' + n).hidden = n !== s;
    $('leiste').hidden = $('einst').hidden = !D.profil;
    document.querySelectorAll('#leiste button').forEach(b => { const a = b.dataset.seite === s; b.classList.toggle('an', a); a ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
    $('kopf').textContent = D.profil?.name ? `Marathon-Training ${D.profil.name}` : 'Marathon-Training';
    if (s === 'strecken') Strecken.zeige(H, km); else SEITEN[s]();
    if (!gleich) scrollTo(0, 0);
  }
  $('leiste').onclick = e => { const s = e.target.dataset.seite; if (s) { if (s === 'heute') wahlTag = Plan.heute(); zeige(s); } };
  $('einst').onclick = () => zeige('start');
  document.querySelector('main').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.tag) { wahlTag = d.tag; zeige('heute'); }
    else if (d.woche) { wahlTag = Plan.plus(wahlTag, +d.woche); zeige('heute'); }
    else if (d.wo) { wahlWoche = +d.wo; const y = scrollY; seitePlan(); scrollTo(0, y); }
    else if (d.tu === 'strecke') zeige('strecken', +d.km);
    else if (d.tu === 'anpassen') anpassen();
    else if (d.tu === 'kalender') kalender();
    else if (d.tu === 'einst') zeige('start');
    else if (d.tu === 'zurueck') zeige('heute');
    else if (d.tu === 'schonEnde') { if (await frage('Bist du beschwerdefrei und, falls nötig, ärztlich freigegeben?', 'Ja, beenden')) { D.schon = null; speichern(); zeige('heute'); melde('Beendet. Nach mehr als einer Woche Ausfall bitte den Plan anpassen.'); } }
    else if (d.tu === 'sichern') teile(JSON.stringify(D), `Marathon-Sicherung ${Plan.heute()}.json`, 'application/json');
    else if (d.tu === 'laden') $('datei').click();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && seite === 'heute' && D.profil && document.activeElement?.tagName !== 'INPUT') zeige('heute'); });

  if (kaputt) melde('Die gespeicherten Daten ließen sich nicht lesen.');
  rechnen(); zeige('heute');
  if ('serviceWorker' in navigator) {
    const hatte = !!navigator.serviceWorker.controller; let neu = null;
    const da = w => { if (hatte || navigator.serviceWorker.controller) { neu = w; $('neu').hidden = false; } };
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => {
      if (r.waiting) da(r.waiting);
      r.addEventListener('updatefound', () => { const w = r.installing; w.addEventListener('statechange', () => { if (w.state === 'installed') da(w); }); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); });
    }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (neu) location.reload(); });
    $('neuladen').onclick = () => neu && neu.postMessage('laden');
  }
})();
