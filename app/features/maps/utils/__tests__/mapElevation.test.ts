import { describe, expect, it } from 'vitest';
import labels from '@/data/mapLandmarks.json';
import maps from '@/data/maps.json';
import {
  createElevationIndicator,
  getMapFloorDelta,
  getPositionFloor,
  isLandmarkOnFloor,
} from '@/features/maps/utils/mapElevation';
import { isDrawableMapPosition } from '@/utils/maps/mapLocations';
import type { MapSvgConfig, TarkovMap } from '@/types/tarkov';
const groundZero = {
  id: '653e6760052c01c1c805532f',
  name: 'Ground Zero',
  svg: maps.groundzero.svg as unknown as MapSvgConfig,
} as TarkovMap;
const at = (x: number, y: number, z: number) => ({ position: { x, y, z } });
describe('source-map coordinate validation', () => {
  it.each(
    [
      null,
      [],
      [null, [1, 1]],
      Array(2),
      [Array(2), [1, 1]],
      [[0], [1, 1]],
      [
        [0, 0],
        [Infinity, 1],
      ],
      [
        ['0', 0],
        [1, 1],
      ],
    ].map((bounds) => ({ bounds }))
  )('rejects malformed render bounds without throwing: %j', ({ bounds }) => {
    const position = { x: 0, z: 0 };
    const svgMap = {
      ...groundZero,
      svg: { ...maps.groundzero.svg, bounds },
    } as unknown as TarkovMap;
    expect(() => isDrawableMapPosition(svgMap, position)).not.toThrow();
    expect(isDrawableMapPosition(svgMap, position)).toBe(false);
    const tileMap = {
      ...groundZero,
      svg: undefined,
      tile: { ...maps.lab.tile, bounds },
    } as unknown as TarkovMap;
    expect(() => isDrawableMapPosition(tileMap, position)).not.toThrow();
    expect(isDrawableMapPosition(tileMap, position)).toBe(false);
  });
  it('rejects all three contaminated Ground Zero records but preserves their real maps', () => {
    for (const position of [
      { x: -527.87, y: 1.68, z: 288.23 },
      { x: 220.43, y: 20.54, z: -705.8 },
      { x: -113.71, y: -2.93, z: 65.63 },
    ]) {
      expect(isDrawableMapPosition(groundZero, position)).toBe(false);
      expect(isDrawableMapPosition({ id: 'woods', name: 'Woods' }, position)).toBe(true);
    }
  });
  it('keeps the six native extracts and the source-map Streets transit unchanged', () => {
    for (const [x, z] of [
      [-16.12, 335.06],
      [25.22, -79.54],
      [190.8, 133.39],
      [218.23, -38.51],
      [151.63, -97.46],
      [-19.51, 114.94],
      [229.6, 65.36],
    ]) {
      expect(isDrawableMapPosition(groundZero, { x: x!, z: z! })).toBe(true);
    }
    expect(isDrawableMapPosition(groundZero, { x: NaN, z: 0 })).toBe(false);
    expect(isDrawableMapPosition(groundZero, { x: 0, z: Infinity })).toBe(false);
    expect(isDrawableMapPosition(groundZero)).toBe(false);
  });
});
describe('floor-relative elevation', () => {
  it('follows the position to a configured floor and leaves unknown heights unresolved', () => {
    expect(getPositionFloor(groundZero, { x: 130, y: 17, z: 65 })).toBe('Garage');
    expect(getPositionFloor(groundZero, { x: 218.23, y: 17.99, z: -38.51 })).toBe('Ground_Level');
    expect(getPositionFloor(groundZero, { x: 80, y: 1000, z: 100 })).toBeUndefined();
  });
  it('leaves auxiliary elevations unresolved on maps without a selectable layer for them', () => {
    const reserve = {
      id: 'reserve',
      name: 'Reserve',
      svg: maps.reserve.svg as unknown as MapSvgConfig,
    } as TarkovMap;
    expect(getPositionFloor(reserve, { x: -8, y: 23, z: 180 })).toBeUndefined();
    expect(getPositionFloor(reserve, { x: -260, y: 5, z: -190 })).toBe('Ground_Level');
  });
  it('counts ordered levels in either direction, including the garage', () => {
    expect(getMapFloorDelta(groundZero, '3rd Floor', at(80, 14, 100))).toBe(-3);
    expect(getMapFloorDelta(groundZero, 'Garage', at(80, 34, 100))).toBe(3);
    expect(getMapFloorDelta(groundZero, 'Ground_Level', at(80, 30, 100))).toBe(1);
  });
  it('uses spatial garage and showroom exceptions instead of a global height cutoff', () => {
    expect(getMapFloorDelta(groundZero, 'Ground_Level', at(218.23, 17.99, -38.51))).toBe(0);
    expect(getMapFloorDelta(groundZero, 'Ground_Level', at(130, 17, 65))).toBe(-1);
    expect(getMapFloorDelta(groundZero, 'Ground_Level', at(95, 27, 220))).toBe(1);
    expect(getMapFloorDelta(groundZero, 'Ground_Level', at(120, 27, 220))).toBe(0);
  });
  it('uses half-open height boundaries and supports overlapping vertical zones', () => {
    expect(getMapFloorDelta(groundZero, 'Ground_Level', at(80, 28, 100))).toBe(1);
    expect(getMapFloorDelta(groundZero, '2nd Floor', at(80, 32.3, 100))).toBe(1);
    const zone = { ...at(56.6, 32.34, 130.6), bottom: 30.84, top: 33.84 };
    expect(getMapFloorDelta(groundZero, '2nd Floor', zone)).toBe(0);
    expect(getMapFloorDelta(groundZero, '3rd Floor', zone)).toBe(0);
    expect(getMapFloorDelta(groundZero, 'Garage', zone)).toBe(2);
  });
  it('keeps unknown heights unknown, but accepts a real height of zero', () => {
    expect(getMapFloorDelta(groundZero, '3rd Floor', { position: { x: 80, z: 100 } })).toBe(0);
    expect(getMapFloorDelta(groundZero, '3rd Floor', at(80, NaN, 100))).toBe(0);
    expect(
      getMapFloorDelta(groundZero, '3rd Floor', { ...at(80, 14, 100), bottom: 20, top: 10 })
    ).toBe(0);
    const factory = {
      id: 'factory',
      name: 'Factory',
      svg: maps.factory.svg as unknown as MapSvgConfig,
    } as TarkovMap;
    expect(getMapFloorDelta(factory, '3rd Floor', at(0, 0, 0))).toBe(-2);
  });
  it('counts four levels on Streets and does not infer unsupported floors', () => {
    const streets = { id: 'streets', name: 'Streets', svg: maps.streetsoftarkov.svg } as TarkovMap;
    expect(getMapFloorDelta(streets, '5th Floor', at(0, 0, 0))).toBe(-4);
    expect(getMapFloorDelta(streets, 'Underground', at(0, 30, 0))).toBe(5);
    const terminal = { id: 'terminal', name: 'Terminal', svg: maps.terminal.svg } as TarkovMap;
    expect(getMapFloorDelta(terminal, '2nd Floor', at(0, 30, 0))).toBe(0);
  });
  it('renders a solid arrow toward the floor, with the level count beyond one level', () => {
    const indicator = createElevationIndicator(-4, 'Go down 4 levels');
    expect(indicator?.dataset.direction).toBe('down');
    // Reviewed mdi:arrow-down-bold data, so an inverted or malformed arrow cannot pass.
    expect(indicator?.querySelector('path')?.getAttribute('d')).toBe(
      'M9 4h6v8h4.84L12 19.84L4.16 12H9z'
    );
    expect(indicator?.textContent).toBe('4');
    expect(indicator?.getAttribute('aria-label')).toBe('Go down 4 levels');
    expect(indicator?.classList).toContain('absolute');
    const multiple = createElevationIndicator(2, 'Go up 2 levels', false);
    expect(multiple?.dataset.direction).toBe('up');
    expect(multiple?.querySelector('path')?.getAttribute('d')).toBe(
      'M15 20H9v-8H4.16L12 4.16L19.84 12H15z'
    );
    expect(multiple?.textContent).toBe('2');
    const single = createElevationIndicator(1, 'Go up 1 level', false);
    expect(single?.dataset.direction).toBe('up');
    expect(single?.textContent).toBe('');
    expect(single?.classList).not.toContain('absolute');
    expect(createElevationIndicator(0, '')).toBeNull();
  });
  it('supports Labs tile floors without applying their heights to unrelated tiles', () => {
    const labs = { id: 'lab', name: 'The Lab', tile: maps.lab.tile } as unknown as TarkovMap;
    expect(getMapFloorDelta(labs, 'Technical', at(-150, 5, -300))).toBe(2);
    expect(getMapFloorDelta(labs, 'Second_Level', at(-150, -2, -300))).toBe(-2);
    const unrelated = { ...labs, tile: { ...labs.tile!, elevationKey: undefined } };
    expect(getMapFloorDelta(unrelated, 'Technical', at(-150, 5, -300))).toBe(0);
  });
  it('classifies Icebreaker spawn positions using the published deck heights', () => {
    const icebreaker = {
      id: 'icebreaker',
      name: 'Icebreaker',
      tile: maps.icebreaker.tile,
    } as unknown as TarkovMap;
    expect(getMapFloorDelta(icebreaker, 'Infirmary', at(0, 16.15, -60))).toBe(-1);
    expect(getMapFloorDelta(icebreaker, 'Storage/Security', at(0, 16.15, -60))).toBe(0);
    expect(getMapFloorDelta(icebreaker, 'Infirmary', at(0, 26.47, 0))).toBe(3);
  });
  it('does not invent arrows for Reserve floors absent from its artwork', () => {
    const reserve = {
      id: 'reserve',
      name: 'Reserve',
      svg: maps.reserve.svg as unknown as MapSvgConfig,
    } as TarkovMap;
    expect(getMapFloorDelta(reserve, 'Bunkers', at(-10, 28, 180))).toBe(0);
    expect(getMapFloorDelta(reserve, 'Ground_Level', at(40, -9, -100))).toBe(-1);
  });
});
it('limits Factory Main Office to the third floor and keeps Office Building across levels', () => {
  const factory = { ...groundZero, svg: maps.factory.svg as unknown as MapSvgConfig };
  const floors = (text: string) => {
    const label = labels.factory.find((item) => item.text === text)!;
    return maps.factory.svg.floors.filter((floor) => isLandmarkOnFloor(factory, floor, label));
  };
  expect(floors('Main Office')).toEqual(['3rd Floor']);
  expect(floors('Office Building')).toEqual(['Ground_Floor', '2nd Floor', '3rd Floor']);
});
it('excludes upper shops from the broad Interchange base height range', () => {
  const map = { ...groundZero, svg: maps.interchange.svg as unknown as MapSvgConfig };
  const shop = labels.interchange.find((item) => item.text === 'Father & Sons')!;
  expect(isLandmarkOnFloor(map, 'Ground_Level', shop)).toBe(false);
  expect(isLandmarkOnFloor(map, '3rd Floor', shop)).toBe(true);
});
