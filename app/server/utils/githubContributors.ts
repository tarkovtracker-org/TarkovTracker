import type { ContributorApiItem } from '@/types/contributors';
type GitHubContributor = {
  avatar_url?: string | null;
  contributions?: number | null;
  html_url?: string | null;
  login?: string | null;
  type?: string | null;
};
type ContributorLogger = Pick<Console, 'warn' | 'error'>;
type GitHubRequest = {
  baseUrl: string;
  githubToken: string;
  timeoutMs: number;
  logger: ContributorLogger;
  requireComplete?: boolean;
};
const CONTRIBUTORS_PER_PAGE = 100;
export const DEFAULT_CONTRIBUTOR_TIMEOUT_MS = 8000;
const MAX_CONTRIBUTOR_TIMEOUT_MS = 20000;
const MAX_TOTAL_PAGES = 10;
const MIN_CONTRIBUTOR_TIMEOUT_MS = 1000;
const DEFAULT_CACHE_TTL_MS = 30 * 60 * 1000;
const MIN_CACHE_TTL_MS = 60 * 1000;
const MAX_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const GITHUB_API_VERSION = '2022-11-28';
const GITHUB_USER_AGENT = 'TarkovTracker-Contributors';
const EXCLUDED_LOGIN_SUBSTRINGS = ['semantic-release'];
const DEFAULT_EXCLUDED_LOGINS = [
  'claude',
  'claude[bot]',
  'semantic-release-bot',
  'semantic-release[bot]',
];
const clamp = (value: number, min: number, max: number): number => {
  return Math.max(min, Math.min(max, value));
};
// Numbers as-is and non-blank strings through Number(); NaN for anything else.
const toNumber = (value: unknown): number => {
  if (typeof value === 'number') return value;
  return typeof value === 'string' && value.trim() ? Number(value) : Number.NaN;
};
const parseNumber = (value: unknown, fallback: number): number => {
  const parsed = toNumber(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};
const parseCommaSeparated = (value: unknown): string[] => {
  if (typeof value !== 'string') return [];
  return value
    .split(',')
    .map((segment) => segment.trim())
    .filter(Boolean);
};
const normalizeLogin = (value: string): string => {
  return value.trim().toLowerCase();
};
const parseString = (value: unknown, fallback: string): string => {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed || fallback;
};
const toBooleanBotType = (contributor: GitHubContributor): boolean => {
  return String(contributor.type ?? '').toLowerCase() === 'bot';
};
// Normalized login, or '' when GitHub sent no usable login.
const contributorLogin = (contributor: GitHubContributor): string => {
  return typeof contributor.login === 'string' ? normalizeLogin(contributor.login) : '';
};
const isAutomationLogin = (login: string): boolean => {
  return (
    login.includes('[bot]') || EXCLUDED_LOGIN_SUBSTRINGS.some((value) => login.includes(value))
  );
};
const shouldExcludeContributor = (
  contributor: GitHubContributor,
  excludedLogins: Set<string>
): boolean => {
  const login = contributorLogin(contributor);
  return (
    !login || toBooleanBotType(contributor) || isAutomationLogin(login) || excludedLogins.has(login)
  );
};
const parseContributions = (value: unknown): number => {
  const parsed = parseNumber(value, 0);
  return parsed > 0 ? parsed : 0;
};
const githubHeaders = (githubToken: string): Record<string, string> => ({
  Accept: 'application/vnd.github+json',
  'User-Agent': GITHUB_USER_AGENT,
  'X-GitHub-Api-Version': GITHUB_API_VERSION,
  ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {}),
});
const readContributorPage = async (
  url: string,
  response: Response,
  logger: ContributorLogger
): Promise<GitHubContributor[] | null> => {
  if (!response.ok) {
    logger.warn('GitHub contributors request failed.', {
      status: response.status,
      url,
    });
    return null;
  }
  const parsed = (await response.json()) as unknown;
  if (Array.isArray(parsed)) return parsed as GitHubContributor[];
  logger.warn('GitHub contributors response is not an array.', { url });
  return null;
};
const fetchContributorPage = async (
  url: string,
  githubToken: string,
  timeoutMs: number,
  logger: ContributorLogger
): Promise<GitHubContributor[] | null> => {
  try {
    const response = await fetch(url, {
      headers: githubHeaders(githubToken),
      signal: AbortSignal.timeout(timeoutMs),
    });
    return await readContributorPage(url, response, logger);
  } catch (error) {
    logger.error('Failed to fetch contributor page.', {
      error: error instanceof Error ? error.message : String(error),
      url,
    });
    return null;
  }
};
const sortContributors = (items: ContributorApiItem[]): ContributorApiItem[] => {
  return [...items].sort((a, b) => {
    if (b.contributions !== a.contributions) return b.contributions - a.contributions;
    return a.login.localeCompare(b.login, undefined, { sensitivity: 'base' });
  });
};
const toContributorItem = (contributor: GitHubContributor): ContributorApiItem => {
  const login = String(contributor.login || '');
  return {
    avatar: String(contributor.avatar_url || ''),
    contributions: parseContributions(contributor.contributions),
    login,
    url: String(contributor.html_url || `https://github.com/${login}`),
  };
};
// Logins differing only by case are one contributor; the first strictly higher count wins.
const dedupeContributors = (items: ContributorApiItem[]): ContributorApiItem[] => {
  const deduped = new Map<string, ContributorApiItem>();
  for (const item of items) {
    const login = normalizeLogin(item.login);
    const existing = deduped.get(login);
    if (!existing || item.contributions > existing.contributions) deduped.set(login, item);
  }
  return Array.from(deduped.values());
};
const normalizeContributors = (
  contributors: GitHubContributor[],
  excludedLogins: Set<string>
): ContributorApiItem[] => {
  const visible = contributors.filter(
    (contributor) => !shouldExcludeContributor(contributor, excludedLogins)
  );
  return sortContributors(dedupeContributors(visible.map(toContributorItem)));
};
// A failed first page means no data; a later failure keeps the pages fetched so far.
const keepFetchedPages = (
  contributors: GitHubContributor[],
  page: number,
  url: string,
  request: GitHubRequest
): GitHubContributor[] | null => {
  if (request.requireComplete || !contributors.length) return null;
  request.logger.warn('GitHub contributors pagination failed; returning partial results.', {
    page,
    url,
  });
  return contributors;
};
const completeOrPartial = (items: GitHubContributor[], request: GitHubRequest) =>
  request.requireComplete ? null : items;
const fetchContributorPages = async (
  request: GitHubRequest
): Promise<GitHubContributor[] | null> => {
  const allContributors: GitHubContributor[] = [];
  for (let page = 1; page <= MAX_TOTAL_PAGES; page++) {
    const pageUrl = `${request.baseUrl}/contributors?per_page=${CONTRIBUTORS_PER_PAGE}&page=${page}`;
    const contributors = await fetchContributorPage(
      pageUrl,
      request.githubToken,
      request.timeoutMs,
      request.logger
    );
    if (!contributors) return keepFetchedPages(allContributors, page, pageUrl, request);
    allContributors.push(...contributors);
    if (contributors.length < CONTRIBUTORS_PER_PAGE) return allContributors;
  }
  return completeOrPartial(allContributors, request);
};
export const fetchContributors = async (
  request: GitHubRequest,
  excludedLogins = new Set(DEFAULT_EXCLUDED_LOGINS)
): Promise<ContributorApiItem[] | null> => {
  const contributors = await fetchContributorPages(request);
  return contributors ? normalizeContributors(contributors, excludedLogins) : null;
};
type ContributorSettings = {
  public: { githubOwner?: unknown; githubRepo?: unknown };
  githubTimeoutMs?: unknown;
  githubContributorsCacheTtlMs?: unknown;
  githubToken?: unknown;
  githubContributorsExclude?: unknown;
};
export const resolveContributorSettings = (config: ContributorSettings) => {
  const owner = parseString(config.public.githubOwner, 'tarkovtracker-org');
  const repo = parseString(config.public.githubRepo, 'TarkovTracker');
  const timeoutMs = clamp(
    parseNumber(config.githubTimeoutMs, DEFAULT_CONTRIBUTOR_TIMEOUT_MS),
    MIN_CONTRIBUTOR_TIMEOUT_MS,
    MAX_CONTRIBUTOR_TIMEOUT_MS
  );
  const cacheTtlMs = clamp(
    parseNumber(config.githubContributorsCacheTtlMs, DEFAULT_CACHE_TTL_MS),
    MIN_CACHE_TTL_MS,
    MAX_CACHE_TTL_MS
  );
  const githubToken = parseString(config.githubToken, '');
  const excludedLogins = new Set(
    [...DEFAULT_EXCLUDED_LOGINS, ...parseCommaSeparated(config.githubContributorsExclude)].map(
      normalizeLogin
    )
  );
  return {
    owner,
    repo,
    timeoutMs,
    cacheTtlSeconds: Math.floor(cacheTtlMs / 1000),
    githubToken,
    excludedLogins,
  };
};
const isContributorItem = (item: Partial<ContributorApiItem>): item is ContributorApiItem =>
  typeof item.contributions === 'number' &&
  [item.avatar, item.login, item.url].every((value) => typeof value === 'string');
export const filterContributorSnapshot = (
  items: Partial<ContributorApiItem>[],
  excludedLogins: Set<string>
) =>
  items.filter(isContributorItem).filter((item) => !excludedLogins.has(normalizeLogin(item.login)));
