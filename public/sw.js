/* The phone app: opens without internet and says so, instead of a browser error. The app
 * always shows live data, so pages are never saved. TVs have their own worker at /tv/sw.js. */
const CACHE = 'phone-2';
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/offline.html', '/icons/icon-192.png'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('phone-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.mode !== 'navigate' || url.pathname.startsWith('/tv')) return;
  event.respondWith(fetch(event.request).catch(() => caches.match('/offline.html')));
});
