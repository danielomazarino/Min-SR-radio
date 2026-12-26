/* Service worker for Min Radio PWA (static hosting, e.g. GitHub Pages).
 * Strategy:
 *  - App shell (HTML/CSS/JS/manifest/icons): network-first with cache fallback,
 *    so updates arrive promptly but the app still opens offline.
 *  - SR API/feed requests: network-only (live data); UI handles failures.
 * Uses RELATIVE paths so the app works under any base path (e.g. /repo-name/).
 */

const CACHE_NAME = 'minradio-7aaeedb7';
const SHELL_ASSETS = [
  './',
  './index.html',
  './styles.3d8e6a1c.css',
  './app.f57518fa.js',
  './src/episode-seek.mjs',
  './manifest.webmanifest',
  './icons/favicon.svg',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/p2-musik-4.png',
  './src/i18n.mjs',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('minradio-') && k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  if (event.request.method !== 'GET') return;
  // Only handle same-origin (the app's own files). SR API/feed traffic and all
  // cross-origin requests pass through untouched.
  if (url.origin !== self.location.origin) return;

  // ---- WS193 (owner, 2026-12-14): "i clicked on the pwa app icon a minute ago,
  // and it opened like attached" -- a header and nothing else.
  //
  // MEASURED cause: this handler cached WHATEVER the network returned, including
  // a 404, and it let the browser's HTTP cache answer for the shell. GitHub
  // Pages publishes a deploy's files over several minutes, and the hashed
  // bundle's name changes with every build. A client could therefore hold an
  // index.html from before the deploy (GitHub serves HTML with a ten-minute
  // max-age) that named a bundle this repository had just DELETED: the script
  // 404'd, the static header still painted, and the cached 404 kept the app
  // broken even after the file existed again.
  //
  // Two rules now:
  //   1. a navigation always asks the NETWORK for the shell, so the HTML can
  //      never be older than the bundle it names (offline still falls back);
  //   2. a response that is not ok is NEVER cached, and a cached copy is served
  //      instead when one exists -- so a bad minute heals on the next open.
  const isNavigation = event.request.mode === 'navigate';
  event.respondWith(
    fetch(event.request, isNavigation ? { cache: 'no-store' } : undefined)
      .then((res) => {
        if (!res.ok) {
          return caches.match(event.request, { cacheName: CACHE_NAME }).then((cached) => cached || res);
        }
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(event.request, copy));
        return res;
      })
      .catch(() =>
        caches.match(event.request, { cacheName: CACHE_NAME }).then((cached) => {
          if (cached) return cached;
          if (isNavigation) return caches.match('./index.html', { cacheName: CACHE_NAME });
          return Response.error();
        })
      )
  );
});
