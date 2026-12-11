/* Dither Studio Web — Offline PWA Service Worker.
 *
 * Кэширует статическую оболочку приложения локально, чтобы повторный запуск
 * был мгновенным и студия полностью работала без подключения к интернету.
 * Строго same-origin: никаких внешних запросов, пользовательские файлы
 * никогда не покидают устройство.
 */
'use strict';

const CACHE_NAME = 'dither-studio-web-v2.6.1';
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon.svg",
  "../i18n.js",
  "./algorithms.js",
  "./app.css",
  "./app.js",
  "./audio.js",
  "./batch-model.js",
  "./blue-noise.js",
  "./cache.js",
  "./cmd-palette.js",
  "./codec.js",
  "./color-core.js",
  "./compare.js",
  "./design.css",
  "./export-plan.js",
  "./histogram.js",
  "./i18n-app.js",
  "./i18n-modules.js",
  "./i18n-studio26.js",
  "./look-lab.js",
  "./mask-brush.js",
  "./masklib.js",
  "./modules.css",
  "./motion.js",
  "./packs.js",
  "./palette-lab.js",
  "./palette-studio.js",
  "./palettes.js",
  "./pdf.js",
  "./preset-gallery.js",
  "./presets-model.js",
  "./pro.js",
  "./project-repair.js",
  "./project.js",
  "./separations.js",
  "./showcase.js",
  "./snapshots.js",
  "./start-screen.js",
  "./storage.js",
  "./studio26.css",
  "./studio26.js",
  "./thumbs.js",
  "./timeline.js",
  "./tint.js",
  "./transform.js",
  "./vector.js",
  "./webm-muxer.js",
  "./worker.js",
  "./zip.js"
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith('dither-studio-web-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (!request || request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // HTML-навигация: сначала сеть (чтобы обновления приходили сразу), при офлайне — кэш.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(request).then((hit) => hit || caches.match('./index.html')))
    );
    return;
  }

  // Статические ассеты оболочки: stale-while-revalidate (мгновенный старт + тихое обновление).
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
