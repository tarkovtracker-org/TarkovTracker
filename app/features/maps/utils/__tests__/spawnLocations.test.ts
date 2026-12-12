import { describe, expect, it } from 'vitest';
import { groupSpawnLocations } from '@/features/maps/utils/spawnLocations';
import type { MapSpawn } from '@/types/tarkov';
const spawn = (x: number, z: number, y = 0): MapSpawn => ({
  position: { x, y, z },
  sides: ['all'],
  categories: ['player'],
});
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
    const [location] = groupSpawnLocations(office);
    expect(groupSpawnLocations(office)).toHaveLength(1);
    expect(location!.count).toBe(5);
    expect(location!.position.x).toBeCloseTo(-44.92);
    expect(location!.position.z).toBeCloseTo(7.02);
  });
  it('chains points in a line and keeps separate locations apart', () => {
    const corridor = [23.8, 25.6, 29.2, 30.4, 31.5].map((z) => spawn(-22.2, z, 2.7));
    const farAway = [spawn(70, -72), spawn(71, -73)];
    const locations = groupSpawnLocations([...corridor, ...farAway]);
    expect(locations.map((location) => location.count).sort()).toEqual([2, 5]);
  });
  it('splits points stacked on different floors and skips points without a position', () => {
    const locations = groupSpawnLocations([
      spawn(10, 10, 0),
      spawn(11, 10, 0.5),
      spawn(10, 10, 4.6),
      { sides: ['all'] } as MapSpawn,
    ]);
    expect(locations.map((location) => location.count).sort()).toEqual([1, 2]);
    expect(groupSpawnLocations([])).toEqual([]);
  });
});
