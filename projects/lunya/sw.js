/* Луня — звёздный прыжок: офлайн-кеш и установка как приложение. */
const CACHE_NAME = 'lunya-pwa-v2';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './js/gl.js',
  './js/audio.js',
  './js/game.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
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

  /* Страницы: сначала сеть (свежая версия), офлайн — кеш. */
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        fetch(req).then((res) => {
          if (res && res.ok) cache.put('./index.html', res.clone());
          return res;
        }).catch(() => cache.match('./index.html').then((cached) => cached || Response.error()))
      )
    );
    return;
  }

  /* Ресурсы: кеш + фоновое обновление (SW остаётся жив, пока идёт fetch). */
  const cachePromise = caches.open(CACHE_NAME);
  const cachedPromise = cachePromise.then((cache) => cache.match(req));
  event.waitUntil(cachedPromise.then((cached) => {
    if (!cached) return;
    return cachePromise.then((cache) =>
      fetch(req).then((res) => {
        if (res && res.ok) return cache.put(req, res.clone());
      }).catch(() => null)
    );
  }));
  event.respondWith(cachedPromise.then((cached) => {
    if (cached) return cached;
    return fetch(req).then((res) => {
      if (res && res.ok) cachePromise.then((cache) => cache.put(req, res.clone())).catch(() => null);
      return res;
    }).catch(() => Response.error());
  }));
});
