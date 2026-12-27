import { getObjectiveBringRequirement } from '@/features/tasks/task-objective-equipment';
import { resolveSelectedMapIds } from '@/features/tasks/taskCardHelpers';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { distinctObjectiveItems, itemChoiceKey } from '@/utils/tasks/equipment';
import type { ComputedRef } from '#imports';
import type { MapObjectiveVisibility } from '@/composables/useMapObjectiveMarks';
import type { TarkovItem, Task, TaskObjective } from '@/types/tarkov';
interface MapRequiredItemsOptions {
  mapId: ComputedRef<string>;
  tasks: ComputedRef<Task[]>;
  objectiveVisibility: ComputedRef<ReadonlyMap<string, MapObjectiveVisibility>>;
}
export interface RequiredItem {
  id: string;
  kind: 'item' | 'key';
  /** Any one of these is enough. */
  options: TarkovItem[];
  count: number;
  /** Objectives with a marker on this map where the item is used. */
  objectiveIds: string[];
  /** Places to choose from when one objective accepts any of several. */
  spotChoices?: number;
}
export interface TaskRequirement {
  taskId: string;
  taskName: string;
  pinned: boolean;
  /** The objective a link to the task card should highlight. */
  objectiveId: string;
  items: RequiredItem[];
}
export interface RequirementGroup {
  /** Everyone who still needs exactly these items, local player first. */
  playerIds: string[];
  tasks: TaskRequirement[];
}
type Need = Pick<RequiredItem, 'kind' | 'options' | 'count'>;
const getItemChoices = (objective: TaskObjective): TarkovItem[][] => {
  const { equipment, choice } = getObjectiveBringRequirement(objective);
  return [...equipment.map((item) => [item]), choice].filter((options) => options.length > 0);
};
/**
 * The full quantity until the objective is complete. Its saved count also goes up when an item is
 * only collected, so it cannot say how many are already placed.
 */
const getItemNeeds = (objective: TaskObjective): Need[] =>
  getItemChoices(objective).map((options) => ({
    kind: 'item',
    options,
    count: objective.count ?? 1,
  }));
const getKeyNeeds = (objective: TaskObjective): Need[] =>
  (objective.requiredKeys ?? [])
    .map(distinctObjectiveItems)
    .filter((options) => options.length > 0)
    .map((options) => ({ kind: 'key', options, count: 1 }));
const needId = (need: Need): string => `${need.kind}:${itemChoiceKey(need.options)}`;
const addNeed = (
  items: RequiredItem[],
  need: Need,
  markedObjectiveIds: string[],
  spotChoices: number | undefined
) => {
  const id = needId(need);
  const existing = items.find((item) => item.id === id);
  if (!existing) {
    items.push({ id, ...need, objectiveIds: [...markedObjectiveIds], spotChoices });
    return;
  }
  // One key opens every door it fits; items are used up at each objective.
  if (need.kind === 'item') existing.count += need.count;
  existing.objectiveIds.push(...markedObjectiveIds);
  // Each objective has its own places, so one number would be wrong for the row.
  existing.spotChoices = undefined;
};
const compareGroups = (a: RequirementGroup, b: RequirementGroup): number =>
  Number(b.playerIds.includes('self')) - Number(a.playerIds.includes('self')) ||
  b.playerIds.length - a.playerIds.length;
/**
 * Lists what players still have to bring to the selected map, by task. Items the same players need
 * share one group, so a squad on the same quests reads one list. Rows follow the same Pinned, Self
 * and Team toggles as the map markers.
 */
export function useMapRequiredItems({
  mapId,
  tasks,
  objectiveVisibility,
}: MapRequiredItemsOptions): ComputedRef<RequirementGroup[]> {
  const metadataStore = useMetadataStore();
  const preferencesStore = usePreferencesStore();
  const mapIds = computed(() => resolveSelectedMapIds(mapId.value, metadataStore.mapsWithSvg));
  const pinnedTaskIds = computed(() => new Set(preferencesStore.getPinnedTaskIds));
  const isShown = (task: Task, playerId: string): boolean => {
    if (pinnedTaskIds.value.has(task.id)) return preferencesStore.getMapShowPinnedObjectives;
    return playerId === 'self'
      ? preferencesStore.getMapShowSelfObjectives
      : preferencesStore.getMapShowTeamObjectives;
  };
  /** The map draws a marker once, in its own category, even when several players need it. */
  const isDrawn = (visibility: MapObjectiveVisibility | undefined): boolean => {
    if (!visibility?.hasLocation) return false;
    return {
      pinned: preferencesStore.getMapShowPinnedObjectives,
      self: preferencesStore.getMapShowSelfObjectives,
      team: preferencesStore.getMapShowTeamObjectives,
    }[visibility.category];
  };
  const isOnMap = (objective: TaskObjective): boolean =>
    objective.maps?.some((map) => mapIds.value.includes(map.id)) === true;
  const getPlayers = (task: Task, objective: TaskObjective): string[] => {
    const neededBy = objectiveVisibility.value.get(objective.id)?.neededBy ?? [];
    return isOnMap(objective) ? neededBy.filter((playerId) => isShown(task, playerId)) : [];
  };
  /** Everyone who needs each of the task's keys for any objective, by need id. */
  const getKeyPlayers = (task: Task): Map<string, string[]> => {
    const keyPlayers = new Map<string, string[]>();
    for (const objective of task.objectives ?? []) {
      for (const id of getKeyNeeds(objective).map(needId)) {
        const players = new Set([...(keyPlayers.get(id) ?? []), ...getPlayers(task, objective)]);
        keyPlayers.set(
          id,
          [...players].sort((a, b) => Number(b === 'self') - Number(a === 'self'))
        );
      }
    }
    return keyPlayers;
  };
  const getTaskRow = (group: RequirementGroup, task: Task, objective: TaskObjective) => {
    const existing = group.tasks.find((row) => row.taskId === task.id);
    if (existing) return existing;
    const row: TaskRequirement = {
      taskId: task.id,
      taskName: task.name ?? '',
      pinned: pinnedTaskIds.value.has(task.id),
      objectiveId: objective.id,
      items: [],
    };
    group.tasks.push(row);
    return row;
  };
  const addNeeds = (
    groups: Map<string, RequirementGroup>,
    task: Task,
    objective: TaskObjective,
    playerIds: string[],
    needs: Need[]
  ) => {
    if (playerIds.length === 0 || needs.length === 0) return;
    const key = playerIds.toSorted().join();
    const group = groups.get(key) ?? { playerIds, tasks: [] };
    groups.set(key, group);
    const row = getTaskRow(group, task, objective);
    const visibility = objectiveVisibility.value.get(objective.id);
    const markedIds = isDrawn(visibility) ? [objective.id] : [];
    for (const need of needs) addNeed(row.items, need, markedIds, visibility?.spotChoices);
  };
  /** Items are used up at each objective. One key opens every door, so its players share one row. */
  const addTask = (groups: Map<string, RequirementGroup>, task: Task) => {
    const keyPlayers = getKeyPlayers(task);
    for (const objective of task.objectives ?? []) {
      const players = getPlayers(task, objective);
      if (players.length === 0) continue;
      addNeeds(groups, task, objective, players, getItemNeeds(objective));
      for (const need of getKeyNeeds(objective)) {
        addNeeds(groups, task, objective, keyPlayers.get(needId(need)) ?? [], [need]);
      }
    }
  };
  return computed(() => {
    const groups = new Map<string, RequirementGroup>();
    for (const task of tasks.value) addTask(groups, task);
    for (const group of groups.values()) {
      group.tasks.sort((a, b) => Number(b.pinned) - Number(a.pinned));
    }
    return [...groups.values()].sort(compareGroups);
  });
}
