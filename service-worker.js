/* Service worker MOTO ROAD — cache du shell + tuiles en réseau d'abord */
'use strict';

const SHELL_CACHE = 'mototrip-shell-v4';
const TILE_CACHE = 'mototrip-tiles-v4';
const TILE_LIMIT = 400;

const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/css/style.css',
  './assets/js/api.js',
  './assets/js/demo.js',
  './assets/js/app.js',
  './assets/js/history.js',
  './assets/vendor/leaflet/leaflet.css',
  './assets/vendor/leaflet/leaflet.js',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== SHELL_CACHE && k !== TILE_CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  if (event.request.method !== 'GET') return;

  // API : toujours le réseau (données privées et temps réel)
  if (url.pathname.includes('/api/')) return;

  // Tuiles de carte : réseau d'abord, repli cache
  if (/basemaps\.cartocdn\.com|openstreetmap\.org/.test(url.hostname)) {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          const clone = res.clone();
          caches.open(TILE_CACHE).then((cache) => {
            cache.put(event.request, clone);
            trimCache(TILE_CACHE, TILE_LIMIT);
          });
          return res;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  // Navigation (index.html) : réseau d'abord pour livrer les mises à jour
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          const clone = res.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(event.request, clone));
          return res;
        })
        .catch(() => caches.match(event.request).then((hit) => hit || caches.match('./index.html')))
    );
    return;
  }

  // Autres ressources du shell : cache d'abord, mise à jour en arrière-plan
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const network = fetch(event.request)
        .then((res) => {
          if (res.ok && url.origin === self.location.origin) {
            const clone = res.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(event.request, clone));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});

async function trimCache(name, limit) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  if (keys.length > limit) {
    await cache.delete(keys[0]);
  }
}
