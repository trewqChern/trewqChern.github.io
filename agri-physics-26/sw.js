const CACHE_NAME = 'agri-phy-26-v11';
const PRECACHE = [
  './',
  './index.html',
  './styles.css?v=11',
  './app.js?v=11',
  './manifest.json',
  './data/learn.json?v=11',
  './data/pyq.json',
  './data/drills.json',
  './data/srs.json'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.includes('workers.dev') || url.pathname.startsWith('/sync/') || url.pathname.startsWith('/ai/')) {
    return;
  }
  const isSameOrigin = url.origin === self.location.origin;
  const isHtml = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/');

  // Network-first for all same-origin files (HTML, JS, CSS, JSON) so updates appear immediately online
  if (isSameOrigin || isHtml) {
    e.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || (isHtml ? caches.match('./index.html') : undefined)))
    );
    return;
  }

  // Cache-first for CDN assets (KaTeX, Google Fonts)
  e.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok && (url.hostname.includes('jsdelivr') || url.hostname.includes('gstatic') || url.hostname.includes('googleapis'))) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      });
    })
  );
});
