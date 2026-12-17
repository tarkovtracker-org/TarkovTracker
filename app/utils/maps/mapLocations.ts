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
const firstEntryMapId = (entries?: readonly { map?: { id: string } }[]): string | undefined =>
  entries?.[0]?.map?.id;
const getListedMapId = (
  objectiveMaps: TaskObjectiveIndex<ObjectiveMapInfo> | undefined,
  objective: TaskObjectiveRef
): string | null => findObjectiveMapInfo(objectiveMaps, objective)?.mapID || null;
/** The objective's map: its first zone's, else its first possible location's, else its listed map. */
export function getObjectiveMapId(
  objective: TaskObjective,
  objectiveMaps?: TaskObjectiveIndex<ObjectiveMapInfo>
): string | null {
  const { id, taskId } = objective;
  if (!taskId) return null;
  return (
    firstEntryMapId(objective.zones) ||
    firstEntryMapId(objective.possibleLocations) ||
    getListedMapId(objectiveMaps, { id, taskId })
  );
}
