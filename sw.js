/* Service worker for P.T. Consumer Products Industries.
   Caches the app shell (pages, stylesheet and logo) so the site
   loads offline after the first visit. Live data endpoints are
   not cached here. */

const CACHE_NAME = 'pt-consumer-v2';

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
  '/images/icon-192.png',
  '/images/icon-512.png',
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
        keys.filter((key) => key.startsWith('pt-consumer-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || url.search) return;
  if (!APP_SHELL.includes(url.pathname) && !url.pathname.startsWith('/images/products/')) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (event.request.mode !== 'navigate') {
      const cached = await cache.match(event.request);
      if (cached) return cached;
    }
    try {
      const response = await fetch(event.request);
      if (response.ok) await cache.put(event.request, response.clone()).catch(() => {});
      return response;
    } catch {
      return (await cache.match(event.request)) || Response.error();
    }
  })());
});
