/* BuyNex BD — Network-First PWA Service Worker (v10) */
const CACHE_NAME = 'buynex-bd-v10';
const CORE_SHELL = [
  '/',
  '/index.html',
  '/shop.html',
  '/cart.html',
  '/track.html',
  '/manifest.json',
  '/css/tokens.css?v=10',
  '/css/base.css?v=10',
  '/css/layout.css?v=10',
  '/css/components.css?v=10',
  '/css/v4-upgrades.css?v=10',
  '/assets/images/brand/logo.png?v=10',
  '/assets/images/brand/favicon.png?v=10'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_SHELL).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/tools/') || url.pathname.startsWith('/scripts/')) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('/index.html')))
  );
});
