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
export interface PlayerNeed {
  id: string;
  count: number;
}
export interface RequiredItem {
  id: string;
  kind: 'item' | 'key';
  /** Any one of these is enough. */
  options: TarkovItem[];
  /** What the whole squad needs: every player's items added up, or one key for everyone. */
  count: number;
  /** Everyone who still needs it and their own amount, local player first. */
  players: PlayerNeed[];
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
/** What one player needs for one objective. */
type Need = Pick<RequiredItem, 'kind' | 'options' | 'count'>;
interface NeededObjective {
  objective: TaskObjective;
  playerIds: string[];
  needs: Need[];
}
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
/** Items are used up at each objective. One key opens every door it fits. */
const addPlayerNeed = (item: RequiredItem, playerId: string, count: number) => {
  const player = item.players.find(({ id }) => id === playerId);
  if (!player) item.players.push({ id: playerId, count });
  else if (item.kind === 'item') player.count += count;
};
/** Everyone uses up their own items, but a squad can share one key. */
const getSquadCount = ({ kind, players }: RequiredItem): number =>
  kind === 'key' ? 1 : players.reduce((total, player) => total + player.count, 0);
const addNeed = (
  items: RequiredItem[],
  need: Need,
  playerIds: string[],
  markedObjectiveIds: string[],
  spotChoices: number | undefined
) => {
  const id = needId(need);
  let item = items.find((existing) => existing.id === id);
  if (item) {
    // Each objective has its own places, so one number would be wrong for the row.
    item.spotChoices = undefined;
  } else {
    item = { id, ...need, players: [], objectiveIds: [], spotChoices };
    items.push(item);
  }
  for (const playerId of playerIds) addPlayerNeed(item, playerId, need.count);
  item.objectiveIds.push(...markedObjectiveIds);
  item.count = getSquadCount(item);
};
const isNeededBySelf = (row: TaskRequirement): boolean =>
  row.items.some((item) => item.players.some(({ id }) => id === 'self'));
const compareRows = (a: TaskRequirement, b: TaskRequirement): number =>
  Number(b.pinned) - Number(a.pinned) || Number(isNeededBySelf(b)) - Number(isNeededBySelf(a));
/**
 * Lists what the squad still has to bring to the selected map, by task. Each item is listed once
 * with the squad's total and every player's share. Players follow the same Pinned, Self and Team
 * toggles as the map markers, so hidden teammates do not count.
 */
export function useMapRequiredItems({
  mapId,
  tasks,
  objectiveVisibility,
}: MapRequiredItemsOptions): ComputedRef<TaskRequirement[]> {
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
  /** Objectives to bring something for, the local player's first so links and jumps start there. */
  const getNeededObjectives = (task: Task): NeededObjective[] =>
    (task.objectives ?? [])
      .map((objective) => ({
        objective,
        playerIds: getPlayers(task, objective),
        needs: [...getItemNeeds(objective), ...getKeyNeeds(objective)],
      }))
      .filter(({ playerIds, needs }) => playerIds.length > 0 && needs.length > 0)
      .sort((a, b) => Number(b.playerIds.includes('self')) - Number(a.playerIds.includes('self')));
  const getItems = (neededObjectives: NeededObjective[]): RequiredItem[] => {
    const items: RequiredItem[] = [];
    for (const { objective, playerIds, needs } of neededObjectives) {
      const visibility = objectiveVisibility.value.get(objective.id);
      const markedIds = isDrawn(visibility) ? [objective.id] : [];
      for (const need of needs) {
        addNeed(items, need, playerIds, markedIds, visibility?.spotChoices);
      }
    }
    return items;
  };
  const getTaskRows = (task: Task): TaskRequirement[] => {
    const neededObjectives = getNeededObjectives(task);
    const first = neededObjectives[0];
    if (!first) return [];
    return [
      {
        taskId: task.id,
        taskName: task.name ?? '',
        pinned: pinnedTaskIds.value.has(task.id),
        objectiveId: first.objective.id,
        items: getItems(neededObjectives),
      },
    ];
  };
  return computed(() => tasks.value.flatMap(getTaskRows).sort(compareRows));
}
