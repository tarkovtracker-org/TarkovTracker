import { cleanText, normalizeCommitMessage, releaseBullets } from '@/utils/changelog';
import { logger } from '@/utils/logger';
import type { Ref } from '#imports';
import type { ChangelogItem, ChangelogResponse } from '@/types/changelog';
// Entry sources for the dashboard changelog popover: the server feed, plus a client-side GitHub
// fallback (releases, then commits) with rate-limit tracking and a 15-minute cache.
type GitHubPayload = Array<Record<string, unknown>>;
type GitHubRateLimitState = {
  remaining: number | null;
  resetEpoch: number | null;
  status: number | null;
};
type GitHubCacheEntry = { timestamp: number; data: GitHubPayload };
type GitHubPayloadCache = {
  read: (url: string) => GitHubPayload | null;
  write: (url: string, data: GitHubPayload) => void;
};
type GitHubResponse = { status?: number; headers?: unknown; url?: string };
type GitHubSourceName = 'releases' | 'commits';
type GitHubSourceState = {
  name: GitHubSourceName;
  url: string;
  rateLimit: Ref<GitHubRateLimitState>;
};
type GitHubSource = GitHubSourceState & {
  request: { refresh: () => Promise<void>; data: Ref<unknown>; error: Ref<unknown> };
  build: (payload: GitHubPayload) => ChangelogItem[];
};
type GitHubSourceOptions = Pick<GitHubSource, 'name' | 'url' | 'build'> & {
  key: string;
  perPage: number;
};
type PayloadChoice = { payload: unknown; requestFailed: boolean; usedCache: boolean };
type HeaderRecord = Record<string, string | string[] | undefined>;
type HeaderGetter = { get: (key: string) => string | null };
type DatedBullet = { day: string; bullet: string };
const SERVER_CHANGELOG_KEY = 'dashboard-changelog-server';
const SERVER_CHANGELOG_URL = '/api/changelog';
const GITHUB_RELEASES_KEY = 'dashboard-changelog-github-releases';
const GITHUB_COMMITS_KEY = 'dashboard-changelog-github-commits';
const GITHUB_CACHE_KEY_PREFIX = 'dashboard-changelog-cache';
const GITHUB_CACHE_TTL_MS = 15 * 60 * 1000;
const GITHUB_RATE_LIMIT_LOW_THRESHOLD = 2;
const GITHUB_RELEASES_PER_PAGE = 3;
const GITHUB_COMMITS_PER_PAGE = 40;
const GITHUB_RELEASE_LIMIT = 3;
const GITHUB_BULLETS_PER_ITEM = 5;
const GITHUB_COMMIT_BULLET_LIMIT = 10;
const logError = (message: string, err: unknown, context: Record<string, unknown> = {}) => {
  if (err instanceof Error) {
    logger.error(message, { ...context, message: err.message, stack: err.stack });
    return;
  }
  logger.error(message, { ...context, err });
};
/** Items of a server changelog response, or null (logged) when it is unusable. */
export const serverChangelogItems = (
  data: ChangelogResponse | null | undefined
): ChangelogItem[] | null => {
  if (!data || !Array.isArray(data.items)) {
    logger.error('[DashboardChangelog] fetchServerItems invalid response shape.', {
      data,
      url: SERVER_CHANGELOG_URL,
    });
    return null;
  }
  if (data.error) {
    logger.error('[DashboardChangelog] fetchServerItems response error.', {
      error: data.error,
      url: SERVER_CHANGELOG_URL,
    });
    return null;
  }
  return data.items;
};
const useServerChangelog = () => {
  const request = useFetch<ChangelogResponse>(SERVER_CHANGELOG_URL, {
    key: SERVER_CHANGELOG_KEY,
    query: { limit: 10 },
    headers: { Accept: 'application/json' },
    immediate: false,
    server: false,
    onResponseError({ response }) {
      logger.error('[DashboardChangelog] fetchServerItems failed.', {
        status: response?.status,
        url: response?.url ?? SERVER_CHANGELOG_URL,
      });
    },
    onRequestError({ error }) {
      logError('[DashboardChangelog] fetchServerItems error.', error);
    },
  });
  return async (): Promise<ChangelogItem[] | null> => {
    try {
      await request.refresh();
      return request.error.value ? null : serverChangelogItems(request.data.value);
    } catch (err) {
      logError('[DashboardChangelog] fetchServerItems error.', err);
      return null;
    }
  };
};
const hasHeaderGetter = (headers: object): headers is HeaderGetter =>
  'get' in headers && typeof (headers as HeaderGetter).get === 'function';
const readHeaderRecord = (record: HeaderRecord, key: string): string | null => {
  const lowerKey = key.toLowerCase();
  const matchedKey = Object.keys(record).find((headerKey) => headerKey.toLowerCase() === lowerKey);
  if (!matchedKey) return null;
  const value = record[matchedKey];
  return (Array.isArray(value) ? value[0] : value) ?? null;
};
/** Header value from a `Headers`-like object or a plain record with case-insensitive keys. */
export const parseHeaderValue = (headers: unknown, key: string): string | null => {
  if (!headers || typeof headers !== 'object') return null;
  return hasHeaderGetter(headers)
    ? headers.get(key)
    : readHeaderRecord(headers as HeaderRecord, key);
};
const finiteOrNull = (value: string | null): number | null => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};
// A missing header reads as 0 (Number(null)), so a response without rate-limit headers counts
// as nearly exhausted and the cached copy is preferred.
export const toRateLimitState = (response: GitHubResponse): GitHubRateLimitState => ({
  remaining: finiteOrNull(parseHeaderValue(response.headers, 'x-ratelimit-remaining')),
  resetEpoch: finiteOrNull(parseHeaderValue(response.headers, 'x-ratelimit-reset')),
  status: response.status ?? null,
});
const formatResetAt = (resetEpoch: number | null): string | null => {
  if (resetEpoch === null) return null;
  const parsed = new Date(resetEpoch * 1000);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
};
export const withRateLimitDetails = (
  state: GitHubRateLimitState,
  extra: Record<string, unknown>
): Record<string, unknown> => ({
  ...extra,
  status: state.status,
  remaining: state.remaining,
  resetEpoch: state.resetEpoch,
  resetAt: formatResetAt(state.resetEpoch),
});
const shouldPreferCachedData = (remaining: number | null): boolean => {
  return remaining !== null && remaining >= 0 && remaining <= GITHUB_RATE_LIMIT_LOW_THRESHOLD;
};
const gitHubCacheKey = (url: string) => `${GITHUB_CACHE_KEY_PREFIX}:${url}`;
const isGitHubCacheEntry = (value: unknown): value is GitHubCacheEntry =>
  Boolean(value) &&
  Array.isArray((value as GitHubCacheEntry).data) &&
  typeof (value as GitHubCacheEntry).timestamp === 'number';
const isFreshEntry = (entry: GitHubCacheEntry, now: number): boolean =>
  now - entry.timestamp < GITHUB_CACHE_TTL_MS;
/** In-memory cache per caller, mirrored to localStorage on the client. */
export const createGitHubPayloadCache = (): GitHubPayloadCache => {
  const memory = new Map<string, GitHubCacheEntry>();
  const readMemory = (url: string, now: number): GitHubPayload | null => {
    const entry = memory.get(url);
    if (!entry) return null;
    if (isFreshEntry(entry, now)) return entry.data;
    memory.delete(url);
    return null;
  };
  // Unusable or expired stored entries are removed; unparseable JSON throws to the caller.
  const readStoredEntry = (url: string, now: number): GitHubCacheEntry | null => {
    const raw = localStorage.getItem(gitHubCacheKey(url));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (isGitHubCacheEntry(parsed) && isFreshEntry(parsed, now)) return parsed;
    localStorage.removeItem(gitHubCacheKey(url));
    return null;
  };
  const remember = (url: string, entry: GitHubCacheEntry | null): GitHubPayload | null => {
    if (!entry) return null;
    memory.set(url, entry);
    return entry.data;
  };
  const readStorage = (url: string, now: number): GitHubPayload | null => {
    if (!import.meta.client) return null;
    try {
      return remember(url, readStoredEntry(url, now));
    } catch (err) {
      logger.warn('[DashboardChangelog] Failed to read changelog cache entry.', { url, err });
      return null;
    }
  };
  const write = (url: string, data: GitHubPayload): void => {
    const entry: GitHubCacheEntry = { timestamp: Date.now(), data };
    memory.set(url, entry);
    if (!import.meta.client) return;
    try {
      localStorage.setItem(gitHubCacheKey(url), JSON.stringify(entry));
    } catch (err) {
      logger.warn('[DashboardChangelog] Failed to persist changelog cache entry.', { url, err });
    }
  };
  const read = (url: string): GitHubPayload | null => {
    const now = Date.now();
    return readMemory(url, now) ?? readStorage(url, now);
  };
  return { read, write };
};
const githubReleaseDay = (release: Record<string, unknown>): string =>
  String(release.published_at || release.created_at || '').slice(0, 10);
const githubReleaseLabel = (release: Record<string, unknown>): string =>
  cleanText(String(release.name || release.tag_name || ''));
const toGitHubReleaseItem = (release: Record<string, unknown>): ChangelogItem => {
  const date = githubReleaseDay(release);
  const label = githubReleaseLabel(release);
  const bullets = releaseBullets(release.body as string | null | undefined, label).slice(
    0,
    GITHUB_BULLETS_PER_ITEM
  );
  return { date, label: label || undefined, bullets };
};
export const buildGitHubReleaseItems = (releases: GitHubPayload): ChangelogItem[] =>
  releases
    .filter((release) => release && release.draft !== true)
    .slice(0, GITHUB_RELEASE_LIMIT)
    .map((release) => toGitHubReleaseItem(release))
    .filter((item) => item.date && item.bullets.length);
const githubCommitDetails = (commit: Record<string, unknown>): Record<string, unknown> =>
  (commit?.commit as Record<string, unknown> | undefined) ?? {};
const githubCommitDate = (details: Record<string, unknown>): unknown =>
  [
    (details.author as Record<string, unknown> | undefined)?.date,
    (details.committer as Record<string, unknown> | undefined)?.date,
  ].find(Boolean) ?? '';
const toGitHubCommitBullet = (commit: Record<string, unknown>): DatedBullet | null => {
  const details = githubCommitDetails(commit);
  const bullet = normalizeCommitMessage(details.message as string | null | undefined);
  if (!bullet) return null;
  const day = String(githubCommitDate(details)).slice(0, 10);
  return day ? { day, bullet } : null;
};
// Groups bullets by day in first-seen order, capped per day and in total.
const createCommitGroups = () => {
  const groups = new Map<string, ChangelogItem>();
  let total = 0;
  const add = (entry: DatedBullet | null): void => {
    if (!entry) return;
    const group = groups.get(entry.day) ?? { date: entry.day, bullets: [] };
    if (group.bullets.length >= GITHUB_BULLETS_PER_ITEM) return;
    group.bullets.push(entry.bullet);
    groups.set(entry.day, group);
    total += 1;
  };
  return {
    add,
    isFull: (): boolean => total >= GITHUB_COMMIT_BULLET_LIMIT,
    items: (): ChangelogItem[] => Array.from(groups.values()),
  };
};
export const buildGitHubCommitItems = (commits: GitHubPayload): ChangelogItem[] => {
  const groups = createCommitGroups();
  for (const commit of commits) {
    if (groups.isFull()) break;
    groups.add(toGitHubCommitBullet(commit));
  }
  return groups.items();
};
const responseUrl = (response: GitHubResponse | undefined, fallback: string): string =>
  response?.url ?? fallback;
const logGitHubResponseError = (
  source: GitHubSourceState,
  response: GitHubResponse | undefined,
  cache: GitHubPayloadCache
): void => {
  const details = withRateLimitDetails(source.rateLimit.value, {
    url: responseUrl(response, source.url),
    hasCachedData: Boolean(cache.read(source.url)),
  });
  const outcome = response?.status === 403 ? 'rate-limited' : 'failed';
  logger.error(`[DashboardChangelog] fetchGithubItems ${source.name} ${outcome}.`, details);
};
const logGitHubRequestError = (
  source: GitHubSourceState,
  error: unknown,
  cache: GitHubPayloadCache
): void => {
  logError(
    `[DashboardChangelog] fetchGithubItems ${source.name} error.`,
    error,
    withRateLimitDetails(source.rateLimit.value, {
      url: source.url,
      hasCachedData: Boolean(cache.read(source.url)),
    })
  );
};
const useGitHubSource = (options: GitHubSourceOptions, cache: GitHubPayloadCache): GitHubSource => {
  const source: GitHubSourceState = {
    name: options.name,
    url: options.url,
    rateLimit: ref<GitHubRateLimitState>({ remaining: null, resetEpoch: null, status: null }),
  };
  const recordRateLimit = (response: GitHubResponse | undefined): void => {
    if (response) source.rateLimit.value = toRateLimitState(response);
  };
  const request = useFetch<GitHubPayload>(options.url, {
    key: options.key,
    query: { per_page: options.perPage },
    headers: { Accept: 'application/vnd.github+json' },
    immediate: false,
    server: false,
    onResponse({ response }) {
      recordRateLimit(response);
      const payload = response._data;
      if (Array.isArray(payload)) cache.write(options.url, payload);
    },
    onResponseError({ response }) {
      recordRateLimit(response);
      logGitHubResponseError(source, response, cache);
    },
    onRequestError({ error }) {
      logGitHubRequestError(source, error, cache);
    },
  });
  return { ...source, request, build: options.build };
};
// A failed request falls back to the cache; so does a nearly exhausted rate limit.
const choosePayload = (source: GitHubSource, cached: GitHubPayload | null): PayloadChoice => {
  const requestFailed = Boolean(source.request.error.value);
  const usedCache = requestFailed || shouldPreferCachedData(source.rateLimit.value.remaining);
  return { payload: usedCache ? cached : source.request.data.value, requestFailed, usedCache };
};
const payloadLogLevel = ({ payload, requestFailed, usedCache }: PayloadChoice) => {
  if (!payload) return requestFailed ? 'error' : null;
  return usedCache ? 'warn' : null;
};
const PAYLOAD_LOG_MESSAGES = {
  error: (name: GitHubSourceName) =>
    `[DashboardChangelog] fetchGithubItems ${name} failed without cache.`,
  warn: (name: GitHubSourceName) => `[DashboardChangelog] Using cached GitHub ${name} data.`,
} as const;
const logPayloadChoice = (source: GitHubSource, choice: PayloadChoice): void => {
  const level = payloadLogLevel(choice);
  if (!level) return;
  const details = withRateLimitDetails(source.rateLimit.value, { url: source.url });
  logger[level](PAYLOAD_LOG_MESSAGES[level](source.name), details);
};
const loadGitHubItems = async (
  source: GitHubSource,
  cache: GitHubPayloadCache
): Promise<ChangelogItem[] | null> => {
  await source.request.refresh();
  const choice = choosePayload(source, cache.read(source.url));
  logPayloadChoice(source, choice);
  return Array.isArray(choice.payload) ? source.build(choice.payload) : null;
};
/** Server and GitHub entry loaders; GitHub releases win, commits are the last resort. */
export const useDashboardChangelogSources = () => {
  const runtimeConfig = useRuntimeConfig();
  const githubOwner = runtimeConfig.public.githubOwner || 'tarkovtracker-org';
  const githubRepo = runtimeConfig.public.githubRepo || 'TarkovTracker';
  const repoUrl = `https://api.github.com/repos/${githubOwner}/${githubRepo}`;
  const fetchServerItems = useServerChangelog();
  const cache = createGitHubPayloadCache();
  const releases = useGitHubSource(
    {
      name: 'releases',
      url: `${repoUrl}/releases`,
      key: GITHUB_RELEASES_KEY,
      perPage: GITHUB_RELEASES_PER_PAGE,
      build: buildGitHubReleaseItems,
    },
    cache
  );
  const commits = useGitHubSource(
    {
      name: 'commits',
      url: `${repoUrl}/commits`,
      key: GITHUB_COMMITS_KEY,
      perPage: GITHUB_COMMITS_PER_PAGE,
      build: buildGitHubCommitItems,
    },
    cache
  );
  const fetchGithubItems = async (): Promise<ChangelogItem[] | null> => {
    try {
      const releaseItems = await loadGitHubItems(releases, cache);
      return releaseItems?.length ? releaseItems : await loadGitHubItems(commits, cache);
    } catch (err) {
      logError('[DashboardChangelog] fetchGithubItems error.', err);
      return null;
    }
  };
  return { fetchServerItems, fetchGithubItems };
};
