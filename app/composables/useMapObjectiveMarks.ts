import { storeToRefs } from 'pinia';
import { useTaskAccountScope } from '@/composables/useTaskAccountScope';
import { getObjectiveGlyphKind } from '@/features/maps/utils/objectiveGlyphs';
import { countSpotChoices } from '@/features/maps/utils/objectiveSpots';
import { resolveSelectedMapIds } from '@/features/tasks/taskCardHelpers';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { useProgressStore } from '@/stores/useProgress';
import { useTarkovStore } from '@/stores/useTarkov';
import {
  getDrawnMapIds,
  hasZoneArea,
  isDrawablePlace,
  isDrawableZone,
  isGpsPoint,
} from '@/utils/maps/mapLocations';
import {
  assignTaskColors,
  getObjectiveTypeColors,
  MAP_OBJECTIVE_PALETTES,
} from '@/utils/maps/objectiveColors';
import type { ComputedRef } from '#imports';
import type { MapElevation } from '@/features/maps/utils/mapElevation';
import type { ObjectiveGPSInfo, ObjectiveMapInfo, Task, TaskObjective } from '@/types/tarkov';
type MapObjectiveZone = MapElevation & { map: { id: string }; outline: { x: number; z: number }[] };
type MapObjectiveLocation = {
  map: { id: string };
  positions?: Array<{ x: number; y?: number; z: number }>;
};
export type MapObjectiveMark = {
  id?: string;
  /** Task the objective belongs to; the map highlights a quest's markers together. */
  taskId?: string;
  /** Chip fill for the quest or objective-type color modes; category mode leaves it unset. */
  color?: string;
  /** Upstream objective type; the map draws a glyph for the action it asks for. */
  type?: string;
  zones: MapObjectiveZone[];
  possibleLocations?: MapObjectiveLocation[];
  users?: string[];
  pinned?: boolean;
  selfNeedsObjective?: boolean;
  /** Places to choose from when any one of several is enough. */
  spotChoices?: number;
};
export type MapObjectiveCategory = 'self' | 'pinned' | 'team';
export type MapObjectiveVisibility = {
  category: MapObjectiveCategory;
  // Players who still need this objective: the task is unlocked, neither complete nor failed, and
  // the objective is not ticked off. Requirement lists must use this rather than `category` or a
  // mark's `users`: a pinned task reports `pinned` even when only a teammate needs it, and `users`
  // falls back to the local player for locked and completed tasks.
  neededBy: string[];
  /** Whether the selected map draws a marker for this objective. */
  hasLocation: boolean;
  /** Places to choose from when any one of several is enough. */
  spotChoices?: number;
};
interface MapObjectiveMarksOptions {
  mapId: ComputedRef<string | null | undefined>;
  shouldShowCompletedObjectives: ComputedRef<boolean>;
  // The Locked and All filters list tasks the player has not unlocked; draw their objectives too.
  shouldShowLockedObjectives?: ComputedRef<boolean>;
  tasks: ComputedRef<Task[]>;
  /** A last filter over the quests with markers here; `eligibleTaskIds` ignores it. */
  isTaskIncluded?: (taskId: string) => boolean;
}
type SelectedMap = { id: string; ids: readonly string[] };
interface ObjectiveLocations {
  zones: MapObjectiveZone[];
  possibleLocations: MapObjectiveLocation[];
}
type ObjectiveZone = NonNullable<TaskObjective['zones']>[number];
type ObjectivePossibleLocation = NonNullable<TaskObjective['possibleLocations']>[number];
type BooleanProgressMap = Record<string, Record<string, boolean>>;
interface ObjectiveUsersOptions {
  taskId: string;
  objectiveId: string;
  teammateIds: string[];
  /** Whether the player is one of the members the view shows. */
  isSelfShown: boolean;
  selfNeedsObjective: boolean;
  selfComplete: boolean;
  selfTaskComplete: boolean;
  selfTaskFailed: boolean;
  selfTaskUnlocked: boolean;
  shouldShowCompletedObjectives: boolean;
  shouldShowLockedObjectives: boolean;
  unlockedTasks: BooleanProgressMap;
  objectiveCompletions: BooleanProgressMap;
  tasksCompletions: BooleanProgressMap;
  tasksFailed: BooleanProgressMap;
}
type SelfObjectiveState = Pick<
  ObjectiveUsersOptions,
  'selfNeedsObjective' | 'selfComplete' | 'selfTaskComplete' | 'selfTaskFailed' | 'selfTaskUnlocked'
>;
const selfStillNeedsObjective = (state: Omit<SelfObjectiveState, 'selfNeedsObjective'>): boolean =>
  state.selfTaskUnlocked && !state.selfTaskComplete && !state.selfTaskFailed && !state.selfComplete;
export const mapObjectiveCategory = (pinned: boolean, users: string[]): MapObjectiveCategory => {
  if (pinned) return 'pinned';
  if (users.includes('self')) return 'self';
  return 'team';
};
const getTeammateUsers = ({
  taskId,
  objectiveId,
  teammateIds,
  unlockedTasks,
  objectiveCompletions,
  tasksCompletions,
  tasksFailed,
}: Pick<
  ObjectiveUsersOptions,
  | 'taskId'
  | 'objectiveId'
  | 'teammateIds'
  | 'unlockedTasks'
  | 'objectiveCompletions'
  | 'tasksCompletions'
  | 'tasksFailed'
>): string[] =>
  teammateIds.filter((teammateId) => {
    const taskUnlocked = unlockedTasks[taskId]?.[teammateId] === true;
    const objectiveDone = objectiveCompletions[objectiveId]?.[teammateId] === true;
    const taskDone = tasksCompletions[taskId]?.[teammateId] === true;
    const taskFailed = tasksFailed[taskId]?.[teammateId] === true;
    return taskUnlocked && !objectiveDone && !taskDone && !taskFailed;
  });
const canShowCompletedObjective = (
  selfComplete: boolean,
  selfTaskComplete: boolean,
  selfTaskFailed: boolean,
  shouldShowCompletedObjectives: boolean
): boolean => {
  if (!shouldShowCompletedObjectives) return false;
  if (!selfComplete) return false;
  if (!selfTaskComplete) return false;
  return !selfTaskFailed;
};
const canShowLockedObjective = ({
  selfTaskUnlocked,
  selfComplete,
  selfTaskComplete,
  selfTaskFailed,
  shouldShowLockedObjectives,
}: ObjectiveUsersOptions): boolean => {
  if (!shouldShowLockedObjectives || selfTaskUnlocked) return false;
  return !selfComplete && !selfTaskComplete && !selfTaskFailed;
};
const canShowSelfFallback = (options: ObjectiveUsersOptions): boolean =>
  canShowCompletedObjective(
    options.selfComplete,
    options.selfTaskComplete,
    options.selfTaskFailed,
    options.shouldShowCompletedObjectives
  ) || canShowLockedObjective(options);
const getPlayersInNeed = (options: ObjectiveUsersOptions): string[] => [
  ...(options.isSelfShown && options.selfNeedsObjective ? ['self'] : []),
  ...getTeammateUsers(options),
];
const getObjectiveUsers = (options: ObjectiveUsersOptions, neededBy: string[]): string[] => {
  if (neededBy.length > 0) return neededBy;
  return canShowSelfFallback(options) ? ['self'] : [];
};
const getZoneLocation = (
  zone: ObjectiveZone,
  selectedMapId: string
): { zone?: MapObjectiveZone; possibleLocation?: MapObjectiveLocation } | null => {
  if (!isDrawableZone(zone)) return null;
  if (hasZoneArea(zone)) {
    return {
      zone: {
        map: { id: selectedMapId },
        outline: getObjectiveOutline(zone),
        position: zone.position,
        top: zone.top,
        bottom: zone.bottom,
      },
    };
  }
  if (!zone.position) return null;
  return {
    possibleLocation: {
      map: { id: selectedMapId },
      positions: [{ x: zone.position.x, y: zone.position.y, z: zone.position.z }],
    },
  };
};
const getObjectiveOutline = (zone: ObjectiveZone): { x: number; z: number }[] =>
  Array.isArray(zone.outline) ? zone.outline.map((point) => ({ x: point.x, z: point.z })) : [];
const appendZoneLocation = (
  locations: ObjectiveLocations,
  location: { zone?: MapObjectiveZone; possibleLocation?: MapObjectiveLocation }
) => {
  if (location.zone) locations.zones.push(location.zone);
  if (location.possibleLocation) locations.possibleLocations.push(location.possibleLocation);
};
const getZoneLocations = (zones: NonNullable<TaskObjective['zones']>, map: SelectedMap) => {
  const locations: ObjectiveLocations = { zones: [], possibleLocations: [] };
  for (const zone of zones) {
    if (!map.ids.includes(zone?.map?.id ?? '')) continue;
    const location = getZoneLocation(zone, map.id);
    if (!location) continue;
    appendZoneLocation(locations, location);
  }
  return locations;
};
const getPossibleLocation = (
  location: ObjectivePossibleLocation,
  selectedMapId: string
): MapObjectiveLocation | null => {
  if (!isDrawablePlace(location)) return null;
  return { map: { id: selectedMapId }, positions: getObjectivePositions(location) };
};
const getObjectivePositions = (
  location: ObjectivePossibleLocation
): Array<{ x: number; y?: number; z: number }> =>
  Array.isArray(location.positions)
    ? location.positions.map((pos) => ({ x: pos.x, y: pos.y, z: pos.z }))
    : [];
const getPossibleLocations = (
  locations: NonNullable<TaskObjective['possibleLocations']>,
  map: SelectedMap
): MapObjectiveLocation[] => {
  const possibleLocations: MapObjectiveLocation[] = [];
  for (const location of locations) {
    if (!map.ids.includes(location?.map?.id ?? '')) continue;
    const possibleLocation = getPossibleLocation(location, map.id);
    if (possibleLocation) possibleLocations.push(possibleLocation);
  }
  return possibleLocations;
};
const isObjectiveOnMap = (
  objectiveId: string,
  map: SelectedMap,
  objectiveMaps: ObjectiveMapInfo[]
): boolean =>
  objectiveMaps.some(
    (mapInfo) => mapInfo.objectiveID === objectiveId && map.ids.includes(mapInfo.mapID)
  );
const getGpsLocation = (
  objectiveId: string,
  selectedMapId: string,
  objectiveGps: ObjectiveGPSInfo[]
): MapObjectiveLocation[] => {
  const gpsInfo = objectiveGps.find((gps) => gps.objectiveID === objectiveId);
  if (!isGpsPoint(gpsInfo)) return [];
  return [
    {
      map: { id: selectedMapId },
      positions: [{ x: gpsInfo.x, z: gpsInfo.y }],
    },
  ];
};
// Merged variants may repeat a location. Compare the projected geometry including elevation.
const uniqueLocations = <T extends MapObjectiveZone | MapObjectiveLocation>(
  locations: T[]
): T[] => {
  if (locations.length < 2) return locations;
  return [...new Map(locations.map((location) => [JSON.stringify(location), location])).values()];
};
const getObjectiveLocations = (
  objective: TaskObjective,
  map: SelectedMap,
  objectiveMaps: ObjectiveMapInfo[],
  objectiveGps: ObjectiveGPSInfo[]
): ObjectiveLocations => {
  const zoneLocations = Array.isArray(objective.zones)
    ? getZoneLocations(objective.zones, map)
    : { zones: [], possibleLocations: [] };
  const directPossibleLocations = Array.isArray(objective.possibleLocations)
    ? getPossibleLocations(objective.possibleLocations, map)
    : [];
  const gpsLocations = isObjectiveOnMap(objective.id, map, objectiveMaps)
    ? getGpsLocation(objective.id, map.id, objectiveGps)
    : [];
  const possibleLocations = [
    ...zoneLocations.possibleLocations,
    ...directPossibleLocations,
    ...gpsLocations,
  ];
  return {
    zones: uniqueLocations(zoneLocations.zones),
    possibleLocations: uniqueLocations(possibleLocations),
  };
};
interface MapObjectiveEntry {
  taskId: string;
  objectiveId: string;
  visibility: MapObjectiveVisibility;
  mark: MapObjectiveMark | null;
}
const collectMapTaskIds = (
  entries: MapObjectiveEntry[],
  categoryEnabled: Record<MapObjectiveCategory, boolean>
): string[] => [
  ...new Set(
    entries
      .filter((entry) => entry.mark && categoryEnabled[entry.visibility.category])
      .map((entry) => entry.taskId)
  ),
];
export function useMapObjectiveMarks({
  mapId,
  shouldShowCompletedObjectives,
  shouldShowLockedObjectives,
  tasks,
  isTaskIncluded = () => true,
}: MapObjectiveMarksOptions): {
  mapObjectiveMarks: ComputedRef<MapObjectiveMark[]>;
  mapObjectiveVisibility: ComputedRef<ReadonlyMap<string, MapObjectiveVisibility>>;
  mapTaskIds: ComputedRef<string[]>;
  eligibleTaskIds: ComputedRef<string[]>;
  /** The game has quests on this map, whether or not the current filters list any. */
  hasMapQuests: ComputedRef<boolean>;
  hiddenTaskIds: ComputedRef<ReadonlySet<string>>;
  mapTaskColors: ComputedRef<ReadonlyMap<string, string>>;
} {
  const metadataStore = useMetadataStore();
  const { isTeamMap, matchesMember, shownMemberIds } = useTaskAccountScope();
  const preferencesStore = usePreferencesStore();
  const progressStore = useProgressStore();
  const tarkovStore = useTarkovStore();
  const { objectiveCompletions, tasksCompletions, tasksFailed, unlockedTasks } =
    storeToRefs(progressStore);
  const showLockedObjectives = computed(() => shouldShowLockedObjectives?.value === true);
  const getSelfObjectiveState = (
    taskId: string,
    objectiveId: string,
    includeSelf: boolean
  ): SelfObjectiveState => {
    const state = {
      selfComplete: tarkovStore.isTaskObjectiveComplete(objectiveId),
      selfTaskComplete: tarkovStore.isTaskComplete(taskId),
      selfTaskFailed: tarkovStore.isTaskFailed(taskId),
      selfTaskUnlocked: unlockedTasks.value[taskId]?.self === true,
    };
    return { ...state, selfNeedsObjective: includeSelf && selfStillNeedsObjective(state) };
  };
  const selectedMapIds = computed(() =>
    mapId.value ? resolveSelectedMapIds(mapId.value, metadataStore.mapsWithSvg) : []
  );
  const isSelectedMap = (id: string) => selectedMapIds.value.includes(id);
  const hasListedQuests = () =>
    Object.values(metadataStore.objectiveMaps ?? {}).some((objectives) =>
      objectives.some(({ mapID }) => isSelectedMap(mapID))
    );
  const hasDrawnQuests = () =>
    (metadataStore.tasks ?? []).some((task) =>
      task.objectives?.some((objective) => getDrawnMapIds(objective).some(isSelectedMap))
    );
  const hasMapQuests = computed(() => hasListedQuests() || hasDrawnQuests());
  const eligibleEntries = computed<MapObjectiveEntry[]>(() => {
    if (!mapId.value) return [];
    const selectedMap = { id: mapId.value, ids: selectedMapIds.value };
    const map = metadataStore.mapsWithSvg?.find(({ id }) => id === selectedMap.id);
    const entries: MapObjectiveEntry[] = [];
    const includeTeammates =
      !preferencesStore.mapTeamAllHidden && preferencesStore.mapRecommendation?.mode !== 'solo';
    const teammateIds = includeTeammates ? shownMemberIds().filter((id) => id !== 'self') : [];
    const isSelfShown = shownMemberIds().includes('self');
    const pinnedTaskIds = new Set(preferencesStore.getPinnedTaskIds);
    tasks.value.forEach((task) => {
      if (!task.objectives) return;
      const includeSelf = !isTeamMap.value || matchesMember(task, 'self');
      const eligibleTeammates = isTeamMap.value
        ? teammateIds.filter((id) => matchesMember(task, id))
        : teammateIds;
      const objectiveMaps = metadataStore.objectiveMaps?.[task.id] ?? [];
      const objectiveGps = metadataStore.objectiveGPS?.[task.id] ?? [];
      task.objectives.forEach((obj) => {
        const selfState = getSelfObjectiveState(task.id, obj.id, includeSelf);
        const userOptions: ObjectiveUsersOptions = {
          taskId: task.id,
          objectiveId: obj.id,
          teammateIds: eligibleTeammates,
          ...selfState,
          isSelfShown,
          shouldShowCompletedObjectives: includeSelf && shouldShowCompletedObjectives.value,
          shouldShowLockedObjectives: includeSelf && showLockedObjectives.value,
          unlockedTasks: unlockedTasks.value,
          objectiveCompletions: objectiveCompletions.value,
          tasksCompletions: tasksCompletions.value,
          tasksFailed: tasksFailed.value,
        };
        const neededBy = getPlayersInNeed(userOptions);
        const users = getObjectiveUsers(userOptions, neededBy);
        if (users.length === 0) return;
        const pinned = pinnedTaskIds.has(task.id);
        const { zones, possibleLocations } = getObjectiveLocations(
          obj,
          selectedMap,
          objectiveMaps,
          objectiveGps
        );
        const hasLocation = zones.length > 0 || possibleLocations.length > 0;
        const spotChoices = countSpotChoices(map, obj, zones);
        const spots = spotChoices ? { spotChoices } : {};
        entries.push({
          taskId: task.id,
          objectiveId: obj.id,
          visibility: {
            category: mapObjectiveCategory(pinned, users),
            neededBy,
            hasLocation,
            ...spots,
          },
          mark: hasLocation
            ? {
                id: obj.id,
                type: obj.type,
                zones,
                possibleLocations,
                users,
                pinned,
                selfNeedsObjective: selfState.selfNeedsObjective,
                ...spots,
              }
            : null,
        });
      });
    });
    return entries;
  });
  const mapObjectiveEntries = computed(() =>
    eligibleEntries.value.filter((entry) => isTaskIncluded(entry.taskId))
  );
  // Tasks that draw at least one marker in an enabled category on this map, before the user's
  // hidden list is applied. Mirrors LeafletMap's category gate, so quests without a drawable
  // marker here (e.g. global quests) never get hide controls or count toward "show only".
  const categoryEnabled = computed<Record<MapObjectiveCategory, boolean>>(() => ({
    self: preferencesStore.getMapShowSelfObjectives ?? true,
    pinned: preferencesStore.getMapShowPinnedObjectives ?? true,
    team: preferencesStore.getMapShowTeamObjectives ?? true,
  }));
  const mapTaskIds = computed(() =>
    collectMapTaskIds(mapObjectiveEntries.value, categoryEnabled.value)
  );
  const eligibleTaskIds = computed(() =>
    collectMapTaskIds(eligibleEntries.value, categoryEnabled.value)
  );
  const hiddenTaskIds = computed<ReadonlySet<string>>(
    () => new Set(preferencesStore.getMapHiddenTaskIds ?? [])
  );
  const shownEntries = computed(() =>
    mapObjectiveEntries.value.filter((entry) => !hiddenTaskIds.value.has(entry.taskId))
  );
  const palette = computed(() => MAP_OBJECTIVE_PALETTES[preferencesStore.getMapObjectivePalette]);
  const colorMode = computed(() => preferencesStore.getMapObjectiveColorMode);
  // Assigned over the quests drawn on this map before the hidden list applies, so hiding or
  // "show only" keeps colors. Completing, unlocking or filtering quests changes that set and may
  // move automatic colors; a picked color stays put.
  const mapTaskColors = computed<ReadonlyMap<string, string>>(() =>
    colorMode.value === 'task'
      ? assignTaskColors(mapTaskIds.value, palette.value, preferencesStore.getMapTaskColors)
      : new Map()
  );
  const typeColors = computed(() => getObjectiveTypeColors(palette.value));
  const markColor = (entry: MapObjectiveEntry): string | undefined => {
    if (colorMode.value === 'task') return mapTaskColors.value.get(entry.taskId);
    if (colorMode.value === 'type')
      return typeColors.value[getObjectiveGlyphKind(entry.mark?.type)];
    return undefined;
  };
  const mapObjectiveMarks = computed(() =>
    shownEntries.value.flatMap((entry) =>
      entry.mark ? [{ ...entry.mark, taskId: entry.taskId, color: markColor(entry) }] : []
    )
  );
  const mapObjectiveVisibility = computed(
    () => new Map(shownEntries.value.map((entry) => [entry.objectiveId, entry.visibility]))
  );
  return {
    mapObjectiveMarks,
    mapObjectiveVisibility,
    mapTaskIds,
    eligibleTaskIds,
    hasMapQuests,
    hiddenTaskIds,
    mapTaskColors,
  };
}
