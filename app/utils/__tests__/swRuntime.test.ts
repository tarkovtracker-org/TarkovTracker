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
class SandboxResponse {
  ok = true;
  status = 200;
  type = 'basic';
  body: string;
  headers = { get: () => null };
  constructor(body: string) {
    this.body = body;
  }
  async json() {
    return JSON.parse(this.body);
  }
  async text() {
    return this.body;
  }
  clone() {
    return new SandboxResponse(this.body);
  }
  static error() {
    return { ok: false, status: 0, type: 'error' };
  }
}
interface HarnessOptions {
  openRejects?: boolean;
  putRejects?: boolean;
  precacheAssets?: string[];
  failUrls?: Set<string>;
  trackStorage?: boolean;
  windowClients?: Array<{ id: string }>;
  cacheVersion?: string;
  stores?: Map<string, Map<string, MockResponse>>;
  registration?: { installing?: unknown; waiting?: unknown };
  clientsMatchAllRejects?: boolean;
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
function createMemoryCaches(stores: Map<string, Map<string, MockResponse>>) {
  return {
    open: vi.fn(async (name: string) => {
      const store = stores.get(name) ?? new Map<string, MockResponse>();
      stores.set(name, store);
      return createMemoryCache(store);
    }),
    keys: vi.fn(async () => [...stores.keys()]),
    delete: vi.fn(async (name: string) => stores.delete(name)),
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
  if (options.trackStorage) return createMemoryCaches(stores);
  const fixedCache = createStaticCache(Boolean(options.putRejects));
  return {
    open: vi.fn().mockResolvedValue(fixedCache),
    keys: vi.fn().mockResolvedValue([]),
    delete: vi.fn().mockResolvedValue(true),
  };
}
function loadSwSource(precacheAssets?: string[], cacheVersion?: string): string {
  let source = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8');
  if (cacheVersion) source = source.replaceAll('__TT_SW_CACHE_VERSION__', cacheVersion);
  return precacheAssets
    ? source.replace('/*__TT_SW_PRECACHE_ASSETS__*/ []', JSON.stringify(precacheAssets))
    : source;
}
function createSwHarness(options: HarnessOptions) {
  const handlers = new Map<string, (event: unknown) => void>();
  const stores = options.stores ?? new Map<string, Map<string, MockResponse>>();
  const windowClients = [...(options.windowClients ?? [])];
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
    registration: options.registration ?? { installing: null, waiting: null },
    clients: {
      claim: vi.fn().mockResolvedValue(undefined),
      matchAll: options.clientsMatchAllRejects
        ? vi.fn().mockRejectedValue(new Error('clients unavailable'))
        : vi.fn().mockImplementation(async () => [...windowClients]),
    },
    addEventListener: (name: string, cb: (event: unknown) => void) => {
      handlers.set(name, cb);
    },
  };
  runInNewContext(loadSwSource(options.precacheAssets, options.cacheVersion), {
    self: selfObj,
    caches,
    fetch: fetchMock,
    URL,
    Set,
    Map,
    Promise,
    Object,
    encodeURIComponent,
    decodeURIComponent,
    Response: SandboxResponse,
  });
  return { handlers, skipWaiting, fetchMock, stores, windowClients };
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
async function dispatchLifecycle(handler: (event: unknown) => void, name: string): Promise<void> {
  let promise: Promise<unknown> | null = null;
  handler({
    waitUntil: (p: Promise<unknown>) => {
      promise = p;
    },
  });
  if (!promise) throw new Error(`SW ${name} did not call waitUntil`);
  await promise;
}
async function dispatchMessage(
  handler: (event: unknown) => void,
  options: { origin?: string; data: unknown; sourceId?: string }
): Promise<void> {
  const pending: Promise<unknown>[] = [];
  handler({
    origin: options.origin ?? 'https://tarkovtracker.org',
    data: options.data,
    source: options.sourceId ? { id: options.sourceId } : undefined,
    waitUntil: (p: Promise<unknown>) => {
      pending.push(p);
    },
  });
  await Promise.all(pending);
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
    await expect(dispatchLifecycle(failRoot.handlers.get('install')!, 'install')).rejects.toThrow(
      'Uncacheable precache response for /'
    );
    const failEntryAsset = createSwHarness({
      precacheAssets: ['/_nuxt/entry.css', '/_nuxt/entry.js'],
      failUrls: new Set(['/_nuxt/entry.js']),
    });
    await expect(
      dispatchLifecycle(failEntryAsset.handlers.get('install')!, 'install')
    ).rejects.toThrow('Uncacheable precache response for /_nuxt/entry.js');
    const okShell = createSwHarness({
      precacheAssets: ['/_nuxt/entry.css', '/_nuxt/entry.js'],
      failUrls: new Set(['/manifest.webmanifest']),
      trackStorage: true,
    });
    await expect(
      dispatchLifecycle(okShell.handlers.get('install')!, 'install')
    ).resolves.toBeUndefined();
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
    await dispatchLifecycle(handlers.get('install')!, 'install');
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
    await dispatchLifecycle(handlers.get('install')!, 'install');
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
  it('retains prior asset caches for live client versions, promotes hits, and cleans up after upgrade or close', async () => {
    const stores = new Map<string, Map<string, MockResponse>>([
      ['tt-pwa-shell-v1', new Map()],
      [
        'tt-pwa-assets-v0',
        new Map([['https://tarkovtracker.org/_nuxt/old-v0.js', makeResponse('v0-chunk')]]),
      ],
      [
        'tt-pwa-assets-v1',
        new Map([['https://tarkovtracker.org/_nuxt/old-v1.js', makeResponse('v1-chunk')]]),
      ],
      ['tt-pwa-assets-v2', new Map()],
    ]);
    const worker = createSwHarness({
      trackStorage: true,
      cacheVersion: 'v2',
      windowClients: [{ id: 'tab-0' }, { id: 'tab-1' }],
      stores,
    });
    await dispatchMessage(worker.handlers.get('message')!, {
      data: { type: 'CLIENT_ACTIVE', version: 'v0' },
      sourceId: 'tab-0',
    });
    await dispatchMessage(worker.handlers.get('message')!, {
      data: { type: 'CLIENT_ACTIVE', version: 'v1' },
      sourceId: 'tab-1',
    });
    await dispatchLifecycle(worker.handlers.get('activate')!, 'activate');
    expect(stores.has('tt-pwa-shell-v1')).toBe(false);
    expect(stores.has('tt-pwa-assets-v0')).toBe(true);
    expect(stores.has('tt-pwa-assets-v1')).toBe(true);
    worker.fetchMock.mockRejectedValueOnce(new Error('offline'));
    const hit = await dispatchFetch(
      worker.handlers.get('fetch')!,
      'https://tarkovtracker.org/_nuxt/old-v0.js'
    );
    expect(hit.status).toBe(200);
    expect(hit.body).toBe('v0-chunk');
    expect(stores.get('tt-pwa-assets-v2')?.has('https://tarkovtracker.org/_nuxt/old-v0.js')).toBe(
      true
    );
    await dispatchMessage(worker.handlers.get('message')!, {
      data: { type: 'CLIENT_ACTIVE', version: 'v2' },
      sourceId: 'tab-0',
    });
    expect(stores.has('tt-pwa-assets-v0')).toBe(false);
    expect(stores.has('tt-pwa-assets-v1')).toBe(true);
    worker.windowClients.pop();
    await dispatchMessage(worker.handlers.get('message')!, {
      data: { type: 'CLIENT_CLOSED' },
      sourceId: 'tab-1',
    });
    expect(stores.has('tt-pwa-assets-v1')).toBe(false);
    expect(stores.has('tt-pwa-assets-v2')).toBe(true);
  });
  it('does not accumulate legacy asset caches across six successive updates', async () => {
    const stores = new Map<string, Map<string, MockResponse>>();
    for (let i = 1; i <= 6; i++) {
      const version = `v${i}`;
      stores.set(`tt-pwa-assets-${version}`, new Map());
      const worker = createSwHarness({
        trackStorage: true,
        cacheVersion: version,
        windowClients: [{ id: 'tab-main' }],
        stores,
      });
      await dispatchMessage(worker.handlers.get('message')!, {
        data: { type: 'CLIENT_ACTIVE', version },
        sourceId: 'tab-main',
      });
      await dispatchLifecycle(worker.handlers.get('activate')!, 'activate');
    }
    const assetCaches = [...stores.keys()].filter((k) => k.startsWith('tt-pwa-assets-'));
    expect(assetCaches).toEqual(['tt-pwa-assets-v6']);
    const untracked = createSwHarness({
      trackStorage: true,
      cacheVersion: 'v7',
      windowClients: [{ id: 'silent-tab' }],
      stores: new Map([
        ['tt-pwa-assets-v1', new Map()],
        ['tt-pwa-assets-v2', new Map()],
        ['tt-pwa-assets-v6', new Map()],
        ['tt-pwa-assets-v7', new Map()],
      ]),
    });
    await dispatchLifecycle(untracked.handlers.get('activate')!, 'activate');
    const keptUntracked = [...untracked.stores.keys()].filter((k) =>
      k.startsWith('tt-pwa-assets-')
    );
    expect(keptUntracked).toEqual(['tt-pwa-assets-v6', 'tt-pwa-assets-v7']);
    const empty = createSwHarness({
      trackStorage: true,
      cacheVersion: 'v8',
      windowClients: [],
      stores: new Map([['tt-pwa-assets-v7', new Map()]]),
    });
    await dispatchLifecycle(empty.handlers.get('activate')!, 'activate');
    expect(empty.stores.has('tt-pwa-assets-v7')).toBe(false);
  });
  it('preserves installing or waiting worker caches during active-worker cleanup and clears failed installs', async () => {
    const stores = new Map<string, Map<string, MockResponse>>([
      ['tt-pwa-shell-v1', new Map()],
      ['tt-pwa-assets-v0', new Map()],
      ['tt-pwa-assets-v1', new Map()],
    ]);
    const v2Install = createSwHarness({
      trackStorage: true,
      cacheVersion: 'v2',
      precacheAssets: ['/_nuxt/v2.js'],
      stores,
    });
    await dispatchLifecycle(v2Install.handlers.get('install')!, 'install');
    const v1Active = createSwHarness({
      trackStorage: true,
      cacheVersion: 'v1',
      windowClients: [{ id: 'tab-1' }],
      registration: { installing: null, waiting: {} },
      stores,
    });
    await dispatchMessage(v1Active.handlers.get('message')!, {
      data: { type: 'CLIENT_ACTIVE', version: 'v1' },
      sourceId: 'tab-1',
    });
    expect(stores.has('tt-pwa-assets-v0')).toBe(false);
    expect(stores.has('tt-pwa-shell-v2')).toBe(true);
    expect(stores.has('tt-pwa-assets-v2')).toBe(true);
    expect(stores.has('tt-pwa-media-v2')).toBe(true);
    const v3Fail = createSwHarness({
      trackStorage: true,
      cacheVersion: 'v3',
      failUrls: new Set(['/']),
      stores,
    });
    await expect(dispatchLifecycle(v3Fail.handlers.get('install')!, 'install')).rejects.toThrow();
    expect(stores.get('tt-pwa-meta')?.has('https://tarkovtracker.org/__tt_sw_pending__/v3')).toBe(
      false
    );
    const v2Activate = createSwHarness({
      trackStorage: true,
      cacheVersion: 'v2',
      windowClients: [{ id: 'tab-1' }],
      registration: { installing: null, waiting: null },
      stores,
    });
    await dispatchLifecycle(v2Activate.handlers.get('activate')!, 'activate');
    expect(stores.has('tt-pwa-shell-v1')).toBe(false);
    expect(stores.has('tt-pwa-assets-v1')).toBe(true);
    await dispatchMessage(v2Activate.handlers.get('message')!, {
      data: { type: 'CLIENT_ACTIVE', version: 'v2' },
      sourceId: 'tab-1',
    });
    expect(stores.has('tt-pwa-assets-v1')).toBe(false);
  });
  it('isolates client writes from installing worker pending protection and ignores failed matchAll lookups', async () => {
    const stores = new Map<string, Map<string, MockResponse>>([
      ['tt-pwa-assets-v0', new Map()],
      ['tt-pwa-assets-v1', new Map()],
    ]);
    const v1 = createSwHarness({
      trackStorage: true,
      cacheVersion: 'v1',
      windowClients: [{ id: 'tab-1' }],
      registration: { installing: {}, waiting: null },
      stores,
    });
    const v2 = createSwHarness({
      trackStorage: true,
      cacheVersion: 'v2',
      precacheAssets: ['/_nuxt/v2.js'],
      stores,
    });
    await Promise.all([
      dispatchMessage(v1.handlers.get('message')!, {
        data: { type: 'CLIENT_ACTIVE', version: 'v1' },
        sourceId: 'tab-1',
      }),
      dispatchLifecycle(v2.handlers.get('install')!, 'install'),
    ]);
    await dispatchMessage(v1.handlers.get('message')!, {
      data: { type: 'CLIENT_ACTIVE', version: 'v1' },
      sourceId: 'tab-1',
    });
    expect(stores.get('tt-pwa-meta')?.has('https://tarkovtracker.org/__tt_sw_pending__/v2')).toBe(
      true
    );
    expect(stores.has('tt-pwa-assets-v2')).toBe(true);
    const failingLookup = createSwHarness({
      trackStorage: true,
      cacheVersion: 'v2',
      clientsMatchAllRejects: true,
      stores: new Map([['tt-pwa-assets-v1', new Map()]]),
    });
    await dispatchLifecycle(failingLookup.handlers.get('activate')!, 'activate');
    expect(failingLookup.stores.has('tt-pwa-assets-v1')).toBe(true);
  });
  it('ignores cross-origin CLIENT_ACTIVE and CLIENT_CLOSED messages', async () => {
    const stores = new Map<string, Map<string, MockResponse>>([['tt-pwa-assets-v0', new Map()]]);
    const worker = createSwHarness({
      trackStorage: true,
      cacheVersion: 'v1',
      windowClients: [{ id: 'tab-1' }],
      stores,
    });
    await dispatchMessage(worker.handlers.get('message')!, {
      origin: 'https://evil.example',
      data: { type: 'CLIENT_ACTIVE', version: 'v99' },
      sourceId: 'tab-1',
    });
    await dispatchMessage(worker.handlers.get('message')!, {
      origin: 'https://evil.example',
      data: { type: 'CLIENT_CLOSED' },
      sourceId: 'tab-1',
    });
    expect(stores.has('tt-pwa-assets-v0')).toBe(true);
    expect(stores.get('tt-pwa-meta')?.size ?? 0).toBe(0);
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
