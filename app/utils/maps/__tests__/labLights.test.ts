import { describe, expect, it } from 'vitest';
import { getLabLights } from '@/utils/maps/labLights';
const LAB = { id: '5b0fc42d86f7744a585f9105' };
const DARK = { id: '6a294a5b5eb5f9a1700417b7' };
const OTHER = { id: 'reserve' };
describe('getLabLights', () => {
  it.each([
    ['The Lab only', [LAB], 'on'],
    ['The Lab and other maps', [LAB, OTHER], 'on'],
    ['The Lab (Dark) only', [DARK], 'off'],
    ['both Labs', [DARK, LAB], null],
    ['The Lab (Dark) next to other maps', [DARK, OTHER], null],
    ['another map', [OTHER], null],
    ['no maps', undefined, null],
  ])('reads %s', (_, maps, expected) => {
    expect(getLabLights(maps)).toBe(expected);
  });
});
