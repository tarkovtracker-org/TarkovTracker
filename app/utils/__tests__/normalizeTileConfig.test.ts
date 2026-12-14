import { describe, expect, it } from 'vitest';
import { normalizeTileConfig } from '@/utils/mapCoordinates';
import type { MapTileConfig } from '@/types/tarkov';
const tile = (overrides: Record<string, unknown> = {}) =>
  ({
    tilePath: '/{z}/{x}/{y}.webp',
    coordinateRotation: 0,
    bounds: [
      [-10, -20],
      [30, 40],
    ],
    transform: [2, 0, 3, 0],
    ...overrides,
  }) as MapTileConfig;
describe('normalizeTileConfig', () => {
  it.each([undefined, [], [1, 2, 3]])('preserves invalid transform %j by identity', (transform) => {
    const config = tile({ transform });
    expect(normalizeTileConfig(config)).toBe(config);
  });
  it.each([undefined, [], [[1, 2]]])('preserves invalid bounds %j by identity', (bounds) => {
    const config = tile({ bounds });
    expect(normalizeTileConfig(config)).toBe(config);
  });
  it('shifts both axes and preserves input and extra fields', () => {
    const config = tile({ extra: 'preserve-me' });
    expect(normalizeTileConfig(config)).toEqual({ ...config, transform: [2, 20, 3, 120] });
    expect(config.transform).toEqual([2, 0, 3, 0]);
  });
  it('preserves nonnegative margins by identity', () => {
    const config = tile({ transform: [2, 20, 3, 120] });
    expect(normalizeTileConfig(config)).toBe(config);
  });
  it('handles missing corners and coordinates as zero', () => {
    expect(normalizeTileConfig(tile({ bounds: [null, [-10]] })).transform).toEqual([2, 20, 3, 0]);
  });
  it('shifts only negative axes with a rotated, reversed transform', () => {
    const config = tile({ coordinateRotation: 180, transform: [-2, 5, -3, 7] });
    const result = normalizeTileConfig(config).transform!;
    expect(result[0]).toBe(-2);
    expect(result[1]).toBeCloseTo(20);
    expect(result[2]).toBe(-3);
    expect(result[3]).toBeCloseTo(120);
  });
  it('does not shift an axis whose minimum is NaN', () => {
    const config = tile({
      bounds: [
        [NaN, -20],
        [30, 40],
      ],
    });
    expect(normalizeTileConfig(config).transform).toEqual([2, 0, 3, 120]);
  });
});
