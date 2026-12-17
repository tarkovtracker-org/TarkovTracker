// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  beginTaskCoreRefresh,
  cleanupExpiredStartupCache,
  createStartupRequest,
  finishTaskCoreRefresh,
  hasRenderableCriticalMetadata,
  hydrateStartupTasks,
  isStartupCurrent,
  loadStartupCore,
  markRenderableInitialized,
  metadataScope,
  releaseInitialization,
  reusableInitialization,
  runInitialization,
} from '@/stores/metadata/startup';
import { getPromiseStore } from '@/stores/tarkov/promiseStore';
import { queueIdleTask } from '@/utils/idleScheduler';
import { logger } from '@/utils/logger';
import * as cacheUtils from '@/utils/tarkovCache';
import type { MetadataStore } from '@/stores/useMetadata';
import { createDeferred } from '#tests/test-helpers/createDeferred';
vi.mock('@/utils/idleScheduler', () => ({ queueIdleTask: vi.fn(async () => undefined) }));
vi.mock('@/utils/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
const loaderNames = [
  'checkCachePurge',
  'fetchBootstrapData',
  'fetchHideoutData',
  'fetchPrestigeData',
  'fetchEditionsData',
  'fetchTasksCoreData',
  'fetchItemsLiteData',
  'fetchTaskObjectivesData',
  'fetchTaskRewardsData',
  'revalidateCachedTaskAliases',
  'loadStaticMapData',
  'fetchAllData',
] as const;
/** A store double exposing only what the startup phases read and call, recording call order. */
const createStore = () => {
  const events: string[] = [];
  const loaders = Object.fromEntries(
    loaderNames.map((name) => [name, vi.fn(async () => void events.push(name))])
  );
  const store = {
    ...loaders,
    initialized: false,
    initializationFailed: false,
    tasksCoreRefreshing: false,
    languageCode: 'en',
    tasks: [{ id: 'task' }],
    hideoutStations: [{ id: 'station', levels: [] }],
    getApiGameMode: vi.fn(() => 'regular'),
    applyCriticalCachedData: vi.fn(() => true),
    scheduleCachedEditionsRevalidation: vi.fn(() => void events.push('scheduleEditions')),
    loadCriticalCacheData: vi.fn(async () => null),
    assertCriticalMetadataReady: vi.fn(() => void events.push('assert')),
  };
  return { store: store as unknown as MetadataStore, events };
};
const cachedBundle = { scope: 'regular-en', tasksCore: { tasks: [], maps: [], traders: [] } };
describe('task core refresh tokens', () => {
  it('stays refreshing until every overlapping phase finishes', () => {
    const state = { tasksCoreRefreshing: false };
    const setup = beginTaskCoreRefresh(state);
    const core = beginTaskCoreRefresh(state);
    finishTaskCoreRefresh(state, setup);
    expect(state.tasksCoreRefreshing).toBe(true);
    finishTaskCoreRefresh(state, setup);
    expect(state.tasksCoreRefreshing).toBe(true);
    finishTaskCoreRefresh(state, core);
    expect(state.tasksCoreRefreshing).toBe(false);
  });
});
describe('startup readiness helpers', () => {
  it('requires both tasks and hideout stations to render', () => {
    expect(
      hasRenderableCriticalMetadata({ tasks: [{ id: 't' }], hideoutStations: [] } as never)
    ).toBe(false);
    expect(
      hasRenderableCriticalMetadata({ tasks: [], hideoutStations: [{ id: 's' }] } as never)
    ).toBe(false);
    expect(
      hasRenderableCriticalMetadata({
        tasks: [{ id: 't' }],
        hideoutStations: [{ id: 's' }],
      } as never)
    ).toBe(true);
  });
  it('marks first initialization once a refresh can render', () => {
    const { store } = createStore();
    store.initializationFailed = true;
    markRenderableInitialized(store);
    expect([store.initialized, store.initializationFailed]).toEqual([true, false]);
    store.initializationFailed = true;
    markRenderableInitialized(store);
    expect(store.initializationFailed).toBe(true);
    const empty = createStore().store;
    empty.tasks = [];
    markRenderableInitialized(empty);
    expect(empty.initialized).toBe(false);
  });
  it('logs a failed expired-cache cleanup', async () => {
    const failure = new Error('quota');
    vi.spyOn(cacheUtils, 'cleanupExpiredCache').mockRejectedValueOnce(failure);
    cleanupExpiredStartupCache();
    await flushPromises();
    expect(logger.error).toHaveBeenCalledWith(
      '[MetadataStore] Error during cache cleanup:',
      failure
    );
  });
});
describe('createStartupRequest', () => {
  beforeEach(() => vi.clearAllMocks());
  it('defaults to an eager network refresh owned by the caller', () => {
    const { store } = createStore();
    expect(metadataScope(store)).toBe('regular-en');
    const request = createStartupRequest(store, true, { cachedData: undefined });
    expect(request).toMatchObject({ forceRefresh: true, deferHeavy: false, cachedData: null });
    expect(request.isCurrent()).toBe(true);
    expect(isStartupCurrent(request)).toBe(true);
  });
  it('stops being current when aborted, rescoped, or disowned', () => {
    const { store } = createStore();
    const controller = new AbortController();
    let owner = true;
    const request = createStartupRequest(store, false, {
      signal: controller.signal,
      isOwner: () => owner,
    });
    owner = false;
    expect(request.isCurrent()).toBe(false);
    owner = true;
    store.languageCode = 'fr';
    expect(request.isCurrent()).toBe(false);
    store.languageCode = 'en';
    expect(request.isCurrent()).toBe(true);
    controller.abort();
    expect(request.isCurrent()).toBe(false);
    expect(() => isStartupCurrent(request)).toThrow(controller.signal.reason as Error);
  });
});
describe('startup phases', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(queueIdleTask).mockResolvedValue();
  });
  it('runs the network core, then hydration, holding readiness only for the core', async () => {
    const { store, events } = createStore();
    const request = createStartupRequest(store, false, {});
    const core = createDeferred<undefined>();
    vi.mocked(store.fetchTasksCoreData).mockImplementationOnce(() => {
      events.push('fetchTasksCoreData');
      return core.promise;
    });
    const pending = loadStartupCore(store, request);
    expect(store.tasksCoreRefreshing).toBe(true);
    await flushPromises();
    core.resolve(undefined);
    const loads = await pending;
    expect(store.tasksCoreRefreshing).toBe(false);
    await hydrateStartupTasks(store, request, loads!);
    expect(events).toEqual([
      'checkCachePurge',
      'fetchBootstrapData',
      'fetchHideoutData',
      'fetchPrestigeData',
      'fetchEditionsData',
      'fetchTasksCoreData',
      'fetchItemsLiteData',
      'fetchTaskObjectivesData',
      'fetchTaskRewardsData',
    ]);
  });
  it('reuses applied cache data and revalidates it in the background', async () => {
    const { store, events } = createStore();
    const request = createStartupRequest(store, false, { cachedData: cachedBundle as never });
    const loads = await loadStartupCore(store, request);
    expect(store.applyCriticalCachedData).toHaveBeenCalledWith(cachedBundle);
    expect(events).toEqual([
      'checkCachePurge',
      'fetchBootstrapData',
      'revalidateCachedTaskAliases',
      'scheduleEditions',
    ]);
    await loads!.loadItemsLite();
    expect(store.fetchItemsLiteData).toHaveBeenCalledWith(false, undefined);
  });
  it('returns no loads once a newer startup owns the scope', async () => {
    const { store, events } = createStore();
    let owner = true;
    vi.mocked(store.fetchBootstrapData).mockImplementationOnce(async () => {
      owner = false;
    });
    const request = createStartupRequest(store, false, { isOwner: () => owner });
    await expect(loadStartupCore(store, request)).resolves.toBeNull();
    expect(events).toEqual(['checkCachePurge']);
    expect(store.tasksCoreRefreshing).toBe(false);
  });
  it('queues deferred catalogs and rewards behind their claim checks', async () => {
    const { store, events } = createStore();
    const request = createStartupRequest(store, false, { deferHeavy: true });
    const loads = await loadStartupCore(store, request);
    await hydrateStartupTasks(store, request, loads!);
    expect(vi.mocked(queueIdleTask).mock.calls.map(([, options]) => options?.timeout)).toEqual([
      3000, 3500, 3000, 4000,
    ]);
    const promises = getPromiseStore(store);
    promises.editionsRequestVersion += 1;
    events.length = 0;
    for (const [task] of vi.mocked(queueIdleTask).mock.calls) await task();
    expect(events).toEqual([
      'fetchPrestigeData',
      'fetchTaskObjectivesData',
      'fetchTaskRewardsData',
    ]);
  });
});
describe('initialization phases', () => {
  beforeEach(() => vi.clearAllMocks());
  const runFor = (store: MetadataStore, overrides: { forceRefresh?: boolean } = {}) => {
    let current = true;
    const run = {
      forceRefresh: false,
      isCurrent: () => current,
      taskCoreRefreshId: beginTaskCoreRefresh(store),
      ...overrides,
    };
    return { run, supersede: () => (current = false) };
  };
  it('shares an in-flight initialization only for the same scope without a forced refresh', () => {
    const promises = getPromiseStore({});
    expect(reusableInitialization(promises, '', false)).toBeNull();
    const inFlight = Promise.resolve();
    promises.initPromise = inFlight;
    promises.initScope = 'regular-en';
    expect(reusableInitialization(promises, 'regular-en', false)).toBe(inFlight);
    expect(reusableInitialization(promises, 'regular-en', true)).toBeNull();
    expect(reusableInitialization(promises, 'pve-en', false)).toBeNull();
  });
  it('clears in-flight state only for the newest initialization', () => {
    const promises = getPromiseStore({});
    promises.initVersion = 2;
    promises.isInitializing = true;
    promises.initPromise = Promise.resolve();
    releaseInitialization(promises, 1);
    expect(promises.isInitializing).toBe(true);
    releaseInitialization(promises, 2);
    expect([promises.isInitializing, promises.initPromise]).toEqual([false, null]);
  });
  it('paints cached data first and completes after the refresh', async () => {
    const { store } = createStore();
    vi.mocked(store.loadCriticalCacheData).mockResolvedValueOnce(cachedBundle as never);
    const { run } = runFor(store);
    await runInitialization(store, run);
    expect(logger.debug).toHaveBeenCalledWith(
      '[MetadataStore] Critical cache exists, skipping loading screen'
    );
    expect(store.fetchAllData).toHaveBeenCalledWith(false, {
      deferHeavy: true,
      cachedData: cachedBundle,
      isOwner: run.isCurrent,
      prefetchItems: undefined,
      prioritizeTaskObjectives: undefined,
    });
    expect(store.tasksCoreRefreshing).toBe(false);
    expect(store.assertCriticalMetadataReady).toHaveBeenCalledOnce();
    expect([store.initialized, store.initializationFailed]).toEqual([true, false]);
  });
  it('skips the cache read for a forced refresh', async () => {
    const { store } = createStore();
    await runInitialization(store, runFor(store, { forceRefresh: true }).run);
    expect(store.loadCriticalCacheData).not.toHaveBeenCalled();
    expect(store.fetchAllData).toHaveBeenCalledWith(
      true,
      expect.objectContaining({ deferHeavy: false, cachedData: null })
    );
  });
  it.each(['loadStaticMapData', 'loadCriticalCacheData', 'fetchAllData'] as const)(
    'yields to a newer initialization during %s',
    async (step) => {
      const { store } = createStore();
      const { run, supersede } = runFor(store);
      vi.mocked(store[step] as () => Promise<unknown>).mockImplementationOnce(async () => {
        supersede();
        return null;
      });
      await runInitialization(store, run);
      expect(store.assertCriticalMetadataReady).not.toHaveBeenCalled();
      expect(store.initialized).toBe(false);
      expect(store.fetchAllData).toHaveBeenCalledTimes(step === 'fetchAllData' ? 1 : 0);
    }
  );
});
