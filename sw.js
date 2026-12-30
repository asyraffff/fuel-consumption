// Fuel Log service worker: makes the app open offline and keeps the receipt reader cached.
const VERSION = 'fuellog-v22';
const SHELL = ['./', './index.html', './css/app.css', './js/theme.js', './js/core.js', './js/i18n.js', './js/app.js', './stations.json', './manifest.webmanifest', './icons/icon.svg', './icons/icon-192-v2.png', './icons/icon-512-v2.png'];
const CDN = ['cdn.jsdelivr.net', 'unpkg.com', 'tessdata.projectnaptha.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // App files: use the network when online (so updates arrive), fall back to cache offline.
  // 'no-cache' checks with the server every time, so after an update the page, app.js and app.css all arrive together
  // instead of some coming from the browser's cache. (Page loads keep redirect: 'manual' so the browser follows redirects itself.)
  if (url.origin === location.origin) {
    const fresh = req.mode === 'navigate' ? new Request(req.url, { cache: 'no-cache', redirect: 'manual', credentials: 'same-origin' })
      : new Request(req, { cache: 'no-cache' });
    e.respondWith(fetch(fresh).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
    return;
  }

  // Receipt reader (version-pinned CDN files): cache first, they never change.
  // Only exact-version paths are cached, so a cached copy is always the version the page asked for.
  // The main script is also checked against its hash (index.html), so a tampered cached copy wouldn't run.
  if (CDN.includes(url.hostname) && (url.hostname === 'tessdata.projectnaptha.com' || /@v?\d+\.\d+\.\d+\//.test(url.pathname))) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    })));
  }
});
