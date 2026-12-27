import { describe, expect, it } from 'vitest';
import maps from '@/data/maps.json';
import { getMapFloorDelta } from '@/features/maps/utils/mapElevation';
import { objectiveAreas, zoneCenterX } from '@/features/maps/utils/mapZoneUnion';
import type { MapZone } from '@/features/maps/utils/marksHash';
import type { MapSvgConfig, TarkovMap } from '@/types/tarkov';
const factory = {
  id: 'factory',
  name: 'Factory',
  svg: maps.factory.svg as unknown as MapSvgConfig,
} as TarkovMap;
function box(x: number, z: number, w: number, h: number, y = 0): MapZone {
  return {
    map: { id: 'factory' },
    position: { x, y, z },
    outline: [
      { x, z },
      { x: x + w, z },
      { x: x + w, z: z + h },
      { x, z: z + h },
    ],
  };
}
describe('objectiveAreas', () => {
  it('combines the five Factory kill-zone pieces across matching floor ranges only', () => {
    const zones = [
      box(-55, -72, 150, 150),
      box(-91, -26, 80, 80),
      box(-55, -69, 150, 80),
      box(25, -26, 80, 80),
      box(-55, 22, 150, 50),
    ].map((zone, index) => ({
      ...zone,
      position: { ...zone.position!, y: index === 0 ? -2.56 : -2.99 },
      bottom: index === 0 ? -5.06 : -5.49,
      top: index === 0 ? -0.06 : -0.49,
    }));
    const result = objectiveAreas(factory, zones);
    expect(result).toHaveLength(1);
    const { elevation } = result[0]!;
    expect(getMapFloorDelta(factory, 'Ground_Floor', elevation)).toBe(-1);
    expect(getMapFloorDelta(factory, 'Tunnels', elevation)).toBe(0);
    expect(getMapFloorDelta(factory, '2nd Floor', elevation)).toBe(-2);
    expect(result[0]!.outline).toHaveLength(12);
    expect(objectiveAreas(factory, [...zones, box(0, 0, 10, 10, 5)])).toHaveLength(2);
  });
  it.each([
    [29.51, 31.01, 32.51, -1],
    [30.84, 32.34, 33.84, 0],
    [20, 26, 34, 0],
  ])(
    'resolves Ground Zero office spill but keeps multi-level zones (bottom %s, center %s, top %s)',
    (bottom, y, top, expected) => {
      const map = {
        id: 'gz',
        name: 'Ground Zero',
        svg: maps.groundzero.svg as unknown as MapSvgConfig,
      } as TarkovMap;
      const zone = {
        ...box(0, 0, 10, 10),
        map: { id: 'gz' },
        position: { x: 56.6, y, z: 130.6 },
        bottom,
        top,
      };
      const [area] = objectiveAreas(map, [zone]);
      expect(getMapFloorDelta(map, '3rd Floor', area!.elevation)).toBe(expected);
    }
  );
  it('keeps a courtyard open and places the objective chip on a filled span', () => {
    const [area] = objectiveAreas(factory, [
      box(0, 0, 10, 2),
      box(0, 8, 10, 2),
      box(0, 0, 2, 10),
      box(8, 0, 2, 10),
    ]);
    expect(area!.holes).toHaveLength(1);
    expect(zoneCenterX(area!, 5, 5)).toBe(1);
  });
});
