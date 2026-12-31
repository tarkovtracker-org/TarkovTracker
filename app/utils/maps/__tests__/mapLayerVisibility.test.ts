import { describe, expect, it } from 'vitest';
import { normalizeSavedMapLayerVisibility } from '@/utils/maps/mapLayerVisibility';
describe('saved map layers', () => {
  it('carries the old single hazards choice over to the three hazard rows', () => {
    const rows = (visible: boolean) => ({
      minefields: visible,
      snipers: visible,
      otherHazards: visible,
    });
    expect(normalizeSavedMapLayerVisibility({ hazards: true })).toEqual(rows(true));
    expect(normalizeSavedMapLayerVisibility({ hazards: false })).toEqual(rows(false));
  });
  it('keeps a hazard row the user has changed since', () => {
    expect(normalizeSavedMapLayerVisibility({ snipers: false, hazards: true })).toEqual({
      minefields: true,
      snipers: false,
      otherHazards: true,
    });
  });
  it('drops unknown rows and broken values', () => {
    expect(
      normalizeSavedMapLayerVisibility({ pmc: true, hazards: 'yes', locks: 1, other: true })
    ).toEqual({ pmc: true });
    expect(normalizeSavedMapLayerVisibility([true])).toEqual({});
    expect(normalizeSavedMapLayerVisibility(null)).toEqual({});
  });
});
