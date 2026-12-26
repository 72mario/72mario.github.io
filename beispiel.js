'use strict';
// Erfundenes Beispielrevier. Enthält keine Daten aus der Forsteinrichtung.
// Gleiches Format wie eine später geladene Datei: GeoJSON, WGS84.
function beispielrevier(lat0, lon0) {
  const SP = 6, ZE = 4, KANTE = 220;
  const mLat = 111320, mLon = 111320 * Math.cos(lat0 * Math.PI / 180);
  const punkt = (s, z) => {
    const x = (s - SP / 2) * KANTE + 45 * Math.sin(s * 2.1 + z * 1.3);
    const y = (ZE / 2 - z) * KANTE + 45 * Math.cos(s * 1.4 + z * 2.4);
    return [x, y];
  };
  const grad = p => [lon0 + p[0] / mLon, lat0 + p[1] / mLat];
  const phasen = ['Etablierung', 'Qualifizierung', 'Dimensionierung', 'Reife', 'Generationenwechsel'];
  const alter = [8, 32, 74, 118, 146], vorrat = [0, 90, 265, 340, 290], zuwachs = [2, 9, 10, 7, 5], entnahme = [0, 25, 60, 75, 90];
  const arten = ['Buche', 'Eiche', 'Fichte', 'Douglasie', 'Kiefer'];
  const funktionen = ['Erholungswald', 'Bodenschutzwald', 'Wasserschutzgebiet'];
  const features = [];
  for (let z = 0; z < ZE; z++) for (let s = 0; s < SP; s++) {
    const e = [punkt(s, z), punkt(s + 1, z), punkt(s + 1, z + 1), punkt(s, z + 1)];
    let f = 0;
    e.forEach((p, i) => { const q = e[(i + 1) % 4]; f += p[0] * q[1] - q[0] * p[1]; });
    const ha = Math.abs(f) / 2 / 10000;
    const abt = Math.floor(z / 2) * (SP / 2) + Math.floor(s / 2) + 1;
    const wo = 'abcd'[(z % 2) * 2 + s % 2];
    const n = z * SP + s, ph = (n * 3 + z) % 5, a1 = (n * 2 + z) % 5, a2 = (a1 + 1 + n % 3) % 5;
    const zeile = (art, anteil, p) => ({
      baumart: arten[art], phase: phasen[p], alter: alter[p] + n % 7, flaeche_ha: +(ha * anteil).toFixed(1),
      vorrat_vfm_ha: vorrat[p] ? vorrat[p] + n * 3 : 0, zuwachs_vfm_ha: zuwachs[p], einschlag_efm_ha: entnahme[p]
    });
    features.push({
      type: 'Feature',
      properties: {
        abteilung: String(abt), waldort: wo, flaeche_ha: +ha.toFixed(1),
        bestand: [zeile(a1, 0.7, ph), zeile(a2, 0.3, Math.max(0, ph - 1))],
        waldfunktionen: n % 4 === 0 ? [funktionen[n % 3]] : [],
        kommentar: n % 5 === 0 ? 'Beispieltext: Verjüngung aus Buche unter Schirm vorhanden.' : ''
      },
      geometry: { type: 'Polygon', coordinates: [[...e, e[0]].map(grad)] }
    });
  }
  return { type: 'FeatureCollection', name: 'Musterwald', beispiel: true, stand: 'erfunden', features };
}
