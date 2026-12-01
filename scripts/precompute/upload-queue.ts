/**
 * Bounded concurrency for independent KV uploads.
 *
 * Each upload waits for its own readback, which can take about a minute while
 * KV caches converge. Running a few at once takes those waits off the critical
 * path without changing what each upload verifies. Each read that misses is
 * retried up to three times, so a slow readback can issue about a dozen
 * requests. Four concurrent uploads stay near 2 requests per second, about half
 * of the Cloudflare API limit of 1,200 requests per five minutes.
 */
export const KV_UPLOAD_CONCURRENCY = 4;
/** Thrown by add() once an upload has failed or the queue was stopped. */
export class UploadQueueStopped extends Error {
  constructor() {
    super('Upload queue stopped after a failure');
  }
}
type Slot<T> = { status: 'pending' | 'done' | 'failed' | 'skipped'; value?: T; error?: unknown };
export function createUploadQueue<T>(limit = KV_UPLOAD_CONCURRENCY) {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Invalid upload concurrency');
  const slots: Slot<T>[] = [];
  const waiting: Array<() => void> = [];
  const running = new Set<Promise<void>>();
  let stopped = false;
  const start = (slot: Slot<T>, task: () => Promise<T>) => {
    const run = (async () => {
      // Queued work does not start after a failure or stop(): the release is rejected anyway.
      if (stopped) {
        slot.status = 'skipped';
        return;
      }
      try {
        slot.value = await task();
        slot.status = 'done';
      } catch (error) {
        stopped = true;
        slot.status = 'failed';
        slot.error = error;
      }
    })().finally(() => {
      running.delete(run);
      waiting.shift()?.();
    });
    running.add(run);
  };
  return {
    /**
     * Queue one upload. Results keep insertion order regardless of completion order.
     * Throws once the queue has stopped, so the caller stops producing more work.
     */
    add(task: () => Promise<T>) {
      if (stopped) throw new UploadQueueStopped();
      const slot: Slot<T> = { status: 'pending' };
      slots.push(slot);
      if (running.size < limit) start(slot, task);
      else waiting.push(() => start(slot, task));
    },
    /** Skip every upload that has not started; started uploads still settle. */
    stop() {
      stopped = true;
    },
    /**
     * Wait for every started upload to settle, then throw the earliest queued failure.
     * If stop() skipped uploads and none failed, throw UploadQueueStopped instead of
     * returning partial results.
     */
    async drain(): Promise<T[]> {
      while (running.size) await Promise.all([...running]);
      const failure = slots.find((slot) => slot.status === 'failed');
      if (failure) throw failure.error;
      if (slots.some((slot) => slot.status === 'skipped')) throw new UploadQueueStopped();
      return slots.map((slot) => slot.value as T);
    },
  };
}
