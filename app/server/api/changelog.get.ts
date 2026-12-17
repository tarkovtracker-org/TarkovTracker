import { defineEventHandler, getQuery, setResponseHeaders } from 'h3';
import { LRUCache } from 'lru-cache';
import { readErrorBodySnippet } from '@/server/utils/fetchWithTimeout';
import { createLogger } from '@/server/utils/logger';
import {
  createSharedCacheHandle,
  readSharedCache,
  writeSharedCache,
} from '@/server/utils/sharedEdgeStore';
import {
  cleanText,
  normalizeCommitMessage,
  releaseBullets,
  releaseEntries,
  sortByDateDesc,
} from '@/utils/changelog';
import type {
  ChangelogBullet,
  ChangelogItem,
  ChangelogResponse,
  ChangelogStats,
} from '@/types/changelog';
type GitHubRelease = {
  name?: string | null;
  tag_name?: string | null;
  body?: string | null;
  published_at?: string | null;
  created_at?: string | null;
  draft?: boolean | null;
};
type GitHubCommitListItem = {
  sha?: string | null;
  commit?: {
    message?: string | null;
    author?: { date?: string | null } | null;
    committer?: { date?: string | null } | null;
  } | null;
};
type GitHubCommitDetail = {
  sha?: string | null;
  commit?: {
    message?: string | null;
    author?: { date?: string | null } | null;
    committer?: { date?: string | null } | null;
  } | null;
  stats?: {
    additions?: number;
    deletions?: number;
    total?: number;
  } | null;
};
type GitHubCompareResponse = {
  ahead_by?: number;
  behind_by?: number;
  total_commits?: number;
  files?: Array<{
    additions?: number;
    deletions?: number;
    changes?: number;
  }>;
};
type GitHubConfig = { owner: string; repo: string; baseUrl: string; timeoutMs: number };
const logger = createLogger('Changelog');
const changelogConfig = {
  DEFAULT_OWNER: 'tarkovtracker-org',
  DEFAULT_REPO: 'TarkovTracker',
  DEFAULT_LIMIT: 10,
  MAX_LIMIT: 50,
  RELEASE_LIMIT: 3,
  MAX_BULLETS_PER_GROUP: 5,
  COMMIT_PAGE_SIZE: 100,
  MAX_COMMIT_PAGES: 15,
  DEFAULT_GITHUB_TIMEOUT_MS: 8000,
  MIN_GITHUB_TIMEOUT_MS: 1000,
  MAX_GITHUB_TIMEOUT_MS: 20000,
  MAX_CACHE_KEY_LENGTH: 200, // Bound keys stored in both the local LRU and the Cache API.
};
type CacheEntry<T> = { value: T; timestamp: number };
const sharedHandle = () => createSharedCacheHandle(useRuntimeConfig().public?.appUrl);
const logCacheError: NonNullable<Parameters<typeof readSharedCache>[3]> = ({
  action,
  error,
  key,
  prefix,
}) => {
  logger.warn(`Failed to ${action} shared changelog cache.`, {
    prefix,
    key,
    error: error instanceof Error ? error.message : String(error),
  });
};
function createChangelogCache<T extends object>(prefix: string, max: number, ttlMs: number) {
  const local = new LRUCache<string, CacheEntry<T>>({ max });
  // Keep the original write time when promoting a shared hit into the local LRU.
  const fresh = (entry: CacheEntry<T> | null | undefined): entry is CacheEntry<T> =>
    Boolean(entry?.value) &&
    typeof entry?.timestamp === 'number' &&
    Date.now() - entry.timestamp < ttlMs;
  return {
    async get(key: string): Promise<T | null> {
      const cached = local.get(key);
      if (fresh(cached)) return cached.value;
      local.delete(key);
      const shared = await readSharedCache<CacheEntry<T>>(
        sharedHandle(),
        prefix,
        key,
        logCacheError
      );
      if (!fresh(shared)) return null;
      local.set(key, shared);
      return shared.value;
    },
    async set(key: string, value: T) {
      if (!key || key.length > changelogConfig.MAX_CACHE_KEY_LENGTH) return;
      const entry = { value, timestamp: Date.now() };
      local.set(key, entry);
      await writeSharedCache(sharedHandle(), prefix, key, entry, ttlMs, logCacheError);
    },
  };
}
const statsCache = createChangelogCache<ChangelogStats>('changelog-stats', 1000, 30 * 60 * 1000);
const responseCache = createChangelogCache<ChangelogResponse>(
  'changelog-response',
  100,
  5 * 60 * 1000
);
const parseNumber = (value: unknown, fallback: number): number => {
  if (Array.isArray(value)) return parseNumber(value[0], fallback);
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};
const clamp = (value: number, min: number, max: number): number => {
  return Math.min(max, Math.max(min, value));
};
const getGitHubConfig = (runtimeConfig: ReturnType<typeof useRuntimeConfig>): GitHubConfig => {
  const owner =
    (typeof runtimeConfig.public.githubOwner === 'string' &&
      runtimeConfig.public.githubOwner.trim()) ||
    changelogConfig.DEFAULT_OWNER;
  const repo =
    (typeof runtimeConfig.public.githubRepo === 'string' &&
      runtimeConfig.public.githubRepo.trim()) ||
    changelogConfig.DEFAULT_REPO;
  const baseUrl = `https://api.github.com/repos/${owner}/${repo}`;
  const timeoutMs = clamp(
    parseNumber(runtimeConfig.githubTimeoutMs, changelogConfig.DEFAULT_GITHUB_TIMEOUT_MS),
    changelogConfig.MIN_GITHUB_TIMEOUT_MS,
    changelogConfig.MAX_GITHUB_TIMEOUT_MS
  );
  return { owner, repo, baseUrl, timeoutMs };
};
const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
const isAbortFailure = (error: unknown): boolean =>
  (error instanceof DOMException && error.name === 'AbortError') ||
  (error instanceof Error && error.name === 'AbortError');
const githubRequestHeaders = (githubToken: string | undefined): Record<string, string> => {
  const trimmedToken = typeof githubToken === 'string' ? githubToken.trim() : '';
  return {
    Accept: 'application/vnd.github+json',
    ...(trimmedToken ? { Authorization: `token ${trimmedToken}` } : {}),
    'User-Agent': 'TarkovTracker',
  };
};
const logGithubRequestFailure = (url: string, timeoutMs: number, error: unknown): void => {
  const aborted = isAbortFailure(error);
  logger.error(
    aborted
      ? '[Changelog] GitHub request timed out.'
      : '[Changelog] Network error fetching GitHub data.',
    { url, timeoutMs, aborted, error: errorMessage(error) }
  );
};
// The timeout covers the request until GitHub answers; reading the body is not timed.
const requestGithub = async (
  url: string,
  githubToken: string | undefined,
  timeoutMs: number
): Promise<Response | null> => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, timeoutMs);
  try {
    return await fetch(url, {
      headers: githubRequestHeaders(githubToken),
      signal: controller.signal,
    });
  } catch (error) {
    logGithubRequestFailure(url, timeoutMs, error);
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
};
const RATE_LIMIT_STATUSES = new Set([403, 429]);
// A reset header that is not a timestamp throws here and fails the whole changelog request.
const formatRateLimitReset = (rateLimitReset: string | null): string | null =>
  rateLimitReset ? new Date(Number(rateLimitReset) * 1000).toISOString() : null;
const parseGithubJson = async <T>(url: string, response: Response): Promise<T | null> => {
  try {
    return (await response.json()) as T;
  } catch (error) {
    logger.error('[Changelog] Failed to parse GitHub response.', {
      url,
      error: errorMessage(error),
    });
    return null;
  }
};
const readGithubResponse = async <T>(url: string, response: Response): Promise<T | null> => {
  const rateLimitRemaining = response.headers.get('x-ratelimit-remaining');
  if (RATE_LIMIT_STATUSES.has(response.status) || rateLimitRemaining === '0') {
    logger.warn('[Changelog] GitHub rate limit reached.', {
      url,
      status: response.status,
      rateLimitRemaining,
      rateLimitReset: formatRateLimitReset(response.headers.get('x-ratelimit-reset')),
    });
    return null;
  }
  if (!response.ok) {
    logger.warn('[Changelog] Non-OK response from GitHub.', {
      url,
      status: response.status,
      body: await readErrorBodySnippet(response),
    });
    return null;
  }
  return parseGithubJson<T>(url, response);
};
const fetchGithub = async <T>(
  url: string,
  githubToken?: string,
  timeoutMs: number = changelogConfig.DEFAULT_GITHUB_TIMEOUT_MS
): Promise<T | null> => {
  const response = await requestGithub(url, githubToken, timeoutMs);
  return response ? readGithubResponse<T>(url, response) : null;
};
const fetchCommitStats = async (
  sha: string,
  baseUrl: string,
  githubToken?: string,
  timeoutMs: number = changelogConfig.DEFAULT_GITHUB_TIMEOUT_MS
): Promise<ChangelogStats | null> => {
  const cacheKey = `commit:${sha}`;
  const cached = await statsCache.get(cacheKey);
  if (cached) return cached;
  const detail = await fetchGithub<GitHubCommitDetail>(
    `${baseUrl}/commits/${sha}`,
    githubToken,
    timeoutMs
  );
  if (!detail?.stats) return null;
  const stats: ChangelogStats = {
    additions: detail.stats.additions ?? 0,
    deletions: detail.stats.deletions ?? 0,
  };
  await statsCache.set(cacheKey, stats);
  return stats;
};
const fetchReleaseStats = async (
  tagName: string,
  prevTagName: string | undefined,
  baseUrl: string,
  githubToken?: string,
  timeoutMs: number = changelogConfig.DEFAULT_GITHUB_TIMEOUT_MS
): Promise<ChangelogStats | null> => {
  const cacheKey = `release:${tagName}:${prevTagName || 'initial'}`;
  const cached = await statsCache.get(cacheKey);
  if (cached) return cached;
  if (!prevTagName) return null;
  const compareUrl = `${baseUrl}/compare/${prevTagName}...${tagName}`;
  const compare = await fetchGithub<GitHubCompareResponse>(compareUrl, githubToken, timeoutMs);
  if (!compare?.files) return null;
  const stats: ChangelogStats = {
    additions: compare.files.reduce((sum, f) => sum + (f.additions ?? 0), 0),
    deletions: compare.files.reduce((sum, f) => sum + (f.deletions ?? 0), 0),
  };
  await statsCache.set(cacheKey, stats);
  return stats;
};
type ReleaseItemData = {
  date: string;
  label: string;
  bullets: ChangelogBullet[];
  tagName: string | undefined;
  prevTagName: string | undefined;
};
const releaseDay = (release: GitHubRelease): string =>
  (release.published_at || release.created_at || '').slice(0, 10);
const releaseLabel = (release: GitHubRelease): string =>
  cleanText(release.name || release.tag_name || '');
// Stats compare against the next older published release, even when that one is hidden.
const releaseTags = (release: GitHubRelease, olderRelease: GitHubRelease | undefined) => ({
  tagName: release.tag_name ?? undefined,
  prevTagName: olderRelease?.tag_name ?? undefined,
});
const toReleaseItemData = (
  release: GitHubRelease,
  olderRelease: GitHubRelease | undefined
): ReleaseItemData[] => {
  const date = releaseDay(release);
  const label = releaseLabel(release);
  const bullets: ChangelogBullet[] = releaseBullets(release.body, label)
    .slice(0, changelogConfig.MAX_BULLETS_PER_GROUP)
    .map((text) => ({ text }));
  return date && bullets.length
    ? [{ date, label, bullets, ...releaseTags(release, olderRelease) }]
    : [];
};
const buildReleaseItems = async (
  releases: GitHubRelease[],
  limit: number = changelogConfig.RELEASE_LIMIT,
  baseUrl: string,
  githubToken?: string,
  timeoutMs: number = changelogConfig.DEFAULT_GITHUB_TIMEOUT_MS
): Promise<ChangelogItem[]> => {
  const validReleases = releases.filter((release) => !release.draft).slice(0, limit);
  const releaseData = validReleases.flatMap((release, i) =>
    toReleaseItemData(release, validReleases[i + 1])
  );
  const statsPromises = releaseData.map((data) =>
    data.tagName && data.prevTagName
      ? fetchReleaseStats(data.tagName, data.prevTagName, baseUrl, githubToken, timeoutMs)
      : Promise.resolve(null)
  );
  const statsResults = await Promise.all(statsPromises);
  return sortByDateDesc(
    releaseData.map((data, i) => ({
      date: data.date,
      label: data.label || undefined,
      bullets: data.bullets,
      stats: statsResults[i] ?? undefined,
    }))
  );
};
type ProcessedCommit = {
  sha: string;
  date: string;
  bullet: string;
};
type CommitBullet = {
  sha: string;
  text: string;
};
type GroupedCommitItem = {
  date: string;
  bullets: CommitBullet[];
};
// Commits shown as a release bullet are not repeated. Entries past the per-release cap are not
// displayed, so they stay eligible for the commit fallback; internal ones are filtered there anyway.
const displayedReleaseShas = (release: GitHubRelease): string[] =>
  releaseEntries(release.body, '')
    .slice(0, changelogConfig.MAX_BULLETS_PER_GROUP)
    .flatMap((entry) => entry.shas);
const collectReleasedShas = (releases: GitHubRelease[] | null): Set<string> => {
  const published = Array.isArray(releases) ? releases.filter((release) => !release.draft) : [];
  return new Set(published.flatMap(displayedReleaseShas));
};
// First available author or committer date, as an ISO day.
const commitDay = (details: GitHubCommitListItem['commit']): string =>
  ([details?.author?.date, details?.committer?.date].find(Boolean) ?? '').slice(0, 10);
// A visible commit still needs a day and a SHA to be grouped and linked to its stats.
const datedCommit = (commit: GitHubCommitListItem, bullet: string): ProcessedCommit | null => {
  const day = commitDay(commit.commit);
  const sha = commit.sha;
  return day && sha ? { sha, date: day, bullet } : null;
};
const toProcessedCommit = (commit: GitHubCommitListItem): ProcessedCommit | null => {
  const bullet = normalizeCommitMessage(commit.commit?.message ?? '');
  return bullet ? datedCommit(commit, bullet) : null;
};
type CommitCollector = {
  processed: ProcessedCommit[];
  days: Set<string>;
  dayLimit: number;
  releasedShas: ReadonlySet<string>;
};
const isCollectorFull = (collector: CommitCollector): boolean =>
  collector.days.size > collector.dayLimit;
// Adds one visible, not-yet-released commit and reports whether the day limit is now exceeded.
const collectCommit = (collector: CommitCollector, commit: GitHubCommitListItem): boolean => {
  const processedCommit = toProcessedCommit(commit);
  if (!processedCommit || collector.releasedShas.has(processedCommit.sha.toLowerCase())) {
    return false;
  }
  collector.processed.push(processedCommit);
  collector.days.add(processedCommit.date);
  return isCollectorFull(collector);
};
const collectCommitPage = (collector: CommitCollector, commits: GitHubCommitListItem[]): void => {
  for (const commit of commits) {
    if (collectCommit(collector, commit)) return;
  }
};
const fetchCommitCandidates = async (
  dayLimit: number,
  baseUrl: string,
  githubToken?: string,
  timeoutMs: number = changelogConfig.DEFAULT_GITHUB_TIMEOUT_MS,
  releasedShas: ReadonlySet<string> = new Set()
): Promise<ProcessedCommit[]> => {
  const collector: CommitCollector = { processed: [], days: new Set(), dayLimit, releasedShas };
  for (let page = 1; page <= changelogConfig.MAX_COMMIT_PAGES; page++) {
    if (isCollectorFull(collector)) break;
    const commitUrl = `${baseUrl}/commits?per_page=${changelogConfig.COMMIT_PAGE_SIZE}&page=${page}`;
    const commits = await fetchGithub<GitHubCommitListItem[]>(commitUrl, githubToken, timeoutMs);
    if (!Array.isArray(commits) || !commits.length) break;
    collectCommitPage(collector, commits);
    if (commits.length < changelogConfig.COMMIT_PAGE_SIZE) break;
  }
  return collector.processed;
};
const buildCommitItems = async (
  commits: ProcessedCommit[],
  dayLimit: number,
  baseUrl: string,
  githubToken?: string,
  timeoutMs: number = changelogConfig.DEFAULT_GITHUB_TIMEOUT_MS
): Promise<ChangelogItem[]> => {
  const grouped = new Map<string, GroupedCommitItem>();
  for (const { sha, date, bullet } of commits) {
    let existing = grouped.get(date);
    if (!existing) {
      if (grouped.size >= dayLimit) break;
      existing = { date, bullets: [] };
      grouped.set(date, existing);
    }
    if (existing.bullets.length >= changelogConfig.MAX_BULLETS_PER_GROUP) continue;
    existing.bullets.push({ sha, text: bullet });
  }
  const groupedItems = sortByDateDesc(Array.from(grouped.values()));
  const statsToFetch = groupedItems.flatMap((item) => item.bullets);
  const statsMap = new Map<string, ChangelogStats>();
  const settledResults = await Promise.allSettled(
    statsToFetch.map(async ({ sha }) => {
      const stats = await fetchCommitStats(sha, baseUrl, githubToken, timeoutMs);
      return { sha, stats };
    })
  );
  for (const result of settledResults) {
    if (result.status === 'fulfilled' && result.value.stats) {
      statsMap.set(result.value.sha, result.value.stats);
    }
  }
  return groupedItems.map((item) => {
    let additions = 0;
    let deletions = 0;
    const bullets = item.bullets.map((bullet) => {
      const commitStats = statsMap.get(bullet.sha);
      if (commitStats) {
        additions += commitStats.additions;
        deletions += commitStats.deletions;
      }
      return {
        text: bullet.text,
        stats: commitStats,
      };
    });
    return {
      date: item.date,
      bullets,
      stats: additions || deletions ? { additions, deletions } : undefined,
    };
  });
};
export default defineEventHandler(async (event): Promise<ChangelogResponse> => {
  setResponseHeaders(event, { 'Cache-Control': 'public, max-age=300, s-maxage=300' });
  try {
    const runtimeConfig = useRuntimeConfig(event);
    const githubToken = runtimeConfig.githubToken;
    const { baseUrl, timeoutMs } = getGitHubConfig(runtimeConfig);
    const query = getQuery(event);
    const limit = clamp(
      Math.trunc(parseNumber(query.limit, changelogConfig.DEFAULT_LIMIT)),
      1,
      changelogConfig.MAX_LIMIT
    );
    const releaseLimit = clamp(
      Math.trunc(parseNumber(query.releases, changelogConfig.RELEASE_LIMIT)),
      1,
      10
    );
    const responseCacheKey = `${baseUrl}:limit=${limit}:releases=${releaseLimit}`;
    const cached = await responseCache.get(responseCacheKey);
    if (cached) return cached;
    const releaseUrl = `${baseUrl}/releases?per_page=${releaseLimit}`;
    const releases = await fetchGithub<GitHubRelease[]>(releaseUrl, githubToken, timeoutMs);
    const releaseFetchFailed = !Array.isArray(releases);
    const releaseItems = Array.isArray(releases)
      ? await buildReleaseItems(releases, releaseLimit, baseUrl, githubToken, timeoutMs)
      : [];
    const commitLimit = Math.max(limit - releaseItems.length, 0);
    const fetchLimit = commitLimit + 1;
    const commits =
      commitLimit > 0
        ? await fetchCommitCandidates(
            fetchLimit,
            baseUrl,
            githubToken,
            timeoutMs,
            collectReleasedShas(releases)
          )
        : [];
    if (releaseFetchFailed && !releaseItems.length && !commits.length) {
      return { source: 'commits', items: [], hasMore: false, error: 'Failed to fetch changelog' };
    }
    const commitItems =
      commitLimit > 0
        ? await buildCommitItems(commits, fetchLimit, baseUrl, githubToken, timeoutMs)
        : [];
    const mergedItems = sortByDateDesc([...releaseItems, ...commitItems]);
    const hasMore = mergedItems.length > limit;
    const items = hasMore ? mergedItems.slice(0, limit) : mergedItems;
    const response: ChangelogResponse = {
      source: releaseItems.length ? 'releases' : 'commits',
      items,
      hasMore,
    };
    await responseCache.set(responseCacheKey, response);
    return response;
  } catch (error) {
    logger.error('[Changelog] Failed to build changelog.', {
      error: error instanceof Error ? error.message : String(error),
    });
    return { source: 'commits', items: [], hasMore: false, error: 'Failed to fetch changelog' };
  }
});
