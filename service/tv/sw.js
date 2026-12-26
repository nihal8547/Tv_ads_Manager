/* Keeps the TV page and its ads on the TV, so a restart without internet still plays. */
var PAGE = 'tv-page-2', MEDIA = 'tv-media-1';
var FILES = ['/tv', '/tv/tv.css', '/tv/tv.js', '/tv/onest-latin.woff2', '/brand/webbea-white.png'];

self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(PAGE).then(function (cache) { return cache.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return /^tv-/.test(k) && k !== PAGE && k !== MEDIA; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

/* One download at a time, and nothing the plan no longer needs. */
var work = Promise.resolve();
self.addEventListener('message', function (event) {
  var keep = event.data && event.data.keep;
  if (!keep) return;
  work = work.then(function () {
    return caches.open(MEDIA).then(function (cache) {
      return cache.keys().then(function (have) {
        var paths = have.map(function (r) { return new URL(r.url).pathname; });
        var chain = Promise.all(have.filter(function (r, i) { return keep.indexOf(paths[i]) < 0; }).map(function (r) { return cache.delete(r); }));
        keep.filter(function (url) { return paths.indexOf(url) < 0; }).forEach(function (url) {
          chain = chain.then(function () { return fetch(url); }).then(function (res) { if (res.status === 200) return cache.put(url, res); }).catch(function () { /* tried again later */ });
        });
        return chain;
      });
    });
  }).catch(function () { /* the TV has no room: ads play from the network */ });
  event.waitUntil(work);
});

function part(request, res) {
  var range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') || '');
  if (!range) return res;
  return res.blob().then(function (blob) {
    var start = Number(range[1]), end = Math.min(range[2] ? Number(range[2]) : blob.size - 1, blob.size - 1);
    if (start > end) return new Response('', { status: 416, headers: { 'Content-Range': 'bytes */' + blob.size } });
    return new Response(blob.slice(start, end + 1), { status: 206, headers: {
      'Content-Type': res.headers.get('Content-Type'), 'Accept-Ranges': 'bytes',
      'Content-Range': 'bytes ' + start + '-' + end + '/' + blob.size, 'Content-Length': String(end - start + 1) } });
  });
}

self.addEventListener('fetch', function (event) {
  var url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.indexOf('/media/') === 0) {
    event.respondWith(caches.open(MEDIA).then(function (c) { return c.match(url.pathname); }).then(function (hit) {
      return hit ? part(event.request, hit) : fetch(event.request);
    }));
    return;
  }
  var name = url.pathname === '/tv/' ? '/tv' : url.pathname;
  if (FILES.indexOf(name) < 0) return;
  // The newest page when the server answers in time, else the saved one.
  event.respondWith(caches.open(PAGE).then(function (cache) {
    return cache.match(name).then(function (saved) {
      var fresh = fetch(event.request).then(function (res) {
        if (res.ok) cache.put(name, res.clone());
        return res.ok || !saved ? res : saved;
      });
      if (!saved) return fresh;
      return Promise.race([fresh, new Promise(function (ok) { setTimeout(function () { ok(saved); }, 4000); })]).catch(function () { return saved; });
    });
  }));
});
