import {
  reconcileTaskIdentities,
  taskAliasMode,
  type TaskIdAliases,
  type TaskIdAliasMapping,
} from '@tarkovtracker/progress-contracts/taskIdAliases';
import { toProgressEpoch } from '@/stores/tarkov/progressMerge';
import { GAME_MODE_VALUES, type GameMode } from '@/utils/constants';
import {
  mergeTaskAvailability,
  sanitizeTaskAvailabilityMap,
  taskAvailabilityCandidates,
} from '@/utils/taskAvailabilityConfirmation';
import type { UserProgressData, UserState } from '@/stores/progressState';
export const taskAliasesForMode = (
  ledger: TaskIdAliases | null | undefined,
  mode: GameMode
): TaskIdAliasMapping | undefined => {
  const mapping = ledger?.modes[taskAliasMode(mode)];
  return mapping && Object.keys(mapping.tasks).length > 0 ? mapping : undefined;
};
export const hasPlaceholderTaskProgress = (
  progress: UserProgressData | undefined,
  confirmations?: UserProgressData['taskAvailability']
): boolean => {
  if (!progress) return false;
  return [
    progress.taskCompletions,
    progress.taskObjectives,
    progress.taskAvailability,
    confirmations,
  ].some((map) => Object.keys(map ?? {}).some((id) => id.startsWith('placeholder_')));
};
export const canonicalAvailabilityCandidates = (
  value: unknown,
  aliases: TaskIdAliasMapping | undefined
) => {
  if (!aliases) return taskAvailabilityCandidates(value);
  const taskAvailability = taskAvailabilityCandidates(value, Object.keys(aliases.tasks).length);
  return reconcileTaskIdentities({ taskAvailability }, aliases).taskAvailability;
};
const withoutIdentityKeys = <T>(
  map: Record<string, T>,
  identities: Array<[string, string]>
): Record<string, T> => {
  const remaining = { ...map };
  for (const [alias, canonical] of identities) {
    Reflect.deleteProperty(remaining, alias);
    Reflect.deleteProperty(remaining, canonical);
  }
  return remaining;
};
const replaceIdentityKeys = <T>(
  merged: Record<string, T>,
  reconciled: Record<string, T>,
  identities: Array<[string, string]>
): Record<string, T> => {
  const result = withoutIdentityKeys(merged, identities);
  for (const [, canonical] of identities) {
    if (Object.hasOwn(reconciled, canonical)) result[canonical] = reconciled[canonical]!;
  }
  return result;
};
const sameEpochInputs = (
  current: UserProgressData,
  previous?: UserProgressData
): [UserProgressData, UserProgressData?] => {
  if (!previous) return [current];
  const currentEpoch = toProgressEpoch(current);
  const previousEpoch = toProgressEpoch(previous);
  if (currentEpoch === previousEpoch) return [current, previous];
  return [currentEpoch > previousEpoch ? current : previous];
};
const replaceTaskRecords = (
  merged: UserProgressData,
  resolved: UserProgressData,
  aliases: TaskIdAliasMapping
) => {
  const objectiveIds = Object.entries(aliases.objectives).map(
    ([source, target]): [string, string] => [source, target.id]
  );
  return {
    taskCompletions: replaceIdentityKeys(
      merged.taskCompletions,
      resolved.taskCompletions,
      Object.entries(aliases.tasks)
    ),
    taskObjectives: replaceIdentityKeys(
      merged.taskObjectives,
      resolved.taskObjectives,
      objectiveIds
    ),
  };
};
/** Resolve each mapped family from the original snapshots, before ordinary merge rules can alter it. */
export const reconcileModeTaskIdentities = (
  merged: UserProgressData,
  current: UserProgressData,
  previous: UserProgressData | undefined,
  aliases: TaskIdAliasMapping | undefined,
  confirmationTieWinner: 'current' | 'previous' = 'current'
): UserProgressData => {
  if (!aliases) return merged;
  const [preferred, other] = sameEpochInputs(current, previous);
  const taskIds = Object.entries(aliases.tasks);
  const currentAvailability = taskAvailabilityCandidates(
    preferred.taskAvailability,
    taskIds.length
  );
  const previousAvailability = taskAvailabilityCandidates(other?.taskAvailability, taskIds.length);
  const resolved = reconcileTaskIdentities(
    { ...preferred, taskAvailability: currentAvailability },
    aliases,
    other && { ...other, taskAvailability: previousAvailability }
  );
  const unrelatedPrevious = withoutIdentityKeys(previousAvailability, taskIds);
  return {
    ...merged,
    ...replaceTaskRecords(merged, resolved, aliases),
    taskAvailability:
      confirmationTieWinner === 'previous'
        ? mergeTaskAvailability(resolved.taskAvailability, unrelatedPrevious)
        : mergeTaskAvailability(unrelatedPrevious, resolved.taskAvailability),
  };
};
/** Keep pending edits outside the families already resolved by the shared identity rules. */
export const retainResolvedTaskIdentities = (
  pending: UserProgressData,
  resolved: UserProgressData,
  aliases: TaskIdAliasMapping | undefined
): UserProgressData => {
  if (!aliases) return pending;
  return {
    ...pending,
    ...replaceTaskRecords(pending, resolved, aliases),
    taskAvailability: sanitizeTaskAvailabilityMap(
      replaceIdentityKeys(
        pending.taskAvailability ?? {},
        resolved.taskAvailability ?? {},
        Object.entries(aliases.tasks)
      )
    ),
  };
};
export const reconcileUserTaskIdentities = (
  state: UserState,
  ledger: TaskIdAliases | null | undefined,
  confirmations?: Partial<Record<GameMode, UserProgressData['taskAvailability']>>
): UserState => {
  if (!ledger) return state;
  const result = { ...state };
  for (const mode of GAME_MODE_VALUES) {
    const progress = state[mode];
    const evidence = {
      ...progress,
      taskAvailability: confirmations?.[mode] ?? progress.taskAvailability,
    };
    result[mode] = reconcileModeTaskIdentities(
      progress,
      evidence,
      undefined,
      taskAliasesForMode(ledger, mode)
    );
  }
  return result;
};
