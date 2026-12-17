// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { H3Event } from 'h3';
const mocks = vi.hoisted(() => ({
  url: vi.fn(),
  header: vi.fn(),
  setHeader: vi.fn(),
  setStatus: vi.fn(),
  fetch: vi.fn(),
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
type Settings = {
  allowedHosts?: string;
  trustedIpRanges?: string;
  requireAuth?: boolean;
  publicRoutes?: string;
  trustProxy?: boolean;
};
const config: {
  apiProtection?: Settings;
  public: { appUrl?: string };
  supabaseUrl?: string;
  supabaseAnonKey?: string;
} = { public: {} };
vi.mock('@/server/utils/logger', () => ({ createLogger: () => mocks.log, logger: mocks.log }));
vi.mock('h3', async (original) => ({
  ...(await original<typeof import('h3')>()),
  getRequestURL: mocks.url,
  getRequestHeader: mocks.header,
  setResponseHeader: mocks.setHeader,
  setResponseStatus: mocks.setStatus,
}));
mockNuxtImport('useRuntimeConfig', () => () => config);
type Request = {
  path?: string;
  method?: string;
  headers?: Record<string, string>;
  remoteAddress?: string;
};
const createEvent = ({ method = 'GET', remoteAddress = '127.0.0.1' }: Request) =>
  ({
    method,
    context: {},
    node: { req: { socket: { remoteAddress } }, res: {} },
  }) as unknown as H3Event;
const run = async (request: Request = {}) => {
  const event = createEvent(request);
  mocks.url.mockReturnValue(new URL(`https://tarkovtracker.org${request.path ?? '/api/test'}`));
  mocks.header.mockImplementation(
    (_event: unknown, name: string) => request.headers?.[name] ?? undefined
  );
  const { default: middleware } = await import('@/server/middleware/api-protection');
  return { event, result: middleware(event) };
};
const forbidden = (message: string) => ({ statusCode: 403, statusMessage: 'Forbidden', message });
const unauthorized = { statusCode: 401, statusMessage: 'Unauthorized' };
const securityLog = (details: Record<string, unknown>) => ({
  timestamp: expect.any(String),
  ...details,
});
const originalEnv = process.env.NODE_ENV;
const setEnv = (value: string) => {
  process.env.NODE_ENV = value;
};
beforeEach(() => {
  setEnv('production');
  config.apiProtection = { requireAuth: false };
  config.public = { appUrl: 'https://tarkovtracker.org' };
  config.supabaseUrl = 'https://project.supabase.co';
  config.supabaseAnonKey = 'anon-key';
  vi.stubGlobal('fetch', mocks.fetch);
});
afterEach(() => {
  process.env.NODE_ENV = originalEnv;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
describe('api protection request scope', () => {
  it.each(['/', '/api', '/apix/test', '/changelog'])('skips %s', async (path) => {
    const { result } = await run({ path, headers: { host: 'evil.test' } });
    await expect(result).resolves.toBeUndefined();
    expect(mocks.header).not.toHaveBeenCalled();
  });
});
describe('api protection hosts', () => {
  it.each([
    'tarkovtracker.org',
    'www.tarkovtracker.org',
    'TarkovTracker.org:443',
    'preview.tarkovtracker.org',
  ])('allows the production host %s by default', async (host) => {
    config.public = {};
    await expect((await run({ headers: { host } })).result).resolves.toBeUndefined();
  });
  it.each(['eviltarkovtracker.org', 'tarkovtracker.org.evil.test', 'localhost'])(
    'blocks %s in production and logs the allowed hosts',
    async (host) => {
      config.public = { appUrl: 'https://Tarkovtracker.org/app' };
      await expect((await run({ headers: { host } })).result).rejects.toMatchObject(
        forbidden('Access denied - invalid host')
      );
      expect(mocks.log.warn).toHaveBeenCalledWith(
        'Blocked request - invalid host',
        securityLog({
          pathname: '/api/test',
          host,
          allowedHosts: ['tarkovtracker.org', 'www.tarkovtracker.org'],
        })
      );
    }
  );
  it('blocks a missing host header in production', async () => {
    await expect((await run()).result).rejects.toMatchObject(
      forbidden('Access denied - invalid host')
    );
    expect(mocks.log.warn).toHaveBeenCalledWith(
      'Blocked request - invalid host',
      securityLog({ pathname: '/api/test', host: 'none', allowedHosts: expect.any(Array) })
    );
  });
  it('replaces the default hosts with configured hosts and adds the app URL host', async () => {
    config.apiProtection = { requireAuth: false, allowedHosts: ' Example.com, ,cdn.test ' };
    config.public = { appUrl: 'https://app.example.org' };
    await expect(
      (await run({ headers: { host: 'api.example.com' } })).result
    ).resolves.toBeUndefined();
    await expect(
      (await run({ headers: { host: 'app.example.org' } })).result
    ).resolves.toBeUndefined();
    await expect(
      (await run({ headers: { host: 'tarkovtracker.org' } })).result
    ).rejects.toMatchObject(forbidden('Access denied - invalid host'));
    expect(mocks.log.warn).toHaveBeenLastCalledWith(
      'Blocked request - invalid host',
      securityLog({
        pathname: '/api/test',
        host: 'tarkovtracker.org',
        allowedHosts: ['example.com', 'cdn.test', 'app.example.org'],
      })
    );
  });
  it('allows the shared Cloudflare Pages project host only for deployment aliases', async () => {
    config.public = { appUrl: 'https://abc123.project.pages.dev' };
    await expect(
      (await run({ headers: { host: 'branch.project.pages.dev' } })).result
    ).resolves.toBeUndefined();
    config.public = { appUrl: 'https://project.pages.dev' };
    await expect(
      (await run({ headers: { host: 'other.pages.dev' } })).result
    ).rejects.toMatchObject(forbidden('Access denied - invalid host'));
  });
  it.each(['not a url', '   '])('ignores the unusable app URL %j', async (appUrl) => {
    config.public = { appUrl };
    await expect((await run({ headers: { host: 'evil.test' } })).result).rejects.toMatchObject(
      forbidden('Access denied - invalid host')
    );
    expect(mocks.log.warn).toHaveBeenCalledWith(
      'Blocked request - invalid host',
      securityLog({
        pathname: '/api/test',
        host: 'evil.test',
        allowedHosts: ['tarkovtracker.org', 'www.tarkovtracker.org'],
      })
    );
  });
  it('allows loopback hosts and missing hosts in development', async () => {
    setEnv('development');
    config.public = {};
    const headerSets: Record<string, string>[] = [
      {},
      { host: 'localhost:3000' },
      { host: '127.0.0.1' },
    ];
    for (const headers of headerSets) {
      await expect((await run({ headers })).result).resolves.toBeUndefined();
    }
    await expect((await run({ headers: { host: 'evil.test' } })).result).resolves.toBeUndefined();
  });
  it('keeps loopback app URLs in development but still checks other hosts', async () => {
    setEnv('development');
    config.public = { appUrl: 'http://127.0.0.2:3000' };
    await expect(
      (await run({ headers: { host: '127.0.0.2:3000' } })).result
    ).resolves.toBeUndefined();
    await expect((await run({ headers: { host: 'evil.test' } })).result).rejects.toMatchObject(
      forbidden('Access denied - invalid host')
    );
  });
});
describe('api protection trusted IP ranges', () => {
  const runFrom = async (remoteAddress: string, trustedIpRanges: string, trustProxy = false) => {
    config.apiProtection = { requireAuth: false, trustedIpRanges, trustProxy };
    return (await run({ headers: { host: 'tarkovtracker.org' }, remoteAddress })).result;
  };
  it.each([
    ['10.0.0.5', '10.0.0.5'],
    ['10.0.0.5', '10.0.0.5/'],
    ['10.0.0.5', '10.0.0.0/8'],
    ['10.0.0.5', '0.0.0.0/0'],
    ['::ffff:10.0.0.5', '10.0.0.0/8'],
    ['::ffff:10.0.0.5', '::ffff:10.0.0.5'],
    ['10.0.0.5', '::ffff:10.0.0.5'],
    ['2001:db8::1', '2001:db8::/32'],
    ['2001:db8::1', '2001:DB8:0::1'],
    ['2001:db8::1', '192.168.0.0/16, 2001:db8::/32'],
    ['192.168.4.4', 'bad-range/8,192.168.0.0/16'],
  ])('allows %s within %s', async (remoteAddress, ranges) => {
    await expect(runFrom(remoteAddress, ranges)).resolves.toBeUndefined();
  });
  it.each([
    ['10.0.0.5', '10.0.0.6'],
    ['10.0.0.5', '11.0.0.0/8'],
    ['10.0.0.5', '10.0.0.0/33'],
    ['2001:db8::1', '2001:db8::/129'],
    ['10.0.0.5', '10.0.0.0/abc'],
    ['10.0.0.5', '10.0.0.0/-1'],
    ['10.0.0.5', '10.0.0.0/8/1'],
    ['10.0.0.5', '/8'],
    ['10.0.0.5', '::ffff:10.0.0.0/104'],
    ['10.0.0.5', '::ffff:10.0.0.0/8'],
    ['2001:db8::1', '10.0.0.0/8'],
    ['10.0.0.5', '2001:db8::/32'],
  ])('blocks %s outside %s without parse errors', async (remoteAddress, ranges) => {
    await expect(runFrom(remoteAddress, ranges)).rejects.toMatchObject(
      forbidden('Access denied - untrusted source')
    );
    expect(mocks.log.error).not.toHaveBeenCalled();
    expect(mocks.log.warn).toHaveBeenCalledWith(
      'Blocked request - untrusted IP',
      securityLog({
        pathname: '/api/test',
        clientIp: remoteAddress,
        trustedRanges: ranges.split(',').map((range) => range.trim()),
      })
    );
  });
  it.each(['not-an-ip/8', 'not-an-ip', '10.0.0.300/8'])(
    'logs and blocks the unparseable range %s',
    async (range) => {
      await expect(runFrom('10.0.0.5', range)).rejects.toMatchObject(
        forbidden('Access denied - untrusted source')
      );
      expect(mocks.log.error).toHaveBeenCalledWith('Failed to parse IP', {
        err: expect.any(Error),
        clientIp: '10.0.0.5',
        range,
      });
    }
  );
  it('blocks requests without a usable client address', async () => {
    await expect(runFrom('not-an-address', '10.0.0.0/8')).rejects.toMatchObject(
      forbidden('Access denied - untrusted source')
    );
    expect(mocks.log.warn).toHaveBeenCalledWith(
      'Blocked request - untrusted IP',
      securityLog({ pathname: '/api/test', clientIp: 'unknown', trustedRanges: ['10.0.0.0/8'] })
    );
  });
  it('trusts forwarded addresses only when proxy trust is enabled', async () => {
    config.apiProtection = { requireAuth: false, trustedIpRanges: '203.0.113.0/24' };
    const headers = { host: 'tarkovtracker.org', 'cf-connecting-ip': '203.0.113.9' };
    await expect((await run({ headers, remoteAddress: '10.0.0.1' })).result).rejects.toMatchObject(
      forbidden('Access denied - untrusted source')
    );
    config.apiProtection.trustProxy = true;
    await expect(
      (await run({ headers, remoteAddress: '10.0.0.1' })).result
    ).resolves.toBeUndefined();
  });
  it('checks the host before the client address', async () => {
    config.apiProtection = { requireAuth: false, trustedIpRanges: '10.0.0.0/8' };
    await expect(
      (await run({ headers: { host: 'evil.test' }, remoteAddress: '192.0.2.1' })).result
    ).rejects.toMatchObject(forbidden('Access denied - invalid host'));
    expect(mocks.log.warn).toHaveBeenCalledTimes(1);
  });
});
describe('api protection CORS', () => {
  const corsHeaders = (origin: string) => [
    ['Access-Control-Allow-Origin', origin],
    ['Access-Control-Allow-Methods', 'GET, POST, OPTIONS'],
    ['Access-Control-Allow-Headers', 'Content-Type, Authorization'],
    ['Access-Control-Allow-Credentials', 'true'],
    ['Access-Control-Max-Age', 86400],
  ];
  const setHeaders = () => mocks.setHeader.mock.calls.map(([, name, value]) => [name, value]);
  it.each(['https://tarkovtracker.org', 'https://beta.tarkovtracker.org:8443'])(
    'reflects the allowed origin %s',
    async (origin) => {
      await (
        await run({ headers: { host: 'tarkovtracker.org', origin } })
      ).result;
      expect(setHeaders()).toEqual(corsHeaders(origin));
    }
  );
  it('ignores origins outside the allowed hosts', async () => {
    await (
      await run({ headers: { host: 'tarkovtracker.org', origin: 'https://evil.test' } })
    ).result;
    expect(mocks.setHeader).not.toHaveBeenCalled();
  });
  it('allows loopback origins only in development', async () => {
    const headers = { host: 'tarkovtracker.org', origin: 'http://127.0.0.1:5173' };
    await (
      await run({ headers })
    ).result;
    expect(mocks.setHeader).not.toHaveBeenCalled();
    setEnv('development');
    await (
      await run({ headers })
    ).result;
    expect(setHeaders()).toEqual(corsHeaders('http://127.0.0.1:5173'));
  });
  it('logs malformed origins and continues', async () => {
    const { result } = await run({
      headers: { host: 'tarkovtracker.org', origin: 'not a url' },
      remoteAddress: '198.51.100.7',
    });
    await expect(result).resolves.toBeUndefined();
    expect(mocks.log.warn).toHaveBeenCalledWith(
      'Invalid CORS origin header',
      securityLog({
        pathname: '/api/test',
        origin: 'not a url',
        clientIp: '198.51.100.7',
        errorMessage: expect.stringContaining('Invalid URL'),
      })
    );
  });
  it('answers preflight requests with 204 before authentication', async () => {
    config.apiProtection = { requireAuth: true };
    const { event, result } = await run({
      method: 'OPTIONS',
      headers: { host: 'tarkovtracker.org' },
    });
    await expect(result).resolves.toBe('');
    expect(mocks.setStatus).toHaveBeenCalledWith(event, 204);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});
describe('api protection public routes', () => {
  const runPath = async (path: string) =>
    (await run({ path, headers: { host: 'tarkovtracker.org' } })).result;
  beforeEach(() => {
    config.apiProtection = { requireAuth: true };
  });
  it.each([
    '/api/tarkov/items',
    '/api/tarkov',
    '/api/tarkov-dev/profile',
    '/api/tarkov-dev/account-names',
    '/api/changelog',
    '/api/contributors',
    '/api/profile',
    '/api/profile/user/pvp',
    '/api/streamer/overlay',
    '/api/security/tarkov-verify',
  ])('serves the default public route %s without authentication', async (path) => {
    await expect(runPath(path)).resolves.toBeUndefined();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it.each(['/api/tarkovx', '/api/changelog/extra', '/api/profilex', '/api/team/members'])(
    'requires authentication for %s',
    async (path) => {
      await expect(runPath(path)).rejects.toMatchObject(unauthorized);
    }
  );
  it('uses configured routes instead of the defaults but keeps invariant routes', async () => {
    config.apiProtection = { requireAuth: true, publicRoutes: ' /api/open , ,/api/files/* ' };
    for (const path of [
      '/api/open',
      '/api/files',
      '/api/files/a/b',
      '/api/security/tarkov-verify',
      '/api/tarkov-dev/account-names',
    ]) {
      await expect(runPath(path)).resolves.toBeUndefined();
    }
    for (const path of ['/api/open/child', '/api/changelog', '/api/tarkov/items']) {
      await expect(runPath(path)).rejects.toMatchObject(unauthorized);
    }
  });
  it('falls back to defaults when no protection settings exist', async () => {
    config.apiProtection = undefined;
    await expect(runPath('/api/changelog')).resolves.toBeUndefined();
    await expect(runPath('/api/team/members')).rejects.toMatchObject(unauthorized);
  });
});
describe('api protection authentication', () => {
  const authorization = 'Bearer token-123';
  const runProtected = async (headers: Record<string, string> = { authorization }) => {
    config.apiProtection = { requireAuth: true };
    return run({
      path: '/api/team/members',
      headers: { host: 'tarkovtracker.org', ...headers },
      remoteAddress: '198.51.100.7',
    });
  };
  const expectBlocked = async (result: Promise<unknown>, hasAuthHeader = true) => {
    await expect(result).rejects.toMatchObject({
      ...unauthorized,
      message: 'Authentication required',
    });
    expect(mocks.log.warn).toHaveBeenLastCalledWith(
      'Blocked request - authentication required',
      securityLog({ pathname: '/api/team/members', hasAuthHeader, clientIp: '198.51.100.7' })
    );
  };
  it('stores the Supabase user returned for a bearer token', async () => {
    const user = { id: 'user-1', email: 'player@example.com', role: 'authenticated' };
    mocks.fetch.mockResolvedValue({ ok: true, json: async () => user });
    const { event, result } = await runProtected();
    await expect(result).resolves.toBeUndefined();
    expect(event.context.auth).toEqual({ user });
    expect(mocks.fetch).toHaveBeenCalledWith('https://project.supabase.co/auth/v1/user', {
      headers: { Authorization: authorization, apikey: 'anon-key' },
      signal: expect.any(AbortSignal),
    });
  });
  it.each<Record<string, string>>([
    {},
    { authorization: 'Basic abc' },
    { authorization: 'bearer abc' },
  ])('blocks %j without calling Supabase', async (headers) => {
    const { result } = await runProtected(headers);
    await expectBlocked(result, Object.keys(headers).length > 0);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it.each([
    { supabaseUrl: '', supabaseAnonKey: 'anon-key' },
    { supabaseUrl: 'https://project.supabase.co', supabaseAnonKey: undefined },
  ])('logs missing Supabase configuration %j', async (supabase) => {
    Object.assign(config, supabase);
    const { result } = await runProtected();
    await expectBlocked(result);
    expect(mocks.log.error).toHaveBeenCalledWith(
      'Supabase configuration missing for auth validation'
    );
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it('logs rejected tokens with the Supabase status', async () => {
    mocks.fetch.mockResolvedValue({ ok: false, status: 403, json: async () => ({}) });
    await expectBlocked((await runProtected()).result);
    expect(mocks.log.warn).toHaveBeenCalledWith('Auth validation failed', { status: 403 });
  });
  it.each([null, {}, { id: '' }, 'user-1'])('blocks the user payload %j', async (payload) => {
    mocks.fetch.mockResolvedValue({ ok: true, json: async () => payload });
    await expectBlocked((await runProtected()).result);
    expect(mocks.log.error).not.toHaveBeenCalled();
  });
  it('logs unreadable user payloads', async () => {
    const error = new SyntaxError('Unexpected token');
    mocks.fetch.mockResolvedValue({ ok: true, json: async () => Promise.reject(error) });
    await expectBlocked((await runProtected()).result);
    expect(mocks.log.error).toHaveBeenCalledWith('Auth validation error', { error });
  });
  it.each([new TypeError('network down'), 'offline'])('logs network failures %j', async (error) => {
    mocks.fetch.mockRejectedValue(error);
    await expectBlocked((await runProtected()).result);
    expect(mocks.log.error).toHaveBeenCalledWith('Auth validation error', { error });
  });
  it('logs aborted validation as a timeout', async () => {
    mocks.fetch.mockRejectedValue(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    await expectBlocked((await runProtected()).result);
    expect(mocks.log.warn).toHaveBeenCalledWith('Auth validation timed out after 5000ms');
  });
  it('aborts Supabase after five seconds and clears the timer', async () => {
    vi.useFakeTimers();
    mocks.fetch.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('The operation was aborted.', 'AbortError'))
          );
        })
    );
    const { result } = await runProtected();
    const settled = result.catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(4999);
    expect(mocks.log.warn).not.toHaveBeenCalledWith('Auth validation timed out after 5000ms');
    await vi.advanceTimersByTimeAsync(1);
    expect(await settled).toMatchObject(unauthorized);
    expect(mocks.log.warn).toHaveBeenCalledWith('Auth validation timed out after 5000ms');
    expect(vi.getTimerCount()).toBe(0);
  });
  it('skips authentication when it is disabled', async () => {
    config.apiProtection = { requireAuth: false };
    const { event, result } = await run({
      path: '/api/team/members',
      headers: { host: 'tarkovtracker.org' },
    });
    await expect(result).resolves.toBeUndefined();
    expect(event.context.auth).toBeUndefined();
  });
});
