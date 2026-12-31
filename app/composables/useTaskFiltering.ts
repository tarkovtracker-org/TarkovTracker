import { useSafeLocale } from '@/composables/i18nHelpers';
import { useTaskAccountScope } from '@/composables/useTaskAccountScope';
import { useTaskCounts } from '@/composables/useTaskCounts';
import {
  appendMissingTasks,
  countShared,
  formatStageTimings,
  getTaskObjectives,
  indexTasksByObjectiveMap,
  isGlobalTask,
  isObjectiveOnMap,
  isRaidRelevantObjective,
  resolveMapViewIds,
  taskHasMap,
} from '@/features/tasks/taskListFiltering';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { useProgressStore } from '@/stores/useProgress';
import { useTarkovStore } from '@/stores/useTarkov';
import { isAllUsersView, TASK_SECONDARY_VIEWS } from '@/types/taskFilter';
import {
  getAllUsersTraderRank,
  getUserTraderRank,
  isAvailableTeamTask,
  matchesAllUsersView,
  type TeamTaskStatus,
} from '@/utils/allUsersTaskStatus';
import { TRADER_ORDER } from '@/utils/constants';
import { logger } from '@/utils/logger';
import { perfEnabled, perfEnd, perfNow, perfStart } from '@/utils/perf';
import {
  resolveImpactTeamIds,
  buildTraderOrderMap as createTraderOrderMap,
  sortTasks as sortTaskList,
} from '@/utils/tasks/sort';
import {
  buildTaskTypeFilterOptions,
  filterTasksByDisplaySettings,
  filterTasksByTypeSettings as filterTasksByTypeSettingsUtil,
} from '@/utils/taskTypeFilters';
import { countsHiddenTasksInView } from '@/utils/traderTaskCounts';
import type { Task } from '@/types/tarkov';
import type {
  MapMemberCount,
  MapTaskCount,
  MergedMap,
  TaskFilterAndSortOptions,
  TaskFilterOptions,
  TaskPrimaryView,
  TaskSecondaryView,
} from '@/types/taskFilter';
import type { TaskSortDirection, TaskSortMode } from '@/types/taskSort';
type AllUsersTaskBuilder = (task: Task, statuses: TeamTaskStatus[]) => Task | null;
type MapFilterOptions = {
  hideMapObjectiveCompleteTasks?: boolean;
  userView?: string;
  secondaryView?: TaskSecondaryView;
  hideGlobalTasksOverride?: boolean;
};
type MapCountOptions = {
  hideGlobalTasks: boolean;
  userView: string;
  secondaryView: TaskSecondaryView;
  hideCompleted?: boolean;
};
type MapTaskIndex = {
  mapIds: ReadonlyMap<string, ReadonlySet<string>>;
  globalIds: ReadonlySet<string>;
};
export function useTaskFiltering() {
  const locale = useSafeLocale();
  const {
    isTeamMap,
    matchesMember,
    teamMapAccounts,
    sharedByAll,
    shownTeamStores,
    shownMemberIds,
  } = useTaskAccountScope();
  const progressStore = useProgressStore();
  const metadataStore = useMetadataStore();
  const preferencesStore = usePreferencesStore();
  const tarkovStore = useTarkovStore();
  /**
   * Execute a function and return [result, elapsedMs].
   * When perf is disabled, elapsedMs is 0 to avoid overhead.
   */
  const timed = <T>(fn: () => T, perfOn: boolean): [T, number] => {
    if (!perfOn) {
      return [fn(), 0];
    }
    const t0 = perfNow();
    const result = fn();
    return [result, perfNow() - t0];
  };
  /** Milliseconds since `start`; 0 when perf is disabled, so the clock is not read. */
  const elapsedSince = (start: number, perfOn: boolean): number => (perfOn ? perfNow() - start : 0);
  const reloadingTasks = ref(false);
  const visibleTasks = shallowRef<Task[]>([]);
  // Cached trader order map to avoid rebuilding on every sort
  let cachedTraderOrderMap: Map<string, number> | null = null;
  let cachedTradersRef: typeof metadataStore.traders | null = null;
  const isTaskUnlockedFor = (taskId: string, teamId: string): boolean =>
    progressStore.unlockedTasks?.[taskId]?.[teamId] === true;
  const areAllMapObjectivesComplete = (
    task: Task,
    mapIds: string[],
    userView: string,
    secondaryView: TaskSecondaryView = 'all'
  ): boolean => {
    const objectives = getTaskObjectives(task);
    const mapObjectives = objectives.filter((objective) => isObjectiveOnMap(objective, mapIds));
    if (mapObjectives.length === 0) return false;
    if (isAllUsersView(userView)) {
      const teamIds = Object.keys(shownTeamStores());
      let relevantTeamIds = getRelevantTeamIds(task, teamIds);
      if (secondaryView === 'available') {
        relevantTeamIds = relevantTeamIds.filter((teamId) => {
          const status = progressStore.getTaskStatus(teamId, task.id);
          const isUnlocked = progressStore.unlockedTasks?.[task.id]?.[teamId] === true;
          return isUnlocked && status === 'incomplete';
        });
      }
      if (relevantTeamIds.length === 0) return false;
      return mapObjectives.every((obj) => {
        const completions = progressStore.objectiveCompletions[obj.id] || {};
        return relevantTeamIds.every((teamId) => completions[teamId] === true);
      });
    }
    return mapObjectives.every((obj) => {
      const completions = progressStore.objectiveCompletions[obj.id] || {};
      return completions[userView] === true;
    });
  };
  const filterListTasksByTraders = (taskList: Task[], selectedIds?: readonly string[]): Task[] => {
    if (!selectedIds?.length) return taskList;
    const traderIds = new Set(selectedIds);
    return taskList.filter((task) => traderIds.has(task.trader?.id ?? ''));
  };
  const filterTasksByView = (
    taskList: Task[],
    primaryView: TaskPrimaryView,
    mapView: string,
    traderView: string,
    mergedMaps: MergedMap[],
    options?: {
      traderIds?: readonly string[];
      hideMapObjectiveCompleteTasks?: boolean;
      hideGlobalTasksOverride?: boolean;
      userView?: string;
      secondaryView?: TaskSecondaryView;
    }
  ): Task[] => {
    if (primaryView === 'maps') {
      return filterTasksByMap(taskList, mapView, mergedMaps, options);
    }
    if (primaryView === 'traders') {
      return taskList.filter((task) => task.trader?.id === traderView);
    }
    return primaryView === 'all'
      ? filterListTasksByTraders(taskList, options?.traderIds)
      : taskList;
  };
  /** Matches map tasks to hide because every objective on the selected maps is complete. */
  const completedMapTaskMatcher = (
    mapIds: string[],
    options: MapFilterOptions = {}
  ): ((task: Task) => boolean) => {
    if (!options.hideMapObjectiveCompleteTasks) return () => false;
    const userView = options.userView ?? 'self';
    const secondaryView = options.secondaryView ?? 'all';
    return (task) => areAllMapObjectivesComplete(task, mapIds, userView, secondaryView);
  };
  /** Tasks with objectives on the selected map view, then global tasks unless they are hidden. */
  const filterTasksByMap = (
    taskList: Task[],
    mapView: string,
    mergedMaps: MergedMap[],
    options?: MapFilterOptions
  ): Task[] => {
    const hideGlobalTasks = options?.hideGlobalTasksOverride ?? preferencesStore.getHideGlobalTasks;
    const mapIds = resolveMapViewIds(mapView, mergedMaps);
    const isHiddenAsComplete = completedMapTaskMatcher(mapIds, options);
    const mapTasks = taskList.filter(
      (task) => taskHasMap(task, mapIds) && !isHiddenAsComplete(task)
    );
    return hideGlobalTasks ? mapTasks : appendMissingTasks(mapTasks, taskList.filter(isGlobalTask));
  };
  /**
   * Check if a task is invalid (permanently blocked) for a user
   */
  const allVisibleTeamIds = (): string[] => Object.keys(shownTeamStores());
  const isTaskInvalidForTeams = (taskId: string, teamIds: string[]): boolean =>
    teamIds.every((teamId) => progressStore.invalidTasks?.[taskId]?.[teamId] === true);
  const isUserTaskInvalid = (taskId: string, userId: string): boolean =>
    isTaskInvalidForTeams(taskId, [userId]);
  const areAllUsersTaskInvalid = (taskId: string, teamIds: string[]): boolean =>
    isTaskInvalidForTeams(taskId, teamIds);
  /**
   * Filter tasks by status (available, locked, completed) and user view
   */
  const filterTasksByStatus = (
    taskList: Task[],
    secondaryView: TaskSecondaryView,
    userView: string
  ): Task[] => {
    if (isAllUsersView(userView)) {
      return filterTasksForAllUsers(taskList, secondaryView);
    }
    return filterTasksForUser(taskList, secondaryView, userView);
  };
  const getRelevantTeamIds = (task: Task, teamIds: string[]): string[] =>
    teamIds.filter((teamId) => matchesMember(task, teamId));
  /**
   * Helper to get task status for a team member
   */
  const getTaskStatus = (taskId: string, teamId: string): TeamTaskStatus => {
    const isUnlocked = progressStore.unlockedTasks?.[taskId]?.[teamId] === true;
    const status = progressStore.getTaskStatus(teamId, taskId);
    return {
      teamId,
      isUnlocked,
      isCompleted: status === 'completed',
      isFailed: status === 'failed',
    };
  };
  const getUserTaskStatus = (taskId: string, userView: string) => {
    const status = progressStore.getTaskStatus(userView, taskId);
    return {
      isCompleted: status === 'completed',
      isFailed: status === 'failed',
    };
  };
  const getUsersWithStatus = (
    statuses: TeamTaskStatus[],
    predicate: (status: TeamTaskStatus) => boolean
  ): string[] =>
    statuses.filter(predicate).map(({ teamId }) => progressStore.getDisplayName(teamId));
  const isInvalidForStatuses = (task: Task, statuses: TeamTaskStatus[]): boolean =>
    areAllUsersTaskInvalid(
      task.id,
      statuses.map(({ teamId }) => teamId)
    );
  const allUsersTaskBuilders: Record<TaskSecondaryView, AllUsersTaskBuilder> = {
    all: (task, statuses) => ({
      ...task,
      neededBy: getUsersWithStatus(statuses, isAvailableTeamTask),
    }),
    available: (task, statuses) => {
      if (!matchesAllUsersView('available', statuses, isInvalidForStatuses(task, statuses))) {
        return null;
      }
      const usersWhoNeedTask = getUsersWithStatus(statuses, isAvailableTeamTask);
      if (usersWhoNeedTask.length > 1) {
        logger.debug(
          `[TaskFiltering] Task "${task.name}" needed by multiple users:`,
          usersWhoNeedTask
        );
      }
      return { ...task, neededBy: usersWhoNeedTask };
    },
    failed: (task, statuses) =>
      matchesAllUsersView('failed', statuses, isInvalidForStatuses(task, statuses))
        ? { ...task, neededBy: [] }
        : null,
    locked: (task, statuses) =>
      matchesAllUsersView('locked', statuses, isInvalidForStatuses(task, statuses))
        ? { ...task, neededBy: [] }
        : null,
    completed: (task, statuses) =>
      matchesAllUsersView('completed', statuses, isInvalidForStatuses(task, statuses))
        ? { ...task, neededBy: [] }
        : null,
  };
  /**
   * Filter tasks for all team members view
   */
  const getVisibleAllUsersTask = (
    task: Task,
    teamIds: string[],
    secondaryView: TaskSecondaryView
  ): Task | null => {
    const relevantTeamIds = getRelevantTeamIds(task, teamIds);
    if (relevantTeamIds.length === 0) return null;
    const taskStatuses = relevantTeamIds.map((teamId) => getTaskStatus(task.id, teamId));
    return allUsersTaskBuilders[secondaryView](task, taskStatuses);
  };
  const filterTasksForAllUsers = (taskList: Task[], secondaryView: TaskSecondaryView): Task[] => {
    const teamIds = Object.keys(shownTeamStores());
    logger.debug('[TaskFiltering] Filtering for all users. Visible team IDs:', teamIds);
    return taskList
      .map((task) => getVisibleAllUsersTask(task, teamIds, secondaryView))
      .filter((task): task is Task => task !== null);
  };
  /**
   * Filter tasks for specific user
   */
  const filterTasksForUser = (
    taskList: Task[],
    secondaryView: TaskSecondaryView,
    userView: string
  ): Task[] => {
    logger.debug('[TaskFiltering] Filtering for specific user:', {
      userView,
      secondaryView,
      totalTasks: taskList.length,
    });
    let filtered = taskList;
    switch (secondaryView) {
      case 'available':
        filtered = filtered.filter((task) => {
          if (isUserTaskInvalid(task.id, userView)) return false;
          const isUnlocked = isTaskUnlockedFor(task.id, userView);
          const { isCompleted, isFailed } = getUserTaskStatus(task.id, userView);
          return isUnlocked && !isCompleted && !isFailed;
        });
        break;
      case 'failed':
        filtered = filtered.filter((task) => getUserTaskStatus(task.id, userView).isFailed);
        break;
      case 'locked':
        filtered = filtered.filter((task) => {
          if (isUserTaskInvalid(task.id, userView)) return false;
          const { isCompleted, isFailed } = getUserTaskStatus(task.id, userView);
          const isUnlocked = isTaskUnlockedFor(task.id, userView);
          return !isCompleted && !isFailed && !isUnlocked;
        });
        break;
      case 'completed':
        filtered = filtered.filter((task) => {
          const { isCompleted, isFailed } = getUserTaskStatus(task.id, userView);
          return isCompleted && !isFailed;
        });
        break;
      case 'all':
        break;
    }
    const withFaction = filtered.filter((task) => matchesMember(task, userView));
    logger.debug('[TaskFiltering] Filtered results:', {
      userView,
      beforeFaction: filtered.length,
      afterFaction: withFaction.length,
      faction: progressStore.playerFaction[userView],
    });
    return withFaction;
  };
  /**
   * Filter tasks by type settings (Kappa, Lightkeeper, non-special)
   * Uses OR logic: show task if it matches ANY enabled category
   * Also filters out tasks not available for the user's game edition
   */
  const getTaskTypeOptions = () =>
    buildTaskTypeFilterOptions(preferencesStore, tarkovStore, metadataStore);
  const filterTasksByTypeSettings = (taskList: Task[]): Task[] =>
    isTeamMap.value
      ? filterTasksByDisplaySettings(taskList, getTaskTypeOptions())
      : filterTasksByTypeSettingsUtil(taskList, getTaskTypeOptions());
  const taskHasRequiredKeys = (task: Task): boolean => (task.requiredKeys?.length ?? 0) > 0;
  const shouldApplyRequiredKeysFilter = (): boolean =>
    preferencesStore.getOnlyTasksWithRequiredKeys && metadataStore.tasksObjectivesHydrated;
  const filterTasksByRequiredKeysSetting = (taskList: Task[]): Task[] => {
    if (!shouldApplyRequiredKeysFilter()) {
      return taskList;
    }
    return taskList.filter(taskHasRequiredKeys);
  };
  /** Tasks passing every filter for one status and player view, before narrowing to a map. */
  const eligibleMapTasks = (tasks: Task[], userView: string, secondaryView: TaskSecondaryView) => {
    const withStatus = filterTasksByStatus(
      filterTasksByTypeSettings(tasks),
      secondaryView,
      userView
    );
    const shared = filterSharedByAllTasks(
      filterTasksByRequiredKeysSetting(withStatus),
      userView,
      secondaryView
    );
    if (countsHiddenTasksInView(secondaryView)) return shared;
    const hidden = new Set(preferencesStore.getHiddenTaskIds);
    return shared.filter((task) => !hidden.has(task.id));
  };
  /** Task IDs shown on each map, matching what the list shows there. */
  const indexMapTasks = (
    mergedMaps: MergedMap[],
    tasks: Task[],
    { hideGlobalTasks, userView, secondaryView, hideCompleted }: MapCountOptions
  ): MapTaskIndex => {
    const eligible = eligibleMapTasks(tasks, userView, secondaryView);
    const { byMap, globalIds } = indexTasksByObjectiveMap(eligible, hideGlobalTasks);
    const mapIds = new Map<string, Set<string>>();
    for (const map of mergedMaps) {
      const ids = map.mergedIds || [map.id];
      const isHiddenAsComplete = completedMapTaskMatcher(ids, {
        hideMapObjectiveCompleteTasks: hideCompleted,
        userView,
        secondaryView,
      });
      const matching = ids.flatMap((id) => byMap.get(id) ?? []);
      const shown = matching.filter((task) => !isHiddenAsComplete(task)).map((task) => task.id);
      mapIds.set(map.id, new Set(shown));
    }
    return { mapIds, globalIds };
  };
  /** Each shown member's share of a map's tasks; a shared task counts once for everyone on it. */
  const countMembers = (
    index: MapTaskIndex,
    memberIndexes: ReadonlyMap<string, MapTaskIndex>,
    mapId: string
  ): MapMemberCount[] =>
    [...memberIndexes].map(([id, member]) => ({
      id,
      count:
        countShared(index.mapIds.get(mapId), member.mapIds.get(mapId)) +
        countShared(index.globalIds, member.globalIds),
    }));
  /**
   * What every map badge counts: distinct tasks on that map, how many of them can be done on any
   * map, and each member's share when the view combines several people.
   */
  const calculateMapTaskCounts = (
    mergedMaps: MergedMap[],
    tasks: Task[],
    options: MapCountOptions
  ): Record<string, MapTaskCount> => {
    const perfTimer = perfStart('[Tasks] calculateMapTaskCounts', {
      tasks: tasks.length,
      maps: mergedMaps.length,
      ...options,
    });
    const index = indexMapTasks(mergedMaps, tasks, options);
    const members = isAllUsersView(options.userView) ? shownMemberIds() : [];
    const memberIndexes = new Map(
      (members.length > 1 ? members : []).map((userView) => [
        userView,
        indexMapTasks(mergedMaps, tasks, { ...options, userView }),
      ])
    );
    const counts = Object.fromEntries(
      [...index.mapIds].map(([mapId, ids]) => [
        mapId,
        {
          total: ids.size + index.globalIds.size,
          anyMap: index.globalIds.size,
          members: countMembers(index, memberIndexes, mapId),
        },
      ])
    );
    perfEnd(perfTimer, { mapsWithCounts: index.mapIds.size });
    return counts;
  };
  /** Distinct tasks across every listed map for each status; a task on several maps counts once. */
  const calculateMapStatusCounts = (
    mergedMaps: MergedMap[],
    tasks: Task[],
    options: Omit<MapCountOptions, 'secondaryView'>
  ): Record<TaskSecondaryView, number> => {
    const countStatus = (secondaryView: TaskSecondaryView) => {
      const { mapIds, globalIds } = indexMapTasks(mergedMaps, tasks, { ...options, secondaryView });
      return new Set([...globalIds, ...[...mapIds.values()].flatMap((ids) => [...ids])]).size;
    };
    return Object.fromEntries(
      TASK_SECONDARY_VIEWS.map((status) => [status, countStatus(status)])
    ) as Record<TaskSecondaryView, number>;
  };
  /**
   * Get cached trader order map, rebuilding only when traders change
   */
  const getTraderOrderMap = (): Map<string, number> => {
    const traders = metadataStore.traders;
    // Use reference equality to detect changes in traders array
    if (cachedTraderOrderMap && cachedTradersRef === traders) {
      return cachedTraderOrderMap;
    }
    cachedTraderOrderMap = createTraderOrderMap(metadataStore.traders ?? [], TRADER_ORDER);
    cachedTradersRef = traders;
    return cachedTraderOrderMap;
  };
  /**
   * Reset the trader order map cache (call when traders are reloaded)
   */
  const resetTraderOrderMapCache = () => {
    cachedTraderOrderMap = null;
    cachedTradersRef = null;
  };
  const getAllUsersTraderStatusRank = (task: Task): number => {
    const relevantTeamIds = getRelevantTeamIds(task, allVisibleTeamIds());
    return getAllUsersTraderRank(
      relevantTeamIds.map((teamId) => getTaskStatus(task.id, teamId)),
      areAllUsersTaskInvalid(task.id, relevantTeamIds)
    );
  };
  const getUserTraderStatusRank = (task: Task, userView: string): number =>
    getUserTraderRank({
      ...getUserTaskStatus(task.id, userView),
      isUnlocked: progressStore.unlockedTasks?.[task.id]?.[userView] === true,
      isInvalid: isUserTaskInvalid(task.id, userView),
    });
  const getTraderStatusSortRank = (task: Task, userView: string): number =>
    isAllUsersView(userView)
      ? getAllUsersTraderStatusRank(task)
      : getUserTraderStatusRank(task, userView);
  const groupTraderTasksByStatus = (taskList: Task[], userView: string): Task[] => {
    // All-user tasks reach this point only after filtering retained at least one relevant teammate.
    const sortByStatusRank = (tasks: Task[]): Task[] =>
      tasks
        .map((task, index) => ({
          index,
          rank: getTraderStatusSortRank(task, userView),
          task,
        }))
        .sort((a, b) => {
          if (a.rank !== b.rank) {
            return a.rank - b.rank;
          }
          return a.index - b.index;
        })
        .map(({ task }) => task);
    const pinnedIdSet = new Set(preferencesStore.getPinnedTaskIds);
    const pinnedTasks: Task[] = [];
    const unpinnedTasks: Task[] = [];
    taskList.forEach((task) => {
      if (pinnedIdSet.has(task.id)) {
        pinnedTasks.push(task);
        return;
      }
      unpinnedTasks.push(task);
    });
    return [...sortByStatusRank(pinnedTasks), ...sortByStatusRank(unpinnedTasks)];
  };
  const reorderMapViewTasks = (taskList: Task[]): Task[] => {
    const pinnedIdSet = new Set(preferencesStore.getPinnedTaskIds);
    const pinned: Task[] = [];
    const mapSpecific: Task[] = [];
    const global: Task[] = [];
    taskList.forEach((task) => {
      if (pinnedIdSet.has(task.id)) {
        pinned.push(task);
        return;
      }
      if (isGlobalTask(task)) {
        global.push(task);
        return;
      }
      mapSpecific.push(task);
    });
    return [...pinned, ...mapSpecific, ...global];
  };
  const shouldFilterImpact = (sortMode: TaskSortMode) =>
    sortMode === 'impact' && preferencesStore.getRespectTaskFiltersForImpact;
  const sortTasks = (
    taskList: Task[],
    userView: string,
    sortMode: TaskSortMode,
    sortDirection: TaskSortDirection
  ): Task[] => {
    const pinnedIds = preferencesStore.getPinnedTaskIds;
    // Partition tasks into pinned and unpinned
    const pinnedTasks: Task[] = [];
    const unpinnedTasks: Task[] = [];
    for (const task of taskList) {
      if (pinnedIds.includes(task.id)) {
        pinnedTasks.push(task);
      } else {
        unpinnedTasks.push(task);
      }
    }
    const impactEligibleTaskIds = shouldFilterImpact(sortMode)
      ? new Set(
          filterTasksByRequiredKeysSetting(filterTasksByTypeSettings(metadataStore.tasks)).map(
            (task) => task.id
          )
        )
      : undefined;
    const applySort = (tasks: Task[]) =>
      sortTaskList(tasks, sortMode, sortDirection, {
        locale: locale.value,
        evaluations: progressStore.taskEvaluations,
        teamIds: isAllUsersView(userView) ? Object.keys(shownTeamStores()) : [userView],
        traderOrderMap: getTraderOrderMap(),
        defaultTraderOrder: TRADER_ORDER.length,
        progressData: {
          visibleTeamStores: shownTeamStores(),
          tasksCompletions: progressStore.tasksCompletions,
          tasksFailed: progressStore.tasksFailed,
          unlockedTasks: progressStore.unlockedTasks,
          impactTeamIds: resolveImpactTeamIds(userView, shownTeamStores()),
          impactEligibleTaskIds,
        },
      });
    return [...applySort(pinnedTasks), ...applySort(unpinnedTasks)];
  };
  const filterSharedByAllTasks = (
    taskList: Task[],
    userView: string,
    secondaryView: TaskSecondaryView
  ): Task[] => {
    if (
      !preferencesStore.getTaskSharedByAllOnly ||
      !isAllUsersView(userView) ||
      secondaryView !== 'available'
    ) {
      return taskList;
    }
    // Test the entire visible roster. Dropping ineligible players first makes exclusive tasks look shared.
    const teamIds = allVisibleTeamIds();
    return taskList.filter((task) => sharedByAll(task, teamIds));
  };
  const calculateFilteredTasksForOptions = (
    taskList: Task[],
    options: TaskFilterAndSortOptions,
    hideMapObjectiveCompleteTasks: boolean,
    overrides: { hideGlobalTasks?: boolean } = {}
  ): Task[] => {
    const { primaryView, secondaryView, userView, mapView, traderView, mergedMaps } = options;
    const viewFilterOptions = {
      traderIds: options.traderIds,
      hideMapObjectiveCompleteTasks,
      hideGlobalTasksOverride: overrides.hideGlobalTasks,
      userView,
      secondaryView,
    };
    const typeFilteredTasks = filterTasksByTypeSettings(taskList);
    const viewFilteredTasks = filterTasksByView(
      typeFilteredTasks,
      primaryView,
      mapView,
      traderView,
      mergedMaps,
      viewFilterOptions
    );
    const statusFilteredTasks = filterTasksByStatus(viewFilteredTasks, secondaryView, userView);
    const requiredKeysFilteredTasks = filterTasksByRequiredKeysSetting(statusFilteredTasks);
    return filterSharedByAllTasks(requiredKeysFilteredTasks, userView, secondaryView);
  };
  /** The team-shared filter only runs for the whole team, as in `filterSharedByAllTasks`. */
  const timedSharedFilter = (
    taskList: Task[],
    { userView, secondaryView }: TaskFilterOptions,
    perfOn: boolean
  ): [Task[], number] =>
    preferencesStore.getTaskSharedByAllOnly && isAllUsersView(userView)
      ? timed(() => filterSharedByAllTasks(taskList, userView, secondaryView), perfOn)
      : [taskList, 0];
  /** Runs the list filters in order, timing each stage for the perf log. */
  const filterVisibleTaskList = (
    taskList: Task[],
    options: TaskFilterAndSortOptions,
    perfOn: boolean
  ) => {
    const { primaryView, secondaryView, userView, mapView, traderView, mergedMaps } = options;
    const [afterType, filterTypeMs] = timed(() => filterTasksByTypeSettings(taskList), perfOn);
    const viewFilterOptions = {
      traderIds: options.traderIds,
      hideMapObjectiveCompleteTasks: preferencesStore.getHideCompletedMapObjectives,
      userView,
      secondaryView,
    };
    const [afterView, filterViewMs] = timed(
      () =>
        filterTasksByView(
          afterType,
          primaryView,
          mapView,
          traderView,
          mergedMaps,
          viewFilterOptions
        ),
      perfOn
    );
    const [afterStatus, filterStatusMs] = timed(
      () => filterTasksByStatus(afterView, secondaryView, userView),
      perfOn
    );
    const [afterRequiredKeys, filterRequiredKeysMs] = timed(
      () => filterTasksByRequiredKeysSetting(afterStatus),
      perfOn
    );
    const [afterShared, sharedFilterMs] = timedSharedFilter(afterRequiredKeys, options, perfOn);
    const timings = {
      filterTypeMs,
      filterViewMs,
      filterStatusMs,
      filterRequiredKeysMs,
      sharedFilterMs,
    };
    return { tasks: afterShared, timings };
  };
  /** Map views list map-specific tasks before global ones while global tasks are shown. */
  const shouldPrioritizeMapSpecificTasks = ({ primaryView, mapView }: TaskFilterOptions) =>
    primaryView === 'maps' && mapView !== 'all' && !preferencesStore.getHideGlobalTasks;
  /** Sorts the filtered list, then applies the view's status grouping and map ordering. */
  const arrangeVisibleTasks = (
    taskList: Task[],
    options: TaskFilterAndSortOptions,
    perfOn: boolean
  ) => {
    const { primaryView, secondaryView, userView, sortMode, sortDirection } = options;
    const [sorted, sortMs] = timed(
      () => sortTasks(taskList, userView, sortMode, sortDirection),
      perfOn
    );
    const shouldGroupTraderByStatus = primaryView === 'traders' && secondaryView === 'all';
    const [statusGrouped, statusGroupMs] = timed(
      () => (shouldGroupTraderByStatus ? groupTraderTasksByStatus(sorted, userView) : sorted),
      perfOn
    );
    const tasks = shouldPrioritizeMapSpecificTasks(options)
      ? reorderMapViewTasks(statusGrouped)
      : statusGrouped;
    return { tasks, timings: { sortMs, statusGroupMs } };
  };
  /**
   * Main function to update visible tasks based on all filters.
   * Uses TaskFilterAndSortOptions parameter object for cleaner API.
   */
  const updateVisibleTasks = async (
    options: TaskFilterAndSortOptions,
    tasksLoading: boolean
  ): Promise<void> => {
    const { primaryView, secondaryView, userView, mapView, traderView, sortMode, sortDirection } =
      options;
    const perfTimer = perfStart('[Tasks] updateVisibleTasks', {
      primaryView,
      secondaryView,
      userView,
      mapView,
      traderView,
      sortMode,
      sortDirection,
    });
    const perfOn = perfEnabled();
    const startOverall = perfOn ? perfNow() : 0;
    if (tasksLoading || !metadataStore.tasks.length) {
      perfEnd(perfTimer, {
        skipped: true,
        tasksLoading,
        tasks: metadataStore.tasks.length,
      });
      return;
    }
    reloadingTasks.value = true;
    try {
      const allTasks = metadataStore.tasks;
      const tasksIn = allTasks.length;
      const filtered = filterVisibleTaskList(allTasks, options, perfOn);
      const arranged = arrangeVisibleTasks(filtered.tasks, options, perfOn);
      visibleTasks.value = arranged.tasks;
      const timings = {
        totalMs: elapsedSince(startOverall, perfOn),
        ...filtered.timings,
        ...arranged.timings,
      };
      perfEnd(perfTimer, {
        tasksIn,
        tasksOut: visibleTasks.value.length,
        ...formatStageTimings(timings, perfOn),
      });
    } finally {
      reloadingTasks.value = false;
    }
  };
  const { calculateStatusCounts, calculateTraderCounts } = useTaskCounts();
  return {
    visibleTasks,
    teamMapAccounts,
    reloadingTasks,
    filterTasksByView,
    filterTasksByStatus,
    filterTasksByMap,
    filterTasksForAllUsers,
    filterTasksForUser,
    calculateMapTaskCounts,
    calculateMapStatusCounts,
    calculateFilteredTasksForOptions,
    calculateStatusCounts,
    calculateTraderCounts,
    updateVisibleTasks,
    resetTraderOrderMapCache,
    disabledTasks: [] as string[],
    isRaidRelevantObjective,
    isGlobalTask,
  };
}
