'use strict';
// Georeferenzierte PDF-Karten. Die PDF wird auf dem Gerät gelesen, in Kacheln zerlegt und bleibt dort. Nichts wird übertragen.
const Karten = (() => {
  const KACHEL = 1024, STUFEN = 3, HOECHST = 6, FLAECHE = 40e6;
  const oeffnen = new Promise((ok, nein) => {
    const r = indexedDB.open('fe-mobil-karten', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('karten', { keyPath: 'id' }); r.result.createObjectStore('kacheln'); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => nein(r.error);
  });
  oeffnen.catch(() => {});
  async function db(lager, art, ...werte) {
    const d = await oeffnen;
    return new Promise((ok, nein) => {
      const t = d.transaction(lager, art.startsWith('get') ? 'readonly' : 'readwrite'), r = t.objectStore(lager)[art](...werte);
      t.oncomplete = () => ok(r.result);
      t.onerror = t.onabort = () => nein(t.error || new Error('Speicher'));
    });
  }
  const bereich = k => IDBKeyRange.bound(`${k.id}/${k.fassung}/`, `${k.id}/${k.fassung}/\uffff`);
  const schluessel = (k, s, x, y) => `${k.id}/${k.fassung}/${s}/${x}/${y}`;

  // ---------- PDF-Objekte lesen (nur so weit, wie es der Raumbezug braucht) ----------
  function lies(t, i = 0) {
    const leer = () => { for (;;) { while (/[\s\0]/.test(t[i] || '')) i++; if (t[i] !== '%') return; while (i < t.length && t[i] !== '\n' && t[i] !== '\r') i++; } };
    function wert(tiefe) {
      leer();
      if (i >= t.length || tiefe > 40) throw new Error('PDF');
      if (t.startsWith('<<', i)) {
        const d = {};
        for (i += 2; ;) { leer(); if (t.startsWith('>>', i)) { i += 2; return d; } if (t[i] !== '/') throw new Error('PDF'); const n = wert(tiefe + 1).name; d[n] = wert(tiefe + 1); }
      }
      if (t[i] === '[') { const l = []; for (i++; ;) { leer(); if (t[i] === ']') { i++; return l; } l.push(wert(tiefe + 1)); } }
      if (t[i] === '/') { const m = /^\/[^\s\0()<>[\]{}\/%]*/.exec(t.slice(i, i + 200))[0]; i += m.length; return { name: m.slice(1) }; }
      if (t[i] === '(') { let s = '', auf = 1; for (i++; i < t.length; i++) { if (t[i] === '\\') { s += t[++i]; continue; } if (t[i] === '(') auf++; else if (t[i] === ')' && !--auf) { i++; break; } s += t[i]; } return s; }
      if (t[i] === '<') { const e = t.indexOf('>', i); if (e < 0) throw new Error('PDF'); i = e + 1; return ''; }
      const r = /^(\d+)\s+(\d+)\s+R(?![A-Za-z])/.exec(t.slice(i, i + 40));
      if (r) { i += r[0].length; return { ref: +r[1] }; }
      const w = /^[^\s\0()<>[\]{}\/%]+/.exec(t.slice(i, i + 80));
      if (!w) throw new Error('PDF');
      i += w[0].length;
      return Number.isFinite(+w[0]) ? +w[0] : w[0];
    }
    return wert(0);
  }
  const latin = b => new TextDecoder('latin1').decode(b);
  async function entpacke(b) {
    const s = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(), teile = [];
    try { for (;;) { const { done, value } = await s.read(); if (done) break; teile.push(value); } } catch { if (!teile.length) throw new Error('PDF'); }   // Rest hinter dem Datenende übergehen
    return new Uint8Array(await new Blob(teile).arrayBuffer());
  }
  async function objekte(bytes) {
    const t = latin(bytes), l = new Map(), pakete = [], kopf = /(?:^|[\s\0])(\d+)\s+\d+\s+obj\b/g;
    for (let m; (m = kopf.exec(t));) {
      const i = m.index + m[0].length;
      let o;
      try { o = lies(t, i); } catch { continue; }
      l.set(+m[1], o);
      if (o?.Type?.name === 'ObjStm') pakete.push([o, i]);
    }
    for (const [o, i] of pakete) {
      try {
        let a = t.indexOf('stream', i) + 6;
        if (t[a] === '\r') a++;
        if (t[a] === '\n') a++;
        const laenge = o.Length?.ref ? l.get(o.Length.ref) : o.Length, filter = [].concat(o.Filter || []).map(f => f.name);
        let inhalt = bytes.subarray(a, a + laenge);
        if (filter[0] === 'FlateDecode') inhalt = await entpacke(inhalt);
        const s = latin(inhalt), z = s.slice(0, o.First).trim().split(/\s+/).map(Number);
        for (let k = 0; k + 1 < z.length; k += 2) if (!l.has(z[k])) try { l.set(z[k], lies(s, o.First + z[k + 1])); } catch {}
      } catch {}
    }
    return l;
  }
  // Raumbezug nach ISO 32000 (Viewport mit Measure/GEO), wie ihn Avenza Maps, ArcGIS und QGIS schreiben
  async function raumbezug(bytes, seitenNr) {
    const l = await objekte(bytes), auf = o => { for (let n = 0; o?.ref && n < 9; n++) o = l.get(o.ref); return o; };
    const seite = l.get(seitenNr);
    let best = null;
    for (const v0 of [].concat(auf(seite?.VP) || [])) {
      const v = auf(v0), m = auf(v?.Measure), bb = auf(v?.BBox)?.map(auf), g = auf(m?.GPTS)?.map(auf);
      if (!bb || bb.length !== 4 || !g || g.length < 6) continue;
      const p = auf(m.LPTS)?.map(auf) || [0, 0, 0, 1, 1, 1, 1, 0], b = [Math.min(bb[0], bb[2]), Math.min(bb[1], bb[3]), Math.max(bb[0], bb[2]), Math.max(bb[1], bb[3])];
      const gcs = auf(m.GCS) || {}, epsg = auf(gcs.EPSG), wkt = String(auf(gcs.WKT) || '');
      if (/DHDN|Potsdam|Bessel|Hauptdreiecksnetz/i.test(wkt) || (epsg >= 31466 && epsg <= 31469) || epsg === 4314) throw new Error('Diese Karte nutzt das alte Gauß-Krüger-System. Sie läge gut 100 m daneben und wird deshalb nicht geladen. Bitte in UTM (ETRS89) ausgeben.');
      const paare = [];
      for (let k = 0; k * 2 + 1 < Math.min(g.length, p.length); k++) paare.push([b[0] + p[2 * k] * (b[2] - b[0]), b[1] + p[2 * k + 1] * (b[3] - b[1]), g[2 * k + 1], g[2 * k]]);
      const gross = (b[2] - b[0]) * (b[3] - b[1]);
      if (paare.length > 2 && paare.flat().every(Number.isFinite) && (!best || gross > best.gross)) best = { gross, box: b, paare };
    }
    if (!best) throw new Error('In dieser PDF steckt kein lesbarer Raumbezug. Gesucht ist eine georeferenzierte PDF, wie sie auch Avenza Maps annimmt.');
    return best;
  }
  const mal = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const nach = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];   // erst b, dann a
  const kehr = m => { const d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
  // Ausgleich: Blattkoordinate zu Web-Mercator, dazu größte Restabweichung in Metern
  function passe(paare, merc) {
    const n = paare.length, z = paare.map(p => merc(p[2], p[3])), s = f => paare.reduce((a, p, i) => a + f(p, z[i]), 0) / n;
    const mx = s(p => p[0]), my = s(p => p[1]), mu = s((p, q) => q[0]), mv = s((p, q) => q[1]);
    const xx = s(p => (p[0] - mx) ** 2), yy = s(p => (p[1] - my) ** 2), xy = s(p => (p[0] - mx) * (p[1] - my)), det = xx * yy - xy * xy;
    if (!(det > 1e-6)) throw new Error('Der Raumbezug dieser PDF ist unvollständig.');
    const zeile = (k, m) => { const a = s((p, q) => (p[0] - mx) * (q[k] - m)), b = s((p, q) => (p[1] - my) * (q[k] - m)); return [(a * yy - b * xy) / det, (b * xx - a * xy) / det]; };
    const [a, c] = zeile(0, mu), [b, d] = zeile(1, mv), m = [a, b, c, d, mu - a * mx - c * my, mv - b * mx - d * my];
    const cos = Math.cos(paare[0][3] * Math.PI / 180);
    return { m, rest: Math.max(...paare.map((p, i) => { const q = mal(m, p); return Math.hypot(q[0] - z[i][0], q[1] - z[i][1]) * cos; })) };
  }

  async function ausPdf(datei, merc, fortschritt, alt) {
    const bytes = new Uint8Array(await datei.arrayBuffer());
    let pdfjs;
    try { pdfjs = await import('./pdf/pdf.min.mjs'); } catch { throw new Error('Der PDF-Leser fehlt noch. Bitte die App einmal mit Netz öffnen und neu starten.'); }
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdf/pdf.worker.min.mjs', location.href).href;
    const auftrag = pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, useSystemFonts: true });
    let k;
    try {
      let doc;
      try { doc = await auftrag.promise; } catch (e) { throw new Error(e?.name === 'PasswordException' ? 'Die PDF ist mit einem Kennwort geschützt.' : 'Die PDF lässt sich nicht lesen.'); }
      const seite = await doc.getPage(1), bezug = await raumbezug(bytes, seite.ref?.num), blatt = seite.getViewport({ scale: 1 });
      const { m, rest } = passe(bezug.paare, merc), zuMerc = nach(m, kehr(blatt.transform));
      const s0 = Math.min(HOECHST, Math.sqrt(FLAECHE / (blatt.width * blatt.height))), b = bezug.box;
      k = { id: alt?.id || Date.now() + '-' + Math.random().toString(36).slice(2, 7), fassung: Date.now(), name: alt?.name || titel(datei.name), datei: datei.name, zeit: Date.now(), breite: blatt.width, hoehe: blatt.height, m: zuMerc, rest,
        ecken: [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(c => mal(blatt.transform, c)), stufen: [] };
      for (let i = 0; i < STUFEN; i++) { const s = s0 / 2 ** i; k.stufen.push({ s, nx: Math.ceil(blatt.width * s / KACHEL), ny: Math.ceil(blatt.height * s / KACHEL) }); }
      const alle = k.stufen.reduce((a, s) => a + s.nx * s.ny, 0), flaeche = document.createElement('canvas'), stift = flaeche.getContext('2d', { alpha: false });
      flaeche.width = flaeche.height = KACHEL + 2;           // je 1 Bildpunkt Überstand gegen Fugen
      let fertig = 0;
      for (let i = STUFEN - 1; i >= 0; i--) { const { s, nx, ny } = k.stufen[i]; for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
        fortschritt(fertig++, alle);
        stift.setTransform(1, 0, 0, 1, 0, 0);
        stift.fillStyle = '#fff'; stift.fillRect(0, 0, KACHEL + 2, KACHEL + 2);
        await seite.render({ canvasContext: stift, viewport: seite.getViewport({ scale: s, offsetX: 1 - x * KACHEL, offsetY: 1 - y * KACHEL }) }).promise;
        const bild = await new Promise(ok => flaeche.toBlob(ok, 'image/jpeg', 0.86));
        if (!bild) throw new Error('Das Handy hat zu wenig freien Arbeitsspeicher für diese Karte.');
        await db('kacheln', 'put', await bild.arrayBuffer(), schluessel(k, i, x, y));
      } }
      flaeche.width = flaeche.height = 0;
      await db('karten', 'put', k);
    } catch (e) {
      if (k) db('kacheln', 'delete', bereich(k)).catch(() => {});
      throw e?.name === 'QuotaExceededError' ? new Error('Der Speicher auf dem Handy reicht nicht aus.') : e;
    } finally { auftrag.destroy(); }
    if (alt) await db('kacheln', 'delete', bereich(alt)).catch(() => {});
    return k;
  }
  const titel = n => n.replace(/\.(pdf|json)$/i, '').replace(/[_]+/g, ' ').replace(/\s*(Avenza|georeferenziert)\s*/gi, ' ').trim().slice(0, 60) || 'Karte';

  // ---------- Sicherungsdatei: Karte samt Einträgen ----------
  const b64 = async b => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.readAsDataURL(new Blob([b])); });
  async function alsDatei(k, eintraege, zeichnungen) {
    const kacheln = {};
    for (let i = 0; i < k.stufen.length; i++) for (let y = 0; y < k.stufen[i].ny; y++) for (let x = 0; x < k.stufen[i].nx; x++) {
      const b = await db('kacheln', 'get', schluessel(k, i, x, y));
      if (!b) throw new Error('Die Karte ist unvollständig gespeichert.');
      kacheln[`${i}/${x}/${y}`] = await b64(b);
    }
    return new Blob([JSON.stringify({ typ: 'fe-mobil-karte', karte: k, eintraege, zeichnungen, kacheln })], { type: 'application/json' });
  }
  async function ausDatei(d) {
    const k = d?.karte, zahl = Number.isFinite;
    if (d?.typ !== 'fe-mobil-karte' || typeof k?.id !== 'string' || !/^[\w-]{1,40}$/.test(k.id) || !Array.isArray(k.m) || k.m.length !== 6 || !k.m.every(zahl) || !zahl(k.breite) || !zahl(k.hoehe) || !Array.isArray(k.ecken) || !k.ecken.flat().every(zahl) || !Array.isArray(k.stufen) || k.stufen.length > 5 || !k.stufen.every(s => zahl(s.s) && s.nx * s.ny < 200)) throw new Error('Das ist keine Kartendatei aus FE mobil.');
    const alt = await db('karten', 'get', k.id), neu = { ...k, name: String(k.name || 'Karte').slice(0, 60), fassung: Date.now() };
    try {
      for (let i = 0; i < k.stufen.length; i++) for (let y = 0; y < k.stufen[i].ny; y++) for (let x = 0; x < k.stufen[i].nx; x++) {
        const s = d.kacheln?.[`${i}/${x}/${y}`];
        if (!s) throw new Error('Die Kartendatei ist unvollständig.');
        await db('kacheln', 'put', Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer, schluessel(neu, i, x, y));
      }
      await db('karten', 'put', neu);
    } catch (e) { db('kacheln', 'delete', bereich(neu)).catch(() => {}); throw e?.name === 'QuotaExceededError' ? new Error('Der Speicher auf dem Handy reicht nicht aus.') : e; }
    if (alt) await db('kacheln', 'delete', bereich(alt)).catch(() => {});
    return neu;
  }

  // ---------- Zeichnen ----------
  const bilder = new Map();
  function bild(k, s, x, y, neu) {
    const n = schluessel(k, s, x, y);
    let b = bilder.get(n);
    if (b) { bilder.delete(n); bilder.set(n, b); return b.fertig ? b.i : null; }
    b = { i: new Image(), fertig: false };
    bilder.set(n, b);
    while (bilder.size > 30) bilder.delete(bilder.keys().next().value);
    db('kacheln', 'get', n).then(inhalt => {
      if (!inhalt) return;
      const url = URL.createObjectURL(new Blob([inhalt], { type: 'image/jpeg' }));
      b.i.onload = () => { URL.revokeObjectURL(url); b.fertig = true; neu(); };
      b.i.onerror = () => URL.revokeObjectURL(url);
      b.i.src = url;
    }).catch(() => {});
    return null;
  }
  // zuSchirm: Web-Mercator zu Bildschirm als Matrix, dpr: Gerätepunkte je Bildpunkt
  function male(stift, k, zuSchirm, dpr, breite, hoehe, neu) {
    const m = nach(zuSchirm, k.m), her = kehr(m), jePunkt = Math.hypot(m[0], m[1]) * dpr;
    const e = [[0, 0], [breite, 0], [breite, hoehe], [0, hoehe]].map(c => mal(her, c)), xs = e.map(c => c[0]), ys = e.map(c => c[1]);
    let fein = 0;
    for (let i = k.stufen.length - 1; i >= 0; i--) if (k.stufen[i].s >= jePunkt * 0.8) { fein = i; break; }
    for (let i = k.stufen.length - 1; i >= fein; i--) {
      const { s, nx, ny } = k.stufen[i], w = KACHEL / s, f = Math.min(1 / s, 0.6 / jePunkt);
      stift.save();
      stift.transform(...m);
      stift.beginPath(); stift.rect(0, 0, k.breite, k.hoehe); stift.clip();
      for (let y = Math.max(0, Math.floor(Math.min(...ys) / w)); y < ny && y * w < Math.max(...ys); y++) for (let x = Math.max(0, Math.floor(Math.min(...xs) / w)); x < nx && x * w < Math.max(...xs); x++) {
        const b = bild(k, i, x, y, neu);
        if (b) stift.drawImage(b, 1 - f * s, 1 - f * s, KACHEL + 2 * f * s, KACHEL + 2 * f * s, x * w - f, y * w - f, w + 2 * f, w + 2 * f);
      }
      stift.restore();
    }
  }
  const drehung = k => { const l = Math.hypot(k.m[0], k.m[1]); return [k.m[0] / l, k.m[1] / l]; };   // richtet die Blattkante waagerecht aus
  const blick = k => {                                // Mitte und Größe des Kartenfelds in Metern
    const xs = k.ecken.map(c => c[0]), ys = k.ecken.map(c => c[1]), l = Math.min(...xs), r = Math.max(...xs), o = Math.min(...ys), u = Math.max(...ys), m = mal(k.m, [(l + r) / 2, (o + u) / 2]);
    return { x: m[0], y: m[1], b: (r - l) * Math.hypot(k.m[0], k.m[1]), h: (u - o) * Math.hypot(k.m[2], k.m[3]) };
  };
  const enthaelt = (k, p) => { const [x, y] = mal(kehr(k.m), p); return x >= 0 && y >= 0 && x <= k.breite && y <= k.hoehe; };
  return { ausPdf, ausDatei, alsDatei, male, drehung, blick, enthaelt, alle: () => db('karten', 'getAll'), merke: k => db('karten', 'put', k), loesche: async k => { await db('karten', 'delete', k.id); await db('kacheln', 'delete', bereich(k)); } };
})();
