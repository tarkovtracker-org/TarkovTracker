import { storeToRefs } from 'pinia';
import { useRouteFilters } from '@/composables/useRouteFilters';
import { type PreferencesStore, usePreferencesStore } from '@/stores/usePreferences';
import { isValidSecondaryView } from '@/types/taskFilter';
import { isValidSortDirection, isValidSortMode } from '@/types/taskSort';
import { logger } from '@/utils/logger';
import { getQueryString } from '@/utils/routeHelpers';
import { resolveTaskRouteView, type TaskRouteView } from '@/utils/taskRouteView';
import { getTaskSecondaryViewForPrimaryView } from '@/utils/taskTypeFilters';
import type { Ref } from '#imports';
import type { FilterParamConfigs } from '@/composables/useRouteFilters';
import type { TarkovMap, Trader } from '@/types/tarkov';
import type { TaskPrimaryView } from '@/types/taskFilter';
import type { TaskSortDirection, TaskSortMode } from '@/types/taskSort';
export type UseTaskRouteSyncOptions = {
  maps: Ref<TarkovMap[]>;
  traders: Ref<Trader[]>;
};
export interface UseTaskRouteSyncReturn {
  isSyncingFromRoute: Ref<boolean>;
  isSyncingToRoute: Ref<boolean>;
}
type MapWithMergedIds = TarkovMap & { mergedIds?: string[] };
const getMergedMapIds = (map: TarkovMap): string[] => {
  const mergedIds = (map as MapWithMergedIds).mergedIds;
  if (!Array.isArray(mergedIds) || mergedIds.length === 0) return [map.id];
  return mergedIds.includes(map.id) ? mergedIds : [map.id, ...mergedIds];
};
const resolveMapIdFromRoute = (
  maps: TarkovMap[],
  mapParam: string | undefined
): string | undefined => {
  const firstMapId = maps[0]?.id;
  if (!mapParam) return firstMapId;
  if (maps.some((map) => map.id === mapParam)) return mapParam;
  const mergedMapMatch = maps.find((map) => getMergedMapIds(map).includes(mapParam));
  return mergedMapMatch?.id ?? firstMapId;
};
type TaskRouteParams = {
  recommendation: string;
  status: string;
  map: string;
  trader: string;
  sort: string;
  sortDir: string;
};
const TASK_ROUTE_CONFIGS: FilterParamConfigs<TaskRouteParams> = {
  recommendation: { default: '', validate: (value) => value === 'solo' || value === 'squad' },
  status: { default: 'available', validate: isValidSecondaryView },
  map: { default: 'all', validate: () => true },
  trader: { default: 'all', validate: () => true },
  sort: { default: 'impact', validate: isValidSortMode },
  sortDir: { default: 'desc', validate: isValidSortDirection },
};
const isRecommendationMap = (maps: TarkovMap[], id: string) => {
  if (!id || id === 'all') return false;
  // Until the catalog arrives, keep route filters out of the saved preferences.
  return maps.length === 0 || maps.some((map) => getMergedMapIds(map).includes(id));
};
const syncRecommendation = (store: PreferencesStore, value: string | undefined, mapId: string) => {
  if (value !== 'solo' && value !== 'squad') {
    store.mapRecommendation = null;
    return;
  }
  if (store.mapRecommendation?.mode !== value) {
    store.mapRecommendation = { mode: value, mapId, sharedOnly: false, status: 'available' };
  }
};
const isTraderView = (view: string) => view === 'traders' || view === 'graph';
const setIfChanged = <T extends string>(
  next: T | undefined,
  current: T,
  set: (value: T) => void
) => {
  if (next && next !== current) set(next);
};
/** The route picks the view; the list route is the stored `all` view. */
const resolvePrimaryViewFromRoute = (routeView: TaskRouteView): TaskPrimaryView =>
  routeView === 'list' ? 'all' : routeView;
/** Keeps a stored view that belongs to another route from leaking into this one. */
const alignPrimaryViewWithRoute = (store: PreferencesStore, routeView: TaskRouteView) => {
  const primaryView = resolvePrimaryViewFromRoute(routeView);
  setIfChanged(primaryView, store.getTaskPrimaryView, (v) => store.setTaskPrimaryView(v));
};
const resolveTraderIdFromRoute = (traders: Trader[], traderParam: string) =>
  traders.some((t) => t.id === traderParam) ? traderParam : traders[0]?.id;
const syncViewsFromRoute = (
  store: PreferencesStore,
  primaryView: TaskPrimaryView,
  status: string
) => {
  setIfChanged(primaryView, store.getTaskPrimaryView, (v) => store.setTaskPrimaryView(v));
  if (primaryView === 'graph') return;
  setIfChanged(status, store.getTaskSecondaryView, (v) => store.setTaskSecondaryView(v));
};
const syncMapFromRoute = (
  store: PreferencesStore,
  maps: TarkovMap[],
  primaryView: TaskPrimaryView,
  mapParam: string
) => {
  if (primaryView !== 'maps') return;
  if (maps.length === 0) {
    logger.debug('[useTaskRouteSync] Delaying map sync until maps loaded.');
    return;
  }
  const mapId = resolveMapIdFromRoute(maps, mapParam === 'all' ? undefined : mapParam);
  setIfChanged(mapId, store.getTaskMapView, (v) => store.setTaskMapView(v));
};
const syncTraderFromRoute = (
  store: PreferencesStore,
  traders: Trader[],
  primaryView: TaskPrimaryView,
  traderParam: string
) => {
  if (!isTraderView(primaryView)) return;
  if (traders.length === 0) {
    logger.debug('[useTaskRouteSync] Delaying trader sync until traders loaded.');
    return;
  }
  const traderId = resolveTraderIdFromRoute(traders, traderParam);
  setIfChanged(traderId, store.getTaskTraderView, (v) => store.setTaskTraderView(v));
};
const syncSortFromRoute = (store: PreferencesStore, values: TaskRouteParams) => {
  setIfChanged(values.sort as TaskSortMode, store.getTaskSortMode, (v) => store.setTaskSortMode(v));
  setIfChanged(values.sortDir as TaskSortDirection, store.getTaskSortDirection, (v) =>
    store.setTaskSortDirection(v)
  );
};
/** Writes a param only for the view that uses it, keeping a not-yet-loaded route value. */
const pendingRouteParam = (
  isActive: boolean,
  isLoading: boolean,
  routeValue: string | undefined,
  storeValue: string
) => {
  if (!isActive) return undefined;
  return isLoading && routeValue ? routeValue : storeValue;
};
export function useTaskRouteSync({
  maps,
  traders,
}: UseTaskRouteSyncOptions): UseTaskRouteSyncReturn {
  const route = useRoute();
  const preferencesStore = usePreferencesStore();
  const {
    getTaskPrimaryView,
    getTaskSecondaryView,
    getTaskMapView,
    getTaskTraderView,
    getTaskSortMode,
    getTaskSortDirection,
  } = storeToRefs(preferencesStore);
  const routeView = computed(() => resolveTaskRouteView(route.path));
  const routeMap = computed(() => getQueryString(route.query.map));
  const staleRecommendation = computed(() => {
    const mode = getQueryString(route.query.recommendation);
    if (mode !== 'solo' && mode !== 'squad') return false;
    return routeView.value === 'maps' && !isRecommendationMap(maps.value, routeMap.value ?? '');
  });
  onScopeDispose(() => {
    preferencesStore.mapRecommendation = null;
  });
  watch(
    // Establish the route-local map before the eager map sync can write a saved preference.
    [
      routeView,
      routeMap,
      () => getQueryString(route.query.recommendation),
      () => maps.value.length,
    ],
    ([view, map = '', mode]) => {
      const isMapLink = view === 'maps' && isRecommendationMap(maps.value, map);
      syncRecommendation(preferencesStore, isMapLink ? mode : undefined, map);
    },
    { immediate: true }
  );
  watch(
    // A late preference restore must not override the view selected by the URL.
    [routeView, getTaskPrimaryView, routeMap],
    ([view, , mapParam]) => {
      // A screenshot can change the map while a filter write is already queued.
      // Apply the explicit map even if the generic route sync is waiting on that write.
      if (view === 'maps' && mapParam && !staleRecommendation.value) {
        syncMapFromRoute(preferencesStore, maps.value, 'maps', mapParam);
      }
      if (view === 'traders' && !getQueryString(route.query.trader)) {
        syncTraderFromRoute(preferencesStore, traders.value, view, getTaskTraderView.value);
      }
      alignPrimaryViewWithRoute(preferencesStore, view);
    },
    { immediate: true }
  );
  return useRouteFilters<TaskRouteParams>({
    configs: TASK_ROUTE_CONFIGS,
    // Existing task pages are reused across their view routes. When the URL picks a
    // map, apply all incoming filters before the map picker can choose its default.
    applyRouteImmediately: () =>
      (routeView.value === 'maps' && Boolean(getQueryString(route.query.map))) ||
      routeView.value === 'traders',
    extraRouteSources: [routeView],
    onRouteToStore: (values) => {
      // An expired recommendation must not apply default filters to the saved profile.
      if (staleRecommendation.value) return;
      const primaryView = resolvePrimaryViewFromRoute(routeView.value);
      syncViewsFromRoute(preferencesStore, primaryView, values.status);
      syncMapFromRoute(preferencesStore, maps.value, primaryView, values.map);
      const trader =
        primaryView === 'traders' && !getQueryString(route.query.trader)
          ? getTaskTraderView.value
          : values.trader;
      syncTraderFromRoute(preferencesStore, traders.value, primaryView, trader);
      if (!preferencesStore.mapRecommendation) syncSortFromRoute(preferencesStore, values);
    },
    onStoreToRoute: () => {
      const primaryView = getTaskPrimaryView.value;
      return {
        recommendation: preferencesStore.mapRecommendation?.mode,
        status: getTaskSecondaryViewForPrimaryView(primaryView, getTaskSecondaryView.value),
        map: pendingRouteParam(
          primaryView === 'maps',
          maps.value.length === 0,
          getQueryString(route.query.map),
          getTaskMapView.value
        ),
        trader: pendingRouteParam(
          isTraderView(primaryView),
          traders.value.length === 0,
          getQueryString(route.query.trader),
          getTaskTraderView.value
        ),
        sort: getTaskSortMode.value,
        sortDir: getTaskSortDirection.value,
      };
    },
    watchSources: [
      () => preferencesStore.mapRecommendation?.mode,
      getTaskPrimaryView,
      getTaskSecondaryView,
      getTaskMapView,
      getTaskTraderView,
      getTaskSortMode,
      getTaskSortDirection,
    ],
    reapplyRouteOn: [() => maps.value.length, () => traders.value.length],
  });
}
