/* SOLWATCH service worker — app-shell cache, network-first for live APIs. */
const CACHE = 'solwatch-shell-v16';
const SHELL = ['./', './index.html', './styles.css', './app.js',
  './manifest.webmanifest', './offline.html',
  './icons/icon-192.png', './icons/icon-512.png',
  './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return; // RPC POSTs always go to network

  // Live data APIs: network-first, never serve stale chain/market data.
  const isApi = url.origin !== self.location.origin;
  if (isApi) {
    e.respondWith(fetch(e.request).catch(() =>
      new Response(JSON.stringify({ error: 'offline', message: 'SOLWATCH is offline — live on-chain data needs a connection.' }),
        { status: 503, headers: { 'Content-Type': 'application/json' } })));
    return;
  }

  // Navigations: network-first, fall back to cached shell, then offline page.
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request)
      .then((res) => { const copy = res.clone();
        caches.open(CACHE).then((c) => c.put('./index.html', copy))
          .catch((e) => console.warn('SOLWATCH shell cache update failed:', e));
        return res; })
      .catch(() => caches.match('./index.html').then((r) => r || caches.match('./offline.html'))));
    return;
  }

  // Static shell assets: cache-first, refresh in background.
  e.respondWith(caches.match(e.request).then((cached) => {
    const network = fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy))
          .catch((e) => console.warn('SOLWATCH shell cache update failed:', e)); }
      return res;
    }).catch(() => cached);
    return cached || network;
  }));
});
