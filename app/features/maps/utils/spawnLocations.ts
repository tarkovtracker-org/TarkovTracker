import type { MapPosition, MapSpawn } from '@/types/tarkov';
/**
 * Spawn points within this distance (meters, x/z) belong to one spawn location. The game places a
 * squad's points a few meters apart; 12 m joins every point of a location on current maps without
 * merging neighboring locations.
 */
const SPAWN_LOCATION_RADIUS = 12;
/**
 * Current maps have at most about 200 PMC spawn points. Points past this bound are ignored, so a
 * malformed catalog cannot stall the page while grouping.
 */
export const MAX_SPAWN_POINTS = 1000;
export interface SpawnLocation {
  /** Center of the location's points, where its single marker is drawn. */
  position: MapPosition;
  /** Players who can spawn here at once, one per point. */
  count: number;
}
type PositionedSpawn = MapSpawn & { position: MapPosition };
function findRoot(parents: number[], index: number): number {
  let current = index;
  while (parents[current] !== current) {
    parents[current] = parents[parents[current]!]!;
    current = parents[current]!;
  }
  return current;
}
const cellKey = (floor: string, x: number, z: number): string =>
  `${floor}|${Math.floor(x / SPAWN_LOCATION_RADIUS)},${Math.floor(z / SPAWN_LOCATION_RADIUS)}`;
/** Points bucketed by floor and radius-sized cells, so each is only compared with nearby ones. */
function bucketByCell(points: PositionedSpawn[], floors: string[]): Map<string, number[]> {
  const cells = new Map<string, number[]>();
  points.forEach(({ position }, index) => {
    const key = cellKey(floors[index]!, position.x, position.z);
    cells.set(key, [...(cells.get(key) ?? []), index]);
  });
  return cells;
}
/** Same-floor indices in the point's cell and the eight around it: every point within range. */
function nearbyIndices(
  cells: Map<string, number[]>,
  floor: string,
  { x, z }: MapPosition
): number[] {
  const offsets = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dz) => [dx, dz] as const));
  return offsets.flatMap(
    ([dx, dz]) =>
      cells.get(cellKey(floor, x + dx * SPAWN_LOCATION_RADIUS, z + dz * SPAWN_LOCATION_RADIUS)) ??
      []
  );
}
/** Neighbors the floor data cannot place join only within this height (meters) of each other. */
const UNPLACED_MAX_HEIGHT_GAP = 3;
/** Two same-floor points in range; without floor data, stacked points stay apart by height. */
const canJoin = (a: MapPosition, b: MapPosition, floorKnown: boolean): boolean =>
  Math.hypot(a.x - b.x, a.z - b.z) <= SPAWN_LOCATION_RADIUS &&
  (floorKnown || Math.abs((a.y ?? 0) - (b.y ?? 0)) <= UNPLACED_MAX_HEIGHT_GAP);
function center(points: MapPosition[]): MapPosition {
  const sum = points.reduce(
    (total, point) => ({ x: total.x + point.x, y: total.y + (point.y ?? 0), z: total.z + point.z }),
    { x: 0, y: 0, z: 0 }
  );
  return { x: sum.x / points.length, y: sum.y / points.length, z: sum.z / points.length };
}
/**
 * Join nearby spawn points into spawn locations: points on the same floor chain together while each
 * is within {@link SPAWN_LOCATION_RADIUS} of another. `floorOf` names a point's floor. Points it cannot
 * place (maps without floor data) group only with each other, and only with neighbors within
 * {@link UNPLACED_MAX_HEIGHT_GAP} in height, so stacked squads stay apart.
 */
export function groupSpawnLocations(
  spawns: MapSpawn[],
  floorOf: (position: MapPosition) => string | undefined = () => undefined
): SpawnLocation[] {
  const points = spawns
    .filter((spawn): spawn is PositionedSpawn => Boolean(spawn.position))
    .slice(0, MAX_SPAWN_POINTS);
  const floors = points.map(({ position }) => floorOf(position) ?? '');
  const parents = points.map((_, index) => index);
  const cells = bucketByCell(points, floors);
  points.forEach(({ position }, index) => {
    for (const other of nearbyIndices(cells, floors[index]!, position)) {
      if (other > index && canJoin(position, points[other]!.position, floors[index] !== '')) {
        parents[findRoot(parents, index)] = findRoot(parents, other);
      }
    }
  });
  const members = new Map<number, MapPosition[]>();
  points.forEach(({ position }, index) => {
    const root = findRoot(parents, index);
    members.set(root, [...(members.get(root) ?? []), position]);
  });
  return [...members.values()].map((group) => ({ position: center(group), count: group.length }));
}
