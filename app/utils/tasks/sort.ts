import { getTaskTraderRequirements } from '@/utils/tasks/requirements';
import type { Task } from '@/types/tarkov';
import type { TaskSortDirection, TaskSortMode } from '@/types/taskSort';
import type { TaskAvailabilityResult, TaskEvaluationMap } from '@/utils/tasks/availability';
/**
 * Impact score calculation data.
 * Used to calculate how many incomplete successor tasks each task has.
 */
export interface ImpactScoreData {
  impactTeamIds?: string[];
  impactEligibleTaskIds?: Set<string>;
  /** Task completion status keyed by taskId -> teamId -> boolean */
  tasksCompletions: Record<string, Record<string, boolean>>;
  /** Task failure status keyed by taskId -> teamId -> boolean */
  tasksFailed: Record<string, Record<string, boolean>>;
  /**
   * Map keyed by team ID used only for membership/visibility checks.
   * Keys present mean the team member is visible. Values are intentionally typed
   * as unknown/opaque since only keys are inspected for determining team membership.
   * Expected key format: string team IDs (e.g., 'user123', 'team-abc').
   */
  visibleTeamStores?: Record<string, unknown>;
}
/**
 * Teammate availability data.
 * Used to calculate how many team members have a task available (unlocked but not complete/failed).
 */
export interface TeammateAvailabilityData {
  /** Task unlock status keyed by taskId -> teamId -> boolean. Required. */
  unlockedTasks: Record<string, Record<string, boolean>>;
  /** Task completion status keyed by taskId -> teamId -> boolean. Required. */
  tasksCompletions: Record<string, Record<string, boolean>>;
  /** Task failure status keyed by taskId -> teamId -> boolean. Required. */
  tasksFailed: Record<string, Record<string, boolean>>;
  /**
   * Map keyed by team ID used only for membership/visibility checks.
   * Keys present mean the team member is visible. Values are intentionally typed
   * as unknown/opaque since only keys are inspected for determining team membership.
   * Expected key format: string team IDs (e.g., 'user123', 'team-abc').
   * Optional - defaults to empty object if not provided.
   */
  visibleTeamStores?: Record<string, unknown>;
}
/**
 * Extract team IDs from visibleTeamStores.
 * Centralizes the derivation of team IDs used for impact/availability calculations.
 * @param data - Object containing visibleTeamStores property
 * @returns Array of team ID strings
 */
function getTeamIds(data: { visibleTeamStores?: Record<string, unknown> }): string[] {
  return Object.keys(data.visibleTeamStores || {});
}
/**
 * Build impact scores for tasks based on incomplete successor count.
 * Derives teamIds from data.visibleTeamStores for consistency with buildTeammateAvailableCounts.
 */
export function buildImpactScores(tasks: Task[], data: ImpactScoreData): Map<string, number> {
  const teamIds = data.impactTeamIds ?? getTeamIds(data);
  return buildTaskImpactScores(tasks, teamIds, data, data.impactEligibleTaskIds);
}
/**
 * Build teammate availability counts for tasks
 */
export function buildTeammateAvailableCounts(
  tasks: Task[],
  data: TeammateAvailabilityData
): Map<string, number> {
  const teamIds = getTeamIds(data);
  const counts = new Map<string, number>();
  if (!teamIds.length) {
    tasks.forEach((task) => counts.set(task.id, 0));
    return counts;
  }
  const { unlockedTasks, tasksCompletions, tasksFailed } = data;
  tasks.forEach((task) => {
    const availableCount = teamIds.filter((teamId) => {
      const isUnlocked = unlockedTasks?.[task.id]?.[teamId] === true;
      const isCompleted = tasksCompletions?.[task.id]?.[teamId] === true;
      const isFailed = tasksFailed?.[task.id]?.[teamId] === true;
      return isUnlocked && !isCompleted && !isFailed;
    }).length;
    counts.set(task.id, availableCount);
  });
  return counts;
}
/**
 * Build trader order map for sorting
 */
export function buildTraderOrderMap(
  traders: Array<{ id: string; normalizedName?: string; name: string }>,
  traderOrder: readonly string[]
): Map<string, number> {
  const orderMap = new Map<string, number>();
  traders.forEach((trader) => {
    const normalized = trader.normalizedName?.toLowerCase() ?? trader.name.toLowerCase();
    const index = traderOrder.indexOf(normalized as (typeof traderOrder)[number]);
    orderMap.set(trader.id, index === -1 ? traderOrder.length : index);
  });
  return orderMap;
}
/**
 * Get direction factor for sorting (-1 for desc, 1 for asc)
 */
function getDirectionFactor(direction: TaskSortDirection): number {
  return direction === 'desc' ? -1 : 1;
}
/**
 * Compare two numbers for sorting
 */
function compareNumbers(a: number, b: number, factor: number): number {
  return (a - b) * factor;
}
const createNameComparator = (factor: number, locale?: string) => {
  const collator = new Intl.Collator(locale, { sensitivity: 'base' });
  return (a: Task, b: Task): number =>
    (collator.compare(a.name ?? '', b.name ?? '') || a.id.localeCompare(b.id)) * factor;
};
/** Compares one numeric sort key; `undefined` means a tie, so the next criterion decides. */
const compareNumericKeys = (valueA: number, valueB: number, factor: number): number | undefined =>
  valueA !== valueB ? compareNumbers(valueA, valueB, factor) : undefined;
/** Sorts by one numeric key, then by name and ID. */
function sortTasksByNumericKey(
  tasks: Task[],
  getKey: (task: Task) => number,
  direction: TaskSortDirection,
  locale?: string
): Task[] {
  const factor = getDirectionFactor(direction);
  const compareNames = createNameComparator(factor, locale);
  return [...tasks].sort(
    (a, b) => compareNumericKeys(getKey(a), getKey(b), factor) ?? compareNames(a, b)
  );
}
/** Trader list position; tasks without a known trader share `defaultOrder`. */
const getTraderSortOrder = (
  task: Task,
  traderOrderMap: Map<string, number>,
  defaultOrder: number
): number => {
  const traderId = task.trader?.id;
  return traderId ? (traderOrderMap.get(traderId) ?? defaultOrder) : defaultOrder;
};
/**
 * Sort tasks by impact score (number of incomplete successors)
 */
export function sortTasksByImpact(
  tasks: Task[],
  data: ImpactScoreData,
  direction: TaskSortDirection,
  locale?: string
): Task[] {
  const impactScores = buildImpactScores(tasks, data);
  return sortTasksByNumericKey(tasks, (task) => impactScores.get(task.id) ?? 0, direction, locale);
}
/**
 * Sort tasks alphabetically by name
 */
export function sortTasksByName(
  tasks: Task[],
  direction: TaskSortDirection,
  locale?: string
): Task[] {
  const factor = getDirectionFactor(direction);
  return [...tasks].sort(createNameComparator(factor, locale));
}
/**
 * Sort tasks by minimum player level requirement
 */
export function sortTasksByLevel(
  tasks: Task[],
  direction: TaskSortDirection,
  locale?: string
): Task[] {
  return sortTasksByNumericKey(tasks, (task) => task.minPlayerLevel ?? 0, direction, locale);
}
/**
 * Sort tasks by trader (using trader order), then level, then name
 */
export function sortTasksByTrader(
  tasks: Task[],
  traderOrderMap: Map<string, number>,
  defaultOrder: number,
  direction: TaskSortDirection,
  evaluations?: TaskEvaluationMap,
  teamIds: string[] = ['self'],
  locale?: string
): Task[] {
  const factor = getDirectionFactor(direction);
  const compareNames = createNameComparator(factor, locale);
  const traderOrder = (task: Task) => getTraderSortOrder(task, traderOrderMap, defaultOrder);
  return [...tasks].sort(
    (a, b) =>
      compareNumericKeys(traderOrder(a), traderOrder(b), factor) ??
      compareNumericKeys(getTaskTraderLoyaltyLevel(a), getTaskTraderLoyaltyLevel(b), factor) ??
      (compareProgression(a.id, b.id, evaluations, teamIds, factor) || compareNames(a, b))
  );
}
/**
 * Sort tasks by number of teammates who have the task available
 */
export function sortTasksByTeammatesAvailable(
  tasks: Task[],
  data: TeammateAvailabilityData,
  direction: TaskSortDirection,
  locale?: string
): Task[] {
  const counts = buildTeammateAvailableCounts(tasks, data);
  return sortTasksByNumericKey(tasks, (task) => counts.get(task.id) ?? 0, direction, locale);
}
/**
 * Sort tasks by XP reward
 */
function sortTasksByXp(tasks: Task[], direction: TaskSortDirection, locale?: string): Task[] {
  return sortTasksByNumericKey(tasks, (task) => task.experience ?? 0, direction, locale);
}
/**
 * Configuration for the sortTasks function
 */
export interface SortTasksConfig {
  locale?: string;
  evaluations?: TaskEvaluationMap;
  teamIds?: string[];
  progressData: ImpactScoreData & TeammateAvailabilityData;
  traderOrderMap: Map<string, number>;
  defaultTraderOrder: number;
}
/**
 * Sort tasks by the specified mode and direction.
 * Main entry point for task sorting.
 *
 * The 'none' mode preserves the original input order (optionally reversed based on direction).
 * Use 'none' when you want to maintain the natural order of tasks without any sorting logic.
 */
export function sortTasks(
  tasks: Task[],
  mode: TaskSortMode,
  direction: TaskSortDirection,
  config: SortTasksConfig
): Task[] {
  const { locale, evaluations, teamIds, progressData } = config;
  const sorters: Record<TaskSortMode, () => Task[]> = {
    alphabetical: () => sortTasksByName(tasks, direction, locale),
    level: () => sortTasksByLevel(tasks, direction, locale),
    progression: () => sortTasksByProgression(tasks, direction, evaluations, teamIds, locale),
    impact: () => sortTasksByImpact(tasks, progressData, direction, locale),
    trader: () =>
      sortTasksByTrader(
        tasks,
        config.traderOrderMap,
        config.defaultTraderOrder,
        direction,
        evaluations,
        teamIds,
        locale
      ),
    teammates: () => sortTasksByTeammatesAvailable(tasks, progressData, direction, locale),
    xp: () => sortTasksByXp(tasks, direction, locale),
    none: () => (direction === 'desc' ? [...tasks].reverse() : [...tasks]),
  };
  return (sorters[mode] ?? sorters.none)();
}
/** Only this task's trader LL participates in trader grouping; LL is not a universal difficulty. */
const getTaskTraderLoyaltyLevel = (task: Task): number =>
  Math.max(
    0,
    ...getTaskTraderRequirements(task).flatMap((req) => {
      if (req.requirementType !== 'level' || req.trader.id !== task.trader?.id) return [];
      if (req.compareMethod === '>') return [req.value + 1];
      return ['>=', '=', '=='].includes(req.compareMethod) ? [req.value] : [];
    })
  );
const finalRanks = new Map<string, number>([
  ['complete', 4],
  ['failed', 5],
  ['failed_branch', 5],
  ['task_acceptance_closed', 5],
  ['faction', 5],
  ['disabled', 5],
  ['unknown', 6],
  ['global_variable_unknown', 6],
  ['dialogue', 6],
  ['cycle', 6],
]);
const distanceTarget = (blocker: TaskAvailabilityResult['blockers'][number]) => {
  const required = blocker.required ?? 0;
  return ['trader_level', 'player_level'].includes(blocker.type) && blocker.compareMethod === '>'
    ? required + 1
    : required;
};
const blockerDistance = (blocker: TaskAvailabilityResult['blockers'][number]) => {
  const target = distanceTarget(blocker);
  return (
    Math.max(Number.EPSILON, Math.abs(target - (blocker.current ?? 0))) /
    Math.max(1, Math.abs(target))
  );
};
const singleBlockerRank = (
  blocker: TaskAvailabilityResult['blockers'][number]
): [number, number] => {
  if (
    ['prerequisite', 'task_acceptance', 'trader_unlock', 'story_objective'].includes(blocker.type)
  )
    return [2, blocker.requirements?.length ?? 1];
  return [1, blockerDistance(blocker)];
};
const blockedRank = (blockers: TaskAvailabilityResult['blockers']): [number, number] => {
  const finalRank = blockers
    .map((blocker) => finalRanks.get(blocker.type))
    .find((rank) => rank !== undefined);
  if (finalRank !== undefined) return [finalRank, 0];
  if (blockers.length > 1) return [3, blockers.length];
  return blockers[0] ? singleBlockerRank(blockers[0]) : [6, 0];
};
const progressionRank = (evaluation?: TaskAvailabilityResult): [number, number] => {
  if (!evaluation) return [6, 0];
  return evaluation.available ? [0, 0] : blockedRank(evaluation.blockers);
};
const compareProgressionRanks = (a: [number, number], b: [number, number]) =>
  a[0] - b[0] || a[1] - b[1];
const bestProgressionRank = (
  taskId: string,
  evaluations: TaskEvaluationMap | undefined,
  teamIds: string[]
): [number, number] => {
  const ranks = teamIds.map((id) => progressionRank(evaluations?.[taskId]?.[id]));
  return ranks.reduce<[number, number]>(
    (best, rank) => (compareProgressionRanks(rank, best) < 0 ? rank : best),
    [6, 0]
  );
};
const compareProgression = (
  a: string,
  b: string,
  evaluations: TaskEvaluationMap | undefined,
  teamIds: string[],
  factor: number
): number => {
  const left = bestProgressionRank(a, evaluations, teamIds);
  const right = bestProgressionRank(b, evaluations, teamIds);
  return compareProgressionRanks(left, right) * factor;
};
export const sortTasksByProgression = (
  tasks: Task[],
  direction: TaskSortDirection,
  evaluations?: TaskEvaluationMap,
  teamIds: string[] = ['self'],
  locale?: string
): Task[] => {
  const factor = getDirectionFactor(direction);
  const compareNames = createNameComparator(factor, locale);
  return [...tasks].sort(
    (a, b) => compareProgression(a.id, b.id, evaluations, teamIds, factor) || compareNames(a, b)
  );
};
export interface TaskImpactData {
  tasksCompletions: Record<string, Record<string, boolean>>;
  tasksFailed: Record<string, Record<string, boolean>>;
}
export function resolveImpactTeamIds(
  userView: string,
  visibleTeamStores?: Record<string, unknown>
): string[] {
  if (userView === 'all') {
    return getTeamIds({ visibleTeamStores });
  }
  return [userView];
}
export function countIncompleteSuccessors(
  successorIds: string[],
  teamIds: string[],
  data: TaskImpactData,
  eligibleTaskIds?: Set<string>
): number {
  if (!successorIds.length || !teamIds.length) return 0;
  const { tasksCompletions, tasksFailed } = data;
  let impact = 0;
  for (const successorId of successorIds) {
    if (eligibleTaskIds && !eligibleTaskIds.has(successorId)) continue;
    const isIncomplete = teamIds.some(
      (teamId) =>
        tasksCompletions?.[successorId]?.[teamId] !== true ||
        tasksFailed?.[successorId]?.[teamId] === true
    );
    if (isIncomplete) {
      impact += 1;
    }
  }
  return impact;
}
export function buildTaskImpactScores(
  taskList: Task[],
  teamIds: string[],
  data: TaskImpactData,
  eligibleTaskIds?: Set<string>
): Map<string, number> {
  const impactScores = new Map<string, number>();
  if (!taskList.length) return impactScores;
  if (!teamIds.length) {
    taskList.forEach((task) => impactScores.set(task.id, 0));
    return impactScores;
  }
  taskList.forEach((task) => {
    const successors = task.successors ?? [];
    impactScores.set(
      task.id,
      countIncompleteSuccessors(successors, teamIds, data, eligibleTaskIds)
    );
  });
  return impactScores;
}
