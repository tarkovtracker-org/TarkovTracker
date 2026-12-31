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
type ObjectiveZone = NonNullable<TaskObjective['zones']>[number];
type ObjectivePlace = NonNullable<TaskObjective['possibleLocations']>[number];
/** Per-task lists from the metadata store, keyed by task id. */
type TaskObjectiveIndex<T> = Readonly<Record<string, readonly T[]>>;
/** An objective as the per-task lists find it. */
type TaskObjectiveRef = { id: string; taskId: string };
/** The objective's entry in its task's list of maps. */
export const findObjectiveMapInfo = (
  objectiveMaps: TaskObjectiveIndex<ObjectiveMapInfo> | undefined,
  { id, taskId }: TaskObjectiveRef
): ObjectiveMapInfo | undefined => objectiveMaps?.[taskId]?.find((info) => info.objectiveID === id);
/** The map renderer needs both axes. Zero is valid on either axis. */
export const isGpsPoint = (
  entry: ObjectiveGPSInfo | undefined
): entry is ObjectiveGPSInfo & { x: number; y: number } => entry?.x != null && entry?.y != null;
export const hasObjectiveGpsPoint = (
  objectiveGps: TaskObjectiveIndex<ObjectiveGPSInfo> | undefined,
  { id, taskId }: TaskObjectiveRef
): boolean => isGpsPoint(objectiveGps?.[taskId]?.find((entry) => entry.objectiveID === id));
const hasPoints = (points: unknown): boolean => Array.isArray(points) && points.length > 0;
const someEntry = <T>(entries: readonly T[] | undefined, test: (entry: T) => boolean): boolean =>
  Array.isArray(entries) && entries.some(test);
const hasMap = (entry: { map?: { id: string } } | null | undefined): boolean =>
  Boolean(entry?.map?.id);
/** An outline needs three points to enclose an area. */
export const hasZoneArea = ({ outline }: ObjectiveZone): boolean =>
  Array.isArray(outline) && outline.length >= 3;
/** The map draws a zone from its outline, else from its position. */
export const isDrawableZone = (zone: ObjectiveZone): boolean =>
  hasMap(zone) && (hasZoneArea(zone) || Boolean(zone.position));
export const isDrawablePlace = (place: ObjectivePlace): boolean =>
  hasMap(place) && hasPoints(place.positions);
/** Whether the map can draw the objective from its own zones or possible locations. */
export const hasObjectiveCoordinates = (objective: TaskObjective): boolean =>
  someEntry(objective.zones, isDrawableZone) ||
  someEntry(objective.possibleLocations, isDrawablePlace);
const entryMapIds = (entries: readonly { map?: { id: string } }[] | undefined): string[] =>
  (entries ?? []).flatMap((entry) => entry.map?.id || []);
/** Maps on which an objective's own zones or possible locations can be drawn. */
export const getDrawnMapIds = (
  objective: Pick<TaskObjective, 'zones' | 'possibleLocations'>
): string[] => [
  ...entryMapIds(objective.zones?.filter(isDrawableZone)),
  ...entryMapIds(objective.possibleLocations?.filter(isDrawablePlace)),
];
/** Prefer zones and possible locations, then fall back to listed maps with a GPS point. */
export function getObjectiveMapIds(
  objective: TaskObjective,
  objectiveMaps?: TaskObjectiveIndex<ObjectiveMapInfo>,
  objectiveGps?: TaskObjectiveIndex<ObjectiveGPSInfo>
): string[] {
  const { id, taskId } = objective;
  if (!taskId) return [];
  const located = getDrawnMapIds(objective);
  if (located.length > 0) return located;
  if (!hasObjectiveGpsPoint(objectiveGps, { id, taskId })) return [];
  const listed = objectiveMaps?.[taskId] ?? [];
  return listed.flatMap((info) => (info.objectiveID === id && info.mapID) || []);
}
