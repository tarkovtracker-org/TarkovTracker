import type { Task } from '@/types/tarkov';
/** Task type facts a deep link uses to relax filters that would hide the linked task. */
export type TaskLinkTraits = {
  isKappaRequired: boolean;
  isLightkeeperTask: boolean;
  isNonSpecial: boolean;
  canEvaluateRequiredKeys: boolean;
  hasRequiredKeys: boolean;
};
// Without a resolved Lightkeeper trader id, fall back to the trader name.
const isLightkeeperTraderTask = (task: Task, lightkeeperTraderId: string | undefined): boolean =>
  lightkeeperTraderId !== undefined
    ? task.trader?.id === lightkeeperTraderId
    : task.trader?.name?.toLowerCase() === 'lightkeeper';
const isLightkeeperLinkTask = (task: Task, lightkeeperTraderId: string | undefined): boolean =>
  task.lightkeeperRequired === true || isLightkeeperTraderTask(task, lightkeeperTraderId);
const hasTaskRequiredKeys = (task: Task): boolean => (task.requiredKeys?.length ?? 0) > 0;
/** Required keys only count once task objectives have hydrated. */
export const classifyTaskLinkTraits = (
  task: Task,
  lightkeeperTraderId: string | undefined,
  objectivesHydrated: boolean
): TaskLinkTraits => {
  const isKappaRequired = task.kappaRequired === true;
  const isLightkeeperTask = isLightkeeperLinkTask(task, lightkeeperTraderId);
  return {
    isKappaRequired,
    isLightkeeperTask,
    isNonSpecial: !isKappaRequired && !isLightkeeperTask,
    canEvaluateRequiredKeys: objectivesHydrated,
    hasRequiredKeys: objectivesHydrated && hasTaskRequiredKeys(task),
  };
};
// Map-focus and objective links stay on their current task view; plain links move to the list.
export const keepsTaskView = (focusOnMap: boolean, objectiveId: string | undefined): boolean =>
  focusOnMap || Boolean(objectiveId);
