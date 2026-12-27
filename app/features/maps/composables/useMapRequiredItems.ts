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
interface NeedPlacement {
  objectiveId: string;
  markedIds: string[];
  spotChoices: number | undefined;
}
interface TaskKeyRequirement {
  options: TarkovItem[];
  players: Set<string>;
  objectiveIds: Set<string>;
  firstObjectiveId: string;
  selfNeedsFirstObjective: boolean;
  markedObjectiveIds: string[];
  spotChoices?: number;
}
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
const appendUnique = (list: string[], value: string) => {
  if (!list.includes(value)) list.push(value);
};
const createTaskKey = (
  objectiveId: string,
  players: string[],
  options: TarkovItem[],
  marked: boolean,
  spotChoices: number | undefined
): TaskKeyRequirement => ({
  options,
  players: new Set(players),
  objectiveIds: new Set([objectiveId]),
  firstObjectiveId: objectiveId,
  selfNeedsFirstObjective: players.includes('self'),
  markedObjectiveIds: marked ? [objectiveId] : [],
  spotChoices,
});
const preferSelfObjective = (
  existing: TaskKeyRequirement,
  objectiveId: string,
  players: string[]
) => {
  if (existing.selfNeedsFirstObjective || !players.includes('self')) return;
  existing.firstObjectiveId = objectiveId;
  existing.selfNeedsFirstObjective = true;
};
const mergeTaskKey = (
  existing: TaskKeyRequirement,
  objectiveId: string,
  players: string[],
  marked: boolean
) => {
  players.forEach((playerId) => existing.players.add(playerId));
  existing.objectiveIds.add(objectiveId);
  preferSelfObjective(existing, objectiveId, players);
  if (marked) appendUnique(existing.markedObjectiveIds, objectiveId);
  if (existing.objectiveIds.size > 1) existing.spotChoices = undefined;
};
const recordTaskKey = (
  taskKeys: Map<string, TaskKeyRequirement>,
  objectiveId: string,
  players: string[],
  options: TarkovItem[],
  marked: boolean,
  spotChoices: number | undefined
) => {
  const key = itemChoiceKey(options);
  const existing = taskKeys.get(key);
  if (!existing) {
    taskKeys.set(key, createTaskKey(objectiveId, players, options, marked, spotChoices));
    return;
  }
  mergeTaskKey(existing, objectiveId, players, marked);
};
const buildPlayerRank = (
  teamStoreIds: string[],
  visibility: ReadonlyMap<string, MapObjectiveVisibility>
): Map<string, number> => {
  const visiblePlayers = [...visibility.values()].flatMap((entry) => entry.neededBy);
  return new Map(
    [...new Set(['self', ...teamStoreIds, ...visiblePlayers])].map((id, index) => [id, index])
  );
};
const orderPlayers = (players: ReadonlySet<string>, rank: ReadonlyMap<string, number>): string[] =>
  [...players].sort((a, b) => (rank.get(a) ?? Infinity) - (rank.get(b) ?? Infinity));
const getOrCreateGroup = (
  groups: Map<string, RequirementGroup>,
  playerIds: string[]
): RequirementGroup => {
  const key = playerIds.join();
  const existing = groups.get(key);
  if (existing) return existing;
  const group: RequirementGroup = { playerIds, tasks: [] };
  groups.set(key, group);
  return group;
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
    const store = progressStore.teamStores?.[playerId];
    const count = store ? getters.getObjectiveCount(store.$state)(objective.id) : 0;
    const recorded = Number.isFinite(count) ? Math.max(0, count) : 0;
    const required = objective.count ?? 1;
    return recorded < required ? required - recorded : required;
  };
  const getTaskRow = (group: RequirementGroup, task: Task, objectiveId: string) => {
    const existing = group.tasks.find((row) => row.taskId === task.id);
    if (existing) return existing;
    const row: TaskRequirement = {
      taskId: task.id,
      taskName: task.name ?? '',
      pinned: pinnedTaskIds.value.has(task.id),
      objectiveId,
      items: [],
    };
    group.tasks.push(row);
    return row;
  };
  const addNeeds = (
    groups: Map<string, RequirementGroup>,
    task: Task,
    playerIds: string[],
    needs: Need[],
    placement: NeedPlacement
  ) => {
    if (playerIds.length === 0 || needs.length === 0) return;
    const group = getOrCreateGroup(groups, playerIds);
    const row = getTaskRow(group, task, placement.objectiveId);
    for (const need of needs) {
      addNeed(row.items, need, placement.markedIds, placement.spotChoices);
    }
  };
  const addObjectiveItems = (
    groups: Map<string, RequirementGroup>,
    task: Task,
    objective: TaskObjective,
    players: string[]
  ) => {
    const visibility = objectiveVisibility.value.get(objective.id);
    const placement: NeedPlacement = {
      objectiveId: objective.id,
      markedIds: isDrawn(visibility) ? [objective.id] : [],
      spotChoices: visibility?.spotChoices,
    };
    const byRemaining = Map.groupBy(players, (playerId) => getRemaining(playerId, objective));
    for (const [remaining, playerIds] of byRemaining) {
      addNeeds(groups, task, playerIds, getItemNeeds(objective, remaining), placement);
    }
  };
  const collectObjectiveKeys = (
    taskKeys: Map<string, TaskKeyRequirement>,
    objective: TaskObjective,
    players: string[]
  ) => {
    if (players.length === 0) return;
    const visibility = objectiveVisibility.value.get(objective.id);
    const marked = isDrawn(visibility);
    for (const need of getKeyNeeds(objective)) {
      recordTaskKey(taskKeys, objective.id, players, need.options, marked, visibility?.spotChoices);
    }
  };
  const flushTaskKeys = (
    groups: Map<string, RequirementGroup>,
    task: Task,
    taskKeys: Map<string, TaskKeyRequirement>,
    playerRank: Map<string, number>
  ) => {
    for (const entry of taskKeys.values()) {
      const playerIds = orderPlayers(entry.players, playerRank);
      const need: Need = { kind: 'key', options: entry.options, count: 1 };
      addNeeds(groups, task, playerIds, [need], {
        objectiveId: entry.firstObjectiveId,
        markedIds: entry.markedObjectiveIds,
        spotChoices: entry.spotChoices,
      });
    }
  };
  /** Players with different quantities left get separate item rows; shared keys merge across a task. */
  const addTask = (
    groups: Map<string, RequirementGroup>,
    task: Task,
    playerRank: Map<string, number>
  ) => {
    const taskKeys = new Map<string, TaskKeyRequirement>();
    for (const objective of task.objectives ?? []) {
      const players = getPlayers(task, objective);
      addObjectiveItems(groups, task, objective, players);
      collectObjectiveKeys(taskKeys, objective, players);
    }
    flushTaskKeys(groups, task, taskKeys, playerRank);
  };
  return computed(() => {
    const groups = new Map<string, RequirementGroup>();
    const playerRank = buildPlayerRank(
      Object.keys(progressStore.teamStores ?? {}),
      objectiveVisibility.value
    );
    for (const task of tasks.value) {
      addTask(groups, task, playerRank);
    }
    for (const group of groups.values()) {
      group.tasks.sort((a, b) => Number(b.pinned) - Number(a.pinned));
    }
    return [...groups.values()].sort(compareGroups);
  });
}
