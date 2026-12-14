import { useTaskCounts } from '@/composables/useTaskCounts';
import { isMapObjectiveType } from '@/features/tasks/taskObjectiveTypes';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { useProgressStore } from '@/stores/useProgress';
import { useTarkovStore } from '@/stores/useTarkov';
import { isAllUsersView } from '@/types/taskFilter';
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
import { resolveImpactTeamIds } from '@/utils/taskImpact';
import { normalizeTaskObjectives } from '@/utils/taskNormalization';
import {
  buildTraderOrderMap as createTraderOrderMap,
  sortTasks as sortTaskList,
} from '@/utils/taskSorter';
import {
  buildTaskTypeFilterOptions,
  filterTasksByTypeSettings as filterTasksByTypeSettingsUtil,
} from '@/utils/taskTypeFilters';
import type { Task, TaskObjective } from '@/types/tarkov';
import type {
  MergedMap,
  TaskFilterAndSortOptions,
  TaskPrimaryView,
  TaskSecondaryView,
} from '@/types/taskFilter';
import type { TaskSortDirection, TaskSortMode } from '@/types/taskSort';
const RAID_RELEVANT_OBJECTIVE_TYPES = [
  'shoot',
  'extract',
  'mark',
  'visit',
  'findItem',
  'findQuestItem',
  'plantItem',
  'plantQuestItem',
  'useItem',
  'experience',
];
type AllUsersTaskBuilder = (task: Task, statuses: TeamTaskStatus[]) => Task | null;
export function useTaskFiltering() {
  const progressStore = useProgressStore();
  const metadataStore = useMetadataStore();
  const preferencesStore = usePreferencesStore();
  const tarkovStore = useTarkovStore();
  const roundMs = (value: number) => Math.round(value * 10) / 10;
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
  const reloadingTasks = ref(false);
  const visibleTasks = shallowRef<Task[]>([]);
  // Cached trader order map to avoid rebuilding on every sort
  let cachedTraderOrderMap: Map<string, number> | null = null;
  let cachedTradersRef: typeof metadataStore.traders | null = null;
  const isRaidRelevantObjective = (obj: TaskObjective): boolean => {
    if (RAID_RELEVANT_OBJECTIVE_TYPES.includes(obj.type || '')) return true;
    if (obj.type === 'giveItem' && obj.foundInRaid) return true;
    return false;
  };
  const getTaskObjectives = (task: Task): TaskObjective[] => {
    const objectives = task.objectives;
    return Array.isArray(objectives)
      ? objectives
      : normalizeTaskObjectives<TaskObjective>(objectives);
  };
  const isObjectiveOnMap = (
    objective: TaskObjective | null | undefined,
    mapIds: string[]
  ): boolean =>
    Array.isArray(objective?.maps) &&
    objective.maps.some((map) => mapIds.includes(map.id)) &&
    isMapObjectiveType(objective.type);
  const hasObjectiveMaps = (
    objective: TaskObjective | null | undefined
  ): objective is TaskObjective & { maps: NonNullable<TaskObjective['maps']> } =>
    Array.isArray(objective?.maps) &&
    objective.maps.length > 0 &&
    isMapObjectiveType(objective.type);
  const isGlobalTask = (task: Task): boolean => {
    const objectives = getTaskObjectives(task);
    const hasMapObjectives = objectives.some(hasObjectiveMaps);
    const isMapless = !hasMapObjectives;
    const hasRaidRelevantObjectives = objectives.some(
      (objective) => objective != null && isRaidRelevantObjective(objective)
    );
    return isMapless && hasRaidRelevantObjectives;
  };
  const taskHasMap = (task: Task, mapIds: string[]): boolean => {
    const objectives = getTaskObjectives(task);
    return objectives.some((objective) => isObjectiveOnMap(objective, mapIds));
  };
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
      const teamIds = Object.keys(progressStore.visibleTeamStores || {});
      let relevantTeamIds = teamIds.filter((teamId) => {
        const userFaction = progressStore.playerFaction[teamId];
        const taskFaction = task.factionName;
        return taskFaction === 'Any' || taskFaction === userFaction;
      });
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
  const filterTasksByMap = (
    taskList: Task[],
    mapView: string,
    mergedMaps: MergedMap[],
    options?: {
      hideMapObjectiveCompleteTasks?: boolean;
      userView?: string;
      secondaryView?: TaskSecondaryView;
      hideGlobalTasksOverride?: boolean;
    }
  ): Task[] => {
    const hideMapObjectiveCompleteTasks = options?.hideMapObjectiveCompleteTasks ?? false;
    const userView = options?.userView ?? 'self';
    const secondaryView = options?.secondaryView ?? 'all';
    const hideGlobalTasks = options?.hideGlobalTasksOverride ?? preferencesStore.getHideGlobalTasks;
    const showGlobalTasks = !hideGlobalTasks;
    const mergedMap = mergedMaps.find((m) => m.mergedIds && m.mergedIds.includes(mapView));
    const mapIds = mergedMap?.mergedIds || [mapView];
    const result: Task[] = [];
    for (const task of taskList) {
      if (!taskHasMap(task, mapIds)) continue;
      if (
        hideMapObjectiveCompleteTasks &&
        areAllMapObjectivesComplete(task, mapIds, userView, secondaryView)
      ) {
        continue;
      }
      result.push(task);
    }
    if (showGlobalTasks) {
      const globalTasks = taskList.filter(isGlobalTask);
      for (const task of globalTasks) {
        if (!result.some((t) => t.id === task.id)) {
          result.push(task);
        }
      }
    }
    return result;
  };
  /**
   * Check if a task is invalid (permanently blocked) for a user
   */
  const allVisibleTeamIds = (): string[] => Object.keys(progressStore.visibleTeamStores);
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
  /**
   * Helper to get relevant team members for a task based on faction
   */
  const getRelevantTeamIds = (task: Task, teamIds: string[]): string[] => {
    return teamIds.filter((teamId) => {
      const userFaction = progressStore.playerFaction[teamId];
      const taskFaction = task.factionName;
      return taskFaction === 'Any' || taskFaction === userFaction;
    });
  };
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
    const teamIds = Object.keys(progressStore.visibleTeamStores || {});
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
          const isUnlocked = progressStore.unlockedTasks?.[task.id]?.[userView] === true;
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
          const unlockedTasks = progressStore.unlockedTasks?.[task.id];
          return !isCompleted && !isFailed && unlockedTasks?.[userView] !== true;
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
    const withFaction = filtered.filter(
      (task) =>
        task.factionName === 'Any' || task.factionName === progressStore.playerFaction[userView]
    );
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
    filterTasksByTypeSettingsUtil(taskList, getTaskTypeOptions());
  const taskHasRequiredKeys = (task: Task): boolean => (task.requiredKeys?.length ?? 0) > 0;
  const shouldApplyRequiredKeysFilter = (): boolean =>
    preferencesStore.getOnlyTasksWithRequiredKeys && metadataStore.tasksObjectivesHydrated;
  const filterTasksByRequiredKeysSetting = (taskList: Task[]): Task[] => {
    if (!shouldApplyRequiredKeysFilter()) {
      return taskList;
    }
    return taskList.filter(taskHasRequiredKeys);
  };
  const addMapTask = (byMap: Map<string, number[]>, id: string, taskIndex: number): void => {
    const indexes = byMap.get(id);
    if (!indexes) byMap.set(id, [taskIndex]);
    else if (indexes[indexes.length - 1] !== taskIndex) indexes.push(taskIndex);
  };
  const indexObjectiveMaps = (
    byMap: Map<string, number[]>,
    objective: TaskObjective,
    taskIndex: number
  ): boolean => {
    if (!hasObjectiveMaps(objective)) return false;
    objective.maps.forEach((map) => addMapTask(byMap, map.id, taskIndex));
    return true;
  };
  const indexTasksByObjectiveMap = (tasks: Task[], hideGlobalTasks: boolean) => {
    const byMap = new Map<string, number[]>();
    let globalCount = 0;
    tasks.forEach((task, taskIndex) => {
      let hasMapObjectives = false;
      for (const objective of getTaskObjectives(task)) {
        if (indexObjectiveMaps(byMap, objective, taskIndex)) hasMapObjectives = true;
      }
      if (!hasMapObjectives && !hideGlobalTasks && isGlobalTask(task)) globalCount++;
    });
    return { byMap, globalCount };
  };
  const matchingMapTasks = (byMap: ReadonlyMap<string, number[]>, ids: string[]): number[] =>
    ids.length === 1
      ? (byMap.get(ids[0]!) ?? [])
      : [...new Set(ids.flatMap((id) => byMap.get(id) ?? []))];
  const calculateMapTaskTotals = (
    mergedMaps: MergedMap[],
    tasks: Task[],
    hideGlobalTasks: boolean,
    activeUserView: string,
    secondaryView: TaskSecondaryView,
    hideCompletedMapObjectives: boolean = false
  ): Record<string, number> => {
    const perfTimer = perfStart('[Tasks] calculateMapTaskTotals', {
      tasks: tasks.length,
      maps: mergedMaps.length,
      hideCompletedMapObjectives,
      hideGlobalTasks,
      secondaryView,
      userView: activeUserView,
    });
    const typeFilteredTasks = filterTasksByTypeSettings(tasks);
    const statusFilteredTasks = filterTasksByStatus(
      typeFilteredTasks,
      secondaryView,
      activeUserView
    );
    const keyFilteredTasks = filterTasksByRequiredKeysSetting(statusFilteredTasks);
    const baseTasks = filterSharedByAllTasks(keyFilteredTasks, activeUserView, secondaryView);
    const { byMap, globalCount } = indexTasksByObjectiveMap(baseTasks, hideGlobalTasks);
    const mapTaskCounts: Record<string, number> = {};
    for (const map of mergedMaps) {
      const mapId = map.id;
      if (!mapId) continue;
      const ids = map.mergedIds || [mapId];
      const matching = matchingMapTasks(byMap, ids);
      const count = hideCompletedMapObjectives
        ? matching.filter(
            (index) =>
              !areAllMapObjectivesComplete(baseTasks[index]!, ids, activeUserView, secondaryView)
          ).length
        : matching.length;
      mapTaskCounts[mapId] = globalCount + count;
    }
    perfEnd(perfTimer, { mapsWithCounts: Object.keys(mapTaskCounts).length });
    return mapTaskCounts;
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
        evaluations: progressStore.taskEvaluations,
        teamIds: isAllUsersView(userView)
          ? Object.keys(progressStore.visibleTeamStores ?? {})
          : [userView],
        traderOrderMap: getTraderOrderMap(),
        defaultTraderOrder: TRADER_ORDER.length,
        progressData: {
          visibleTeamStores: progressStore.visibleTeamStores,
          tasksCompletions: progressStore.tasksCompletions,
          tasksFailed: progressStore.tasksFailed,
          unlockedTasks: progressStore.unlockedTasks,
          impactTeamIds: resolveImpactTeamIds(userView, progressStore.visibleTeamStores),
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
    const teamIds = Object.keys(progressStore.visibleTeamStores || {});
    return taskList.filter((task) => {
      const relevantTeamIds = getRelevantTeamIds(task, teamIds);
      if (relevantTeamIds.length === 0) return false;
      return relevantTeamIds.every((teamId) => {
        const status = getTaskStatus(task.id, teamId);
        return status.isUnlocked && !status.isCompleted && !status.isFailed;
      });
    });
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
  /**
   * Main function to update visible tasks based on all filters.
   * Uses TaskFilterAndSortOptions parameter object for cleaner API.
   */
  const updateVisibleTasks = async (
    options: TaskFilterAndSortOptions,
    tasksLoading: boolean
  ): Promise<void> => {
    const {
      primaryView,
      secondaryView,
      userView,
      mapView,
      traderView,
      mergedMaps,
      sortMode,
      sortDirection,
    } = options;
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
      let visibleTaskList = metadataStore.tasks;
      const tasksIn = visibleTaskList.length;
      const [afterType, filterTypeMs] = timed(
        () => filterTasksByTypeSettings(visibleTaskList),
        perfOn
      );
      visibleTaskList = afterType;
      const viewFilterOptions = {
        traderIds: options.traderIds,
        hideMapObjectiveCompleteTasks: preferencesStore.getHideCompletedMapObjectives,
        userView,
        secondaryView,
      };
      const [afterView, filterViewMs] = timed(
        () =>
          filterTasksByView(
            visibleTaskList,
            primaryView,
            mapView,
            traderView,
            mergedMaps,
            viewFilterOptions
          ),
        perfOn
      );
      visibleTaskList = afterView;
      const [afterStatus, filterStatusMs] = timed(
        () => filterTasksByStatus(visibleTaskList, secondaryView, userView),
        perfOn
      );
      visibleTaskList = afterStatus;
      const [afterRequiredKeys, filterRequiredKeysMs] = timed(
        () => filterTasksByRequiredKeysSetting(visibleTaskList),
        perfOn
      );
      visibleTaskList = afterRequiredKeys;
      let sharedFilterMs = 0;
      if (preferencesStore.getTaskSharedByAllOnly && isAllUsersView(userView)) {
        const [afterShared, ms] = timed(
          () => filterSharedByAllTasks(visibleTaskList, userView, secondaryView),
          perfOn
        );
        visibleTaskList = afterShared;
        sharedFilterMs = ms;
      }
      const [sorted, sortMs] = timed(
        () => sortTasks(visibleTaskList, userView, sortMode, sortDirection),
        perfOn
      );
      const shouldGroupTraderByStatus = primaryView === 'traders' && secondaryView === 'all';
      const [statusGrouped, statusGroupMs] = timed(
        () => (shouldGroupTraderByStatus ? groupTraderTasksByStatus(sorted, userView) : sorted),
        perfOn
      );
      const shouldPrioritizeMapSpecificTasks =
        primaryView === 'maps' && mapView !== 'all' && !preferencesStore.getHideGlobalTasks;
      visibleTasks.value = shouldPrioritizeMapSpecificTasks
        ? reorderMapViewTasks(statusGrouped)
        : statusGrouped;
      perfEnd(perfTimer, {
        tasksIn,
        tasksOut: visibleTasks.value.length,
        totalMs: perfOn ? roundMs(perfNow() - startOverall) : undefined,
        filterTypeMs: perfOn ? roundMs(filterTypeMs) : undefined,
        filterViewMs: perfOn ? roundMs(filterViewMs) : undefined,
        filterStatusMs: perfOn ? roundMs(filterStatusMs) : undefined,
        filterRequiredKeysMs: perfOn ? roundMs(filterRequiredKeysMs) : undefined,
        sharedFilterMs: perfOn ? roundMs(sharedFilterMs) : undefined,
        sortMs: perfOn ? roundMs(sortMs) : undefined,
        statusGroupMs: perfOn ? roundMs(statusGroupMs) : undefined,
      });
    } finally {
      reloadingTasks.value = false;
    }
  };
  const { calculateStatusCounts, calculateTraderCounts } = useTaskCounts();
  return {
    visibleTasks,
    reloadingTasks,
    filterTasksByView,
    filterTasksByStatus,
    filterTasksByMap,
    filterTasksForAllUsers,
    filterTasksForUser,
    calculateMapTaskTotals,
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
