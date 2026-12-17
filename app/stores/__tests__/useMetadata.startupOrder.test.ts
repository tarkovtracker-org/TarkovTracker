// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPromiseStore } from '@/stores/tarkov/promiseStore';
import { useMetadataStore } from '@/stores/useMetadata';
import { queueIdleTask } from '@/utils/idleScheduler';
import { logger } from '@/utils/logger';
import * as cacheUtils from '@/utils/tarkovCache';
import type { HideoutStation, Task } from '@/types/tarkov';
import { createDeferred } from '#tests/test-helpers/createDeferred';
vi.mock('@/utils/idleScheduler', () => ({ queueIdleTask: vi.fn(async () => undefined) }));
vi.mock('@/utils/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
type Store = ReturnType<typeof useMetadataStore>;
const loaders = [
  'checkCachePurge',
  'fetchBootstrapData',
  'fetchHideoutData',
  'fetchPrestigeData',
  'fetchEditionsData',
  'fetchTasksCoreData',
  'fetchItemsLiteData',
  'fetchTaskObjectivesData',
  'fetchTaskRewardsData',
] as const;
const coreSteps = ['checkCachePurge', 'fetchBootstrapData', 'fetchHideoutData'];
const cachedBundle = (store: Store) => ({
  scope: `${store.getApiGameMode()}-${store.languageCode}`,
  purgeGeneration: 0,
  tasksCore: { tasks: [{ id: 'task' }], maps: [], traders: [] },
  hideout: { hideoutStations: [] },
  prestige: { prestige: [] },
  editions: { editions: [], storyChapters: [] },
});
describe('metadata startup phase order', () => {
  let store: Store;
  let events: string[];
  const idleTasks = () => vi.mocked(queueIdleTask).mock.calls.map(([task]) => task);
  const settle = (promise: Promise<unknown>) => {
    const outcome = vi.fn();
    promise.then(
      () => outcome('resolved'),
      (error: Error) => outcome(error.message)
    );
    return outcome;
  };
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    events = [];
    store = useMetadataStore();
    store.tasks = [{ id: 'task', name: 'Task', objectives: [] }] as Task[];
    store.hideoutStations = [{ id: 'station', name: 'Station', levels: [] }] as HideoutStation[];
    vi.spyOn(cacheUtils, 'cleanupExpiredCache').mockResolvedValue(0);
    for (const name of loaders) {
      vi.spyOn(store, name).mockImplementation(async () => {
        events.push(name);
      });
    }
    vi.spyOn(store, 'assertCriticalMetadataReady').mockImplementation(() => {
      events.push('assert');
    });
    vi.mocked(queueIdleTask).mockImplementation(async (_task, options) => {
      events.push(`idle:${options?.timeout}`);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  it('starts eager catalogs with the core and awaits rewards before readiness', async () => {
    store.initialized = false;
    await store.fetchAllData(false);
    expect(events).toEqual([
      ...coreSteps,
      'fetchPrestigeData',
      'fetchEditionsData',
      'fetchTasksCoreData',
      'fetchItemsLiteData',
      'fetchTaskObjectivesData',
      'fetchTaskRewardsData',
      'assert',
    ]);
    expect(store.initialized).toBe(true);
    expect(store.initializationFailed).toBe(false);
    expect(store.tasksCoreRefreshing).toBe(false);
    expect(cacheUtils.cleanupExpiredCache).toHaveBeenCalledOnce();
  });
  it('defers heavy catalogs, objectives, and rewards to idle time', async () => {
    await store.fetchAllData(false, { deferHeavy: true });
    expect(events).toEqual([
      ...coreSteps,
      'idle:3000',
      'idle:3500',
      'fetchTasksCoreData',
      'fetchItemsLiteData',
      'idle:3000',
      'idle:4000',
      'assert',
    ]);
    events.length = 0;
    for (const task of idleTasks()) await task();
    expect(events).toEqual([
      'fetchPrestigeData',
      'fetchEditionsData',
      'fetchTaskObjectivesData',
      'fetchTaskRewardsData',
    ]);
  });
  it('skips deferred editions and rewards claimed by a newer request', async () => {
    await store.fetchAllData(false, { deferHeavy: true });
    const promises = getPromiseStore(store);
    promises.editionsRequestVersion += 1;
    promises.taskRewardsRequestVersion += 1;
    events.length = 0;
    for (const task of idleTasks()) await task();
    expect(events).toEqual(['fetchPrestigeData', 'fetchTaskObjectivesData']);
  });
  it('skips every deferred load once the startup loses ownership', async () => {
    let owner = true;
    await store.fetchAllData(false, { deferHeavy: true, isOwner: () => owner });
    owner = false;
    events.length = 0;
    for (const task of idleTasks()) await task();
    expect(events).toEqual([]);
  });
  it('logs deferred failures unless the startup was aborted', async () => {
    const failure = new Error('offline');
    for (const name of loaders.slice(3)) vi.mocked(store[name]).mockRejectedValue(failure);
    vi.mocked(store.fetchTasksCoreData).mockResolvedValue();
    vi.mocked(store.fetchItemsLiteData).mockResolvedValue();
    await store.fetchAllData(false, { deferHeavy: true });
    for (const task of idleTasks()) await expect(task()).resolves.toBeUndefined();
    expect(vi.mocked(logger.error).mock.calls).toEqual([
      ['[MetadataStore] Error fetching deferred prestige data:', failure],
      ['[MetadataStore] Error fetching deferred editions data:', failure],
      ['[MetadataStore] Error fetching deferred task objectives data:', failure],
      ['[MetadataStore] Error fetching deferred data:', failure],
    ]);
    vi.clearAllMocks();
    const controller = new AbortController();
    await store.fetchAllData(false, { deferHeavy: true, signal: controller.signal });
    vi.mocked(store.fetchPrestigeData).mockImplementation(async () => {
      controller.abort();
      throw failure;
    });
    for (const task of idleTasks()) await task();
    expect(logger.error).not.toHaveBeenCalled();
  });
  it('starts prioritized objectives immediately while rewards stay deferred', async () => {
    await store.fetchAllData(false, { deferHeavy: true, prioritizeTaskObjectives: true });
    expect(events).toEqual([
      ...coreSteps,
      'idle:3000',
      'idle:3500',
      'fetchTasksCoreData',
      'fetchItemsLiteData',
      'fetchTaskObjectivesData',
      'idle:4000',
      'assert',
    ]);
  });
  it('hydrates objectives eagerly and skips rewards when the core has no tasks', async () => {
    store.tasks = [];
    await store.fetchAllData(false, { deferHeavy: true });
    expect(events).toEqual([
      ...coreSteps,
      'idle:3000',
      'idle:3500',
      'fetchTasksCoreData',
      'fetchItemsLiteData',
      'fetchTaskObjectivesData',
      'assert',
    ]);
  });
  it('reuses applied critical cache data and revalidates it in the background', async () => {
    const apply = vi.spyOn(store, 'applyCriticalCachedData').mockImplementation(() => {
      events.push('applyCriticalCachedData');
      return true;
    });
    const aliases = vi.spyOn(store, 'revalidateCachedTaskAliases').mockImplementation(async () => {
      events.push('revalidateCachedTaskAliases');
    });
    const editions = vi
      .spyOn(store, 'scheduleCachedEditionsRevalidation')
      .mockImplementation(() => {
        events.push('scheduleCachedEditionsRevalidation');
      });
    const cachedData = cachedBundle(store) as never;
    const signal = new AbortController().signal;
    await store.fetchAllData(false, { cachedData, signal });
    expect(events).toEqual([
      'checkCachePurge',
      'applyCriticalCachedData',
      'fetchBootstrapData',
      'revalidateCachedTaskAliases',
      'scheduleCachedEditionsRevalidation',
      'fetchItemsLiteData',
      'fetchTaskObjectivesData',
      'fetchTaskRewardsData',
      'assert',
    ]);
    expect(apply).toHaveBeenCalledWith(cachedData);
    const isOwner = aliases.mock.calls[0]?.[2];
    expect(aliases).toHaveBeenCalledWith(undefined, signal, expect.any(Function));
    expect(editions).toHaveBeenCalledWith(isOwner, signal);
    expect(store.fetchItemsLiteData).toHaveBeenCalledWith(false, signal);
  });
  it('fetches the network core when a forced refresh carries cached data', async () => {
    const apply = vi.spyOn(store, 'applyCriticalCachedData');
    await store.fetchAllData(true, { cachedData: cachedBundle(store) as never });
    expect(apply).not.toHaveBeenCalled();
    expect(store.fetchTasksCoreData).toHaveBeenCalledWith(true, undefined, expect.any(Function));
    expect(store.fetchTaskRewardsData).toHaveBeenCalledWith(true, undefined);
  });
  it('waits for in-flight core loads before rejecting a task core failure', async () => {
    const hideout = createDeferred<undefined>();
    vi.mocked(store.fetchHideoutData).mockReturnValueOnce(hideout.promise);
    vi.mocked(store.fetchTasksCoreData).mockRejectedValueOnce(new Error('core offline'));
    const outcome = settle(store.fetchAllData(false));
    await flushPromises();
    expect(outcome).not.toHaveBeenCalled();
    expect(store.tasksCoreRefreshing).toBe(true);
    hideout.resolve(undefined);
    await flushPromises();
    expect(outcome).toHaveBeenCalledExactlyOnceWith('core offline');
    expect(store.tasksCoreRefreshing).toBe(false);
    expect(events).not.toContain('fetchItemsLiteData');
  });
  it('waits for in-flight hydration before rejecting an eager rewards failure', async () => {
    const objectives = createDeferred<undefined>();
    vi.mocked(store.fetchTaskObjectivesData).mockReturnValueOnce(objectives.promise);
    vi.mocked(store.fetchTaskRewardsData).mockRejectedValueOnce(new Error('rewards offline'));
    const outcome = settle(store.fetchAllData(false));
    await flushPromises();
    expect(outcome).not.toHaveBeenCalled();
    objectives.resolve(undefined);
    await flushPromises();
    expect(outcome).toHaveBeenCalledExactlyOnceWith('rewards offline');
    expect(events).not.toContain('assert');
  });
  it('rejects bootstrap failures before starting the core', async () => {
    vi.mocked(store.fetchBootstrapData).mockRejectedValueOnce(new Error('bootstrap offline'));
    await expect(store.fetchAllData(false)).rejects.toThrow('bootstrap offline');
    expect(events).toEqual(['checkCachePurge']);
    expect(store.tasksCoreRefreshing).toBe(false);
  });
  it('continues startup when the cache purge check fails', async () => {
    const failure = new Error('purge offline');
    vi.mocked(store.checkCachePurge).mockRejectedValueOnce(failure);
    await store.fetchAllData(false);
    expect(logger.warn).toHaveBeenCalledWith('[MetadataStore] Cache purge check failed:', failure);
    expect(events).toContain('assert');
  });
  it.each([
    ['checkCachePurge', ['checkCachePurge']],
    ['fetchBootstrapData', ['checkCachePurge', 'fetchBootstrapData']],
    [
      'fetchTasksCoreData',
      [...coreSteps, 'fetchPrestigeData', 'fetchEditionsData', 'fetchTasksCoreData'],
    ],
    [
      'fetchTaskRewardsData',
      [
        ...coreSteps,
        'fetchPrestigeData',
        'fetchEditionsData',
        'fetchTasksCoreData',
        'fetchItemsLiteData',
        'fetchTaskObjectivesData',
        'fetchTaskRewardsData',
      ],
    ],
  ] as const)('stops quietly when ownership ends during %s', async (step, expected) => {
    let owner = true;
    vi.mocked(store[step]).mockImplementation(async () => {
      events.push(step);
      owner = false;
    });
    await expect(store.fetchAllData(false, { isOwner: () => owner })).resolves.toBeUndefined();
    expect(events).toEqual(expected);
    expect(store.tasksCoreRefreshing).toBe(false);
  });
  it.each([
    'checkCachePurge',
    'fetchBootstrapData',
    'fetchTasksCoreData',
    'fetchTaskRewardsData',
  ] as const)('rejects with the abort reason when aborted during %s', async (step) => {
    const controller = new AbortController();
    vi.mocked(store[step]).mockImplementation(async () => {
      events.push(step);
      controller.abort();
    });
    await expect(store.fetchAllData(false, { signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(events.at(-1)).toBe(step);
    expect(store.tasksCoreRefreshing).toBe(false);
  });
  it('stops quietly when the language changes during startup', async () => {
    vi.mocked(store.fetchBootstrapData).mockImplementation(async () => {
      events.push('fetchBootstrapData');
      store.languageCode = 'de';
    });
    await store.fetchAllData(false);
    expect(events).toEqual(['checkCachePurge', 'fetchBootstrapData']);
  });
  it('rejects an already aborted request before any work', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(store.fetchAllData(false, { signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(events).toEqual([]);
    expect(cacheUtils.cleanupExpiredCache).not.toHaveBeenCalled();
  });
});
describe('metadata initialize phases', () => {
  let store: Store;
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    store = useMetadataStore();
    vi.spyOn(store, 'updateLanguageAndGameMode').mockImplementation(() => undefined);
    vi.spyOn(store, 'loadStaticMapData').mockResolvedValue();
    vi.spyOn(store, 'assertCriticalMetadataReady').mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());
  it('paints from the critical cache before the deferred refresh settles', async () => {
    const cachedData = cachedBundle(store) as never;
    vi.spyOn(store, 'loadCriticalCacheData').mockResolvedValue(cachedData);
    const refresh = createDeferred<undefined>();
    const fetchAll = vi.spyOn(store, 'fetchAllData').mockReturnValue(refresh.promise);
    const initialization = store.initialize({ prefetchItems: true });
    await flushPromises();
    expect(store.initialized).toBe(true);
    expect(logger.debug).toHaveBeenCalledWith(
      '[MetadataStore] Critical cache exists, skipping loading screen'
    );
    expect(fetchAll).toHaveBeenCalledExactlyOnceWith(false, {
      deferHeavy: true,
      cachedData,
      isOwner: expect.any(Function),
      prefetchItems: true,
      prioritizeTaskObjectives: undefined,
    });
    expect(store.tasksCoreRefreshing).toBe(false);
    expect(getPromiseStore(store).isInitializing).toBe(true);
    refresh.resolve(undefined);
    await initialization;
    expect(store.initializationFailed).toBe(false);
    expect(getPromiseStore(store).isInitializing).toBe(false);
    expect(getPromiseStore(store).initPromise).toBeNull();
  });
  it('skips the critical cache for a forced refresh', async () => {
    const cache = vi.spyOn(store, 'loadCriticalCacheData');
    const fetchAll = vi.spyOn(store, 'fetchAllData').mockResolvedValue();
    await store.initialize({ forceRefresh: true, prioritizeTaskObjectives: true });
    expect(cache).not.toHaveBeenCalled();
    expect(fetchAll).toHaveBeenCalledExactlyOnceWith(true, {
      deferHeavy: false,
      cachedData: null,
      isOwner: expect.any(Function),
      prefetchItems: undefined,
      prioritizeTaskObjectives: true,
    });
    expect(store.initialized).toBe(true);
  });
  it('shares an in-flight initialization for the same scope', async () => {
    vi.spyOn(store, 'loadCriticalCacheData').mockResolvedValue(null);
    const refresh = createDeferred<undefined>();
    const fetchAll = vi.spyOn(store, 'fetchAllData').mockReturnValue(refresh.promise);
    const first = store.initialize();
    const shared = getPromiseStore(store).initPromise;
    const second = store.initialize();
    expect(getPromiseStore(store).initPromise).toBe(shared);
    expect(getPromiseStore(store).initVersion).toBe(1);
    refresh.resolve(undefined);
    await Promise.all([first, second]);
    expect(fetchAll).toHaveBeenCalledOnce();
  });
  it('swallows the failure of an initialization superseded mid-refresh', async () => {
    vi.spyOn(store, 'loadCriticalCacheData').mockResolvedValue(null);
    const stale = createDeferred<undefined>();
    vi.spyOn(store, 'fetchAllData')
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce(undefined);
    const old = store.initialize();
    await flushPromises();
    const fresh = store.initialize({ forceRefresh: true });
    stale.reject(new Error('stale failure'));
    await expect(old).resolves.toBeUndefined();
    await fresh;
    expect(logger.error).not.toHaveBeenCalled();
    expect(store.initializationFailed).toBe(false);
    expect(store.initialized).toBe(true);
  });
  it('marks a current failure and keeps renderable cached metadata', async () => {
    vi.spyOn(store, 'loadCriticalCacheData').mockResolvedValue(null);
    const failure = new Error('refresh failed');
    vi.spyOn(store, 'fetchAllData').mockImplementation(async () => {
      store.tasks = [{ id: 'task' }] as Task[];
      store.hideoutStations = [{ id: 'station', levels: [] }] as unknown as HideoutStation[];
      throw failure;
    });
    await expect(store.initialize()).rejects.toBe(failure);
    expect(logger.error).toHaveBeenCalledWith(
      '[MetadataStore] Failed to initialize metadata:',
      failure
    );
    expect(store.initialized).toBe(true);
    expect(store.initializationFailed).toBe(true);
    expect(getPromiseStore(store).initPromise).toBeNull();
  });
});
