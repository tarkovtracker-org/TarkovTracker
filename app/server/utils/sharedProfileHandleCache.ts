import { createLogger } from '@/server/utils/logger';
import {
  readSharedCache,
  writeSharedCache,
  type SharedCacheHandle,
} from '@/server/utils/sharedEdgeStore';
import { isProfileUserId } from '@/server/utils/sharedProfileHandle';
import { isGameMode, type GameMode } from '@/utils/constants';
const logger = createLogger('SharedProfileHandleCache');
const HANDLE_CACHE_PREFIX = 'shared-profile-handle';
export type SharedProfileHandleCacheContext = {
  cache: SharedCacheHandle;
  enabled: boolean;
  ttlMs: number;
};
const logCacheFailure = ({
  action,
  error,
  key,
}: {
  action: string;
  error: unknown;
  key: string;
}) => {
  logger.warn('Shared profile handle cache operation failed', { action, error, key });
};
const readCachedHandleValue = async <T>(
  context: SharedProfileHandleCacheContext,
  kind: 'user' | 'mode',
  handle: string,
  isValid: (value: unknown) => value is T
): Promise<T | null> => {
  if (!context.enabled) return null;
  const key = `${kind}:${handle}`;
  const value = await readSharedCache<unknown>(
    context.cache,
    HANDLE_CACHE_PREFIX,
    key,
    logCacheFailure
  );
  return isValid(value) ? value : null;
};
const writeCachedHandleValue = async (
  context: SharedProfileHandleCacheContext,
  kind: 'user' | 'mode',
  handle: string,
  value: string
): Promise<void> => {
  if (!context.enabled) return;
  await writeSharedCache(
    context.cache,
    HANDLE_CACHE_PREFIX,
    `${kind}:${handle}`,
    value,
    context.ttlMs,
    logCacheFailure
  );
};
/** Handle to account mapping; the profile visibility check still runs on every request. */
export const readCachedHandleUserId = (
  context: SharedProfileHandleCacheContext,
  handle: string
): Promise<string | null> => readCachedHandleValue(context, 'user', handle, isProfileUserId);
export const writeCachedHandleUserId = (
  context: SharedProfileHandleCacheContext,
  handle: string,
  userId: string
): Promise<void> => writeCachedHandleValue(context, 'user', handle, userId);
/** Short-link default mode; refreshed by the shared profile TTL after visibility changes. */
export const readCachedHandleDefaultMode = (
  context: SharedProfileHandleCacheContext,
  handle: string
): Promise<GameMode | null> => readCachedHandleValue(context, 'mode', handle, isGameMode);
export const writeCachedHandleDefaultMode = (
  context: SharedProfileHandleCacheContext,
  handle: string,
  mode: GameMode
): Promise<void> => writeCachedHandleValue(context, 'mode', handle, mode);
