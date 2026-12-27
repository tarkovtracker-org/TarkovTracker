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
export interface TaskRequirement {
  taskId: string;
  taskName: string;
  pinned: boolean;
  equipment: TarkovItem[];
  /** Groups where any one item is enough. */
  choices: TarkovItem[][];
  counts: Record<string, number>;
  keyGroups: TarkovItem[][];
}
export interface PlayerRequirements {
  playerId: string;
  tasks: TaskRequirement[];
}
const itemDisplayName = (item: TarkovItem | undefined): string =>
  item?.shortName || item?.name || '';
const compareItems = (a: TarkovItem | undefined, b: TarkovItem | undefined): number =>
  itemDisplayName(a).localeCompare(itemDisplayName(b));
const uniqueGroups = (groups: TarkovItem[][]): TarkovItem[][] =>
  [...new Map(groups.map((group) => [itemChoiceKey(group), group])).values()].sort((a, b) =>
    compareItems(a[0], b[0])
  );
const collectKeyGroups = (objectives: TaskObjective[]): TarkovItem[][] =>
  uniqueGroups(
    objectives
      .flatMap((objective) => objective.requiredKeys ?? [])
      .map((group) => distinctObjectiveItems(group).sort(compareItems))
      .filter((group) => group.length > 0)
  );
const collectEquipment = (objectives: TaskObjective[]) => {
  const counts: Record<string, number> = {};
  const equipment: TarkovItem[] = [];
  const choices: TarkovItem[][] = [];
  const addCount = (key: string, objective: TaskObjective) => {
    counts[key] = (counts[key] ?? 0) + (objective.count ?? 1);
  };
  for (const objective of objectives) {
    const requirement = getObjectiveBringRequirement(objective);
    for (const item of requirement.equipment) addCount(item.id, objective);
    equipment.push(...requirement.equipment);
    if (requirement.choice.length === 0) continue;
    addCount(itemChoiceKey(requirement.choice), objective);
    choices.push(requirement.choice);
  }
  return {
    counts,
    equipment: distinctObjectiveItems(equipment).sort(compareItems),
    choices: uniqueGroups(choices),
  };
};
const hasRequirements = (task: TaskRequirement): boolean =>
  [task.equipment, task.choices, task.keyGroups].some((entries) => entries.length > 0);
/**
 * Lists what each player still has to bring to the selected map, by task. The local player comes
 * first and pinned tasks lead each list. Rows follow the same Pinned, Self and Team toggles as the
 * map markers.
 */
export function useMapRequiredItems({
  mapId,
  tasks,
  objectiveVisibility,
}: MapRequiredItemsOptions): ComputedRef<PlayerRequirements[]> {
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
  const isOnMap = (objective: TaskObjective): boolean =>
    objective.maps?.some((map) => mapIds.value.includes(map.id)) === true;
  const isNeededBy = (objective: TaskObjective, playerId: string): boolean =>
    objectiveVisibility.value.get(objective.id)?.neededBy.includes(playerId) === true;
  const toRequirement = (task: Task, playerId: string): TaskRequirement => {
    const objectives = (task.objectives ?? []).filter(
      (objective) => isOnMap(objective) && isNeededBy(objective, playerId)
    );
    return {
      taskId: task.id,
      taskName: task.name ?? '',
      pinned: pinnedTaskIds.value.has(task.id),
      keyGroups: collectKeyGroups(objectives),
      ...collectEquipment(objectives),
    };
  };
  const playerIds = computed(() => {
    const ids = [...objectiveVisibility.value.values()].flatMap((entry) => entry.neededBy);
    return [...new Set(['self', ...ids])];
  });
  return computed(() =>
    playerIds.value
      .map((playerId) => ({
        playerId,
        tasks: tasks.value
          .filter((task) => isShown(task, playerId))
          .map((task) => toRequirement(task, playerId))
          .filter(hasRequirements)
          .sort((a, b) => Number(b.pinned) - Number(a.pinned)),
      }))
      .filter((player) => player.tasks.length > 0)
  );
}
