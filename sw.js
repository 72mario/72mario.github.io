'use strict';
// Hält nur die leere App offline bereit. Revierdaten, Karten und Notizen liegen getrennt in der Datenbank des Geräts.
const NUMMER = '6.2', STAND = 'fe-mobil-' + NUMMER;
const DATEIEN = ['./', 'index.html', 'app.css', 'app.js', 'karten.js', 'beispiel.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
// Die Nummer in der Adresse umgeht Zwischenspeicher. Liefert der Server noch eine alte app.js, bricht die Einrichtung ab und läuft beim nächsten Öffnen neu.
async function hole(c, d) {
  const a = await fetch(`${d}?f=${NUMMER}`, { cache: 'reload' });
  if (!a.ok) throw new Error(d);
  if (d === 'app.js' && !(await a.clone().text()).includes(`const FASSUNG = '${NUMMER} `)) throw new Error('alte Fassung');
  await c.put(d, a);
}
self.addEventListener('install', e => e.waitUntil(caches.open(STAND).then(c => Promise.all(DATEIEN.map(d => hole(c, d)))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil((async () => {
  const alte = (await caches.keys()).filter(n => n.startsWith('fe-mobil-') && n !== STAND);
  await Promise.all(alte.map(n => caches.delete(n)));
  await self.clients.claim();
  // Von einer Fassung bis 6.1 kommend: offene App gleich neu laden
  if (alte.some(n => ['fe-mobil-5', 'fe-mobil-6', 'fe-mobil-6.1'].includes(n))) for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url).catch(() => {});
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(STAND), t = await c.match(e.request, { ignoreSearch: true });
    if (t) return t;
    const a = await fetch(e.request);
    if (a.ok && u.pathname.includes('/pdf/')) await c.put(u.pathname, a.clone()).catch(() => {});   // PDF-Leser beim ersten Abruf behalten
    return a;
  })());
});
