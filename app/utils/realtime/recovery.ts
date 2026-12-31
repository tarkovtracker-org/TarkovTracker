import { logger } from '@/utils/logger';
const JOIN_WATCHDOG_MS = 15_000;
/** A returning tab waits this long for its rejoin, whose snapshot also covers the return. */
const RETURN_JOIN_GRACE_MS = 3_000;
/** The shared transport disconnects after 60 seconds hidden; shorter gaps keep the channel live. */
const LIVE_HIDDEN_MS = 60_000;
/** Realtime delivery is at most once, so a return still rereads a snapshot older than this. */
const SNAPSHOT_MAX_AGE_MS = 10 * 60_000;
const FAILED_STATUSES = new Set(['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED']);
type RealtimeRecoveryOptions = {
  refresh: () => Promise<void>;
  reconnect: () => Promise<void>;
  isCurrent: () => boolean;
  isSuspended: () => boolean;
  onDegraded: (degraded: boolean) => void;
};
/** Reconcile REST snapshots while the SDK retains ownership of channel retries. */
export const startRealtimeRecovery = (options: RealtimeRecoveryOptions) => {
  const page = typeof document === 'undefined' ? undefined : document;
  const browser = typeof window === 'undefined' ? undefined : window;
  let stopped = false;
  let joined = false;
  let degraded = false;
  let needsSnapshot = true;
  let joinVersion = 0;
  let inFlight = false;
  let queued = false;
  let queuedReconnect = false;
  let needsReconnect = false;
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let resumeTimer: ReturnType<typeof setTimeout> | undefined;
  let returnTimer: ReturnType<typeof setTimeout> | undefined;
  let hiddenAt: number | undefined;
  // Gaps in which events may have been lost, and the newest one a snapshot has covered.
  let gapVersion = 0;
  let coveredGap = 0;
  let snapshotAt = 0;
  const isActive = () => !stopped && options.isCurrent();
  const isForeground = () =>
    page?.visibilityState !== 'hidden' && browser?.navigator.onLine !== false;
  const canRefresh = () => isActive() && isForeground() && !options.isSuspended();
  const clearPoll = () => {
    clearTimeout(pollTimer);
    pollTimer = undefined;
  };
  const clearWatchdog = () => {
    clearTimeout(watchdog);
    watchdog = undefined;
  };
  const clearReturn = () => {
    clearTimeout(returnTimer);
    returnTimer = undefined;
  };
  const markDegraded = (reason: unknown) => {
    if (degraded) return;
    degraded = true;
    options.onDegraded(true);
    logger.warn('[Realtime] Subscription degraded; using background refresh', reason);
  };
  const needsPolling = () => degraded || !joined || needsSnapshot;
  const schedulePoll = () => {
    if (pollTimer !== undefined || !canRefresh() || !needsPolling()) return;
    pollTimer = setTimeout(
      () => {
        pollTimer = undefined;
        requestRefresh(true);
      },
      30_000 + Math.random() * 15_000
    );
  };
  const snapshotCoversJoin = (version: number) => version === joinVersion && !queued && joined;
  const acceptSnapshot = (version: number, gap: number) => {
    // An earlier poll cannot cover a join that happened after the read began.
    if (!snapshotCoversJoin(version)) return;
    needsSnapshot = false;
    coveredGap = gap;
    snapshotAt = Date.now();
    if (!degraded) return;
    degraded = false;
    options.onDegraded(false);
  };
  const finishRefresh = () => {
    inFlight = false;
    if (!canRefresh()) return;
    if (queued) {
      requestRefresh(queuedReconnect);
      return;
    }
    schedulePoll();
  };
  const readSnapshot = async () => {
    const version = joinVersion;
    const gap = gapVersion;
    queued = false;
    queuedReconnect = false;
    try {
      await options.refresh();
      if (canRefresh()) acceptSnapshot(version, gap);
    } catch (error) {
      if (canRefresh()) markDegraded(error);
    }
  };
  const reconnectFailed = (error: unknown) => {
    if (!isActive()) return;
    needsReconnect = !joined;
    if (canRefresh()) markDegraded(error);
  };
  const watchFreshJoin = () => {
    if (needsReconnect) return;
    armWatchdog();
  };
  const reconnectChannel = async () => {
    if (!needsReconnect) return;
    // A synchronous CLOSED during replacement must be able to re-arm this flag.
    needsReconnect = false;
    try {
      await options.reconnect();
    } catch (error) {
      reconnectFailed(error);
      return;
    }
    watchFreshJoin();
  };
  const refreshSnapshot = async (allowReconnect: boolean) => {
    inFlight = true;
    queued = false;
    queuedReconnect = false;
    try {
      if (allowReconnect) await reconnectChannel();
      if (canRefresh()) await readSnapshot();
    } finally {
      finishRefresh();
    }
  };
  const requestRefresh = (allowReconnect = false) => {
    if (!canRefresh()) return;
    clearPoll();
    clearReturn();
    if (inFlight) {
      queued = true;
      queuedReconnect ||= allowReconnect;
      return;
    }
    void refreshSnapshot(allowReconnect);
  };
  const joinTimedOut = () => {
    watchdog = undefined;
    if (!canRefresh() || joined) return;
    markDegraded('No subscription acknowledgement within 15 seconds');
    requestRefresh();
  };
  const armWatchdog = () => {
    if (watchdog !== undefined || joined || !canRefresh()) return;
    watchdog = setTimeout(joinTimedOut, JOIN_WATCHDOG_MS);
  };
  const subscriptionFailed = (status: string, error?: Error) => {
    joined = false;
    if (status === 'CLOSED') needsReconnect = true;
    joinVersion += 1;
    clearWatchdog();
    if (!canRefresh()) return;
    markDegraded(error ?? status);
    schedulePoll();
  };
  const onStatus = (status: string, error?: Error) => {
    if (!isActive()) return;
    if (FAILED_STATUSES.has(status)) {
      subscriptionFailed(status, error);
      return;
    }
    if (status !== 'SUBSCRIBED') return;
    joined = true;
    needsReconnect = false;
    joinVersion += 1;
    needsSnapshot = true;
    clearWatchdog();
    requestRefresh();
  };
  const channelStayedLive = () => joined && !needsPolling() && coveredGap === gapVersion;
  const snapshotIsRecent = () => Date.now() - snapshotAt < SNAPSHOT_MAX_AGE_MS;
  /** A normal resume rejoins within moments, and one read after that join covers both. */
  const refreshAfterReturn = () => {
    if (channelStayedLive() && snapshotIsRecent()) return;
    if (joined || degraded) {
      requestRefresh();
      return;
    }
    returnTimer ??= setTimeout(() => {
      returnTimer = undefined;
      requestRefresh();
    }, RETURN_JOIN_GRACE_MS);
  };
  const resume = () => {
    resumeTimer = undefined;
    if (!isActive() || !isForeground()) {
      clearPoll();
      clearWatchdog();
      clearReturn();
      return;
    }
    // Visibility transport resume may still be waiting for its disconnect.
    if (options.isSuspended()) {
      resumeTimer = setTimeout(resume, 1_000);
      return;
    }
    armWatchdog();
    refreshAfterReturn();
  };
  const queueResume = () => {
    if (!isActive()) return;
    clearTimeout(resumeTimer);
    resumeTimer = setTimeout(resume, 0);
  };
  const noteVisibility = () => {
    if (page?.visibilityState === 'hidden') {
      hiddenAt ??= Date.now();
    } else {
      // Wall-clock time also counts device sleep, when the disconnect timer cannot run.
      if (hiddenAt !== undefined && Date.now() - hiddenAt >= LIVE_HIDDEN_MS) gapVersion += 1;
      hiddenAt = undefined;
    }
    queueResume();
  };
  const noteConnectivity = () => {
    gapVersion += 1;
    queueResume();
  };
  const stop = () => {
    stopped = true;
    queued = false;
    clearPoll();
    clearWatchdog();
    clearTimeout(resumeTimer);
    clearReturn();
    page?.removeEventListener('visibilitychange', noteVisibility);
    browser?.removeEventListener('online', noteConnectivity);
    browser?.removeEventListener('offline', noteConnectivity);
  };
  page?.addEventListener('visibilitychange', noteVisibility);
  browser?.addEventListener('online', noteConnectivity);
  browser?.addEventListener('offline', noteConnectivity);
  armWatchdog();
  return { onStatus, requestRefresh, stop };
};
