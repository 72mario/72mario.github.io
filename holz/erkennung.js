'use strict';
// Vorschlag für Stirnflächen: helle runde Flächen mit dunklem Rand, gesucht über die Richtung der Helligkeitskanten.
// Läuft ganz auf dem Gerät. Das Ergebnis ist ein Vorschlag und muss von Hand geprüft werden.
// tipp: angetippte Stelle, dann zählen Kreise mit Mittelpunkt nahe daran mehr.
// bild: ImageData, rMin/rMax: Halbmesser in Bildpunkten, drin(x, y): liegt der Punkt im Umriss?
function findeStirnflaechen(bild, rMin, rMax, drin, schwelle = 0.42, tipp = null) {
  const { width: b, height: h, data } = bild, n = b * h;
  let g = new Float32Array(n);
  for (let i = 0; i < n; i++) g[i] = 0.5 * data[4 * i] + 0.4 * data[4 * i + 1] + 0.1 * data[4 * i + 2];
  const weich = (q, r) => {                                   // gleitendes Mittel, waagerecht und senkrecht
    const z = new Float32Array(n), a = new Float32Array(n), w = 2 * r + 1;
    for (let y = 0; y < h; y++) { let s = 0; const o = y * b; for (let x = -r; x < b; x++) { if (x + r < b) s += q[o + x + r]; if (x - r - 1 >= 0) s -= q[o + x - r - 1]; if (x >= 0) z[o + x] = s / w; } }
    for (let x = 0; x < b; x++) { let s = 0; for (let y = -r; y < h; y++) { if (y + r < h) s += z[(y + r) * b + x]; if (y - r - 1 >= 0) s -= z[(y - r - 1) * b + x]; if (y >= 0) a[y * b + x] = s / w; } }
    return a;
  };
  const k = Math.max(1, Math.round(rMin / 6));
  g = weich(weich(g, k), k);
  // Kanten: Betrag und Richtung, die stärksten Kanten der Umgebung zählen, damit Schatten und Sonne gleich behandelt werden
  const gx = new Float32Array(n), gy = new Float32Array(n), m = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < b - 1; x++) { const i = y * b + x, dx = g[i + 1] - g[i - 1], dy = g[i + b] - g[i - b]; gx[i] = dx; gy[i] = dy; m[i] = Math.hypot(dx, dy); }
  const umfeld = weich(m, Math.round(rMax)), kanten = [];
  for (let i = 0; i < n; i++) if (m[i] > umfeld[i] * 1.1 && m[i] > 1.2) kanten.push(i);
  const radien = [];
  for (let r = rMin; r <= rMax * 1.001; r *= 1.12) radien.push(r);
  const kandidaten = [];
  for (const r of radien) {
    const st = new Float32Array(n), SEKT = 16, s = Math.max(1, Math.round(r * 0.13));
    for (const i of kanten) {
      const x = Math.round(i % b + gx[i] / m[i] * r), y = Math.round((i / b | 0) + gy[i] / m[i] * r);
      if (x >= 0 && y >= 0 && x < b && y < h) st[y * b + x] += 1;
    }
    const f = weich(weich(st, s), s);
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < b - 2; x++) {
      const i = y * b + x, v = f[i];
      if (v <= 0 || v < f[i - 1] || v < f[i + 1] || v < f[i - b] || v < f[i + b] || !drin(x, y)) continue;
      const roh = v * (4 * s + 1) ** 2 / (2 * Math.PI * r);
      if (roh < 0.35) continue;
      // Nachprüfung: Wie viele Richtungen haben am Rand eine Kante, die nach innen heller wird?
      let treffer = 0;
      for (let a = 0; a < SEKT * 2; a++) {
        const w = a * Math.PI / SEKT, cx = Math.cos(w), cy = Math.sin(w);
        let da = false;
        for (let q = 0.84; q <= 1.17 && !da; q += 0.055) { const X = Math.round(x + cx * r * q), Y = Math.round(y + cy * r * q); if (X > 0 && Y > 0 && X < b && Y < h) { const j = Y * b + X; da = m[j] > umfeld[j] && -(gx[j] * cx + gy[j] * cy) > 0.75 * m[j]; } }
        if (da) treffer++;
      }
      const rand = treffer / (SEKT * 2);
      if (rand >= schwelle) kandidaten.push({ x, y, r, w: rand + 0.25 * Math.min(1, roh) + 0.05 * Math.log(r / rMin) - (tipp ? 0.7 * Math.hypot(x - tipp[0], y - tipp[1]) / r : 0) });
    }
  }
  kandidaten.sort((p, q) => q.w - p.w);
  const fertig = [];
  for (const c of kandidaten) if (!fertig.some(f => { const d = Math.hypot(f.x - c.x, f.y - c.y); return d < Math.max(f.r, c.r) || d < 0.8 * (f.r + c.r); })) fertig.push(c);
  // Feinschliff: Rand in 40 Richtungen suchen, Mittelpunkt und Halbmesser daran ausgleichen
  for (const c of fertig) for (let lauf = 0; lauf < 2; lauf++) {
    const pk = [];
    for (let a = 0; a < 40; a++) {
      const w = a * Math.PI / 20, cx = Math.cos(w), cy = Math.sin(w);
      let best = 0, wo = 0;
      for (let q = c.r * 0.82; q <= c.r * 1.2; q += 0.5) {
        const X = Math.round(c.x + cx * q), Y = Math.round(c.y + cy * q);
        if (X < 1 || Y < 1 || X >= b - 1 || Y >= h - 1) break;
        const j = Y * b + X, v = -(gx[j] * cx + gy[j] * cy);
        if (v > best) { best = v; wo = q; }
      }
      if (best > 1.2) pk.push([w, wo]);
    }
    if (pk.length < 16) break;
    const l = pk.map(x => x[1]).sort((x, y) => x - y), med = l[l.length >> 1], gut = pk.filter(x => Math.abs(x[1] - med) < 0.1 * med);
    if (gut.length < 14) break;
    const r = gut.reduce((s, x) => s + x[1], 0) / gut.length, dx = 2 * gut.reduce((s, x) => s + (x[1] - r) * Math.cos(x[0]), 0) / gut.length, dy = 2 * gut.reduce((s, x) => s + (x[1] - r) * Math.sin(x[0]), 0) / gut.length, grenze = 0.12 * c.r;
    c.x += Math.max(-grenze, Math.min(grenze, dx)); c.y += Math.max(-grenze, Math.min(grenze, dy)); c.r = r;
  }
  return fertig;
}
