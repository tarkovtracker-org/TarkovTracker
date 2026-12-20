import { createProgressInvalidator } from '@tarkovtracker/progress-contracts/progressInvalidation';
import { isTaskAvailableForEdition as checkTaskEdition } from '@/utils/editionHelpers';
import { getCompletionFlags, type RawTaskCompletion } from '@/utils/taskStatus';
import type { GameEdition, NeededItemTaskObjective, Task } from '@/types/tarkov';
type TaskObjectiveProgress = {
  complete?: boolean;
  count?: number;
};
type NormalizedTaskCompletion = {
  complete?: boolean;
  failed?: boolean;
};
type MergedKappaItemRequirement = {
  count: number;
  objectiveIds: string[];
  taskId: string;
};
type KappaTaskState = {
  failed: boolean;
  invalid: boolean;
  successful: boolean;
  task: Task;
};
export const COLLECTOR_TASK_ID = '5c51aac186f77432ea65c552';
export type StreamerKappaMetricSummary = {
  completed: number;
  percentage: number;
  remaining: number;
  total: number;
};
export type StreamerKappaMetrics = {
  items: {
    collected: number;
    percentage: number;
    remaining: number;
    total: number;
  };
  tasks: StreamerKappaMetricSummary;
};
export type ComputeStreamerKappaMetricsInput = {
  editions: GameEdition[];
  gameEdition: number;
  neededItemTaskObjectives: NeededItemTaskObjective[];
  collectorIds?: ReadonlySet<string>;
  graphFor?: ReturnType<typeof createKappaGraphReader>;
  pmcFaction: 'BEAR' | 'USEC';
  taskCompletions: Record<string, RawTaskCompletion>;
  taskObjectives: Record<string, TaskObjectiveProgress>;
  tasks: Task[];
};
const calculatePercentage = (completed: number, total: number): number => {
  if (total <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(100, (completed / total) * 100));
};
const isTaskSuccessful = (
  taskCompletions: Record<string, RawTaskCompletion>,
  taskId: string
): boolean => {
  const flags = getCompletionFlags(taskCompletions[taskId]);
  return flags.complete && !flags.failed;
};
const isTaskFailed = (
  taskCompletions: Record<string, RawTaskCompletion>,
  taskId: string
): boolean => {
  return getCompletionFlags(taskCompletions[taskId]).failed;
};
const getObjectiveCount = (
  taskObjectives: Record<string, TaskObjectiveProgress>,
  objectiveId: string
): number => {
  return Math.max(0, taskObjectives[objectiveId]?.count ?? 0);
};
const getPrimaryItemId = (objective: NeededItemTaskObjective): string | null => {
  if (objective.item?.id) {
    return objective.item.id;
  }
  if (objective.markerItem?.id) {
    return objective.markerItem.id;
  }
  return null;
};
const normalizeTaskCompletionsForInvalidation = (
  taskCompletions: Record<string, RawTaskCompletion>
): Record<string, NormalizedTaskCompletion> => {
  const normalized: Record<string, NormalizedTaskCompletion> = {};
  for (const [taskId, completion] of Object.entries(taskCompletions)) {
    const flags = getCompletionFlags(completion);
    normalized[taskId] = {
      complete: flags.complete,
      failed: flags.failed,
    };
  }
  return normalized;
};
export const isCollectorTask = (task: Task): boolean => {
  if (!task?.id) {
    return false;
  }
  if (task.id === COLLECTOR_TASK_ID) {
    return true;
  }
  const normalizedName = task.name?.trim().toLowerCase();
  const normalizedTrader = task.trader?.name?.trim().toLowerCase();
  return normalizedName === 'collector' && normalizedTrader === 'fence';
};
const isEligibleKappaObjective = (
  objective: NeededItemTaskObjective,
  eligibleTaskIds: Set<string>
): boolean => Boolean(objective?.id && objective.taskId && eligibleTaskIds.has(objective.taskId));
const mergeKappaItemRequirement = (
  existing: MergedKappaItemRequirement | undefined,
  objective: NeededItemTaskObjective
): MergedKappaItemRequirement => {
  const normalizedCount = Math.max(0, objective.count ?? 1);
  if (!existing) {
    return { count: normalizedCount, objectiveIds: [objective.id], taskId: objective.taskId };
  }
  return {
    ...existing,
    count: existing.count + normalizedCount,
    objectiveIds: existing.objectiveIds.includes(objective.id)
      ? existing.objectiveIds
      : [...existing.objectiveIds, objective.id],
  };
};
const mergeKappaItemRequirements = (
  neededItemTaskObjectives: NeededItemTaskObjective[],
  eligibleTaskIds: Set<string>
): MergedKappaItemRequirement[] => {
  const merged = new Map<string, MergedKappaItemRequirement>();
  for (const objective of neededItemTaskObjectives) {
    const itemId = isEligibleKappaObjective(objective, eligibleTaskIds)
      ? getPrimaryItemId(objective)
      : null;
    if (itemId) {
      const key = `${objective.taskId}:${itemId}`;
      merged.set(key, mergeKappaItemRequirement(merged.get(key), objective));
    }
  }
  return [...merged.values()];
};
const matchesKappaFaction = (factionName: string | undefined, pmcFaction: string): boolean =>
  !factionName || factionName === 'Any' || factionName === pmcFaction;
const isRelevantKappaTask = (task: Task, input: ComputeStreamerKappaMetricsInput): boolean =>
  Boolean(task?.id) &&
  matchesKappaFaction(task.factionName, input.pmcFaction) &&
  checkTaskEdition(task.id, input.gameEdition, input.editions);
function buildGraph(input: ComputeStreamerKappaMetricsInput) {
  const relevantTasks = input.tasks.filter((task) => isRelevantKappaTask(task, input));
  return { relevantTasks, invalidate: createProgressInvalidator(relevantTasks) };
}
// Scoped to one public snapshot. Never retain progress or unbounded client edition keys.
export function createKappaGraphReader() {
  const graphs = new Map<string, ReturnType<typeof buildGraph>>();
  return (input: ComputeStreamerKappaMetricsInput) => {
    const key = `${input.pmcFaction}:${input.gameEdition}`;
    const hit = graphs.get(key);
    if (hit) return hit;
    const graph = buildGraph(input);
    if (graphs.size >= 2) graphs.delete(graphs.keys().next().value!);
    graphs.set(key, graph);
    return graph;
  };
}
const readKappaTaskStates = (input: ComputeStreamerKappaMetricsInput): KappaTaskState[] => {
  const { relevantTasks, invalidate } = (input.graphFor ?? buildGraph)(input);
  const { invalidTasks } = invalidate({
    pmcFaction: input.pmcFaction,
    taskCompletions: normalizeTaskCompletionsForInvalidation(input.taskCompletions),
  });
  return relevantTasks.map((task) => ({
    failed: isTaskFailed(input.taskCompletions, task.id),
    invalid: invalidTasks[task.id] === true,
    successful: isTaskSuccessful(input.taskCompletions, task.id),
    task,
  }));
};
// Failed or invalidated branches leave the Kappa totals unless the task was already completed.
const countsTowardKappa = (state: KappaTaskState): boolean =>
  state.successful || (!state.failed && !state.invalid);
const isEligibleCollectorTask = (state: KappaTaskState, ids?: ReadonlySet<string>): boolean =>
  (ids?.has(state.task.id) ?? isCollectorTask(state.task)) && countsTowardKappa(state);
const summarizeKappaTasks = (states: KappaTaskState[]): { completed: number; total: number } => {
  const kappaStates = states.filter((state) => state.task.kappaRequired === true);
  return {
    completed: kappaStates.filter((state) => state.successful).length,
    total: kappaStates.filter(countsTowardKappa).length,
  };
};
const requiredKappaItemCount = (requirement: MergedKappaItemRequirement): number =>
  Math.max(0, requirement.count || 1);
const highestObjectiveCount = (
  objectiveIds: string[],
  taskObjectives: Record<string, TaskObjectiveProgress>
): number =>
  objectiveIds.reduce(
    (currentMax, objectiveId) =>
      Math.max(currentMax, getObjectiveCount(taskObjectives, objectiveId)),
    0
  );
const hasCompletedObjectives = (
  objectiveIds: string[],
  taskObjectives: Record<string, TaskObjectiveProgress>
): boolean =>
  objectiveIds.length > 0 &&
  objectiveIds.every((objectiveId) => taskObjectives[objectiveId]?.complete === true);
const collectedKappaItemCount = (
  requirement: MergedKappaItemRequirement,
  input: ComputeStreamerKappaMetricsInput
): number => {
  const requiredCount = requiredKappaItemCount(requirement);
  if (isTaskSuccessful(input.taskCompletions, requirement.taskId)) {
    return requiredCount;
  }
  const currentCount = Math.min(
    requiredCount,
    highestObjectiveCount(requirement.objectiveIds, input.taskObjectives)
  );
  return hasCompletedObjectives(requirement.objectiveIds, input.taskObjectives) ||
    requiredCount <= currentCount
    ? requiredCount
    : currentCount;
};
const summarizeKappaItems = (
  input: ComputeStreamerKappaMetricsInput,
  eligibleTaskIds: Set<string>
): { collected: number; total: number } => {
  const requirements = mergeKappaItemRequirements(input.neededItemTaskObjectives, eligibleTaskIds);
  return {
    collected: requirements.reduce(
      (sum, requirement) => sum + collectedKappaItemCount(requirement, input),
      0
    ),
    total: requirements.reduce((sum, requirement) => sum + requiredKappaItemCount(requirement), 0),
  };
};
const summarizeProgress = (done: number, total: number) => ({
  percentage: calculatePercentage(done, total),
  remaining: Math.max(total - done, 0),
  total,
});
export const computeStreamerKappaMetrics = (
  input: ComputeStreamerKappaMetricsInput
): StreamerKappaMetrics => {
  const taskStates = readKappaTaskStates(input);
  const eligibleCollectorTaskIds = new Set(
    taskStates
      .filter((state) => isEligibleCollectorTask(state, input.collectorIds))
      .map((state) => state.task.id)
  );
  const tasks = summarizeKappaTasks(taskStates);
  const items = summarizeKappaItems(input, eligibleCollectorTaskIds);
  return {
    items: { collected: items.collected, ...summarizeProgress(items.collected, items.total) },
    tasks: { completed: tasks.completed, ...summarizeProgress(tasks.completed, tasks.total) },
  };
};
