import {
  parseTaskIdAliases,
  type AliasMode,
  type TaskIdAliases,
} from '@tarkovtracker/progress-contracts/taskIdAliases';
import { indexById } from '@/stores/metadata/derivedIndexes';
import { logger } from '@/utils/logger';
import { normalizeTaskObjectives } from '@/utils/taskNormalization';
import type { ObjectiveWithItems } from '@/stores/tarkov/itemPicker';
import type {
  TarkovDataQueryResult,
  TarkovItem,
  TarkovTaskObjectivesQueryResult,
  TarkovTaskRewardsQueryResult,
  TarkovTasksCoreQueryResult,
  Task,
  TaskObjective,
  Trader,
} from '@/types/tarkov';
type CatalogTaskIdAliases = TaskIdAliases | null | undefined;
type ObjectiveUpdate = TarkovTaskObjectivesQueryResult['tasks'][number];
type RewardUpdate = TarkovTaskRewardsQueryResult['tasks'][number];
type CatalogLists = Pick<TarkovDataQueryResult, 'tasks' | 'maps' | 'traders'>;
/** Only a verified live catalog may replace the alias ledger; it never invents one. */
export const readCatalogTaskIdAliases = (
  current: CatalogTaskIdAliases,
  incoming: TarkovTasksCoreQueryResult['taskIdAliases'],
  verified: boolean
): CatalogTaskIdAliases => {
  if (!verified) return current;
  return incoming === undefined ? (current ?? null) : markRaw(parseTaskIdAliases(incoming));
};
/** A cached ledger needs a live check when it maps any retired id differently. */
export const cachedTaskAliasesNeedVerification = (
  cached: TaskIdAliases | undefined,
  verified: CatalogTaskIdAliases
): boolean =>
  Object.entries(cached?.modes ?? {}).some(([mode, mapping]) => {
    const liveTasks = verified?.modes[mode as AliasMode]?.tasks;
    return Object.entries(mapping?.tasks ?? {}).some(
      ([retired, target]) => liveTasks?.[retired] !== target
    );
  });
const sizeOf = (list: readonly unknown[] | null | undefined): number => list?.length ?? 0;
/** List sizes of a catalog payload, which may omit lists. */
export const catalogSizes = (data: CatalogLists) => ({
  tasks: sizeOf(data.tasks),
  maps: sizeOf(data.maps),
  traders: sizeOf(data.traders),
});
/** The catalog lists, with omitted lists read as empty. */
export const catalogLists = (data: CatalogLists): CatalogLists => ({
  tasks: data.tasks || [],
  maps: data.maps || [],
  traders: data.traders || [],
});
const needsPrimaryItem = (
  objective: ObjectiveWithItems
): objective is ObjectiveWithItems & { items: TarkovItem[] } =>
  !objective.item && Array.isArray(objective.items) && objective.items.length > 0;
const withPrimaryItem = (objective: TaskObjective): TaskObjective => {
  const candidate = objective as ObjectiveWithItems;
  if (!objective || !needsPrimaryItem(candidate)) return objective;
  return { ...objective, item: candidate.items[0] };
};
/** Ensure objective.item is populated from objective.items when using the new schema. */
export const withPrimaryObjectiveItems = (objectives: TaskObjective[]): TaskObjective[] => {
  if (!objectives?.length) return objectives;
  return objectives.map(withPrimaryItem);
};
const normalizedObjectiveList = (objectives: unknown): TaskObjective[] =>
  withPrimaryObjectiveItems(normalizeTaskObjectives<TaskObjective>(objectives));
const withCatalogTrader = (
  trader: Task['trader'],
  tradersById: Map<string, Trader>
): Task['trader'] =>
  trader?.id && tradersById.has(trader.id) ? { ...tradersById.get(trader.id), ...trader } : trader;
const normalizeCatalogTask = (task: Task, tradersById: Map<string, Trader>): Task => ({
  ...task,
  trader: withCatalogTrader(task.trader, tradersById),
  objectives: normalizedObjectiveList(task.objectives),
  failConditions: normalizedObjectiveList(task.failConditions),
});
/** Complete each task's trader from the catalog traders and normalize its objective lists. */
export const normalizeCatalogTasks = (tasks: Task[], traders: Trader[]): Task[] => {
  const tradersById = indexById(traders);
  return tasks
    .filter((task): task is Task => Boolean(task))
    .map((task) => normalizeCatalogTask(task, tradersById));
};
type TaskUpdateIndex<U> = { byId: Map<string, U>; duplicates: number };
/** Index detail payloads by task id; a repeated id keeps its last payload and is counted. */
export const indexTaskUpdates = <U extends { id: string }>(
  updates: ReadonlyArray<U | null | undefined> | null | undefined
): TaskUpdateIndex<U> => {
  const valid = (updates || []).filter((update): update is U => Boolean(update?.id));
  const byId = indexById(valid);
  return { byId, duplicates: valid.length - byId.size };
};
export const canMergeTaskUpdates = (updates: Map<string, unknown>, tasks: Task[]): boolean =>
  updates.size > 0 && tasks.length > 0;
/** Apply each task's update, if any; `matched` counts the loaded tasks that had one. */
export const mergeTaskUpdates = <U>(
  tasks: Task[],
  updates: Map<string, U>,
  apply: (task: Task, update: U) => Task
): { tasks: Task[]; matched: number } => ({
  tasks: tasks.map((task) => {
    const update = updates.get(task.id);
    return update ? apply(task, update) : task;
  }),
  matched: tasks.filter((task) => updates.has(task.id)).length,
});
/** Objective payloads replace only the objective lists they carry. */
export const withObjectiveUpdate = (task: Task, update: ObjectiveUpdate): Task => ({
  ...task,
  objectives:
    update.objectives !== undefined ? normalizedObjectiveList(update.objectives) : task.objectives,
  failConditions:
    update.failConditions !== undefined
      ? normalizedObjectiveList(update.failConditions)
      : task.failConditions,
});
/** Reward payloads replace only the reward groups they carry. */
export const withRewardUpdate = (task: Task, update: RewardUpdate): Task => ({
  ...task,
  startRewards: update.startRewards !== undefined ? update.startRewards : task.startRewards,
  finishRewards: update.finishRewards !== undefined ? update.finishRewards : task.finishRewards,
  failureOutcome: update.failureOutcome !== undefined ? update.failureOutcome : task.failureOutcome,
});
/** Dev-only diagnostics for objective payloads that repeat a task id. */
export const logDuplicateObjectiveUpdates = (duplicateUpdates: number, updates: number) => {
  if (import.meta.env.DEV && duplicateUpdates > 0) {
    logger.debug('[MetadataStore] Duplicate task objective updates detected', {
      duplicateUpdates,
      updates,
    });
  }
};
type RewardMergeReport = {
  unmatchedUpdates: number;
  duplicateUpdates: number;
  loadedTasks: number;
  updates: number;
};
/** Dev-only diagnostics for reward payloads that miss loaded tasks or repeat a task id. */
export const logUnmappedRewardUpdates = (report: RewardMergeReport) => {
  if (import.meta.env.DEV && (report.unmatchedUpdates > 0 || report.duplicateUpdates > 0)) {
    logger.debug('[MetadataStore] Task reward updates did not map cleanly to loaded tasks', report);
  }
};
