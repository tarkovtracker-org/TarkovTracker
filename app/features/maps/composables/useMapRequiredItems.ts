import { getObjectiveBringRequirement } from '@/features/tasks/task-objective-equipment';
import { resolveSelectedMapIds } from '@/features/tasks/taskCardHelpers';
import { getters } from '@/stores/progressState';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { useProgressStore } from '@/stores/useProgress';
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
  /** Everyone who still needs exactly these items and quantities, local player first. */
  playerIds: string[];
  tasks: TaskRequirement[];
}
type Need = Pick<RequiredItem, 'kind' | 'options' | 'count'>;
const getItemChoices = (objective: TaskObjective): TarkovItem[][] => {
  const { equipment, choice } = getObjectiveBringRequirement(objective);
  return [...equipment.map((item) => [item]), choice].filter((options) => options.length > 0);
};
const getItemNeeds = (objective: TaskObjective, remaining: number): Need[] =>
  remaining > 0
    ? getItemChoices(objective).map((options) => ({ kind: 'item', options, count: remaining }))
    : [];
const getKeyNeeds = (objective: TaskObjective): Need[] =>
  (objective.requiredKeys ?? [])
    .map(distinctObjectiveItems)
    .filter((options) => options.length > 0)
    .map((options) => ({ kind: 'key', options, count: 1 }));
const addNeed = (
  items: RequiredItem[],
  need: Need,
  markedObjectiveIds: string[],
  spotChoices: number | undefined
) => {
  const id = `${need.kind}:${itemChoiceKey(need.options)}`;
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
 * in the same quantity share one group, so a squad on the same quests reads one list. Rows follow
 * the same Pinned, Self and Team toggles as the map markers.
 */
export function useMapRequiredItems({
  mapId,
  tasks,
  objectiveVisibility,
}: MapRequiredItemsOptions): ComputedRef<RequirementGroup[]> {
  const metadataStore = useMetadataStore();
  const preferencesStore = usePreferencesStore();
  const progressStore = useProgressStore();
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
  /**
   * Extra progress on one objective never counts toward another, so this stays per objective. A full
   * count on an open objective means collected but not placed, or a reopened quest, so the player
   * still has to bring everything.
   */
  const getRemaining = (playerId: string, objective: TaskObjective): number => {
    const store = progressStore.teamStores[playerId];
    const count = store ? getters.getObjectiveCount(store.$state)(objective.id) : 0;
    const recorded = Number.isFinite(count) ? Math.max(0, count) : 0;
    const required = objective.count ?? 1;
    return recorded < required ? required - recorded : required;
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
    const key = playerIds.join();
    const group = groups.get(key) ?? { playerIds, tasks: [] };
    groups.set(key, group);
    const row = getTaskRow(group, task, objective);
    const visibility = objectiveVisibility.value.get(objective.id);
    const markedIds = isDrawn(visibility) ? [objective.id] : [];
    for (const need of needs) addNeed(row.items, need, markedIds, visibility?.spotChoices);
  };
  /** Players with different quantities left get separate item rows, but always share key rows. */
  const addObjective = (
    groups: Map<string, RequirementGroup>,
    task: Task,
    objective: TaskObjective
  ) => {
    const players = getPlayers(task, objective);
    const byRemaining = Map.groupBy(players, (playerId) => getRemaining(playerId, objective));
    for (const [remaining, playerIds] of byRemaining) {
      addNeeds(groups, task, objective, playerIds, getItemNeeds(objective, remaining));
    }
    addNeeds(groups, task, objective, players, getKeyNeeds(objective));
  };
  return computed(() => {
    const groups = new Map<string, RequirementGroup>();
    for (const task of tasks.value) {
      for (const objective of task.objectives ?? []) {
        addObjective(groups, task, objective);
      }
    }
    for (const group of groups.values()) {
      group.tasks.sort((a, b) => Number(b.pinned) - Number(a.pinned));
    }
    return [...groups.values()].sort(compareGroups);
  });
}
