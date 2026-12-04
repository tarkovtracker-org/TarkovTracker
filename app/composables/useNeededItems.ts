import { useNeededItemsSorting } from '@/composables/useNeededItemsSorting';
import {
  findAcceptedItemMatchIndex,
  getNeededItemData,
  getNeededItemId,
  isNonFirSpecialEquipment,
  itemMatchesQuery,
  neededCountOf,
} from '@/features/neededitems/neededItemFilters';
import { useNeedSelfCompletion } from '@/features/neededitems/useNeedSelfCompletion';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { useProgressStore } from '@/stores/useProgress';
import { useTarkovStore } from '@/stores/useTarkov';
import { isCurrencyItemId } from '@/utils/constants';
import { fuzzyMatch } from '@/utils/fuzzySearch';
import { logger } from '@/utils/logger';
import { perfNow, roundPerfMs } from '@/utils/perf';
import { ALL_TAB_ICON } from '@/utils/statusTones';
import { buildTaskTypeFilterOptions, filterTasksByTypeSettings } from '@/utils/taskTypeFilters';
import type {
  NeededItemsFirFilter,
  NeededItemsFilterType,
  NeededItemsSortBy,
  NeededItemsSortDirection,
} from '@/features/neededitems/neededitems-constants';
import type {
  GroupedNeededItem,
  NeededItemHideoutModule,
  NeededItemTaskObjective,
  TarkovItem,
} from '@/types/tarkov';
import type { StatusTabItem } from '@/utils/statusTones';
const DEFAULT_FULL_LOAD_TIMEOUT_MS = 5000;
const DEFAULT_FULL_LOAD_MIN_TIME_MS = 16;
const DEFAULT_FULL_LOAD_DELAY_MS = 1500;
const isTrackableHideoutRequirement = (need: NeededItemHideoutModule): boolean => {
  const itemId = getNeededItemId(need);
  return !itemId || !isCurrencyItemId(itemId);
};
type FullItemsLoadOptions = {
  priority?: 'normal' | 'high';
  timeout?: number;
  minTime?: number;
  delayMs?: number;
};
type NeededItemsViewMode = 'list' | 'grid';
export interface UseNeededItemsOptions {
  perfDebug?: boolean | Ref<boolean> | ComputedRef<boolean>;
  search?: Ref<string>;
  t?: (key: string) => string;
}
export type FilterTab = StatusTabItem<NeededItemsFilterType>;
export interface UseNeededItemsReturn {
  activeFilter: WritableComputedRef<NeededItemsFilterType>;
  firFilter: WritableComputedRef<NeededItemsFirFilter>;
  groupByItem: WritableComputedRef<boolean>;
  hideNonFirSpecialEquipment: WritableComputedRef<boolean>;
  hideTeamItems: WritableComputedRef<boolean>;
  kappaOnly: WritableComputedRef<boolean>;
  hideOwned: WritableComputedRef<boolean>;
  sortBy: WritableComputedRef<NeededItemsSortBy>;
  sortDirection: WritableComputedRef<NeededItemsSortDirection>;
  viewMode: WritableComputedRef<NeededItemsViewMode>;
  allItems: ComputedRef<(NeededItemTaskObjective | NeededItemHideoutModule)[]>;
  filteredItems: ComputedRef<(NeededItemTaskObjective | NeededItemHideoutModule)[]>;
  groupedItems: ComputedRef<GroupedNeededItem[]>;
  /** Needs folded into `groupedItems`, the "total" of the Group by item count. */
  groupedNeedCount: ComputedRef<number>;
  displayItems: ComputedRef<
    GroupedNeededItem[] | (NeededItemTaskObjective | NeededItemHideoutModule)[]
  >;
  objectivesByItemId: ComputedRef<
    Map<
      string,
      { taskObjectives: NeededItemTaskObjective[]; hideoutModules: NeededItemHideoutModule[] }
    >
  >;
  filterTabsWithCounts: ComputedRef<FilterTab[]>;
  itemsReady: ComputedRef<boolean>;
  stashImportReady: ComputedRef<boolean>;
  itemsError: ComputedRef<Error | null>;
  itemsFullLoaded: ComputedRef<boolean>;
  ensureNeededItemsData: () => void;
  queueFullItemsLoad: (loadOptions?: FullItemsLoadOptions) => void;
}
export function useNeededItems(options: UseNeededItemsOptions = {}): UseNeededItemsReturn {
  const { perfDebug: perfDebugOption = false, search = ref(''), t } = options;
  const metadataStore = useMetadataStore();
  const progressStore = useProgressStore();
  const { isCompletedHandover } = useNeedSelfCompletion();
  const preferencesStore = usePreferencesStore();
  const tarkovStore = useTarkovStore();
  const defaultTranslations: Record<string, string> = {
    'common.all': 'All',
    'common.tasks': 'Tasks',
    'common.hideout': 'Hideout',
    'common.completed': 'Completed',
  };
  const translate = (key: string) => (t ? t(key) : defaultTranslations[key] || key);
  const perfDebug = computed(() => Boolean(toValue(perfDebugOption)));
  const logPerf = (event: string, payload: Record<string, unknown> = {}) => {
    if (!perfDebug.value) return;
    logger.info(`[NeededItemsPerf] ${event}`, payload);
  };
  const neededItemTaskObjectives = computed(() => metadataStore.neededItemTaskObjectives);
  const neededItemHideoutModules = computed(() =>
    metadataStore.neededItemHideoutModules.filter(isTrackableHideoutRequirement)
  );
  const itemsFullLoaded = computed(() => metadataStore.itemsFullLoaded);
  const items = computed(() => metadataStore.items);
  const viewMode = computed({
    get: () => preferencesStore.getNeededItemsViewMode as NeededItemsViewMode,
    set: (value) => preferencesStore.setNeededItemsViewMode(value),
  });
  const activeFilter = computed({
    get: () => preferencesStore.getNeededTypeView as NeededItemsFilterType,
    set: (value) => preferencesStore.setNeededTypeView(value),
  });
  const firFilter = computed({
    get: () => preferencesStore.getNeededItemsFirFilter as NeededItemsFirFilter,
    set: (value) => preferencesStore.setNeededItemsFirFilter(value),
  });
  const groupByItem = computed({
    get: () => preferencesStore.getNeededItemsGroupByItem,
    set: (value) => preferencesStore.setNeededItemsGroupByItem(value),
  });
  const hideNonFirSpecialEquipment = computed({
    get: () => preferencesStore.getNeededItemsHideNonFirSpecialEquipment,
    set: (value) => preferencesStore.setNeededItemsHideNonFirSpecialEquipment(value),
  });
  const kappaOnly = computed({
    get: () => preferencesStore.getNeededItemsKappaOnly,
    set: (value) => preferencesStore.setNeededItemsKappaOnly(value),
  });
  const sortBy = computed({
    get: () => preferencesStore.getNeededItemsSortBy as NeededItemsSortBy,
    set: (value) => preferencesStore.setNeededItemsSortBy(value),
  });
  const sortDirection = computed({
    get: () => preferencesStore.getNeededItemsSortDirection as NeededItemsSortDirection,
    set: (value) => preferencesStore.setNeededItemsSortDirection(value),
  });
  const hideOwned = computed({
    get: () => preferencesStore.getNeededItemsHideOwned,
    set: (value) => preferencesStore.setNeededItemsHideOwned(value),
  });
  const hideTeamItems = computed({
    get: () => preferencesStore.itemsTeamAllHidden,
    set: (value) => preferencesStore.setItemsTeamHideAll(value),
  });
  const userFaction = computed(() => progressStore.playerFaction['self'] ?? 'USEC');
  const taskTypeFilterOptions = computed(() =>
    buildTaskTypeFilterOptions(preferencesStore, tarkovStore, metadataStore)
  );
  const visibleTaskIds = computed(() => {
    const visibleIds = new Set<string>();
    for (const task of filterTasksByTypeSettings(
      metadataStore.tasks || [],
      taskTypeFilterOptions.value
    )) {
      if (task.factionName === 'Any' || task.factionName === userFaction.value) {
        visibleIds.add(task.id);
      }
    }
    return visibleIds;
  });
  const hiddenTaskIds = computed(() => new Set(preferencesStore.getHiddenTaskIds));
  // Hidden tasks keep their completed objectives, like the task list's Completed view.
  // Failed tasks also carry the completion flag, so they stay hidden.
  const isTaskSucceeded = (taskId: string): boolean =>
    progressStore.tasksCompletions?.[taskId]?.['self'] === true &&
    progressStore.tasksFailed?.[taskId]?.['self'] !== true;
  // Mirrors NeededItem's team needs: teammates ride on the user's objective record.
  const showsTeamNeeds = (need: NeededItemTaskObjective): boolean =>
    !preferencesStore.itemsTeamAllHidden &&
    !(preferencesStore.itemsTeamNonFIRHidden && !need.foundInRaid);
  const hasPendingTeammate = (need: NeededItemTaskObjective): boolean => {
    const objectiveCompletions =
      progressStore.objectiveCompletions?.[need.sourceObjectiveId ?? need.id] ?? {};
    const taskCompletions = progressStore.tasksCompletions?.[need.taskId] ?? {};
    return Object.entries(objectiveCompletions).some(
      ([user, completed]) =>
        user !== 'self' &&
        !completed &&
        !taskCompletions[user] &&
        !!progressStore.teamStores?.[user]
    );
  };
  const isHiddenForSelf = (need: NeededItemTaskObjective, progressTeamId: string): boolean =>
    progressTeamId === 'self' &&
    hiddenTaskIds.value.has(need.taskId) &&
    !isTaskSucceeded(need.taskId);
  // Hiding is personal: a hidden task's objective stays while a teammate still needs it.
  const neededByTeammate = (need: NeededItemTaskObjective): boolean =>
    showsTeamNeeds(need) && hasPendingTeammate(need);
  // Objectives kept only for teammates add nothing to the user's own counts or targets.
  const countsForSelf = (need: NeededItemTaskObjective | NeededItemHideoutModule): boolean =>
    need.needType !== 'taskObjective' || need.hiddenForSelf !== true;
  const itemsLoaded = computed(() => (items.value?.length ?? 0) > 0);
  const itemsError = computed(() => metadataStore.itemsError);
  const itemsReady = computed(() => itemsLoaded.value && !itemsError.value);
  const stashImportReady = computed(
    () =>
      itemsReady.value &&
      metadataStore.tasksObjectivesHydrated &&
      metadataStore.hideoutStations.length > 0
  );
  const fullItemsQueued = ref(false);
  const { sortNeededItems, sortGroupedItems } = useNeededItemsSorting({
    sortBy,
    sortDirection,
  });
  const isNeededWithTeam = (
    need: NeededItemTaskObjective | NeededItemHideoutModule
  ): need is
    | (NeededItemTaskObjective & {
        teamId?: string | null;
        team?: { id?: string | null } | string | null;
      })
    | (NeededItemHideoutModule & {
        teamId?: string | null;
        team?: { id?: string | null } | string | null;
      }) => {
    return !!need && typeof need === 'object' && ('teamId' in need || 'team' in need);
  };
  const getNeedTeamId = (
    need: NeededItemTaskObjective | NeededItemHideoutModule
  ): string | null => {
    if (!isNeededWithTeam(need)) return null;
    if (need.teamId) {
      return need.teamId;
    }
    if (typeof need.team === 'string') {
      return need.team || null;
    }
    return need.team?.id ?? null;
  };
  const getNeedProgressTeamId = (
    need: NeededItemTaskObjective | NeededItemHideoutModule
  ): string => {
    const teamId = getNeedTeamId(need);
    return teamId ? progressStore.getTeamIndex(teamId) : 'self';
  };
  const fullItemsLoadTimerId = ref<number | null>(null);
  const queueFullItemsLoad = (loadOptions: FullItemsLoadOptions = {}) => {
    if (itemsFullLoaded.value) return;
    const {
      priority = 'normal',
      timeout = DEFAULT_FULL_LOAD_TIMEOUT_MS,
      minTime = DEFAULT_FULL_LOAD_MIN_TIME_MS,
      delayMs = DEFAULT_FULL_LOAD_DELAY_MS,
    } = loadOptions;
    if (priority !== 'high' && fullItemsQueued.value) return;
    if (priority !== 'high') {
      fullItemsQueued.value = true;
    }
    const run = () => {
      if (fullItemsLoadTimerId.value !== null && typeof window !== 'undefined') {
        window.clearTimeout(fullItemsLoadTimerId.value);
      }
      fullItemsLoadTimerId.value = null;
      if (priority !== 'high') {
        fullItemsQueued.value = false;
      }
      void metadataStore.ensureItemsFullLoaded(false, { priority, timeout, minTime });
    };
    if (typeof window === 'undefined' || delayMs <= 0 || priority === 'high') {
      run();
      return;
    }
    if (fullItemsLoadTimerId.value !== null) {
      window.clearTimeout(fullItemsLoadTimerId.value);
    }
    fullItemsLoadTimerId.value = window.setTimeout(run, delayMs);
  };
  onUnmounted(() => {
    if (fullItemsLoadTimerId.value !== null && typeof window !== 'undefined') {
      window.clearTimeout(fullItemsLoadTimerId.value);
    }
    fullItemsLoadTimerId.value = null;
    fullItemsQueued.value = false;
  });
  const ensureTaskObjectives = () => {
    if (
      !metadataStore.tasks.length ||
      metadataStore.tasksObjectivesHydrated ||
      metadataStore.tasksObjectivesPending
    )
      return;
    void metadataStore.fetchTaskObjectivesData();
  };
  const ensureNeededItemsData = () => {
    if (!itemsLoaded.value && !metadataStore.itemsLoading) {
      void metadataStore.fetchItemsLiteData();
    }
    if (!metadataStore.tasksCoreRefreshing) ensureTaskObjectives();
    if (!metadataStore.hideoutStations.length && !metadataStore.hideoutLoading) {
      void metadataStore.fetchHideoutData();
    }
  };
  watch(
    itemsLoaded,
    (loaded) => {
      if (loaded && !itemsFullLoaded.value) {
        queueFullItemsLoad();
      }
    },
    { immediate: true }
  );
  watch(hideNonFirSpecialEquipment, (enabled) => {
    if (enabled && !itemsFullLoaded.value) {
      queueFullItemsLoad({ priority: 'high', timeout: 800, minTime: 8, delayMs: 0 });
    }
  });
  const allItems = computed(() => {
    const startedAt = perfDebug.value ? perfNow() : 0;
    const combined = [
      ...(neededItemTaskObjectives.value || []),
      ...(neededItemHideoutModules.value || []),
    ];
    const taskTypeOptions = taskTypeFilterOptions.value;
    const hasTypeSelection =
      taskTypeOptions.showKappa ||
      taskTypeOptions.showLightkeeper ||
      taskTypeOptions.showNonSpecial;
    const aggregated = new Map<string, NeededItemTaskObjective | NeededItemHideoutModule>();
    for (const need of combined) {
      let key: string;
      let itemId: string | undefined;
      let hiddenForSelf = false;
      if (need.needType === 'taskObjective') {
        if (taskTypeOptions.excludedTaskIds.has(need.taskId)) {
          continue;
        }
        const taskPrestigeLevel = taskTypeOptions.prestigeTaskMap.get(need.taskId);
        if (
          taskPrestigeLevel !== undefined &&
          taskPrestigeLevel !== taskTypeOptions.userPrestigeLevel
        ) {
          continue;
        }
        const task = metadataStore.getTaskById(need.taskId);
        const progressTeamId = getNeedProgressTeamId(need);
        const taskFaction = progressStore.playerFaction[progressTeamId] ?? userFaction.value;
        if (task && task.factionName !== 'Any' && task.factionName !== taskFaction) {
          continue;
        }
        hiddenForSelf = isHiddenForSelf(need, progressTeamId);
        if (
          progressStore.invalidTasks?.[need.taskId]?.[progressTeamId] === true ||
          (hiddenForSelf && !neededByTeammate(need))
        ) {
          continue;
        }
        if (task && !visibleTaskIds.value.has(task.id)) {
          continue;
        }
        if (!task && hasTypeSelection && !taskTypeOptions.showNonSpecial) {
          continue;
        }
        itemId = getNeededItemId(need);
        if (!itemId) {
          logger.warn('[NeededItems] Skipping objective without item/markerItem:', need);
          continue;
        }
        key = `task:${need.taskId}:${itemId}:${need.id}`;
      } else {
        itemId = getNeededItemId(need);
        if (!itemId) {
          logger.warn('[NeededItems] Skipping hideout requirement without item:', need);
          continue;
        }
        key = `hideout:${need.hideoutModule.id}:${itemId}`;
      }
      const existing = aggregated.get(key);
      const normalizedCount = need.count ?? 0;
      if (existing) {
        const newCount = (existing.count ?? 0) + normalizedCount;
        aggregated.set(key, { ...existing, count: newCount });
      } else {
        aggregated.set(key, {
          ...need,
          count: normalizedCount,
          ...(hiddenForSelf && { hiddenForSelf }),
        });
      }
    }
    const result = Array.from(aggregated.values());
    if (perfDebug.value) {
      logPerf('all-items', {
        inputItems: combined.length,
        outputItems: result.length,
        ms: roundPerfMs(perfNow() - startedAt),
        taskObjectives: (neededItemTaskObjectives.value || []).length,
        hideoutModules: (neededItemHideoutModules.value || []).length,
      });
    }
    return result;
  });
  const isParentCompleted = (need: NeededItemTaskObjective | NeededItemHideoutModule): boolean => {
    if (need.needType === 'taskObjective') {
      return progressStore.tasksCompletions?.[need.taskId]?.['self'] ?? false;
    } else if (need.needType === 'hideoutModule') {
      return progressStore.moduleCompletions?.[need.hideoutModule.id]?.['self'] ?? false;
    }
    return false;
  };
  const isCompletedNeed = (need: NeededItemTaskObjective | NeededItemHideoutModule): boolean =>
    isParentCompleted(need) || isCompletedHandover(need);
  const countsInCurrentView = (need: NeededItemTaskObjective | NeededItemHideoutModule): boolean =>
    countsForSelf(need) && (activeFilter.value === 'completed' || !isCompletedHandover(need));
  const filterTabsWithCounts = computed((): FilterTab[] => {
    const counts = { tasks: 0, hideout: 0, completed: 0, incomplete: 0 };
    for (const item of allItems.value.filter(countsForSelf)) {
      const completed = isCompletedNeed(item);
      if (completed) {
        counts.completed++;
      } else {
        counts.incomplete++;
        if (item.needType === 'taskObjective') counts.tasks++;
        else counts.hideout++;
      }
    }
    return [
      {
        label: translate('common.all'),
        value: 'all' as NeededItemsFilterType,
        icon: ALL_TAB_ICON,
        count: counts.incomplete,
        tone: 'neutral',
      },
      {
        label: translate('common.tasks'),
        value: 'tasks' as NeededItemsFilterType,
        icon: 'i-mdi-checkbox-marked-circle-outline',
        count: counts.tasks,
        tone: 'info',
      },
      {
        label: translate('common.hideout'),
        value: 'hideout' as NeededItemsFilterType,
        icon: 'i-mdi-home',
        count: counts.hideout,
        tone: 'info',
      },
      {
        label: translate('common.completed'),
        value: 'completed' as NeededItemsFilterType,
        icon: 'i-mdi-check-all',
        count: counts.completed,
        tone: 'success',
      },
    ];
  });
  const passesSpecialEquipmentFilter = (
    need: NeededItemTaskObjective | NeededItemHideoutModule
  ): boolean => {
    const applySpecialEquipmentFilter =
      hideNonFirSpecialEquipment.value && itemsFullLoaded.value === true;
    return (
      need.needType !== 'taskObjective' ||
      !applySpecialEquipmentFilter ||
      !isNonFirSpecialEquipment(need as NeededItemTaskObjective)
    );
  };
  const passesKappaFilter = (need: NeededItemTaskObjective | NeededItemHideoutModule): boolean => {
    if (need.needType !== 'taskObjective') {
      return true;
    }
    const task = metadataStore.getTaskById(need.taskId);
    return task?.kappaRequired === true;
  };
  const taskNeedCount = (need: NeededItemTaskObjective, count: number): number =>
    isCompletedHandover(need)
      ? count
      : Math.min(tarkovStore.getObjectiveCount(need.id) ?? 0, count);
  const passesOwnershipFilter = (
    item: NeededItemTaskObjective | NeededItemHideoutModule
  ): boolean => {
    // A teammate-only need is listed because a teammate still lacks it, so the
    // user's own count does not make it owned.
    if (!countsInCurrentView(item)) return true;
    const count = neededCountOf(item);
    const currentCount =
      item.needType === 'taskObjective'
        ? taskNeedCount(item, count)
        : tarkovStore.getHideoutPartCount(item.id);
    return (currentCount ?? 0) < count;
  };
  const passesTeamFilter = (item: NeededItemTaskObjective | NeededItemHideoutModule): boolean => {
    const teamId = getNeedTeamId(item);
    if (!teamId) {
      return true;
    }
    return progressStore.getTeamIndex(teamId) === 'self';
  };
  const passesCompletionFilter = (
    item: NeededItemTaskObjective | NeededItemHideoutModule
  ): boolean => {
    if (activeFilter.value === 'completed') return isCompletedNeed(item);
    if (isParentCompleted(item)) return false;
    if (item.needType === 'taskObjective' && isCompletedHandover(item)) {
      return neededByTeammate(item);
    }
    return true;
  };
  const passesTypeFilter = (item: NeededItemTaskObjective | NeededItemHideoutModule): boolean => {
    if (activeFilter.value === 'tasks') {
      return item.needType === 'taskObjective';
    }
    if (activeFilter.value === 'hideout') {
      return item.needType === 'hideoutModule';
    }
    return true;
  };
  const passesFirFilter = (item: NeededItemTaskObjective | NeededItemHideoutModule): boolean => {
    if (firFilter.value === 'fir') {
      return item.foundInRaid === true;
    }
    if (firFilter.value === 'non-fir') {
      return !item.foundInRaid;
    }
    return true;
  };
  const passesKappaToggleFilter = (
    item: NeededItemTaskObjective | NeededItemHideoutModule
  ): boolean => {
    return !kappaOnly.value || passesKappaFilter(item);
  };
  const passesOwnershipToggleFilter = (
    item: NeededItemTaskObjective | NeededItemHideoutModule
  ): boolean => {
    return !hideOwned.value || passesOwnershipFilter(item);
  };
  const passesTeamToggleFilter = (
    item: NeededItemTaskObjective | NeededItemHideoutModule
  ): boolean => {
    return !hideTeamItems.value || passesTeamFilter(item);
  };
  /**
   * Task objectives match their task's name, and pooled "any of these"
   * objectives also match any valid turn-in item, not just the primary/cycled
   * one, so searching e.g. "Augmentin" surfaces the quest.
   */
  const taskMatchesSearch = (taskObjective: NeededItemTaskObjective): boolean => {
    if (findAcceptedItemMatchIndex(taskObjective.acceptedItems, search.value) !== -1) {
      return true;
    }
    const task = metadataStore.getTaskById(taskObjective.taskId);
    return Boolean(task?.name && fuzzyMatch(task.name, search.value));
  };
  const stationLevelMatchesSearch = (stationName: string, level: number): boolean => {
    const stationWithLevel = `${stationName} ${level}`;
    const stationWithLevelText = `${stationName} level ${level}`;
    return (
      fuzzyMatch(stationWithLevel, search.value) || fuzzyMatch(stationWithLevelText, search.value)
    );
  };
  const stationMatchesSearch = (need: NeededItemHideoutModule): boolean => {
    const station = metadataStore.getStationById(need.hideoutModule.stationId);
    const stationName = station?.name;
    if (!stationName) return false;
    if (fuzzyMatch(stationName, search.value)) return true;
    return stationLevelMatchesSearch(stationName, need.hideoutModule.level);
  };
  // An empty search matches every item (fuzzyMatch treats an empty query as a
  // wildcard), so the item-name check doubles as the empty-search early-out.
  const passesSearchFilter = (item: NeededItemTaskObjective | NeededItemHideoutModule): boolean => {
    if (itemMatchesQuery(getNeededItemData(item), search.value)) return true;
    if (item.needType === 'taskObjective') return taskMatchesSearch(item);
    if (item.needType === 'hideoutModule') return stationMatchesSearch(item);
    return false;
  };
  // Every view filter except ownership and search. The fuzzy search is the costly check, so
  // it always runs after these.
  const cheapViewFilters = [
    passesCompletionFilter,
    passesTypeFilter,
    passesFirFilter,
    passesSpecialEquipmentFilter,
    passesKappaToggleFilter,
    passesTeamToggleFilter,
  ];
  const passesCheapViewFilters = (item: NeededItemTaskObjective | NeededItemHideoutModule) =>
    cheapViewFilters.every((passes) => passes(item));
  // Every view filter except ownership, with search last. The grouped details modal uses this
  // set so its Smart Fill targets do not disappear while counts change.
  const passesViewFilters = (item: NeededItemTaskObjective | NeededItemHideoutModule) =>
    passesCheapViewFilters(item) && passesSearchFilter(item);
  // One pass over the list instead of a chain of array copies; owned needs skip the search.
  const filteredItems = computed(() => {
    const startedAt = perfDebug.value ? perfNow() : 0;
    const result = allItems.value.filter(
      (item) =>
        passesCheapViewFilters(item) &&
        passesOwnershipToggleFilter(item) &&
        passesSearchFilter(item)
    );
    const sorted = sortNeededItems(result);
    if (perfDebug.value) {
      logPerf('filtered-items', {
        activeFilter: activeFilter.value,
        firFilter: firFilter.value,
        hideOwned: hideOwned.value,
        hideTeamItems: hideTeamItems.value,
        hideNonFirSpecialEquipment: hideNonFirSpecialEquipment.value,
        inputItems: allItems.value.length,
        kappaOnly: kappaOnly.value,
        ms: roundPerfMs(perfNow() - startedAt),
        outputItems: sorted.length,
        searchLength: search.value.length,
      });
    }
    return sorted;
  });
  type GroupedNeededItemAccumulator = Omit<GroupedNeededItem, 'total' | 'currentCount'>;
  type GroupTarget = { id: string; data: TarkovItem; name: string };
  const canGroupItem = (item: TarkovItem | undefined): item is TarkovItem & { name: string } =>
    Boolean(item?.id && item?.name);
  const groupEntryName = (item: TarkovItem | undefined): string | undefined => {
    if (!item) return undefined;
    return item.name || item.shortName;
  };
  const toGroupTarget = (item: TarkovItem | undefined): GroupTarget | null => {
    const name = groupEntryName(item);
    if (!item?.id || !name) return null;
    return { id: item.id, data: item, name };
  };
  /**
   * Returns the search-matched accepted item of a pooled "any of these"
   * objective, or undefined when the search did not match one of its accepted
   * items. Uses the same name-or-short-name matching as the search filter and
   * the display pin so all three stay consistent.
   */
  const findAcceptedGroupMatch = (need: NeededItemTaskObjective): TarkovItem | undefined => {
    const matchIndex = findAcceptedItemMatchIndex(need.acceptedItems, search.value);
    if (matchIndex < 0) return undefined;
    return need.acceptedItems?.[matchIndex];
  };
  /**
   * Resolves the item a need is grouped and registered under in the grouped
   * view. When searching, a pooled "any of these" objective that matched an
   * accepted item is grouped under that matched turn-in item (identified by
   * name or short name, mirroring the search match) so it is the visible
   * entry; without an accepted match the primary item stays canonical under
   * the grouped-view rule that nameless items are not grouped.
   */
  const resolveGroupTarget = (
    need: NeededItemTaskObjective | NeededItemHideoutModule
  ): GroupTarget | null => {
    const acceptedTarget =
      need.needType === 'taskObjective' ? toGroupTarget(findAcceptedGroupMatch(need)) : null;
    if (acceptedTarget) return acceptedTarget;
    const primaryData = getNeededItemData(need);
    if (!canGroupItem(primaryData)) return null;
    return { id: primaryData.id, data: primaryData, name: primaryData.name };
  };
  type GroupedNeed = {
    need: NeededItemTaskObjective | NeededItemHideoutModule;
    target: GroupTarget;
  };
  const isAcceptedRekey = ({ need, target }: GroupedNeed): boolean =>
    target.id !== getNeededItemData(need)?.id;
  /**
   * Needs paired with their combined-view group. A pooled objective re-keyed
   * under a searched accepted item only joins that group when the item has no
   * direct needs of its own; otherwise a broad pool (e.g. "sell 75 of any
   * item") would inflate the searched item's total and Smart Fill targets.
   */
  const resolveGroupedNeeds = (
    needs: (NeededItemTaskObjective | NeededItemHideoutModule)[],
    suppressionNeeds = needs
  ): GroupedNeed[] => {
    const resolved = needs.flatMap((need) => {
      const target = resolveGroupTarget(need);
      return target ? [{ need, target }] : [];
    });
    const directIds = new Set(
      suppressionNeeds.flatMap((need) => {
        const target = resolveGroupTarget(need);
        return target && target.id === getNeededItemData(need)?.id ? [target.id] : [];
      })
    );
    return resolved.filter((entry) => !isAcceptedRekey(entry) || !directIds.has(entry.target.id));
  };
  const selfFilteredItems = computed(() => filteredItems.value.filter(countsInCurrentView));
  const groupedNeeds = computed((): GroupedNeed[] => resolveGroupedNeeds(selfFilteredItems.value));
  // Needs folded into the Group by item groups; teammate-only needs are not among them.
  const groupedNeedCount = computed(() => groupedNeeds.value.length);
  const groupedItems = computed((): GroupedNeededItem[] => {
    const startedAt = perfDebug.value ? perfNow() : 0;
    const groups = new Map<string, GroupedNeededItemAccumulator>();
    for (const { need, target } of groupedNeeds.value) {
      const { id: itemId, data: itemData, name: itemName } = target;
      const existingGroup = groups.get(itemId);
      if (!existingGroup) {
        groups.set(itemId, {
          item: {
            id: itemData.id,
            name: itemName,
            iconLink: itemData.iconLink,
            image512pxLink: itemData.image512pxLink,
            backgroundColor: itemData.backgroundColor,
            wikiLink: itemData.wikiLink,
            link: itemData.link,
          },
          taskFir: 0,
          taskFirCurrent: 0,
          taskNonFir: 0,
          taskNonFirCurrent: 0,
          hideoutFir: 0,
          hideoutFirCurrent: 0,
          hideoutNonFir: 0,
          hideoutNonFirCurrent: 0,
        });
      }
      const group = groups.get(itemId)!;
      const count = neededCountOf(need);
      let needCurrentCount: number;
      if (need.needType === 'taskObjective') {
        needCurrentCount = taskNeedCount(need, count);
        if (need.foundInRaid) {
          group.taskFir += count;
          group.taskFirCurrent += needCurrentCount;
        } else {
          group.taskNonFir += count;
          group.taskNonFirCurrent += needCurrentCount;
        }
      } else {
        const hideoutPartCount = tarkovStore.getHideoutPartCount(need.id);
        needCurrentCount = Math.min(hideoutPartCount ?? 0, count);
        if (need.foundInRaid) {
          group.hideoutFir += count;
          group.hideoutFirCurrent += needCurrentCount;
        } else {
          group.hideoutNonFir += count;
          group.hideoutNonFirCurrent += needCurrentCount;
        }
      }
    }
    const mapped = Array.from(groups.values()).map((group) => ({
      ...group,
      total: group.taskFir + group.taskNonFir + group.hideoutFir + group.hideoutNonFir,
      currentCount:
        group.taskFirCurrent +
        group.taskNonFirCurrent +
        group.hideoutFirCurrent +
        group.hideoutNonFirCurrent,
    }));
    const sorted = sortGroupedItems(mapped);
    if (perfDebug.value) {
      logPerf('grouped-items', {
        inputItems: filteredItems.value.length,
        ms: roundPerfMs(perfNow() - startedAt),
        outputItems: sorted.length,
      });
    }
    return sorted;
  });
  const objectivesByItemId = computed(() => {
    const startedAt = perfDebug.value ? perfNow() : 0;
    // Keep the modal's Smart Fill targets stable when item progress changes.
    // Ownership filtering is count-based, so build this from the same view
    // filters as `filteredItems` except `passesOwnershipToggleFilter`.
    const modalNeeds = allItems.value.filter(
      (item) => passesViewFilters(item) && countsInCurrentView(item)
    );
    const map = new Map<
      string,
      {
        taskObjectives: NeededItemTaskObjective[];
        hideoutModules: NeededItemHideoutModule[];
      }
    >();
    for (const { need, target } of resolveGroupedNeeds(modalNeeds, selfFilteredItems.value)) {
      const itemId = target.id;
      if (!map.has(itemId)) {
        map.set(itemId, { taskObjectives: [], hideoutModules: [] });
      }
      const entry = map.get(itemId)!;
      if (need.needType === 'taskObjective') {
        entry.taskObjectives.push(need as NeededItemTaskObjective);
      } else {
        entry.hideoutModules.push(need as NeededItemHideoutModule);
      }
    }
    if (perfDebug.value) {
      logPerf('objectives-by-item-id', {
        groups: map.size,
        inputItems: modalNeeds.length,
        ms: roundPerfMs(perfNow() - startedAt),
      });
    }
    return map;
  });
  const displayItems = computed(() => {
    if (groupByItem.value) {
      return groupedItems.value;
    }
    return filteredItems.value;
  });
  return {
    activeFilter,
    firFilter,
    groupByItem,
    hideNonFirSpecialEquipment,
    hideTeamItems,
    kappaOnly,
    hideOwned,
    sortBy,
    sortDirection,
    viewMode,
    allItems,
    filteredItems,
    groupedItems,
    groupedNeedCount,
    displayItems,
    objectivesByItemId,
    filterTabsWithCounts,
    itemsReady,
    stashImportReady,
    itemsError,
    itemsFullLoaded,
    ensureNeededItemsData,
    queueFullItemsLoad,
  };
}
