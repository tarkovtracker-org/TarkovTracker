import { describe, expect, it } from 'vitest';
import {
  AREA_LABEL_ANCHORS,
  areaLabelPosition,
  HIDEOUT_AREAS,
  HIDEOUT_MAP_SIZE,
  isCompactMapWidth,
  worldPoint,
} from '@/features/hideout/hideoutMapLayout';
describe('worldPoint', () => {
  it('flips the image y axis into a Leaflet latitude', () => {
    expect(worldPoint(467, 269)).toEqual([HIDEOUT_MAP_SIZE.height - 269, 467]);
    expect(worldPoint(0, HIDEOUT_MAP_SIZE.height)).toEqual([0, 0]);
  });
});
describe('isCompactMapWidth', () => {
  it('switches to the compact layout below 500 pixels', () => {
    expect(isCompactMapWidth(499)).toBe(true);
    expect(isCompactMapWidth(500)).toBe(false);
  });
});
describe('areaLabelPosition', () => {
  it('places every label on its anchor on wide maps', () => {
    for (const area of HIDEOUT_AREAS) {
      expect(areaLabelPosition(area, 500)).toEqual(AREA_LABEL_ANCHORS[area]);
    }
  });
  it('moves labels outside the rooms on compact maps', () => {
    expect(HIDEOUT_AREAS.map((area) => areaLabelPosition(area, 260))).toEqual([
      [198, 235],
      [500, -16],
      [925, 156],
      [940, 419],
      [250, 542],
      [717, 755],
    ]);
  });
  it('staggers only the two end labels on the narrowest maps', () => {
    expect(HIDEOUT_AREAS.map((area) => areaLabelPosition(area, 259))).toEqual([
      [198, 235],
      [500, -126],
      [925, 156],
      [940, 419],
      [250, 542],
      [717, 865],
    ]);
  });
});
