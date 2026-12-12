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
/**
 * Points the floor data cannot place join only neighbors within this height (meters), and a group
 * of them never spans more than {@link UNPLACED_MAX_HEIGHT_SPAN}, so stacked squads stay apart
 * while squads on sloped outdoor ground stay together.
 */
const UNPLACED_MAX_HEIGHT_GAP = 3;
const UNPLACED_MAX_HEIGHT_SPAN = 5;
/** Union-find over point indices; each root tracks its group's lowest and highest point. */
interface SpawnGroups {
  parents: number[];
  heights: readonly number[];
  low: number[];
  high: number[];
}
const isNearby = (a: MapPosition, b: MapPosition): boolean =>
  Math.hypot(a.x - b.x, a.z - b.z) <= SPAWN_LOCATION_RADIUS;
/** Whether two unplaced points, and the groups they would form, stay within one floor's height. */
function fitsOneHeight(groups: SpawnGroups, a: number, b: number, rootA: number, rootB: number) {
  const gap = Math.abs(groups.heights[a]! - groups.heights[b]!);
  const span =
    Math.max(groups.high[rootA]!, groups.high[rootB]!) -
    Math.min(groups.low[rootA]!, groups.low[rootB]!);
  return gap <= UNPLACED_MAX_HEIGHT_GAP && span <= UNPLACED_MAX_HEIGHT_SPAN;
}
/** Join two points' groups; unplaced points also have to fit one floor's height. */
function join(groups: SpawnGroups, a: number, b: number, floorKnown: boolean): void {
  const rootA = findRoot(groups.parents, a);
  const rootB = findRoot(groups.parents, b);
  if (rootA === rootB || (!floorKnown && !fitsOneHeight(groups, a, b, rootA, rootB))) return;
  groups.parents[rootA] = rootB;
  groups.low[rootB] = Math.min(groups.low[rootA]!, groups.low[rootB]!);
  groups.high[rootB] = Math.max(groups.high[rootA]!, groups.high[rootB]!);
}
/** Lowest first, then by x and z, so groups never depend on catalog order. */
const comparePositions = (a: MapPosition, b: MapPosition): number =>
  (a.y ?? 0) - (b.y ?? 0) || a.x - b.x || a.z - b.z;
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
 * place (maps without floor data) group only with each other, within one floor's height.
 */
export function groupSpawnLocations(
  spawns: MapSpawn[],
  floorOf: (position: MapPosition) => string | undefined = () => undefined
): SpawnLocation[] {
  // A fixed order makes the same catalog give the same pins, whatever order it arrives in.
  const points = spawns
    .filter((spawn): spawn is PositionedSpawn => Boolean(spawn.position))
    .sort((a, b) => comparePositions(a.position, b.position))
    .slice(0, MAX_SPAWN_POINTS);
  const floors = points.map(({ position }) => floorOf(position) ?? '');
  const heights = points.map(({ position }) => position.y ?? 0);
  const groups: SpawnGroups = {
    parents: points.map((_, index) => index),
    heights,
    low: [...heights],
    high: [...heights],
  };
  const cells = bucketByCell(points, floors);
  points.forEach(({ position }, index) => {
    for (const other of nearbyIndices(cells, floors[index]!, position)) {
      if (other > index && isNearby(position, points[other]!.position)) {
        join(groups, index, other, floors[index] !== '');
      }
    }
  });
  const members = new Map<number, MapPosition[]>();
  points.forEach(({ position }, index) => {
    const root = findRoot(groups.parents, index);
    members.set(root, [...(members.get(root) ?? []), position]);
  });
  return [...members.values()].map((group) => ({ position: center(group), count: group.length }));
}
