import { useTaskAccountScope } from '@/composables/useTaskAccountScope';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { useProgressStore } from '@/stores/useProgress';
import { useTarkovStore } from '@/stores/useTarkov';
import { isAllUsersView } from '@/types/taskFilter';
import { matchesAllUsersView, type TeamTaskStatus } from '@/utils/allUsersTaskStatus';
import { perfEnd, perfStart } from '@/utils/perf';
import { isTaskInAccountScope } from '@/utils/taskTypeFilters';
import {
  countsHiddenTasksInView,
  excludesInvalidTasksInView,
  matchesUserTraderView,
} from '@/utils/traderTaskCounts';
import type { Task } from '@/types/tarkov';
import type { TaskSecondaryView } from '@/types/taskFilter';
type TaskCountStatus = 'available' | 'locked' | 'completed' | 'failed';
type TaskStatusCounts = Record<'all' | TaskCountStatus, number>;
type TaskCountResult = { statuses: readonly TaskCountStatus[] };
type TaskLifecycleStatus = 'completed' | 'failed' | 'incomplete';
type TaskCountFilterContext = {
  isTeamMap: boolean;
  showKappa: boolean;
  showLightkeeper: boolean;
  showNonSpecial: boolean;
  hasTypeSelection: boolean;
  onlyTasksWithRequiredKeys: boolean;
  userPrestigeLevel: number;
  prestigeTaskMap: Map<string, number>;
  excludedTaskIds: Set<string>;
};
type TraderCountContext = {
  userView: string;
  secondaryView: TaskSecondaryView;
  hiddenTaskIds: Set<string>;
  taskFilterContext: TaskCountFilterContext;
  isAllUsers: boolean;
  visibleTeamIds: string[];
};
const TASK_STATUS_TO_COUNT_STATUS: Record<
  Exclude<TaskLifecycleStatus, 'incomplete'>,
  TaskCountStatus
> = {
  completed: 'completed',
  failed: 'failed',
};
const taskHasRequiredKeys = (task: Task): boolean => (task.requiredKeys?.length ?? 0) > 0;
const isKappaTaskVisible = (task: Task, context: TaskCountFilterContext): boolean =>
  task.kappaRequired === true && context.showKappa;
const isLightkeeperTaskVisible = (task: Task, context: TaskCountFilterContext): boolean =>
  task.lightkeeperRequired === true && context.showLightkeeper;
const isNonSpecialTaskVisible = (task: Task, context: TaskCountFilterContext): boolean => {
  if (task.kappaRequired === true) return false;
  if (task.lightkeeperRequired === true) return false;
  return context.showNonSpecial;
};
const isTaskTypeVisible = (task: Task, context: TaskCountFilterContext): boolean => {
  if (!context.hasTypeSelection) return true;
  if (isKappaTaskVisible(task, context)) return true;
  if (isLightkeeperTaskVisible(task, context)) return true;
  return isNonSpecialTaskVisible(task, context);
};
const passesRequiredKeysFilter = (task: Task, context: TaskCountFilterContext): boolean => {
  if (!context.onlyTasksWithRequiredKeys) return true;
  return taskHasRequiredKeys(task);
};
const isTaskIncluded = (task: Task, context: TaskCountFilterContext): boolean => {
  if (!context.isTeamMap && !isTaskInAccountScope(task.id, context)) return false;
  if (!isTaskTypeVisible(task, context)) return false;
  return passesRequiredKeysFilter(task, context);
};
const resolveUnstartedTaskStatus = (
  isUnlocked: boolean,
  isInvalid: boolean
): TaskCountStatus | null => {
  if (isInvalid) return null;
  if (isUnlocked) return 'available';
  return 'locked';
};
const ALL_USERS_COUNT_STATUSES: readonly TaskCountStatus[] = [
  'available',
  'locked',
  'completed',
  'failed',
];
const resolveUserTaskStatus = (
  status: TaskLifecycleStatus,
  isUnlocked: boolean,
  isInvalid: boolean
): TaskCountStatus | null => {
  if (status !== 'incomplete') return TASK_STATUS_TO_COUNT_STATUS[status];
  return resolveUnstartedTaskStatus(isUnlocked, isInvalid);
};
export function useTaskCounts() {
  const { isTeamMap, matchesMember, sharedByAll } = useTaskAccountScope();
  const progressStore = useProgressStore();
  const metadataStore = useMetadataStore();
  const preferencesStore = usePreferencesStore();
  const tarkovStore = useTarkovStore();
  const isTaskInvalid = (taskId: string, userView: string, teamIds?: string[]): boolean => {
    if (isAllUsersView(userView)) {
      const ids = teamIds ?? Object.keys(progressStore.visibleTeamStores || {});
      return ids.every((teamId) => progressStore.invalidTasks?.[taskId]?.[teamId] === true);
    }
    return progressStore.invalidTasks?.[taskId]?.[userView] === true;
  };
  const shouldApplyRequiredKeysFilter = (): boolean =>
    preferencesStore.getOnlyTasksWithRequiredKeys && metadataStore.tasksObjectivesHydrated;
  const getTaskFilterContext = (): TaskCountFilterContext => {
    const showKappa = !preferencesStore.getHideNonKappaTasks;
    const showLightkeeper = preferencesStore.getShowLightkeeperTasks;
    const showNonSpecial = preferencesStore.getShowNonSpecialTasks;
    return {
      isTeamMap: isTeamMap.value,
      showKappa,
      showLightkeeper,
      showNonSpecial,
      hasTypeSelection: showKappa || showLightkeeper || showNonSpecial,
      onlyTasksWithRequiredKeys: shouldApplyRequiredKeysFilter(),
      userPrestigeLevel: tarkovStore.getPrestigeLevel(),
      prestigeTaskMap: metadataStore.prestigeTaskMap || new Map<string, number>(),
      excludedTaskIds: metadataStore.getExcludedTaskIdsForEdition(tarkovStore.getGameEdition()),
    };
  };
  const getVisibleTeamIds = (isAllUsers: boolean): string[] =>
    isAllUsers ? Object.keys(progressStore.visibleTeamStores || {}) : [];
  const getTeamTaskStatus = (taskId: string, teamId: string): TeamTaskStatus => {
    const status = progressStore.getTaskStatus(teamId, taskId);
    return {
      teamId,
      isUnlocked: progressStore.unlockedTasks?.[taskId]?.[teamId] === true,
      isCompleted: status === 'completed',
      isFailed: status === 'failed',
    };
  };
  const matchesSharedFilter = (task: Task, status: TaskSecondaryView, ids: string[]) =>
    status !== 'available' || !preferencesStore.getTaskSharedByAllOnly || sharedByAll(task, ids);
  const getAllUsersTaskCount = (task: Task, visibleTeamIds: string[]): TaskCountResult | null => {
    const relevantTeamIds = visibleTeamIds.filter((teamId) => matchesMember(task, teamId));
    if (relevantTeamIds.length === 0) return null;
    const statuses = relevantTeamIds.map((teamId) => getTeamTaskStatus(task.id, teamId));
    const isInvalid = isTaskInvalid(task.id, 'all', relevantTeamIds);
    return {
      statuses: ALL_USERS_COUNT_STATUSES.filter(
        (status) =>
          matchesAllUsersView(status, statuses, isInvalid) &&
          matchesSharedFilter(task, status, visibleTeamIds)
      ),
    };
  };
  const getUserTaskCount = (task: Task, userView: string): TaskCountResult | null => {
    if (!matchesMember(task, userView)) return null;
    const resolved = resolveUserTaskStatus(
      progressStore.getTaskStatus(userView, task.id),
      progressStore.unlockedTasks?.[task.id]?.[userView] === true,
      isTaskInvalid(task.id, userView)
    );
    return { statuses: resolved ? [resolved] : [] };
  };
  const getTaskCountResult = (
    task: Task,
    userView: string,
    isAllUsers: boolean,
    visibleTeamIds: string[]
  ): TaskCountResult | null =>
    isAllUsers ? getAllUsersTaskCount(task, visibleTeamIds) : getUserTaskCount(task, userView);
  const addTaskStatusCount = (
    counts: TaskStatusCounts,
    result: TaskCountResult,
    isHidden: boolean
  ): void => {
    if (!isHidden) counts.all++;
    for (const status of result.statuses) {
      if (!isHidden || countsHiddenTasksInView(status)) counts[status]++;
    }
  };
  const countTaskStatuses = (
    tasks: Task[],
    userView: string,
    taskFilterContext: TaskCountFilterContext,
    isAllUsers: boolean,
    visibleTeamIds: string[]
  ): TaskStatusCounts => {
    const counts = { all: 0, available: 0, locked: 0, completed: 0, failed: 0 };
    const hiddenTaskIds = new Set(preferencesStore.getHiddenTaskIds);
    for (const task of tasks) {
      if (!isTaskIncluded(task, taskFilterContext)) continue;
      const result = getTaskCountResult(task, userView, isAllUsers, visibleTeamIds);
      if (!result) continue;
      addTaskStatusCount(counts, result, hiddenTaskIds.has(task.id));
    }
    return counts;
  };
  const calculateStatusCounts = (
    userView: string,
    traderIds?: readonly string[]
  ): TaskStatusCounts => {
    const traderIdSet = new Set(traderIds);
    const tasks = traderIdSet.size
      ? metadataStore.tasks.filter((task) => traderIdSet.has(task.trader?.id ?? ''))
      : metadataStore.tasks;
    const perfTimer = perfStart('[Tasks] calculateStatusCounts', {
      tasks: tasks.length,
      userView,
    });
    const taskFilterContext = getTaskFilterContext();
    const isAllUsers = isAllUsersView(userView);
    const visibleTeamIds = getVisibleTeamIds(isAllUsers);
    const counts = countTaskStatuses(
      tasks,
      userView,
      taskFilterContext,
      isAllUsers,
      visibleTeamIds
    );
    perfEnd(perfTimer, { total: counts.all });
    return counts;
  };
  const createTraderCountContext = (
    userView: string,
    secondaryView: TaskSecondaryView
  ): TraderCountContext => {
    const hiddenTaskIds = new Set(preferencesStore.getHiddenTaskIds);
    const taskFilterContext = getTaskFilterContext();
    const isAllUsers = isAllUsersView(userView);
    return {
      userView,
      secondaryView,
      hiddenTaskIds,
      taskFilterContext,
      isAllUsers,
      visibleTeamIds: getVisibleTeamIds(isAllUsers),
    };
  };
  const shouldCountAllUsersTraderTask = (task: Task, context: TraderCountContext): boolean => {
    if (!matchesSharedFilter(task, context.secondaryView, context.visibleTeamIds)) return false;
    const relevantTeamIds = context.visibleTeamIds.filter((teamId) => matchesMember(task, teamId));
    if (relevantTeamIds.length === 0) return false;
    const taskStatuses = relevantTeamIds.map((teamId) => getTeamTaskStatus(task.id, teamId));
    if (context.secondaryView === 'all') return true;
    return matchesAllUsersView(
      context.secondaryView,
      taskStatuses,
      isTaskInvalid(task.id, 'all', relevantTeamIds)
    );
  };
  const shouldCountUserTraderTask = (task: Task, context: TraderCountContext): boolean => {
    const { userView, secondaryView } = context;
    if (!matchesMember(task, userView)) return false;
    const state = getTeamTaskStatus(task.id, userView);
    if (excludesInvalidTasksInView(secondaryView) && isTaskInvalid(task.id, userView)) {
      return false;
    }
    return matchesUserTraderView(secondaryView, state);
  };
  const isCountedForTrader = (task: Task, context: TraderCountContext): boolean => {
    if (context.hiddenTaskIds.has(task.id) && !countsHiddenTasksInView(context.secondaryView)) {
      return false;
    }
    return context.isAllUsers
      ? shouldCountAllUsersTraderTask(task, context)
      : shouldCountUserTraderTask(task, context);
  };
  const getIncludedTraderId = (task: Task, context: TraderCountContext): string | undefined => {
    if (!isTaskIncluded(task, context.taskFilterContext)) return undefined;
    return task.trader?.id;
  };
  // Every trader with an included task gets a badge entry, even when nothing counts toward it.
  const countTraderTask = (
    counts: Record<string, number>,
    task: Task,
    context: TraderCountContext
  ): void => {
    const traderId = getIncludedTraderId(task, context);
    if (!traderId) return;
    if (!counts[traderId]) counts[traderId] = 0;
    if (isCountedForTrader(task, context)) counts[traderId]++;
  };
  const calculateTraderCounts = (
    userView: string,
    secondaryView: TaskSecondaryView = 'available'
  ): Record<string, number> => {
    const perfTimer = perfStart('[Tasks] calculateTraderCounts', {
      tasks: metadataStore.tasks.length,
      userView,
      secondaryView,
    });
    const counts: Record<string, number> = {};
    const context = createTraderCountContext(userView, secondaryView);
    for (const task of metadataStore.tasks) countTraderTask(counts, task, context);
    perfEnd(perfTimer, { traders: Object.keys(counts).length });
    return counts;
  };
  return {
    calculateStatusCounts,
    calculateTraderCounts,
  };
}
