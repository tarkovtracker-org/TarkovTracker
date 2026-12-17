// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref, type Ref } from 'vue';
import {
  buildGitHubCommitItems,
  buildGitHubReleaseItems,
  createGitHubPayloadCache,
  parseHeaderValue,
  serverChangelogItems,
  toRateLimitState,
  useDashboardChangelogSources,
  withRateLimitDetails,
} from '@/features/dashboard/changelogSources';
type FetchOptions = Record<string, (context: Record<string, unknown>) => void> & {
  key: string;
  query: Record<string, number>;
};
type Request = { url: string; options: FetchOptions; data: Ref<unknown>; error: Ref<unknown> };
type Handler = (request: Request) => void | Promise<void>;
const state = vi.hoisted(() => ({
  config: { public: {} as Record<string, string> },
  handlers: {} as Record<string, Handler>,
  requests: [] as unknown[],
  log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/utils/logger', () => ({ logger: state.log }));
mockNuxtImport('useRuntimeConfig', () => () => state.config);
mockNuxtImport('useFetch', () => (url: string, options: FetchOptions) => {
  const request: Request = { url, options, data: ref(null), error: ref(undefined) };
  state.requests.push(request);
  return {
    data: request.data,
    error: request.error,
    refresh: async () => {
      request.data.value = null;
      request.error.value = undefined;
      await state.handlers[options.key]?.(request);
    },
  };
});
const NOW = Date.parse('2026-09-10T12:00:00Z');
const RELEASES_URL = 'https://api.github.com/repos/tarkovtracker-org/TarkovTracker/releases';
const COMMITS_URL = 'https://api.github.com/repos/tarkovtracker-org/TarkovTracker/commits';
const SERVER = 'dashboard-changelog-server';
const RELEASES = 'dashboard-changelog-github-releases';
const COMMITS = 'dashboard-changelog-github-commits';
const cacheKey = (url: string) => `dashboard-changelog-cache:${url}`;
const release = (tag: string, day: string, extra: Record<string, unknown> = {}) => ({
  tag_name: tag,
  published_at: `${day}T10:00:00Z`,
  body: '- Fixed maps',
  ...extra,
});
const commit = (message: unknown, date: unknown, committerDate?: unknown) => ({
  commit: { message, author: { date }, committer: { date: committerDate } },
});
const respond =
  (status: number, payload: unknown, headers: Record<string, string> = {}): Handler =>
  ({ options, data, error }) => {
    const response = { status, headers: new Headers(headers), _data: payload };
    options.onResponse?.({ response });
    if (status >= 400) {
      options.onResponseError?.({ response });
      error.value = { statusCode: status };
      return;
    }
    data.value = payload;
  };
const failRequest =
  (failure: unknown): Handler =>
  ({ options, error }) => {
    options.onRequestError?.({ error: failure });
    error.value = failure;
  };
const storeCache = (url: string, data: unknown[], timestamp = NOW - 60_000) =>
  localStorage.setItem(cacheKey(url), JSON.stringify({ timestamp, data }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  localStorage.clear();
  state.config = { public: {} };
  state.handlers = {};
  state.requests = [];
});
afterEach(() => {
  vi.useRealTimers();
});
describe('parseHeaderValue', () => {
  it.each([null, undefined, '', 'x-ratelimit-remaining: 5', 5])('ignores %j', (headers) => {
    expect(parseHeaderValue(headers, 'x-ratelimit-remaining')).toBeNull();
  });
  it('reads Headers-like objects through get', () => {
    expect(parseHeaderValue(new Headers({ 'X-Test': '1' }), 'x-test')).toBe('1');
    expect(parseHeaderValue(new Headers(), 'x-test')).toBeNull();
    expect(parseHeaderValue(new Map([['x-test', '2']]), 'x-test')).toBe('2');
    expect(parseHeaderValue(new Map(), 'x-test')).toBeUndefined();
  });
  it('reads plain records case-insensitively, using the first array value', () => {
    const headers = { 'X-Test': ['3', '4'], Other: 'x', Empty: [], Missing: undefined };
    expect(parseHeaderValue(headers, 'x-test')).toBe('3');
    expect(parseHeaderValue(headers, 'OTHER')).toBe('x');
    expect(parseHeaderValue(headers, 'empty')).toBeNull();
    expect(parseHeaderValue(headers, 'missing')).toBeNull();
    expect(parseHeaderValue(headers, 'absent')).toBeNull();
  });
});
describe('rate limit details', () => {
  it('parses rate-limit headers, treating missing ones as zero', () => {
    const headers = new Headers({ 'x-ratelimit-remaining': '7', 'x-ratelimit-reset': 'soon' });
    expect(toRateLimitState({ status: 200, headers })).toEqual({
      remaining: 7,
      resetEpoch: null,
      status: 200,
    });
    expect(toRateLimitState({})).toEqual({ remaining: 0, resetEpoch: 0, status: null });
  });
  it('appends the state and a readable reset time to log details', () => {
    expect(
      withRateLimitDetails({ remaining: 1, resetEpoch: 1790000000, status: 403 }, { url: 'u' })
    ).toEqual({
      url: 'u',
      status: 403,
      remaining: 1,
      resetEpoch: 1790000000,
      resetAt: '2026-09-21T14:13:20.000Z',
    });
    expect(withRateLimitDetails({ remaining: null, resetEpoch: 1e20, status: null }, {})).toEqual({
      status: null,
      remaining: null,
      resetEpoch: 1e20,
      resetAt: null,
    });
    expect(
      withRateLimitDetails({ remaining: null, resetEpoch: null, status: null }, {}).resetAt
    ).toBeNull();
  });
});
describe('createGitHubPayloadCache', () => {
  it('serves writes from memory and mirrors them to localStorage', () => {
    const cache = createGitHubPayloadCache();
    cache.write('u', [{ id: 1 }]);
    expect(JSON.parse(localStorage.getItem(cacheKey('u')) ?? 'null')).toEqual({
      timestamp: NOW,
      data: [{ id: 1 }],
    });
    localStorage.clear();
    expect(cache.read('u')).toEqual([{ id: 1 }]);
  });
  it('reads fresh stored entries once and keeps them in memory', () => {
    storeCache('u', [{ id: 2 }]);
    const cache = createGitHubPayloadCache();
    expect(cache.read('u')).toEqual([{ id: 2 }]);
    localStorage.clear();
    expect(cache.read('u')).toEqual([{ id: 2 }]);
    expect(createGitHubPayloadCache().read('u')).toBeNull();
  });
  it('expires memory entries after 15 minutes and falls back to storage', () => {
    const cache = createGitHubPayloadCache();
    cache.write('u', [{ id: 3 }]);
    storeCache('u', [{ id: 4 }], NOW + 10 * 60_000);
    vi.setSystemTime(NOW + 15 * 60_000);
    expect(cache.read('u')).toEqual([{ id: 4 }]);
  });
  it.each([
    ['an expired entry', JSON.stringify({ timestamp: NOW - 15 * 60_000, data: [] })],
    ['a missing timestamp', JSON.stringify({ data: [] })],
    ['non-array data', JSON.stringify({ timestamp: NOW, data: {} })],
    ['null', 'null'],
    ['a number', '5'],
  ])('removes %s from storage', (_label, raw) => {
    localStorage.setItem(cacheKey('u'), raw);
    expect(createGitHubPayloadCache().read('u')).toBeNull();
    expect(localStorage.getItem(cacheKey('u'))).toBeNull();
    expect(state.log.warn).not.toHaveBeenCalled();
  });
  it('logs unreadable storage entries without removing them', () => {
    localStorage.setItem(cacheKey('u'), '{broken');
    expect(createGitHubPayloadCache().read('u')).toBeNull();
    expect(localStorage.getItem(cacheKey('u'))).toBe('{broken');
    expect(state.log.warn).toHaveBeenCalledWith(
      '[DashboardChangelog] Failed to read changelog cache entry.',
      { url: 'u', err: expect.any(SyntaxError) }
    );
  });
  it('logs storage write failures but keeps the memory copy', () => {
    const failure = new Error('quota');
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      removeItem: () => undefined,
      setItem: () => {
        throw failure;
      },
    });
    const cache = createGitHubPayloadCache();
    cache.write('u', [{ id: 5 }]);
    vi.unstubAllGlobals();
    expect(cache.read('u')).toEqual([{ id: 5 }]);
    expect(state.log.warn).toHaveBeenCalledWith(
      '[DashboardChangelog] Failed to persist changelog cache entry.',
      { url: 'u', err: failure }
    );
  });
});
describe('buildGitHubReleaseItems', () => {
  it('keeps the first three published releases with dated bullets', () => {
    const items = buildGitHubReleaseItems([
      release('draft', '2026-09-09', { draft: true }),
      null as unknown as Record<string, unknown>,
      release('v5', '2026-09-08', { name: '**Big** release', draft: 'yes' }),
      release('v4', '', { published_at: null, created_at: '2026-09-07T00:00:00Z', body: '' }),
      release('v3', '', { published_at: '', body: '- Added things' }),
      release('v2', '2026-09-05'),
    ]);
    expect(items).toEqual([
      { date: '2026-09-08', label: 'Big release', bullets: ['Fixed maps.'] },
      { date: '2026-09-07', label: 'v4', bullets: ['V4.'] },
    ]);
  });
  it('caps bullets, drops empty labels and coerces unexpected field types', () => {
    const body = Array.from({ length: 7 }, (_, i) => `- Item ${i + 1}`).join('\n');
    expect(
      buildGitHubReleaseItems([
        release('', '', { published_at: 20260905, name: '', body }),
        release('v1', '2026-09-01', { body: '* **ci:** internal' }),
      ])
    ).toEqual([
      {
        date: '20260905',
        label: undefined,
        bullets: ['Item 1.', 'Item 2.', 'Item 3.', 'Item 4.', 'Item 5.'],
      },
    ]);
  });
});
describe('buildGitHubCommitItems', () => {
  it('groups visible commits by first-seen day with per-day and total caps', () => {
    const commits = [
      null as unknown as Record<string, unknown>,
      { commit: 'weird' },
      commit('fix: one', '2026-09-05T01:00:00Z'),
      commit('feat: two', null, '2026-09-04T01:00:00Z'),
      commit('chore: hidden', '2026-09-04T01:00:00Z'),
      commit('Revert "fix: one"', '2026-09-04T01:00:00Z'),
      commit('fix: undated', ''),
      commit('Updates the docs', 0, '2026-09-03T00:00:00Z'),
      ...Array.from({ length: 7 }, (_, i) => commit(`fix: same day ${i}`, '2026-09-02')),
      commit('fix: after cap', '2026-09-01'),
      commit('fix: tenth', '2026-08-31'),
      commit(42, '2026-08-30'),
    ];
    expect(buildGitHubCommitItems(commits)).toEqual([
      { date: '2026-09-05', bullets: ['Fixed one.'] },
      { date: '2026-09-04', bullets: ['Added two.'] },
      { date: '2026-09-03', bullets: ['Updated the docs.'] },
      {
        date: '2026-09-02',
        bullets: [0, 1, 2, 3, 4].map((i) => `Fixed same day ${i}.`),
      },
      { date: '2026-09-01', bullets: ['Fixed after cap.'] },
      { date: '2026-08-31', bullets: ['Fixed tenth.'] },
    ]);
  });
  it('coerces numeric dates to strings', () => {
    expect(buildGitHubCommitItems([commit('fix: numeric', 20260905123)])).toEqual([
      { date: '2026090512', bullets: ['Fixed numeric.'] },
    ]);
  });
});
describe('serverChangelogItems', () => {
  it('returns usable items and logs unusable responses', () => {
    const items = [{ date: '2026-09-01', bullets: ['A'] }];
    expect(serverChangelogItems({ source: 'commits', items, hasMore: false })).toBe(items);
    expect(serverChangelogItems(undefined)).toBeNull();
    expect(state.log.error).toHaveBeenLastCalledWith(
      '[DashboardChangelog] fetchServerItems invalid response shape.',
      { data: undefined, url: '/api/changelog' }
    );
    const failed = { source: 'commits' as const, items: [], hasMore: false, error: 'Failed' };
    expect(serverChangelogItems(failed)).toBeNull();
    expect(state.log.error).toHaveBeenLastCalledWith(
      '[DashboardChangelog] fetchServerItems response error.',
      { error: 'Failed', url: '/api/changelog' }
    );
  });
});
describe('useDashboardChangelogSources', () => {
  const requestFor = (key: string) =>
    (state.requests as Request[]).find((request) => request.options.key === key)!;
  it('creates the server, release and commit requests in order without fetching', () => {
    state.config = { public: { githubOwner: 'own', githubRepo: 'rep' } };
    useDashboardChangelogSources();
    expect(
      (state.requests as Request[]).map(({ url, options }) => [
        url,
        options.key,
        options.query,
        options.immediate,
        options.server,
      ])
    ).toEqual([
      ['/api/changelog', SERVER, { limit: 10 }, false, false],
      ['https://api.github.com/repos/own/rep/releases', RELEASES, { per_page: 3 }, false, false],
      ['https://api.github.com/repos/own/rep/commits', COMMITS, { per_page: 40 }, false, false],
    ]);
  });
  it('returns server items and logs server failures', async () => {
    const items = [{ date: '2026-09-01', bullets: ['A'] }];
    const { fetchServerItems } = useDashboardChangelogSources();
    state.handlers[SERVER] = ({ data }) => {
      data.value = { items };
    };
    await expect(fetchServerItems()).resolves.toEqual(items);
    state.handlers[SERVER] = ({ options, error }) => {
      options.onResponseError?.({ response: { status: 502 } });
      options.onRequestError?.({ error: 'offline' });
      error.value = new Error('offline');
    };
    await expect(fetchServerItems()).resolves.toBeNull();
    expect(state.log.error).toHaveBeenCalledWith('[DashboardChangelog] fetchServerItems failed.', {
      status: 502,
      url: '/api/changelog',
    });
    expect(state.log.error).toHaveBeenCalledWith('[DashboardChangelog] fetchServerItems error.', {
      err: 'offline',
    });
    const failure = new TypeError('exploded');
    state.handlers[SERVER] = () => {
      throw failure;
    };
    await expect(fetchServerItems()).resolves.toBeNull();
    expect(state.log.error).toHaveBeenLastCalledWith(
      '[DashboardChangelog] fetchServerItems error.',
      {
        message: 'exploded',
        stack: failure.stack,
      }
    );
  });
  it('uses fresh releases when the rate limit is healthy', async () => {
    const { fetchGithubItems } = useDashboardChangelogSources();
    state.handlers[RELEASES] = respond(200, [release('v1', '2026-09-01')], {
      'x-ratelimit-remaining': '50',
    });
    await expect(fetchGithubItems()).resolves.toEqual([
      { date: '2026-09-01', label: 'v1', bullets: ['Fixed maps.'] },
    ]);
    expect(state.log.warn).not.toHaveBeenCalled();
    expect(requestFor(COMMITS)).toBeDefined();
    expect(localStorage.getItem(cacheKey(RELEASES_URL))).not.toBeNull();
  });
  it('prefers the cached copy when few requests remain', async () => {
    const { fetchGithubItems } = useDashboardChangelogSources();
    state.handlers[RELEASES] = respond(200, [release('v1', '2026-09-01')], {
      'x-ratelimit-remaining': '2',
      'x-ratelimit-reset': '1790000000',
    });
    await expect(fetchGithubItems()).resolves.toHaveLength(1);
    expect(state.log.warn).toHaveBeenCalledWith(
      '[DashboardChangelog] Using cached GitHub releases data.',
      {
        url: RELEASES_URL,
        status: 200,
        remaining: 2,
        resetEpoch: 1790000000,
        resetAt: '2026-09-21T14:13:20.000Z',
      }
    );
  });
  it('falls back to cached releases when the request fails', async () => {
    storeCache(RELEASES_URL, [release('cached', '2026-08-01')]);
    const { fetchGithubItems } = useDashboardChangelogSources();
    const failure = new Error('offline');
    state.handlers[RELEASES] = failRequest(failure);
    await expect(fetchGithubItems()).resolves.toEqual([
      { date: '2026-08-01', label: 'cached', bullets: ['Fixed maps.'] },
    ]);
    const emptyState = { status: null, remaining: null, resetEpoch: null, resetAt: null };
    expect(state.log.error).toHaveBeenCalledWith(
      '[DashboardChangelog] fetchGithubItems releases error.',
      {
        url: RELEASES_URL,
        hasCachedData: true,
        ...emptyState,
        message: 'offline',
        stack: failure.stack,
      }
    );
    expect(state.log.warn).toHaveBeenCalledWith(
      '[DashboardChangelog] Using cached GitHub releases data.',
      { url: RELEASES_URL, ...emptyState }
    );
  });
  it('moves on to commits after rate-limited releases', async () => {
    const { fetchGithubItems } = useDashboardChangelogSources();
    state.handlers[RELEASES] = respond(
      403,
      { message: 'limited' },
      { 'x-ratelimit-remaining': '0' }
    );
    state.handlers[COMMITS] = respond(200, [commit('fix: maps', '2026-09-02')], {
      'x-ratelimit-remaining': '30',
    });
    await expect(fetchGithubItems()).resolves.toEqual([
      { date: '2026-09-02', bullets: ['Fixed maps.'] },
    ]);
    const limited = {
      status: 403,
      remaining: 0,
      resetEpoch: 0,
      resetAt: '1970-01-01T00:00:00.000Z',
    };
    expect(state.log.error).toHaveBeenCalledWith(
      '[DashboardChangelog] fetchGithubItems releases rate-limited.',
      { url: RELEASES_URL, hasCachedData: false, ...limited }
    );
    expect(state.log.error).toHaveBeenCalledWith(
      '[DashboardChangelog] fetchGithubItems releases failed without cache.',
      { url: RELEASES_URL, ...limited }
    );
  });
  it('returns null when releases and commits both fail without cache', async () => {
    const { fetchGithubItems } = useDashboardChangelogSources();
    state.handlers[RELEASES] = respond(500, { message: 'boom' }, { 'x-ratelimit-remaining': '9' });
    state.handlers[COMMITS] = failRequest('offline');
    await expect(fetchGithubItems()).resolves.toBeNull();
    expect(state.log.error.mock.calls.map(([message]) => message)).toEqual([
      '[DashboardChangelog] fetchGithubItems releases failed.',
      '[DashboardChangelog] fetchGithubItems releases failed without cache.',
      '[DashboardChangelog] fetchGithubItems commits error.',
      '[DashboardChangelog] fetchGithubItems commits failed without cache.',
    ]);
    expect(state.log.error).toHaveBeenCalledWith(
      '[DashboardChangelog] fetchGithubItems commits error.',
      expect.objectContaining({ url: COMMITS_URL, hasCachedData: false, err: 'offline' })
    );
  });
  it('logs unexpected GitHub failures', async () => {
    const { fetchGithubItems } = useDashboardChangelogSources();
    state.handlers[RELEASES] = () => {
      throw new Error('exploded');
    };
    await expect(fetchGithubItems()).resolves.toBeNull();
    expect(state.log.error).toHaveBeenCalledWith('[DashboardChangelog] fetchGithubItems error.', {
      message: 'exploded',
      stack: expect.any(String),
    });
  });
});
