// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import pagesWorker from '@/server/pages-entry';
import { serverLogContext } from '@/server/utils/logger';
const { adapterFetch, adapterScheduled } = vi.hoisted(() => ({
  adapterFetch: vi.fn(),
  adapterScheduled: vi.fn(),
}));
vi.mock('nitropack/presets/cloudflare/runtime/cloudflare-pages', () => ({
  default: { fetch: adapterFetch, scheduled: adapterScheduled },
}));
type FetchArgs = Parameters<typeof pagesWorker.fetch>;
function requestArgs(url: string, init?: RequestInit): FetchArgs {
  const request = new Request(url, init) as FetchArgs[0];
  const env: FetchArgs[1] = {
    ASSETS: { fetch: vi.fn() },
    CF_PAGES: '1',
    CF_PAGES_BRANCH: 'preview',
    CF_PAGES_COMMIT_SHA: 'test',
    CF_PAGES_URL: 'https://preview.pages.dev',
  };
  const context: FetchArgs[2] = {
    request,
    env,
    params: {},
    data: {},
    functionPath: '/',
    next: vi.fn(),
    waitUntil: vi.fn(),
    passThroughOnException: vi.fn(),
  };
  return [request, env, context];
}
describe('Pages entry adapter boundary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  it('passes the original Request, environment, context and Response by identity', async () => {
    const args = requestArgs('https://tarkovtracker.org/api/security/tarkov-verify', {
      method: 'POST',
      body: '{invalid json',
    });
    const response = new Response('normal response', {
      status: 418,
      headers: { 'X-Original': '1' },
    });
    adapterFetch.mockResolvedValueOnce(response);
    expect(await pagesWorker.fetch(...args)).toBe(response);
    expect(adapterFetch).toHaveBeenCalledOnce();
    const actual = adapterFetch.mock.calls[0]!;
    args.forEach((argument, index) => {
      expect(actual[index]).toBe(argument);
    });
    expect(args[0].bodyUsed).toBe(false);
    expect(response.bodyUsed).toBe(false);
  });
  it('isolates concurrent log contexts and emits only the 5xx status', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    adapterFetch.mockImplementation(async (_request, _env, context) => {
      await Promise.resolve();
      expect(serverLogContext.getStore()).toBe(context);
      return new Response(null, { status: 503 });
    });
    const run = () => pagesWorker.fetch(...requestArgs('https://tarkovtracker.org/private'));
    await Promise.all([run(), run()]);
    expect(serverLogContext.getStore()).toBeUndefined();
    expect(log.mock.calls).toEqual(Array(2).fill(['[monitor] pages_5xx', { status: 503 }]));
  });
  it('preserves the installed adapter scheduled callback', () => {
    expect(pagesWorker.scheduled).toBe(adapterScheduled);
  });
  it('returns retirement before the adapter or any body consumption', async () => {
    const args = requestArgs('https://tarkovtracker.org/api/progress', {
      method: 'POST',
      body: 'unread',
    });
    const response = await pagesWorker.fetch(...args);
    expect(response.status).toBe(410);
    expect(args[0].bodyUsed).toBe(false);
    expect(adapterFetch).not.toHaveBeenCalled();
  });
});
