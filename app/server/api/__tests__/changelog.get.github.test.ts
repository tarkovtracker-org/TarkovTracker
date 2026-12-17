// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { H3Event } from 'h3';
const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  fetch: vi.fn(),
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  config: {
    githubTimeoutMs: 1000,
    githubToken: '' as unknown,
    public: { appUrl: 'https://tracker.test', githubOwner: 'owner', githubRepo: 'repo' },
  },
}));
vi.mock('h3', async (original) => ({
  ...(await original<typeof import('h3')>()),
  getQuery: mocks.query,
  setResponseHeaders: vi.fn(),
}));
vi.mock('@/server/utils/logger', () => ({ createLogger: () => mocks.log }));
mockNuxtImport('useRuntimeConfig', () => () => mocks.config);
const event = {} as H3Event;
const BASE = 'https://api.github.com/repos/owner/repo';
const RELEASES_URL = `${BASE}/releases?per_page=2`;
const COMMITS_URL = `${BASE}/commits?per_page=100&page=1`;
const json = (data: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(data), init);
const loadHandler = async () => (await import('@/server/api/changelog.get')).default;
const run = async () => (await loadHandler())(event);
const requests = () => mocks.fetch.mock.calls.map(([url]) => String(url));
type Route = (url: string) => Response | Promise<Response> | undefined;
const route = (handler: Route) =>
  mocks.fetch.mockImplementation(async (url: string) => {
    const response = await handler(url);
    if (response) return response;
    if (url.includes('/releases?') || url.includes('/commits?')) return json([]);
    return json({});
  });
const release = (fields: Record<string, unknown>) => ({ body: '- Improved maps', ...fields });
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-09-06T12:00:00Z'));
  vi.stubGlobal('caches', undefined);
  vi.stubGlobal('fetch', mocks.fetch);
  mocks.query.mockReturnValue({ limit: 5, releases: 2 });
  mocks.config.githubToken = '';
  route(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
describe('changelog GitHub requests', () => {
  it('sends anonymous GitHub API headers without a token', async () => {
    mocks.config.githubToken = 42;
    await run();
    expect(mocks.fetch).toHaveBeenCalledWith(RELEASES_URL, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'TarkovTracker' },
      signal: expect.any(AbortSignal),
    });
  });
  it.each([
    ['a network error', new TypeError('network down'), false, 'network down'],
    ['a thrown string', 'offline', false, 'offline'],
    ['an abort error', Object.assign(new Error('stop'), { name: 'AbortError' }), true, 'stop'],
    ['an abort exception', new DOMException('Timed out', 'AbortError'), true, 'Timed out'],
  ])('logs %s', async (_label, failure, aborted, error) => {
    route((url) => (url === RELEASES_URL ? Promise.reject(failure) : undefined));
    await run();
    expect(mocks.log.error).toHaveBeenCalledWith(
      aborted
        ? '[Changelog] GitHub request timed out.'
        : '[Changelog] Network error fetching GitHub data.',
      { url: RELEASES_URL, timeoutMs: 1000, aborted, error }
    );
  });
  it.each([
    [403, {}, null, null],
    [429, { 'x-ratelimit-remaining': '3' }, '3', null],
    [200, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1790000000' }, '0', 1790000000],
  ])('logs rate limiting for status %i', async (status, headers, remaining, reset) => {
    route((url) => (url === RELEASES_URL ? json([], { status, headers }) : undefined));
    await run();
    expect(mocks.log.warn).toHaveBeenCalledWith('[Changelog] GitHub rate limit reached.', {
      url: RELEASES_URL,
      status,
      rateLimitRemaining: remaining,
      rateLimitReset: reset === null ? null : new Date(reset * 1000).toISOString(),
    });
  });
  it('fails the whole response when a rate-limit reset header is not a timestamp', async () => {
    route((url) =>
      url === RELEASES_URL
        ? json([], { status: 403, headers: { 'x-ratelimit-reset': 'soon' } })
        : undefined
    );
    await expect(run()).resolves.toEqual({
      source: 'commits',
      items: [],
      hasMore: false,
      error: 'Failed to fetch changelog',
    });
    expect(mocks.log.error).toHaveBeenCalledWith('[Changelog] Failed to build changelog.', {
      error: 'Invalid time value',
    });
    expect(requests()).toEqual([RELEASES_URL]);
  });
  it('logs a truncated body for other non-OK responses', async () => {
    route((url) =>
      url === RELEASES_URL ? new Response('x'.repeat(250), { status: 500 }) : undefined
    );
    await run();
    expect(mocks.log.warn).toHaveBeenCalledWith('[Changelog] Non-OK response from GitHub.', {
      url: RELEASES_URL,
      status: 500,
      body: `${'x'.repeat(200)}...`,
    });
  });
  it('logs unparseable successful responses', async () => {
    route((url) => (url === RELEASES_URL ? new Response('{broken') : undefined));
    await run();
    expect(mocks.log.error).toHaveBeenCalledWith('[Changelog] Failed to parse GitHub response.', {
      url: RELEASES_URL,
      error: expect.stringContaining('JSON'),
    });
  });
});
describe('changelog release items', () => {
  it('prefers names, falls back to creation dates and compares against the next release', async () => {
    route((url) => {
      if (url.includes('/releases?'))
        return json([
          release({ name: '**Big** update', tag_name: 'v3', created_at: '2026-09-05T01:00:00Z' }),
          release({ tag_name: 'v2', body: '' }),
          release({ tag_name: 'v1', published_at: '2026-09-01T00:00:00Z' }),
        ]);
      if (url.endsWith('/compare/v2...v3')) return json({ files: [{ deletions: 4 }] });
      return undefined;
    });
    mocks.query.mockReturnValue({ limit: 5, releases: 3 });
    const response = await run();
    expect(response.items).toEqual([
      {
        date: '2026-09-05',
        label: 'Big update',
        bullets: [{ text: 'Improved maps.' }],
        stats: { additions: 0, deletions: 4 },
      },
      { date: '2026-09-01', label: 'v1', bullets: [{ text: 'Improved maps.' }], stats: undefined },
    ]);
    expect(requests()).toContain(`${BASE}/compare/v2...v3`);
  });
  it('skips stats without both tags and hides unlabeled empty releases', async () => {
    route((url) =>
      url.includes('/releases?')
        ? json([
            release({ name: 'Untagged', published_at: '2026-09-05T00:00:00Z' }),
            release({ tag_name: '', published_at: '2026-09-04T00:00:00Z' }),
            release({ tag_name: 'v0', published_at: '2026-09-03T00:00:00Z', body: null }),
          ])
        : undefined
    );
    mocks.query.mockReturnValue({ limit: 5, releases: 3 });
    const response = await run();
    expect(response.items.slice(0, 3)).toEqual([
      { date: '2026-09-05', label: 'Untagged', bullets: [{ text: 'Improved maps.' }] },
      { date: '2026-09-04', label: undefined, bullets: [{ text: 'Improved maps.' }] },
      { date: '2026-09-03', label: 'v0', bullets: [{ text: 'V0.' }] },
    ]);
    expect(requests().some((url) => url.includes('/compare/'))).toBe(false);
  });
});
describe('changelog commit items', () => {
  it('uses committer dates and skips commits without a day, SHA or visible message', async () => {
    route((url) => {
      if (url === COMMITS_URL)
        return json([
          {
            sha: 'a',
            commit: { message: 'fix: maps', committer: { date: '2026-09-04T00:00:00Z' } },
          },
          { sha: 'b', commit: { message: 'fix: no date', author: { date: '' } } },
          { commit: { message: 'fix: no sha', author: { date: '2026-09-04T00:00:00Z' } } },
          { sha: 'c', commit: { message: null, author: { date: '2026-09-04T00:00:00Z' } } },
          { sha: 'd', commit: null },
          { sha: 'e' },
        ]);
      if (url.endsWith('/commits/a')) return json({ stats: { additions: 2 } });
      return undefined;
    });
    const response = await run();
    expect(response).toEqual({
      source: 'commits',
      hasMore: false,
      items: [
        {
          date: '2026-09-04',
          bullets: [{ text: 'Fixed maps.', stats: { additions: 2, deletions: 0 } }],
          stats: { additions: 2, deletions: 0 },
        },
      ],
    });
  });
});
