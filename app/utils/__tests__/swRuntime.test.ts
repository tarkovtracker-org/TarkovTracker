// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
interface MockResponse {
  ok: boolean;
  status: number;
  type: string;
  body: string;
  headers: { get: (name: string) => string | null };
  clone: () => MockResponse;
}
interface HarnessOptions {
  openRejects?: boolean;
  putRejects?: boolean;
  precacheAssets?: string[];
  failUrls?: Set<string>;
  trackStorage?: boolean;
}
function makeResponse(body: string, status = 200): MockResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    type: 'basic',
    body,
    headers: { get: () => null },
    clone: () => makeResponse(body, status),
  };
}
function keyOf(req: string | { url: string }): string {
  return typeof req === 'string' ? req : req.url;
}
function cacheKeyOf(req: string | { url: string }): string {
  return new URL(keyOf(req), 'https://tarkovtracker.org').href;
}
function createMemoryCache(store: Map<string, MockResponse>) {
  return {
    match: vi.fn(async (req: string | { url: string }) => store.get(cacheKeyOf(req))),
    put: vi.fn(async (req: string | { url: string }, res: MockResponse) => {
      store.set(cacheKeyOf(req), res);
    }),
    keys: vi.fn(async () => [...store.keys()].map((url) => ({ url }))),
    delete: vi.fn(async (req: string | { url: string }) => store.delete(cacheKeyOf(req))),
  };
}
function createStaticCache(putRejects: boolean) {
  const quotaError = new Error('QuotaExceededError');
  return {
    match: vi.fn().mockResolvedValue(undefined),
    put: putRejects ? vi.fn().mockRejectedValue(quotaError) : vi.fn().mockResolvedValue(undefined),
    keys: vi.fn().mockResolvedValue([]),
    delete: vi.fn().mockResolvedValue(true),
  };
}
function createCachesMock(options: HarnessOptions, stores: Map<string, Map<string, MockResponse>>) {
  if (options.openRejects) {
    return {
      open: vi.fn().mockRejectedValue(new Error('QuotaExceededError')),
      keys: vi.fn().mockResolvedValue([]),
      delete: vi.fn().mockResolvedValue(true),
    };
  }
  const fixedCache = createStaticCache(Boolean(options.putRejects));
  return {
    open: vi.fn(async (name: string) => {
      if (!options.trackStorage) return fixedCache;
      const store = stores.get(name) ?? new Map<string, MockResponse>();
      stores.set(name, store);
      return createMemoryCache(store);
    }),
    keys: vi.fn().mockResolvedValue([]),
    delete: vi.fn().mockResolvedValue(true),
  };
}
function loadSwSource(precacheAssets?: string[]): string {
  const source = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8');
  return precacheAssets
    ? source.replace('/*__TT_SW_PRECACHE_ASSETS__*/ []', JSON.stringify(precacheAssets))
    : source;
}
function createSwHarness(options: HarnessOptions) {
  const handlers = new Map<string, (event: unknown) => void>();
  const stores = new Map<string, Map<string, MockResponse>>();
  const skipWaiting = vi.fn();
  const caches = createCachesMock(options, stores);
  const fetchMock = vi.fn(async (input: string | { url: string }) => {
    const url = keyOf(input);
    const failed = options.failUrls?.has(url);
    return makeResponse(`ok:${url}`, failed ? 500 : 200);
  });
  const selfObj = {
    location: { origin: 'https://tarkovtracker.org' },
    skipWaiting,
    clients: { claim: vi.fn().mockResolvedValue(undefined) },
    addEventListener: (name: string, cb: (event: unknown) => void) => {
      handlers.set(name, cb);
    },
  };
  runInNewContext(loadSwSource(options.precacheAssets), {
    self: selfObj,
    caches,
    fetch: fetchMock,
    URL,
    Set,
    Promise,
    Response: { error: () => ({ ok: false, status: 0, type: 'error' }) },
  });
  return { handlers, skipWaiting, fetchMock, stores };
}
async function dispatchFetch(
  handler: (event: unknown) => void,
  url: string,
  mode = 'cors'
): Promise<MockResponse> {
  let responded: Promise<MockResponse> | null = null;
  handler({
    request: { method: 'GET', url, mode },
    respondWith: (promise: Promise<MockResponse>) => {
      responded = promise;
    },
    waitUntil: vi.fn(),
  });
  if (!responded) throw new Error(`SW bypassed ${url}`);
  return await responded;
}
async function dispatchInstall(handler: (event: unknown) => void): Promise<void> {
  let promise: Promise<unknown> | null = null;
  handler({
    waitUntil: (p: Promise<unknown>) => {
      promise = p;
    },
  });
  if (!promise) throw new Error('SW install did not call waitUntil');
  await promise;
}
describe('public/sw.js runtime resilience and origin checks', () => {
  it('returns 200 network responses across strategies when cache.put throws QuotaExceededError', async () => {
    const { handlers } = createSwHarness({ putRejects: true });
    const fetchHandler = handlers.get('fetch')!;
    const asset = await dispatchFetch(fetchHandler, 'https://tarkovtracker.org/_nuxt/app.123.js');
    const media = await dispatchFetch(fetchHandler, 'https://tarkovtracker.org/img/logo.webp');
    const nav = await dispatchFetch(fetchHandler, 'https://tarkovtracker.org/tasks', 'navigate');
    expect(asset.body).toBe('ok:https://tarkovtracker.org/_nuxt/app.123.js');
    expect(media.body).toBe('ok:https://tarkovtracker.org/img/logo.webp');
    expect(nav.body).toBe('ok:https://tarkovtracker.org/tasks');
  });
  it('returns 200 network responses across strategies when caches.open rejects', async () => {
    const { handlers } = createSwHarness({ openRejects: true });
    const fetchHandler = handlers.get('fetch')!;
    const asset = await dispatchFetch(fetchHandler, 'https://tarkovtracker.org/_nuxt/app.123.js');
    const media = await dispatchFetch(fetchHandler, 'https://tarkovtracker.org/img/logo.webp');
    const nav = await dispatchFetch(fetchHandler, 'https://tarkovtracker.org/tasks', 'navigate');
    expect(asset.status).toBe(200);
    expect(media.status).toBe(200);
    expect(nav.status).toBe(200);
  });
  it('fails install when root shell or stamped entry assets fail, while tolerating optional media failures', async () => {
    const failRoot = createSwHarness({ failUrls: new Set(['/']) });
    await expect(dispatchInstall(failRoot.handlers.get('install')!)).rejects.toThrow(
      'Uncacheable precache response for /'
    );
    const okShell = createSwHarness({
      precacheAssets: ['/_nuxt/entry.css', '/_nuxt/entry.js'],
      failUrls: new Set(['/manifest.webmanifest']),
      trackStorage: true,
    });
    await expect(dispatchInstall(okShell.handlers.get('install')!)).resolves.toBeUndefined();
    expect(
      okShell.stores.get('tt-pwa-shell-__TT_SW_CACHE_VERSION__')?.has('https://tarkovtracker.org/')
    ).toBe(true);
    expect(
      okShell.stores
        .get('tt-pwa-assets-__TT_SW_CACHE_VERSION__')
        ?.has('https://tarkovtracker.org/_nuxt/entry.js')
    ).toBe(true);
  });
  it('bounds shell navigation entries while retaining the root fallback shell', async () => {
    const { handlers, stores } = createSwHarness({ trackStorage: true });
    await dispatchInstall(handlers.get('install')!);
    const shell = stores.get('tt-pwa-shell-__TT_SW_CACHE_VERSION__')!;
    const fetchHandler = handlers.get('fetch')!;
    for (let i = 0; i < 55; i++) {
      await dispatchFetch(fetchHandler, `https://tarkovtracker.org/tasks?page=${i}`, 'navigate');
    }
    expect(shell.has('https://tarkovtracker.org/')).toBe(true);
    expect(shell.size).toBe(51);
  });
  it('protects precached boot assets from runtime asset cache eviction', async () => {
    const bootAsset = '/_nuxt/entry.boot.js';
    const { handlers, stores, fetchMock } = createSwHarness({
      precacheAssets: [bootAsset],
      trackStorage: true,
    });
    await dispatchInstall(handlers.get('install')!);
    const assets = stores.get('tt-pwa-assets-__TT_SW_CACHE_VERSION__')!;
    const fetchHandler = handlers.get('fetch')!;
    for (let i = 0; i < 255; i++) {
      await dispatchFetch(fetchHandler, `https://tarkovtracker.org/_nuxt/chunk-${i}.js`);
    }
    expect(assets.has(`https://tarkovtracker.org${bootAsset}`)).toBe(true);
    expect(assets.size).toBe(251);
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    const offlineBoot = await dispatchFetch(fetchHandler, `https://tarkovtracker.org${bootAsset}`);
    expect(offlineBoot.status).toBe(200);
  });
  it('only calls skipWaiting for same-origin SKIP_WAITING messages', () => {
    const { handlers, skipWaiting } = createSwHarness({});
    const messageHandler = handlers.get('message')!;
    messageHandler({ origin: 'https://evil.example', data: { type: 'SKIP_WAITING' } });
    messageHandler({ origin: 'https://tarkovtracker.org', data: { type: 'OTHER' } });
    messageHandler({ origin: 'https://tarkovtracker.org', data: null });
    expect(skipWaiting).not.toHaveBeenCalled();
    messageHandler({ origin: 'https://tarkovtracker.org', data: { type: 'SKIP_WAITING' } });
    expect(skipWaiting).toHaveBeenCalledTimes(1);
  });
});
