import clipping, { type Polygon, type Ring } from 'polygon-clipping';
import {
  objectiveElevation,
  zoneFloorKey,
  type MapElevation,
} from '@/features/maps/utils/mapElevation';
import { outlineToLatLngArray } from '@/utils/mapCoordinates';
import type { MapZone } from '@/features/maps/utils/marksHash';
import type { TarkovMap } from '@/types/tarkov';
import type { TacticalHazard } from '@/utils/maps/tacticalLocations';
type Outline = MapZone['outline'];
type Area<T extends MapElevation = MapElevation> = {
  outline: Outline;
  holes: Outline[];
  elevation: T;
};
export type HazardArea = Omit<TacticalHazard, 'outline'> & {
  outline: Outline | null;
  holes: Outline[];
};
const toRing = (outline: Outline): Ring => outline.map(({ x, z }) => [x, z]);
const toOutline = (ring: Ring): Outline => ring.slice(0, -1).map(([x, z]) => ({ x, z }));
function mergeGroup<T extends MapElevation>(areas: Area<T>[]): Area<T>[] {
  if (areas.length < 2) return areas;
  const polygons: Polygon[] = areas.map(({ outline }) => [toRing(outline)]);
  try {
    const merged = clipping.union(polygons);
    if (!merged.length) return areas;
    return merged.map(([outer, ...holes]) => ({
      outline: toOutline(outer!),
      holes: holes.map(toOutline),
      // Only the floor indicator uses elevation. Every member has the same floor coverage.
      elevation: areas[0]!.elevation,
    }));
  } catch {
    // An invalid upstream polygon must not hide the other locations on the map.
    return areas;
  }
}
/** The caller supplies one objective or hazard type. Never union across rendered floors. */
function mergeAreas<T extends MapElevation>(map: TarkovMap, areas: Area<T>[]): Area<T>[] {
  if (areas.length < 2) return areas;
  const groups = new Map<string, Area<T>[]>();
  for (const area of areas) {
    const key = zoneFloorKey(map, area.elevation);
    const group = groups.get(key) ?? [];
    group.push(area);
    groups.set(key, group);
  }
  return [...groups.values()].flatMap(mergeGroup);
}
export function objectiveAreas(map: TarkovMap, zones: MapZone[]): Area[] {
  return mergeAreas(map, objectivePieces(map, zones));
}
/** Check visibility on the same normalized pieces without running a polygon union. */
export function objectivePieces(map: TarkovMap, zones: MapZone[]): Area[] {
  return zones
    .filter((zone) => zone.map.id === map.id && zone.outline.length >= 3)
    .map((zone) => ({
      outline: zone.outline,
      holes: [],
      elevation: objectiveElevation(map, zone),
    }));
}
export function hazardAreas(map: TarkovMap, hazards: TacticalHazard[]): HazardArea[] {
  const pins = hazards
    .filter((hazard) => !hazard.outline)
    .map((hazard) => ({ ...hazard, holes: [] }));
  const kinds = new Set(hazards.map((hazard) => hazard.kind));
  const areas = [...kinds].flatMap((kind) => {
    const entries = hazards.flatMap((hazard) =>
      hazard.kind === kind && hazard.outline
        ? [{ outline: hazard.outline, holes: [], elevation: hazard.elevation }]
        : []
    );
    return mergeAreas(map, entries).map((area) => ({ ...area, kind }));
  });
  return [...pins, ...areas];
}
export function zoneRings(outline: Outline, holes: Outline[]) {
  return [outline, ...holes].map(outlineToLatLngArray);
}
/** Find a point inside the widest filled span across the middle of a concave or hollow zone. */
function crossings(outline: Outline, z: number): number[] {
  const xs: number[] = [];
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length]!;
    const above = a.z > z;
    const nextAbove = b.z > z;
    if (above === nextAbove) return;
    xs.push(a.x + ((z - a.z) * (b.x - a.x)) / (b.z - a.z));
  });
  return xs;
}
export function zoneCenterX({ outline, holes }: Area, x: number, z: number): number {
  const xs = [outline, ...holes].flatMap((ring) => crossings(ring, z)).sort((a, b) => a - b);
  let width = 0;
  let center = x;
  for (let i = 1; i < xs.length; i += 2) {
    const left = xs[i - 1]!;
    const right = xs[i]!;
    if (Math.min(x - left, right - x) > 0) return x;
    if (right - left <= width) continue;
    width = right - left;
    center = (left + right) / 2;
  }
  return center;
}
