'use strict';
// Hält nur die leere App offline bereit. Revierkarte, Polter und Fotos liegen getrennt in der Datenbank des Geräts.
const STAND = 'holzaufnahme-3';
const DATEIEN = ['./', 'index.html', 'app.css', 'karte.js', 'polter-rechnen.js', 'erkennung.js', 'excel.js', 'polter.js', 'manifest.webmanifest'];
self.addEventListener('install', e => e.waitUntil(caches.open(STAND).then(c => c.addAll(DATEIEN.map(d => new Request(d, { cache: 'reload' }))))));
self.addEventListener('message', e => { if (e.data === 'laden') self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('holzaufnahme-') && n !== STAND).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(STAND).then(c => c.match(e.request, { ignoreSearch: true })).then(t => t || fetch(e.request)));
});
