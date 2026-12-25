/* СЕКТОР 17: Эхо Гелиоса — service worker (офлайн-старт и установка как приложение). */
const VERSION = "sector17-v1.0.0";
const CORE = [
  "./",
  "./index.html",
  "./css/game.css",
  "./js/main.js",
  "./js/game.js",
  "./js/core.js",
  "./js/world.js",
  "./js/art.js",
  "./js/characters.js",
  "./js/data.js",
  "./js/story.js",
  "./js/audio.js",
  "./js/title.js",
  "./js/ui.js",
  "./manifest.webmanifest",
  "./assets/favicon.svg",
  "./assets/icon-180.png",
  "./assets/icon-512.png",
  "./assets/fonts/russo-one-cyrillic.woff2",
  "./assets/fonts/russo-one-latin.woff2",
  "./assets/fonts/manrope-cyrillic.woff2",
  "./assets/fonts/manrope-latin.woff2",
  "./assets/fonts/ibm-plex-mono-400-cyrillic.woff2",
  "./assets/fonts/ibm-plex-mono-400-latin.woff2",
  "./assets/fonts/ibm-plex-mono-500-cyrillic.woff2",
  "./assets/fonts/ibm-plex-mono-500-latin.woff2",
  "./assets/fonts/ibm-plex-mono-600-cyrillic.woff2",
  "./assets/fonts/ibm-plex-mono-600-latin.woff2",
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(CORE).catch(() => {})).catch(() => {})
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .catch(() => {})
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes("/api/")) return;

  const isDoc = req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html");
  const isCode = /\.(?:js|css|webmanifest)$/.test(url.pathname) || isDoc;

  if (isCode) {
    // Свежесть важнее: сеть → кэш; в офлайне отдаём сохранённую версию.
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || (isDoc ? caches.match("./index.html") : null)))
    );
    return;
  }

  // Шрифты, иконки, скриншоты: кэш → сеть.
  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});
