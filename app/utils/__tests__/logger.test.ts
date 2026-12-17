// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type PublicLogConfig = { clientLogSinkUrl?: unknown; logLevel?: unknown };
type FakeNuxtApp = { $config: { public: PublicLogConfig } };
const nuxtAppState: { current: FakeNuxtApp | null } = { current: null };
mockNuxtImport('tryUseNuxtApp', () => () => nuxtAppState.current);
const SINK_URL = 'https://logs.example.test/client';
const fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
  Promise.resolve(new Response(null, { status: 204 }))
);
const setSendBeacon = (value: unknown) => {
  Object.defineProperty(window.navigator, 'sendBeacon', { configurable: true, value });
};
const loadLogger = async (config: PublicLogConfig = {}) => {
  nuxtAppState.current = {
    $config: { public: { clientLogSinkUrl: SINK_URL, logLevel: 'debug', ...config } },
  };
  vi.resetModules();
  return (await import('@/utils/logger')).logger;
};
const readFetchPayloads = () =>
  fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
const readOnlyPayload = () => {
  expect(fetchMock).toHaveBeenCalledTimes(1);
  return readFetchPayloads()[0];
};
describe('client logger', () => {
  beforeEach(() => {
    vi.stubEnv('MODE', 'production');
    vi.stubGlobal('fetch', fetchMock);
    setSendBeacon(undefined);
    for (const method of ['debug', 'error', 'info', 'warn'] as const) {
      vi.spyOn(console, method).mockImplementation(() => undefined);
    }
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    nuxtAppState.current = null;
  });
  it('normalizes every argument type in the sink payload', async () => {
    const logger = await loadLogger();
    const error = new Error('boom');
    error.stack = 's'.repeat(2500);
    const bare = new Error('bare');
    Object.defineProperty(bare, 'stack', { configurable: true, value: undefined });
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    function namedHandler() {}
    const anonymous = [() => undefined][0];
    const big = { big: 'z'.repeat(2100) };
    logger.error(
      error,
      bare,
      10n,
      namedHandler,
      anonymous,
      'x'.repeat(2001),
      'y'.repeat(2000),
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
      { message: 'boom', name: 'Error', stack: 's'.repeat(2000) },
      { message: 'bare', name: 'Error' },
      '10',
      '[Function namedHandler]',
      '[Function anonymous]',
      `${'x'.repeat(2000)}...`,
      'y'.repeat(2000),
      42,
      true,
      null,
      null,
      { nested: { a: 1 } },
      `${JSON.stringify(big).slice(0, 2000)}...`,
      'Symbol(marker)',
      '[object Object]',
      '[object Object]',
      '1970-01-01T00:00:00.000Z',
      [1, 'a'],
    ]);
  });
  it('keeps serialized objects at the length limit whole', async () => {
    const logger = await loadLogger();
    const exact = { text: 'q'.repeat(2000 - '{"text":""}'.length) };
    logger.error(exact);
    expect(JSON.stringify(exact)).toHaveLength(2000);
    expect(readOnlyPayload().args).toStrictEqual([exact]);
  });
  it('posts the payload with fetch keepalive when sendBeacon is unavailable', async () => {
    const logger = await loadLogger();
    logger.warn('[Area] warned', 1);
    expect(fetchMock).toHaveBeenCalledWith(SINK_URL, {
      body: expect.any(String),
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      method: 'POST',
    });
    const payload = readOnlyPayload();
    expect(Object.keys(payload)).toEqual(['args', 'href', 'level', 'timestamp']);
    expect(payload).toEqual({
      args: ['[Area] warned', 1],
      href: window.location.href,
      level: 'warn',
      timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
    });
  });
  it('prefers sendBeacon with a JSON blob', async () => {
    const sendBeacon = vi.fn((_url: string, _data?: BodyInit | null) => true);
    setSendBeacon(sendBeacon);
    const logger = await loadLogger();
    logger.error('beacon', { id: 1 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(sendBeacon).toHaveBeenCalledTimes(1);
    const [url, blob] = sendBeacon.mock.calls[0] ?? [];
    expect(url).toBe(SINK_URL);
    expect(blob).toBeInstanceOf(Blob);
    expect((blob as Blob).type).toBe('application/json');
    const payload = JSON.parse(await (blob as Blob).text());
    expect(payload).toMatchObject({ args: ['beacon', { id: 1 }], level: 'error' });
  });
  it('swallows a rejected sink request', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    const logger = await loadLogger();
    expect(() => logger.error('lost')).not.toThrow();
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('never sends debug or info logs to the sink', async () => {
    const logger = await loadLogger();
    logger.debug('debug');
    logger.info('info');
    expect(console.debug).toHaveBeenCalledWith('debug');
    expect(console.info).toHaveBeenCalledWith('info');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('gates console output and sink sends by the configured level', async () => {
    const logger = await loadLogger({ logLevel: ' ERROR ' });
    logger.debug('debug');
    logger.info('info');
    logger.warn('warn');
    logger.error('error');
    expect(console.debug).not.toHaveBeenCalled();
    expect(console.info).not.toHaveBeenCalled();
    expect(console.warn).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith('error');
    expect(readOnlyPayload()).toMatchObject({ args: ['error'], level: 'error' });
  });
  it('falls back to the build-mode level for an unknown configured level', async () => {
    const logger = await loadLogger({ logLevel: 'verbose' });
    logger.debug('debug');
    logger.info('info');
    expect(console.debug).not.toHaveBeenCalled();
    expect(console.info).toHaveBeenCalledWith('info');
  });
  it('does not send in test mode', async () => {
    vi.stubEnv('MODE', 'test');
    const logger = await loadLogger();
    logger.error('error');
    logger.warn('warn');
    expect(console.error).toHaveBeenCalledWith('error');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('does not send without a window', async () => {
    const logger = await loadLogger();
    vi.stubGlobal('window', undefined);
    logger.error('error');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each([['   '], [42], [undefined]])(
    'does not send when the sink URL is %j',
    async (clientLogSinkUrl) => {
      const logger = await loadLogger({ clientLogSinkUrl });
      logger.error('error');
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );
  it('resolves the sink URL once per session', async () => {
    const logger = await loadLogger({ clientLogSinkUrl: `  ${SINK_URL}  ` });
    logger.error('first');
    nuxtAppState.current = {
      $config: { public: { clientLogSinkUrl: 'https://other.example.test', logLevel: 'debug' } },
    };
    logger.error('second');
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([SINK_URL, SINK_URL]);
  });
  it('caps sink sends at five per minute and thirty per session', async () => {
    const start = 1_000_000;
    const now = vi.spyOn(Date, 'now').mockReturnValue(start);
    const logger = await loadLogger();
    for (let index = 0; index < 7; index += 1) logger.error('burst', index);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    now.mockReturnValue(start + 59_999);
    logger.warn('still limited');
    expect(fetchMock).toHaveBeenCalledTimes(5);
    now.mockReturnValue(start + 60_000);
    logger.warn('window reset');
    expect(fetchMock).toHaveBeenCalledTimes(6);
    for (let minute = 2; minute < 10; minute += 1) {
      now.mockReturnValue(start + minute * 60_000);
      for (let index = 0; index < 5; index += 1) logger.error('minute', minute, index);
    }
    expect(fetchMock).toHaveBeenCalledTimes(30);
    expect(console.error).toHaveBeenCalledTimes(47);
  });
});
