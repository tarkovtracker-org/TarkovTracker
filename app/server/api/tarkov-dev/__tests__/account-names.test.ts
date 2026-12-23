// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const {
  consumeSharedRateLimitWithResetMock,
  createSharedCacheHandleMock,
  fetchMock,
  getProxyAwareClientIdentifierMock,
  getQueryMock,
  getRateLimiterBindingMock,
  readSharedCacheMock,
  setResponseHeaderMock,
  setResponseHeadersMock,
  useRuntimeConfigMock,
  writeSharedCacheMock,
} = vi.hoisted(() => ({
  consumeSharedRateLimitWithResetMock: vi.fn(),
  createSharedCacheHandleMock: vi.fn(),
  fetchMock: vi.fn(),
  getProxyAwareClientIdentifierMock: vi.fn(),
  getQueryMock: vi.fn(),
  getRateLimiterBindingMock: vi.fn(),
  readSharedCacheMock: vi.fn(),
  setResponseHeaderMock: vi.fn(),
  setResponseHeadersMock: vi.fn(),
  useRuntimeConfigMock: vi.fn(),
  writeSharedCacheMock: vi.fn(),
}));
mockNuxtImport('useRuntimeConfig', () => useRuntimeConfigMock);
vi.mock('h3', () => ({
  createError: (options: { statusCode: number; statusMessage: string; data?: unknown }) =>
    Object.assign(new Error(options.statusMessage), options),
  defineEventHandler: (handler: unknown) => handler,
  getQuery: getQueryMock,
  setResponseHeader: setResponseHeaderMock,
  setResponseHeaders: setResponseHeadersMock,
}));
vi.mock('@/server/utils/logger', () => ({
  createLogger: () => ({ error: vi.fn(), warn: vi.fn() }),
}));
vi.mock('@/server/utils/requestIdentity', () => ({
  getProxyAwareClientIdentifier: getProxyAwareClientIdentifierMock,
}));
vi.mock('@/server/utils/sharedEdgeStore', () => ({
  consumeSharedRateLimitWithReset: consumeSharedRateLimitWithResetMock,
  createSharedCacheHandle: createSharedCacheHandleMock,
  getRateLimiterBinding: getRateLimiterBindingMock,
  readSharedCache: readSharedCacheMock,
  writeSharedCache: writeSharedCacheMock,
}));
const profile = (nickname: string) => ({
  aid: 1,
  info: { nickname, side: 'Usec', experience: 5 },
  skills: { Common: [] },
  secret: 'must not leak',
});
const upstream = (status: number, body?: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});
const loadHandler = async () => {
  vi.resetModules();
  return (await import('@/server/api/tarkov-dev/account-names.get')).default as (
    event: unknown
  ) => Promise<{ names: Record<string, string | null> }>;
};
describe('/api/tarkov-dev/account-names', () => {
  beforeEach(() => {
    for (const mock of [
      consumeSharedRateLimitWithResetMock,
      fetchMock,
      getQueryMock,
      readSharedCacheMock,
      setResponseHeaderMock,
      setResponseHeadersMock,
      writeSharedCacheMock,
    ]) {
      mock.mockReset();
    }
    consumeSharedRateLimitWithResetMock.mockResolvedValue({ allowed: true, resetAt: null });
    createSharedCacheHandleMock.mockReturnValue({});
    getProxyAwareClientIdentifierMock.mockReturnValue('203.0.113.10');
    getRateLimiterBindingMock.mockReturnValue(null);
    readSharedCacheMock.mockResolvedValue(null);
    writeSharedCacheMock.mockResolvedValue(undefined);
    useRuntimeConfigMock.mockReturnValue({
      apiProtection: { trustProxy: true },
      public: { appUrl: 'https://tarkovtracker.org' },
    });
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it.each([
    [undefined, 20],
    ['120', 120],
    [15, 15],
    [-1, 20],
  ])(
    'uses the configured minute budget %s without changing the hourly cap',
    async (configured, expected) => {
      useRuntimeConfigMock.mockReturnValue({ tarkovDevAccountNamesRateLimitPerMinute: configured });
      getQueryMock.mockReturnValue({ ids: '1111' });
      fetchMock.mockResolvedValue(upstream(200, profile('Test')));
      await (
        await loadHandler()
      )({});
      expect(
        consumeSharedRateLimitWithResetMock.mock.calls.map((call) => call.slice(3, 5))
      ).toEqual([
        [expected, 60_000],
        [100, 3_600_000],
      ]);
    }
  );
  it('returns only the nickname and caches it', async () => {
    getQueryMock.mockReturnValue({ ids: '1111' });
    fetchMock.mockResolvedValue(upstream(200, profile('  Dysekt  ')));
    const result = await (await loadHandler())({});
    expect(result).toEqual({ names: { '1111': 'Dysekt' } });
    expect(JSON.stringify(result)).not.toContain('leak');
    expect(writeSharedCacheMock).toHaveBeenCalledWith(
      expect.anything(),
      'tarkov-dev-account-names',
      '1111',
      { nickname: 'Dysekt' },
      60 * 60 * 1000,
      expect.any(Function)
    );
  });
  it('falls back from pvp to pve to seasonal profiles', async () => {
    getQueryMock.mockReturnValue({ ids: '2222' });
    fetchMock
      .mockResolvedValueOnce(upstream(404))
      .mockResolvedValueOnce(upstream(404))
      .mockResolvedValueOnce(upstream(200, profile('Seasonal')));
    expect((await (await loadHandler())({})).names['2222']).toBe('Seasonal');
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'https://players.tarkov.dev/profile/2222.json',
      'https://players.tarkov.dev/pve/2222.json',
      'https://players.tarkov.dev/pvp-season/2222.json',
    ]);
  });
  it('caches a missing account briefly', async () => {
    getQueryMock.mockReturnValue({ ids: '3333' });
    fetchMock.mockResolvedValue(upstream(404));
    expect((await (await loadHandler())({})).names['3333']).toBeNull();
    expect(writeSharedCacheMock).toHaveBeenCalledWith(
      expect.anything(),
      'tarkov-dev-account-names',
      '3333',
      { nickname: null },
      10 * 60 * 1000,
      expect.any(Function)
    );
  });
  it('does not cache transient failures or fail the batch', async () => {
    getQueryMock.mockReturnValue({ ids: '4444,5555' });
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('4444')) throw new Error('timeout');
      return upstream(200, profile('Ok'));
    });
    const result = await (await loadHandler())({});
    expect(setResponseHeadersMock).toHaveBeenCalledWith(expect.anything(), {
      'Cache-Control': 'no-store',
    });
    expect(setResponseHeaderMock).not.toHaveBeenCalledWith(
      expect.anything(),
      'Cache-Control',
      expect.anything()
    );
    expect(result.names).toEqual({ '4444': null, '5555': 'Ok' });
    expect(writeSharedCacheMock).toHaveBeenCalledTimes(1);
    expect(writeSharedCacheMock.mock.calls[0]![2]).toBe('5555');
  });
  it('uses cached names without calling upstream', async () => {
    getQueryMock.mockReturnValue({ ids: '6666' });
    readSharedCacheMock.mockResolvedValue({ nickname: 'Cached' });
    expect((await (await loadHandler())({})).names['6666']).toBe('Cached');
    expect(consumeSharedRateLimitWithResetMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('charges one hourly request for a mixed batch and only fetches misses', async () => {
    getQueryMock.mockReturnValue({ ids: '1111,2222' });
    readSharedCacheMock.mockResolvedValueOnce({ nickname: null });
    fetchMock.mockResolvedValue(upstream(200, profile('Fresh')));
    expect((await (await loadHandler())({})).names).toEqual({ '1111': null, '2222': 'Fresh' });
    expect(consumeSharedRateLimitWithResetMock).toHaveBeenCalledTimes(2);
    expect(readSharedCacheMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('blocks misses before upstream when the hourly limit is exhausted', async () => {
    getQueryMock.mockReturnValue({ ids: '1111' });
    consumeSharedRateLimitWithResetMock
      .mockResolvedValueOnce({ allowed: true })
      .mockResolvedValueOnce({ allowed: false, resetAt: null });
    await expect((await loadHandler())({})).rejects.toMatchObject({ statusCode: 429 });
    expect(readSharedCacheMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each([[''], ['abc'], ['12,xyz'], ['0'], ['1234567890123'], ['1,2,3,4,5,6,7,8,9,10,11']])(
    'rejects invalid ids %j',
    async (ids) => {
      getQueryMock.mockReturnValue({ ids });
      await expect((await loadHandler())({})).rejects.toMatchObject({ statusCode: 400 });
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );
  it('stops before hourly accounting on a native denial without a reset timestamp', async () => {
    getQueryMock.mockReturnValue({ ids: '1111' });
    useRuntimeConfigMock.mockReturnValue({ tarkovDevAccountNamesRateLimitPerMinute: 120 });
    consumeSharedRateLimitWithResetMock.mockResolvedValue({ allowed: false, resetAt: null });
    await expect((await loadHandler())({})).rejects.toMatchObject({ statusCode: 429 });
    expect(setResponseHeaderMock).toHaveBeenCalledWith(expect.anything(), 'Retry-After', 60);
    expect(consumeSharedRateLimitWithResetMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('returns 429 when rate limited', async () => {
    getQueryMock.mockReturnValue({ ids: '1111' });
    consumeSharedRateLimitWithResetMock.mockResolvedValue({
      allowed: false,
      resetAt: Date.now() + 30_000,
    });
    await expect((await loadHandler())({})).rejects.toMatchObject({ statusCode: 429 });
    expect(readSharedCacheMock).not.toHaveBeenCalled();
    expect(setResponseHeaderMock).toHaveBeenCalledWith(
      expect.anything(),
      'Retry-After',
      expect.any(Number)
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
