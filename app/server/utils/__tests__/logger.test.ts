// @vitest-environment node
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const SINK_URL = 'https://logs.example.test/server';
const runtimeConfigState: { read: () => Record<string, unknown> } = {
  read: () => ({ logSinkUrl: SINK_URL }),
};
mockNuxtImport('useRuntimeConfig', () => () => runtimeConfigState.read());
const fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
  Promise.resolve(new Response(null, { status: 204 }))
);
const loadServerLogger = async (env: { LOG_LEVEL?: string; NODE_ENV?: string } = {}) => {
  vi.stubEnv('LOG_LEVEL', env.LOG_LEVEL ?? 'debug');
  vi.stubEnv('NODE_ENV', env.NODE_ENV ?? 'production');
  vi.resetModules();
  return await import('@/server/utils/logger');
};
const readFetchPayloads = () =>
  fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
const readOnlyPayload = () => {
  expect(fetchMock).toHaveBeenCalledTimes(1);
  return readFetchPayloads()[0];
};
describe('server logger', () => {
  beforeEach(() => {
    runtimeConfigState.read = () => ({ logSinkUrl: SINK_URL });
    vi.stubGlobal('fetch', fetchMock);
    for (const method of ['debug', 'error', 'info', 'warn'] as const) {
      vi.spyOn(console, method).mockImplementation(() => undefined);
    }
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it('registers guarded delivery with the active Pages request', async () => {
    const { logger, serverLogContext } = await loadServerLogger();
    const waitUntil = vi.fn();
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    serverLogContext.run({ waitUntil }, () => logger.error('failed'));
    expect(waitUntil).toHaveBeenCalledOnce();
    await expect(waitUntil.mock.calls[0]![0]).resolves.toBeUndefined();
    logger.error('outside request');
    expect(waitUntil).toHaveBeenCalledOnce();
  });
  it('normalizes every argument type in the sink payload', async () => {
    const { createLogger } = await loadServerLogger();
    const error = new Error('boom');
    error.stack = 's'.repeat(4500);
    const bare = new Error('bare');
    Object.defineProperty(bare, 'stack', { configurable: true, value: undefined });
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    function namedHandler() {}
    const anonymous = [() => undefined][0];
    const big = { big: 'z'.repeat(4100) };
    createLogger('Tag').error(
      error,
      bare,
      10n,
      namedHandler,
      anonymous,
      'x'.repeat(4001),
      'y'.repeat(4000),
      42,
      true,
      null,
      undefined,
      { nested: { a: 1 } },
      big,
      Symbol('marker'),
      circular,
      { toJSON: () => undefined },
      new Date(0),
      [1, 'a']
    );
    expect(readOnlyPayload().args).toStrictEqual([
      { message: 'boom', name: 'Error', stack: 's'.repeat(4000) },
      { message: 'bare', name: 'Error', stack: null },
      '10',
      '[Function namedHandler]',
      '[Function anonymous]',
      `${'x'.repeat(4000)}...`,
      'y'.repeat(4000),
      42,
      true,
      null,
      null,
      { nested: { a: 1 } },
      big,
      'Symbol(marker)',
      '[object Object]',
      '[object Object]',
      '1970-01-01T00:00:00.000Z',
      [1, 'a'],
    ]);
  });
  it('posts the tagged payload as JSON', async () => {
    const { createLogger } = await loadServerLogger();
    createLogger('Tag').warn('warned', 1);
    expect(fetchMock).toHaveBeenCalledWith(SINK_URL, {
      body: expect.any(String),
      signal: expect.any(AbortSignal),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    });
    const payload = readOnlyPayload();
    expect(Object.keys(payload)).toEqual(['args', 'level', 'source', 'timestamp']);
    expect(payload).toEqual({
      args: ['warned', 1],
      level: 'warn',
      source: 'Tag',
      timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
    });
  });
  it('prefixes console output with the tag', async () => {
    const { createLogger, logger } = await loadServerLogger();
    const tagged = createLogger('Tag');
    tagged.debug('d');
    tagged.info('i');
    tagged.warn('w');
    tagged.error('e');
    logger.error('server');
    expect(console.debug).toHaveBeenCalledWith('[Tag:debug]', 'd');
    expect(console.info).toHaveBeenCalledWith('[Tag]', 'i');
    expect(console.warn).toHaveBeenCalledWith('[Tag]', 'w');
    expect(console.error).toHaveBeenCalledWith('[Tag]', 'e');
    expect(console.error).toHaveBeenCalledWith('[Server]', 'server');
    expect(readFetchPayloads().map(({ level, source }) => [level, source])).toEqual([
      ['debug', 'Tag'],
      ['info', 'Tag'],
      ['warn', 'Tag'],
      ['error', 'Tag'],
      ['error', 'Server'],
    ]);
  });
  it.each([
    ['ERROR', 'production', ['error']],
    ['warn', 'development', ['warn', 'error']],
    ['verbose', 'development', ['info', 'warn', 'error']],
    ['', 'development', ['info', 'warn', 'error']],
    ['', 'production', ['warn', 'error']],
  ])('LOG_LEVEL %j in %s logs %j', async (LOG_LEVEL, NODE_ENV, expectedLevels) => {
    const { createLogger } = await loadServerLogger({ LOG_LEVEL, NODE_ENV });
    const tagged = createLogger('Tag');
    tagged.debug('d');
    tagged.info('i');
    tagged.warn('w');
    tagged.error('e');
    expect(readFetchPayloads().map(({ level }) => level)).toEqual(expectedLevels);
  });
  it.each([['http://logs.example.test/server'], ['not a url'], ['   '], [''], [42], [undefined]])(
    'does not send when the sink URL is %j',
    async (logSinkUrl) => {
      runtimeConfigState.read = () => ({ logSinkUrl });
      const { createLogger } = await loadServerLogger();
      createLogger('Tag').error('e');
      expect(console.error).toHaveBeenCalledWith('[Tag]', 'e');
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );
  it('does not send when the runtime config is unavailable', async () => {
    runtimeConfigState.read = () => {
      throw new Error('outside nitro context');
    };
    const { createLogger } = await loadServerLogger();
    createLogger('Tag').error('e');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('normalizes and trims the sink URL', async () => {
    runtimeConfigState.read = () => ({ logSinkUrl: '  https://logs.example.test  ' });
    const { createLogger } = await loadServerLogger();
    createLogger('Tag').error('e');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://logs.example.test/');
  });
  it('resolves the sink URL once, including a missing one', async () => {
    const read = vi.fn(() => ({ logSinkUrl: '' }));
    runtimeConfigState.read = read;
    const { createLogger } = await loadServerLogger();
    createLogger('Tag').error('first');
    read.mockReturnValue({ logSinkUrl: SINK_URL });
    createLogger('Tag').error('second');
    expect(read).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('swallows a rejected sink request', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    const { createLogger } = await loadServerLogger();
    expect(() => createLogger('Tag').error('lost')).not.toThrow();
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
