import {
  configuredTraderUnlockTaskIds,
  TRACKING_GAME_MODES,
  type GameMode,
} from '@/utils/constants';
import { selectEftImportEvents, type EftLogImportSelection } from '@/utils/eft-logs/importPreview';
import {
  isEligibleImportEvent,
  knownQuestEventTime,
  type EftQuestImportEvent,
} from '@/utils/eft-logs/questParser';
import { logger } from '@/utils/logger';
import {
  hasImportedAcceptance,
  importedAcceptanceSignature,
} from '@/utils/shiftingBalanceAcceptance';
import { otherRequirementsSignature } from '@/utils/taskOtherRequirements';
import {
  applyTaskAvailabilityRequirements,
  completeTaskForProgress,
  failTaskForProgress,
  recordImpliedStoryObjectives,
} from '@/utils/taskProgress';
import { getCompletionFlags, isTaskActive } from '@/utils/taskStatus';
import type { useTarkovStore } from '@/stores/useTarkov';
import type { Task } from '@/types/tarkov';
export type ImportTaskIds = Record<GameMode, Set<string>>;
export type ImportTaskSets = {
  completed: ImportTaskIds;
  completedAt: Record<GameMode, Map<string, number>>;
  started: ImportTaskIds;
  failed: ImportTaskIds;
};
/** Reports whether any authoritative task state will be applied to a destination. */
export const hasModeImports = (sets: ImportTaskSets, mode: GameMode): boolean =>
  [sets.completed[mode], sets.started[mode], sets.failed[mode]].some((ids) => ids.size > 0);
/** Reconciles routed events into disjoint completion, start, and failure sets for every mode. */
export const buildImportTaskSets = (
  events: EftQuestImportEvent[],
  targetMode: GameMode | undefined,
  selection: EftLogImportSelection
): ImportTaskSets => {
  const create = (): ImportTaskIds => ({ pvp: new Set(), pve: new Set(), seasonal: new Set() });
  const completedAt: ImportTaskSets['completedAt'] = {
    pvp: new Map(),
    pve: new Map(),
    seasonal: new Map(),
  };
  const sets = { completed: create(), started: create(), failed: create(), completedAt };
  for (const event of selectEftImportEvents(events, selection, targetMode)) {
    if (!isEligibleImportEvent(event)) continue;
    sets[event.status][event.mode].add(event.questId);
    const time = knownQuestEventTime(event);
    if (event.status === 'completed' && time !== null)
      completedAt[event.mode].set(event.questId, time);
  }
  return sets;
};
/** Applies completion requirements without overriding explicit imported states or existing completions. */
export const applyCompletedImports = (
  store: ReturnType<typeof useTarkovStore>,
  tasksMap: Map<string, Task>,
  completedTaskIds: Set<string>,
  completedAt: ReadonlyMap<string, number>,
  explicitOtherStates: Set<string>
): void => {
  const processedCompleted = new Set<string>();
  const processedFailed = new Set<string>();
  const recordCompletionTime = (taskId: string, latestPossibleCompletion?: number) => {
    const observedAt = completedAt.get(taskId) ?? latestPossibleCompletion;
    if (observedAt !== undefined && !explicitOtherStates.has(taskId))
      store.recordEftQuestCompletionTime(taskId, observedAt);
  };
  const completeTask = (taskId: string, latestPossibleCompletion?: number) => {
    const task = tasksMap.get(taskId);
    if (!task) return;
    if (processedCompleted.has(taskId) || explicitOtherStates.has(taskId)) return;
    recordImpliedStoryObjectives(store, task);
    completeTaskForProgress({ store, taskId, tasksMap });
    recordCompletionTime(taskId, latestPossibleCompletion);
    processedCompleted.add(taskId);
  };
  const failTask = (taskId: string) => {
    if (
      [completedTaskIds, explicitOtherStates, processedFailed].some((ids) => ids.has(taskId)) ||
      store.isTaskComplete(taskId)
    )
      return;
    failTaskForProgress({ store, taskId, tasksMap });
    processedFailed.add(taskId);
  };
  const datedFirst = [...completedTaskIds].toSorted(
    (left, right) => (completedAt.get(left) ?? Infinity) - (completedAt.get(right) ?? Infinity)
  );
  for (const taskId of datedFirst) {
    const task = tasksMap.get(taskId);
    const observedAt = completedAt.get(taskId);
    if (task) {
      applyTaskAvailabilityRequirements({
        getCompletion: (id) => store.getCurrentProgressData().taskCompletions?.[id],
        // A completion log does not identify which OR route the player used.
        skipTaskRequirements: Boolean(task.storyUnlocks?.length),
        onCompleteRequirement: (id) => completeTask(id, observedAt),
        onSatisfiedCompletionRequirement: (id) => recordCompletionTime(id, observedAt),
        onFailRequirement: failTask,
        task,
      });
    }
    completeTask(taskId);
  }
};
/** Allows restarts of failed tasks while preserving successful completed progress. */
export const shouldStartImportedTask = (
  alreadyCompleted: boolean,
  flags: ReturnType<typeof getCompletionFlags>
): boolean => !alreadyCompleted && (!flags.complete || flags.failed);
function confirmImportedStart(store: ReturnType<typeof useTarkovStore>, task: Task): void {
  const progress = store.getCurrentProgressData();
  const completions = progress.taskCompletions ?? {};
  const imported = importedAcceptanceSignature(task.id);
  if (
    imported &&
    hasImportedAcceptance(task.id, { completions, confirmations: progress.taskAvailability })
  ) {
    return;
  }
  const signature = imported ?? otherRequirementsSignature(task, completions);
  if (signature) store.confirmTaskAvailability(task.id, signature);
}
/** Restores active task state for imported starts that are not already successfully completed. */
export const applyStartedImports = (
  store: ReturnType<typeof useTarkovStore>,
  tasksMap: Map<string, Task>,
  completedTaskIds: Set<string>,
  startedTaskIds: Set<string>
): void => {
  const completions = store.getCurrentProgressData().taskCompletions ?? {};
  for (const taskId of startedTaskIds) {
    const flags = getCompletionFlags(completions[taskId]);
    if (!shouldStartImportedTask(completedTaskIds.has(taskId), flags)) continue;
    if (!isTaskActive(completions[taskId])) store.setTaskActive(taskId);
    // The game only lets a task start once its start gates are met, so an imported start records
    // its story objectives and confirms its gate signature (after the status write, so it counts).
    const task = tasksMap.get(taskId) ?? { id: taskId };
    recordImpliedStoryObjectives(store, task);
    confirmImportedStart(store, task);
  }
};
/** Persists explicit failures as manual failures so automatic state repair cannot remove them. */
export const applyFailedImports = (
  store: ReturnType<typeof useTarkovStore>,
  tasksMap: Map<string, Task>,
  failed: Set<string>
): void => {
  for (const taskId of failed) {
    if (store.isTaskComplete(taskId)) continue;
    failTaskForProgress({ store, taskId, tasksMap, manual: true });
    // A task can only fail after it started, so its start gates (story objectives) were met.
    recordImpliedStoryObjectives(store, tasksMap.get(taskId) ?? { id: taskId });
  }
};
/** Applies catalog-filtered events to one mode and tracks switches for later restoration. */
export const applyModeImports = async (
  store: ReturnType<typeof useTarkovStore>,
  catalogs: Map<GameMode, Task[]>,
  mode: GameMode,
  activeMode: GameMode,
  taskSets: ImportTaskSets,
  onModeSwitched: (mode: GameMode) => void,
  ownsSession: () => boolean
): Promise<GameMode> => {
  const tasksMap = new Map((catalogs.get(mode) ?? []).map((task) => [task.id, task]));
  const filter = (ids: Set<string>) => new Set([...ids].filter((id) => tasksMap.has(id)));
  const recoveryIds = new Set(configuredTraderUnlockTaskIds(mode));
  const completed = new Set(
    [...taskSets.completed[mode]].filter((id) => tasksMap.has(id) || recoveryIds.has(id))
  );
  const started = filter(taskSets.started[mode]);
  const failed = filter(taskSets.failed[mode]);
  if (![completed, started, failed].some((ids) => ids.size > 0)) return activeMode;
  if (activeMode !== mode) {
    onModeSwitched(mode);
    await store.switchGameMode(mode);
  }
  if (!ownsSession()) return mode;
  applyCompletedImports(
    store,
    tasksMap,
    completed,
    taskSets.completedAt[mode],
    new Set([...started, ...failed])
  );
  // Only explicit, mode-allowlisted completions may recover without metadata. Do not infer gates or objectives.
  completed.forEach((id) => {
    if (tasksMap.has(id)) return;
    store.setTaskComplete(id);
    const observedAt = taskSets.completedAt[mode].get(id);
    if (observedAt !== undefined) store.recordEftQuestCompletionTime(id, observedAt);
  });
  applyFailedImports(store, tasksMap, failed);
  applyStartedImports(store, tasksMap, completed, started);
  return mode;
};
/** Restores the original mode after success or failure without losing the original import error. */
export const restoreImportMode = async (
  store: ReturnType<typeof useTarkovStore>,
  activeMode: GameMode,
  originalMode: GameMode,
  importFailure: unknown
): Promise<unknown> => {
  if (activeMode === originalMode) return importFailure;
  try {
    await store.switchGameMode(originalMode);
    return importFailure;
  } catch (error) {
    logger.error('[EftLogsImport] Failed restoring game mode:', error);
    return importFailure ?? error;
  }
};
/** Applies each destination sequentially and returns enough state to restore the original mode. */
export const applyAllModeImports = async (
  store: ReturnType<typeof useTarkovStore>,
  catalogs: Map<GameMode, Task[]>,
  originalMode: GameMode,
  taskSets: ImportTaskSets,
  ownsSession: () => boolean
): Promise<{ activeMode: GameMode; error: unknown }> => {
  let activeMode = originalMode;
  const trackMode = (mode: GameMode) => {
    activeMode = mode;
  };
  try {
    for (const mode of TRACKING_GAME_MODES) {
      if (!ownsSession()) break;
      activeMode = await applyModeImports(
        store,
        catalogs,
        mode,
        activeMode,
        taskSets,
        trackMode,
        ownsSession
      );
    }
    return { activeMode, error: null };
  } catch (error) {
    return { activeMode, error };
  }
};
