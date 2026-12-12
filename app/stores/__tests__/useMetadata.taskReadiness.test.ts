// @vitest-environment happy-dom
import taskAliasesFixture from '@tarkovtracker/progress-contracts/fixtures/task-id-aliases.json';
import { parseTaskIdAliases } from '@tarkovtracker/progress-contracts/taskIdAliases';
import { flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMetadataStore } from '@/stores/useMetadata';
import { queueIdleTask } from '@/utils/idleScheduler';
import * as cacheUtils from '@/utils/tarkovCache';
import type { TarkovItem, Task } from '@/types/tarkov';
import { createDeferred } from '#tests/test-helpers/createDeferred';
vi.mock('@/utils/idleScheduler', () => ({ queueIdleTask: vi.fn(async () => undefined) }));
vi.mock('@/utils/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
const deferredEdition = () => {
  const call = vi.mocked(queueIdleTask).mock.calls.find(([, options]) => options?.timeout === 3500);
  expect(call).toBeDefined();
  return call![0];
};
describe('metadata task readiness ownership', () => {
  const fetchMock = vi.fn<(url: string, options?: { signal?: AbortSignal }) => Promise<unknown>>();
  let store: ReturnType<typeof useMetadataStore>;
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    store = useMetadataStore();
    store.initialized = true;
    store.tasks = [{ id: 'task-1', name: 'Task', objectives: [] }] as Task[];
    vi.spyOn(cacheUtils, 'getCachedData').mockResolvedValue(null);
    vi.spyOn(cacheUtils, 'setCachedData').mockResolvedValue();
    vi.spyOn(cacheUtils, 'cleanupExpiredCache').mockResolvedValue(0);
    for (const action of [
      'checkCachePurge',
      'fetchBootstrapData',
      'fetchTasksCoreData',
      'fetchHideoutData',
      'fetchItemsLiteData',
      'fetchTaskObjectivesData',
      'fetchTaskRewardsData',
      'fetchPrestigeData',
    ] as const) {
      vi.spyOn(store, action).mockResolvedValue();
    }
    vi.spyOn(store, 'assertCriticalMetadataReady').mockImplementation(() => undefined);
    vi.stubGlobal(
      '$fetch',
      fetchMock.mockReset().mockResolvedValue({ editions: {}, storyChapters: {} })
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  it('checks the live ledger after legacy or empty cached task-core data', async () => {
    const taskIdAliases = parseTaskIdAliases(taskAliasesFixture);
    const catalog = { tasks: [], maps: [], traders: [] };
    store.processTasksCoreData(catalog);
    store.processTasksCoreData({
      ...catalog,
      taskIdAliases: {
        schemaVersion: 1,
        modes: {
          regular: { tasks: {}, objectives: {} },
          pve: { tasks: {}, objectives: {} },
          'pvp-season': { tasks: {}, objectives: {} },
        },
      },
    });
    store.tasksObjectivesHydrated = true;
    store.tasksRewardsHydrated = true;
    const fetch = vi.fn().mockResolvedValue({ data: { ...catalog, taskIdAliases } });
    vi.stubGlobal('$fetch', fetch);
    await expect(store.loadTaskIdAliases()).resolves.toEqual(taskIdAliases);
    expect(store.fetchTasksCoreData).not.toHaveBeenCalled();
    expect(store.tasksObjectivesHydrated).toBe(true);
    expect(store.tasksRewardsHydrated).toBe(true);
    store.processTasksCoreData(catalog);
    await expect(store.loadTaskIdAliases()).resolves.toEqual(taskIdAliases);
    expect(fetch).toHaveBeenCalledOnce();
  });
  it('distinguishes an unavailable alias catalog from verified absence', async () => {
    vi.stubGlobal(
      '$fetch',
      vi
        .fn()
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValueOnce({ data: { tasks: [], maps: [], traders: [] } })
    );
    await expect(store.loadTaskIdAliases()).rejects.toThrow('Task identity catalog is unavailable');
    await expect(store.loadTaskIdAliases()).resolves.toBeNull();
  });
  it('contains deferred prestige and objective failures without rejecting the scheduler', async () => {
    vi.mocked(store.fetchPrestigeData).mockRejectedValue(new Error('Prestige offline'));
    vi.mocked(store.fetchTaskObjectivesData).mockRejectedValue(new Error('Objectives offline'));
    await store.fetchAllData(false, { deferHeavy: true });
    const callbacks = vi
      .mocked(queueIdleTask)
      .mock.calls.filter(([, options]) => options?.timeout === 3000);
    expect(callbacks).toHaveLength(2);
    for (const [callback] of callbacks) await expect(callback()).resolves.toBeUndefined();
    expect(store.fetchPrestigeData).toHaveBeenCalledTimes(1);
    expect(store.fetchTaskObjectivesData).toHaveBeenCalledTimes(1);
    expect(store.tasksCoreRefreshing).toBe(false);
  });
  it('holds readiness during initialization before cached core loading starts', async () => {
    const setup = createDeferred<undefined>();
    vi.spyOn(store, 'updateLanguageAndGameMode').mockImplementation(() => {
      store.languageCode = 'fr';
    });
    vi.spyOn(store, 'loadStaticMapData').mockReturnValueOnce(setup.promise);
    vi.spyOn(store, 'loadCriticalCacheData').mockResolvedValue(null);
    const initialization = store.initialize();
    expect(store.tasksCoreRefreshing).toBe(true);
    setup.resolve(undefined);
    await initialization;
    expect(store.tasksCoreRefreshing).toBe(false);
  });
  it('starts the Needed Items string request without waiting for the bootstrap catalog', async () => {
    const bootstrap = createDeferred<undefined>();
    vi.mocked(store.fetchBootstrapData).mockReturnValueOnce(bootstrap.promise);
    const startup = store.fetchAllData(false, { deferHeavy: true, prioritizeTaskObjectives: true });
    await flushPromises();
    try {
      expect($fetch).toHaveBeenCalledWith(
        '/api/tarkov/strings',
        expect.objectContaining({ query: { lang: store.languageCode } })
      );
      expect(store.fetchTasksCoreData).not.toHaveBeenCalled();
    } finally {
      bootstrap.resolve(undefined);
      await startup;
    }
  });
  it('starts prioritized objectives after task core without delaying startup', async () => {
    const core = createDeferred<undefined>();
    const objectives = createDeferred<undefined>();
    vi.mocked(store.fetchTasksCoreData).mockReturnValueOnce(core.promise);
    vi.mocked(store.fetchTaskObjectivesData).mockReturnValueOnce(objectives.promise);
    const startup = store.fetchAllData(false, { deferHeavy: true, prioritizeTaskObjectives: true });
    await flushPromises();
    expect(store.fetchTaskObjectivesData).not.toHaveBeenCalled();
    core.resolve(undefined);
    await startup;
    expect(store.fetchTaskObjectivesData).toHaveBeenCalledOnce();
    expect(store.fetchTaskRewardsData).not.toHaveBeenCalled();
    objectives.resolve(undefined);
  });
  it('clears readiness when initialization fails before fetching core data', async () => {
    vi.spyOn(store, 'updateLanguageAndGameMode').mockImplementation(() => undefined);
    vi.spyOn(store, 'loadStaticMapData').mockRejectedValueOnce(new Error('setup failed'));
    await expect(store.initialize()).rejects.toThrow('setup failed');
    expect(store.tasksCoreRefreshing).toBe(false);
  });
  it('marks the core refresh pending before bootstrap and clears it after core settlement', async () => {
    const bootstrap = createDeferred<undefined>();
    const core = createDeferred<undefined>();
    vi.mocked(store.fetchBootstrapData).mockReturnValueOnce(bootstrap.promise);
    vi.mocked(store.fetchTasksCoreData).mockReturnValueOnce(core.promise);
    const pending = store.fetchAllData(false, { deferHeavy: true });
    expect(store.tasksCoreRefreshing).toBe(true);
    bootstrap.resolve(undefined);
    await flushPromises();
    expect(store.tasksCoreRefreshing).toBe(true);
    core.resolve(undefined);
    await pending;
    expect(store.tasksCoreRefreshing).toBe(false);
  });
  it('does not let an older refresh clear the current pending phase', async () => {
    const older = createDeferred<undefined>();
    const current = createDeferred<undefined>();
    vi.mocked(store.fetchBootstrapData)
      .mockReturnValueOnce(older.promise)
      .mockReturnValueOnce(current.promise);
    const first = store.fetchAllData(false, { deferHeavy: true });
    const second = store.fetchAllData(false, { deferHeavy: true });
    older.resolve(undefined);
    await first;
    expect(store.tasksCoreRefreshing).toBe(true);
    current.resolve(undefined);
    await second;
    expect(store.tasksCoreRefreshing).toBe(false);
  });
  it('keeps readiness pending when the newer core refresh finishes before older bootstrap', async () => {
    const older = createDeferred<undefined>();
    vi.mocked(store.fetchBootstrapData).mockReturnValueOnce(older.promise);
    const first = store.fetchAllData(false, { deferHeavy: true });
    await store.fetchAllData(false, { deferHeavy: true });
    expect(store.tasksCoreRefreshing).toBe(true);
    older.resolve(undefined);
    await first;
    expect(store.tasksCoreRefreshing).toBe(false);
  });
  it('ends the initialization core phase before optional metadata settles', async () => {
    const optional = createDeferred<undefined>();
    vi.spyOn(store, 'updateLanguageAndGameMode').mockImplementation(() => undefined);
    vi.spyOn(store, 'loadStaticMapData').mockResolvedValue();
    vi.spyOn(store, 'loadCriticalCacheData').mockResolvedValue(null);
    vi.mocked(store.fetchItemsLiteData).mockReturnValueOnce(optional.promise);
    const initialization = store.initialize();
    await flushPromises();
    expect(store.tasksCoreRefreshing).toBe(false);
    optional.resolve(undefined);
    await initialization;
  });
  it('clears the pending phase when core fetching fails', async () => {
    vi.mocked(store.fetchTasksCoreData).mockRejectedValueOnce(new Error('core offline'));
    await expect(store.fetchAllData(false, { deferHeavy: true })).rejects.toThrow('core offline');
    expect(store.tasksCoreRefreshing).toBe(false);
  });
  describe('cold startup items', () => {
    const item = { id: 'quest-item', name: 'Quest item' } as TarkovItem;
    const startupOptions = { deferHeavy: true, prefetchItems: true };
    let core: ReturnType<typeof createDeferred<undefined>>;
    beforeEach(() => {
      store.initialized = false;
      store.tasks = [];
      core = createDeferred<undefined>();
      vi.mocked(store.fetchTasksCoreData).mockReturnValueOnce(core.promise);
      vi.mocked(store.fetchItemsLiteData).mockRestore();
      fetchMock.mockResolvedValue({ data: { items: [item] } });
    });
    it('fetches items in parallel without ending the core loading phase early', async () => {
      const startup = store.fetchAllData(false, startupOptions);
      await flushPromises();
      expect($fetch).toHaveBeenCalledWith('/api/tarkov/items-lite', expect.any(Object));
      expect(store.items).toEqual([item]);
      expect(store.tasksCoreRefreshing).toBe(true);
      core.resolve(undefined);
      await startup;
      expect(store.items).toEqual([item]);
      expect(store.itemsById.get(item.id)).toEqual(item);
      expect(store.tasksCoreRefreshing).toBe(false);
      expect($fetch).toHaveBeenCalledTimes(1);
    });
    it('reuses the item cache without a download when task core is still loading', async () => {
      vi.mocked(cacheUtils.getCachedData).mockResolvedValueOnce({ items: [item] });
      const startup = store.fetchAllData(false, startupOptions);
      await flushPromises();
      expect(cacheUtils.getCachedData).toHaveBeenCalledWith('items-lite', expect.any(String), 'en');
      expect(store.items).toEqual([item]);
      core.resolve(undefined);
      await startup;
      expect(store.items).toEqual([item]);
      expect($fetch).not.toHaveBeenCalled();
    });
    it('can retry after core fails while the old item download is pending', async () => {
      const oldResponse = createDeferred<{ data: { items: TarkovItem[] } }>();
      fetchMock.mockReturnValueOnce(oldResponse.promise);
      const startup = store.fetchAllData(false, startupOptions);
      await flushPromises();
      const signal = fetchMock.mock.calls[0]?.[1]?.signal;
      expect(signal?.aborted).toBe(false);
      const failed = expect(startup).rejects.toThrow('core offline');
      core.reject(new Error('core offline'));
      await failed;
      expect(signal?.aborted).toBe(true);
      await store.fetchAllData(false, startupOptions);
      expect(store.items).toEqual([item]);
      oldResponse.resolve({ data: { items: [{ ...item, name: 'Stale item' }] } });
      await flushPromises();
      expect(store.items).toEqual([item]);
      expect(cacheUtils.setCachedData).toHaveBeenCalledTimes(1);
    });
    it('discards the prefetched response when the active locale changes', async () => {
      const response = createDeferred<{ data: { items: TarkovItem[] } }>();
      fetchMock.mockReturnValueOnce(response.promise);
      const startup = store.fetchAllData(false, startupOptions);
      await flushPromises();
      expect($fetch).toHaveBeenCalledWith('/api/tarkov/items-lite', expect.any(Object));
      store.languageCode = 'de';
      response.resolve({ data: { items: [item] } });
      core.resolve(undefined);
      await startup;
      await flushPromises();
      expect(store.items).toEqual([]);
      expect(cacheUtils.setCachedData).not.toHaveBeenCalled();
    });
  });
  it.each([false, true])(
    'consumes queued editions after an eager request (forced queue: %s)',
    async (forceRefresh) => {
      await store.fetchAllData(forceRefresh, { deferHeavy: true });
      await store.fetchEditionsData();
      await deferredEdition()();
      expect($fetch).toHaveBeenCalledTimes(1);
    }
  );
  it('consumes queued editions when the eager caller joins an existing request', async () => {
    const response = createDeferred<object>();
    fetchMock.mockReturnValueOnce(response.promise);
    const first = store.fetchEditionsData();
    await flushPromises();
    await store.fetchAllData(false, { deferHeavy: true });
    const joined = store.ensureEditionsData();
    response.resolve({ editions: {}, storyChapters: {} });
    await Promise.all([first, joined]);
    await deferredEdition()();
    expect($fetch).toHaveBeenCalledTimes(1);
  });
  it('consumes deferred rewards after an eager request has settled', async () => {
    vi.mocked(store.fetchTaskRewardsData).mockRestore();
    vi.spyOn(store, 'fetchWithCache').mockResolvedValue();
    await store.fetchAllData(false, { deferHeavy: true });
    await store.fetchTaskRewardsData();
    const queued = vi
      .mocked(queueIdleTask)
      .mock.calls.find(([, options]) => options?.timeout === 4000);
    expect(queued).toBeDefined();
    await queued![0]();
    expect(store.fetchWithCache).toHaveBeenCalledTimes(1);
  });
  it('retains deferred rewards without an eager owner', async () => {
    vi.mocked(store.fetchTaskRewardsData).mockRestore();
    vi.spyOn(store, 'fetchWithCache').mockResolvedValue();
    await store.fetchAllData(false, { deferHeavy: true });
    const queued = vi
      .mocked(queueIdleTask)
      .mock.calls.find(([, options]) => options?.timeout === 4000);
    await queued![0]();
    expect(store.fetchWithCache).toHaveBeenCalledTimes(1);
  });
  it('marks rewards hydrated only after applying the current catalog response', async () => {
    vi.mocked(store.fetchTaskRewardsData).mockRestore();
    fetchMock.mockResolvedValueOnce({ data: { tasks: [] } });
    await store.fetchTaskRewardsData();
    expect(store.tasksRewardsHydrated).toBe(true);
    store.processTasksCoreData({ tasks: store.tasks, maps: [], traders: [] });
    expect(store.tasksRewardsHydrated).toBe(false);
    fetchMock.mockRejectedValueOnce(new Error('rewards offline'));
    await store.fetchTaskRewardsData();
    expect(store.tasksRewardsHydrated).toBe(false);
    expect(store.tasksRewardsError?.message).toBe('rewards offline');
    const staleResponse = createDeferred<object>();
    fetchMock.mockReturnValueOnce(staleResponse.promise);
    const staleRequest = store.fetchTaskRewardsData();
    expect(store.tasksRewardsError).toBeNull();
    await flushPromises();
    store.languageCode = 'fr';
    staleResponse.resolve({ data: { tasks: [] } });
    await staleRequest;
    expect(store.tasksRewardsHydrated).toBe(false);
    vi.mocked(cacheUtils.getCachedData).mockResolvedValueOnce({ tasks: [] });
    await store.fetchTaskRewardsData();
    expect(store.tasksRewardsHydrated).toBe(true);
    store.resetTasksData();
    expect(store.tasksRewardsHydrated).toBe(false);
  });
  it('retains deferred editions when no eager request takes ownership', async () => {
    await store.fetchAllData(false, { deferHeavy: true });
    expect($fetch).not.toHaveBeenCalled();
    await deferredEdition()();
    expect($fetch).toHaveBeenCalledTimes(1);
  });
});
