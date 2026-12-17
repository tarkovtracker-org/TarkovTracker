import { throwIfAborted } from '@/stores/metadata/cache';
import { getPromiseStore } from '@/stores/tarkov/promiseStore';
import { queueIdleTask } from '@/utils/idleScheduler';
import { logger } from '@/utils/logger';
import { prefetchGameDataStrings } from '@/utils/metadataLocalization';
import { cleanupExpiredCache } from '@/utils/tarkovCache';
import type { MetadataStore as Store } from '@/stores/useMetadata';
/** Read from the store action so the store keeps the single definition of its options. */
type FetchAllDataOptions = NonNullable<Parameters<Store['fetchAllData']>[1]>;
type CriticalCacheData = NonNullable<FetchAllDataOptions['cachedData']>;
type PromiseStoreState = ReturnType<typeof getPromiseStore>;
/** One fetchAllData run; `isCurrent` fences every phase to the run's scope and owner. */
type StartupRequest = {
  forceRefresh: boolean;
  deferHeavy: boolean;
  cachedData: CriticalCacheData | null;
  signal?: AbortSignal;
  prefetchItems?: boolean;
  prioritizeTaskObjectives?: boolean;
  isCurrent: () => boolean;
};
/** Loads a run starts before task hydration; loads deferred to idle time count as settled. */
type StartupLoads = {
  hideout: Promise<void>;
  prestige: Promise<void>;
  editions: Promise<void>;
  tasksCore: Promise<void>;
  loadItemsLite: () => Promise<void>;
};
export const beginTaskCoreRefresh = (state: Pick<Store, 'tasksCoreRefreshing'>): symbol => {
  const token = Symbol('taskCoreRefresh');
  getPromiseStore(state).taskCoreRefreshes.add(token);
  state.tasksCoreRefreshing = true;
  return token;
};
export const finishTaskCoreRefresh = (state: Pick<Store, 'tasksCoreRefreshing'>, token: symbol) => {
  const promises = getPromiseStore(state);
  promises.taskCoreRefreshes.delete(token);
  state.tasksCoreRefreshing = promises.taskCoreRefreshes.size > 0;
};
export const hasRenderableCriticalMetadata = (
  state: Pick<Store, 'hideoutStations' | 'tasks'>
): boolean => {
  return state.tasks.length > 0 && state.hideoutStations.length > 0;
};
/** The mode/language scope that metadata requests belong to. */
export const metadataScope = (store: Pick<Store, 'getApiGameMode' | 'languageCode'>) =>
  `${store.getApiGameMode()}-${store.languageCode}`;
function prepareStartupItems(
  store: Pick<Store, 'initialized' | 'fetchItemsLiteData'>,
  tasksCore: Promise<void>,
  hints: { prefetchItems?: boolean; forceRefresh: boolean; signal?: AbortSignal }
): () => Promise<void> {
  const loadItems = () => store.fetchItemsLiteData(hints.forceRefresh, hints.signal);
  if (hints.forceRefresh || hints.signal || !canPrefetchStartupItems(store, hints.prefetchItems))
    return loadItems;
  // Item data is scoped independently and later objective and reward loads hydrate its references.
  const prefetch = new AbortController();
  const items = store.fetchItemsLiteData(false, prefetch.signal);
  void items.catch(() => {});
  void tasksCore.catch(() => prefetch.abort());
  return () => items;
}
const canPrefetchStartupItems = (store: Pick<Store, 'initialized'>, enabled = false) =>
  enabled && !store.initialized && !getPromiseStore(store).itemsLitePromise;
const prefetchStartupStrings = (
  store: Pick<Store, 'languageCode'>,
  cacheApplied: boolean,
  prioritize: boolean | undefined
) => {
  if (prioritize && !cacheApplied) prefetchGameDataStrings(store, store.languageCode);
};
const scheduleStartupTaskObjectives = (load: () => void | Promise<void>, prioritize = false) => {
  if (prioritize) {
    void load();
    return;
  }
  void queueIdleTask(load, { timeout: 3000, minTime: 8, priority: 'normal' });
};
const ownsStartup = (options: FetchAllDataOptions): boolean => options.isOwner?.() ?? true;
export const createStartupRequest = (
  store: Store,
  forceRefresh: boolean,
  options: FetchAllDataOptions
): StartupRequest => {
  const requestScope = metadataScope(store);
  const { deferHeavy = false, cachedData = null } = options;
  return {
    forceRefresh,
    deferHeavy,
    cachedData,
    signal: options.signal,
    prefetchItems: options.prefetchItems,
    prioritizeTaskObjectives: options.prioritizeTaskObjectives,
    isCurrent: () =>
      !options.signal?.aborted && metadataScope(store) === requestScope && ownsStartup(options),
  };
};
/** Throws once the run is aborted; false once a newer scope or owner superseded it. */
export const isStartupCurrent = (request: StartupRequest): boolean => {
  throwIfAborted(request.signal);
  return request.isCurrent();
};
export const cleanupExpiredStartupCache = () => {
  // Run cleanup once per session
  if (typeof window === 'undefined') return;
  cleanupExpiredCache().catch((err) =>
    logger.error('[MetadataStore] Error during cache cleanup:', err)
  );
};
/** Idle-time loads report failures unless their run was aborted. */
const logDeferredFailure =
  (signal: AbortSignal | undefined, message: string) => (error: unknown) =>
    signal?.aborted ? undefined : logger.error(message, error);
/** An idle-time load that runs only while it is still wanted when the idle slot arrives. */
const idleLoad =
  (isWanted: () => boolean, load: () => Promise<void>, onFailure: (error: unknown) => void) =>
  () => (isWanted() ? load().catch(onFailure) : undefined);
/** Await a required phase; when it fails, let the in-flight loads settle before rethrowing. */
const settleBeforeFailure = async (
  required: () => Promise<void>,
  inFlight: Promise<unknown>[]
): Promise<void> => {
  try {
    await required();
  } catch (error) {
    await Promise.allSettled(inFlight);
    throw error;
  }
};
/** The critical cache bundle this run applied for first paint, or null when it fetches the core. */
const applyStartupCache = (store: Store, request: StartupRequest): CriticalCacheData | null => {
  const { cachedData } = request;
  return !request.forceRefresh && cachedData !== null && store.applyCriticalCachedData(cachedData)
    ? cachedData
    : null;
};
/** Applied cache data stands in for the core; its aliases and catalog revalidate later. */
const reuseCachedStartupCore = (
  store: Store,
  request: StartupRequest,
  cachedData: CriticalCacheData
): StartupLoads => {
  void store.revalidateCachedTaskAliases(
    cachedData.tasksCore.taskIdAliases,
    request.signal,
    request.isCurrent
  );
  store.scheduleCachedEditionsRevalidation(request.isCurrent, request.signal);
  return {
    hideout: Promise.resolve(),
    prestige: Promise.resolve(),
    editions: Promise.resolve(),
    tasksCore: Promise.resolve(),
    loadItemsLite: () => store.fetchItemsLiteData(request.forceRefresh, request.signal),
  };
};
const fetchPrestigeAndEditions = (store: Store, request: StartupRequest) => {
  const prestige = store.fetchPrestigeData(request.forceRefresh, request.signal);
  const editions = store.fetchEditionsData(request.forceRefresh, { signal: request.signal });
  void prestige.catch(() => {});
  void editions.catch(() => {});
  return { prestige, editions };
};
/** Idle-time prestige and editions; an editions request issued meanwhile claims that load. */
const deferPrestigeAndEditions = (store: Store, request: StartupRequest) => {
  queueIdleTask(
    idleLoad(
      request.isCurrent,
      () => store.fetchPrestigeData(request.forceRefresh, request.signal),
      logDeferredFailure(request.signal, '[MetadataStore] Error fetching deferred prestige data:')
    ),
    { timeout: 3000, minTime: 8, priority: 'normal' }
  );
  const promises = getPromiseStore(store);
  const editionsRequestVersion = promises.editionsRequestVersion;
  queueIdleTask(
    idleLoad(
      () => request.isCurrent() && promises.editionsRequestVersion === editionsRequestVersion,
      () => store.fetchEditionsData(request.forceRefresh, { signal: request.signal }),
      logDeferredFailure(request.signal, '[MetadataStore] Error fetching deferred editions data:')
    ),
    { timeout: 3500, minTime: 8, priority: 'normal' }
  );
  return { prestige: Promise.resolve(), editions: Promise.resolve() };
};
/** Hideout, prestige, editions, and task core load in parallel; items may prefetch alongside. */
const fetchStartupCore = (store: Store, request: StartupRequest): StartupLoads => {
  const hideout = store.fetchHideoutData(request.forceRefresh, request.signal);
  void hideout.catch(() => {});
  const { prestige, editions } = request.deferHeavy
    ? deferPrestigeAndEditions(store, request)
    : fetchPrestigeAndEditions(store, request);
  const tasksCore = store.fetchTasksCoreData(
    request.forceRefresh,
    request.signal,
    request.isCurrent
  );
  const loadItemsLite = prepareStartupItems(store, tasksCore, {
    prefetchItems: request.prefetchItems,
    forceRefresh: request.forceRefresh,
    signal: request.signal,
  });
  return { hideout, prestige, editions, tasksCore, loadItemsLite };
};
/** Purge check, cache hydration, and bootstrap, then the cached or network core; null when stopped. */
const openStartupCore = async (
  store: Store,
  request: StartupRequest
): Promise<StartupLoads | null> => {
  await store
    .checkCachePurge()
    .catch((err) => logger.warn('[MetadataStore] Cache purge check failed:', err));
  if (!isStartupCurrent(request)) return null;
  const appliedCache = applyStartupCache(store, request);
  prefetchStartupStrings(store, appliedCache !== null, request.prioritizeTaskObjectives);
  await store.fetchBootstrapData(request.forceRefresh, request.signal);
  if (!isStartupCurrent(request)) return null;
  const loads = appliedCache
    ? reuseCachedStartupCore(store, request, appliedCache)
    : fetchStartupCore(store, request);
  await settleBeforeFailure(() => loads.tasksCore, [loads.hideout, loads.prestige, loads.editions]);
  return loads;
};
/** The core phase holds task-core readiness until task core settles or the run stops. */
export const loadStartupCore = async (
  store: Store,
  request: StartupRequest
): Promise<StartupLoads | null> => {
  const taskCoreRefreshId = beginTaskCoreRefresh(store);
  try {
    return await openStartupCore(store, request);
  } finally {
    finishTaskCoreRefresh(store, taskCoreRefreshId);
  }
};
const startTaskObjectives = (
  store: Store,
  request: StartupRequest,
  defer: boolean
): Promise<void> => {
  if (defer) {
    scheduleStartupTaskObjectives(
      idleLoad(
        request.isCurrent,
        () => store.fetchTaskObjectivesData(request.forceRefresh, request.signal),
        logDeferredFailure(
          request.signal,
          '[MetadataStore] Error fetching deferred task objectives data:'
        )
      ),
      request.prioritizeTaskObjectives
    );
    return Promise.resolve();
  }
  const taskObjectives = store.fetchTaskObjectivesData(request.forceRefresh, request.signal);
  void taskObjectives.catch(() => {});
  return taskObjectives;
};
/** Idle-time rewards; a rewards request issued meanwhile claims the load. */
const deferTaskRewards = (store: Store, request: StartupRequest) => {
  const promises = getPromiseStore(store);
  const rewardsRequestVersion = promises.taskRewardsRequestVersion;
  queueIdleTask(
    idleLoad(
      () => request.isCurrent() && promises.taskRewardsRequestVersion === rewardsRequestVersion,
      () => store.fetchTaskRewardsData(request.forceRefresh, request.signal),
      logDeferredFailure(request.signal, '[MetadataStore] Error fetching deferred data:')
    ),
    { timeout: 4000, minTime: 8, priority: 'normal' }
  );
};
/** Items-lite and objectives start after task core; rewards load now, at idle time, or not at all. */
export const hydrateStartupTasks = async (
  store: Store,
  request: StartupRequest,
  loads: StartupLoads
): Promise<void> => {
  // Fetch critical data directly (not deferred) - needed for UI to render
  const itemsLite = loads.loadItemsLite();
  void itemsLite.catch(() => {});
  const deferTaskHydration = store.tasks.length > 0 && request.deferHeavy;
  const taskObjectives = startTaskObjectives(store, request, deferTaskHydration);
  // Only defer non-critical task rewards
  if (deferTaskHydration) {
    deferTaskRewards(store, request);
  } else if (store.tasks.length) {
    await settleBeforeFailure(
      () => store.fetchTaskRewardsData(request.forceRefresh, request.signal),
      [loads.hideout, itemsLite, taskObjectives, loads.prestige, loads.editions]
    );
  }
  // Full items are heavy; load on-demand via ensureItemsFullLoaded.
  await Promise.all([loads.hideout, itemsLite, taskObjectives]);
  await Promise.all([loads.prestige, loads.editions]);
};
/** A refresh completes first initialization once tasks and hideout can render. */
export const markRenderableInitialized = (store: Store) => {
  if (store.initialized || !hasRenderableCriticalMetadata(store)) return;
  store.initialized = true;
  store.initializationFailed = false;
};
type InitializationRun = {
  forceRefresh: boolean;
  prefetchItems?: boolean;
  prioritizeTaskObjectives?: boolean;
  isCurrent: () => boolean;
  taskCoreRefreshId: symbol;
};
/** An in-flight initialization of the same scope is shared unless the caller forces a refresh. */
export const reusableInitialization = (
  promises: PromiseStoreState,
  scope: string,
  forceRefresh: boolean
): Promise<void> | null =>
  !forceRefresh && promises.initScope === scope ? promises.initPromise : null;
/** Only the newest initialization clears the shared in-flight state. */
export const releaseInitialization = (promises: PromiseStoreState, version: number) => {
  if (promises.initVersion !== version) return;
  promises.isInitializing = false;
  promises.initPromise = null;
};
const canReadCachedFirstPaint = (forceRefresh: boolean): boolean =>
  typeof window !== 'undefined' && !forceRefresh;
const markCachedFirstPaint = (store: Store, cachedData: CriticalCacheData | null) => {
  if (!cachedData) return;
  store.initialized = true;
  logger.debug('[MetadataStore] Critical cache exists, skipping loading screen');
};
/** Start the refresh, then release setup's readiness hold once fetchAllData owns the core phase. */
const refreshInitialMetadata = async (
  store: Store,
  run: InitializationRun,
  cachedData: CriticalCacheData | null
): Promise<void> => {
  const dataRefresh = store.fetchAllData(run.forceRefresh, {
    deferHeavy: !run.forceRefresh,
    cachedData,
    isOwner: run.isCurrent,
    prefetchItems: run.prefetchItems,
    prioritizeTaskObjectives: run.prioritizeTaskObjectives,
  });
  // fetchAllData registers its core phase synchronously; release setup ownership now.
  finishTaskCoreRefresh(store, run.taskCoreRefreshId);
  await dataRefresh;
  if (!run.isCurrent()) return;
  store.assertCriticalMetadataReady();
  store.initialized = true;
  store.initializationFailed = false;
};
/** Static maps, cached first paint, then the full refresh; each step yields to a newer run. */
export const runInitialization = async (store: Store, run: InitializationRun): Promise<void> => {
  await store.loadStaticMapData();
  if (!run.isCurrent()) return;
  const cachedData = canReadCachedFirstPaint(run.forceRefresh)
    ? await store.loadCriticalCacheData()
    : null;
  if (!run.isCurrent()) return;
  markCachedFirstPaint(store, cachedData);
  await refreshInitialMetadata(store, run, cachedData);
};
