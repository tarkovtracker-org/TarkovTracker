import {
  TRACKING_GAME_MODES,
  type GameMode,
  configuredTraderUnlockTaskIds,
  GAME_MODE_VALUES,
  API_GAME_MODES,
} from '@/utils/constants';
import {
  isEligibleImportEvent,
  knownQuestEventTime,
  latestEftQuestEvents,
  type EftQuestEventMode,
  type EftQuestEventStatus,
  type EftQuestImportEvent,
} from '@/utils/eft-logs/questParser';
import {
  hasImportedAcceptance,
  importedAcceptanceSignature,
} from '@/utils/shiftingBalanceAcceptance';
import { tarkovApiFetch } from '@/utils/tarkovApiFetch';
import { isTaskImportCatalog, type TaskImportCatalogPayload } from '@/utils/taskImportCatalog';
import { dedupeTaskObjectiveIds, normalizeTaskObjectives } from '@/utils/taskNormalization';
import {
  isTaskActive,
  isTaskComplete,
  isTaskFailed,
  type RawTaskCompletion,
} from '@/utils/taskStatus';
import type { UserProgressData } from '@/types/progress';
import type { Task, TaskObjective } from '@/types/tarkov';
export const EFT_QUEST_STATES = ['completed', 'started', 'failed'] as const;
export interface EftLogImportSelection {
  modes: readonly EftQuestEventMode[];
  statuses: readonly EftQuestEventStatus[];
  since: Partial<Record<GameMode, number>>;
}
/** Known modes default on; unidentified history requires opt-in when known evidence is available.
 * `since` seeds per-mode cutoffs, such as the start of each mode's current prestige run.
 */
export function createEftLogImportSelection(
  events: EftQuestImportEvent[] = [],
  since: Partial<Record<GameMode, number>> = {}
): EftLogImportSelection {
  const modes: EftQuestEventMode[] = [...TRACKING_GAME_MODES];
  if (!events.some(isEligibleImportEvent)) modes.push('unknown');
  return { modes, statuses: [...EFT_QUEST_STATES], since: { ...since } };
}
/** Rejects invalid/out-of-range dates rather than allowing them to widen selected history. */
export function isInvalidEftLogCutoff(time: number | undefined): boolean {
  if (time === undefined) return false;
  return !Number.isFinite(time) || time < 0 || time > 8.64e15;
}
/** Unidentified history may only route into an explicitly chosen, included destination. */
export function eftEventDestination(
  mode: EftQuestEventMode,
  selection: EftLogImportSelection,
  targetMode?: GameMode
): GameMode | undefined {
  const destination = mode === 'unknown' ? targetMode : mode;
  return destination && selection.modes.includes(destination) ? destination : undefined;
}
/** Only selected sources and the unidentified destination can apply a cutoff. */
export function hasInvalidEftLogCutoff(
  selection: EftLogImportSelection,
  targetMode?: GameMode
): boolean {
  return selection.modes.some((mode) => {
    const destination = eftEventDestination(mode, selection, targetMode);
    return destination !== undefined && isInvalidEftLogCutoff(selection.since[destination]);
  });
}
/** Applies the destination's reset cutoff to original event time, never its replay delivery time. */
function isWithinImportHistory(
  event: EftQuestImportEvent,
  selection: EftLogImportSelection,
  targetMode?: GameMode
): boolean {
  const mode = eftEventDestination(event.mode, selection, targetMode);
  if (!mode) return false;
  const cutoff = selection.since[mode];
  if (cutoff === undefined) return true;
  const time = knownQuestEventTime(event);
  return time !== null && time >= cutoff;
}
/** Filters source modes/history before routing, and quest states only after latest-state reconciliation.
 * Filtering states first could resurrect an older completion superseded by a failure or restart.
 */
export function selectEftImportEvents(
  events: EftQuestImportEvent[],
  selection: EftLogImportSelection,
  targetMode?: GameMode
): EftQuestImportEvent[] {
  const history = events.filter(
    (event) =>
      selection.modes.includes(event.mode) && isWithinImportHistory(event, selection, targetMode)
  );
  return latestEftQuestEvents(history, targetMode).filter((event) =>
    selection.statuses.includes(event.status)
  );
}
/** Latest quest states the cutoffs leave out: what the selection would import without them.
 * Every event of such a quest predates its destination cutoff, so none of it is applied.
 * Events matching no destination task would never import, so they are not reported as skipped.
 */
export function eftEventsSkippedByCutoff(
  events: EftQuestImportEvent[],
  selection: EftLogImportSelection,
  targetMode?: GameMode
): EftQuestImportEvent[] {
  const uncut = selectEftImportEvents(events, { ...selection, since: {} }, targetMode);
  return uncut.filter(
    (event) => isEligibleImportEvent(event) && !isWithinImportHistory(event, selection, targetMode)
  );
}
export interface EftLogDeltaTask {
  id: string;
  name: string;
  mode: GameMode;
}
export interface EftLogImportDelta {
  newCompleted: EftLogDeltaTask[];
  newStarted: EftLogDeltaTask[];
  newFailed: EftLogDeltaTask[];
  alreadySyncedCount: number;
  totalNewChanges: number;
}
type ModeImportProgress = {
  taskCompletions?: Record<string, RawTaskCompletion>;
  taskAvailability?: UserProgressData['taskAvailability'];
};
export interface ComputeEftLogsImportDeltaParams {
  events: EftQuestImportEvent[];
  selection: EftLogImportSelection;
  targetMode?: GameMode;
  catalogsByMode: Partial<Record<GameMode, readonly Task[]>>;
  progressByMode: Partial<Record<GameMode, ModeImportProgress>>;
}
const VALID_MODES = new Set<string>(GAME_MODE_VALUES);
const isAlreadySynced = (
  { questId, status }: EftQuestImportEvent,
  progress: ModeImportProgress | undefined
) => {
  const completions = progress?.taskCompletions ?? {};
  const current = completions[questId];
  if (isTaskComplete(current)) return true;
  if (status === 'failed') return isTaskFailed(current);
  if (status !== 'started' || !isTaskActive(current)) return false;
  return (
    !importedAcceptanceSignature(questId) ||
    hasImportedAcceptance(questId, {
      completions,
      confirmations: progress?.taskAvailability,
    })
  );
};
const canImportTask = (
  event: EftQuestImportEvent,
  taskNames: Map<string, string>,
  recoveryIds: Set<string>
) =>
  taskNames.has(event.questId) || (event.status === 'completed' && recoveryIds.has(event.questId));
/**
 * Compares selected log events against current tracker state without mutating stores or switching modes.
 */
export function computeEftLogsImportDelta({
  events,
  selection,
  targetMode,
  catalogsByMode,
  progressByMode,
}: ComputeEftLogsImportDeltaParams): EftLogImportDelta {
  const newCompleted: EftLogDeltaTask[] = [];
  const newStarted: EftLogDeltaTask[] = [];
  const newFailed: EftLogDeltaTask[] = [];
  const changes = { completed: newCompleted, started: newStarted, failed: newFailed };
  let alreadySyncedCount = 0;
  const taskNameMaps = new Map<GameMode, Map<string, string>>();
  const recoveryIdSets = new Map<GameMode, Set<string>>();
  for (const mode of GAME_MODE_VALUES) {
    const tasks = catalogsByMode[mode] ?? [];
    taskNameMaps.set(mode, new Map(tasks.map((task) => [task.id, task.name?.trim() || task.id])));
    recoveryIdSets.set(mode, new Set(configuredTraderUnlockTaskIds(mode)));
  }
  const seenPerMode = new Map(GAME_MODE_VALUES.map((mode) => [mode, new Set<string>()]));
  for (const event of selectEftImportEvents(events, selection, targetMode)) {
    if (!isEligibleImportEvent(event)) continue;
    const mode = event.mode;
    if (!VALID_MODES.has(mode)) continue;
    const nameMap = taskNameMaps.get(mode)!;
    const recoveryIds = recoveryIdSets.get(mode)!;
    if (!canImportTask(event, nameMap, recoveryIds)) continue;
    const seen = seenPerMode.get(mode)!;
    if (seen.has(event.questId)) continue;
    seen.add(event.questId);
    const entry: EftLogDeltaTask = {
      id: event.questId,
      name: nameMap.get(event.questId) ?? event.questId,
      mode,
    };
    if (isAlreadySynced(event, progressByMode[mode])) alreadySyncedCount++;
    else changes[event.status].push(entry);
  }
  return {
    newCompleted,
    newStarted,
    newFailed,
    alreadySyncedCount,
    totalNewChanges: newCompleted.length + newStarted.length + newFailed.length,
  };
}
/** Loads a whole destination snapshot independently of UI hydration and mode switches. */
export async function loadEftImportTaskCatalog(mode: GameMode): Promise<Task[]> {
  const gameMode = API_GAME_MODES[mode];
  const response = await tarkovApiFetch<TaskImportCatalogPayload>('/api/tarkov/tasks-import', {
    query: { gameMode },
    cache: 'no-store',
    timeout: 15000,
  });
  if (!isTaskImportCatalog(response, gameMode))
    throw new Error('Task metadata could not be loaded for log import.');
  const tasks = response.data.tasks.map((task) => ({
    ...task,
    objectives: normalizeTaskObjectives<TaskObjective>(task.objectives),
  }));
  return dedupeTaskObjectiveIds(tasks).tasks;
}
