import { describe, expect, it } from 'vitest';
import { countSpotChoices } from '@/features/maps/utils/objectiveSpots';
import type { TarkovMap } from '@/types/tarkov';
const map = { id: 'customs', name: 'Customs' } as TarkovMap;
const spot = (x: number, size = 1) => ({
  map: { id: 'customs' },
  outline: [
    { x, z: 0 },
    { x: x + size, z: 0 },
    { x: x + size, z: size },
    { x, z: size },
  ],
});
const spots = [spot(0), spot(10), spot(20)];
describe('countSpotChoices', () => {
  it.each([
    ['one item and several places', { type: 'plantItem', count: 1 }, spots, 3],
    ['a missing count as one item', { type: 'mark' }, spots, 3],
    ['two items for three places', { type: 'plantItem', count: 2 }, spots, undefined],
    ['an item for every place', { type: 'plantItem', count: 3 }, spots, undefined],
    ['a single place', { type: 'plantItem', count: 1 }, [spot(0)], undefined],
    ['one place listed twice', { type: 'mark', count: 1 }, [spot(0), spot(0)], undefined],
    ['nearly identical copies', { type: 'mark', count: 1 }, [spot(0), spot(1.2)], undefined],
    ['overlapping parts of one place', { type: 'mark' }, [spot(0, 8), spot(5, 8)], undefined],
    ['places to visit', { type: 'visit' }, spots, undefined],
  ])('handles %s', (_case, objective, zones, expected) => {
    expect(countSpotChoices(map, objective, zones)).toBe(expected);
  });
  it('makes no claim without map data', () => {
    expect(countSpotChoices(undefined, { type: 'mark' }, spots)).toBeUndefined();
  });
});
