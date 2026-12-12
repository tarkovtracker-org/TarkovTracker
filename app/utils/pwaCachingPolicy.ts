export type PwaRequestStrategy =
  'bypass' | 'cache-first' | 'stale-while-revalidate' | 'network-first';
export type PwaRequestDescriptor = {
  method: string;
  url: string;
  origin: string;
  mode?: string;
};
export type PwaResponseDescriptor = {
  ok: boolean;
  status: number;
  type: string;
  cacheControl?: string | null;
};
export const PWA_CACHE_PREFIX = 'tt-pwa-';
export const sanitizePwaCacheVersion = (version: string): string =>
  version.trim().replace(/[^a-zA-Z0-9._-]/g, '');
/** Dynamic, auth, API, user-profile, and large shard paths that must always bypass the SW. */
export const PWA_EXCLUDED_PATH_PREFIXES = [
  '/api/',
  '/auth/',
  '/oauth/',
  '/overlay/',
  '/profile/',
  '/@',
  '/_internal/',
  '/stash-scan/',
  '/raid-server/',
  '/sw.js',
] as const;
const MEDIA_PREFIXES = ['/img/', '/icons/'] as const;
const MEDIA_EXACT_PATHS = new Set([
  '/favicon.ico',
  '/apple-touch-icon.png',
  '/manifest.webmanifest',
]);
const parseSameOriginUrl = (rawUrl: string, origin: string): URL | null => {
  try {
    const parsed = new URL(rawUrl, origin);
    return parsed.origin === origin ? parsed : null;
  } catch {
    return null;
  }
};
const isExcludedPath = (pathname: string): boolean => {
  return PWA_EXCLUDED_PATH_PREFIXES.some((prefix) =>
    prefix === '/sw.js' ? pathname === prefix : pathname.startsWith(prefix)
  );
};
const isMediaPath = (pathname: string): boolean =>
  MEDIA_EXACT_PATHS.has(pathname) || MEDIA_PREFIXES.some((prefix) => pathname.startsWith(prefix));
const hasEntryRecoveryQuery = (url: URL, mode?: string): boolean =>
  mode === 'navigate' && url.searchParams.has('_tt_retry');
export const classifyPwaRequest = (descriptor: PwaRequestDescriptor): PwaRequestStrategy => {
  if (descriptor.method !== 'GET') return 'bypass';
  const parsed = parseSameOriginUrl(descriptor.url, descriptor.origin);
  if (!parsed) return 'bypass';
  if (isExcludedPath(parsed.pathname) || hasEntryRecoveryQuery(parsed, descriptor.mode)) {
    return 'bypass';
  }
  if (parsed.pathname.startsWith('/_nuxt/')) return 'cache-first';
  if (isMediaPath(parsed.pathname)) return 'stale-while-revalidate';
  if (descriptor.mode === 'navigate') return 'network-first';
  return 'bypass';
};
export const isCacheableResponse = (response: PwaResponseDescriptor): boolean => {
  if (!response.ok || response.status !== 200 || response.type !== 'basic') return false;
  const directive = (response.cacheControl ?? '').toLowerCase();
  return !directive.includes('no-store');
};
