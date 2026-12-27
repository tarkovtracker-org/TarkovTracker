import { isValidMapSvgConfig, isValidMapTileConfig } from '@/utils/mapCoordinates';
import type { ObjectiveGPSInfo, ObjectiveMapInfo, TarkovMap, TaskObjective } from '@/types/tarkov';
type Position = { x: number; z: number };
function withinBounds(position: Position, bounds: [[number, number], [number, number]]): boolean {
  return [position.x, position.z].every(
    (value, axis) =>
      value >= Math.min(bounds[0][axis]!, bounds[1][axis]!) &&
      value <= Math.max(bounds[0][axis]!, bounds[1][axis]!)
  );
}
function withinMapBounds(map: TarkovMap, position: Position): boolean {
  if (isValidMapSvgConfig(map.svg)) return withinBounds(position, map.svg.bounds);
  if (isValidMapTileConfig(map.tile)) return withinBounds(position, map.tile.bounds);
  return false;
}
/** Validate source-map coordinates, never the transit destination's coordinate system. */
export function isDrawableMapPosition(map: TarkovMap, position?: Position): boolean {
  if (!position || ![position.x, position.z].every(Number.isFinite)) return false;
  // Foreign-map extracts contaminate Ground Zero in all three upstream modes.
  // Keep other maps' legitimate edge exits; this guard also applies to cached catalogs.
  const groundZero = ['653e6760052c01c1c805532f', '65b8d6f5cdde2479cb2a3125'].includes(map.id);
  return !groundZero || withinMapBounds(map, position);
}
/** Per-task lists from the metadata store, keyed by task id. */
type TaskObjectiveIndex<T> = Readonly<Record<string, readonly T[]>>;
/** An objective as the per-task lists find it. */
type TaskObjectiveRef = { id: string; taskId: string };
/** The objective's entry in its task's list of maps. */
export const findObjectiveMapInfo = (
  objectiveMaps: TaskObjectiveIndex<ObjectiveMapInfo> | undefined,
  { id, taskId }: TaskObjectiveRef
): ObjectiveMapInfo | undefined => objectiveMaps?.[taskId]?.find((info) => info.objectiveID === id);
const hasGpsCoordinate = (point: ObjectiveGPSInfo | undefined): boolean =>
  point !== undefined && (point.x !== undefined || point.y !== undefined);
/** The task's GPS list gives the objective an x or y coordinate. */
export const hasObjectiveGpsPoint = (
  objectiveGps: TaskObjectiveIndex<ObjectiveGPSInfo> | undefined,
  { id, taskId }: TaskObjectiveRef
): boolean => hasGpsCoordinate(objectiveGps?.[taskId]?.find((point) => point.objectiveID === id));
const hasPoints = (points: unknown): boolean => Array.isArray(points) && points.length > 0;
const someEntry = <T>(entries: readonly T[] | undefined, test: (entry: T) => boolean): boolean =>
  Array.isArray(entries) && entries.some(test);
/** A zone with an outline or a possible location with positions gives the map a place to show. */
export const hasObjectiveCoordinates = (objective: TaskObjective): boolean =>
  someEntry(objective.zones, (zone) => hasPoints(zone?.outline)) ||
  someEntry(objective.possibleLocations, (location) => hasPoints(location?.positions));
type ObjectiveZoneEntry = NonNullable<TaskObjective['zones']>[number];
type ObjectivePossibleLocationEntry = NonNullable<TaskObjective['possibleLocations']>[number];
const isDrawableZone = (zone: ObjectiveZoneEntry | null | undefined): boolean =>
  (Array.isArray(zone?.outline) && zone.outline.length >= 3) || Boolean(zone?.position);
const isDrawablePossibleLocation = (
  location: ObjectivePossibleLocationEntry | null | undefined
): boolean => Array.isArray(location?.positions) && location.positions.length > 0;
const hasDrawableGpsPoint = (
  objectiveGps: TaskObjectiveIndex<ObjectiveGPSInfo> | undefined,
  { id, taskId }: TaskObjectiveRef
): boolean => {
  const point = objectiveGps?.[taskId]?.find((entry) => entry.objectiveID === id);
  return point?.x != null && point?.y != null;
};
const entryMapIds = (entries?: readonly { map?: { id?: string } }[]): string[] =>
  Array.isArray(entries) ? entries.flatMap((entry) => (entry?.map?.id ? [entry.map.id] : [])) : [];
const drawableEntryMapIds = <T extends { map?: { id?: string } }>(
  entries: readonly T[] | undefined,
  isDrawable: (entry: T) => boolean
): string[] => (Array.isArray(entries) ? entryMapIds(entries.filter(isDrawable)) : []);
const getListedMapIds = (
  objectiveMaps: TaskObjectiveIndex<ObjectiveMapInfo> | undefined,
  { id, taskId }: TaskObjectiveRef
): string[] =>
  (objectiveMaps?.[taskId] ?? [])
    .filter((info) => info.objectiveID === id)
    .map((info) => info.mapID)
    .filter(Boolean);
const hasDirectMapEntries = (objective: TaskObjective): boolean =>
  entryMapIds(objective.zones).length > 0 || entryMapIds(objective.possibleLocations).length > 0;
/** Map IDs where the renderer can actually draw a marker for this objective. */
export function getDrawableObjectiveMapIds(
  objective: TaskObjective,
  objectiveMaps?: TaskObjectiveIndex<ObjectiveMapInfo>,
  objectiveGps?: TaskObjectiveIndex<ObjectiveGPSInfo>
): string[] {
  const { id, taskId } = objective;
  if (!taskId) return [];
  const drawableMaps = [
    ...drawableEntryMapIds(objective.zones, isDrawableZone),
    ...drawableEntryMapIds(objective.possibleLocations, isDrawablePossibleLocation),
  ];
  const includeListed =
    !hasDirectMapEntries(objective) || hasDrawableGpsPoint(objectiveGps, { id, taskId });
  const listedMaps = includeListed ? getListedMapIds(objectiveMaps, { id, taskId }) : [];
  return [...new Set([...drawableMaps, ...listedMaps])];
}
/** The objective's map: its first zone's, else its first possible location's, else its listed map. */
export function getObjectiveMapId(
  objective: TaskObjective,
  objectiveMaps?: TaskObjectiveIndex<ObjectiveMapInfo>
): string | null {
  const { id, taskId } = objective;
  if (!taskId) return null;
  const fallbackMaps = [
    ...entryMapIds(objective.zones),
    ...entryMapIds(objective.possibleLocations),
    ...getListedMapIds(objectiveMaps, { id, taskId }),
  ];
  return fallbackMaps[0] ?? null;
}
