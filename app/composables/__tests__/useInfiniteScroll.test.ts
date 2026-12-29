import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useInfiniteScroll, type UseInfiniteScrollOptions } from '@/composables/useInfiniteScroll';
import { logger } from '@/utils/logger';
vi.mock('@/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));
class MockIntersectionObserver {
  readonly root = null;
  readonly rootMargin = '0px';
  readonly thresholds = [0];
  disconnect: IntersectionObserver['disconnect'] = vi.fn();
  observe: IntersectionObserver['observe'] = vi.fn();
  takeRecords: IntersectionObserver['takeRecords'] = vi.fn(() => []);
  unobserve: IntersectionObserver['unobserve'] = vi.fn();
}
const createClientRects = (rects: DOMRect[]): DOMRectList =>
  Object.assign(rects, { item: (index: number) => rects[index] ?? null });
const sentinels: HTMLElement[] = [];
const createSentinelElement = () => {
  const sentinel = document.createElement('div');
  sentinels.push(sentinel);
  sentinel.getBoundingClientRect = () => new DOMRect(0, 100, 100, 20);
  sentinel.getClientRects = () => createClientRects([sentinel.getBoundingClientRect()]);
  return sentinel;
};
const flushMicrotasks = async (cycles = 8) => {
  for (let index = 0; index < cycles; index += 1) {
    await nextTick();
    await Promise.resolve();
  }
};
const mountHarness = async (
  onLoadMore: () => void | Promise<void>,
  options: UseInfiniteScrollOptions
) => {
  const sentinel = createSentinelElement();
  document.body.append(sentinel);
  const sentinelRef = ref<HTMLElement | null>(sentinel);
  let result: ReturnType<typeof useInfiniteScroll> | undefined;
  const wrapper = mount(
    defineComponent({
      setup() {
        result = useInfiniteScroll(sentinelRef, onLoadMore, options);
        return () => null;
      },
    })
  );
  await nextTick();
  if (!result) {
    throw new Error('Failed to initialize useInfiniteScroll harness');
  }
  return { result, wrapper, sentinel, sentinelRef };
};
describe('useInfiniteScroll', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    for (const sentinel of sentinels.splice(0)) sentinel.remove();
  });
  it.each(['detached', 'hidden'] as const)(
    'waits for a %s sentinel to have layout before consuming the auto-load budget',
    async (state) => {
      const onLoadMore = vi.fn();
      const { result, wrapper, sentinel } = await mountHarness(onLoadMore, {
        autoLoadOnReady: false,
        maxAutoLoads: 1,
      });
      const getClientRects = sentinel.getClientRects;
      if (state === 'detached') sentinel.remove();
      else sentinel.getClientRects = () => createClientRects([]);
      await result.checkAndLoadMore();
      await flushMicrotasks();
      expect(onLoadMore).not.toHaveBeenCalled();
      expect(logger.warn).not.toHaveBeenCalled();
      document.body.append(sentinel);
      sentinel.getClientRects = getClientRects;
      await result.checkAndLoadMore(true);
      await flushMicrotasks();
      expect(onLoadMore).toHaveBeenCalledTimes(1);
      wrapper.unmount();
    }
  );
  it('stops queued auto-fill when the sentinel loses its layout box', async () => {
    const onLoadMore = vi.fn(() => {
      sentinel.getClientRects = () => createClientRects([]);
    });
    const { result, wrapper, sentinel } = await mountHarness(onLoadMore, {
      autoLoadOnReady: false,
      maxAutoLoads: 8,
    });
    await result.checkAndLoadMore();
    await flushMicrotasks(12);
    expect(onLoadMore).toHaveBeenCalledTimes(1);
    expect(logger.warn).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('does not load when a rendered sentinel is outside the preload range', async () => {
    const onLoadMore = vi.fn();
    const { result, wrapper, sentinel } = await mountHarness(onLoadMore, {
      autoLoadOnReady: false,
      rootMargin: '700px',
    });
    sentinel.getBoundingClientRect = () => new DOMRect(0, window.innerHeight + 701, 100, 20);
    await result.checkAndLoadMore();
    expect(onLoadMore).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('stops auto-fill after a rejection and allows a manual retry', async () => {
    const onLoadMore = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error('load failed'));
    const { result, wrapper, sentinel } = await mountHarness(onLoadMore, {
      autoFill: true,
      autoLoadOnReady: false,
      maxAutoLoads: 3,
    });
    await result.checkAndLoadMore();
    await flushMicrotasks();
    expect(onLoadMore).toHaveBeenCalledTimes(1);
    expect(result.isLoading.value).toBe(false);
    onLoadMore.mockImplementationOnce(async () => {
      sentinel.remove();
    });
    await result.checkAndLoadMore();
    await flushMicrotasks();
    expect(onLoadMore).toHaveBeenCalledTimes(2);
    expect(sentinel.isConnected).toBe(false);
    expect(result.isLoading.value).toBe(false);
    wrapper.unmount();
  });
  it('starts a fresh auto-load cycle on external checks', async () => {
    const onLoadMore = vi.fn();
    const { result, wrapper } = await mountHarness(onLoadMore, {
      autoLoadOnReady: false,
      maxAutoLoads: 1,
      rootMargin: '0px',
    });
    await result.checkAndLoadMore();
    await flushMicrotasks();
    expect(onLoadMore).toHaveBeenCalledTimes(1);
    await result.checkAndLoadMore();
    await flushMicrotasks();
    expect(onLoadMore).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });
  it('keeps queued auto-fill checks capped by maxAutoLoads', async () => {
    const onLoadMore = vi.fn();
    const { result, wrapper } = await mountHarness(onLoadMore, {
      autoLoadOnReady: false,
      maxAutoLoads: 2,
      rootMargin: '0px',
    });
    await result.checkAndLoadMore();
    await flushMicrotasks(12);
    const warnMock = vi.mocked(logger.warn);
    expect(onLoadMore).toHaveBeenCalledTimes(2);
    expect(warnMock).toHaveBeenCalledTimes(1);
    expect(warnMock).toHaveBeenCalledWith(
      '[useInfiniteScroll] Max auto-load cycles reached, pausing'
    );
    wrapper.unmount();
  });
  it('ignores checks while a batch is still loading', async () => {
    let finishLoad = () => {};
    const onLoadMore = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishLoad = resolve;
        })
    );
    const { result, wrapper } = await mountHarness(onLoadMore, {
      autoFill: false,
      autoLoadOnReady: false,
      debug: true,
      debugLabel: 'busy',
    });
    const firstLoad = result.checkAndLoadMore();
    expect(result.isLoading.value).toBe(true);
    await result.checkAndLoadMore();
    expect(onLoadMore).toHaveBeenCalledTimes(1);
    expect(logger.info).toHaveBeenCalledWith('[useInfiniteScroll:busy] skip', {
      reason: 'already-loading',
      scrollTriggered: false,
    });
    finishLoad();
    await firstLoad;
    expect(result.isLoading.value).toBe(false);
    expect(logger.info).toHaveBeenCalledWith(
      '[useInfiniteScroll:busy] load-complete',
      expect.objectContaining({ autoLoadCount: 0, rectTop: 100, scrollTriggered: false })
    );
    wrapper.unmount();
  });
  it('logs a failed batch and clears the loading flag', async () => {
    const error = new Error('load failed');
    const onLoadMore = vi.fn(() => Promise.reject(error));
    const { result, wrapper } = await mountHarness(onLoadMore, {
      autoFill: false,
      autoLoadOnReady: false,
    });
    await result.checkAndLoadMore();
    await flushMicrotasks();
    expect(onLoadMore).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith(
      '[useInfiniteScroll] Failed to load more items:',
      error
    );
    expect(result.isLoading.value).toBe(false);
    wrapper.unmount();
  });
  it('caps chained batches per scroll trigger', async () => {
    const onLoadMore = vi.fn();
    const { result, wrapper } = await mountHarness(onLoadMore, {
      autoLoadOnReady: false,
      debug: true,
      debugLabel: 'cap',
      maxAutoLoads: 10,
      maxAutoLoadsPerScrollTrigger: 2,
    });
    await result.checkAndLoadMore(true);
    await flushMicrotasks(12);
    expect(onLoadMore).toHaveBeenCalledTimes(2);
    expect(logger.info).toHaveBeenCalledWith('[useInfiniteScroll:cap] queue-stop', {
      autoLoadCount: 2,
      maxAutoLoadsPerScrollTrigger: 2,
      reason: 'scroll-trigger-cap',
    });
    expect(logger.warn).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('reports why a check was skipped or deferred', async () => {
    const onLoadMore = vi.fn();
    const enabled = ref(true);
    const { result, wrapper, sentinel, sentinelRef } = await mountHarness(onLoadMore, {
      autoLoadOnReady: false,
      debug: true,
      debugLabel: 'skip',
      enabled,
      rootMargin: '200px',
    });
    const info = vi.mocked(logger.info);
    sentinelRef.value = null;
    await result.checkAndLoadMore(true);
    sentinelRef.value = sentinel;
    sentinel.getBoundingClientRect = () => new DOMRect(0, window.innerHeight + 200, 100, 20);
    await result.checkAndLoadMore();
    enabled.value = false;
    await result.checkAndLoadMore();
    await nextTick();
    await result.checkAndLoadMore();
    expect(onLoadMore).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledWith('[useInfiniteScroll:skip] skip', {
      reason: 'missing-sentinel',
      scrollTriggered: true,
    });
    expect(info).toHaveBeenCalledWith('[useInfiniteScroll:skip] defer', {
      autoLoadCount: 0,
      marginPx: 200,
      rectTop: window.innerHeight + 200,
      scrollTriggered: false,
      viewportHeight: window.innerHeight,
    });
    expect(info).toHaveBeenCalledWith('[useInfiniteScroll:skip] skip', {
      reason: 'disabled',
      scrollTriggered: false,
    });
    expect(info).toHaveBeenLastCalledWith('[useInfiniteScroll:skip] skip', {
      reason: 'stopped',
      scrollTriggered: false,
    });
    wrapper.unmount();
  });
  describe('observer intersections', () => {
    let observerCallback: IntersectionObserverCallback | undefined;
    class CapturingIntersectionObserver extends MockIntersectionObserver {
      constructor(callback: IntersectionObserverCallback) {
        super();
        observerCallback = callback;
      }
    }
    const entry = (isIntersecting: boolean) =>
      ({
        boundingClientRect: new DOMRect(0, 100.4, 100, 20),
        intersectionRatio: 0.5,
        isIntersecting,
      }) as IntersectionObserverEntry;
    const intersect = (...entries: IntersectionObserverEntry[]) =>
      observerCallback?.(entries, {} as IntersectionObserver);
    beforeEach(() => {
      observerCallback = undefined;
      vi.stubGlobal('IntersectionObserver', CapturingIntersectionObserver);
    });
    it('loads when the first observed entry intersects', async () => {
      const onLoadMore = vi.fn();
      const { wrapper } = await mountHarness(onLoadMore, { autoLoadOnReady: false });
      intersect(entry(true));
      await flushMicrotasks();
      expect(onLoadMore).toHaveBeenCalledTimes(1);
      wrapper.unmount();
    });
    it('ignores empty batches and a first entry that does not intersect', async () => {
      const onLoadMore = vi.fn();
      const { wrapper } = await mountHarness(onLoadMore, { autoLoadOnReady: false });
      intersect();
      intersect(entry(false));
      intersect(entry(false), entry(true));
      await flushMicrotasks();
      expect(onLoadMore).not.toHaveBeenCalled();
      wrapper.unmount();
    });
    it('ignores intersections while disabled or stopped', async () => {
      const onLoadMore = vi.fn();
      const enabled = ref(true);
      const { result, wrapper } = await mountHarness(onLoadMore, {
        autoLoadOnReady: false,
        enabled,
      });
      enabled.value = false;
      intersect(entry(true));
      await flushMicrotasks();
      enabled.value = true;
      await flushMicrotasks();
      result.stop();
      intersect(entry(true));
      await flushMicrotasks();
      expect(onLoadMore).not.toHaveBeenCalled();
      wrapper.unmount();
    });
    it('logs each intersection before resetting the auto-load budget', async () => {
      const onLoadMore = vi.fn();
      const { wrapper } = await mountHarness(onLoadMore, {
        autoLoadOnReady: false,
        debug: true,
        debugLabel: 'observer',
      });
      const info = vi.mocked(logger.info);
      intersect(entry(true));
      await flushMicrotasks();
      info.mockClear();
      intersect(entry(true));
      await flushMicrotasks();
      expect(info.mock.calls.slice(0, 2)).toEqual([
        [
          '[useInfiniteScroll:observer] intersection',
          { autoLoadCount: 1, intersectionRatio: 0.5, rectTop: 100 },
        ],
        ['[useInfiniteScroll:observer] auto-load-reset', { reason: 'intersection' }],
      ]);
      expect(onLoadMore).toHaveBeenCalledTimes(2);
      wrapper.unmount();
    });
  });
});
