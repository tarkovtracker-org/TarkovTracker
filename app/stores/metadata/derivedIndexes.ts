import { normalizeTaskObjectives } from '@/utils/taskNormalization';
import type {
  HideoutLevel,
  HideoutStation,
  ItemRequirement,
  TarkovItem,
  Task,
  TaskObjective,
} from '@/types/tarkov';
/** A hideout station level whose crafts produce an item. */
export type CraftSource = { stationId: string; stationName: string; stationLevel: number };
/** O(1) lookup by id; a later entry with the same id replaces an earlier one. */
export const indexById = <T extends { id: string }>(entries: readonly T[]): Map<string, T> =>
  new Map(entries.map((entry) => [entry.id, entry]));
/** The maintained item index, or one built from the item list while the index is empty. */
export const resolveItemIndex = (
  items: readonly TarkovItem[],
  itemsById: Map<string, TarkovItem>
): Map<string, TarkovItem> => (itemsById.size ? itemsById : indexById(items));
type CraftReward = { itemId: string; source: CraftSource };
const craftRewardEntry = (
  station: HideoutStation,
  level: HideoutLevel,
  reward: ItemRequirement | undefined
): CraftReward[] => {
  const itemId = reward?.item?.id;
  if (!itemId) return [];
  return [
    {
      itemId,
      source: { stationId: station.id, stationName: station.name, stationLevel: level.level },
    },
  ];
};
const levelCraftRewards = (station: HideoutStation, level: HideoutLevel): CraftReward[] =>
  (level.crafts || [])
    .flatMap((craft) => craft.rewardItems || [])
    .flatMap((reward) => craftRewardEntry(station, level, reward));
const stationCraftRewards = (station: HideoutStation): CraftReward[] =>
  (station.levels || []).flatMap((level) => levelCraftRewards(station, level));
const isSameCraftSource = (left: CraftSource, right: CraftSource): boolean =>
  left.stationId === right.stationId && left.stationLevel === right.stationLevel;
/** Craft sources by produced item id, listing each station level once in catalog order. */
export const buildCraftSourceIndex = (stations: HideoutStation[]): Map<string, CraftSource[]> => {
  const sourcesByItemId = new Map<string, CraftSource[]>();
  for (const { itemId, source } of stations.flatMap(stationCraftRewards)) {
    const sources = sourcesByItemId.get(itemId) ?? [];
    if (!sources.some((existing) => isSameCraftSource(existing, source))) {
      sourcesByItemId.set(itemId, [...sources, source]);
    }
  }
  return sourcesByItemId;
};
/** Reverse alternative task lookup: each alternative lists the tasks whose failure it follows. */
export const buildAlternativeSourceIndex = (alternatives: { [taskId: string]: string[] }) => {
  const sources: { [taskId: string]: string[] } = {};
  Object.entries(alternatives).forEach(([sourceId, altIds]) => {
    altIds.forEach((altId) => {
      if (!sources[altId]) {
        sources[altId] = [];
      }
      if (!sources[altId]!.includes(sourceId)) {
        sources[altId]!.push(sourceId);
      }
    });
  });
  return sources;
};
type CountedObjective = TaskObjective & { count: number };
const hasObjectiveCount = (objective: TaskObjective | undefined): objective is CountedObjective =>
  Boolean(objective?.id) && typeof objective?.count === 'number';
/** The id before `dedupeTaskObjectiveIds` appended `:<taskId>`, or '' when it has no suffix. */
const baseObjectiveId = (objectiveId: string, taskId: string): string => {
  const suffix = `:${taskId}`;
  return objectiveId.endsWith(suffix) ? objectiveId.slice(0, -suffix.length) : '';
};
/**
 * Objective counts by objective id. A deduplicated objective also counts under its shared
 * upstream id unless that id already has a count.
 */
export const buildObjectiveCountIndex = (
  tasks: Array<Pick<Task, 'id' | 'objectives'>>
): Map<string, number> => {
  const counts = new Map<string, number>();
  tasks.forEach((task) => {
    normalizeTaskObjectives<TaskObjective>(task.objectives)
      .filter(hasObjectiveCount)
      .forEach((objective) => {
        counts.set(objective.id, objective.count);
        const baseId = baseObjectiveId(objective.id, task.id);
        if (baseId && !counts.has(baseId)) counts.set(baseId, objective.count);
      });
  });
  return counts;
};
