import type { TaskSecondaryView } from '@/types/taskFilter';
export type TeamTaskStatus = {
  teamId: string;
  isUnlocked: boolean;
  isCompleted: boolean;
  isFailed: boolean;
};
export const isAvailableTeamTask = ({
  isUnlocked,
  isCompleted,
  isFailed,
}: Omit<TeamTaskStatus, 'teamId'>): boolean => isUnlocked && !isCompleted && !isFailed;
const hasAvailable = (statuses: readonly TeamTaskStatus[]) => statuses.some(isAvailableTeamTask);
const hasFailed = (statuses: readonly TeamTaskStatus[]) =>
  statuses.some(({ isFailed }) => isFailed);
const allCompleted = (statuses: readonly TeamTaskStatus[]) =>
  statuses.every(({ isCompleted }) => isCompleted);
const allSuccessful = (statuses: readonly TeamTaskStatus[]) =>
  statuses.every(({ isCompleted, isFailed }) => isCompleted && !isFailed);
const matchers: Record<
  Exclude<TaskSecondaryView, 'all'>,
  (statuses: readonly TeamTaskStatus[], isInvalid: boolean) => boolean
> = {
  available: (statuses, isInvalid) => !isInvalid && hasAvailable(statuses),
  failed: hasFailed,
  completed: allSuccessful,
  locked: (statuses, isInvalid) =>
    !isInvalid && !hasAvailable(statuses) && !allCompleted(statuses) && !hasFailed(statuses),
};
export const matchesAllUsersView = (
  view: Exclude<TaskSecondaryView, 'all'>,
  statuses: readonly TeamTaskStatus[],
  isInvalid: boolean
): boolean => matchers[view](statuses, isInvalid);
/** The All status chips use the original exclusive team status for each quest. */
export const getAllUsersCountStatus = (
  statuses: readonly TeamTaskStatus[],
  isInvalid: boolean
): Exclude<TaskSecondaryView, 'all'> | null => {
  if (hasFailed(statuses)) return 'failed';
  if (allSuccessful(statuses)) return 'completed';
  if (isInvalid) return null;
  return hasAvailable(statuses) ? 'available' : 'locked';
};
export const getAllUsersTraderRank = (
  statuses: readonly TeamTaskStatus[],
  isInvalid: boolean
): number => {
  if (!statuses.length) return 4;
  if (!isInvalid && hasAvailable(statuses)) return 0;
  if (allSuccessful(statuses)) return 2;
  if (hasFailed(statuses)) return 3;
  return 1;
};
type UserTraderRankState = Omit<TeamTaskStatus, 'teamId'> & { isInvalid: boolean };
export const getUserTraderRank = (state: UserTraderRankState): number => {
  if (!state.isInvalid && isAvailableTeamTask(state)) return 0;
  if (state.isFailed) return 3;
  if (state.isCompleted) return 2;
  return 1;
};
