// One wait per retry, so five attempts spread over 30 seconds of backoff. Callers are the
// scheduled precompute run, whose next attempt is 12 hours away, and local development.
const RETRY_DELAYS_MS = [2000, 4000, 8000, 16000];
/** An outage that can clear by itself. Any other error ends the attempts. */
export class TransientOverlayError extends Error {}
async function waitBeforeRetry(
  error: unknown,
  attempt: number,
  logger: { warn: (message: string) => void }
): Promise<void> {
  const delayMs = RETRY_DELAYS_MS[attempt];
  if (!(error instanceof TransientOverlayError) || delayMs === undefined) throw error;
  logger.warn(
    `${error.message}; attempt ${attempt + 1} of ${RETRY_DELAYS_MS.length + 1}, retrying in ${delayMs}ms`
  );
  await new Promise((resolve) => setTimeout(resolve, delayMs));
}
/** Never call this while serving a request: an outage holds the caller for at least 30 seconds. */
export async function retryOverlay<T>(
  load: () => Promise<T>,
  logger: { warn: (message: string) => void }
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await load();
    } catch (error) {
      await waitBeforeRetry(error, attempt, logger);
    }
  }
}
