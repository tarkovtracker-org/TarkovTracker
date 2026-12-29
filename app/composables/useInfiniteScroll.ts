import {
  getSentinelSkipReason,
  isBeyondPreloadRange,
  isWithinScrollTriggerBudget,
  parseRootMarginPx,
} from '@/utils/infiniteScroll';
import { logger } from '@/utils/logger';
import { perfNow, roundPerfMs } from '@/utils/perf';
export interface UseInfiniteScrollOptions {
  rootMargin?: string;
  threshold?: number;
  enabled?: boolean | Ref<boolean> | ComputedRef<boolean>;
  autoFill?: boolean;
  autoLoadOnReady?: boolean;
  maxAutoLoads?: number;
  maxAutoLoadsPerScrollTrigger?: number;
  useScrollFallback?: boolean;
  scrollThrottleMs?: number;
  debug?: boolean | Ref<boolean> | ComputedRef<boolean>;
  debugLabel?: string;
}
export interface UseInfiniteScrollReturn {
  isLoading: Ref<boolean>;
  stop: () => void;
  start: () => void;
  checkAndLoadMore: (scrollTriggered?: boolean) => Promise<void>;
}
type ActiveLoad = { rect: DOMRect; startedAt: number; loadStartedAt: number };
/**
 * Load bounded batches when a rendered sentinel approaches the viewport.
 * Detached or hidden sentinels wait for an observer, scroll, or explicit check
 * after layout becomes available, without consuming the auto-load budget.
 */
export function useInfiniteScroll(
  sentinelRef: Ref<HTMLElement | null> | ComputedRef<HTMLElement | null>,
  onLoadMore: () => void | Promise<void>,
  options: UseInfiniteScrollOptions = {}
): UseInfiniteScrollReturn {
  const {
    rootMargin = '1500px',
    threshold = 0,
    autoFill = true,
    autoLoadOnReady = true,
    maxAutoLoads = 100,
    maxAutoLoadsPerScrollTrigger = 1,
    scrollThrottleMs = 120,
    useScrollFallback = false,
  } = options;
  const enabled = computed(() => toValue(options.enabled) ?? true);
  const debug = computed(() => toValue(options.debug) ?? false);
  const debugLabel = options.debugLabel ?? 'default';
  const isLoading = ref(false);
  const canUseObserver =
    typeof window !== 'undefined' && typeof globalThis.IntersectionObserver !== 'undefined';
  const state = {
    observer: null as IntersectionObserver | null,
    isStopped: true,
    autoLoadCount: 0,
    maxAutoLoadWarned: false,
    scrollTimeout: null as ReturnType<typeof setTimeout> | null,
  };
  let warnedObserverUnavailable = false;
  const logDebug = (event: string, payload: Record<string, unknown> = {}) => {
    if (!debug.value) return;
    logger.info(`[useInfiniteScroll:${debugLabel}] ${event}`, payload);
  };
  const resetAutoLoadState = (reason: string) => {
    const shouldLogReset = state.autoLoadCount > 0 || state.maxAutoLoadWarned;
    state.autoLoadCount = 0;
    state.maxAutoLoadWarned = false;
    if (shouldLogReset) {
      logDebug('auto-load-reset', { reason });
    }
  };
  const debugTimestamp = () => (debug.value ? perfNow() : 0);
  const getRunSkipReason = (): string | null => {
    if (state.isStopped) return 'stopped';
    if (!enabled.value) return 'disabled';
    if (isLoading.value) return 'already-loading';
    return null;
  };
  const getLoadableSentinel = (scrollTriggered: boolean): HTMLElement | null => {
    const reason = getRunSkipReason() ?? getSentinelSkipReason(sentinelRef.value);
    if (reason) {
      logDebug('skip', { reason, scrollTriggered });
      return null;
    }
    return sentinelRef.value;
  };
  const startAutoLoadCycle = (resetAutoLoadCycle: boolean) => {
    if (autoFill && resetAutoLoadCycle) resetAutoLoadState('manual-check');
  };
  const deferIfOutOfRange = (rect: DOMRect, scrollTriggered: boolean): boolean => {
    const marginPx = parseRootMarginPx(rootMargin);
    if (!isBeyondPreloadRange(rect.top, window.innerHeight, marginPx)) return false;
    resetAutoLoadState('sentinel-out-of-range');
    logDebug('defer', {
      autoLoadCount: state.autoLoadCount,
      marginPx,
      rectTop: Math.round(rect.top),
      scrollTriggered,
      viewportHeight: window.innerHeight,
    });
    return true;
  };
  const warnMaxAutoLoadsOnce = () => {
    if (state.maxAutoLoadWarned) return;
    state.maxAutoLoadWarned = true;
    logger.warn('[useInfiniteScroll] Max auto-load cycles reached, pausing');
  };
  const pauseIfAutoLoadCapped = (rect: DOMRect, scrollTriggered: boolean): boolean => {
    if (!autoFill || state.autoLoadCount < maxAutoLoads) return false;
    warnMaxAutoLoadsOnce();
    logDebug('max-auto-loads', {
      autoLoadCount: state.autoLoadCount,
      maxAutoLoads,
      rectTop: Math.round(rect.top),
      scrollTriggered,
    });
    return true;
  };
  const isLoadBlocked = (rect: DOMRect, scrollTriggered: boolean): boolean =>
    deferIfOutOfRange(rect, scrollTriggered) || pauseIfAutoLoadCapped(rect, scrollTriggered);
  const startBatch = () => {
    if (autoFill) {
      state.autoLoadCount += 1;
      state.maxAutoLoadWarned = false;
    }
    isLoading.value = true;
  };
  // Runs every guard synchronously, so a started batch always owns `isLoading` before awaiting.
  const beginLoad = (scrollTriggered: boolean, resetAutoLoadCycle: boolean): ActiveLoad | null => {
    const sentinel = getLoadableSentinel(scrollTriggered);
    if (!sentinel) return null;
    startAutoLoadCycle(resetAutoLoadCycle);
    const startedAt = debugTimestamp();
    const rect = sentinel.getBoundingClientRect();
    if (isLoadBlocked(rect, scrollTriggered)) return null;
    startBatch();
    return { rect, startedAt, loadStartedAt: debugTimestamp() };
  };
  const logLoadComplete = (load: ActiveLoad, scrollTriggered: boolean) => {
    if (!debug.value) return;
    logDebug('load-complete', {
      autoLoadCount: state.autoLoadCount,
      loadMs: roundPerfMs(perfNow() - load.loadStartedAt),
      rectTop: Math.round(load.rect.top),
      scrollTriggered,
      totalMs: roundPerfMs(perfNow() - load.startedAt),
    });
  };
  const canContinueLoading = (): boolean =>
    !state.isStopped && enabled.value && Boolean(sentinelRef.value);
  const logScrollTriggerCap = (withinBudget: boolean) => {
    if (!autoFill || withinBudget) return;
    logDebug('queue-stop', {
      autoLoadCount: state.autoLoadCount,
      maxAutoLoadsPerScrollTrigger,
      reason: 'scroll-trigger-cap',
    });
  };
  const shouldQueueNextLoad = (scrollTriggered: boolean): boolean => {
    const withinBudget = isWithinScrollTriggerBudget(
      scrollTriggered,
      state.autoLoadCount,
      maxAutoLoadsPerScrollTrigger
    );
    const shouldQueueNext = autoFill && canContinueLoading() && withinBudget;
    logScrollTriggerCap(withinBudget);
    if (shouldQueueNext) {
      logDebug('queue-next', { autoLoadCount: state.autoLoadCount, scrollTriggered });
    }
    return shouldQueueNext;
  };
  const runBatch = async (load: ActiveLoad, scrollTriggered: boolean) => {
    let loadSucceeded = false;
    try {
      await Promise.resolve(onLoadMore());
      loadSucceeded = true;
      logLoadComplete(load, scrollTriggered);
    } catch (error) {
      logger.error('[useInfiniteScroll] Failed to load more items:', error);
    } finally {
      isLoading.value = false;
    }
    if (loadSucceeded && shouldQueueNextLoad(scrollTriggered)) {
      await nextTick();
      resumeAutoFill(scrollTriggered);
    }
  };
  const checkAndLoadMoreInternal = async (scrollTriggered = false, resetAutoLoadCycle = false) => {
    const load = beginLoad(scrollTriggered, resetAutoLoadCycle);
    if (load) await runBatch(load, scrollTriggered);
  };
  const resumeAutoFill = (scrollTriggered: boolean) => {
    if (canContinueLoading()) void checkAndLoadMoreInternal(scrollTriggered);
  };
  const checkAndLoadMore = async (scrollTriggered = false) => {
    await checkAndLoadMoreInternal(scrollTriggered, !scrollTriggered);
  };
  const isActiveIntersection = (
    target: IntersectionObserverEntry | undefined
  ): target is IntersectionObserverEntry => Boolean(target?.isIntersecting) && enabled.value;
  const handleIntersection = (entries: IntersectionObserverEntry[]) => {
    if (state.isStopped) return;
    const target = entries[0];
    if (!isActiveIntersection(target)) return;
    logDebug('intersection', {
      autoLoadCount: state.autoLoadCount,
      intersectionRatio: target.intersectionRatio,
      rectTop: Math.round(target.boundingClientRect.top),
    });
    resetAutoLoadState('intersection');
    void checkAndLoadMore(true);
  };
  const createObserver = (): boolean => {
    if (!canUseObserver) {
      if (!warnedObserverUnavailable) {
        warnedObserverUnavailable = true;
        logger.warn(
          '[useInfiniteScroll] IntersectionObserver unavailable; scroll fallback is required'
        );
      }
      return false;
    }
    state.observer?.disconnect();
    state.observer = new IntersectionObserver(handleIntersection, { rootMargin, threshold });
    if (sentinelRef.value) {
      state.observer.observe(sentinelRef.value);
      logDebug('observe', { rootMargin, threshold });
    }
    return true;
  };
  const handleScroll = () => {
    if (state.isStopped || !enabled.value) return;
    if (state.scrollTimeout) return;
    state.scrollTimeout = setTimeout(() => {
      state.scrollTimeout = null;
      if (state.isStopped || !enabled.value) return;
      void checkAndLoadMore(true);
    }, scrollThrottleMs);
  };
  const start = () => {
    if (!state.isStopped) {
      logDebug('start-skip', { reason: 'already-started' });
      return;
    }
    state.isStopped = false;
    resetAutoLoadState('start');
    logDebug('start', { autoFill, autoLoadOnReady, maxAutoLoads, rootMargin, threshold });
    const observerReady = createObserver();
    if (typeof window !== 'undefined' && useScrollFallback) {
      window.addEventListener('scroll', handleScroll, { passive: true });
      logDebug('scroll-fallback-start', { scrollThrottleMs });
    }
    if (!observerReady && !useScrollFallback) {
      logDebug('start-without-observer', { useScrollFallback });
    }
    if (autoLoadOnReady) {
      nextTick(() => {
        if (!state.isStopped) void checkAndLoadMore();
      });
    }
  };
  const stop = () => {
    if (state.isStopped) {
      logDebug('stop-skip', { reason: 'already-stopped' });
      return;
    }
    state.isStopped = true;
    state.observer?.disconnect();
    state.observer = null;
    resetAutoLoadState('stop');
    if (typeof window !== 'undefined' && useScrollFallback) {
      window.removeEventListener('scroll', handleScroll);
      logDebug('scroll-fallback-stop');
    }
    if (state.scrollTimeout) {
      clearTimeout(state.scrollTimeout);
      state.scrollTimeout = null;
    }
    logDebug('stop');
  };
  watch(
    sentinelRef,
    (el, oldEl) => {
      if (state.isStopped || el === oldEl || !state.observer) return;
      logDebug('sentinel-change', {
        hasNew: Boolean(el),
        hadOld: Boolean(oldEl),
      });
      state.observer.disconnect();
      if (el) {
        state.observer.observe(el);
        if (autoLoadOnReady) {
          nextTick(() => {
            if (!state.isStopped) void checkAndLoadMore();
          });
        }
      }
    },
    { flush: 'post' }
  );
  watch(enabled, (newEnabled) => {
    logDebug('enabled-change', { enabled: newEnabled });
    if (newEnabled) start();
    else stop();
  });
  onMounted(() => {
    if (enabled.value) start();
  });
  onUnmounted(() => {
    stop();
  });
  return { isLoading, stop, start, checkAndLoadMore };
}
