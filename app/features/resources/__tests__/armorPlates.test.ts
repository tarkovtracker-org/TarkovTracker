import { describe, expect, it } from 'vitest';
import {
  carrierOptions,
  compatibleArmorPlates,
  withCatalogPlatePositions,
} from '@/features/resources/armorPlateFit';
import {
  armorPlates,
  bestArmorPlateValues,
  hasBestArmorPlateValue,
  isCurrentArmorCatalog,
  sortArmorPlates,
} from '@/features/resources/armorPlates';
import type { TarkovItem } from '@/types/tarkov';
const plate = (
  id: string,
  material: string,
  overrides: Record<string, unknown> = {}
): TarkovItem & { weight: number } => ({
  id,
  name: id,
  types: ['armorPlate'],
  weight: 1,
  properties: {
    class: 5,
    material,
    durability: 45,
    speedPenalty: -0.01,
    turnPenalty: 0,
    ergoPenalty: -0.01,
    zones: ['Armor Zone Plate_Granit_SAPI_chest', 'Armor Zone Plate_Granit_SAPI_back'],
    ...overrides,
  },
});
describe('armor plate tiers', () => {
  it('does not show a previous full catalog when new language or mode data cannot load', () => {
    const loaded = { itemsFullLoaded: true, itemsLanguage: 'en', itemsGameMode: 'regular' };
    expect(isCurrentArmorCatalog(loaded, 'en', 'regular')).toBe(true);
    expect(isCurrentArmorCatalog(loaded, 'de', 'regular')).toBe(false);
    expect(isCurrentArmorCatalog(loaded, 'en', 'pve')).toBe(false);
    expect(isCurrentArmorCatalog({ ...loaded, itemsFullLoaded: false }, 'en', 'regular')).toBe(
      false
    );
  });
  it('takes the game class, not a product name, and excludes fixed inserts', () => {
    const replica = plate('Tac-Kek Level III+', 'UHMWPE', { class: 1 });
    const insert = { ...plate('Built-in', 'Aramid', { class: 2 }), types: ['wearable'] };
    expect(armorPlates([replica, insert, plate('Invalid', 'Ceramic', { class: 7 })])).toMatchObject(
      [{ name: 'Tac-Kek Level III+', armorClass: 1 }]
    );
  });
  it('ranks GAC ahead of ceramic for repair and adjusted durability, not listed points', () => {
    const gac = plate('GAC 3s15m', 'UHMWPE');
    const ceramic = plate('Granit Br4', 'Ceramic', { durability: 55 });
    const rows = armorPlates([ceramic, gac]);
    expect(rows[1]).toMatchObject({ kit: [0.005, 0.025], trader: [0.01, 0.03], turn: 0 });
    expect(rows[1]?.effective).toBeCloseTo(133.3333);
    expect(sortArmorPlates(rows, 'kit', false, 'en')[0]?.id).toBe(gac.id);
    expect(sortArmorPlates(rows, 'trader', true, 'en')[0]?.id).toBe(ceramic.id);
    expect(sortArmorPlates(rows, 'durability', false, 'en')[0]?.id).toBe(ceramic.id);
    expect(sortArmorPlates(rows, 'effective', false, 'en')[0]?.id).toBe(gac.id);
  });
  it('deduplicates side placements and distinguishes unknown coverage', () => {
    const side = plate('Side', 'Ceramic', {
      zones: [
        '@tt:regular:items:Armor Zone Plate_Granit_SSAPI_side_left_high',
        'Armor Zone Plate_Granit_SSAPI_side_right_low',
      ],
    });
    const unknown = plate('Unknown', 'unknown', { zones: [null, 'unmapped'] });
    expect(armorPlates([side, unknown]).map((row) => row.positions)).toEqual([['side'], []]);
  });
  it('filters exact carrier fit and derives available positions from its removable slots', () => {
    const carrier = {
      id: 'carrier',
      name: 'Carrier',
      properties: {
        armorSlots: [
          { nameId: 'Front_plate', allowedPlates: ['GAC'] },
          { nameId: 'Back_plate', allowedPlates: ['Ceramic'] },
          { nameId: 'Soft_armor_front', allowedPlates: [] },
        ],
      },
    };
    const rows = armorPlates([
      plate('GAC', 'UHMWPE'),
      plate('Ceramic', 'Ceramic'),
      plate('No fit', 'Combined'),
    ]);
    expect(carrierOptions([carrier, { id: 'not-carrier' }], 'en')).toEqual([
      { id: 'carrier', name: 'Carrier' },
    ]);
    expect(compatibleArmorPlates(rows, carrier)).toMatchObject([
      { id: 'GAC', positions: ['front'] },
      { id: 'Ceramic', positions: ['back'] },
    ]);
  });
  it('uses stable carrier slot IDs even when a plate zone has been translated', () => {
    const rows = armorPlates([
      plate('GAC', 'UHMWPE', { zones: ['Plaque avant', 'Plaque arrière'] }),
    ]);
    const items = [
      {
        id: 'carrier',
        properties: {
          armorSlots: [
            { nameId: 'Front_plate', allowedPlates: ['GAC'] },
            { nameId: 'back_plate', allowedPlates: ['GAC'] },
          ],
        },
      },
    ];
    expect(rows[0]?.positions).toEqual([]);
    expect(withCatalogPlatePositions(rows, items)[0]?.positions).toEqual(['front', 'back']);
  });
  it('highlights the lightest plate, the least slowdown, and all ties independently of sort order', () => {
    const rows = armorPlates([
      { ...plate('Slow', 'Ceramic', { speedPenalty: -0.03, durability: 60 }), weight: 3 },
      { ...plate('Fast', 'UHMWPE', { speedPenalty: -0.01 }), weight: 1 },
      { ...plate('Tied', 'ArmoredSteel', { speedPenalty: -0.01 }), weight: 2 },
      plate('Unknown', 'unknown', { speedPenalty: null, turnPenalty: null }),
    ]);
    const reversed = sortArmorPlates(rows, 'movement', true, 'en');
    const best = bestArmorPlateValues(reversed);
    const winners = (metric: Parameters<typeof hasBestArmorPlateValue>[1]) =>
      reversed.filter((row) => hasBestArmorPlateValue(row, metric, best)).map((row) => row.id);
    expect(winners('movement')).toEqual(['Fast', 'Tied']);
    expect(winners('durability')).toEqual(['Slow']);
    expect(winners('kit')).toEqual(['Fast', 'Tied']);
    expect(winners('weight')).toEqual(['Fast', 'Unknown']);
    expect(winners('turn')).not.toContain('Unknown');
  });
  it('recomputes winners from the provided filtered rows and leaves missing values unbolded', () => {
    const filtered = armorPlates([
      plate('Visible', 'Ceramic', { speedPenalty: -0.03, turnPenalty: null }),
    ]);
    const best = bestArmorPlateValues(filtered);
    expect(best.get('movement')).toBe(-0.03);
    expect(hasBestArmorPlateValue(filtered[0]!, 'turn', best)).toBe(false);
  });
  it('sorts movement closest to zero first and puts missing data last both ways', () => {
    const rows = armorPlates([
      plate('Unknown', 'unknown', { speedPenalty: null }),
      plate('Heavy', 'Ceramic', { speedPenalty: -0.03 }),
      plate('Light', 'UHMWPE', { speedPenalty: 0 }),
    ]);
    expect(sortArmorPlates(rows, 'movement', false, 'en').map((row) => row.id)).toEqual([
      'Light',
      'Heavy',
      'Unknown',
    ]);
    expect(sortArmorPlates(rows, 'movement', true, 'en').map((row) => row.id)).toEqual([
      'Heavy',
      'Light',
      'Unknown',
    ]);
  });
});
