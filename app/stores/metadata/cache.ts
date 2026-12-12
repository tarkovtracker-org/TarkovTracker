import {
  type FetchResponse,
  type FetchSuccess,
  isFetchSuccess,
  isFetchError,
} from '@/stores/tarkov/fetchResponse';
import {
  type PromiseKey,
  getPromiseRequestIdStore,
  getPromiseRequestKeyStore,
  getPromiseStore,
} from '@/stores/tarkov/promiseStore';
import { delay } from '@/utils/async';
import { catalogSnapshotAfterPurge, fetchTarkovCatalog } from '@/utils/catalogResponse';
import { MissingGameDataStringError } from '@/utils/gameDataStrings';
import { logger } from '@/utils/logger';
import {
  claimMetadataCacheWrite,
  fetchLocalizedMetadata,
  localizeMetadata,
} from '@/utils/metadataLocalization';
import { perfStart, perfEnd } from '@/utils/perf';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import { type CacheType, getCachedData, setCachedData } from '@/utils/tarkovCache';
import {
  TASK_OBJECTIVES_CACHE_VERSION,
  TASK_OBJECTIVES_PURGE_CHECK_TTL_MS,
} from '@/utils/taskCatalogCache';
import type { MetadataStore as Store } from '@/stores/useMetadata';
// A replacement startup must not join a request fenced to its previous owner.
export const requestSignals = new WeakMap<Promise<unknown>, AbortSignal>();
export const throwIfAborted = (signal?: AbortSignal) => signal?.throwIfAborted();
const matchesOptionalRequestValue = <T>(
  requested: T | undefined,
  current: T | undefined
): boolean => !requested || requested === current;
const hasReusableRequestSignal = (promise: Promise<unknown>, signal?: AbortSignal): boolean => {
  const existingSignal = requestSignals.get(promise);
  return !existingSignal?.aborted && existingSignal === signal;
};
export const canReuseMetadataRequest = <T>(
  existing: Promise<T> | null | undefined,
  forceRefresh: boolean,
  signal?: AbortSignal
): existing is Promise<T> => {
  if (!existing || forceRefresh) return false;
  return hasReusableRequestSignal(existing, signal);
};
const canApplyMetadataResult = (
  signal: AbortSignal | undefined,
  forCleanup: boolean,
  canApply?: () => boolean
): boolean => forCleanup || canApplyToRequest(signal, canApply);
const canApplyToRequest = (signal: AbortSignal | undefined, canApply?: () => boolean) =>
  !signal?.aborted && canApply?.() !== false;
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
export const BOOTSTRAP_CACHE_VERSION = 'json-v2';
export const ENGLISH_LANGUAGE_CODE = 'en';
export const ITEMS_CACHE_VERSION = 'neutral-v1';
export const TASK_REWARDS_CACHE_VERSION = 'neutral-v1';
export const HIDEOUT_CACHE_VERSION = 'neutral-v1';
export const HIDEOUT_CACHE_TTL_MS = 60 * 60 * 1000;
export const PRESTIGE_CACHE_VERSION = 'neutral-v1';
export const EDITIONS_CACHE_VERSION = 'neutral-v1';
export const CACHE_PURGE_STORAGE_KEY = STORAGE_KEYS.cachePurgeAt;
export const CACHE_PURGE_CHECK_STORAGE_KEY = STORAGE_KEYS.cachePurgeCheckAt;
export const readPurgeStorage = (key: string): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
export const writePurgeStorage = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    logger.warn('[MetadataStore] Failed to persist cache purge metadata:', error);
  }
};
export const storedObjectivePurgeTime = () =>
  Date.parse(readPurgeStorage(CACHE_PURGE_STORAGE_KEY) ?? '') || 0;
export const observedObjectivePurgeTime = (store: object) =>
  Math.max(getPromiseStore(store).observedCachePurgeTime, storedObjectivePurgeTime());
const buildObjectiveCatalogCacheKey = (scope: string, purgeTime: number) => {
  const key = `${TASK_OBJECTIVES_CACHE_VERSION}-${scope}`;
  return purgeTime ? `${key}-${purgeTime}` : key;
};
export const objectiveCatalogCacheKey = (store: object, scope: string) =>
  buildObjectiveCatalogCacheKey(scope, observedObjectivePurgeTime(store));
const objectiveOverlayTime = (response: FetchSuccess<unknown>) =>
  Date.parse(response.dataOverlay?.fetchedAt ?? '');
const hasObjectiveCatalogSince = (response: FetchSuccess<unknown>, purgeTime: number) => {
  if (!purgeTime) return true;
  return (
    catalogSnapshotAfterPurge(response, purgeTime) ?? objectiveOverlayTime(response) >= purgeTime
  );
};
export const hasCurrentObjectiveOverlay = (store: object, response: FetchSuccess<unknown>) =>
  hasObjectiveCatalogSince(response, observedObjectivePurgeTime(store));
export const assertCurrentObjectiveCounts = (store: object, response: FetchSuccess<unknown>) => {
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
export async function fetchMetadataForCache<T>(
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
  return resolveObjectiveRetry(store, cacheType, retry);
}
const resolveObjectiveRetry = <T>(
  store: object,
  cacheType: CacheType,
  retry: FetchResponse<T>
): FetchResponse<T> =>
  isStaleObjectiveCatalog(store, cacheType, retry)
    ? { error: 'Objective catalog still predates the latest cache purge after retry' }
    : retry;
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
type DatasetStatus = 'hideout' | 'items' | 'mapSpawns' | 'prestige' | 'editions';
type FetchCacheConfig<T> = {
  cacheType: CacheType;
  cacheKey: string;
  cacheLanguage?: string;
  endpoint: string;
  queryParams?: Record<string, string>;
  cacheTTL: number;
  loadingKey?: 'loading' | 'tasksObjectivesPending' | `${DatasetStatus}Loading`;
  errorKey?: 'error' | 'tasksObjectivesError' | 'tasksRewardsError' | `${DatasetStatus}Error`;
  processData: (data: T, response?: FetchSuccess<T>) => void;
  onEmpty?: () => void;
  logName: string;
  forceRefresh?: boolean;
  promiseKey?: PromiseKey;
  promiseRequestKey?: string;
  signal?: AbortSignal;
  throwOnError?: boolean;
  canApply?: () => boolean;
};
type RequestConfig<T> = FetchCacheConfig<T> & { promiseRequestId?: symbol };
type FetchContext<T> = {
  config: RequestConfig<T>;
  scope: MetadataCacheScope;
  language: string;
  isCurrent: (cleanup?: boolean) => boolean;
  endPerf: (source: 'network' | 'cache' | 'skipped', meta?: Record<string, unknown>) => void;
};
function createContext<T>(store: Store, config: RequestConfig<T>): FetchContext<T> {
  const mode = store.getApiGameMode();
  const language = store.languageCode;
  const scope = {
    cacheType: config.cacheType,
    cacheKey: config.cacheKey,
    language: config.cacheLanguage ?? language,
    mode,
  };
  const timer = perfStart(`[Metadata] fetch ${config.logName}`, {
    cacheKey: config.cacheKey,
    cacheType: config.cacheType,
    cacheLanguage: scope.language,
    forceRefresh: config.forceRefresh ?? false,
  });
  let ended = false;
  return {
    config,
    scope,
    language,
    isCurrent: (cleanup = false) =>
      canApplyMetadataResult(config.signal, cleanup, config.canApply) &&
      `${store.getApiGameMode()}-${store.languageCode}` === `${mode}-${language}` &&
      ownsMetadataRequest(
        store,
        config.promiseKey,
        config.promiseRequestId,
        config.promiseRequestKey
      ),
    endPerf: (source, meta) => {
      if (ended) return;
      ended = true;
      perfEnd(timer, { source, ...meta });
    },
  };
}
type StatusKey = FetchCacheConfig<unknown>['loadingKey' | 'errorKey'];
function patchFlag(store: Store, key: StatusKey, value: unknown) {
  if (key) store.$patch({ [key]: value });
}
async function applyCached<T>(store: Store, ctx: FetchContext<T>, cached: T) {
  if (!ctx.isCurrent()) {
    ctx.endPerf('skipped', { cached: true, stale: true });
    return;
  }
  const data = await localizeMetadata(store, cached, ctx.language, ctx.config.signal);
  if (!ctx.isCurrent()) return;
  ctx.config.processData(data);
  patchFlag(store, ctx.config.loadingKey, false);
  ctx.endPerf('cache', { cached: true });
}
const canReadCache = <T>(config: FetchCacheConfig<T>) =>
  !config.forceRefresh && typeof window !== 'undefined';
async function loadCached<T>(store: Store, ctx: FetchContext<T>): Promise<boolean> {
  try {
    const cached = await readMetadataCache<T>(store, ctx.scope);
    throwIfAborted(ctx.config.signal);
    if (!cached) return false;
    logger.debug(
      `[MetadataStore] ${ctx.config.logName} loaded from cache: ${ctx.scope.language}-${ctx.scope.cacheKey}`
    );
    await applyCached(store, ctx, cached);
    return true;
  } catch (error) {
    throwIfAborted(ctx.config.signal);
    logger.warn(
      `[MetadataStore] ${ctx.config.logName} cache read failed, falling back to server:`,
      error
    );
    return false;
  }
}
function validateResponse<T>(
  response: unknown,
  localized: unknown,
  logName: string
): asserts response is FetchSuccess<T> {
  if (isFetchError(response)) {
    logger.debug(`[MetadataStore] ${logName} error response:`, response);
    throw new Error(`API error: ${metadataErrorMessage(response.error)}`);
  }
  if (isFetchSuccess<T>(response) && isFetchSuccess<T>(localized)) return;
  logger.debug(`[MetadataStore] ${logName} unexpected response shape:`, response);
  throw new Error(`Invalid response: expected { data: T }, got keys: [${responseKeys(response)}]`);
}
const responseKeys = (response: unknown) =>
  response && typeof response === 'object' ? Object.keys(response).join(', ') : '';
function writeResponse<T>(
  store: Store,
  ctx: FetchContext<T>,
  response: FetchSuccess<T>,
  canWrite: () => boolean
) {
  const key = metadataWriteKey(store, ctx.scope, response);
  if (key === null || !canWrite()) return;
  setCachedData(
    ctx.scope.cacheType,
    key,
    ctx.scope.language,
    response.data,
    ctx.config.cacheTTL,
    canWrite
  ).catch((error) =>
    logger.error(`[MetadataStore] Error caching ${ctx.config.logName} data:`, error)
  );
}
async function loadNetwork<T>(store: Store, ctx: FetchContext<T>) {
  const { config, scope } = ctx;
  logger.debug(
    `[MetadataStore] Fetching ${config.logName} from server: ${scope.language}-${scope.cacheKey}`
  );
  const query = config.queryParams ?? {};
  const canWrite = claimMetadataCacheWrite(
    store,
    `${scope.cacheType}/${scope.cacheKey}/${scope.language}`
  );
  const { neutral, localized } = await fetchLocalizedMetadata(store, {
    load: (fresh) =>
      fetchMetadataForCache<T>(
        store,
        scope.cacheType,
        config.endpoint,
        {
          signal: config.signal,
          query: fresh || config.forceRefresh ? { ...query, cacheBust: '1' } : query,
        },
        ctx.isCurrent
      ),
    language: ctx.language,
    signal: config.signal,
  });
  throwIfAborted(config.signal);
  validateResponse<T>(neutral, localized, config.logName);
  if (!ctx.isCurrent()) {
    ctx.endPerf('skipped', { stale: true });
    return;
  }
  config.processData((localized as FetchSuccess<T>).data, neutral);
  writeResponse(store, ctx, neutral, canWrite);
}
function applyEmpty<T>(ctx: FetchContext<T>, error: unknown, current: boolean) {
  if (!current || error instanceof MissingGameDataStringError) return;
  ctx.config.onEmpty?.();
}
function handleError<T>(store: Store, ctx: FetchContext<T>, error: unknown) {
  throwIfAborted(ctx.config.signal);
  logger.error(`[MetadataStore] Error fetching ${ctx.config.logName} data:`, error);
  if (ctx.isCurrent()) patchFlag(store, ctx.config.errorKey, error);
  const current = ctx.isCurrent();
  applyEmpty(ctx, error, current);
  if (ctx.config.throwOnError && current) throw error;
}
function existingRequest<T>(store: Store, config: FetchCacheConfig<T>, key: PromiseKey) {
  const existing = getPromiseStore(store)[key];
  return canReuseMetadataRequest(existing, config.forceRefresh ?? false, config.signal) &&
    matchesOptionalRequestValue(config.promiseRequestKey, getPromiseRequestKeyStore(store)[key])
    ? existing
    : null;
}
async function trackRequest<T>(store: Store, config: FetchCacheConfig<T>, key: PromiseKey) {
  const promises = getPromiseStore(store);
  const keys = getPromiseRequestKeyStore(store);
  const ids = getPromiseRequestIdStore(store);
  const id = Symbol(key);
  keys[key] = config.promiseRequestKey || undefined;
  ids[key] = id;
  const promise = store._doFetchWithCache<T>({ ...config, promiseRequestId: id });
  if (config.signal) requestSignals.set(promise, config.signal);
  promises[key] = promise;
  const items = key === 'itemsFullPromise' || key === 'itemsLitePromise';
  if (items) store.itemsLoading = true;
  try {
    await promise;
  } finally {
    if (ids[key] === id) {
      promises[key] = null;
      keys[key] = undefined;
      ids[key] = undefined;
      if (items)
        store.itemsLoading = Boolean(promises.itemsFullPromise || promises.itemsLitePromise);
    }
  }
}
export const cacheFetchActions: {
  fetchWithCache<T>(config: FetchCacheConfig<T>): Promise<void>;
  _doFetchWithCache<T>(config: RequestConfig<T>): Promise<void>;
} = {
  async fetchWithCache<T>(this: Store, config: FetchCacheConfig<T>): Promise<void> {
    throwIfAborted(config.signal);
    if (!config.promiseKey) return this._doFetchWithCache<T>(config);
    const existing = existingRequest(this, config, config.promiseKey);
    if (existing) return await existing;
    return trackRequest(this, config, config.promiseKey);
  },
  async _doFetchWithCache<T>(this: Store, config: RequestConfig<T>): Promise<void> {
    const ctx = createContext(this, config);
    patchFlag(this, config.errorKey, null);
    if (canReadCache(config) && (await loadCached(this, ctx))) return;
    throwIfAborted(config.signal);
    if (ctx.isCurrent()) patchFlag(this, config.loadingKey, true);
    let error = false;
    try {
      await loadNetwork(this, ctx);
    } catch (err) {
      error = true;
      handleError(this, ctx, err);
    } finally {
      finishLoading(this, ctx);
      ctx.endPerf('network', { error });
    }
  },
};
function finishLoading<T>(store: Store, ctx: FetchContext<T>) {
  if (ctx.isCurrent(true)) patchFlag(store, ctx.config.loadingKey, false);
}
