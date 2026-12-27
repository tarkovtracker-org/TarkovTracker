import { objectiveAreas } from '@/features/maps/utils/mapZoneUnion';
import type { MapZone } from '@/features/maps/utils/marksHash';
import type { TarkovMap, TaskObjective } from '@/types/tarkov';
/** Placing one item here finishes the objective; visits and kills may use zones differently. */
const PLACEMENT_TYPES = new Set(['mark', 'plantItem', 'plantQuestItem']);
/** Zones centered this close are one place, listed again for another floor or map variant. */
const SAME_SPOT_METERS = 2;
const middle = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;
const isSameSpot = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z) < SAME_SPOT_METERS;
/**
 * How many places the player can choose from when any single one finishes the objective.
 * Undefined when there is no choice to make or more than one item is needed.
 */
export function countSpotChoices(
  map: TarkovMap | undefined,
  { type, count }: Pick<TaskObjective, 'type' | 'count'>,
  zones: MapZone[]
): number | undefined {
  if (!map || (count ?? 1) > 1 || !PLACEMENT_TYPES.has(type ?? '')) return undefined;
  const spots = objectiveAreas(map, zones)
    .map(({ outline }) => ({
      x: middle(outline.map(({ x }) => x)),
      z: middle(outline.map(({ z }) => z)),
    }))
    .filter((spot, index, all) => all.findIndex((other) => isSameSpot(spot, other)) === index);
  return spots.length > 1 ? spots.length : undefined;
}
