// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { H3Event } from 'h3';
const mocks = vi.hoisted(() => ({
  headers: vi.fn(),
  fetch: vi.fn(),
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  config: {} as Record<string, unknown> & { public: Record<string, unknown> },
}));
vi.mock('h3', async (original) => ({
  ...(await original<typeof import('h3')>()),
  setResponseHeaders: mocks.headers,
}));
vi.mock('@/server/utils/logger', () => ({ createLogger: () => mocks.log }));
mockNuxtImport('useRuntimeConfig', () => () => mocks.config);
const event = {} as H3Event;
const BASE = 'https://api.github.com/repos/tarkovtracker-org/TarkovTracker';
const pageUrl = (page: number, base = BASE) => `${base}/contributors?per_page=100&page=${page}`;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
const user = (login: unknown, contributions: unknown = 1, extra: Record<string, unknown> = {}) => ({
  login,
  contributions,
  avatar_url: `https://avatars.test/${String(login)}`,
  html_url: `https://github.com/${String(login)}`,
  type: 'User',
  ...extra,
});
const item = (login: string, contributions: number) => ({
  avatar: `https://avatars.test/${login}`,
  contributions,
  login,
  url: `https://github.com/${login}`,
});
const fullPage = (page: number) =>
  Array.from({ length: 100 }, (_, i) => user(`user-${page}-${i}`, 1));
const loadHandler = async () => (await import('@/server/api/contributors.get')).default;
const respond = (pages: Record<number, () => Response | Promise<Response>>) => {
  mocks.fetch.mockImplementation(async (url: string) => {
    const page = Number(new URL(url).searchParams.get('page'));
    const handler = pages[page];
    if (!handler) throw new Error(`Unexpected request: ${url}`);
    return handler();
  });
};
beforeEach(() => {
  vi.resetModules();
  mocks.config = { public: {} };
  vi.stubGlobal('fetch', mocks.fetch);
});
afterEach(() => {
  vi.unstubAllGlobals();
});
describe('contributors endpoint request', () => {
  it('serves the build snapshot without GitHub traffic and preserves configured exclusions', async () => {
    mocks.config = {
      githubContributorsSnapshot: {
        repository: 'tarkovtracker-org/TarkovTracker',
        items: [item('alice', 3), item('bob', 2)],
      },
      githubContributorsExclude: 'BOB',
      public: { githubOwner: 'TarkovTracker-Org', githubRepo: 'tarkovtracker' },
    };
    expect(await (await loadHandler())(event)).toEqual({ items: [item('alice', 3)] });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it('does not serve the official snapshot for a different configured repository', async () => {
    mocks.config = {
      githubContributorsSnapshot: {
        repository: 'tarkovtracker-org/TarkovTracker',
        items: [item('alice', 3)],
      },
      public: { githubOwner: 'other' },
    };
    respond({ 1: () => json([user('bob', 2)]) });
    expect(await (await loadHandler())(event)).toEqual({ items: [item('bob', 2)] });
    expect(mocks.fetch).toHaveBeenCalledOnce();
  });
  it('requests the default repository anonymously with default caching', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    respond({ 1: () => json([user('alice', 3)]) });
    const response = await (await loadHandler())(event);
    expect(response).toEqual({ items: [item('alice', 3)] });
    expect(mocks.fetch).toHaveBeenCalledWith(pageUrl(1), {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'TarkovTracker-Contributors',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: expect.any(AbortSignal),
    });
    expect(timeout).toHaveBeenCalledWith(8000);
    expect(mocks.headers).toHaveBeenCalledWith(event, {
      'Cache-Control': 'public, max-age=1800, s-maxage=1800',
    });
  });
  it('uses trimmed, encoded repository settings and a bearer token', async () => {
    mocks.config = {
      githubToken: ' fixture-token ',
      public: { githubOwner: ' my org ', githubRepo: 'repo/name' },
    };
    const base = 'https://api.github.com/repos/my%20org/repo%2Fname';
    respond({ 1: () => json([]) });
    await expect((await loadHandler())(event)).resolves.toEqual({ items: [] });
    expect(mocks.fetch).toHaveBeenCalledWith(pageUrl(1, base), {
      headers: expect.objectContaining({ Authorization: 'Bearer fixture-token' }),
      signal: expect.any(AbortSignal),
    });
  });
  it.each([
    [{ githubOwner: '   ', githubRepo: 42 }, BASE],
    [{ githubOwner: 'owner' }, 'https://api.github.com/repos/owner/TarkovTracker'],
  ])('falls back from unusable repository settings %j', async (settings, base) => {
    mocks.config = { githubToken: 123, public: settings };
    respond({ 1: () => json([]) });
    await (
      await loadHandler()
    )(event);
    expect(mocks.fetch).toHaveBeenCalledWith(pageUrl(1, base), {
      headers: expect.not.objectContaining({ Authorization: expect.anything() }),
      signal: expect.any(AbortSignal),
    });
  });
  it.each([
    [undefined, 1800],
    ['abc', 1800],
    ['   ', 1800],
    [Number.POSITIVE_INFINITY, 1800],
    [1000, 60],
    [' 120500 ', 120],
    [120999, 120],
    ['1e5', 100],
    [10 ** 12, 86400],
  ])('derives the cache lifetime from %j as %i seconds', async (cacheTtl, seconds) => {
    mocks.config = { githubContributorsCacheTtlMs: cacheTtl, public: {} };
    respond({ 1: () => json([]) });
    await (
      await loadHandler()
    )(event);
    expect(mocks.headers).toHaveBeenCalledWith(event, {
      'Cache-Control': `public, max-age=${seconds}, s-maxage=${seconds}`,
    });
  });
  it.each([
    [50, 1000],
    ['30000', 20000],
    ['2500', 2500],
    [Number.NaN, 8000],
    [true, 8000],
  ])('clamps the GitHub timeout %j to %i ms', async (githubTimeoutMs, expected) => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    mocks.config = { githubTimeoutMs, public: {} };
    respond({ 1: () => json([]) });
    await (
      await loadHandler()
    )(event);
    expect(timeout).toHaveBeenCalledWith(expected);
  });
});
describe('contributors endpoint normalization', () => {
  it('excludes bots, release automation, blank logins and configured logins', async () => {
    mocks.config = { githubContributorsExclude: ' ExcludedUser , ,other ', public: {} };
    respond({
      1: () =>
        json([
          user('alice', 5),
          user('claude', 50),
          user('Claude[bot]', 50),
          user('renovate', 50, { type: 'Bot' }),
          user('helper', 50, { type: 'bot' }),
          user('My-Semantic-Release-Helper', 50),
          user('   ', 50),
          user(null, 50),
          user(42, 50),
          user('excludeduser', 50),
          user('OTHER', 50),
          user('bob', 2, { type: null }),
        ]),
    });
    expect((await (await loadHandler())(event)).items).toEqual([item('alice', 5), item('bob', 2)]);
  });
  it('fills missing profile fields and normalizes contribution counts', async () => {
    respond({
      1: () =>
        json([
          { login: 'no-links', contributions: '7' },
          { login: 'negative', contributions: -3, avatar_url: '', html_url: null },
          { login: 'invalid', contributions: 'many' },
          { login: 'missing' },
        ]),
    });
    expect((await (await loadHandler())(event)).items).toEqual([
      { avatar: '', contributions: 7, login: 'no-links', url: 'https://github.com/no-links' },
      { avatar: '', contributions: 0, login: 'invalid', url: 'https://github.com/invalid' },
      { avatar: '', contributions: 0, login: 'missing', url: 'https://github.com/missing' },
      { avatar: '', contributions: 0, login: 'negative', url: 'https://github.com/negative' },
    ]);
  });
  it('keeps the strongest duplicate login and sorts by contributions then login', async () => {
    respond({
      1: () =>
        json([
          user('Bob', 3),
          user('zed', 9),
          user('alice', 4),
          user('ALICE', 9),
          user('bob', 3),
          user('Adam', 3),
          user('carol', 3),
        ]),
    });
    expect((await (await loadHandler())(event)).items).toEqual([
      item('ALICE', 9),
      item('zed', 9),
      item('Adam', 3),
      item('Bob', 3),
      item('carol', 3),
    ]);
  });
  it('fails the request when GitHub returns a null contributor', async () => {
    respond({ 1: () => json([null]) });
    await expect((await loadHandler())(event)).rejects.toThrow(TypeError);
  });
});
describe('contributors endpoint pagination', () => {
  const requested = () => mocks.fetch.mock.calls.map(([url]) => String(url));
  it('follows full pages until a short page', async () => {
    respond({ 1: () => json(fullPage(1)), 2: () => json([user('last', 1)]) });
    const response = await (await loadHandler())(event);
    expect(response.items).toHaveLength(101);
    expect(requested()).toEqual([pageUrl(1), pageUrl(2)]);
  });
  it('stops after ten full pages', async () => {
    mocks.fetch.mockImplementation(async (url: string) =>
      json(fullPage(Number(new URL(url).searchParams.get('page'))))
    );
    const response = await (await loadHandler())(event);
    expect(response.items).toHaveLength(1000);
    expect(requested()).toHaveLength(10);
  });
  it('returns partial results when a later page fails', async () => {
    respond({ 1: () => json(fullPage(1)), 2: () => json({ message: 'boom' }, 502) });
    const response = await (await loadHandler())(event);
    expect(response).toEqual({ items: expect.any(Array) });
    expect(response.items).toHaveLength(100);
    expect(mocks.log.warn).toHaveBeenCalledWith('GitHub contributors request failed.', {
      status: 502,
      url: pageUrl(2),
    });
    expect(mocks.log.warn).toHaveBeenCalledWith(
      'GitHub contributors pagination failed; returning partial results.',
      { page: 2, url: pageUrl(2) }
    );
  });
  it('reports a failed first page as an error response', async () => {
    respond({ 1: () => json({ message: 'rate limited' }, 403) });
    await expect((await loadHandler())(event)).resolves.toEqual({
      items: [],
      error: 'Failed to fetch contributors',
    });
    expect(mocks.log.warn).toHaveBeenCalledWith('GitHub contributors request failed.', {
      status: 403,
      url: pageUrl(1),
    });
    expect(mocks.log.warn).toHaveBeenLastCalledWith('Failed to fetch contributors from GitHub.', {
      owner: 'tarkovtracker-org',
      repo: 'TarkovTracker',
    });
  });
  it('rejects non-array pages', async () => {
    respond({ 1: () => json({ items: [] }) });
    await expect((await loadHandler())(event)).resolves.toMatchObject({
      error: 'Failed to fetch contributors',
    });
    expect(mocks.log.warn).toHaveBeenCalledWith('GitHub contributors response is not an array.', {
      url: pageUrl(1),
    });
  });
  it.each([
    ['a network error', () => Promise.reject(new TypeError('network down')), 'network down'],
    ['a thrown string', () => Promise.reject('offline'), 'offline'],
    ['invalid JSON', () => new Response('not json'), expect.stringContaining('JSON')],
  ])('logs %s while fetching a page', async (_label, page, message) => {
    respond({ 1: page as () => Promise<Response> });
    await expect((await loadHandler())(event)).resolves.toMatchObject({
      error: 'Failed to fetch contributors',
    });
    expect(mocks.log.error).toHaveBeenCalledWith('Failed to fetch contributor page.', {
      error: message,
      url: pageUrl(1),
    });
  });
});
