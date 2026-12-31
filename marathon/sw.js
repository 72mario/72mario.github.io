'use strict';
// Hält nur die leere App offline bereit. Eingaben liegen getrennt im Speicher des Geräts, Karten werden nicht gespeichert.
const STAND = 'marathon-1';
const DATEIEN = ['./', 'index.html', 'app.css', 'leaflet.css', 'leaflet.js', 'plan.js', 'gesundheit.js', 'strecken.js', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(STAND).then(c => c.addAll(DATEIEN.map(d => new Request(d, { cache: 'reload' }))))));
self.addEventListener('message', e => { if (e.data === 'laden') self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('marathon-') && n !== STAND).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(STAND).then(c => c.match(e.request, { ignoreSearch: true })).then(t => t || fetch(e.request)));
});
