/* Mofira app-shell cache v1.7.1
 * Keep the installed app shell and previously loaded web fonts available offline.
 * Dictionary readings are persisted separately in localStorage by index.html.
 */
const CACHE_PREFIX = 'mofira-shell-';
const CACHE_NAME = `${CACHE_PREFIX}1.7.7`;
const APP_SCOPE = self.registration.scope;
const INDEX_URL = new URL('./index.html', APP_SCOPE).href;
const OPTIONAL_SHELL_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/apple-touch-icon.png'
];
const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(OPTIONAL_SHELL_URLS.map(async path => {
      const url = new URL(path, APP_SCOPE);
      try {
        const response = await fetch(new Request(url.href, { cache: 'reload' }));
        if (response.ok) await cache.put(url.href, response.clone());
      } catch (_) {
        // Optional icons/manifest should not prevent the app shell from installing.
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Cache Google Fonts after the first successful online load. The app itself
  // does not depend on the font service to function offline.
  if (FONT_HOSTS.has(url.hostname)) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok || response.type === 'opaque') {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      } catch (_) {
        return cached || Response.error();
      }
    })());
    return;
  }

  // Leave external APIs (including KanjiAPI.dev) network-only. The Kanji
  // readings are saved by the page in localStorage once downloaded.
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await caches.match(request, { ignoreSearch: true })
        || await cache.match(INDEX_URL);
      try {
        const response = await fetch(request);
        if (response.ok) {
          await cache.put(request, response.clone());
          await cache.put(INDEX_URL, response.clone());
        }
        return response;
      } catch (_) {
        return cached || new Response('Mofira belum tersimpan untuk penggunaan offline. Buka aplikasi sekali saat online.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    } catch (_) {
      return cached || Response.error();
    }
  })());
});
