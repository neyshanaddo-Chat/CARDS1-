// Keeps the phone version working with no internet: serve the saved copy, update it in the background.
const CACHE = 'deck-builder-phone';
const FILES = ['phone.html', 'phone.webmanifest', 'icon.svg', 'apes.html', 'apes-phone.webmanifest', 'apes-icon.svg', 'phone-studio.html'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
