import {
  createError,
  defineEventHandler,
  getQuery,
  setResponseHeader,
  setResponseHeaders,
} from 'h3';
import { useRuntimeConfig } from '#imports';
import { createLogger } from '@/server/utils/logger';
import { getProxyAwareClientIdentifier } from '@/server/utils/requestIdentity';
import {
  consumeSharedRateLimitWithReset,
  createSharedCacheHandle,
  getRateLimiterBinding,
  readSharedCache,
  writeSharedCache,
  type SharedCacheHandle,
} from '@/server/utils/sharedEdgeStore';
import { logSharedStoreFailure } from '@/server/utils/sharedStoreFailureLogger';
import { toPositiveInteger } from '@/server/utils/tarkovAccessConfig';
import { TARKOVTRACKER_USER_AGENT } from '@/server/utils/userAgent';
import { GAME_MODES, type GameMode } from '@/utils/constants';
import { buildTarkovDevProfileSource } from '@/utils/tarkovDevProfileSource';
import type { ApiProtectionConfig } from '@/server/middleware/api-protection';
import type { H3Event } from 'h3';
const logger = createLogger('TarkovDevAccountNamesApi');
const MAX_IDS = 10;
const MAX_NICKNAME_LENGTH = 64;
const LOOKUP_TIMEOUT_MS = 5_000;
const RATE_LIMIT_PER_MINUTE = 20;
const RATE_LIMIT_PER_HOUR = 100;
const FOUND_TTL_MS = 60 * 60 * 1000;
const MISSING_TTL_MS = 10 * 60 * 1000;
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const CACHE_PREFIX = 'tarkov-dev-account-names';
const RATE_PREFIX = 'tarkov-dev-account-names-rate';
const HOURLY_RATE_PREFIX = 'tarkov-dev-account-names-hourly-rate';
const LOOKUP_MODES: GameMode[] = [GAME_MODES.PVP, GAME_MODES.PVE, GAME_MODES.SEASONAL];
type CachedName = { nickname: string | null };
function readSingleQueryValue(value: unknown): string {
  if (Array.isArray(value)) return typeof value[0] === 'string' ? value[0] : '';
  return typeof value === 'string' ? value : '';
}
function parseIds(raw: string): string[] | null {
  const parts = raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const unique = [...new Set(parts)];
  if (unique.length === 0 || unique.length > MAX_IDS) return null;
  if (!unique.every((id) => /^\d{1,12}$/.test(id) && Number(id) > 0)) return null;
  return unique;
}
function isCachedName(value: unknown): value is CachedName {
  if (!value || typeof value !== 'object') return false;
  const nickname = (value as CachedName).nickname;
  return nickname === null || typeof nickname === 'string';
}
const logStoreFailure = logSharedStoreFailure(logger, 'Account name cache operation failed');
function createRateLimitError(event: H3Event, resetAt: number | null, windowMs: number) {
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil(((resetAt ?? Date.now() + windowMs) - Date.now()) / 1000)
  );
  setResponseHeader(event, 'Retry-After', retryAfterSeconds);
  return createError({
    statusCode: 429,
    statusMessage: 'Too many requests',
    data: { code: 'rate_limited', retryAfterSeconds },
  });
}
/** Extracts only a bounded nickname so no other profile data leaves the server. */
function readNickname(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const info = (body as { info?: unknown }).info;
  if (!info || typeof info !== 'object') return null;
  const nickname = (info as { nickname?: unknown }).nickname;
  if (typeof nickname !== 'string') return null;
  const trimmed = nickname.trim();
  return trimmed ? trimmed.slice(0, MAX_NICKNAME_LENGTH) : null;
}
/** Looks up one account across modes; `transient` means the result must not be cached. */
async function lookupNickname(
  accountId: string
): Promise<{ nickname: string | null; transient: boolean }> {
  let transient = false;
  for (const mode of LOOKUP_MODES) {
    const { profileJsonUrl } = buildTarkovDevProfileSource(Number(accountId), mode);
    try {
      const response = await fetch(profileJsonUrl, {
        headers: { accept: 'application/json', 'user-agent': TARKOVTRACKER_USER_AGENT },
        signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
      });
      if (response.status === 404) continue;
      if (!response.ok) {
        transient = true;
        continue;
      }
      const nickname = readNickname(await response.json());
      if (nickname) return { nickname, transient: false };
      transient = true;
    } catch (error) {
      transient = true;
      logger.warn('Account name lookup failed', {
        error: error instanceof Error ? error.message : String(error),
        mode,
      });
    }
  }
  return { nickname: null, transient };
}
async function cachedName(handle: SharedCacheHandle, accountId: string) {
  const cached = await readSharedCache<unknown>(handle, CACHE_PREFIX, accountId, logStoreFailure);
  return isCachedName(cached) ? { nickname: cached.nickname, transient: false } : null;
}
async function resolveName(handle: SharedCacheHandle, accountId: string) {
  const { nickname, transient } = await lookupNickname(accountId);
  if (!transient || nickname) {
    await writeSharedCache(
      handle,
      CACHE_PREFIX,
      accountId,
      { nickname } satisfies CachedName,
      nickname ? FOUND_TTL_MS : MISSING_TTL_MS,
      logStoreFailure
    );
  }
  return { nickname, transient };
}
export default defineEventHandler(async (event) => {
  setResponseHeaders(event, { 'Cache-Control': 'no-store' });
  const ids = parseIds(readSingleQueryValue(getQuery(event).ids));
  if (!ids) {
    throw createError({
      statusCode: 400,
      statusMessage: `Provide between 1 and ${MAX_IDS} numeric account IDs.`,
    });
  }
  const config = useRuntimeConfig(event) as ReturnType<typeof useRuntimeConfig> &
    ApiProtectionConfig;
  const handle = createSharedCacheHandle(
    config.public?.appUrl,
    getRateLimiterBinding(event),
    event
  );
  const clientIdentifier = getProxyAwareClientIdentifier(
    event,
    Boolean(config.apiProtection?.trustProxy)
  );
  const rateKey = `names:ip:${clientIdentifier}`;
  const minute = await consumeSharedRateLimitWithReset(
    handle,
    RATE_PREFIX,
    rateKey,
    toPositiveInteger(config.tarkovDevAccountNamesRateLimitPerMinute, RATE_LIMIT_PER_MINUTE),
    MINUTE_MS,
    logStoreFailure
  );
  if (!minute.allowed) throw createRateLimitError(event, minute.resetAt, MINUTE_MS);
  const cached = await Promise.all(ids.map((id) => cachedName(handle, id)));
  if (cached.includes(null)) {
    const hour = await consumeSharedRateLimitWithReset(
      handle,
      HOURLY_RATE_PREFIX,
      rateKey,
      RATE_LIMIT_PER_HOUR,
      HOUR_MS,
      logStoreFailure
    );
    if (!hour.allowed) throw createRateLimitError(event, hour.resetAt, HOUR_MS);
  }
  const results = await Promise.all(
    ids.map(async (id, index) => [id, cached[index] ?? (await resolveName(handle, id))] as const)
  );
  if (!results.some(([, result]) => result.transient))
    setResponseHeader(event, 'Cache-Control', 'private, max-age=300');
  return {
    names: Object.fromEntries(results.map(([id, { nickname }]) => [id, nickname])),
  };
});
