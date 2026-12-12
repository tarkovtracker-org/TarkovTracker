import type { MapPosition, MapSpawn } from '@/types/tarkov';
/**
 * Spawn points within this distance (meters, x/z) belong to one spawn location. The game places a
 * squad's points a few meters apart; 12 m joins every point of a location on current maps without
 * merging neighboring locations.
 */
const SPAWN_LOCATION_RADIUS = 12;
/** Points more than this far apart vertically are on different floors, even when stacked. */
const SPAWN_LOCATION_MAX_HEIGHT_GAP = 3;
export interface SpawnLocation {
  /** Center of the location's points, where its single marker is drawn. */
  position: MapPosition;
  /** Players who can spawn here at once, one per point. */
  count: number;
}
type PositionedSpawn = MapSpawn & { position: MapPosition };
const isNear = (a: MapPosition, b: MapPosition): boolean =>
  Math.hypot(a.x - b.x, a.z - b.z) <= SPAWN_LOCATION_RADIUS &&
  Math.abs((a.y ?? 0) - (b.y ?? 0)) <= SPAWN_LOCATION_MAX_HEIGHT_GAP;
/** Union-find root with path halving. */
function findRoot(parents: number[], index: number): number {
  let current = index;
  while (parents[current] !== current) {
    parents[current] = parents[parents[current]!]!;
    current = parents[current]!;
  }
  return current;
}
function center(points: MapPosition[]): MapPosition {
  const sum = points.reduce(
    (total, point) => ({ x: total.x + point.x, y: total.y + (point.y ?? 0), z: total.z + point.z }),
    { x: 0, y: 0, z: 0 }
  );
  return { x: sum.x / points.length, y: sum.y / points.length, z: sum.z / points.length };
}
/**
 * Join nearby spawn points into spawn locations: points chain together while each is within
 * {@link SPAWN_LOCATION_RADIUS} of another point on the same floor.
 */
export function groupSpawnLocations(spawns: MapSpawn[]): SpawnLocation[] {
  const points = spawns.filter((spawn): spawn is PositionedSpawn => Boolean(spawn.position));
  const parents = points.map((_, index) => index);
  points.forEach((spawn, index) => {
    for (let other = index + 1; other < points.length; other += 1) {
      if (isNear(spawn.position, points[other]!.position)) {
        parents[findRoot(parents, index)] = findRoot(parents, other);
      }
    }
  });
  const groups = new Map<number, MapPosition[]>();
  points.forEach((spawn, index) => {
    const root = findRoot(parents, index);
    groups.set(root, [...(groups.get(root) ?? []), spawn.position]);
  });
  return [...groups.values()].map((group) => ({ position: center(group), count: group.length }));
}
