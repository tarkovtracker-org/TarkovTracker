import { createLogger } from '@/server/utils/logger';
import { overlayAuthHeaders } from '@/server/utils/overlayAuth';
import { validateOverlayData, unknownOverlaySections } from '@/server/utils/overlayValidation';
import { TARKOVTRACKER_USER_AGENT } from '@/server/utils/userAgent';
import type { OverlayData } from '@/server/utils/overlayTypes';
const logger = createLogger('Overlay');
type OverlayStatus = 'fresh' | 'cached' | 'stale' | 'missing';
export interface OverlayMeta {
  status: OverlayStatus;
  version?: string;
  generated?: string;
  sha256?: string;
  sourceUrl: string;
  fetchedAt?: string;
  cacheAgeMs?: number;
  error?: string;
  unconsumedSections?: string[];
}
// Module-level cache behavior: cachedOverlay and cacheTimestamp persist across requests in
// long-running Node.js processes but reset on cold starts in serverless/edge platforms.
// Features a 1-hour TTL (OVERLAY_CACHE_TTL) and falls back to stale data on fetch errors.
// OVERLAY_URL can be overridden by the environment variable.
let cachedOverlay: OverlayData | null = null;
let cacheTimestamp = 0;
let overlayRefreshPromise: Promise<OverlayFetchResult> | null = null;
let nextOverlayRefreshAt = 0;
let cachedOverlayPurgeTime = 0;
let lastOverlayRefreshPurgeTime = 0;
const OVERLAY_CACHE_TTL = 3600000; // 1 hour in milliseconds
const OVERLAY_REFRESH_RETRY_MS = 60000;
const FETCH_TIMEOUT_MS = 5000; // 5 seconds
// GitHub raw URL for the overlay
// Note: Using raw.githubusercontent.com directly until jsDelivr cache propagates
const DEFAULT_OVERLAY_URL =
  'https://raw.githubusercontent.com/tarkovtracker-org/tarkov-data-overlay/main/dist/overlay.json';
const OVERLAY_PROTOCOL = 'https:';
const MAX_OVERLAY_REDIRECTS = 3;
const OVERLAY_REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
function resolveOverlayUrl(value: string | undefined): string {
  const candidate = value ? value.trim() : DEFAULT_OVERLAY_URL;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return DEFAULT_OVERLAY_URL;
  }
  if (url.protocol !== OVERLAY_PROTOCOL) return DEFAULT_OVERLAY_URL;
  return url.toString();
}
const source = new URL(resolveOverlayUrl(process.env.OVERLAY_URL));
const cacheBuster = process.env.OVERLAY_CACHE_BUSTER?.trim();
if (cacheBuster) source.searchParams.append('v', cacheBuster);
const OVERLAY_URL_WITH_BUSTER = source.toString();
let lastOverlayMeta: OverlayMeta = {
  status: 'missing',
  sourceUrl: OVERLAY_URL_WITH_BUSTER,
};
function buildOverlayMeta(
  overlay: OverlayData | null,
  status: OverlayStatus,
  extra?: Partial<OverlayMeta>
): OverlayMeta {
  const { version, generated, sha256 } = overlay?.$meta ?? {};
  return {
    status,
    version,
    generated,
    sha256,
    sourceUrl: OVERLAY_URL_WITH_BUSTER,
    fetchedAt: overlay ? new Date(cacheTimestamp).toISOString() : undefined,
    unconsumedSections: overlay ? unknownOverlaySections(overlay) : [],
    ...extra,
  };
}
/**
 * Fetch the overlay data from CDN (with caching)
 */
type OverlayFetchResult = { overlay: OverlayData | null; meta: OverlayMeta };
type OverlayRefreshScheduler = (task: Promise<unknown>) => void;
function buildOverlayFailure(error: string): OverlayFetchResult {
  lastOverlayMeta = buildOverlayMeta(cachedOverlay, cachedOverlay ? 'stale' : 'missing', { error });
  return { overlay: cachedOverlay, meta: lastOverlayMeta };
}
function resolveOverlayRedirect(response: Response, currentUrl: string): string {
  const location = response.headers.get('location');
  if (!location) throw new Error(`overlay_redirect_without_location (${response.status})`);
  let target: URL;
  try {
    target = new URL(location, currentUrl);
  } catch {
    throw new Error('overlay_redirect_malformed_location');
  }
  if (target.protocol !== OVERLAY_PROTOCOL) {
    throw new Error(`overlay_redirect_insecure_scheme (${target.protocol})`);
  }
  return target.toString();
}
async function fetchOverlayOverHttps(signal: AbortSignal, purgedAt: number): Promise<Response> {
  const url = new URL(OVERLAY_URL_WITH_BUSTER);
  if (purgedAt) url.searchParams.set('tarkovPurge', String(purgedAt));
  let currentUrl = url.toString();
  for (let hop = 0; hop <= MAX_OVERLAY_REDIRECTS; hop += 1) {
    const response = await fetch(currentUrl, {
      signal,
      redirect: 'manual',
      ...(purgedAt ? { cache: 'no-store' as const } : {}),
      headers: {
        Accept: 'application/json',
        'User-Agent': TARKOVTRACKER_USER_AGENT,
        ...overlayAuthHeaders(currentUrl),
      },
    });
    if (!OVERLAY_REDIRECT_STATUSES.has(response.status)) return response;
    await response.body?.cancel();
    currentUrl = resolveOverlayRedirect(response, currentUrl);
  }
  throw new Error(`overlay_redirect_limit_exceeded (${MAX_OVERLAY_REDIRECTS})`);
}
type OverlayRequestOptions = { purgedAt?: number; timeoutMs?: number };
function createOverlayRequest({
  purgedAt = 0,
  timeoutMs = FETCH_TIMEOUT_MS,
}: OverlayRequestOptions): {
  clearTimeout: () => void;
  response: Promise<Response>;
} {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  return {
    clearTimeout: () => clearTimeout(timeoutId),
    response: Promise.resolve().then(() => fetchOverlayOverHttps(controller.signal, purgedAt)),
  };
}
async function processOverlayResponse(
  response: Response,
  now: number,
  purgedAt: number
): Promise<OverlayFetchResult> {
  if (!response.ok) {
    void response.body?.cancel().catch(() => {});
    logger.warn(`Failed to fetch overlay: ${response.status}`);
    return buildOverlayFailure(`HTTP ${response.status}`);
  }
  const parsedData = await response.json();
  if (!validateOverlayData(parsedData)) {
    logger.warn('Fetched overlay failed validation, using stale cache');
    return buildOverlayFailure('validation_failed');
  }
  const unconsumed = unknownOverlaySections(parsedData);
  if (unconsumed.length) logger.warn('Unconsumed overlay sections:', unconsumed);
  cachedOverlay = parsedData;
  cacheTimestamp = now;
  cachedOverlayPurgeTime = purgedAt;
  logger.info(`Loaded overlay v${cachedOverlay.$meta!.version}`);
  lastOverlayMeta = buildOverlayMeta(cachedOverlay, 'fresh', {
    unconsumedSections: unconsumed,
    cacheAgeMs: 0,
  });
  return { overlay: cachedOverlay, meta: lastOverlayMeta };
}
function logOverlayFetchError(error: unknown, timeoutMs = FETCH_TIMEOUT_MS): void {
  if (error instanceof Error && error.name === 'AbortError') {
    logger.warn(`Fetch timeout after ${timeoutMs}ms`);
    return;
  }
  logger.warn('Error fetching overlay:', error);
}
async function refreshOverlay(
  now: number,
  options: OverlayRequestOptions
): Promise<OverlayFetchResult> {
  const request = createOverlayRequest(options);
  try {
    return await processOverlayResponse(await request.response, now, options.purgedAt ?? 0);
  } catch (error) {
    logOverlayFetchError(error, options.timeoutMs);
    // Malformed JSON is a validation failure, not a transient transport failure.
    if (error instanceof SyntaxError) return buildOverlayFailure('validation_failed');
    return buildOverlayFailure(error instanceof Error ? error.message : String(error));
  } finally {
    request.clearTimeout();
  }
}
function startOverlayRefresh(
  now: number,
  options: OverlayRequestOptions = {}
): {
  promise: Promise<OverlayFetchResult>;
  started: boolean;
} {
  if (overlayRefreshPromise) return { promise: overlayRefreshPromise, started: false };
  const purgedAt = Math.max(options.purgedAt ?? 0, cachedOverlayPurgeTime);
  lastOverlayRefreshPurgeTime = purgedAt;
  const promise = refreshOverlay(now, { ...options, purgedAt })
    .then((result) => {
      nextOverlayRefreshAt =
        result.meta.status === 'fresh' ? 0 : Date.now() + OVERLAY_REFRESH_RETRY_MS;
      return result;
    })
    .finally(() => {
      overlayRefreshPromise = null;
    });
  overlayRefreshPromise = promise;
  return { promise, started: true };
}
function isOverlayCacheFresh(now: number, forceRefresh: boolean): boolean {
  return !forceRefresh && cachedOverlay !== null && now - cacheTimestamp < OVERLAY_CACHE_TTL;
}
function canDeferOverlayRefresh(
  forceRefresh: boolean,
  scheduleRefresh: OverlayRefreshScheduler | undefined
): scheduleRefresh is OverlayRefreshScheduler {
  return !forceRefresh && cachedOverlay !== null && Boolean(scheduleRefresh);
}
function buildCachedOverlayResult(now: number, status: 'cached' | 'stale'): OverlayFetchResult {
  const overlay = cachedOverlay as OverlayData;
  lastOverlayMeta = buildOverlayMeta(overlay, status, { cacheAgeMs: now - cacheTimestamp });
  return { overlay, meta: lastOverlayMeta };
}
function scheduleOverlayRefresh(now: number, scheduleRefresh: OverlayRefreshScheduler): void {
  if (now < nextOverlayRefreshAt) return;
  const refresh = startOverlayRefresh(now);
  if (refresh.started) scheduleRefresh(refresh.promise);
}
export async function fetchOverlay(
  forceRefresh: boolean = false,
  scheduleRefresh?: OverlayRefreshScheduler
): Promise<OverlayFetchResult> {
  const now = Date.now();
  if (isOverlayCacheFresh(now, forceRefresh)) {
    return buildCachedOverlayResult(now, 'cached');
  }
  if (canDeferOverlayRefresh(forceRefresh, scheduleRefresh)) {
    scheduleOverlayRefresh(now, scheduleRefresh);
    return buildCachedOverlayResult(now, 'stale');
  }
  return await startOverlayRefresh(now).promise;
}
const isOverlayCurrentForPurge = (purgedAt: number) =>
  cachedOverlayPurgeTime >= purgedAt && cacheTimestamp >= purgedAt;
async function fetchOverlayAfterPurge(purgedAt: number): Promise<OverlayFetchResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), FETCH_TIMEOUT_MS);
  });
  try {
    const result = await Promise.race([
      refreshAfterPurge(purgedAt, Date.now() + FETCH_TIMEOUT_MS),
      timeout,
    ]);
    return (
      result ?? {
        overlay: null,
        meta: buildOverlayMeta(null, 'missing', {
          error: 'Overlay refresh pending after cache purge',
        }),
      }
    );
  } finally {
    clearTimeout(timer);
  }
}
async function refreshAfterPurge(purgedAt: number, deadline: number) {
  // Another waiter can start an intermediate generation before this one resumes.
  while (overlayRefreshPromise && lastOverlayRefreshPurgeTime < purgedAt && Date.now() < deadline) {
    await overlayRefreshPromise;
  }
  const now = Date.now();
  const canRefresh =
    overlayRefreshPromise || lastOverlayRefreshPurgeTime < purgedAt || now >= nextOverlayRefreshAt;
  if (now < deadline && canRefresh) {
    const { promise } = startOverlayRefresh(now, { purgedAt, timeoutMs: deadline - now });
    const result = await promise;
    if (isOverlayCurrentForPurge(purgedAt)) return result;
  }
}
export type OverlaySourceOptions = {
  /** An already validated snapshot keeps neutral datasets on one overlay identity. */
  snapshot?: OverlayFetchResult;
  bypassCache?: boolean;
  purgedAt?: number;
  scheduleRefresh?: OverlayRefreshScheduler;
};
export function fetchOverlayForApplication(
  options: OverlaySourceOptions
): Promise<OverlayFetchResult> {
  if (options.snapshot) return Promise.resolve(options.snapshot);
  const purgedAt = options.purgedAt ?? 0;
  return isOverlayCurrentForPurge(purgedAt)
    ? fetchOverlay(Boolean(options.bypassCache), options.scheduleRefresh)
    : fetchOverlayAfterPurge(purgedAt);
}
