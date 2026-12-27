import { isAvailableTeamTask, type TeamTaskStatus } from '@/utils/allUsersTaskStatus';
import type { TaskSecondaryView } from '@/types/taskFilter';
export type UserTaskState = Omit<TeamTaskStatus, 'teamId'>;
// Hidden tasks stay out of to-do counts but still count once they are finished.
const HIDDEN_TASK_COUNTED_VIEWS: ReadonlySet<string> = new Set(['completed', 'failed']);
// Available and Locked leave out tasks the user can no longer complete.
const INVALID_TASK_EXCLUDED_VIEWS: ReadonlySet<string> = new Set(['available', 'locked']);
const USER_TRADER_VIEW_MATCHERS: Partial<
  Record<TaskSecondaryView, (state: UserTaskState) => boolean>
> = {
  all: () => true,
  available: isAvailableTeamTask,
  locked: ({ isUnlocked, isCompleted, isFailed }) => !isCompleted && !isFailed && !isUnlocked,
  completed: ({ isCompleted, isFailed }) => isCompleted && !isFailed,
  failed: ({ isFailed }) => isFailed,
};
export const countsHiddenTasksInView = (view: string): boolean =>
  HIDDEN_TASK_COUNTED_VIEWS.has(view);
export const excludesInvalidTasksInView = (view: string): boolean =>
  INVALID_TASK_EXCLUDED_VIEWS.has(view);
/** Whether one user's task state belongs in a trader badge for the given status view. */
export const matchesUserTraderView = (view: TaskSecondaryView, state: UserTaskState): boolean => {
  const matcher = USER_TRADER_VIEW_MATCHERS[view];
  return matcher ? matcher(state) : false;
};
export const matchesTaskFaction = (
  taskFaction: string | undefined,
  teamFaction: string | undefined
): boolean => !taskFaction || taskFaction === 'Any' || taskFaction === teamFaction;
