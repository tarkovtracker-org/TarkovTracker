import {
  BOOTSTRAP_CACHE_VERSION,
  HIDEOUT_CACHE_TTL_MS,
  HIDEOUT_CACHE_VERSION,
  TASK_REWARDS_CACHE_VERSION,
  PRESTIGE_CACHE_VERSION,
  throwIfAborted,
  ITEMS_CACHE_VERSION,
  ENGLISH_LANGUAGE_CODE,
  objectiveCatalogCacheKey,
  hasCurrentObjectiveOverlay,
} from '@/stores/metadata/cache';
import { repairMetadataFailedTaskStates } from '@/stores/tarkov/metadataStoreBridge';
import { getPromiseStore } from '@/stores/tarkov/promiseStore';
import { isStaleTarkovCatalog } from '@/utils/catalogResponse';
import { API_GAME_MODES, type GameMode } from '@/utils/constants';
import { queueIdleTask } from '@/utils/idleScheduler';
import { logger } from '@/utils/logger';
import { CACHE_CONFIG, type CacheType } from '@/utils/tarkovCache';
import { taskCoreCacheKey, TASK_OBJECTIVES_CACHE_VERSION } from '@/utils/taskNormalization';
import type { MetadataStore as Store } from '@/stores/useMetadata';
import type {
  TarkovTasksCoreQueryResult,
  TarkovBootstrapQueryResult,
  TarkovHideoutQueryResult,
  TarkovMapSpawnsQueryResult,
  TarkovPrestigeQueryResult,
  TarkovItem,
  TarkovItemsQueryResult,
  TarkovTaskObjectivesQueryResult,
  TarkovTaskRewardsQueryResult,
} from '@/types/tarkov';
/** Neutral catalogs share English cache entries; scope ownership remains with each loader. */
const datasetConfig = (
  store: Store,
  cacheType: CacheType,
  mode: string,
  forceRefresh: boolean,
  signal?: AbortSignal
) => ({
  forceRefresh,
  signal,
  promiseRequestKey: store.languageCode + '-' + mode,
  cacheType,
  cacheLanguage: ENGLISH_LANGUAGE_CODE,
  endpoint: `/api/tarkov/${cacheType}`,
  queryParams: { gameMode: mode },
  cacheTTL: CACHE_CONFIG.DEFAULT_TTL,
});
export const gameModeForApiMode = (apiMode: string): GameMode | null => {
  const entry = Object.entries(API_GAME_MODES).find(([, value]) => value === apiMode);
  return (entry?.[0] as GameMode | undefined) ?? null;
};
type DatasetLoader = (forceRefresh?: boolean, signal?: AbortSignal) => Promise<void>;
const itemScopeMatches = (store: Store, language: string, mode: string) =>
  store.itemsLanguage === language && store.itemsGameMode === mode;
const hasFullItems = (store: Store, force: boolean) =>
  !force &&
  store.itemsFullLoaded &&
  itemScopeMatches(store, store.languageCode, store.getApiGameMode());
const canApplyItems = (store: Store, language: string, mode: string) =>
  store.languageCode === language && store.getApiGameMode() === mode;
function applyItems(
  store: Store,
  data: TarkovItemsQueryResult,
  language: string,
  mode: string,
  full: boolean
) {
  if (!canApplyItems(store, language, mode)) return;
  store.items = markRaw(data.items || []);
  store.rebuildItemsIndex();
  store.itemsLanguage = language;
  store.itemsGameMode = mode;
  store.itemsFullLoaded = full;
  store.hydrateTaskItems();
  store.hydrateHideoutItems();
  store.hydratePrestigeItems();
}
function clearItems(store: Store, language: string, mode: string) {
  if (!canApplyItems(store, language, mode)) return;
  store.items = markRaw([]);
  store.itemsById = markRaw(new Map<string, TarkovItem>());
  store.itemsLanguage = language;
  store.itemsGameMode = mode;
  store.itemsFullLoaded = false;
}
const FULL_ITEMS = {
  type: 'items',
  logName: 'Items (full)',
  promiseKey: 'itemsFullPromise',
} as const;
const LITE_ITEMS = {
  type: 'items-lite',
  logName: 'Items (lite)',
  promiseKey: 'itemsLitePromise',
} as const;
function loadItems(store: Store, full: boolean, forceRefresh: boolean, signal?: AbortSignal) {
  const language = store.languageCode;
  const mode = store.getApiGameMode();
  const variant = full ? FULL_ITEMS : LITE_ITEMS;
  return store.fetchWithCache<TarkovItemsQueryResult>({
    ...datasetConfig(store, variant.type, mode, forceRefresh, signal),
    logName: variant.logName,
    promiseKey: variant.promiseKey,
    cacheKey: `${ITEMS_CACHE_VERSION}-${mode}`,
    cacheTTL: CACHE_CONFIG.MAX_TTL,
    errorKey: 'itemsError',
    // Only lite requests must yield to a full catalog that finishes while they load.
    canApply: full ? undefined : () => !hasFullItems(store, forceRefresh),
    processData: (data) => applyItems(store, data, language, mode, full),
    onEmpty: () => clearItems(store, language, mode),
  });
}
const hasLiteItems = (store: Store, force: boolean) =>
  !force &&
  itemScopeMatches(store, store.languageCode, store.getApiGameMode()) &&
  (store.itemsFullLoaded || store.items.length > 0);
export const isLiveTaskCatalog = (response: object | undefined): boolean =>
  response !== undefined && !isStaleTarkovCatalog(response);
const objectivesHydrated = (store: Store, key: string, force: boolean) =>
  !force &&
  store.tasksObjectivesHydrated &&
  getPromiseStore(store).taskObjectiveHydrationScope === key;
const canApplyObjectives = (
  store: object,
  response: import('@/stores/tarkov/fetchResponse').FetchSuccess<unknown> | undefined,
  cachedKey: string,
  currentKey: string
) => (response ? hasCurrentObjectiveOverlay(store, response) : cachedKey === currentKey);
function refreshObjectiveDifferences(
  store: Store,
  force: boolean,
  signal: AbortSignal | undefined,
  operation: string
) {
  store
    .fetchObjectiveModeCountDifferences(force, signal)
    .catch((error) =>
      signal?.aborted
        ? undefined
        : logger.warn(
            `[MetadataStore] Failed to ${operation} objective mode count differences:`,
            error
          )
    );
}
export const metadataLoaderActions: {
  fetchBootstrapData: DatasetLoader;
  fetchMapSpawnsData: DatasetLoader;
  fetchHideoutData: DatasetLoader;
  fetchPrestigeData: DatasetLoader;
  fetchItemsLiteData: DatasetLoader;
  fetchItemsFullData: DatasetLoader;
  ensureItemsFullLoaded(
    forceRefresh?: boolean,
    options?: { timeout?: number; minTime?: number; priority?: 'normal' | 'high' }
  ): Promise<void>;
  fetchTasksCoreData(
    forceRefresh?: boolean,
    signal?: AbortSignal,
    isOwner?: () => boolean
  ): Promise<void>;
  fetchTaskObjectivesData: DatasetLoader;
  fetchTaskRewardsData: DatasetLoader;
} = {
  async fetchBootstrapData(this: Store, forceRefresh = false, signal?: AbortSignal) {
    const mode = this.getApiGameMode();
    await this.fetchWithCache<TarkovBootstrapQueryResult>({
      ...datasetConfig(this, 'bootstrap', mode, forceRefresh, signal),
      cacheKey: `${BOOTSTRAP_CACHE_VERSION}-${mode}`,
      processData: (data) => this.processBootstrapData(data),
      logName: 'Bootstrap',
      promiseKey: 'bootstrapPromise',
    });
  },
  async fetchMapSpawnsData(this: Store, forceRefresh = false, signal?: AbortSignal) {
    throwIfAborted(signal);
    if (this.mapSpawnsLoaded && !forceRefresh) return;
    const mode = this.getApiGameMode();
    await this.fetchWithCache<TarkovMapSpawnsQueryResult>({
      ...datasetConfig(this, 'map-spawns', mode, forceRefresh, signal),
      cacheKey: `neutral-v1-${mode}`,
      loadingKey: 'mapSpawnsLoading',
      errorKey: 'mapSpawnsError',
      processData: (data) => this.mergeMapSpawns(data),
      logName: 'Map spawns',
      promiseKey: 'mapSpawnsPromise',
    });
  },
  async fetchHideoutData(this: Store, forceRefresh = false, signal?: AbortSignal) {
    const mode = this.getApiGameMode();
    await this.fetchWithCache<TarkovHideoutQueryResult>({
      ...datasetConfig(this, 'hideout', mode, forceRefresh, signal),
      cacheKey: `${HIDEOUT_CACHE_VERSION}-${mode}`,
      cacheTTL: HIDEOUT_CACHE_TTL_MS,
      loadingKey: 'hideoutLoading',
      errorKey: 'hideoutError',
      processData: (data) => {
        this.processHideoutData(data);
        this.hydrateHideoutItems();
      },
      onEmpty: () => this.resetHideoutData(),
      logName: 'Hideout',
      promiseKey: 'hideoutPromise',
      throwOnError: true,
    });
  },
  async fetchPrestigeData(this: Store, forceRefresh = false, signal?: AbortSignal) {
    throwIfAborted(signal);
    const language = this.languageCode;
    const mode = this.getApiGameMode();
    const scope = `${mode}-${language}`;
    const generation = this.getCachePurgeGeneration();
    const canApply = () => generation === this.getCachePurgeGeneration();
    const matchesScope = () =>
      mode === this.getApiGameMode() && language === this.languageCode && canApply();
    if (forceRefresh) this.prestigeCatalogScope = null;
    await this.fetchWithCache<TarkovPrestigeQueryResult>({
      ...datasetConfig(this, 'prestige', mode, forceRefresh, signal),
      cacheKey: `${PRESTIGE_CACHE_VERSION}-${mode}`,
      cacheTTL: CACHE_CONFIG.MAX_TTL,
      loadingKey: 'prestigeLoading',
      errorKey: 'prestigeError',
      canApply,
      processData: (data) => {
        if (!matchesScope()) return;
        if (!Array.isArray(data.prestige)) throw new Error('Invalid prestige catalog');
        this.prestigeLevels = markRaw(data.prestige);
        this.hydratePrestigeItems();
        this.prestigeCatalogScope = scope;
      },
      onEmpty: () => {
        if (!matchesScope()) return;
        this.prestigeLevels = markRaw([]);
        this.prestigeCatalogScope = null;
      },
      logName: 'Prestige',
      promiseKey: 'prestigePromise',
      promiseRequestKey: scope,
    });
  },
  async fetchItemsLiteData(this: Store, forceRefresh = false, signal?: AbortSignal) {
    throwIfAborted(signal);
    if (!hasLiteItems(this, forceRefresh)) await loadItems(this, false, forceRefresh, signal);
  },
  async fetchItemsFullData(this: Store, forceRefresh = false, signal?: AbortSignal) {
    throwIfAborted(signal);
    if (!hasFullItems(this, forceRefresh)) await loadItems(this, true, forceRefresh, signal);
  },
  async ensureItemsFullLoaded(
    this: Store,
    forceRefresh = false,
    options: { timeout?: number; minTime?: number; priority?: 'normal' | 'high' } = {}
  ) {
    if (hasFullItems(this, forceRefresh)) return;
    const { timeout = 800, minTime = 8, priority = 'high' } = options;
    return queueIdleTask(() => this.fetchItemsFullData(forceRefresh), {
      timeout,
      minTime,
      priority,
    });
  },
  async fetchTasksCoreData(
    this: Store,
    forceRefresh = false,
    signal?: AbortSignal,
    isOwner?: () => boolean
  ) {
    const mode = this.getApiGameMode();
    await this.fetchWithCache<TarkovTasksCoreQueryResult>({
      ...datasetConfig(this, 'tasks-core', mode, forceRefresh, signal),
      cacheKey: taskCoreCacheKey(mode),
      loadingKey: 'loading',
      errorKey: 'error',
      processData: (data, response) => {
        this.processTasksCoreData(data, isLiveTaskCatalog(response));
        if (!response) void this.revalidateCachedTaskAliases(data.taskIdAliases, signal, isOwner);
      },
      onEmpty: () => this.resetTasksData(),
      logName: 'Task core',
      promiseKey: 'tasksCorePromise',
      throwOnError: true,
    });
  },
  async fetchTaskObjectivesData(this: Store, forceRefresh = false, signal?: AbortSignal) {
    throwIfAborted(signal);
    const promises = getPromiseStore(this);
    if (promises.cachePurgePromise) {
      await promises.cachePurgePromise;
      throwIfAborted(signal);
    }
    const language = this.languageCode;
    const mode = this.getApiGameMode();
    const cacheKey = objectiveCatalogCacheKey(this, mode);
    const key = `${language}-${cacheKey}`;
    if (objectivesHydrated(this, key, forceRefresh)) {
      refreshObjectiveDifferences(this, false, signal, 'refresh');
      return;
    }
    await this.fetchWithCache<TarkovTaskObjectivesQueryResult>({
      ...datasetConfig(this, 'tasks-objectives', mode, forceRefresh, signal),
      cacheKey,
      promiseRequestKey: key,
      queryParams: {
        gameMode: mode,
        version: TASK_OBJECTIVES_CACHE_VERSION,
      },
      loadingKey: 'tasksObjectivesPending',
      errorKey: 'tasksObjectivesError',
      processData: (data, response) => {
        const currentKey = objectiveCatalogCacheKey(this, mode);
        if (!canApplyObjectives(this, response, cacheKey, currentKey)) return;
        promises.taskObjectiveHydrationScope = `${language}-${currentKey}`;
        this.mergeTaskObjectives(data.tasks, {
          rebuildDerivedData: false,
          repairFailedTaskStates: false,
        });
        this.hydrateTaskItems({ rebuildDerivedData: false });
        this.rebuildTaskDerivedData();
        repairMetadataFailedTaskStates();
        refreshObjectiveDifferences(this, forceRefresh, signal, 'fetch');
      },
      logName: 'Task objectives',
      promiseKey: 'taskObjectivesPromise',
    });
  },
  async fetchTaskRewardsData(this: Store, forceRefresh = false, signal?: AbortSignal) {
    getPromiseStore(this).taskRewardsRequestVersion += 1;
    const mode = this.getApiGameMode();
    await this.fetchWithCache<TarkovTaskRewardsQueryResult>({
      ...datasetConfig(this, 'tasks-rewards', mode, forceRefresh, signal),
      cacheKey: `${TASK_REWARDS_CACHE_VERSION}-${mode}`,
      processData: (data) => {
        if (!this.tasks.length) return;
        this.mergeTaskRewards(data.tasks, { rebuildDerivedData: false });
        this.hydrateTaskItems({ rebuildDerivedData: false });
        this.rebuildTaskDerivedData();
        this.tasksRewardsHydrated = true;
        this.tasksRewardsGameMode = gameModeForApiMode(mode);
      },
      loadingKey: 'tasksRewardsLoading',
      errorKey: 'tasksRewardsError',
      logName: 'Task rewards',
      promiseKey: 'taskRewardsPromise',
    });
  },
};
