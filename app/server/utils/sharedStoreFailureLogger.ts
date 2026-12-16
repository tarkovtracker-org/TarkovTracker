import type { createLogger } from '@/server/utils/logger';
type WarnLogger = Pick<ReturnType<typeof createLogger>, 'warn'>;
type SharedStoreFailure = { action: string; error: unknown; key: string };
/**
 * Builds the `onError` callback for shared cache and rate-limit calls in `sharedEdgeStore`.
 * Each failure logs one warning with the action, the error message, and the cache key.
 */
export const logSharedStoreFailure =
  (logger: WarnLogger, message: string) =>
  ({ action, error, key }: SharedStoreFailure): void => {
    logger.warn(message, {
      action,
      error: error instanceof Error ? error.message : String(error),
      key,
    });
  };
