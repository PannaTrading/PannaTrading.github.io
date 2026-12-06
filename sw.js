/* Service worker for P.T. Consumer Products Industries.
   Caches the app shell (pages, stylesheet and logo) so the site
   loads offline after the first visit. Live data endpoints are
   not cached here. */

const CACHE_NAME = 'pt-consumer-v1';

const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.json',
  '/portfolio/',
  '/portfolio/index.html',
  '/portfolio/style.css',
  '/portfolio/logo.png',
  '/portfolio/favicon.png',
  '/portfolio/apple-touch-icon.png',
  '/portfolio/tools/',
  '/portfolio/tools/index.html',
  '/dashboard/',
  '/dashboard/index.html'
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
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  if (new URL(event.request.url).origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const network = fetch(event.request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => {
          if (event.request.mode === 'navigate') return caches.match('/');
          return cached;
        });
      return cached || network;
    })
  );
});
