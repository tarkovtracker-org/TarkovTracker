const CACHE_VERSION = '__TT_SW_CACHE_VERSION__';
const CACHE_PREFIX = 'tt-pwa-';
const SHELL_CACHE = `${CACHE_PREFIX}shell-${CACHE_VERSION}`;
const ASSET_CACHE = `${CACHE_PREFIX}assets-${CACHE_VERSION}`;
const MEDIA_CACHE = `${CACHE_PREFIX}media-${CACHE_VERSION}`;
const PRECACHE_URLS = ['/', '/manifest.webmanifest', '/icons/icon-192.png'];
const EXCLUDED_PREFIXES = [
  '/api/',
  '/auth/',
  '/oauth/',
  '/overlay/',
  '/profile/',
  '/@',
  '/_internal/',
  '/stash-scan/',
  '/raid-server/',
  '/sw.js',
];
const MEDIA_PREFIXES = ['/img/', '/icons/'];
const MEDIA_EXACT = new Set(['/favicon.ico', '/apple-touch-icon.png', '/manifest.webmanifest']);
const MAX_ASSET_ENTRIES = 250;
const MAX_MEDIA_ENTRIES = 150;
function isExcludedPath(pathname) {
  return EXCLUDED_PREFIXES.some((prefix) =>
    prefix === '/sw.js' ? pathname === prefix : pathname.startsWith(prefix)
  );
}
function isMediaPath(pathname) {
  return MEDIA_EXACT.has(pathname) || MEDIA_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}
function parseSameOrigin(request) {
  try {
    const parsed = new URL(request.url);
    return parsed.origin === self.location.origin ? parsed : null;
  } catch {
    return null;
  }
}
function isBypassedRequest(request, parsed) {
  return [
    isExcludedPath(parsed.pathname),
    request.mode === 'navigate' && parsed.searchParams.has('_tt_retry'),
  ].some(Boolean);
}
function classifyAsset(pathname) {
  if (pathname.startsWith('/_nuxt/')) return 'cache-first';
  if (isMediaPath(pathname)) return 'stale-while-revalidate';
  return null;
}
function classifySameOrigin(request, parsed) {
  if (isBypassedRequest(request, parsed)) return 'bypass';
  const asset = classifyAsset(parsed.pathname);
  if (asset) return asset;
  return request.mode === 'navigate' ? 'network-first' : 'bypass';
}
function classifyRequest(request) {
  if (request.method !== 'GET') return 'bypass';
  const parsed = parseSameOrigin(request);
  return parsed ? classifySameOrigin(request, parsed) : 'bypass';
}
function isBasicOkResponse(response) {
  return [
    Boolean(response),
    response?.ok,
    response?.status === 200,
    response?.type === 'basic',
  ].every(Boolean);
}
function isCacheable(response) {
  if (!isBasicOkResponse(response)) return false;
  const cacheControl = (response.headers.get('cache-control') || '').toLowerCase();
  return !cacheControl.includes('no-store');
}
async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  const excess = keys.length - maxEntries;
  for (let i = 0; i < excess; i++) {
    await cache.delete(keys[i]);
  }
}
async function putBounded(cacheName, request, response, maxEntries) {
  if (!isCacheable(response)) return;
  const cache = await caches.open(cacheName);
  await cache.put(request, response.clone());
  if (maxEntries) await trimCache(cacheName, maxEntries);
}
async function handleCacheFirst(request) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  await putBounded(ASSET_CACHE, request, response, MAX_ASSET_ENTRIES);
  return response;
}
async function handleStaleWhileRevalidate(request, event) {
  const cache = await caches.open(MEDIA_CACHE);
  const cached = await cache.match(request);
  const refresh = fetch(request)
    .then(async (response) => {
      await putBounded(MEDIA_CACHE, request, response, MAX_MEDIA_ENTRIES);
      return response;
    })
    .catch(() => null);
  if (cached) {
    event.waitUntil(refresh);
    return cached;
  }
  return (await refresh) || Response.error();
}
async function handleNavigation(request) {
  try {
    const response = await fetch(request);
    await putBounded(SHELL_CACHE, request, response);
    return response;
  } catch {
    const cache = await caches.open(SHELL_CACHE);
    const cached = (await cache.match(request)) || (await cache.match('/'));
    return cached || Response.error();
  }
}
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      Promise.all(
        PRECACHE_URLS.map((url) =>
          fetch(url, { cache: 'reload' })
            .then((response) => (isCacheable(response) ? cache.put(url, response) : null))
            .catch(() => null)
        )
      )
    )
  );
});
self.addEventListener('activate', (event) => {
  const keep = new Set([SHELL_CACHE, ASSET_CACHE, MEDIA_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && !keep.has(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
self.addEventListener('fetch', (event) => {
  const strategy = classifyRequest(event.request);
  if (strategy === 'bypass') return;
  if (strategy === 'cache-first') {
    event.respondWith(handleCacheFirst(event.request));
    return;
  }
  if (strategy === 'stale-while-revalidate') {
    event.respondWith(handleStaleWhileRevalidate(event.request, event));
    return;
  }
  event.respondWith(handleNavigation(event.request));
});
