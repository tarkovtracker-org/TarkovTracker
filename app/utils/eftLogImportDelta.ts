import { configuredTraderUnlockTaskIds, GAME_MODE_VALUES, type GameMode } from '@/utils/constants';
import { selectEftImportEvents, type EftLogImportSelection } from '@/utils/eftLogImportSelection';
import { isEligibleImportEvent, type EftQuestImportEvent } from '@/utils/eftLogQuestParser';
import {
  isTaskActive,
  isTaskComplete,
  isTaskFailed,
  type RawTaskCompletion,
} from '@/utils/taskStatus';
import type { Task } from '@/types/tarkov';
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
export interface ComputeEftLogsImportDeltaParams {
  events: EftQuestImportEvent[];
  selection: EftLogImportSelection;
  targetMode?: GameMode;
  catalogsByMode: Partial<Record<GameMode, readonly Task[]>>;
  completionsByMode: Partial<Record<GameMode, Record<string, RawTaskCompletion> | undefined>>;
}
const VALID_MODES = new Set<string>(GAME_MODE_VALUES);
const isAlreadySynced = (
  status: EftQuestImportEvent['status'],
  current: RawTaskCompletion | undefined
) => {
  if (isTaskComplete(current)) return true;
  if (status === 'failed') return isTaskFailed(current);
  return status === 'started' && isTaskActive(current);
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
  completionsByMode,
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
    const current = completionsByMode[mode]?.[event.questId];
    if (isAlreadySynced(event.status, current)) alreadySyncedCount++;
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
