'use strict';
// Hält nur die leere App offline bereit. Revierdaten und Notizen liegen getrennt in der Datenbank des Geräts.
const STAND = 'fe-mobil-6';
const DATEIEN = ['./', 'index.html', 'app.css', 'app.js', 'karten.js', 'pdf/pdf.min.mjs', 'pdf/pdf.worker.min.mjs', 'beispiel.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(STAND).then(c => c.addAll(DATEIEN.map(d => new Request(d, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('fe-mobil-') && n !== STAND).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(t => t || fetch(e.request)));
});
