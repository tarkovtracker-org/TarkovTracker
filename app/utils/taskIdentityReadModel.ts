import {
  parseTaskIdAliases,
  reconcileTaskIdentities,
  taskAliasMode,
  type IdentityProgress,
  type TaskIdAliasMapping,
} from '@tarkovtracker/progress-contracts/taskIdAliases';
import {
  isRecord,
  sanitizeObjectiveProgressMap,
  sanitizeTaskCompletionMap,
} from '@/utils/progressSanitizers';
import { taskAvailabilityCandidates } from '@/utils/taskAvailabilityConfirmation';
import type { GameMode } from '@/utils/constants';
export const readTaskAliasesForMode = (
  ledger: unknown,
  mode: GameMode
): TaskIdAliasMapping | undefined => {
  if (ledger === undefined) return undefined;
  const aliases = parseTaskIdAliases(ledger).modes[taskAliasMode(mode)];
  return Object.keys(aliases.tasks).length ? aliases : undefined;
};
export const projectTaskIdentityProgress = <T extends IdentityProgress>(
  progress: T,
  aliases?: TaskIdAliasMapping
): T => (aliases ? reconcileTaskIdentities(progress, aliases) : progress);
export const hasRecordedTaskPlaceholders = (progress: unknown): boolean => {
  if (!isRecord(progress)) return false;
  return [progress.taskCompletions, progress.taskObjectives, progress.taskAvailability].some(
    (map) => isRecord(map) && Object.keys(map).some((id) => id.startsWith('placeholder_'))
  );
};
/** Project a saved row without changing its history or dropping unmapped quest records. */
export const projectRecordedTaskProgress = (
  progress: unknown,
  aliases?: TaskIdAliasMapping
): unknown => {
  if (!aliases || !isRecord(progress) || !hasRecordedTaskPlaceholders(progress)) return progress;
  return reconcileTaskIdentities(
    {
      ...progress,
      taskCompletions: sanitizeTaskCompletionMap(progress.taskCompletions),
      taskObjectives: sanitizeObjectiveProgressMap(progress.taskObjectives),
      taskAvailability: taskAvailabilityCandidates(
        progress.taskAvailability,
        Object.keys(aliases.tasks).length
      ),
    },
    aliases
  );
};
