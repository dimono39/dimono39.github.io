/*
 * БРОНЕФРОНТ — service worker.
 * После первого визита игра полностью доступна офлайн: оболочка, шрифты,
 * three.js, стили, превью и иконки лежат в кэше.
 */
const VERSION = 'bronefront-v1.0.0';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/content.js',
  './js/core.js',
  './js/input.js',
  './js/main.js',
  './js/render2d.js',
  './js/render3d.js',
  './js/audio.js',
  './vendor/three.module.min.js',
  './assets/fonts/oswald-500-cyrillic.woff2',
  './assets/fonts/oswald-500-latin.woff2',
  './assets/fonts/manrope-cyrillic.woff2',
  './assets/fonts/manrope-latin.woff2',
  './assets/fonts/ibm-plex-mono-400-cyrillic.woff2',
  './assets/fonts/ibm-plex-mono-400-latin.woff2',
  './assets/fonts/ibm-plex-mono-500-cyrillic.woff2',
  './assets/fonts/ibm-plex-mono-500-latin.woff2',
  './assets/fonts/ibm-plex-mono-600-cyrillic.woff2',
  './assets/fonts/ibm-plex-mono-600-latin.woff2',
  './assets/icons/favicon.svg',
  './assets/icons/favicon-32.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/previews/preview-2d.webp',
  './assets/previews/preview-3d.webp',
  './assets/previews/og-cover.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(CORE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION && key.startsWith('bronefront-')).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  let url;
  try { url = new URL(request.url); } catch { return; }
  if (url.origin !== self.location.origin) return;

  // Навигация: свежая версия из сети, при отсутствии сети — сохранённая оболочка.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          return (await caches.match(new URL('./index.html', self.registration.scope).href)) ||
            (await caches.match(new URL('./', self.registration.scope).href)) ||
            Response.error();
        })
    );
    return;
  }

  // Статика: сначала кэш, затем сеть с сохранением.
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      }).catch(() => Response.error());
    })
  );
});
