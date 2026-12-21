/*
 * AKILAN NOTES Service Worker
 * - Build-stamped cache key (injected automatically by Vite on every deploy)
 * - Calls self.skipWaiting() on install + self.clients.claim() on activate
 * - Network-first for index.html / navigations (with offline fallback)
 * - Stale-while-revalidate for /trios.jpg, images & Google Fonts
 * - Cache-first for immutable hashed Vite JS/CSS/font bundles
 * - NEVER caches /api, Gemini OCR endpoints, or Supabase requests
 */

const CACHE_VERSION = '__BUILD_VERSION__';
const SHELL_CACHE = `inkflow-shell-${CACHE_VERSION}`;
const ASSETS_CACHE = `inkflow-assets-${CACHE_VERSION}`;
const FONTS_CACHE = `inkflow-fonts-${CACHE_VERSION}`;

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './trios.jpg',
];

function isBypassedApiRequest(url) {
  if (url.pathname.startsWith('/api/') || url.pathname === '/api') return true;
  if (url.hostname === 'generativelanguage.googleapis.com') return true;
  if (url.hostname.endsWith('.supabase.co')) return true;
  if (url.hostname.endsWith('.supabase.in')) return true;
  return false;
}

function isFontRequest(url) {
  return (
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  );
}

function isImmutableHashedAsset(url) {
  // Vite emits content-hashed JS/CSS/font files inside /assets/
  return url.pathname.includes('/assets/');
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  const validCaches = new Set([SHELL_CACHE, ASSETS_CACHE, FONTS_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('inkflow-') && !validCaches.has(key))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim())
      .then(async () => {
        const clientList = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        for (const client of clientList) {
          client.postMessage({ type: 'SW_UPDATED', version: CACHE_VERSION });
        }
      }),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Never cache /api, Gemini OCR, or Supabase calls
  if (isBypassedApiRequest(url)) {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(
            JSON.stringify({
              error: 'You are offline. Cloud sync and AI OCR require an internet connection.',
            }),
            {
              status: 503,
              headers: { 'Content-Type': 'application/json' },
            },
          ),
      ),
    );
    return;
  }

  // Google Fonts (handwriting styles + Noto Sans Tamil): stale-while-revalidate
  if (isFontRequest(url)) {
    event.respondWith(
      caches.open(FONTS_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && (response.ok || response.type === 'opaque')) {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkPromise;
      }),
    );
    return;
  }

  // HTML Navigation & index.html: Network-first (no-store) so new Vercel deploys load immediately
  if (request.mode === 'navigate' || url.pathname.endsWith('/index.html')) {
    event.respondWith(
      fetch(new Request(request.url, { cache: 'no-store', credentials: 'same-origin' }))
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match('./index.html');
          return cached || (await caches.match('./'));
        }),
    );
    return;
  }

  // Never cache sw.js or manifest in the assets cache
  if (url.origin === self.location.origin && url.pathname.endsWith('/sw.js')) {
    event.respondWith(fetch(new Request(request.url, { cache: 'no-store' })));
    return;
  }

  // Same-origin static assets:
  // - Hashed /assets/* bundles: cache-first (old versions purged on activate)
  // - Images (including /trios.jpg), icons, manifest: stale-while-revalidate
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.open(ASSETS_CACHE).then(async (cache) => {
        const cached = await cache.match(request);

        if (isImmutableHashedAsset(url) && cached) {
          return cached;
        }

        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => cached);

        return cached || networkFetch;
      }),
    );
  }
});
