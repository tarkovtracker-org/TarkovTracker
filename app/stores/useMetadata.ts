import {
  parseTaskIdAliases,
  type AliasMode,
  type TaskIdAliases,
} from '@tarkovtracker/progress-contracts/taskIdAliases';
import { defineStore } from 'pinia';
import { extractLanguageCode, useSafeLocale } from '@/composables/i18nHelpers';
import { useGraphBuilder } from '@/composables/useGraphBuilder';
import mapsData from '@/data/maps.json';
import { resolveMergedBossSpawns } from '@/features/maps/utils/bossSpawnLocations';
import {
  type FetchResponse,
  type FetchSuccess,
  isFetchError,
  isFetchSuccess,
} from '@/stores/tarkov/fetchResponse';
import { type ObjectiveWithItems, createItemPicker } from '@/stores/tarkov/itemPicker';
import {
  getMetadataGameMode,
  migrateMetadataDuplicateObjectiveProgress,
  migrateMetadataStoryObjectiveIds,
  repairMetadataCompletedTaskObjectives,
  repairMetadataFailedTaskStates,
} from '@/stores/tarkov/metadataStoreBridge';
import {
  type PromiseKey,
  getPromiseRequestIdStore,
  getPromiseRequestKeyStore,
  getPromiseStore,
} from '@/stores/tarkov/promiseStore';
import { delay } from '@/utils/async';
import {
  catalogSnapshotAfterPurge,
  fetchTarkovCatalog,
  isStaleTarkovCatalog,
} from '@/utils/catalogResponse';
import {
  API_GAME_MODES,
  API_SUPPORTED_LANGUAGES,
  GAME_MODES,
  LIMITS,
  LOCALE_TO_API_MAPPING,
  MAP_NAME_MAPPING,
  MAP_NORMALIZED_NAME_MAPPING,
  sortMapsByGameOrder,
  sortTradersByGameOrder,
  type GameMode,
} from '@/utils/constants';
import {
  isGameEdition,
  getExcludedTaskIdsForEdition as getExcludedTaskIds,
} from '@/utils/editionHelpers';
import { MissingGameDataStringError } from '@/utils/gameDataStrings';
import { createGraph, type TaskGraph } from '@/utils/graphHelpers';
import { queueIdleTask } from '@/utils/idleScheduler';
import { logger } from '@/utils/logger';
import {
  claimMetadataCacheWrite,
  fetchLocalizedMetadata,
  hasCachedGameDataStrings,
  invalidateGameDataStrings,
  localizeCachedMetadata,
  localizeMetadata,
  prefetchGameDataStrings,
} from '@/utils/metadataLocalization';
import { perfEnd, perfStart } from '@/utils/perf';
import { buildPrestigeTaskMap } from '@/utils/prestige';
import { resolveSeasonalPerks } from '@/utils/seasonalPerks';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import { normalizeStoryChapter } from '@/utils/storylineObjectives';
import { ensureTarkovAccess, tarkovApiFetch } from '@/utils/tarkovApiFetch';
import {
  CACHE_CONFIG,
  type CacheType,
  cleanupExpiredCache,
  clearAllCache,
  getCachedData,
  setCachedData,
} from '@/utils/tarkovCache';
import {
  taskCoreCacheKey,
  TASK_OBJECTIVES_CACHE_VERSION,
  TASK_OBJECTIVES_PURGE_CHECK_TTL_MS,
} from '@/utils/taskCatalogCache';
import { dedupeTaskObjectiveIds, normalizeTaskObjectives } from '@/utils/taskNormalization';
import type {
  FinishRewards,
  GameEdition,
  HideoutModule,
  HideoutStation,
  NeededItemHideoutModule,
  NeededItemTaskObjective,
  MapExtract,
  ObjectiveGPSInfo,
  ObjectiveMapInfo,
  PlayerLevel,
  PrestigeLevel,
  SeasonalPerk,
  StaticMapData,
  StoryChapter,
  TarkovBootstrapQueryResult,
  TarkovDataQueryResult,
  TarkovHideoutQueryResult,
  TarkovItem,
  TarkovItemsQueryResult,
  TarkovMap,
  TarkovMapSpawnsQueryResult,
  TarkovPrestigeQueryResult,
  TarkovTaskObjectivesQueryResult,
  TarkovTaskRewardsQueryResult,
  TarkovTasksCoreQueryResult,
  Task,
  TaskObjective,
  Trader,
} from '@/types/tarkov';
const readCatalogTaskIdAliases = (
  current: MetadataState['taskIdAliases'],
  incoming: TarkovTasksCoreQueryResult['taskIdAliases'],
  verified: boolean
): MetadataState['taskIdAliases'] => {
  if (!verified) return current;
  return incoming === undefined ? (current ?? null) : markRaw(parseTaskIdAliases(incoming));
};
const isLiveTaskCatalog = (response: object | undefined): boolean =>
  response !== undefined && !isStaleTarkovCatalog(response);
const cachedTaskAliasesNeedVerification = (
  cached: TaskIdAliases | undefined,
  verified: TaskIdAliases | null | undefined
): boolean =>
  Object.entries(cached?.modes ?? {}).some(([mode, mapping]) => {
    const liveTasks = verified?.modes[mode as AliasMode]?.tasks;
    return Object.entries(mapping?.tasks ?? {}).some(
      ([retired, target]) => liveTasks?.[retired] !== target
    );
  });
// Player levels carry no translatable text, so bootstrap is cached once per game mode.
const requestSignals = new WeakMap<Promise<unknown>, AbortSignal>();
// A replacement startup must not join a request fenced to its previous owner.
const editionRequestOwners = new WeakMap<Promise<unknown>, () => boolean>();
const liveEditionRequests = new WeakSet<Promise<void>>();
const neutralEditionCatalogs = new WeakMap<
  object,
  Map<string, { data: ProgressionCatalog; expires: number }>
>();
const freshNeutralEditionCatalogs = (owner: object) => {
  let catalogs = neutralEditionCatalogs.get(toRaw(owner));
  if (!catalogs) {
    catalogs = new Map();
    neutralEditionCatalogs.set(toRaw(owner), catalogs);
  }
  return catalogs;
};
const hasFreshNeutralEditions = (owner: object, mode: string): boolean =>
  (freshNeutralEditionCatalogs(owner).get(mode)?.expires ?? 0) > Date.now();
type EditionRequestOptions = {
  revalidate?: boolean;
  signal?: AbortSignal;
  isOwner?: () => boolean;
};
const isEditionRequestActive = (options: EditionRequestOptions): boolean =>
  !options.signal?.aborted && (options.isOwner?.() ?? true);
const throwIfAborted = (signal?: AbortSignal) => signal?.throwIfAborted();
const matchesOptionalRequestValue = <T>(
  requested: T | undefined,
  current: T | undefined
): boolean => !requested || requested === current;
const hasReusableRequestSignal = (promise: Promise<unknown>, signal?: AbortSignal): boolean => {
  const existingSignal = requestSignals.get(promise);
  return !existingSignal?.aborted && existingSignal === signal;
};
const canReuseMetadataRequest = (
  existing: Promise<void> | null,
  forceRefresh: boolean,
  signal?: AbortSignal
): existing is Promise<void> => {
  if (!existing || forceRefresh) return false;
  return hasReusableRequestSignal(existing, signal);
};
const canJoinEditionRequest = (
  existing: Promise<void> | null,
  forceRefresh: boolean,
  options: EditionRequestOptions
): existing is Promise<void> => {
  if (!canReuseMetadataRequest(existing, forceRefresh, options.signal)) return false;
  if (editionRequestOwners.get(existing) !== options.isOwner) return false;
  return !options.revalidate || liveEditionRequests.has(existing);
};
const canApplyMetadataResult = (
  signal: AbortSignal | undefined,
  forCleanup: boolean,
  canApply?: () => boolean
): boolean => forCleanup || (!signal?.aborted && canApply?.() !== false);
const ownsMetadataRequest = (
  state: object,
  key: PromiseKey | undefined,
  requestId: symbol | undefined,
  requestKey: string | undefined
): boolean => {
  if (!key) return true;
  return (
    matchesOptionalRequestValue(requestId, getPromiseRequestIdStore(state)[key]) &&
    matchesOptionalRequestValue(requestKey, getPromiseRequestKeyStore(state)[key])
  );
};
const BOOTSTRAP_CACHE_VERSION = 'json-v2';
/** Requests for language-independent data always use English to share one cache entry. */
const ENGLISH_LANGUAGE_CODE = 'en';
const MAP_SPAWNS_CACHE_VERSION = 'neutral-v1';
const ITEMS_CACHE_VERSION = 'neutral-v1';
const TASK_REWARDS_CACHE_VERSION = 'neutral-v1';
const HIDEOUT_CACHE_VERSION = 'neutral-v1';
const HIDEOUT_CACHE_TTL_MS = 60 * 60 * 1000;
const PRESTIGE_CACHE_VERSION = 'neutral-v1';
const EDITIONS_CACHE_VERSION = 'neutral-v1';
const settledEditionScope = (requested: string, current: string) =>
  requested === current ? requested : '';
/**
 * Resolve the perk list for a mode, always returning a raw array. A plain array
 * assigned to store state becomes a reactive proxy, and `structuredClone` rejects
 * a proxy, so leaving the non-Seasonal branch unmarked made every IndexedDB
 * editions write fail with `DataCloneError`.
 */
const perksForMode = (perks: SeasonalPerk[], mode: string) =>
  markRaw(mode === 'pvp-season' ? perks : []);
const editionsPromiseForScope = (store: ReturnType<typeof getPromiseStore>, scope: string) =>
  store.editionsScope === scope ? store.editionsPromise : null;
const CACHE_PURGE_STORAGE_KEY = STORAGE_KEYS.cachePurgeAt;
const CACHE_PURGE_CHECK_TTL_MS = 5 * 60 * 1000;
const CACHE_PURGE_CHECK_TIMEOUT_MS = 2500;
const CACHE_PURGE_CHECK_STORAGE_KEY = STORAGE_KEYS.cachePurgeCheckAt;
const readPurgeStorage = (key: string): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const writePurgeStorage = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    logger.warn('[MetadataStore] Failed to persist cache purge metadata:', error);
  }
};
const storedObjectivePurgeTime = () =>
  Date.parse(readPurgeStorage(CACHE_PURGE_STORAGE_KEY) ?? '') || 0;
const observedObjectivePurgeTime = (store: object) =>
  Math.max(getPromiseStore(store).observedCachePurgeTime, storedObjectivePurgeTime());
const buildObjectiveCatalogCacheKey = (scope: string, purgeTime: number) => {
  const key = `${TASK_OBJECTIVES_CACHE_VERSION}-${scope}`;
  return purgeTime ? `${key}-${purgeTime}` : key;
};
const objectiveCatalogCacheKey = (store: object, scope: string) =>
  buildObjectiveCatalogCacheKey(scope, observedObjectivePurgeTime(store));
// An operator purge changes browser generations while immutable seeds retain their build timestamps.
const hasObjectiveCatalogSince = (response: FetchSuccess<unknown>, purgeTime: number) => {
  if (!purgeTime) return true;
  return (
    catalogSnapshotAfterPurge(response, purgeTime) ??
    Date.parse(response.dataOverlay?.fetchedAt ?? '') >= purgeTime
  );
};
const hasCurrentObjectiveOverlay = (store: object, response: FetchSuccess<unknown>) =>
  hasObjectiveCatalogSince(response, observedObjectivePurgeTime(store));
const assertCurrentObjectiveCounts = (store: object, response: FetchSuccess<unknown>) => {
  if (!hasCurrentObjectiveOverlay(store, response)) {
    throw new Error('Objective catalog predates the latest cache purge');
  }
};
type MetadataCacheScope = {
  cacheType: CacheType;
  cacheKey: string;
  language: string;
  mode: string;
};
async function readMetadataCache<T>(store: object, scope: MetadataCacheScope) {
  const cached = await getCachedData<T>(scope.cacheType, scope.cacheKey, ENGLISH_LANGUAGE_CODE);
  if (
    scope.cacheType === 'tasks-objectives' &&
    scope.cacheKey !== objectiveCatalogCacheKey(store, scope.mode)
  ) {
    return null;
  }
  return cached;
}
const metadataWriteKey = (
  store: object,
  scope: MetadataCacheScope,
  response: FetchSuccess<unknown>
): string | null => {
  if (typeof window === 'undefined') return null;
  if (scope.cacheType !== 'tasks-objectives') return scope.cacheKey;
  const purgeTime = observedObjectivePurgeTime(store);
  return hasObjectiveCatalogSince(response, purgeTime)
    ? buildObjectiveCatalogCacheKey(scope.mode, purgeTime)
    : null;
};
const isStaleObjectiveCatalog = (store: object, cacheType: CacheType, response: unknown) =>
  cacheType === 'tasks-objectives' &&
  isFetchSuccess(response) &&
  !hasCurrentObjectiveOverlay(store, response);
async function fetchMetadataForCache<T>(
  store: object,
  cacheType: CacheType,
  endpoint: string,
  options: { signal?: AbortSignal; query: Record<string, string> },
  isCurrent: () => boolean
): Promise<FetchResponse<T>> {
  const request = cacheType === 'tasks-core' ? { ...options, cache: 'no-store' as const } : options;
  const fetchCatalog = () =>
    fetchTarkovCatalog<FetchResponse<T>>(endpoint, request, observedObjectivePurgeTime(store));
  const response = await fetchCatalog();
  if (!isStaleObjectiveCatalog(store, cacheType, response)) return response;
  // Give a warm Worker one marker-check interval before sharing a single retry.
  await delay(TASK_OBJECTIVES_PURGE_CHECK_TTL_MS + 5000, options.signal);
  if (!isCurrent()) return response;
  const retry = await fetchCatalog();
  return isStaleObjectiveCatalog(store, cacheType, retry)
    ? { error: 'Objective catalog still predates the latest cache purge after retry' }
    : retry;
}
const unserializableMetadataError = (error: Record<string, unknown>): string => {
  const parts = Object.entries(error)
    .filter(([key, value]) => ['name', 'message', 'code', 'stack'].includes(key) && value)
    .map(([key, value]) => `${key}=${String(value).slice(0, key === 'stack' ? 100 : undefined)}`);
  return parts.length > 0 ? parts.join('; ') : `[Unserializable: ${typeof error}]`;
};
const serializedMetadataError = (error: Record<string, unknown>): string => {
  try {
    return JSON.stringify(error).slice(0, 200);
  } catch {
    return unserializableMetadataError(error);
  }
};
const metadataErrorMessage = (error: string | Record<string, unknown>): string => {
  if (typeof error === 'string') return error;
  if (typeof error.message === 'string') return error.message;
  return serializedMetadataError(error);
};
const lastPurgeCheckTime = (sessionCheckAt: number) => {
  const storedCheckAt = Number(readPurgeStorage(CACHE_PURGE_CHECK_STORAGE_KEY));
  return Number.isFinite(storedCheckAt) ? Math.max(sessionCheckAt, storedCheckAt) : sessionCheckAt;
};
async function updateObservedPurge(
  lastPurgeAt: string,
  state: Pick<MetadataState, 'tasksObjectivesHydrated' | 'objectiveModeCountDifferencesHydrated'>
) {
  const purgeTime = Date.parse(lastPurgeAt);
  if (!Number.isFinite(purgeTime) || purgeTime <= storedObjectivePurgeTime()) return;
  const promises = getPromiseStore(state);
  if (purgeTime < promises.observedCachePurgeTime) return;
  if (purgeTime > promises.observedCachePurgeTime) {
    promises.observedCachePurgeTime = purgeTime;
    state.tasksObjectivesHydrated = false;
    state.objectiveModeCountDifferencesHydrated = false;
    promises.modeObjectiveCounts.clear();
  }
  try {
    await clearAllCache();
    invalidateGameDataStrings(state);
    neutralEditionCatalogs.delete(toRaw(state));
  } catch (error) {
    logger.error('[MetadataStore] Failed to clear local cache after server purge:', error);
    return;
  }
  logger.info('[MetadataStore] Cleared local cache after server purge.');
  if (purgeTime >= observedObjectivePurgeTime(state)) {
    writePurgeStorage(CACHE_PURGE_STORAGE_KEY, lastPurgeAt);
  }
}
// Exported type for craft sources used by components
export type CraftSource = { stationId: string; stationName: string; stationLevel: number };
export interface MetadataStoreTaskLookup {
  getTaskById?: (id: string) => { name?: string } | undefined;
  tasks?: Array<{ id: string; name?: string }>;
}
const hasRenderableCriticalMetadata = (
  state: Pick<MetadataState, 'hideoutStations' | 'tasks'>
): boolean => {
  return state.tasks.length > 0 && state.hideoutStations.length > 0;
};
function prepareStartupItems(
  store: Pick<MetadataState, 'initialized'> & {
    fetchItemsLiteData: (forceRefresh?: boolean, signal?: AbortSignal) => Promise<void>;
  },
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
const canPrefetchStartupItems = (store: Pick<MetadataState, 'initialized'>, enabled = false) =>
  enabled && !store.initialized && !getPromiseStore(store).itemsLitePromise;
const prefetchStartupStrings = (
  store: Pick<MetadataState, 'languageCode'>,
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
interface MetadataState {
  // Initialization and loading states
  initialized: boolean;
  initializationFailed: boolean;
  loading: boolean;
  // Only core replacement advances this token; detail and item merges leave it unchanged.
  tasksCoreRevision: number;
  tasksCoreGameMode: GameMode | null;
  taskIdAliases: TaskIdAliases | null | undefined;
  tasksCoreRefreshing: boolean;
  // Indicates objectives still need to be fetched (set when tasks exist but objectives not yet loaded)
  tasksObjectivesPending: boolean;
  tasksObjectivesHydrated: boolean;
  tasksRewardsHydrated: boolean;
  tasksRewardsGameMode: GameMode | null;
  hideoutLoading: boolean;
  itemsLoading: boolean;
  mapSpawnsLoading: boolean;
  itemsLanguage: string;
  itemsGameMode: string;
  itemsFullLoaded: boolean;
  mapSpawnsLoaded: boolean;
  prestigeLoading: boolean;
  editionsLoading: boolean;
  error: Error | null;
  tasksObjectivesError: Error | null;
  hideoutError: Error | null;
  itemsError: Error | null;
  mapSpawnsError: Error | null;
  prestigeError: Error | null;
  editionsError: Error | null;
  // Raw data from API
  tasks: Task[];
  editions: GameEdition[];
  storyChapters: StoryChapter[];
  /** Game mode the loaded story chapters belong to, or null when none are loaded. */
  storyChaptersGameMode: GameMode | null;
  seasonalPerks: SeasonalPerk[];
  hideoutStations: HideoutStation[];
  maps: TarkovMap[];
  traders: Trader[];
  playerLevels: PlayerLevel[];
  items: TarkovItem[];
  itemsById: Map<string, TarkovItem>;
  prestigeLevels: PrestigeLevel[];
  staticMapData: StaticMapData | null;
  // Processed data
  taskGraph: TaskGraph;
  taskById: Map<string, Task>;
  hideoutGraph: TaskGraph;
  hideoutModules: HideoutModule[];
  craftSourcesByItemId: Map<string, CraftSource[]>;
  // Derived data structures
  objectiveMaps: { [taskId: string]: ObjectiveMapInfo[] };
  alternativeTasks: { [taskId: string]: string[] };
  alternativeTaskSources: { [taskId: string]: string[] };
  objectiveGPS: { [taskId: string]: ObjectiveGPSInfo[] };
  mapTasks: { [mapId: string]: string[] };
  neededItemTaskObjectives: NeededItemTaskObjective[];
  neededItemHideoutModules: NeededItemHideoutModule[];
  objectiveModeCountDifferences: Record<string, { pvp: number; pve: number }>;
  objectiveModeCountDifferencesHydrated: boolean;
  // Language and game mode
  languageCode: string;
  currentGameMode: string;
  lastCachePurgeCheckAt: number;
}
/** Upstream shares the artwork for these variants, while each variant retains its own raid data. */
const MAP_ARTWORK_ALIASES: Record<string, string> = {
  infectedfactory: 'factory',
  infectedlab: 'lab',
  thelabdark: 'lab',
  'thelab(dark)': 'lab',
};
const getMapArtwork = (data: StaticMapData | null, key: string) =>
  data?.[key] ?? data?.[MAP_ARTWORK_ALIASES[key] ?? ''];
const deriveStaticMapKey = (mapName: string, normalizedName?: string): string => {
  if (normalizedName) {
    return MAP_NORMALIZED_NAME_MAPPING[normalizedName] ?? normalizedName.replace(/-/g, '');
  }
  const lower = mapName.toLowerCase();
  return MAP_NAME_MAPPING[lower] ?? lower.replace(/[\s+-]/g, '');
};
const isMapExtractPresent = (existing: MapExtract[], addition: MapExtract): boolean =>
  existing.some(
    (ext) =>
      (addition.id && ext.id === addition.id) || (addition.name && ext.name === addition.name)
  );
const withStaticNameKey = (extract: MapExtract, additions: MapExtract[]): MapExtract => {
  if (extract.nameKey) return extract;
  const nameKey = additions.find((add) => isMapExtractPresent([extract], add))?.nameKey;
  return nameKey ? { ...extract, nameKey } : extract;
};
const resolveMergedMapExtracts = (
  baseExtracts?: MapExtract[],
  additions?: MapExtract[]
): MapExtract[] | undefined => {
  if (!additions || additions.length === 0) return baseExtracts;
  const current = (baseExtracts ?? []).map((extract) => withStaticNameKey(extract, additions));
  const missing = additions.reduce<MapExtract[]>(
    (added, add) => (isMapExtractPresent([...current, ...added], add) ? added : [...added, add]),
    []
  );
  return [...current, ...missing];
};
const beginTaskCoreRefresh = (state: Pick<MetadataState, 'tasksCoreRefreshing'>): symbol => {
  const token = Symbol('taskCoreRefresh');
  getPromiseStore(state).taskCoreRefreshes.add(token);
  state.tasksCoreRefreshing = true;
  return token;
};
const finishTaskCoreRefresh = (
  state: Pick<MetadataState, 'tasksCoreRefreshing'>,
  token: symbol
) => {
  const promises = getPromiseStore(state);
  promises.taskCoreRefreshes.delete(token);
  state.tasksCoreRefreshing = promises.taskCoreRefreshes.size > 0;
};
type CriticalCacheData = {
  scope: string;
  purgeGeneration?: number;
  tasksCore: TarkovTasksCoreQueryResult;
  hideout: TarkovHideoutQueryResult;
  prestige: TarkovPrestigeQueryResult;
  editions: CachedEditions;
};
type CriticalCacheCandidate = {
  scope: string;
  purgeGeneration: number;
  tasksCore: TarkovTasksCoreQueryResult | null;
  hideout: TarkovHideoutQueryResult | null;
  prestige: TarkovPrestigeQueryResult | null;
  editions: CachedEditions | null;
};
const isCompleteCriticalCache = (
  candidate: CriticalCacheCandidate
): candidate is CriticalCacheData & { purgeGeneration: number } =>
  [candidate.tasksCore, candidate.hideout, candidate.prestige].every(Boolean) &&
  isProgressionCatalog(candidate.editions);
type CachedEditions = {
  editions?: GameEdition[];
  storyChapters?: StoryChapter[];
  seasonalPerks?: SeasonalPerk[];
};
const readCachedEditions = async (owner: object, mode: string): Promise<CachedEditions> => {
  if (hasFreshNeutralEditions(owner, mode))
    return freshNeutralEditionCatalogs(owner).get(mode)!.data;
  if (typeof window === 'undefined') return {};
  try {
    return (
      (await getCachedData<CachedEditions>(
        'editions' as CacheType,
        `${EDITIONS_CACHE_VERSION}-${mode}`,
        ENGLISH_LANGUAGE_CODE
      )) ?? {}
    );
  } catch (error) {
    logger.warn('[MetadataStore] Editions cache read failed:', error);
    return {};
  }
};
type ProgressionCatalogState = Pick<
  MetadataState,
  'editions' | 'storyChapters' | 'storyChaptersGameMode' | 'seasonalPerks'
>;
/**
 * The game mode an API mode string belongs to. Story reconciliation needs the catalog's own mode, and
 * `currentGameMode` changes when a switch starts, before the new catalog replaces the old one.
 */
const gameModeForApiMode = (apiMode: string): GameMode | null => {
  const entry = Object.entries(API_GAME_MODES).find(([, value]) => value === apiMode);
  return (entry?.[0] as GameMode | undefined) ?? null;
};
const prepareEditionScope = (
  state: ProgressionCatalogState,
  store: ReturnType<typeof getPromiseStore>,
  scope: string
) => {
  if (store.editionsScope && store.editionsScope !== scope) {
    const previousMode = store.editionsScope.slice(0, store.editionsScope.lastIndexOf('-'));
    const nextMode = scope.slice(0, scope.lastIndexOf('-'));
    if (previousMode !== nextMode) freshNeutralEditionCatalogs(state).delete(previousMode);
    // Freshness belongs to the live catalog, which this scope change discards.
    store.editionsRevalidatedScopes.delete(store.editionsScope);
    store.editionsSettledScope = '';
    state.seasonalPerks = markRaw([]);
    state.editions = markRaw([]);
    state.storyChapters = markRaw([]);
    state.storyChaptersGameMode = null;
  }
  store.editionsScope = scope;
};
const hasValidCachedEditions = (editions: GameEdition[]): boolean =>
  editions.length > 0 && editions.every(isGameEdition);
const sortedStoryChapters = (chapters: StoryChapter[]): StoryChapter[] =>
  chapters.map((chapter) => normalizeStoryChapter(chapter)).sort((a, b) => a.order - b.order);
const applyCachedEditions = async (
  state: ProgressionCatalogState,
  isCurrent: () => boolean,
  mode: string,
  language: string
): Promise<boolean> => {
  const {
    editions = [],
    storyChapters = [],
    seasonalPerks = [],
  } = await localizeMetadata(state, await readCachedEditions(state, mode), language);
  if (!isCurrent()) return false;
  if (!hasFreshNeutralEditions(state, mode) && !hasValidCachedEditions(editions)) return false;
  state.editions = markRaw(editions);
  state.seasonalPerks = perksForMode(seasonalPerks, mode);
  if (!storyChapters.length) return false;
  state.storyChapters = markRaw(sortedStoryChapters(storyChapters));
  state.storyChaptersGameMode = gameModeForApiMode(mode);
  migrateMetadataStoryObjectiveIds();
  logger.debug('[MetadataStore] Editions loaded from cache');
  return true;
};
/** A cache read must never fail the request that can still fetch live data. */
const applyCachedEditionsOrIgnore = (
  state: ProgressionCatalogState,
  isCurrent: () => boolean,
  mode: string,
  language: string
): Promise<boolean> =>
  applyCachedEditions(state, isCurrent, mode, language).catch((error) => {
    logger.warn('[MetadataStore] Editions cache read failed:', error);
    return false;
  });
/** An overlay response that carries a complete, well-formed progression catalog. */
type ProgressionCatalog = CachedEditions & {
  editions: GameEdition[];
  storyChapters: StoryChapter[];
};
const isProgressionCatalog = (
  overlay: CachedEditions | null | undefined
): overlay is ProgressionCatalog => {
  if (!overlay) return false;
  if (!Array.isArray(overlay.storyChapters)) return false;
  return Array.isArray(overlay.editions) && overlay.editions.every(isGameEdition);
};
const fetchProgressionCatalog = async (
  mode: string,
  forceRefresh: boolean,
  signal?: AbortSignal
): Promise<ProgressionCatalog> => {
  const response = await tarkovApiFetch<{ data: CachedEditions }>('/api/tarkov/editions', {
    signal,
    query: {
      gameMode: mode,
      ...(forceRefresh ? { cacheBust: '1' } : {}),
    },
  });
  const overlay = response.data;
  // Reject the whole payload up front so malformed chapters cannot partially
  // replace edition eligibility.
  if (!isProgressionCatalog(overlay)) throw new TypeError('Invalid progression catalog');
  return overlay;
};
const applyProgressionCatalog = (
  state: ProgressionCatalogState,
  overlay: ProgressionCatalog,
  mode: string
) => {
  // Normalize before assigning; the guard already proved both lists are present.
  const chapters = sortedStoryChapters([...overlay.storyChapters]);
  state.editions = markRaw([...overlay.editions]);
  state.storyChapters = markRaw(chapters);
  state.storyChaptersGameMode = gameModeForApiMode(mode);
  state.seasonalPerks = perksForMode(overlay.seasonalPerks ?? [], mode);
  migrateMetadataStoryObjectiveIds();
};
const cachedProgressionCatalog = (cached: CriticalCacheData['editions']): ProgressionCatalog => ({
  editions: cached.editions ?? [],
  storyChapters: cached.storyChapters ?? [],
  seasonalPerks: cached.seasonalPerks ?? [],
});
const cachedProgressionView = (
  state: Pick<MetadataState, 'languageCode'>,
  mode: string,
  cached: CachedEditions
): ProgressionCatalog => {
  const fallback = cachedProgressionCatalog(cached);
  const neutral = hasFreshNeutralEditions(state, mode)
    ? freshNeutralEditionCatalogs(state).get(mode)!.data
    : fallback;
  return localizeCachedMetadata(state, neutral, state.languageCode) ?? fallback;
};
const cacheProgressionCatalog = (
  overlay: ProgressionCatalog,
  mode: string,
  isCurrent: () => boolean
) => {
  if (!isCurrent()) return;
  if (typeof window === 'undefined') return;
  setCachedData(
    'editions' as CacheType,
    `${EDITIONS_CACHE_VERSION}-${mode}`,
    ENGLISH_LANGUAGE_CODE,
    overlay,
    HIDEOUT_CACHE_TTL_MS,
    isCurrent
  ).catch((err) => logger.error('[MetadataStore] Error caching editions:', err));
};
/**
 * Fetch, validate, apply, and cache the progression catalog. Every state write
 * is fenced behind `isCurrent()` so a superseded scope cannot publish its result.
 */
const loadProgressionCatalog = async (
  state: Pick<
    MetadataState,
    'editions' | 'editionsError' | 'seasonalPerks' | 'storyChapters' | 'storyChaptersGameMode'
  >,
  promiseStore: ReturnType<typeof getPromiseStore>,
  context: {
    forceRefresh: boolean;
    signal?: AbortSignal;
    isCurrent: () => boolean;
    language: string;
    mode: string;
    scope: string;
  }
): Promise<ProgressionCatalog | false> => {
  try {
    const generation = observedObjectivePurgeTime(state);
    const claim = claimMetadataCacheWrite(
      state,
      `editions/${EDITIONS_CACHE_VERSION}-${context.mode}/en`
    );
    const canWrite = () => claim() && generation === observedObjectivePurgeTime(state);
    const { neutral: overlay, localized } = await fetchLocalizedMetadata(state, {
      load: (fresh) =>
        fetchProgressionCatalog(context.mode, context.forceRefresh || fresh, context.signal),
      language: context.language,
      signal: context.signal,
    });
    throwIfAborted(context.signal);
    if (!context.isCurrent()) return false;
    applyProgressionCatalog(state, localized, context.mode);
    promiseStore.editionsSettledScope = context.scope;
    cacheProgressionCatalog(overlay, context.mode, canWrite);
    return overlay;
  } catch (err) {
    throwIfAborted(context.signal);
    if (!context.isCurrent()) return false;
    logger.error('[MetadataStore] Error fetching editions data:', err);
    state.editionsError = err as Error;
    return false;
  }
};
/** Purges invalidate in-flight catalogs without replacing the request's scope owner. */
const loadCurrentProgressionCatalog = async (
  state: Parameters<typeof loadProgressionCatalog>[0],
  promiseStore: ReturnType<typeof getPromiseStore>,
  context: Parameters<typeof loadProgressionCatalog>[2]
): Promise<{ overlay: ProgressionCatalog; isCurrent: () => boolean } | false> => {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await promiseStore.cachePurgePromise;
    if (!context.isCurrent()) return false;
    const generation = observedObjectivePurgeTime(state);
    const isCurrent = () => context.isCurrent() && generation === observedObjectivePurgeTime(state);
    const overlay = await loadProgressionCatalog(state, promiseStore, {
      ...context,
      isCurrent,
    });
    if (!context.isCurrent()) return false;
    if (generation !== observedObjectivePurgeTime(state)) continue;
    return overlay ? { overlay, isCurrent } : false;
  }
  state.editionsError = new Error('Progression catalog changed during cache purge');
  return false;
};
export const useMetadataStore = defineStore('metadata', {
  state: (): MetadataState => ({
    initialized: false,
    initializationFailed: false,
    loading: false,
    tasksCoreRevision: 0,
    tasksCoreGameMode: null,
    taskIdAliases: undefined,
    tasksCoreRefreshing: false,
    tasksObjectivesPending: false,
    tasksObjectivesHydrated: false,
    tasksRewardsHydrated: false,
    tasksRewardsGameMode: null,
    hideoutLoading: false,
    itemsLoading: false,
    mapSpawnsLoading: false,
    itemsLanguage: 'en',
    itemsGameMode: API_GAME_MODES[GAME_MODES.PVP],
    itemsFullLoaded: false,
    mapSpawnsLoaded: false,
    prestigeLoading: false,
    editionsLoading: false,
    error: null,
    tasksObjectivesError: null,
    hideoutError: null,
    itemsError: null,
    mapSpawnsError: null,
    prestigeError: null,
    editionsError: null,
    tasks: markRaw([]),
    editions: markRaw([]),
    storyChapters: markRaw([]),
    seasonalPerks: markRaw([]),
    hideoutStations: markRaw([]),
    maps: markRaw([]),
    traders: markRaw([]),
    playerLevels: markRaw([]),
    items: markRaw([]),
    itemsById: markRaw(new Map<string, TarkovItem>()),
    prestigeLevels: markRaw([]),
    staticMapData: null,
    taskGraph: markRaw(createGraph()),
    taskById: markRaw(new Map<string, Task>()),
    hideoutGraph: markRaw(createGraph()),
    hideoutModules: markRaw([]),
    craftSourcesByItemId: markRaw(new Map<string, CraftSource[]>()),
    objectiveMaps: markRaw({}),
    alternativeTasks: markRaw({}),
    alternativeTaskSources: markRaw({}),
    objectiveGPS: markRaw({}),
    mapTasks: markRaw({}),
    neededItemTaskObjectives: markRaw([]),
    neededItemHideoutModules: markRaw([]),
    objectiveModeCountDifferences: markRaw({}),
    objectiveModeCountDifferencesHydrated: false,
    languageCode: 'en',
    currentGameMode: GAME_MODES.PVP,
    storyChaptersGameMode: null,
    lastCachePurgeCheckAt: 0,
  }),
  getters: {
    resolvedSeasonalPerks: (state) =>
      state.currentGameMode === GAME_MODES.SEASONAL
        ? resolveSeasonalPerks(state.seasonalPerks, state.items)
        : [],
    // Computed properties for tasks
    objectives: (state): TaskObjective[] => {
      if (!state.tasks.length) return [];
      const allObjectives: TaskObjective[] = [];
      state.tasks.forEach((task) => {
        const normalizedObjectives = normalizeTaskObjectives<TaskObjective>(task.objectives);
        normalizedObjectives.forEach((obj) => {
          if (obj) {
            allObjectives.push({ ...obj, taskId: task.id });
          }
        });
      });
      return allObjectives;
    },
    // Get edition data by value
    getEditionByValue:
      (state) =>
      (editionValue: number | undefined): GameEdition | undefined => {
        if (editionValue == null) return undefined;
        return state.editions.find((e) => e.value === editionValue);
      },
    /**
     * Get all task IDs that should be excluded for a given edition.
     * Uses shared helper from editionHelpers.ts
     */
    getExcludedTaskIdsForEdition:
      (state) =>
      (editionValue: number | undefined): Set<string> =>
        getExcludedTaskIds(editionValue, state.editions),
    getObjectiveModeCountDifference:
      (state) =>
      (objectiveId: string): { pvp: number; pve: number } | undefined =>
        state.objectiveModeCountDifferences[objectiveId],
    // Computed properties for maps with merged static data
    mapsWithSvg: (state): TarkovMap[] => {
      if (!state.maps.length || !state.staticMapData) {
        return [];
      }
      const mapGroups: Record<string, TarkovMap[]> = {};
      state.maps.forEach((map) => {
        const mapKey = deriveStaticMapKey(map.name, map.normalizedName);
        if (!mapGroups[mapKey]) {
          mapGroups[mapKey] = [];
        }
        mapGroups[mapKey]!.push(map);
      });
      const mergedMaps = Object.entries(mapGroups)
        .map(([mapKey, maps]) => {
          const primaryMap = maps.find((map) => map.normalizedName === 'ground-zero') ?? maps[0];
          if (!primaryMap) return null;
          const staticData = state.staticMapData?.[mapKey];
          const artwork = getMapArtwork(state.staticMapData, mapKey);
          const mergedIds = maps.map((map) => map.id);
          // Check for unavailable before svg check (unavailable maps may not have svg)
          const unavailable = staticData?.unavailable;
          const extracts = resolveMergedMapExtracts(primaryMap.extracts, staticData?.extractsAdd);
          const bossSpawns = resolveMergedBossSpawns(maps);
          if (artwork?.svg || artwork?.tile) {
            return {
              ...primaryMap,
              extracts,
              bossSpawns,
              svg: artwork.svg,
              tile: artwork.tile,
              unavailable,
              mergedIds,
            };
          }
          if (!staticData) {
            logger.warn(
              `[MetadataStore] Static SVG data not found for map: ${primaryMap.name} (lookup key: ${mapKey})`
            );
          }
          return {
            ...primaryMap,
            extracts,
            bossSpawns,
            unavailable,
            mergedIds,
          };
        })
        .filter((map): map is NonNullable<typeof map> => map !== null);
      // Sort maps by task progression order using the mapKey for lookup
      return sortMapsByGameOrder(mergedMaps, (map) =>
        deriveStaticMapKey(map.name, map.normalizedName)
      );
    },
    // Computed properties for traders (sorted by in-game order)
    sortedTraders: (state): Trader[] => sortTradersByGameOrder(state.traders),
    // Player level properties
    minPlayerLevel: (state): number => {
      if (!state.playerLevels.length) return 1;
      return Math.min(...state.playerLevels.map((level) => level.level));
    },
    maxPlayerLevel: (state): number => {
      if (!state.playerLevels.length) return LIMITS.GAME_MAX_LEVEL;
      return Math.max(...state.playerLevels.map((level) => level.level));
    },
    // Utility getters
    hasInitialized: (state): boolean => state.initialized,
    // Prestige getters
    /**
     * Build a mapping of task IDs to the user prestige level that should see them.
     * This is derived from prestige conditions - if prestige N requires completing task X,
     * then users at prestige (N-1) should see task X.
     *
     * Returns: Map<taskId, userPrestigeLevel>
     * Example: { "6761f28a022f60bb320f3e95": 0 } means users at prestige 0 see this task
     */
    prestigeTaskMap: (state): Map<string, number> =>
      buildPrestigeTaskMap(state.tasks, state.prestigeLevels),
  },
  actions: {
    getCachePurgeGeneration(): number {
      return observedObjectivePurgeTime(this);
    },
    getObjectiveCatalogCacheKey(mode: string): string {
      return objectiveCatalogCacheKey(this, mode);
    },
    fetchCatalogResponse<T>(config: {
      cacheType: CacheType;
      endpoint: string;
      query: Record<string, string>;
      signal?: AbortSignal;
      isCurrent: () => boolean;
    }): Promise<FetchResponse<T>> {
      return fetchMetadataForCache<T>(
        this,
        config.cacheType,
        config.endpoint,
        { signal: config.signal, query: config.query },
        config.isCurrent
      );
    },
    async initialize(options?: {
      forceRefresh?: boolean;
      gameMode?: GameMode;
      prefetchItems?: boolean;
      prioritizeTaskObjectives?: boolean;
    }) {
      const {
        forceRefresh = false,
        gameMode,
        prefetchItems,
        prioritizeTaskObjectives,
      } = options ?? {};
      const perfTimer = perfStart('[Metadata] initialize');
      const promiseStore = getPromiseStore(this);
      this.updateLanguageAndGameMode(useSafeLocale().value, gameMode);
      const scope = `${this.getApiGameMode()}-${this.languageCode}`;
      if (promiseStore.initPromise && promiseStore.initScope === scope && !forceRefresh) {
        perfEnd(perfTimer, { reused: true });
        return promiseStore.initPromise;
      }
      const version = ++promiseStore.initVersion;
      promiseStore.initScope = scope;
      const isCurrent = () =>
        promiseStore.initVersion === version &&
        `${this.getApiGameMode()}-${this.languageCode}` === scope;
      promiseStore.isInitializing = true;
      promiseStore.initPromise = (async () => {
        const taskCoreRefreshId = beginTaskCoreRefresh(this);
        try {
          await this.loadStaticMapData();
          if (!isCurrent()) return;
          let cachedData: Awaited<ReturnType<typeof this.loadCriticalCacheData>> = null;
          if (typeof window !== 'undefined' && !forceRefresh) {
            cachedData = await this.loadCriticalCacheData();
            if (!isCurrent()) return;
            if (cachedData) {
              this.initialized = true;
              logger.debug('[MetadataStore] Critical cache exists, skipping loading screen');
            }
          }
          const dataRefresh = this.fetchAllData(forceRefresh, {
            deferHeavy: !forceRefresh,
            cachedData,
            isOwner: isCurrent,
            prefetchItems,
            prioritizeTaskObjectives,
          });
          // fetchAllData registers its core phase synchronously; release setup ownership now.
          finishTaskCoreRefresh(this, taskCoreRefreshId);
          await dataRefresh;
          if (!isCurrent()) return;
          this.assertCriticalMetadataReady();
          this.initialized = true;
          this.initializationFailed = false;
        } catch (err) {
          if (!isCurrent()) return;
          logger.error('[MetadataStore] Failed to initialize metadata:', err);
          this.initialized = hasRenderableCriticalMetadata(this);
          this.initializationFailed = true;
          // Rethrow to allow caller (e.g. metadata plugin) to handle retries or critical failure
          throw err;
        } finally {
          finishTaskCoreRefresh(this, taskCoreRefreshId);
          if (promiseStore.initVersion === version) {
            promiseStore.isInitializing = false;
            promiseStore.initPromise = null;
          }
          perfEnd(perfTimer, {
            initialized: this.initialized,
            failed: this.initializationFailed,
          });
        }
      })();
      return promiseStore.initPromise;
    },
    /** Update the catalog scope, preserving the active language for mode-only refreshes. */
    updateLanguageAndGameMode(locale?: string, gameModeOverride?: GameMode) {
      if (locale) {
        this.languageCode =
          LOCALE_TO_API_MAPPING[locale] ??
          extractLanguageCode(locale, [...API_SUPPORTED_LANGUAGES]);
      }
      this.currentGameMode = gameModeOverride ?? getMetadataGameMode();
      this.seasonalPerks = perksForMode(this.seasonalPerks, this.getApiGameMode());
    },
    setLoading(isLoading: boolean) {
      this.loading = isLoading;
    },
    /**
     * Load static map data from local source
     */
    async loadStaticMapData() {
      if (!this.staticMapData) {
        this.staticMapData = markRaw(mapsData as unknown as StaticMapData);
      }
    },
    /**
     * Load critical cached data if available.
     * Returns the cached data to avoid redundant fetches, or null if cache is incomplete.
     */
    async hasCriticalLocaleCache(locale: string): Promise<boolean> {
      await getPromiseStore(this).cachePurgePromise;
      const language =
        LOCALE_TO_API_MAPPING[locale as keyof typeof LOCALE_TO_API_MAPPING] ??
        extractLanguageCode(locale, [...API_SUPPORTED_LANGUAGES]);
      const mode = this.getApiGameMode();
      const cached = await Promise.all([
        this.loadCriticalCacheData(language, false),
        getCachedData<TarkovBootstrapQueryResult>(
          'bootstrap',
          `${BOOTSTRAP_CACHE_VERSION}-${mode}`,
          ENGLISH_LANGUAGE_CODE
        ),
        getCachedData<TarkovItemsQueryResult>(
          'items-lite',
          `${ITEMS_CACHE_VERSION}-${mode}`,
          ENGLISH_LANGUAGE_CODE
        ),
        getCachedData<TarkovTaskObjectivesQueryResult>(
          'tasks-objectives',
          objectiveCatalogCacheKey(this, mode),
          ENGLISH_LANGUAGE_CODE
        ),
        getCachedData<TarkovTaskRewardsQueryResult>(
          'tasks-rewards',
          `${TASK_REWARDS_CACHE_VERSION}-${mode}`,
          ENGLISH_LANGUAGE_CODE
        ),
      ]).catch(() => null);
      if (!cached?.every(Boolean)) return false;
      return hasCachedGameDataStrings(this, language, cached).catch(() => false);
    },
    async loadCriticalCacheData(
      language?: string,
      translate = true
    ): Promise<CriticalCacheData | null> {
      language ??= this.languageCode;
      try {
        const apiGameMode = this.getApiGameMode();
        const scope = `${apiGameMode}-${language}`;
        await this.checkCachePurge();
        const purgeGeneration = this.getCachePurgeGeneration();
        // Load all critical cache entries in parallel
        const [tasksCore, hideout, prestige, editions] = await Promise.all([
          getCachedData<TarkovTasksCoreQueryResult>(
            'tasks-core' as CacheType,
            taskCoreCacheKey(apiGameMode),
            ENGLISH_LANGUAGE_CODE
          ),
          getCachedData<TarkovHideoutQueryResult>(
            'hideout' as CacheType,
            `${HIDEOUT_CACHE_VERSION}-${apiGameMode}`,
            ENGLISH_LANGUAGE_CODE
          ),
          getCachedData<TarkovPrestigeQueryResult>(
            'prestige' as CacheType,
            `${PRESTIGE_CACHE_VERSION}-${apiGameMode}`,
            ENGLISH_LANGUAGE_CODE
          ),
          readCachedEditions(this, apiGameMode),
        ]);
        const bundle = { scope, purgeGeneration, tasksCore, hideout, prestige, editions };
        if (isCompleteCriticalCache(bundle)) {
          logger.debug('[MetadataStore] Critical cache: ALL PRESENT');
          const localized = translate ? await localizeMetadata(this, bundle, language) : bundle;
          return purgeGeneration === this.getCachePurgeGeneration() ? localized : null;
        }
        logger.debug('[MetadataStore] Critical cache: MISSING some entries');
        return null;
      } catch (err) {
        logger.warn('[MetadataStore] Error loading critical cache:', err);
        return null;
      }
    },
    /**
     * Generic fetch helper with caching and promise deduplication.
     * Handles: dedup → cache check → fetch → process → cache result → error handling
     */
    async fetchWithCache<T>(config: {
      cacheType: CacheType;
      cacheKey: string;
      cacheLanguage?: string;
      endpoint: string;
      queryParams?: Record<string, string>;
      cacheTTL: number;
      loadingKey?:
        | 'loading'
        | 'tasksObjectivesPending'
        | 'hideoutLoading'
        | 'itemsLoading'
        | 'mapSpawnsLoading'
        | 'prestigeLoading'
        | 'editionsLoading';
      errorKey?:
        | 'error'
        | 'tasksObjectivesError'
        | 'hideoutError'
        | 'itemsError'
        | 'mapSpawnsError'
        | 'prestigeError'
        | 'editionsError';
      processData: (data: T, response?: FetchSuccess<T>) => void;
      onEmpty?: () => void;
      logName: string;
      forceRefresh?: boolean;
      promiseKey?: PromiseKey;
      promiseRequestKey?: string;
      signal?: AbortSignal;
      throwOnError?: boolean;
      canApply?: () => boolean;
    }): Promise<void> {
      throwIfAborted(config.signal);
      const { promiseKey, promiseRequestKey, forceRefresh = false } = config;
      if (promiseKey) {
        const promises = getPromiseStore(this);
        const requestKeys = getPromiseRequestKeyStore(this);
        const requestIds = getPromiseRequestIdStore(this);
        const existing = promises[promiseKey];
        if (
          canReuseMetadataRequest(existing, forceRefresh, config.signal) &&
          matchesOptionalRequestValue(promiseRequestKey, requestKeys[promiseKey])
        ) {
          return await existing;
        }
        const promiseRequestId = Symbol(promiseKey);
        requestKeys[promiseKey] = promiseRequestKey || undefined;
        requestIds[promiseKey] = promiseRequestId;
        const requestPromise = this._doFetchWithCache<T>({ ...config, promiseRequestId });
        if (config.signal) requestSignals.set(requestPromise, config.signal);
        promises[promiseKey] = requestPromise;
        try {
          await requestPromise;
        } finally {
          if (requestIds[promiseKey] === promiseRequestId) {
            promises[promiseKey] = null;
            requestKeys[promiseKey] = undefined;
            requestIds[promiseKey] = undefined;
          }
        }
        return;
      }
      return await this._doFetchWithCache<T>(config);
    },
    async _doFetchWithCache<T>(config: {
      cacheType: CacheType;
      cacheKey: string;
      cacheLanguage?: string;
      endpoint: string;
      queryParams?: Record<string, string>;
      cacheTTL: number;
      loadingKey?:
        | 'loading'
        | 'tasksObjectivesPending'
        | 'hideoutLoading'
        | 'itemsLoading'
        | 'mapSpawnsLoading'
        | 'prestigeLoading'
        | 'editionsLoading';
      errorKey?:
        | 'error'
        | 'tasksObjectivesError'
        | 'hideoutError'
        | 'itemsError'
        | 'mapSpawnsError'
        | 'prestigeError'
        | 'editionsError';
      processData: (data: T, response?: FetchSuccess<T>) => void;
      onEmpty?: () => void;
      logName: string;
      forceRefresh?: boolean;
      promiseKey?: PromiseKey;
      promiseRequestKey?: string;
      promiseRequestId?: symbol;
      signal?: AbortSignal;
      throwOnError?: boolean;
      canApply?: () => boolean;
    }): Promise<void> {
      const perfTimer = perfStart(`[Metadata] fetch ${config.logName}`, {
        cacheKey: config.cacheKey,
        cacheType: config.cacheType,
        cacheLanguage: config.cacheLanguage ?? this.languageCode,
        forceRefresh: config.forceRefresh ?? false,
      });
      let perfEnded = false;
      let hadError = false;
      let perfSource: 'cache' | 'network' | 'skipped' = 'network';
      const endPerf = (meta?: Record<string, unknown>) => {
        if (perfEnded) return;
        perfEnded = true;
        perfEnd(perfTimer, { source: perfSource, ...meta });
      };
      const {
        cacheType,
        cacheKey,
        cacheLanguage = this.languageCode,
        endpoint,
        queryParams = {},
        cacheTTL,
        loadingKey,
        errorKey,
        processData,
        onEmpty,
        logName,
        forceRefresh = false,
        promiseKey,
        promiseRequestKey,
        promiseRequestId,
        throwOnError = false,
      } = config;
      const mode = this.getApiGameMode();
      const cacheScope = { cacheType, cacheKey, language: cacheLanguage, mode };
      const requestLanguage = this.languageCode;
      const requestScope = `${mode}-${requestLanguage}`;
      const isCurrentRequestContext = (forCleanup = false): boolean =>
        canApplyMetadataResult(config.signal, forCleanup, config.canApply) &&
        `${this.getApiGameMode()}-${this.languageCode}` === requestScope &&
        ownsMetadataRequest(this, promiseKey, promiseRequestId, promiseRequestKey);
      // Reset error state if tracking errors
      if (errorKey) {
        this.$patch({ [errorKey]: null });
      }
      // Step 1: Check IndexedDB cache (unless forcing refresh)
      if (!forceRefresh && typeof window !== 'undefined') {
        try {
          const cached = await readMetadataCache<T>(this, cacheScope);
          throwIfAborted(config.signal);
          if (cached) {
            logger.debug(
              `[MetadataStore] ${logName} loaded from cache: ${cacheLanguage}-${cacheKey}`
            );
            if (!isCurrentRequestContext()) {
              perfSource = 'skipped';
              endPerf({ cached: true, stale: true });
              return;
            }
            const localized = await localizeMetadata(this, cached, requestLanguage, config.signal);
            if (!isCurrentRequestContext()) return;
            processData(localized);
            if (loadingKey) this.$patch({ [loadingKey]: false });
            perfSource = 'cache';
            endPerf({ cached: true });
            return;
          }
        } catch (cacheErr) {
          throwIfAborted(config.signal);
          logger.warn(
            `[MetadataStore] ${logName} cache read failed, falling back to server:`,
            cacheErr
          );
        }
      }
      throwIfAborted(config.signal);
      // Step 2: Set loading state if tracking loading
      if (loadingKey) {
        this.$patch({ [loadingKey]: true });
      }
      try {
        // Step 3: Fetch from server API
        logger.debug(
          `[MetadataStore] Fetching ${logName} from server: ${cacheLanguage}-${cacheKey}`
        );
        const effectiveQueryParams = forceRefresh
          ? { ...queryParams, cacheBust: '1' }
          : queryParams;
        const canWrite = claimMetadataCacheWrite(this, `${cacheType}/${cacheKey}/${cacheLanguage}`);
        const { neutral: response, localized: localizedResponse } = await fetchLocalizedMetadata(
          this,
          {
            load: (fresh) =>
              fetchMetadataForCache<T>(
                this,
                cacheType,
                endpoint,
                {
                  signal: config.signal,
                  query: fresh ? { ...effectiveQueryParams, cacheBust: '1' } : effectiveQueryParams,
                },
                isCurrentRequestContext
              ),
            language: requestLanguage,
            signal: config.signal,
          }
        );
        throwIfAborted(config.signal);
        if (isFetchError(response)) {
          // Log full response for debugging
          logger.debug(`[MetadataStore] ${logName} error response:`, response);
          throw new Error(`API error: ${metadataErrorMessage(response.error)}`);
        }
        if (!isFetchSuccess<T>(response) || !isFetchSuccess<T>(localizedResponse)) {
          // Log full response for debugging
          logger.debug(`[MetadataStore] ${logName} unexpected response shape:`, response);
          const keys = response && typeof response === 'object' ? Object.keys(response) : [];
          throw new Error(`Invalid response: expected { data: T }, got keys: [${keys.join(', ')}]`);
        }
        if (!isCurrentRequestContext()) {
          perfSource = 'skipped';
          endPerf({ stale: true });
          return;
        }
        processData(localizedResponse.data, response);
        // Step 4: Store in IndexedDB for future visits
        const writeKey = metadataWriteKey(this, cacheScope, response);
        if (writeKey !== null && canWrite()) {
          setCachedData(
            cacheType,
            writeKey,
            cacheLanguage,
            response.data,
            cacheTTL,
            canWrite
          ).catch((err) => logger.error(`[MetadataStore] Error caching ${logName} data:`, err));
        }
      } catch (err) {
        throwIfAborted(config.signal);
        logger.error(`[MetadataStore] Error fetching ${logName} data:`, err);
        if (errorKey && isCurrentRequestContext()) {
          this.$patch({ [errorKey]: err as Error });
        }
        const isCurrent = isCurrentRequestContext();
        if (onEmpty && isCurrent && !(err instanceof MissingGameDataStringError)) {
          onEmpty();
        }
        hadError = true;
        if (throwOnError && isCurrent) {
          throw err;
        }
      } finally {
        if (loadingKey && isCurrentRequestContext(true)) {
          this.$patch({ [loadingKey]: false });
        }
        endPerf({ error: hadError });
      }
    },
    /**
     * Get the current API game mode string
     */
    getApiGameMode(): string {
      return (
        API_GAME_MODES[this.currentGameMode as keyof typeof API_GAME_MODES] ||
        API_GAME_MODES[GAME_MODES.PVP]
      );
    },
    /**
     * Check if the server has purged cache and clear local cache if needed.
     */
    checkCachePurge(): Promise<void> {
      const promises = getPromiseStore(this);
      promises.cachePurgePromise ??= this._checkCachePurge().finally(() => {
        promises.cachePurgePromise = null;
      });
      return promises.cachePurgePromise;
    },
    async _checkCachePurge(): Promise<void> {
      if (typeof window === 'undefined') return;
      const now = Date.now();
      if (now - lastPurgeCheckTime(this.lastCachePurgeCheckAt) < CACHE_PURGE_CHECK_TTL_MS) return;
      this.lastCachePurgeCheckAt = now;
      const timeoutMs = CACHE_PURGE_CHECK_TIMEOUT_MS;
      const controller = new AbortController();
      let timeoutId: number | undefined;
      try {
        // The purge budget covers the request, not a browser security check.
        await ensureTarkovAccess();
        timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
        const response = await tarkovApiFetch<FetchResponse<{ lastPurgeAt: string | null }>>(
          '/api/tarkov/cache-meta',
          { signal: controller.signal }
        );
        if (!isFetchSuccess(response)) return;
        writePurgeStorage(CACHE_PURGE_CHECK_STORAGE_KEY, String(now));
        const lastPurgeAt = response.data?.lastPurgeAt;
        if (lastPurgeAt) await updateObservedPurge(lastPurgeAt, this);
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') {
          logger.warn(`[MetadataStore] Cache purge check timed out after ${timeoutMs}ms.`, error);
          return;
        }
        logger.warn('[MetadataStore] Failed to check cache purge status:', error);
      } finally {
        window.clearTimeout(timeoutId);
      }
    },
    /** Keep cached first paint while checking the catalog once per owned session scope. */
    scheduleCachedEditionsRevalidation(isOwner: () => boolean, signal?: AbortSignal) {
      const promises = getPromiseStore(this);
      if (hasFreshNeutralEditions(this, this.getApiGameMode())) return;
      const requestVersion = promises.editionsRequestVersion;
      void queueIdleTask(
        () => {
          if (
            !isOwner() ||
            promises.editionsRequestVersion !== requestVersion ||
            hasFreshNeutralEditions(this, this.getApiGameMode())
          )
            return;
          return this.fetchEditionsData(false, { revalidate: true, signal, isOwner });
        },
        { timeout: 3500, minTime: 8, priority: 'normal' }
      ).catch((error) => {
        if (!signal?.aborted)
          logger.warn('[MetadataStore] Cached catalog revalidation failed:', error);
      });
    },
    /**
     * Fetch all metadata from the API
     * @param forceRefresh - If true, bypass cache and fetch fresh data
     * @param options.deferHeavy - If true, defer heavy fetches to idle time
     * @param options.cachedData - Pre-loaded cache data to avoid redundant fetches
     */
    async fetchAllData(
      forceRefresh = false,
      options: {
        deferHeavy?: boolean;
        cachedData?: CriticalCacheData | null;
        isOwner?: () => boolean;
        signal?: AbortSignal;
        prefetchItems?: boolean;
        prioritizeTaskObjectives?: boolean;
      } = {}
    ) {
      throwIfAborted(options.signal);
      invalidateGameDataStrings(this, forceRefresh);
      const requestScope = `${this.getApiGameMode()}-${this.languageCode}`;
      const isCurrent = () =>
        !options.signal?.aborted &&
        `${this.getApiGameMode()}-${this.languageCode}` === requestScope &&
        (options.isOwner?.() ?? true);
      const { deferHeavy = false, cachedData = null } = options;
      const perfTimer = perfStart('[Metadata] fetchAllData', { forceRefresh, deferHeavy });
      // Run cleanup once per session
      if (typeof window !== 'undefined') {
        cleanupExpiredCache().catch((err) =>
          logger.error('[MetadataStore] Error during cache cleanup:', err)
        );
      }
      const promiseStore = getPromiseStore(this);
      const taskCoreRefreshId = beginTaskCoreRefresh(this);
      let hideoutPromise: Promise<void> = Promise.resolve();
      let prestigePromise: Promise<void> = Promise.resolve();
      let editionsPromise: Promise<void> = Promise.resolve();
      let tasksCorePromise: Promise<void>;
      let loadItemsLite = () => this.fetchItemsLiteData(forceRefresh, options.signal);
      try {
        await this.checkCachePurge().catch((err) =>
          logger.warn('[MetadataStore] Cache purge check failed:', err)
        );
        throwIfAborted(options.signal);
        if (!isCurrent()) return;
        const cacheApplied =
          !forceRefresh && cachedData !== null && this.applyCriticalCachedData(cachedData);
        prefetchStartupStrings(this, cacheApplied, options.prioritizeTaskObjectives);
        await this.fetchBootstrapData(forceRefresh, options.signal);
        throwIfAborted(options.signal);
        if (!isCurrent()) return;
        if (cacheApplied) {
          hideoutPromise = Promise.resolve();
          tasksCorePromise = Promise.resolve();
          void this.revalidateCachedTaskAliases(
            cachedData.tasksCore.taskIdAliases,
            options.signal,
            isCurrent
          );
          this.scheduleCachedEditionsRevalidation(isCurrent, options.signal);
        } else {
          hideoutPromise = this.fetchHideoutData(forceRefresh, options.signal);
          void hideoutPromise.catch(() => {});
          if (deferHeavy) {
            queueIdleTask(
              () =>
                isCurrent()
                  ? this.fetchPrestigeData(forceRefresh, options.signal).catch((err) =>
                      options.signal?.aborted
                        ? undefined
                        : logger.error(
                            '[MetadataStore] Error fetching deferred prestige data:',
                            err
                          )
                    )
                  : undefined,
              { timeout: 3000, minTime: 8, priority: 'normal' }
            );
            const editionsRequestVersion = promiseStore.editionsRequestVersion;
            queueIdleTask(
              () => {
                if (!isCurrent() || promiseStore.editionsRequestVersion !== editionsRequestVersion)
                  return;
                return this.fetchEditionsData(forceRefresh, { signal: options.signal }).catch(
                  (err) =>
                    options.signal?.aborted
                      ? undefined
                      : logger.error('[MetadataStore] Error fetching deferred editions data:', err)
                );
              },
              { timeout: 3500, minTime: 8, priority: 'normal' }
            );
          } else {
            prestigePromise = this.fetchPrestigeData(forceRefresh, options.signal);
            editionsPromise = this.fetchEditionsData(forceRefresh, { signal: options.signal });
            void prestigePromise.catch(() => {});
            void editionsPromise.catch(() => {});
          }
          tasksCorePromise = this.fetchTasksCoreData(forceRefresh, options.signal, isCurrent);
          loadItemsLite = prepareStartupItems(this, tasksCorePromise, {
            prefetchItems: options.prefetchItems,
            forceRefresh,
            signal: options.signal,
          });
        }
        await tasksCorePromise;
      } catch (error) {
        await Promise.allSettled([hideoutPromise, prestigePromise, editionsPromise]);
        throw error;
      } finally {
        finishTaskCoreRefresh(this, taskCoreRefreshId);
      }
      throwIfAborted(options.signal);
      if (!isCurrent()) return;
      // Fetch critical data directly (not deferred) - needed for UI to render
      const itemsLitePromise = loadItemsLite();
      void itemsLitePromise.catch(() => {});
      let taskObjectivesPromise: Promise<void> = Promise.resolve();
      const deferTaskHydration = this.tasks.length > 0 && deferHeavy;
      if (deferTaskHydration) {
        scheduleStartupTaskObjectives(
          () =>
            isCurrent()
              ? this.fetchTaskObjectivesData(forceRefresh, options.signal).catch((err) =>
                  options.signal?.aborted
                    ? undefined
                    : logger.error(
                        '[MetadataStore] Error fetching deferred task objectives data:',
                        err
                      )
                )
              : undefined,
          options.prioritizeTaskObjectives
        );
      } else {
        taskObjectivesPromise = this.fetchTaskObjectivesData(forceRefresh, options.signal);
        void taskObjectivesPromise.catch(() => {});
      }
      // Only defer non-critical task rewards
      if (deferTaskHydration) {
        const rewardsRequestVersion = promiseStore.taskRewardsRequestVersion;
        queueIdleTask(
          () => {
            if (!isCurrent() || promiseStore.taskRewardsRequestVersion !== rewardsRequestVersion)
              return;
            return this.fetchTaskRewardsData(forceRefresh, options.signal).catch((err) =>
              options.signal?.aborted
                ? undefined
                : logger.error('[MetadataStore] Error fetching deferred data:', err)
            );
          },
          { timeout: 4000, minTime: 8, priority: 'normal' }
        );
      } else if (this.tasks.length) {
        try {
          await this.fetchTaskRewardsData(forceRefresh, options.signal);
        } catch (error) {
          await Promise.allSettled([
            hideoutPromise,
            itemsLitePromise,
            taskObjectivesPromise,
            prestigePromise,
            editionsPromise,
          ]);
          throw error;
        }
      }
      // Full items are heavy; load on-demand via ensureItemsFullLoaded.
      await Promise.all([hideoutPromise, itemsLitePromise, taskObjectivesPromise]);
      await Promise.all([prestigePromise, editionsPromise]);
      throwIfAborted(options.signal);
      if (!isCurrent()) return;
      if (!this.initialized && hasRenderableCriticalMetadata(this)) {
        this.initialized = true;
        this.initializationFailed = false;
      }
      this.assertCriticalMetadataReady();
      perfEnd(perfTimer, {
        tasks: this.tasks.length,
        items: this.items.length,
        hideoutStations: this.hideoutStations.length,
      });
    },
    /**
     * Fetch minimal bootstrap data (player levels) to enable early UI rendering
     */
    async fetchBootstrapData(forceRefresh = false, signal?: AbortSignal) {
      const requestGameMode = this.getApiGameMode();
      await this.fetchWithCache<TarkovBootstrapQueryResult>({
        cacheType: 'bootstrap' as CacheType,
        cacheKey: `${BOOTSTRAP_CACHE_VERSION}-${requestGameMode}`,
        cacheLanguage: ENGLISH_LANGUAGE_CODE,
        endpoint: '/api/tarkov/bootstrap',
        queryParams: { gameMode: requestGameMode },
        cacheTTL: CACHE_CONFIG.DEFAULT_TTL,
        processData: (data) => this.processBootstrapData(data),
        logName: 'Bootstrap',
        forceRefresh,
        signal,
        promiseKey: 'bootstrapPromise',
        promiseRequestKey: requestGameMode,
      });
    },
    /**
     * Fetch core tasks, maps, and traders data (no objectives/rewards)
     */
    async fetchTasksCoreData(forceRefresh = false, signal?: AbortSignal, isOwner?: () => boolean) {
      const requestLanguage = this.languageCode;
      const requestGameMode = this.getApiGameMode();
      const requestKey = `${requestLanguage}-${requestGameMode}`;
      await this.fetchWithCache<TarkovTasksCoreQueryResult>({
        cacheType: 'tasks-core' as CacheType,
        cacheKey: taskCoreCacheKey(requestGameMode),
        cacheLanguage: ENGLISH_LANGUAGE_CODE,
        endpoint: '/api/tarkov/tasks-core',
        queryParams: { gameMode: requestGameMode },
        cacheTTL: CACHE_CONFIG.DEFAULT_TTL,
        loadingKey: 'loading',
        errorKey: 'error',
        processData: (data, response) => {
          this.processTasksCoreData(data, isLiveTaskCatalog(response));
          if (!response) void this.revalidateCachedTaskAliases(data.taskIdAliases, signal, isOwner);
        },
        onEmpty: () => this.resetTasksData(),
        logName: 'Task core',
        forceRefresh,
        signal,
        promiseKey: 'tasksCorePromise',
        promiseRequestKey: requestKey,
        throwOnError: true,
      });
    },
    /** IndexedDB can trigger a check, but only a live task catalog establishes aliases. */
    async revalidateCachedTaskAliases(
      cached: TaskIdAliases | undefined,
      signal?: AbortSignal,
      isOwner?: () => boolean
    ) {
      const previousAliases = this.taskIdAliases;
      if (!cachedTaskAliasesNeedVerification(cached, previousAliases)) return;
      const gameMode = this.getApiGameMode();
      const revision = this.tasksCoreRevision;
      const purgeGeneration = this.getCachePurgeGeneration();
      const isCurrent = () =>
        [
          !signal?.aborted,
          isOwner?.() !== false,
          this.taskIdAliases === previousAliases,
          this.getApiGameMode() === gameMode,
          this.tasksCoreRevision === revision,
          this.getCachePurgeGeneration() === purgeGeneration,
        ].every(Boolean);
      try {
        const response = await this.fetchCatalogResponse<TarkovTasksCoreQueryResult>({
          cacheType: 'tasks-core',
          endpoint: '/api/tarkov/tasks-core',
          query: { gameMode },
          signal,
          isCurrent,
        });
        if (!isCurrent() || !isFetchSuccess<TarkovTasksCoreQueryResult>(response)) return;
        this.taskIdAliases = readCatalogTaskIdAliases(
          previousAliases,
          response.data.taskIdAliases,
          isLiveTaskCatalog(response)
        );
      } catch (error) {
        if (isCurrent())
          logger.warn('[MetadataStore] Failed to verify cached task aliases:', error);
      }
    },
    async loadTaskIdAliases(): Promise<TaskIdAliases | null> {
      if (this.taskIdAliases === undefined) await this.fetchTasksCoreData(true);
      if (this.taskIdAliases === undefined) throw new Error('Task identity catalog is unavailable');
      return this.taskIdAliases;
    },
    async fetchMapSpawnsData(forceRefresh = false, signal?: AbortSignal) {
      throwIfAborted(signal);
      if (this.mapSpawnsLoaded && !forceRefresh) return;
      const requestLanguage = this.languageCode;
      const requestGameMode = this.getApiGameMode();
      const requestKey = `${requestLanguage}-${requestGameMode}`;
      await this.fetchWithCache<TarkovMapSpawnsQueryResult>({
        cacheType: 'map-spawns' as CacheType,
        cacheKey: `${MAP_SPAWNS_CACHE_VERSION}-${requestGameMode}`,
        cacheLanguage: ENGLISH_LANGUAGE_CODE,
        endpoint: '/api/tarkov/map-spawns',
        queryParams: { gameMode: requestGameMode },
        cacheTTL: CACHE_CONFIG.DEFAULT_TTL,
        loadingKey: 'mapSpawnsLoading',
        errorKey: 'mapSpawnsError',
        processData: (data) => this.mergeMapSpawns(data),
        logName: 'Map spawns',
        forceRefresh,
        signal,
        promiseKey: 'mapSpawnsPromise',
        promiseRequestKey: requestKey,
      });
    },
    /**
     * Fetch task objectives and fail conditions data
     */
    async fetchTaskObjectivesData(forceRefresh = false, signal?: AbortSignal): Promise<void> {
      throwIfAborted(signal);
      const promises = getPromiseStore(this);
      if (promises.cachePurgePromise) {
        await promises.cachePurgePromise;
        throwIfAborted(signal);
      }
      const requestLanguage = this.languageCode;
      const requestGameMode = this.getApiGameMode();
      const cacheKey = objectiveCatalogCacheKey(this, requestGameMode);
      const requestKey = `${requestLanguage}-${cacheKey}`;
      const isHydrated =
        this.tasksObjectivesHydrated && promises.taskObjectiveHydrationScope === requestKey;
      if (isHydrated && !forceRefresh) {
        this.fetchObjectiveModeCountDifferences(false, signal).catch((err) =>
          signal?.aborted
            ? undefined
            : logger.warn(
                '[MetadataStore] Failed to refresh objective mode count differences:',
                err
              )
        );
        return;
      }
      await this.fetchWithCache<TarkovTaskObjectivesQueryResult>({
        cacheType: 'tasks-objectives' as CacheType,
        cacheKey,
        cacheLanguage: ENGLISH_LANGUAGE_CODE,
        endpoint: '/api/tarkov/tasks-objectives',
        queryParams: {
          gameMode: requestGameMode,
          version: TASK_OBJECTIVES_CACHE_VERSION,
        },
        cacheTTL: CACHE_CONFIG.DEFAULT_TTL,
        loadingKey: 'tasksObjectivesPending',
        errorKey: 'tasksObjectivesError',
        processData: (data, response) => {
          const currentKey = objectiveCatalogCacheKey(this, requestGameMode);
          if (!response && cacheKey !== currentKey) return;
          if (response && !hasCurrentObjectiveOverlay(this, response)) return;
          promises.taskObjectiveHydrationScope = `${requestLanguage}-${currentKey}`;
          this.mergeTaskObjectives(data.tasks, {
            rebuildDerivedData: false,
            repairFailedTaskStates: false,
          });
          this.hydrateTaskItems({ rebuildDerivedData: false });
          this.rebuildTaskDerivedData();
          repairMetadataFailedTaskStates();
          this.fetchObjectiveModeCountDifferences(forceRefresh, signal).catch((err) =>
            signal?.aborted
              ? undefined
              : logger.warn(
                  '[MetadataStore] Failed to fetch objective mode count differences:',
                  err
                )
          );
        },
        logName: 'Task objectives',
        forceRefresh,
        signal,
        promiseKey: 'taskObjectivesPromise',
        promiseRequestKey: requestKey,
      });
    },
    async fetchObjectiveModeCountDifferences(forceRefresh = false, signal?: AbortSignal) {
      throwIfAborted(signal);
      const isSeasonalMode = this.getApiGameMode() === API_GAME_MODES[GAME_MODES.SEASONAL];
      if (this.tasks.length > 0 && isSeasonalMode) {
        this.objectiveModeCountDifferences = markRaw({});
        this.objectiveModeCountDifferencesHydrated = true;
        return;
      }
      return this.fetchPersistentObjectiveModeCountDifferences(forceRefresh, signal);
    },
    async fetchPersistentObjectiveModeCountDifferences(forceRefresh = false, signal?: AbortSignal) {
      throwIfAborted(signal);
      const promiseStore = getPromiseStore(this);
      const existingPromise = promiseStore.objectiveModeCountDifferencesPromise;
      if (
        existingPromise &&
        !forceRefresh &&
        requestSignals.get(existingPromise) === signal &&
        !signal?.aborted
      ) {
        return existingPromise;
      }
      const promise = (async () => {
        if (!this.tasks.length) {
          this.objectiveModeCountDifferences = markRaw({});
          this.objectiveModeCountDifferencesHydrated = false;
          return;
        }
        if (this.objectiveModeCountDifferencesHydrated && !forceRefresh) {
          return;
        }
        const requestApiMode = this.getApiGameMode();
        const requestEpoch = promiseStore.taskCatalogEpoch;
        const requestPurgeTime = observedObjectivePurgeTime(this);
        const otherApiMode =
          requestApiMode === API_GAME_MODES[GAME_MODES.PVE]
            ? API_GAME_MODES[GAME_MODES.PVP]
            : API_GAME_MODES[GAME_MODES.PVE];
        // A catalog or purge generation change invalidates counts. Rewards and item
        // hydration can replace the task array without changing its counts.
        const isStale = () =>
          this.getApiGameMode() !== requestApiMode ||
          promiseStore.taskCatalogEpoch !== requestEpoch ||
          observedObjectivePurgeTime(this) !== requestPurgeTime;
        try {
          const otherCounts = await this.loadModeObjectiveCounts(
            otherApiMode,
            forceRefresh,
            signal
          );
          throwIfAborted(signal);
          if (isStale()) return 'stale' as const;
          const currentCounts = this.buildObjectiveCountMap(this.tasks);
          const differences: Record<string, { pvp: number; pve: number }> = {};
          currentCounts.forEach((currentModeCount, objectiveId) => {
            const otherModeCount = otherCounts[objectiveId];
            if (typeof otherModeCount !== 'number' || currentModeCount === otherModeCount) {
              return;
            }
            const pvpCount =
              requestApiMode === API_GAME_MODES[GAME_MODES.PVP] ? currentModeCount : otherModeCount;
            const pveCount =
              requestApiMode === API_GAME_MODES[GAME_MODES.PVE] ? currentModeCount : otherModeCount;
            differences[objectiveId] = { pvp: pvpCount, pve: pveCount };
          });
          this.objectiveModeCountDifferences = markRaw(differences);
          this.objectiveModeCountDifferencesHydrated = true;
        } catch (err) {
          throwIfAborted(signal);
          if (isStale()) return 'stale' as const;
          this.objectiveModeCountDifferences = markRaw({});
          this.objectiveModeCountDifferencesHydrated = false;
          logger.warn('[MetadataStore] Error building objective mode count differences:', err);
        }
      })();
      if (signal) requestSignals.set(promise, signal);
      promiseStore.objectiveModeCountDifferencesPromise = promise;
      try {
        return await promise;
      } finally {
        if (promiseStore.objectiveModeCountDifferencesPromise === promise) {
          promiseStore.objectiveModeCountDifferencesPromise = null;
        }
      }
    },
    /**
     * Objective counts for one API game mode, keyed by objective ID. Counts do not depend on
     * language, so this always requests English and shares one entry across every locale:
     * in memory for the session, then IndexedDB, then the network.
     */
    loadModeObjectiveCounts(
      apiGameMode: string,
      forceRefresh = false,
      signal?: AbortSignal
    ): Promise<Record<string, number>> {
      const memo = getPromiseStore(this).modeObjectiveCounts;
      const cacheKey = objectiveCatalogCacheKey(this, `counts-${apiGameMode}`);
      const existing = memo.get(cacheKey);
      if (existing && !forceRefresh && requestSignals.get(existing) === signal && !signal?.aborted)
        return existing;
      const promise = (async () => {
        if (!forceRefresh && typeof window !== 'undefined') {
          const cached = await getCachedData<Record<string, number>>(
            'tasks-objectives' as CacheType,
            cacheKey,
            ENGLISH_LANGUAGE_CODE
          ).catch(() => null);
          throwIfAborted(signal);
          if (cached) return cached;
        }
        const response = await fetchTarkovCatalog<FetchResponse<TarkovTaskObjectivesQueryResult>>(
          '/api/tarkov/tasks-objectives',
          {
            signal,
            query: {
              gameMode: apiGameMode,
              version: TASK_OBJECTIVES_CACHE_VERSION,
              view: 'counts',
            },
          },
          observedObjectivePurgeTime(this)
        );
        if (isFetchError(response)) {
          const errorMessage =
            typeof response.error === 'string' ? response.error : JSON.stringify(response.error);
          throw new Error(`API error: ${errorMessage}`);
        }
        if (!isFetchSuccess<TarkovTaskObjectivesQueryResult>(response)) {
          throw new Error('Invalid response: expected { data }');
        }
        throwIfAborted(signal);
        assertCurrentObjectiveCounts(this, response);
        const modeTasks = (response.data.tasks || []).map((task) => ({
          id: task.id,
          objectives: normalizeTaskObjectives<TaskObjective>(task.objectives),
        }));
        const deduped = this.dedupeObjectiveIds(modeTasks as Task[]).tasks;
        const counts = Object.fromEntries(this.buildObjectiveCountMap(deduped));
        if (typeof window !== 'undefined') {
          setCachedData(
            'tasks-objectives' as CacheType,
            cacheKey,
            ENGLISH_LANGUAGE_CODE,
            counts,
            CACHE_CONFIG.DEFAULT_TTL
          ).catch((err) => logger.warn('[MetadataStore] Error caching objective counts:', err));
        }
        return counts;
      })();
      if (signal) requestSignals.set(promise, signal);
      memo.set(cacheKey, promise);
      // A failed load must not pin the rejection for the rest of the session.
      promise.catch(() => {
        if (memo.get(cacheKey) === promise) memo.delete(cacheKey);
      });
      return promise;
    },
    /**
     * Fetch task rewards data
     */
    async fetchTaskRewardsData(forceRefresh = false, signal?: AbortSignal) {
      getPromiseStore(this).taskRewardsRequestVersion += 1;
      const requestLanguage = this.languageCode;
      const requestGameMode = this.getApiGameMode();
      const requestKey = `${requestLanguage}-${requestGameMode}`;
      await this.fetchWithCache<TarkovTaskRewardsQueryResult>({
        cacheType: 'tasks-rewards' as CacheType,
        cacheKey: `${TASK_REWARDS_CACHE_VERSION}-${requestGameMode}`,
        cacheLanguage: ENGLISH_LANGUAGE_CODE,
        endpoint: '/api/tarkov/tasks-rewards',
        queryParams: { gameMode: requestGameMode },
        cacheTTL: CACHE_CONFIG.DEFAULT_TTL,
        processData: (data) => {
          this.mergeTaskRewards(data.tasks, { rebuildDerivedData: false });
          this.hydrateTaskItems();
          this.tasksRewardsHydrated = true;
          this.tasksRewardsGameMode = gameModeForApiMode(requestGameMode);
        },
        logName: 'Task rewards',
        forceRefresh,
        signal,
        promiseKey: 'taskRewardsPromise',
        promiseRequestKey: requestKey,
      });
    },
    /**
     * Fetch hideout data
     */
    async fetchHideoutData(forceRefresh = false, signal?: AbortSignal) {
      const requestLanguage = this.languageCode;
      const requestGameMode = this.getApiGameMode();
      const requestKey = `${requestLanguage}-${requestGameMode}`;
      await this.fetchWithCache<TarkovHideoutQueryResult>({
        cacheType: 'hideout' as CacheType,
        cacheKey: `${HIDEOUT_CACHE_VERSION}-${requestGameMode}`,
        cacheLanguage: ENGLISH_LANGUAGE_CODE,
        endpoint: '/api/tarkov/hideout',
        queryParams: { gameMode: requestGameMode },
        cacheTTL: HIDEOUT_CACHE_TTL_MS,
        loadingKey: 'hideoutLoading',
        errorKey: 'hideoutError',
        processData: (data) => {
          this.processHideoutData(data);
          this.hydrateHideoutItems();
        },
        onEmpty: () => this.resetHideoutData(),
        logName: 'Hideout',
        forceRefresh,
        signal,
        promiseKey: 'hideoutPromise',
        promiseRequestKey: requestKey,
        throwOnError: true,
      });
    },
    /**
     * Fetch lightweight items data for early UI hydration
     */
    async fetchItemsLiteData(forceRefresh = false, signal?: AbortSignal) {
      throwIfAborted(signal);
      const requestLanguage = this.languageCode;
      const requestGameMode = this.getApiGameMode();
      const requestKey = `${requestLanguage}-${requestGameMode}`;
      const hasItemsInScope = () =>
        this.itemsLanguage === requestLanguage && this.itemsGameMode === requestGameMode;
      const keepFullItems = () => !forceRefresh && this.itemsFullLoaded && hasItemsInScope();
      if (!forceRefresh && hasItemsInScope() && (this.itemsFullLoaded || this.items.length > 0))
        return;
      await this.fetchWithCache<TarkovItemsQueryResult>({
        cacheType: 'items-lite' as CacheType,
        cacheKey: `${ITEMS_CACHE_VERSION}-${requestGameMode}`,
        cacheLanguage: ENGLISH_LANGUAGE_CODE,
        endpoint: '/api/tarkov/items-lite',
        queryParams: { gameMode: requestGameMode },
        cacheTTL: CACHE_CONFIG.MAX_TTL,
        loadingKey: 'itemsLoading',
        errorKey: 'itemsError',
        // A full catalog may finish after this lite request starts.
        canApply: () => !keepFullItems(),
        processData: (data) => {
          if (this.languageCode !== requestLanguage || this.getApiGameMode() !== requestGameMode) {
            return;
          }
          this.items = markRaw(data.items || []);
          this.rebuildItemsIndex();
          this.itemsLanguage = requestLanguage;
          this.itemsGameMode = requestGameMode;
          this.itemsFullLoaded = false;
          this.hydrateTaskItems();
          this.hydrateHideoutItems();
          this.hydratePrestigeItems();
        },
        onEmpty: () => {
          if (this.languageCode !== requestLanguage || this.getApiGameMode() !== requestGameMode) {
            return;
          }
          this.items = markRaw([]);
          this.itemsById = markRaw(new Map<string, TarkovItem>());
          this.itemsLanguage = requestLanguage;
          this.itemsGameMode = requestGameMode;
          this.itemsFullLoaded = false;
        },
        logName: 'Items (lite)',
        forceRefresh,
        signal,
        promiseKey: 'itemsLitePromise',
        promiseRequestKey: requestKey,
      });
    },
    /**
     * Fetch full items data for the active language and game mode
     */
    async fetchItemsFullData(forceRefresh = false, signal?: AbortSignal) {
      throwIfAborted(signal);
      const requestLanguage = this.languageCode;
      const requestGameMode = this.getApiGameMode();
      const requestKey = `${requestLanguage}-${requestGameMode}`;
      if (
        this.itemsFullLoaded &&
        this.itemsLanguage === requestLanguage &&
        this.itemsGameMode === requestGameMode &&
        !forceRefresh
      )
        return;
      await this.fetchWithCache<TarkovItemsQueryResult>({
        cacheType: 'items' as CacheType,
        cacheKey: `${ITEMS_CACHE_VERSION}-${requestGameMode}`,
        cacheLanguage: ENGLISH_LANGUAGE_CODE,
        endpoint: '/api/tarkov/items',
        queryParams: { gameMode: requestGameMode },
        cacheTTL: CACHE_CONFIG.MAX_TTL,
        loadingKey: 'itemsLoading',
        errorKey: 'itemsError',
        processData: (data) => {
          if (this.languageCode !== requestLanguage || this.getApiGameMode() !== requestGameMode) {
            return;
          }
          this.items = markRaw(data.items || []);
          this.rebuildItemsIndex();
          this.itemsLanguage = requestLanguage;
          this.itemsGameMode = requestGameMode;
          this.itemsFullLoaded = true;
          this.hydrateTaskItems();
          this.hydrateHideoutItems();
          this.hydratePrestigeItems();
        },
        onEmpty: () => {
          if (this.languageCode !== requestLanguage || this.getApiGameMode() !== requestGameMode) {
            return;
          }
          this.items = markRaw([]);
          this.itemsById = markRaw(new Map<string, TarkovItem>());
          this.itemsLanguage = requestLanguage;
          this.itemsGameMode = requestGameMode;
          this.itemsFullLoaded = false;
        },
        logName: 'Items (full)',
        forceRefresh,
        signal,
        promiseKey: 'itemsFullPromise',
        promiseRequestKey: requestKey,
      });
    },
    /**
     * Ensure full items data is loaded (safe to call multiple times)
     */
    async ensureItemsFullLoaded(
      forceRefresh = false,
      options: { timeout?: number; minTime?: number; priority?: 'normal' | 'high' } = {}
    ) {
      const apiGameMode = this.getApiGameMode();
      if (
        this.itemsFullLoaded &&
        this.itemsLanguage === this.languageCode &&
        this.itemsGameMode === apiGameMode &&
        !forceRefresh
      )
        return;
      const { timeout = 800, minTime = 8, priority = 'high' } = options;
      return queueIdleTask(() => this.fetchItemsFullData(forceRefresh), {
        timeout,
        minTime,
        priority,
      });
    },
    /**
     * Fetch prestige data for the current language and game mode
     */
    async fetchPrestigeData(forceRefresh = false, signal?: AbortSignal) {
      const requestLanguage = this.languageCode;
      const requestMode = this.getApiGameMode();
      await this.fetchWithCache<TarkovPrestigeQueryResult>({
        cacheType: 'prestige' as CacheType,
        cacheKey: `${PRESTIGE_CACHE_VERSION}-${this.getApiGameMode()}`,
        cacheLanguage: ENGLISH_LANGUAGE_CODE,
        endpoint: '/api/tarkov/prestige',
        queryParams: { gameMode: requestMode },
        cacheTTL: CACHE_CONFIG.MAX_TTL,
        loadingKey: 'prestigeLoading',
        errorKey: 'prestigeError',
        processData: (data) => {
          if (requestMode !== this.getApiGameMode() || requestLanguage !== this.languageCode)
            return;
          this.prestigeLevels = markRaw(data.prestige || []);
          this.hydratePrestigeItems();
        },
        onEmpty: () => {
          if (requestMode !== this.getApiGameMode() || requestLanguage !== this.languageCode)
            return;
          this.prestigeLevels = markRaw([]);
        },
        logName: 'Prestige',
        forceRefresh,
        signal,
        promiseKey: 'prestigePromise',
        promiseRequestKey: `${requestMode}-${requestLanguage}`,
      });
    },
    /** Join or reuse the current mode/language catalog for task readiness. */
    async ensureEditionsData() {
      const promises = getPromiseStore(this);
      const scope = `${this.getApiGameMode()}-${this.languageCode}`;
      // Joining an eager request consumes deferred work; cached readiness still needs freshness.
      if (promises.editionsScope === scope && promises.editionsPromise) {
        promises.editionsRequestVersion += 1;
        return promises.editionsPromise;
      }
      // Readiness reuses settled failures too; explicit fetch/refresh retries them.
      if (promises.editionsSettledScope === scope) return;
      return this.fetchEditionsData();
    },
    /**
     * @param forceRefresh - Skip the browser cache and ask the server to bypass its caches.
     * @param options.revalidate - Skip the browser cache only (background freshness check).
     * @param options.isOwner - Fence background startup results to their initiating owner.
     */
    async fetchEditionsData(forceRefresh = false, options: EditionRequestOptions = {}) {
      throwIfAborted(options.signal);
      if (!isEditionRequestActive(options)) return;
      const skipBrowserCache = forceRefresh || options.revalidate === true;
      const promiseStore = getPromiseStore(this);
      const requestMode = this.getApiGameMode();
      const requestLanguage = this.languageCode;
      const scope = `${requestMode}-${requestLanguage}`;
      promiseStore.editionsRequestVersion += 1;
      const existingPromise = editionsPromiseForScope(promiseStore, scope);
      if (canJoinEditionRequest(existingPromise, forceRefresh, options)) {
        return existingPromise;
      }
      prepareEditionScope(this, promiseStore, scope);
      this.seasonalPerks = perksForMode(this.seasonalPerks, requestMode);
      // Register the promise before requests can settle or throw synchronously.
      const promise = Promise.resolve().then(async () => {
        const isCurrent = () =>
          isEditionRequestActive(options) &&
          promiseStore.editionsPromise === promise &&
          this.getApiGameMode() === requestMode &&
          this.languageCode === requestLanguage;
        const cacheGeneration = observedObjectivePurgeTime(this);
        const isCacheCurrent = () =>
          isCurrent() && cacheGeneration === observedObjectivePurgeTime(this);
        if (
          !skipBrowserCache &&
          (await this.reuseOrApplyCachedEditions(isCacheCurrent, requestMode, requestLanguage)) &&
          isCacheCurrent()
        ) {
          if (!isCurrent()) return;
          this.editionsError = null;
          // Revalidate once while the successfully checked catalog remains live in this scope.
          if (!hasFreshNeutralEditions(this, requestMode)) {
            void this.fetchEditionsData(false, { revalidate: true, signal: options.signal }).catch(
              (error) =>
                options.signal?.aborted
                  ? undefined
                  : logger.warn('[MetadataStore] Background editions revalidation failed:', error)
            );
          }
          return;
        }
        throwIfAborted(options.signal);
        if (!isCurrent()) return;
        this.editionsError = null;
        this.editionsLoading = true;
        liveEditionRequests.add(promise);
        const loaded = await loadCurrentProgressionCatalog(this, promiseStore, {
          forceRefresh,
          signal: options.signal,
          isCurrent,
          language: requestLanguage,
          mode: requestMode,
          scope,
        });
        // A successful live load is as fresh as a revalidation.
        if (loaded && loaded.isCurrent()) {
          freshNeutralEditionCatalogs(this).set(requestMode, {
            data: loaded.overlay,
            expires: Date.now() + HIDEOUT_CACHE_TTL_MS,
          });
          promiseStore.editionsRevalidatedScopes.add(scope);
        }
      });
      if (options.signal) requestSignals.set(promise, options.signal);
      if (options.isOwner) editionRequestOwners.set(promise, options.isOwner);
      if (skipBrowserCache) {
        freshNeutralEditionCatalogs(this).delete(requestMode);
        liveEditionRequests.add(promise);
      }
      promiseStore.editionsPromise = promise;
      try {
        await promise;
      } finally {
        if (promiseStore.editionsPromise === promise) {
          promiseStore.editionsSettledScope = !isEditionRequestActive(options)
            ? ''
            : settledEditionScope(scope, `${this.getApiGameMode()}-${this.languageCode}`);
          this.editionsLoading = false;
          promiseStore.editionsPromise = null;
        }
      }
    },
    async reuseOrApplyCachedEditions(
      isCurrent: () => boolean,
      mode: string,
      language: string
    ): Promise<boolean> {
      const scope = `${mode}-${language}`;
      // A stored copy can lag this live catalog; reuse only proven live data.
      if (this.hasRevalidatedCatalog(scope)) return true;
      // Every actual browser-cache adoption must earn its own successful live check.
      getPromiseStore(this).editionsRevalidatedScopes.delete(scope);
      return applyCachedEditionsOrIgnore(this, isCurrent, mode, language);
    },
    hasRevalidatedCatalog(scope: string): boolean {
      if (!hasFreshNeutralEditions(this, this.getApiGameMode())) return false;
      const promises = getPromiseStore(this);
      return (
        promises.editionsScope === scope &&
        promises.editionsSettledScope === scope &&
        promises.editionsRevalidatedScopes.has(scope) &&
        this.storyChaptersGameMode === gameModeForApiMode(this.getApiGameMode())
      );
    },
    applyCriticalCachedData(cachedData: CriticalCacheData): boolean {
      if ((cachedData.purgeGeneration ?? 0) !== this.getCachePurgeGeneration()) return false;
      const scope = `${this.getApiGameMode()}-${this.languageCode}`;
      if (cachedData.scope !== scope || !cachedData.editions.editions?.every(isGameEdition))
        return false;
      // A cache hydration owns these datasets just like a new network request.
      const promises = getPromiseStore(this);
      const preserveLiveCatalog = this.hasRevalidatedCatalog(scope);
      prepareEditionScope(this, promises, scope);
      // Persisting a refreshed catalog can lag or fail; cached hydration must not roll it back.
      if (!preserveLiveCatalog) promises.editionsRevalidatedScopes.delete(scope);
      const requestIds = getPromiseRequestIdStore(this);
      const requestKeys = getPromiseRequestKeyStore(this);
      for (const key of [
        'tasksCorePromise',
        'taskObjectivesPromise',
        'hideoutPromise',
        'prestigePromise',
      ] as const) {
        requestIds[key] = Symbol(key);
        requestKeys[key] = undefined;
        promises[key] = null;
      }
      promises.editionsPromise = null;
      promises.editionsRequestVersion += 1;
      promises.editionsScope = scope;
      promises.editionsSettledScope = scope;
      this.processTasksCoreData(cachedData.tasksCore);
      this.processHideoutData(cachedData.hideout);
      this.hydrateHideoutItems();
      this.prestigeLevels = markRaw(cachedData.prestige.prestige || []);
      this.hydratePrestigeItems();
      if (!preserveLiveCatalog) {
        applyProgressionCatalog(
          this,
          cachedProgressionView(this, this.getApiGameMode(), cachedData.editions),
          this.getApiGameMode()
        );
      } else {
        migrateMetadataStoryObjectiveIds();
      }
      this.error = null;
      this.hideoutError = null;
      this.prestigeError = null;
      this.editionsError = null;
      this.loading = false;
      this.hideoutLoading = false;
      this.prestigeLoading = false;
      this.editionsLoading = false;
      return true;
    },
    assertCriticalMetadataReady() {
      const missing: string[] = [];
      if (this.error || this.tasks.length === 0) {
        missing.push('tasks');
      }
      if (this.hideoutError || this.hideoutStations.length === 0) {
        missing.push('hideout');
      }
      if (missing.length > 0) {
        throw new Error(`[MetadataStore] Critical metadata unavailable: ${missing.join(', ')}`);
      }
    },
    /**
     * Process bootstrap data (player levels) for early UI rendering
     */
    processBootstrapData(data: TarkovBootstrapQueryResult) {
      const levels = data.playerLevels || [];
      this.playerLevels = markRaw(this.convertToCumulativeXP(levels));
    },
    /**
     * Process core task data without objectives/rewards
     */
    processTasksCoreData(data: TarkovTasksCoreQueryResult, verified = false) {
      this.taskIdAliases = readCatalogTaskIdAliases(
        this.taskIdAliases,
        data.taskIdAliases,
        verified
      );
      const perfTimer = perfStart('[Metadata] processTasksCoreData', {
        tasks: data.tasks?.length ?? 0,
        maps: data.maps?.length ?? 0,
        traders: data.traders?.length ?? 0,
      });
      this.tasksObjectivesPending = (data.tasks?.length ?? 0) > 0;
      this.tasksObjectivesError = null;
      this.tasksObjectivesHydrated = false;
      this.tasksRewardsHydrated = false;
      this.tasksRewardsGameMode = null;
      this.objectiveModeCountDifferences = markRaw({});
      this.objectiveModeCountDifferencesHydrated = false;
      getPromiseStore(this).taskCatalogEpoch += 1;
      this.processTasksData({
        tasks: data.tasks || [],
        maps: data.maps || [],
        traders: data.traders || [],
      });
      this.tasksCoreGameMode = gameModeForApiMode(this.getApiGameMode());
      this.tasksCoreRevision += 1;
      perfEnd(perfTimer, { tasks: this.tasks.length });
    },
    mergeMapSpawns(data: TarkovMapSpawnsQueryResult) {
      if (!this.maps.length) {
        this.mapSpawnsLoaded = false;
        return;
      }
      const spawnsByMapId = new Map(
        (data.maps || []).map((map) => [map.id, map.spawns || []] as const)
      );
      if (spawnsByMapId.size === 0) {
        this.mapSpawnsLoaded = true;
        return;
      }
      let changed = false;
      const mergedMaps = this.maps.map((map) => {
        const spawns = spawnsByMapId.get(map.id);
        if (!spawns) return map;
        changed = true;
        return { ...map, spawns };
      });
      if (changed) {
        this.maps = markRaw(mergedMaps);
      }
      this.mapSpawnsLoaded = true;
    },
    dedupeObjectiveIds(tasks: Task[]) {
      return dedupeTaskObjectiveIds(tasks);
    },
    buildObjectiveCountMap(tasks: Array<Pick<Task, 'id' | 'objectives'>>): Map<string, number> {
      const counts = new Map<string, number>();
      tasks.forEach((task) => {
        normalizeTaskObjectives<TaskObjective>(task.objectives).forEach((objective) => {
          if (!objective?.id || typeof objective.count !== 'number') return;
          counts.set(objective.id, objective.count);
          const dedupSuffix = `:${task.id}`;
          if (objective.id.endsWith(dedupSuffix)) {
            const baseObjectiveId = objective.id.slice(0, -dedupSuffix.length);
            if (baseObjectiveId && !counts.has(baseObjectiveId)) {
              counts.set(baseObjectiveId, objective.count);
            }
          }
        });
      });
      return counts;
    },
    /**
     * Merge objective payloads into existing tasks
     */
    mergeTaskObjectives(
      tasks: TarkovTaskObjectivesQueryResult['tasks'],
      options: { rebuildDerivedData?: boolean; repairFailedTaskStates?: boolean } = {}
    ) {
      const { rebuildDerivedData = true, repairFailedTaskStates = rebuildDerivedData } = options;
      const validUpdates = (tasks || []).filter(
        (task): task is NonNullable<TarkovTaskObjectivesQueryResult['tasks'][number]> =>
          Boolean(task?.id)
      );
      const updateMap = new Map(validUpdates.map((task) => [task.id, task]));
      const duplicateUpdates = validUpdates.length - updateMap.size;
      const perfTimer = perfStart('[Metadata] mergeTaskObjectives', {
        updates: updateMap.size,
        duplicateUpdates,
        existing: this.tasks.length,
      });
      if (updateMap.size === 0 || !this.tasks.length) {
        perfEnd(perfTimer, { skipped: true });
        return;
      }
      let changed = false;
      let matchedUpdates = 0;
      const merged = this.tasks.map((task) => {
        const update = updateMap.get(task.id);
        if (!update) return task;
        matchedUpdates += 1;
        changed = true;
        return {
          ...task,
          objectives:
            update.objectives !== undefined
              ? this.normalizeObjectiveItems(
                  normalizeTaskObjectives<TaskObjective>(update.objectives)
                )
              : task.objectives,
          failConditions:
            update.failConditions !== undefined
              ? this.normalizeObjectiveItems(
                  normalizeTaskObjectives<TaskObjective>(update.failConditions)
                )
              : task.failConditions,
        };
      });
      if (changed) {
        const deduped = this.dedupeObjectiveIds(merged);
        this.tasks = markRaw(deduped.tasks);
        this.tasksObjectivesHydrated = this.tasks.some(
          (task) => Array.isArray(task.objectives) && task.objectives.length > 0
        );
        if (deduped.duplicateObjectiveIds.size > 0) {
          migrateMetadataDuplicateObjectiveProgress(deduped.duplicateObjectiveIds);
        }
        repairMetadataCompletedTaskObjectives();
        if (rebuildDerivedData) {
          this.rebuildTaskDerivedData();
        }
        if (repairFailedTaskStates) {
          repairMetadataFailedTaskStates();
        }
      }
      perfEnd(perfTimer, {
        changed,
        tasks: this.tasks.length,
        objectivesHydrated: this.tasksObjectivesHydrated,
        matchedUpdates,
        unmatchedUpdates: Math.max(updateMap.size - matchedUpdates, 0),
        duplicateUpdates,
        rebuildDerivedData,
        repairFailedTaskStates,
      });
      if (import.meta.env.DEV && duplicateUpdates > 0) {
        logger.debug('[MetadataStore] Duplicate task objective updates detected', {
          duplicateUpdates,
          updates: updateMap.size,
        });
      }
    },
    /**
     * Merge reward payloads into existing tasks
     */
    mergeTaskRewards(
      tasks: TarkovTaskRewardsQueryResult['tasks'],
      options: { rebuildDerivedData?: boolean } = {}
    ) {
      const { rebuildDerivedData = true } = options;
      const validUpdates = (tasks || []).filter(
        (task): task is NonNullable<TarkovTaskRewardsQueryResult['tasks'][number]> =>
          Boolean(task?.id)
      );
      const updateMap = new Map(validUpdates.map((task) => [task.id, task]));
      const duplicateUpdates = validUpdates.length - updateMap.size;
      const perfTimer = perfStart('[Metadata] mergeTaskRewards', {
        updates: updateMap.size,
        duplicateUpdates,
        existing: this.tasks.length,
      });
      if (updateMap.size === 0 || !this.tasks.length) {
        perfEnd(perfTimer, { skipped: true });
        return;
      }
      let changed = false;
      let matchedUpdates = 0;
      const merged = this.tasks.map((task) => {
        const update = updateMap.get(task.id);
        if (!update) return task;
        matchedUpdates += 1;
        changed = true;
        return {
          ...task,
          startRewards: update.startRewards !== undefined ? update.startRewards : task.startRewards,
          finishRewards:
            update.finishRewards !== undefined ? update.finishRewards : task.finishRewards,
          failureOutcome:
            update.failureOutcome !== undefined ? update.failureOutcome : task.failureOutcome,
        };
      });
      if (changed) {
        this.tasks = markRaw(merged);
        if (rebuildDerivedData) {
          this.rebuildTaskDerivedData();
        }
      }
      perfEnd(perfTimer, {
        changed,
        tasks: this.tasks.length,
        matchedUpdates,
        unmatchedUpdates: Math.max(updateMap.size - matchedUpdates, 0),
        duplicateUpdates,
        rebuildDerivedData,
      });
      const unmatchedUpdates = Math.max(updateMap.size - matchedUpdates, 0);
      if (import.meta.env.DEV && (unmatchedUpdates > 0 || duplicateUpdates > 0)) {
        logger.debug('[MetadataStore] Task reward updates did not map cleanly to loaded tasks', {
          unmatchedUpdates,
          duplicateUpdates,
          loadedTasks: this.tasks.length,
          updates: updateMap.size,
        });
      }
    },
    /**
     * Rebuild derived task structures after incremental merges
     */
    rebuildTaskDerivedData() {
      const perfTimer = perfStart('[Metadata] rebuildTaskDerivedData', {
        tasks: this.tasks.length,
      });
      if (!this.tasks.length) {
        this.resetTasksData();
        perfEnd(perfTimer, { tasks: 0, reset: true });
        return;
      }
      const graphBuilder = useGraphBuilder();
      const processedData = graphBuilder.processTaskData(this.tasks);
      this.tasks = markRaw(processedData.tasks);
      this.taskGraph = processedData.taskGraph;
      this.mapTasks = markRaw(processedData.mapTasks);
      this.objectiveMaps = markRaw(processedData.objectiveMaps);
      this.objectiveGPS = markRaw(processedData.objectiveGPS);
      this.alternativeTasks = markRaw(processedData.alternativeTasks);
      this.alternativeTaskSources = markRaw(
        this.buildAlternativeTaskSources(processedData.alternativeTasks)
      );
      this.neededItemTaskObjectives = markRaw(processedData.neededItemTaskObjectives);
      this.rebuildTaskIndex();
      perfEnd(perfTimer, {
        tasks: this.tasks.length,
        objectiveMaps: Object.keys(this.objectiveMaps).length,
      });
    },
    /**
     * Rebuild O(1) task lookup maps.
     */
    rebuildTaskIndex() {
      const perfTimer = perfStart('[Metadata] rebuildTaskIndex', { tasks: this.tasks.length });
      this.taskById = markRaw(new Map(this.tasks.map((task) => [task.id, task])));
      perfEnd(perfTimer, { size: this.taskById.size });
    },
    /**
     * Rebuild O(1) item lookup maps.
     */
    rebuildItemsIndex() {
      const perfTimer = perfStart('[Metadata] rebuildItemsIndex', { items: this.items.length });
      this.itemsById = markRaw(new Map(this.items.map((item) => [item.id, item])));
      perfEnd(perfTimer, { size: this.itemsById.size });
    },
    /**
     * Build reverse alternative task lookup for failure sources.
     */
    buildAlternativeTaskSources(alternatives: { [taskId: string]: string[] }) {
      const sources: { [taskId: string]: string[] } = {};
      Object.entries(alternatives).forEach(([sourceId, altIds]) => {
        altIds.forEach((altId) => {
          if (!sources[altId]) {
            sources[altId] = [];
          }
          if (!sources[altId]!.includes(sourceId)) {
            sources[altId]!.push(sourceId);
          }
        });
      });
      return sources;
    },
    /**
     * Hydrate task item references with lightweight item data
     */
    hydrateTaskItems(options: { rebuildDerivedData?: boolean } = {}) {
      const { rebuildDerivedData = true } = options;
      const perfTimer = perfStart('[Metadata] hydrateTaskItems', {
        tasks: this.tasks.length,
        items: this.items.length,
        rebuildDerivedData,
      });
      if (!this.items.length || !this.tasks.length) {
        perfEnd(perfTimer, { skipped: true });
        return;
      }
      const itemsById = this.itemsById.size
        ? this.itemsById
        : new Map(this.items.map((item) => [item.id, item]));
      const { pickItemLite, pickItemArray, pickItemMatrix, pickEquipment } =
        createItemPicker(itemsById);
      const hydrateObjective = (objective: TaskObjective): TaskObjective => {
        const obj = objective as ObjectiveWithItems;
        return {
          ...obj,
          item: pickItemLite(obj.item),
          items: pickItemArray(obj.items),
          markerItem: pickItemLite(obj.markerItem),
          questItem: pickItemLite(obj.questItem),
          requiredKeys: pickItemMatrix(obj.requiredKeys),
          containsAll: pickItemArray(obj.containsAll),
          useAny: pickItemArray(obj.useAny),
          usingWeapon: pickEquipment(obj.usingWeapon),
          usingWeaponMods: pickEquipment(obj.usingWeaponMods),
          wearing: pickEquipment(obj.wearing),
          notWearing: pickEquipment(obj.notWearing),
        } as TaskObjective;
      };
      const hydrateRewards = (rewards?: FinishRewards): FinishRewards | undefined => {
        if (!rewards) return rewards;
        return {
          ...rewards,
          items: rewards.items?.map((reward) => ({
            ...reward,
            item: pickItemLite(reward.item) ?? reward.item,
          })),
          offerUnlock: rewards.offerUnlock?.map((unlock) => ({
            ...unlock,
            item: pickItemLite(unlock.item) ?? unlock.item,
          })),
        };
      };
      this.tasks = this.tasks.map((task) => ({
        ...task,
        objectives: task.objectives?.map(hydrateObjective),
        failConditions: task.failConditions?.map(hydrateObjective),
        startRewards: hydrateRewards(task.startRewards),
        finishRewards: hydrateRewards(task.finishRewards),
        failureOutcome: hydrateRewards(task.failureOutcome),
      }));
      this.tasks = markRaw(this.tasks);
      if (rebuildDerivedData) {
        this.rebuildTaskDerivedData();
      }
      perfEnd(perfTimer, { tasks: this.tasks.length, rebuildDerivedData });
    },
    /**
     * Hydrate hideout item references with full item data
     */
    hydrateHideoutItems() {
      const perfTimer = perfStart('[Metadata] hydrateHideoutItems', {
        items: this.items.length,
        stations: this.hideoutStations.length,
      });
      if (!this.items.length || !this.hideoutStations.length) {
        perfEnd(perfTimer, { skipped: true });
        return;
      }
      const itemsById = this.itemsById.size
        ? this.itemsById
        : new Map(this.items.map((item) => [item.id, item]));
      const { pickItemLite } = createItemPicker(itemsById);
      this.hideoutStations = this.hideoutStations.map((station) => ({
        ...station,
        levels: station.levels.map((level) => ({
          ...level,
          itemRequirements: level.itemRequirements?.map((req) => ({
            ...req,
            item: pickItemLite(req.item) ?? req.item,
          })),
          crafts: level.crafts?.map((craft) => ({
            ...craft,
            requiredItems: craft.requiredItems?.map((ri) => ({
              ...ri,
              item: pickItemLite(ri.item) ?? ri.item,
            })),
            rewardItems: craft.rewardItems?.map((ri) => ({
              ...ri,
              item: pickItemLite(ri.item) ?? ri.item,
            })),
          })),
        })),
      }));
      this.hideoutStations = markRaw(this.hideoutStations);
      // Rebuild hideout-derived data now that items are hydrated
      this.processHideoutData({ hideoutStations: this.hideoutStations });
      perfEnd(perfTimer, { stations: this.hideoutStations.length });
    },
    hydratePrestigeItems() {
      if (!this.items.length || !this.prestigeLevels.length) return;
      const itemsById = this.itemsById.size
        ? this.itemsById
        : new Map(this.items.map((item) => [item.id, item]));
      const { pickItemLite, pickItemArray } = createItemPicker(itemsById);
      this.prestigeLevels = markRaw(
        this.prestigeLevels.map((prestige) => ({
          ...prestige,
          conditions: prestige.conditions?.map((condition) => {
            const objective = condition as ObjectiveWithItems;
            return {
              ...objective,
              item: pickItemLite(objective.item),
              items: pickItemArray(objective.items),
              containsAll: pickItemArray(objective.containsAll),
              useAny: pickItemArray(objective.useAny),
            } as TaskObjective;
          }),
        }))
      );
    },
    /**
     * Process tasks data and build derived structures using the graph builder composable
     */
    processTasksData(data: TarkovDataQueryResult) {
      const perfTimer = perfStart('[Metadata] processTasksData', {
        tasks: data.tasks?.length ?? 0,
        maps: data.maps?.length ?? 0,
        traders: data.traders?.length ?? 0,
      });
      const allTasks = data.tasks || [];
      const tradersById = new Map((data.traders || []).map((trader) => [trader.id, trader]));
      const normalizedTasks = allTasks
        .filter((task): task is Task => Boolean(task))
        .map((task) => ({
          ...task,
          trader:
            task.trader?.id && tradersById.has(task.trader.id)
              ? { ...tradersById.get(task.trader.id), ...task.trader }
              : task.trader,
          objectives: this.normalizeObjectiveItems(
            normalizeTaskObjectives<TaskObjective>(task.objectives)
          ),
          failConditions: this.normalizeObjectiveItems(
            normalizeTaskObjectives<TaskObjective>(task.failConditions)
          ),
        }));
      const deduped = this.dedupeObjectiveIds(normalizedTasks);
      this.tasks = markRaw(deduped.tasks);
      // Note: Don't set tasksObjectivesHydrated here - it's managed by processTasksCoreData
      // and mergeTaskObjectives to properly track the two-phase loading
      if (deduped.duplicateObjectiveIds.size > 0) {
        migrateMetadataDuplicateObjectiveProgress(deduped.duplicateObjectiveIds);
      }
      repairMetadataCompletedTaskObjectives();
      this.maps = markRaw(data.maps || []);
      this.mapSpawnsLoaded = false;
      this.traders = markRaw(data.traders || []);
      if (Array.isArray(data.playerLevels)) {
        this.playerLevels = markRaw(this.convertToCumulativeXP(data.playerLevels));
      }
      this.rebuildTaskDerivedData();
      if (this.tasks.length > 0) {
        repairMetadataFailedTaskStates();
      }
      perfEnd(perfTimer, {
        tasks: this.tasks.length,
        maps: this.maps.length,
        traders: this.traders.length,
      });
    },
    /**
     * Ensure objective.item is populated from objective.items when using the new schema.
     */
    normalizeObjectiveItems(objectives: TaskObjective[]): TaskObjective[] {
      if (!objectives?.length) return objectives;
      return objectives.map((objective) => {
        if (!objective) return objective;
        const obj = objective as ObjectiveWithItems;
        if (!obj.item && Array.isArray(obj.items) && obj.items.length > 0) {
          return { ...objective, item: obj.items[0] };
        }
        return objective;
      });
    },
    /**
     * Process hideout data and build derived structures using the graph builder composable
     */
    processHideoutData(data: TarkovHideoutQueryResult) {
      const perfTimer = perfStart('[Metadata] processHideoutData', {
        stations: data.hideoutStations?.length ?? 0,
      });
      this.hideoutStations = markRaw(data.hideoutStations || []);
      if (this.hideoutStations.length > 0) {
        this.craftSourcesByItemId = markRaw(this.buildCraftSourcesMap(this.hideoutStations));
        const graphBuilder = useGraphBuilder();
        const processedData = graphBuilder.processHideoutData(this.hideoutStations);
        this.hideoutModules = markRaw(processedData.hideoutModules);
        this.hideoutGraph = processedData.hideoutGraph;
        this.neededItemHideoutModules = markRaw(processedData.neededItemHideoutModules);
      } else {
        this.resetHideoutData();
      }
      perfEnd(perfTimer, { stations: this.hideoutStations.length });
    },
    /**
     * Builds a map of craft sources indexed by item ID from hideout stations.
     */
    buildCraftSourcesMap(stations: HideoutStation[]): Map<string, CraftSource[]> {
      const map = new Map<string, CraftSource[]>();
      for (const station of stations) {
        for (const level of station.levels || []) {
          for (const craft of level.crafts || []) {
            for (const reward of craft.rewardItems || []) {
              const itemId = reward?.item?.id;
              if (!itemId) continue;
              const sources = map.get(itemId) ?? [];
              const isDuplicate = sources.some(
                (source) => source.stationId === station.id && source.stationLevel === level.level
              );
              if (!isDuplicate) {
                sources.push({
                  stationId: station.id,
                  stationName: station.name,
                  stationLevel: level.level,
                });
                map.set(itemId, sources);
              }
            }
          }
        }
      }
      return map;
    },
    /**
     * Converts player level XP from per-level increments to cumulative totals
     * The API returns exp as XP needed from previous level (incremental)
     * We need cumulative XP from level 1 for proper level calculations
     *
     * Level 1 should have exp: 0 (you start at level 1 with 0 XP)
     * Level 2 should have exp: 1000 (cumulative XP to reach level 2)
     * Level 37 should have exp: 3,032,022 (cumulative XP to reach level 37)
     */
    convertToCumulativeXP(levels: PlayerLevel[]): PlayerLevel[] {
      if (!levels || levels.length === 0) return [];
      let cumulativeXP = 0;
      return levels.map((level) => {
        cumulativeXP += level.exp;
        return {
          ...level,
          exp: cumulativeXP,
        };
      });
    },
    /**
     * Reset tasks data to empty state
     */
    resetTasksData() {
      this.tasksCoreGameMode = null;
      this.tasks = markRaw([]);
      this.maps = markRaw([]);
      this.traders = markRaw([]);
      this.taskGraph = markRaw(createGraph());
      this.taskById = markRaw(new Map<string, Task>());
      this.objectiveMaps = markRaw({});
      this.alternativeTasks = markRaw({});
      this.alternativeTaskSources = markRaw({});
      this.objectiveGPS = markRaw({});
      this.mapTasks = markRaw({});
      this.neededItemTaskObjectives = markRaw([]);
      this.objectiveModeCountDifferences = markRaw({});
      this.objectiveModeCountDifferencesHydrated = false;
      getPromiseStore(this).taskCatalogEpoch += 1;
      this.tasksObjectivesPending = false;
      this.tasksObjectivesError = null;
      this.tasksObjectivesHydrated = false;
      this.tasksRewardsHydrated = false;
      this.tasksRewardsGameMode = null;
      this.mapSpawnsLoaded = false;
      this.mapSpawnsLoading = false;
      this.mapSpawnsError = null;
    },
    /**
     * Reset hideout data to empty state
     */
    resetHideoutData() {
      this.hideoutStations = markRaw([]);
      this.hideoutModules = markRaw([]);
      this.hideoutGraph = markRaw(createGraph());
      this.neededItemHideoutModules = markRaw([]);
      this.craftSourcesByItemId = markRaw(new Map<string, CraftSource[]>());
    },
    // Task utility functions
    getTaskById(taskId: string): Task | undefined {
      return this.taskById.get(taskId) ?? this.tasks.find((task) => task.id === taskId);
    },
    getItemById(itemId: string): TarkovItem | undefined {
      return this.itemsById.get(itemId) ?? this.items.find((item) => item.id === itemId);
    },
    // Trader utility functions
    getTraderByName(traderName: string): Trader | undefined {
      const lowerCaseName = traderName.toLowerCase();
      return this.traders.find(
        (trader) =>
          trader.name.toLowerCase() === lowerCaseName ||
          trader.normalizedName?.toLowerCase() === lowerCaseName
      );
    },
    // Map utility functions
    // Hideout utility functions
    getStationById(stationId: string): HideoutStation | undefined {
      return this.hideoutStations.find((station) => station.id === stationId);
    },
    /**
     * Refresh all data
     */
    async refresh() {
      this.updateLanguageAndGameMode();
      await this.fetchAllData();
    },
  },
});
// Export type for use in components
export type MetadataStore = ReturnType<typeof useMetadataStore> & MetadataStoreTaskLookup;
