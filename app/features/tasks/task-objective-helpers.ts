import { useMetadataStore } from '@/stores/useMetadata';
import {
  findObjectiveMapInfo,
  hasObjectiveCoordinates,
  hasObjectiveGpsPoint,
} from '@/utils/maps/mapLocations';
import type { TaskObjective } from '@/types/tarkov';
const NON_LOCATION_OBJECTIVE_TYPES = new Set([
  'giveItem',
  'giveQuestItem',
  'traderLevel',
  'traderStanding',
  'playerLevel',
  'taskStatus',
  'skill',
  'experience',
  'buildWeapon',
]);
/** Hand-ins and level, standing, skill or build requirements never have a place on a map. */
const isOffMapObjective = ({ type }: TaskObjective): boolean =>
  type !== undefined && NON_LOCATION_OBJECTIVE_TYPES.has(type);
/** An objective listed on a map can still jump to its GPS point from the metadata store. */
function hasGpsFallback(target: TaskObjective, objective: TaskObjective): boolean {
  const taskId = target.taskId ?? objective.taskId;
  if (!taskId) return false;
  const metadataStore = useMetadataStore();
  const listed = { id: objective.id, taskId };
  return (
    findObjectiveMapInfo(metadataStore.objectiveMaps, listed) !== undefined &&
    hasObjectiveGpsPoint(metadataStore.objectiveGPS, listed)
  );
}
/**
 * Checks if an objective has actionable map location data.
 * Used to determine if the "Jump To Map" button should be shown.
 *
 * Returns true when we have actual coordinate data to jump to:
 * - Zones on a map with an outline of three or more points, or a position
 * - PossibleLocations on a map with non-empty positions arrays
 * - GPS fallback coordinates from metadata store
 *
 * @param objective - The basic objective from props
 * @param fullObjective - Optional full objective from metadata store with additional fields
 * @returns true if the objective has actionable coordinate data
 */
export function objectiveHasMapLocation(
  objective: TaskObjective,
  fullObjective?: TaskObjective
): boolean {
  const target = fullObjective ?? objective;
  if (isOffMapObjective(target)) return false;
  return hasObjectiveCoordinates(target) || hasGpsFallback(target, objective);
}
