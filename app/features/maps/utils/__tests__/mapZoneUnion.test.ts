import { describe, expect, it } from 'vitest';
import maps from '@/data/maps.json';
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
      bottom: index === 0 ? -5.06 : -5.49,
      top: index === 0 ? -0.06 : -0.49,
    }));
    const result = objectiveAreas(factory, zones);
    expect(result).toHaveLength(1);
    expect(result[0]!.outline).toHaveLength(12);
    expect(objectiveAreas(factory, [...zones, box(0, 0, 10, 10, 5)])).toHaveLength(2);
  });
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
