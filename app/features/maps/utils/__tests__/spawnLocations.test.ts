import { describe, expect, it } from 'vitest';
import maps from '@/data/maps.json';
import { getPositionFloor } from '@/features/maps/utils/mapElevation';
import { groupSpawnLocations, MAX_SPAWN_POINTS } from '@/features/maps/utils/spawnLocations';
import type { MapPosition, MapSpawn, TarkovMap } from '@/types/tarkov';
const spawn = (x: number, z: number, y = 0): MapSpawn => ({
  position: { x, y, z },
  sides: ['all'],
  categories: ['player'],
});
const counts = (spawns: MapSpawn[], floorOf?: (position: MapPosition) => string | undefined) =>
  groupSpawnLocations(spawns, floorOf)
    .map((location) => location.count)
    .sort();
describe('groupSpawnLocations', () => {
  it('draws one location at the center of a squad of nearby points', () => {
    // Factory's office spawn: five points a few meters apart.
    const office = [
      spawn(-45.4, 5.6),
      spawn(-43.8, 6.7),
      spawn(-46.7, 8.4),
      spawn(-42.4, 7.4),
      spawn(-46.3, 7.0),
    ];
    const locations = groupSpawnLocations(office);
    expect(locations).toHaveLength(1);
    expect(locations[0]!.count).toBe(5);
    expect(locations[0]!.position.x).toBeCloseTo(-44.92);
    expect(locations[0]!.position.z).toBeCloseTo(7.02);
  });
  it('chains points in a line and keeps separate locations apart', () => {
    const corridor = [23.8, 25.6, 29.2, 30.4, 31.5].map((z) => spawn(-22.2, z, 2.7));
    const farAway = [spawn(70, -72), spawn(71, -73)];
    expect(counts([...corridor, ...farAway])).toEqual([2, 5]);
    // The ends are 20 m apart, so only chaining through the middle point joins them.
    expect(counts([spawn(0, 0), spawn(10, 0), spawn(20, 0)])).toEqual([3]);
    expect(groupSpawnLocations([{ sides: ['all'] } as MapSpawn])).toEqual([]);
  });
  it('never joins points the map places on different floors, however small each step', () => {
    // Steps of 2.5 m would chain by distance alone; the floor lookup keeps 0 m and 5 m apart.
    const stairs = [spawn(10, 10, 0), spawn(10, 11, 2.5), spawn(10, 12, 5)];
    const byHeight = ({ y = 0 }: MapPosition) => (y < 4 ? 'ground' : 'upper');
    expect(counts(stairs, byHeight)).toEqual([1, 2]);
    // Without floor data, a group stays within one floor's height: 0 m and 5.5 m stay apart even
    // though each 2.5 m step is small, while a gentle outdoor slope still forms one squad.
    expect(counts([spawn(10, 10, 0), spawn(10, 11, 2.5), spawn(10, 12, 5.5)])).toEqual([1, 2]);
    expect(counts([0, 1.2, 2.4, 3.6, 4.8].map((y, index) => spawn(10 + index, 10, y)))).toEqual([
      5,
    ]);
    expect(
      counts([spawn(10, 10, 0), spawn(11, 10, 0), spawn(10, 10, 4.5), spawn(11, 10, 4.5)])
    ).toEqual([2, 2]);
  });
  it('splits stacked squads using the real floor data', () => {
    const factory = { id: 'factory', name: 'Factory', ...maps.factory } as unknown as TarkovMap;
    const floorOf = ({ x, y = 0, z }: MapPosition) => getPositionFloor(factory, { x, y, z });
    // Same x/z, one squad on the ground floor and one on the second floor.
    const ground = [spawn(10, 10, 0.3), spawn(11, 10, 0.3)];
    const upper = [spawn(10, 10, 4.6), spawn(11, 10, 4.6)];
    expect(floorOf(ground[0]!.position)).not.toBe(floorOf(upper[0]!.position));
    expect(counts([...ground, ...upper], floorOf)).toEqual([2, 2]);
  });
  it('gives the same pins whatever order the catalog lists the points in', () => {
    const points = [0, 3, 5, 6].map((y, index) => spawn(index, 0, y));
    const centers = (spawns: MapSpawn[]) =>
      groupSpawnLocations(spawns)
        .map(({ position }) => `${position.x.toFixed(2)}/${position.y?.toFixed(2)}`)
        .sort();
    expect(centers([...points].reverse())).toEqual(centers(points));
  });
  it('reads at most the capped number of points, so an oversized catalog cannot stall the page', () => {
    const packed = Array.from({ length: MAX_SPAWN_POINTS + 5000 }, () => spawn(0, 0));
    expect(counts(packed)).toEqual([MAX_SPAWN_POINTS]);
    // Points spread over a wide map still each form their own location.
    const spread = Array.from({ length: 500 }, (_, index) => spawn((index % 25) * 50, index * 2));
    expect(groupSpawnLocations(spread).length).toBeGreaterThan(400);
  });
});
