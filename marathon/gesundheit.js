'use strict';
// Einordnung von Beschwerden nach festen, nachlesbaren Regeln. Keine Diagnose.
const Gesundheit = (() => {
  // a: { brust, fieber, oben, knochen, ruhe, hinken, schmerz 0-10, morgens }
  function beurteile(a) {
    if (a.brust) return { farbe: 'rot', titel: 'Nicht laufen, ärztlich abklären', modus: 'pause', tage: 14,
      text: ['Brustschmerz, Atemnot, Herzrasen in Ruhe, Schwindel oder Ohnmacht können vom Herzen kommen, auch nach einem Infekt.', 'Bei starken oder anhaltenden Beschwerden sofort den Notruf 112 wählen.', 'Erst nach ärztlicher Freigabe wieder laufen.'], quelle: 'herz' };
    if (a.fieber) return { farbe: 'rot', titel: 'Nicht laufen, Infekt auskurieren', modus: 'pause', tage: 14,
      text: ['Bei Fieber, Gliederschmerzen oder starker Abgeschlagenheit ruht das Training vollständig.', 'Die Techniker Krankenkasse rät, danach noch ein bis zwei Wochen zu warten. Gezählt wird ab dem Tag, an dem die Beschwerden abgeklungen sind. Passe das Ende der Pause unten daran an.', 'Bei Brustschmerz, Atemnot oder Herzrasen: ärztlich abklären.'], quelle: 'infekt' };
    if (a.knochen || a.ruhe || a.hinken) return { farbe: 'rot', titel: 'Laufpause und ärztlich abklären', modus: 'pause', tage: 7,
      text: ['Ein Schmerz, der sich mit einem Finger genau auf den Knochen zeigen lässt, der in Ruhe oder nachts bleibt oder zum Hinken führt, kann ein Zeichen für einen Ermüdungsbruch sein.', 'Ein Röntgenbild zeigt ihn am Anfang oft nicht, meist wird ein MRT gemacht.', 'Bis zur Klärung nicht laufen. Ob Radfahren oder Aquajogging möglich ist, mit der Ärztin oder dem Arzt besprechen.'], quelle: 'knochen' };
    if (a.schmerz > 5 || (a.schmerz > 0 && a.morgens)) return { farbe: 'orange', titel: 'Laufpause einlegen', modus: 'pause', tage: 3,
      text: ['Schmerz über 5 von 10 oder Schmerz, der am nächsten Morgen noch stärker ist als vorher, heißt: Die Belastung war zu hoch.', 'Nach der Pause mit einem kurzen, lockeren Lauf testen. Wird es innerhalb einer Woche nicht besser, ärztlich oder physiotherapeutisch abklären.'], quelle: 'schmerz' };
    if (a.schmerz >= 3) return { farbe: 'gelb', titel: 'Nur locker und kürzer laufen', modus: 'locker', tage: 7,
      text: ['Bis 5 von 10 gilt in der Reha bei Sehnen- und Kniebeschwerden als vertretbar, wenn der Schmerz bis zum nächsten Morgen wieder abklingt. Diese App ist vorsichtiger und nimmt ab 3 das Tempo heraus.', 'Wird der Schmerz beim Laufen stärker: abbrechen.'], quelle: 'schmerz' };
    if (a.oben) return { farbe: 'gelb', titel: 'Höchstens locker laufen', modus: 'locker', tage: 4,
      text: ['Nur leichter Schnupfen oder leichtes Halskratzen, ohne Fieber und ohne Krankheitsgefühl: kurze, lockere Einheiten sind meist möglich.', 'Tempo und lange Läufe erst, wenn alles abgeklungen ist. Vorsichtiger ist die Deutsche Herzstiftung: Sie rät nach einer Erkältung zu 7 bis 14 Tagen Pause.'], quelle: 'infekt' };
    if (a.schmerz > 0) return { farbe: 'gruen', titel: 'Laufen möglich, weiter beobachten', modus: null, tage: 0,
      text: ['Leichter Schmerz bis 2 von 10, der bis zum nächsten Morgen weg ist: nach Plan laufen und im Tagebuch eintragen.', 'Kommt er immer an derselben Stelle wieder, früh abklären lassen.'], quelle: 'schmerz' };
    return { farbe: 'gruen', titel: 'Kein Hinweis auf eine nötige Pause', modus: null, tage: 0, text: ['Du kannst nach Plan laufen.'], quelle: null };
  }
  const QUELLEN = {
    herz: ['DAK: Herzmuskelentzündung und Sport', 'https://www.dak.de/dak/gesundheit/bewegung-und-sport/sport-fakten-wissen/herzmuskelentzuendung-sport_84772'],
    infekt: ['TK: Sport bei Erkältung', 'https://www.tk.de/techniker/krankheit-und-behandlungen/erkrankungen/behandlungen-und-medizin/infektionen/sport-bei-erkaeltung-ja-oder-nein-2194154'],
    knochen: ['DAK: Ermüdungsbruch', 'https://www.dak.de/dak/gesundheit/bewegung-und-sport/sportverletzungen-und-beschwerden/ermuedungsbruch_85992'],
    schmerz: ['Schmerzregel aus der Reha (Pain-Monitoring-Modell)', 'https://link.springer.com/article/10.1186/s40814-021-00792-5'],
    spruenge: ['Studie mit 5.205 Läufern (2025): Verletzungen nach zu langen Einzelläufen', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110'],
    plaene: ['Auswertung von 92 Marathonplänen (2024)', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11065819/'],
    tapering: ['Metaanalyse zum Tapering (2023)', 'https://pubmed.ncbi.nlm.nih.gov/37163550/'],
    energie: ['IOC: Energiemangel im Sport (REDs)', 'https://olympics.com/ioc/news/ioc-publishes-new-consensus-statement-on-relative-energy-deficiency-in-sport-reds-to-protect-athlete-health'],
    essen: ['Übersicht Ernährung und Trinken im Ausdauersport (2019)', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6628334/'],
    rennen: ['Uniper Düsseldorf Marathon', 'https://www.uniper-duesseldorfmarathon.de/wettbewerbe/marathon'],
  };
  return { beurteile, QUELLEN };
})();
if (typeof module !== 'undefined') module.exports = Gesundheit;
