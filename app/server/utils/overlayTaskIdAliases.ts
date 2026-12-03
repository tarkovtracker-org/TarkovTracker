import {
  parseTaskIdAliases,
  type TaskIdAliases,
  type TaskIdAliasMapping,
} from '@tarkovtracker/progress-contracts/taskIdAliases';
import { isPlainObject } from '@/server/utils/deepMerge';
import { normalizeTaskObjectives } from '@/utils/taskNormalization';
import type { ValidGameMode } from '@/server/utils/tarkov-cache-config';
import type { CatalogDataset } from '@/utils/catalogDatasets';
export const isSupportedTaskIdAliases = (value: unknown): boolean => {
  try {
    parseTaskIdAliases(value);
    return true;
  } catch {
    return false;
  }
};
export const readCatalogTaskIdAliases = (value: unknown): TaskIdAliases | undefined =>
  value === undefined ? undefined : parseTaskIdAliases(value);
export const readTaskAliasLedgerFromCatalog = (data: unknown): TaskIdAliases | undefined =>
  readCatalogTaskIdAliases(isPlainObject(data) ? data.taskIdAliases : undefined);
type TaskRow = { id: string; objectives?: unknown };
const isTaskRow = (value: unknown): value is TaskRow =>
  isPlainObject(value) && typeof value.id === 'string';
const taskRows = (data: unknown): TaskRow[] =>
  isPlainObject(data) && Array.isArray(data.tasks) ? data.tasks.filter(isTaskRow) : [];
const assertTaskPairs = (tasks: TaskRow[], aliases: TaskIdAliasMapping, mode: ValidGameMode) => {
  for (const [retired, canonical] of Object.entries(aliases.tasks)) {
    if (
      tasks.some(({ id }) => id === retired) ||
      tasks.filter(({ id }) => id === canonical).length !== 1
    )
      throw new Error(`Invalid task aliases for ${mode}: ${retired} -> ${canonical}`);
  }
};
const objectivesForTask = ({ objectives }: TaskRow) =>
  normalizeTaskObjectives<unknown>(objectives)
    .filter(isTaskRow)
    .map(({ id }) => id);
const assertObjectivePairs = (
  tasks: TaskRow[],
  aliases: TaskIdAliasMapping,
  mode: ValidGameMode
) => {
  const objectivePairs = Object.entries(aliases.objectives);
  if (!objectivePairs.length) return;
  const rows = tasks.map((task) => [task.id, objectivesForTask(task)] as const);
  const byTask = new Map(rows);
  const allIds = rows.flatMap(([, objectives]) => objectives);
  const invalid = objectivePairs.find(
    ([retired, { id, taskId }]) =>
      allIds.includes(retired) ||
      allIds.filter((value) => value === id).length !== 1 ||
      !byTask.get(taskId)?.includes(id)
  );
  if (invalid) {
    const [retired, { id, taskId }] = invalid;
    throw new Error(`Invalid task objective aliases for ${mode}: ${retired} -> ${id} on ${taskId}`);
  }
};
/** Shared gate for live core/objectives, immutable precompute, and combined import snapshots. */
export function assertCatalogTaskAliases(
  dataset: CatalogDataset | 'tasks-import',
  data: unknown,
  mode: ValidGameMode,
  ledger: TaskIdAliases | undefined
): void {
  const aliases = ledger?.modes[mode];
  if (!aliases || !Object.keys(aliases.tasks).length) return;
  switch (dataset) {
    case 'tasks-core':
      assertTaskPairs(taskRows(data), aliases, mode);
      return;
    case 'tasks-objectives':
    case 'tasks-import': {
      const tasks = taskRows(data);
      assertTaskPairs(tasks, aliases, mode);
      assertObjectivePairs(tasks, aliases, mode);
    }
  }
}
