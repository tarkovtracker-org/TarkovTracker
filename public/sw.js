const CACHE_VERSION = '__TT_SW_CACHE_VERSION__';
const CACHE_PREFIX = 'tt-pwa-';
const SHELL_CACHE = `${CACHE_PREFIX}shell-${CACHE_VERSION}`;
const ASSET_CACHE_PREFIX = `${CACHE_PREFIX}assets-`;
const ASSET_CACHE = `${ASSET_CACHE_PREFIX}${CACHE_VERSION}`;
const MEDIA_CACHE = `${CACHE_PREFIX}media-${CACHE_VERSION}`;
const META_CACHE = `${CACHE_PREFIX}meta`;
const CLIENTS_META_URL = '/__tt_sw_clients__.json';
let registryQueue = Promise.resolve();
const PRECACHE_ASSETS = /*__TT_SW_PRECACHE_ASSETS__*/ [];
const PRECACHE_ASSET_SET = new Set(PRECACHE_ASSETS);
const OPTIONAL_PRECACHE_URLS = ['/manifest.webmanifest', '/icons/icon-192.png'];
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
const MAX_SHELL_ENTRIES = 50;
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
async function matchCache(cacheName, request) {
  try {
    const cache = await caches.open(cacheName);
    return await cache.match(request);
  } catch {
    return undefined;
  }
}
function pathnameOf(key) {
  const rawUrl = typeof key === 'string' ? key : key.url;
  return new URL(rawUrl, self.location.origin).pathname;
}
function isEvictableKey(cacheName, key) {
  const pathname = pathnameOf(key);
  if (cacheName === SHELL_CACHE) return pathname !== '/';
  if (cacheName === ASSET_CACHE) return !PRECACHE_ASSET_SET.has(pathname);
  return true;
}
async function trimCache(cacheName, maxEntries) {
  if (!maxEntries) return;
  try {
    const cache = await caches.open(cacheName);
    const keys = (await cache.keys()).filter((key) => isEvictableKey(cacheName, key));
    const excess = keys.length - maxEntries;
    for (let i = 0; i < excess; i++) {
      await cache.delete(keys[i]);
    }
  } catch {
    // Best-effort cache pruning.
  }
}
async function putBounded(cacheName, request, response, maxEntries) {
  if (!isCacheable(response)) return;
  try {
    const cache = await caches.open(cacheName);
    await cache.put(request, response.clone());
  } catch {
    return;
  }
  await trimCache(cacheName, maxEntries);
}
async function findCachedMatch(keys, request) {
  for (const key of keys) {
    const hit = await matchCache(key, request);
    if (hit) return hit;
  }
  return undefined;
}
function isOldAssetCache(key) {
  return key.startsWith(ASSET_CACHE_PREFIX) && key !== ASSET_CACHE;
}
async function matchLegacyAssetCache(request) {
  try {
    const keys = (await caches.keys()).filter(isOldAssetCache);
    const hit = await findCachedMatch(keys, request);
    if (hit) await putBounded(ASSET_CACHE, request, hit, MAX_ASSET_ENTRIES);
    return hit;
  } catch {
    return undefined;
  }
}
async function handleCacheFirst(request) {
  const cached = (await matchCache(ASSET_CACHE, request)) || (await matchLegacyAssetCache(request));
  if (cached) return cached;
  try {
    const response = await fetch(request);
    await putBounded(ASSET_CACHE, request, response, MAX_ASSET_ENTRIES);
    return response;
  } catch {
    return Response.error();
  }
}
async function handleStaleWhileRevalidate(request, event) {
  const cached = await matchCache(MEDIA_CACHE, request);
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
async function matchFallbackNavigation(request) {
  const direct = await matchCache(SHELL_CACHE, request);
  if (direct) return direct;
  return (await matchCache(SHELL_CACHE, '/')) || Response.error();
}
async function handleNavigation(request) {
  try {
    const response = await fetch(request);
    await putBounded(SHELL_CACHE, request, response, MAX_SHELL_ENTRIES);
    return response;
  } catch {
    return matchFallbackNavigation(request);
  }
}
async function precacheRequired(cache, url) {
  const response = await fetch(url, { cache: 'reload' });
  if (!isCacheable(response)) {
    throw new Error(`Uncacheable precache response for ${url}`);
  }
  await cache.put(url, response);
}
async function precacheOptional(cache, url) {
  try {
    const response = await fetch(url, { cache: 'reload' });
    if (isCacheable(response)) await cache.put(url, response);
  } catch {
    // Optional asset precaching is best-effort.
  }
}
async function precacheRequiredCaches() {
  const [shellCache, assetCache] = await Promise.all([
    caches.open(SHELL_CACHE),
    caches.open(ASSET_CACHE),
  ]);
  await precacheRequired(shellCache, '/');
  await Promise.all(PRECACHE_ASSETS.map((url) => precacheRequired(assetCache, url)));
}
async function precacheOptionalMedia() {
  try {
    const mediaCache = await caches.open(MEDIA_CACHE);
    await Promise.all(OPTIONAL_PRECACHE_URLS.map((url) => precacheOptional(mediaCache, url)));
  } catch {
    // Optional media precaching is best-effort.
  }
}
async function precacheShell() {
  await setPendingVersion(true);
  try {
    await precacheRequiredCaches();
    await precacheOptionalMedia();
  } catch (error) {
    await setPendingVersion(false);
    throw error;
  }
}
function runRegistryTask(task) {
  const next = registryQueue.then(task, task);
  registryQueue = next.catch(() => undefined);
  return next;
}
function isPlainObject(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}
function normalizeRegistry(value) {
  if (!isPlainObject(value)) return { clients: {}, pending: {} };
  return {
    clients: isPlainObject(value.clients) ? value.clients : {},
    pending: isPlainObject(value.pending) ? value.pending : {},
  };
}
async function readClientRegistry() {
  try {
    const cache = await caches.open(META_CACHE);
    const res = await cache.match(CLIENTS_META_URL);
    if (!res) return normalizeRegistry(null);
    return normalizeRegistry(await res.json());
  } catch {
    return normalizeRegistry(null);
  }
}
async function writeClientRegistry(registry) {
  try {
    const cache = await caches.open(META_CACHE);
    const body = JSON.stringify(registry);
    await cache.put(
      CLIENTS_META_URL,
      new Response(body, { headers: { 'content-type': 'application/json' } })
    );
  } catch {
    // Best-effort client version persistence.
  }
}
async function mutatePendingRegistry(present) {
  const registry = await readClientRegistry();
  if (present) registry.pending[CACHE_VERSION] = true;
  else delete registry.pending[CACHE_VERSION];
  await writeClientRegistry(registry);
}
function setPendingVersion(present) {
  return runRegistryTask(() => mutatePendingRegistry(present));
}
async function listWindowClientIds(closedId) {
  try {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    return clients.map((client) => client.id).filter((id) => Boolean(id) && id !== closedId);
  } catch {
    return [];
  }
}
function validClientVersion(value) {
  return typeof value === 'string' && value ? value : null;
}
function pruneClientRegistry(registry, liveIds) {
  const next = {};
  for (const id of liveIds) {
    const version = validClientVersion(registry[id]);
    if (version) next[id] = version;
  }
  const activeVersions = new Set(Object.values(next));
  const hasUntrackedClients = liveIds.some((id) => !next[id]);
  return { next, activeVersions, hasUntrackedClients };
}
function hasOtherPendingWorker() {
  const reg = self.registration;
  return !reg || Boolean(reg.installing || reg.waiting);
}
function prunePendingVersions(pending, dropSelf) {
  if (!hasOtherPendingWorker()) return {};
  const next = { ...pending };
  if (dropSelf) delete next[CACHE_VERSION];
  return next;
}
function addPendingCaches(keep, pending) {
  for (const version of Object.keys(pending)) {
    keep.add(`${CACHE_PREFIX}shell-${version}`);
    keep.add(`${ASSET_CACHE_PREFIX}${version}`);
    keep.add(`${CACHE_PREFIX}media-${version}`);
  }
}
function addFallbackAssetCache(keep, keys, hasUntrackedClients) {
  if (!hasUntrackedClients) return;
  const oldAssets = keys.filter((key) => isOldAssetCache(key) && !keep.has(key));
  if (oldAssets.length > 0) keep.add(oldAssets[oldAssets.length - 1]);
}
function buildKeepSet(keys, activeVersions, pending, hasUntrackedClients) {
  const keep = new Set([SHELL_CACHE, ASSET_CACHE, MEDIA_CACHE, META_CACHE]);
  for (const version of activeVersions) keep.add(`${ASSET_CACHE_PREFIX}${version}`);
  addPendingCaches(keep, pending);
  addFallbackAssetCache(keep, keys, hasUntrackedClients);
  return keep;
}
function shouldDeleteCache(key, keep, assetsOnly) {
  if (!key.startsWith(CACHE_PREFIX) || keep.has(key)) return false;
  return assetsOnly ? isOldAssetCache(key) : true;
}
function selectObsoleteCaches(keys, activeVersions, pending, hasUntrackedClients, assetsOnly) {
  const keep = buildKeepSet(keys, activeVersions, pending, hasUntrackedClients);
  return keys.filter((key) => shouldDeleteCache(key, keep, assetsOnly));
}
async function syncClientRegistry(updateFn, options) {
  try {
    const [registry, liveIds, keys] = await Promise.all([
      readClientRegistry(),
      listWindowClientIds(options.closedId),
      caches.keys(),
    ]);
    if (updateFn) updateFn(registry.clients);
    const { next, activeVersions, hasUntrackedClients } = pruneClientRegistry(
      registry.clients,
      liveIds
    );
    const pending = prunePendingVersions(registry.pending, options.dropSelf);
    await writeClientRegistry({ clients: next, pending });
    const obsolete = selectObsoleteCaches(
      keys,
      activeVersions,
      pending,
      hasUntrackedClients,
      options.assetsOnly
    );
    await Promise.all(obsolete.map((key) => caches.delete(key).catch(() => false)));
  } catch {
    // Best-effort cleanup during lifecycle transitions.
  }
}
async function cleanupOldCaches() {
  await runRegistryTask(() =>
    syncClientRegistry(null, { closedId: null, assetsOnly: false, dropSelf: true })
  );
  await self.clients.claim();
}
function isSkipWaitingPayload(data) {
  return Boolean(data && data.type === 'SKIP_WAITING');
}
function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0;
}
function activeClientVersion(data) {
  if (data?.type !== 'CLIENT_ACTIVE') return null;
  return isNonEmptyString(data.version) ? data.version : null;
}
function clientMessageId(event) {
  const id = event.source && event.source.id;
  return isNonEmptyString(id) ? id : null;
}
function dispatchClientLifecycle(event, id) {
  const version = activeClientVersion(event.data);
  if (version) {
    event.waitUntil(
      runRegistryTask(() =>
        syncClientRegistry(
          (clients) => {
            clients[id] = version;
          },
          { closedId: null, assetsOnly: true, dropSelf: false }
        )
      )
    );
    return;
  }
  if (event.data?.type === 'CLIENT_CLOSED') {
    event.waitUntil(
      runRegistryTask(() =>
        syncClientRegistry(
          (clients) => {
            delete clients[id];
          },
          { closedId: id, assetsOnly: true, dropSelf: false }
        )
      )
    );
  }
}
function handleSameOriginMessage(event) {
  if (isSkipWaitingPayload(event.data)) {
    self.skipWaiting();
    return;
  }
  const id = clientMessageId(event);
  if (id) dispatchClientLifecycle(event, id);
}
self.addEventListener('install', (event) => {
  event.waitUntil(precacheShell());
});
self.addEventListener('activate', (event) => {
  event.waitUntil(cleanupOldCaches());
});
self.addEventListener('message', (event) => {
  if (event.origin !== self.location.origin) return;
  handleSameOriginMessage(event);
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
