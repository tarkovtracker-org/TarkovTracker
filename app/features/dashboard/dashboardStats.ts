import { getNeededItemId } from '@/features/neededitems/neededItemFilters';
import { isCurrencyItemId } from '@/utils/constants';
import type { NeededItemHideoutModule, NeededItemTaskObjective, Task } from '@/types/tarkov';
export type MergedNeededTaskObjective = NeededItemTaskObjective & { objectiveIds: string[] };
/** Player progress reads that decide whether a task objective's items count on the dashboard. */
export type ObjectiveRelevanceContext = {
  findTask: (taskId: string) => Task | undefined;
  isAvailableForEdition: (taskId: string) => boolean;
  isFailed: (taskId: string) => boolean;
  isSuccessful: (taskId: string) => boolean;
  isInvalid: (taskId: string) => boolean;
  getFaction: () => string | undefined;
};
type RelevanceInput = Pick<NeededItemTaskObjective, 'item' | 'markerItem' | 'taskId'>;
/** Tasks the signed-in player can work on now. */
export const countSelfUnlocked = (
  unlockedTasks: Record<string, Record<string, boolean>> | null | undefined
): number => Object.values(unlockedTasks ?? {}).filter((teams) => teams?.self).length;
const completedObjectiveCount = (
  task: Task,
  isObjectiveComplete: (objectiveId: string) => boolean
): number =>
  (task.objectives || []).filter((objective) => objective?.id && isObjectiveComplete(objective.id))
    .length;
/** Completed objectives of the tasks that count toward progress totals. */
export const countCompletedObjectives = (
  tasks: Task[],
  isCounted: (taskId: string) => boolean,
  isObjectiveComplete: (objectiveId: string) => boolean
): number =>
  tasks.reduce(
    (count, task) =>
      count + (isCounted(task.id) ? completedObjectiveCount(task, isObjectiveComplete) : 0),
    0
  );
const isCurrencyObjective = (objective: RelevanceInput): boolean => {
  const primaryItem = objective.item ?? objective.markerItem;
  return Boolean(primaryItem && isCurrencyItemId(primaryItem.id));
};
const matchesFaction = (factionName: string | undefined, playerFaction: string | undefined) =>
  Boolean(
    factionName &&
    playerFaction !== undefined &&
    (factionName === 'Any' || factionName === playerFaction)
  );
/** Failed tasks never count; invalid tasks count only once they are completed. */
const isTaskStatusRelevant = (taskId: string, context: ObjectiveRelevanceContext): boolean =>
  context.isAvailableForEdition(taskId) &&
  !context.isFailed(taskId) &&
  (context.isSuccessful(taskId) || !context.isInvalid(taskId));
const isTaskRelevant = (task: Task | undefined, context: ObjectiveRelevanceContext): boolean =>
  Boolean(
    task &&
    isTaskStatusRelevant(task.id, context) &&
    matchesFaction(task.factionName, context.getFaction())
  );
const relatedTask = (objective: RelevanceInput, context: ObjectiveRelevanceContext) =>
  objective.taskId ? context.findTask(objective.taskId) : undefined;
/** Non-currency items of tasks this player can still progress count toward item totals. */
const isObjectiveRelevant = (
  objective: RelevanceInput | null | undefined,
  context: ObjectiveRelevanceContext
): boolean => {
  if (!objective || isCurrencyObjective(objective)) return false;
  return isTaskRelevant(relatedTask(objective, context), context);
};
const mergeByKey = <Item, Merged>(
  items: readonly Item[],
  keyOf: (item: Item) => string | null,
  merge: (existing: Merged | undefined, item: Item) => Merged
): Merged[] => {
  const merged = new Map<string, Merged>();
  for (const item of items) {
    const key = keyOf(item);
    if (key) merged.set(key, merge(merged.get(key), item));
  }
  return Array.from(merged.values());
};
const hasTaskObjectiveIds = (objective: NeededItemTaskObjective | null | undefined) =>
  Boolean(objective?.taskId && objective.id);
const taskItemKey = (
  objective: NeededItemTaskObjective,
  context: ObjectiveRelevanceContext
): string | null => {
  if (!hasTaskObjectiveIds(objective) || !isObjectiveRelevant(objective, context)) return null;
  const itemId = getNeededItemId(objective);
  return itemId ? `${objective.taskId}:${itemId}` : null;
};
const appendUnique = (ids: string[], id: string): string[] =>
  ids.includes(id) ? ids : [...ids, id];
const mergeTaskItem = (
  existing: MergedNeededTaskObjective | undefined,
  objective: NeededItemTaskObjective
): MergedNeededTaskObjective => {
  const count = objective.count || 1;
  if (!existing) return { ...objective, count, objectiveIds: [objective.id] };
  return {
    ...existing,
    count: (existing.count || 1) + count,
    objectiveIds: appendUnique(existing.objectiveIds, objective.id),
  };
};
/** One entry per task and item, summing counts and keeping every merged objective id once. */
export const mergeNeededTaskItems = (
  objectives: NeededItemTaskObjective[],
  context: ObjectiveRelevanceContext
): MergedNeededTaskObjective[] =>
  mergeByKey(objectives, (objective) => taskItemKey(objective, context), mergeTaskItem);
const hasHideoutModuleIds = (requirement: NeededItemHideoutModule | null | undefined) =>
  Boolean(requirement?.id && requirement.hideoutModule?.id);
const hideoutItemKey = (requirement: NeededItemHideoutModule): string | null => {
  if (!hasHideoutModuleIds(requirement)) return null;
  const itemId = getNeededItemId(requirement);
  return itemId && !isCurrencyItemId(itemId) ? `${requirement.hideoutModule.id}:${itemId}` : null;
};
const mergeHideoutItem = (
  existing: NeededItemHideoutModule | undefined,
  requirement: NeededItemHideoutModule
): NeededItemHideoutModule => {
  const count = requirement.count || 1;
  return existing
    ? { ...existing, count: (existing.count || 1) + count }
    : { ...requirement, count };
};
/** One entry per hideout module and non-currency item, summing counts. */
export const mergeNeededHideoutItems = (
  requirements: NeededItemHideoutModule[]
): NeededItemHideoutModule[] => mergeByKey(requirements, hideoutItemKey, mergeHideoutItem);
