import type { Task } from '@/types/tarkov';
const isPositiveReputation = (amount: number): boolean => Number.isFinite(amount) && amount > 0;
/** A quest's largest reward from a single trader; it alone decides which minimums the quest meets. */
const bestReputationReward = (task: Pick<Task, 'finishRewards'>): number =>
  Math.max(
    0,
    ...(task.finishRewards?.traderStanding ?? [])
      .map(({ standing }) => standing)
      .filter(isPositiveReputation)
  );
/**
 * Minimums that each match a different set of these quests, smallest first. The first one matches
 * every quest that grants reputation; each later one drops at least one more quest.
 */
export const getMapReputationLevels = (tasks: readonly Pick<Task, 'finishRewards'>[]): number[] =>
  [...new Set(tasks.map(bestReputationReward).filter(isPositiveReputation))].sort(
    (first, second) => first - second
  );
/**
 * The offered choice that matches the same quests as the requested minimum: null for all quests, 0
 * for any reputation gain, otherwise a level. A minimum no quest reaches falls back to all quests.
 */
export const resolveMapReputation = (
  requested: number | null,
  levels: readonly number[]
): number | null => {
  if (requested === null) return null;
  const index = levels.findIndex((level) => level >= requested);
  if (index < 0) return null;
  return index === 0 ? 0 : levels[index]!;
};
/** A quest matches when at least one individual trader reward meets the minimum. */
export const meetsMapReputationMinimum = (task: Task, minimum: number | null): boolean => {
  if (minimum === null) return true;
  return (task.finishRewards?.traderStanding ?? []).some(
    ({ standing }) => isPositiveReputation(standing) && standing >= minimum
  );
};
/**
 * Quests the user hid from the Tasks map (#918).
 *
 * Distinct from filter-driven visibility (task filters, trader-standing gating): this only decides
 * whether a task that already passed every filter draws its objectives on the map.
 */
export const normalizeTaskIdList = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  const ids = value.filter((id): id is string => typeof id === 'string' && id.length > 0);
  return [...new Set(ids)];
};
/** Map tasks the user hid, in `mapTaskIds` order. */
export const getHiddenMapTaskIds = (
  mapTaskIds: readonly string[],
  hiddenTaskIds: ReadonlySet<string>
): string[] => mapTaskIds.filter((taskId) => hiddenTaskIds.has(taskId));
/** Hide controls offered in a map marker's popup; only the Tasks page provides them. */
export interface MapTaskVisibilityActions {
  hideTask: (taskId: string) => void;
  showOnlyTask: (taskId: string) => void;
}
