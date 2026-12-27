import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  adaptSeasonalCatalog,
  LEGACY_SEASONAL_PERKS_SEASON_ID,
  projectSeasonalPerks,
} from '@/server/utils/seasonalPerks';
import type { OverlayData, OverlayRecords } from '@/server/utils/overlayTypes';
const SEASON_ONE_ID = LEGACY_SEASONAL_PERKS_SEASON_ID;
// Local synthetic 24-hex fixture ID; never guesses or claims a real Season 2 ID.
const SYNTHETIC_NEW_SEASON_ID = '6a0000000000000000000002';
const sourcePerk = (id: string) => ({
  id,
  name: `Name ${id}`,
  description: `Description ${id}`,
  points: 2,
  exclusiveToPerks: [] as string[],
});
const catalog = (id: unknown = SEASON_ONE_ID) => ({
  id,
  perks: {
    common: [{ ...sourcePerk('common'), points: null }],
    personal: [{ ...sourcePerk('personal'), exclusiveToPerks: ['common'] }],
  },
});
afterEach(() => {
  vi.restoreAllMocks();
});
describe('seasonal perk metadata and season-bound effect join', () => {
  it('retains all 40 upstream perks for active Season 1 when only 37 legacy effect rows exist', () => {
    const source = {
      id: SEASON_ONE_ID,
      perks: {
        common: Array.from({ length: 6 }, (_, i) => ({ ...sourcePerk(`c${i}`), points: null })),
        personal: Array.from({ length: 34 }, (_, i) => sourcePerk(`p${i}`)),
      },
    };
    source.perks.personal[0]!.exclusiveToPerks = ['p1'];
    const upstream = adaptSeasonalCatalog(source);
    const effects = [{ effectId: 'health', value: 1.25 }];
    const overlay: OverlayData = {
      seasonalPerks: Object.fromEntries(
        upstream.perks.slice(0, 37).map((perk) => [perk.id, { id: perk.id, effects }])
      ),
    };
    const result = projectSeasonalPerks(overlay, 'pvp-season', upstream);
    expect(upstream.seasonId).toBe(SEASON_ONE_ID);
    expect(result).toHaveLength(40);
    expect(result.map((perk) => ({ ...perk, effects: [] }))).toEqual(upstream.perks);
    expect(result.slice(0, 37).map((perk) => perk.effects)).toEqual(
      Array.from({ length: 37 }, () => effects)
    );
    expect(result.slice(37).every((perk) => perk.effects.length === 0)).toBe(true);
    expect(result[0]).toMatchObject({ type: 'common', points: null });
    expect(result[6]).toMatchObject({ type: 'personal', mutuallyExclusiveSeasonalPerkIds: ['p1'] });
  });
  it('uses mode effects for matching Season 1 while preserving upstream metadata and exclusions', () => {
    const upstream = adaptSeasonalCatalog(catalog(SEASON_ONE_ID));
    const itemFilter = {
      allowedItems: ['item'],
      excludedItems: [],
      allowedCategories: [],
      excludedCategories: [],
    };
    const effects = [{ effectId: 'experience', value: 2, itemFilter }];
    const overlay: OverlayData = {
      seasonalPerks: { personal: { name: 'Stale overlay', effects: [{ effectId: 'old' }] } },
      modes: { 'pvp-season': { seasonalPerks: { personal: { effects } } } },
    };
    expect(projectSeasonalPerks(overlay, 'pvp-season', upstream)).toEqual([
      upstream.perks[0],
      { ...upstream.perks[1]!, effects },
    ]);
    expect(upstream.perks[1]?.effects).toEqual([]);
  });
  it('serves validated upstream metadata with empty unverified effects for a new live season when only legacy Season 1 patches exist', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    // Include an intentionally overlapping perk ID ("personal") to prove stale S1 effects never leak.
    const nextSeason = adaptSeasonalCatalog(catalog(SYNTHETIC_NEW_SEASON_ID));
    const overlay: OverlayData = {
      seasonalPerks: {
        personal: { id: 'personal', effects: [{ effectId: 'stale_s1_effect', value: 2 }] },
        only_in_season_one: {
          id: 'only_in_season_one',
          effects: [{ effectId: 'insurance_disabled' }],
        },
      },
    };
    const result = projectSeasonalPerks(overlay, 'pvp-season', nextSeason);
    expect(result).toEqual(nextSeason.perks);
    expect(result.every((perk) => perk.effects.length === 0)).toBe(true);
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]?.join(' ')).toContain(
      'No seasonal perk effect corrections bound to active upstream season'
    );
  });
  it('selects explicitly season-bound patches from seasonalPerksBySeason without leaking prior seasons', () => {
    const seasonOne = adaptSeasonalCatalog(catalog(SEASON_ONE_ID));
    const nextSeason = adaptSeasonalCatalog(catalog(SYNTHETIC_NEW_SEASON_ID));
    const s1Effects = [{ effectId: 's1_only_effect' }];
    const s2Effects = [{ effectId: 'verified_new_season_effect', multiplicator: 1.1 }];
    const overlay: OverlayData = {
      seasonalPerks: {
        personal: { id: 'personal', effects: [{ effectId: 'legacy_ignored' }] },
      },
      seasonalPerksBySeason: {
        [SEASON_ONE_ID]: {
          personal: { id: 'personal', effects: s1Effects },
        },
        [SYNTHETIC_NEW_SEASON_ID]: {
          personal: { id: 'personal', effects: s2Effects },
        },
      },
    };
    expect(projectSeasonalPerks(overlay, 'pvp-season', seasonOne)).toEqual([
      seasonOne.perks[0],
      { ...seasonOne.perks[1]!, effects: s1Effects },
    ]);
    expect(projectSeasonalPerks(overlay, 'pvp-season', nextSeason)).toEqual([
      nextSeason.perks[0],
      { ...nextSeason.perks[1]!, effects: s2Effects },
    ]);
  });
  it('does not fall back to legacy seasonalPerks when seasonalPerksBySeason is present without the active season', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const seasonOne = adaptSeasonalCatalog(catalog(SEASON_ONE_ID));
    const overlay: OverlayData = {
      seasonalPerks: {
        personal: { id: 'personal', effects: [{ effectId: 'legacy_s1' }] },
      },
      seasonalPerksBySeason: {
        [SYNTHETIC_NEW_SEASON_ID]: {
          personal: { id: 'personal', effects: [{ effectId: 'other_season' }] },
        },
      },
    };
    expect(projectSeasonalPerks(overlay, 'pvp-season', seasonOne)).toEqual(seasonOne.perks);
    expect(warn).toHaveBeenCalledOnce();
  });
  it('accepts an explicitly empty season bucket without emitting an unbound-season warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const nextSeason = adaptSeasonalCatalog(catalog(SYNTHETIC_NEW_SEASON_ID));
    const overlay: OverlayData = {
      seasonalPerksBySeason: {
        [SYNTHETIC_NEW_SEASON_ID]: {},
      },
    };
    expect(projectSeasonalPerks(overlay, 'pvp-season', nextSeason)).toEqual(nextSeason.perks);
    expect(warn).not.toHaveBeenCalled();
  });
  it.each(['regular', 'pve'])('does not expose seasonal perks in %s', (mode) => {
    expect(
      projectSeasonalPerks(
        { seasonalPerks: { personal: { effects: [] } } },
        mode,
        adaptSeasonalCatalog(catalog(SEASON_ONE_ID))
      )
    ).toEqual([]);
  });
  it.each([
    undefined,
    {},
    { perks: catalog().perks },
    { id: '', perks: catalog().perks },
    { id: '   ', perks: catalog().perks },
    { id: 'season-2', perks: catalog().perks },
    { id: '69E232A764DFE95549003F0F', perks: catalog().perks },
    { id: `${SEASON_ONE_ID} `, perks: catalog().perks },
    { id: 'preview:untar-control', perks: catalog().perks },
    { id: SEASON_ONE_ID, perks: {} },
    { id: SEASON_ONE_ID, perks: { common: {} } },
    { id: SEASON_ONE_ID, perks: { common: [null] } },
    {
      id: SEASON_ONE_ID,
      perks: { common: [sourcePerk('same')], personal: [sourcePerk('same')] },
    },
    {
      id: SEASON_ONE_ID,
      perks: { common: [sourcePerk('preview:untar-control:no_insurance')] },
    },
    ...[
      { id: '' },
      { name: '' },
      { description: 3 },
      { points: undefined },
      { points: NaN },
      { name: 'perk name' },
      { description: 'perk description' },
      { exclusiveToPerks: ['missing'] },
      { exclusiveToPerks: ['perk', 'perk'] },
    ].map((patch) => ({
      id: SEASON_ONE_ID,
      perks: { personal: [{ ...sourcePerk('perk'), ...patch }] },
    })),
  ])('rejects malformed, provisional, or untranslated upstream catalogs (%#)', (payload) => {
    expect(() => adaptSeasonalCatalog(payload)).toThrow('Invalid upstream seasonal perk catalog');
  });
  it('fails closed when projectSeasonalPerks receives missing or invalid season metadata in pvp-season', () => {
    for (const season of [
      null,
      { seasonId: '', perks: adaptSeasonalCatalog(catalog()).perks },
      { seasonId: 'preview:untar-control', perks: adaptSeasonalCatalog(catalog()).perks },
      { seasonId: SEASON_ONE_ID, perks: [] },
    ]) {
      expect(() => projectSeasonalPerks({}, 'pvp-season', season)).toThrow(
        'Invalid upstream seasonal perk catalog'
      );
    }
  });
  it.each<OverlayRecords>([
    { unknown: { effects: [] } },
    { personal: { id: 'common', effects: [] } },
    { personal: { effects: 'invalid' } },
    { personal: { effects: [{ effectId: 123 }] } },
    { personal: { effects: [{ effectId: 'health', itemFilter: { allowedItems: [] } }] } },
    { 'preview:untar-control:perk': { effects: [] } },
  ])(
    'rejects incompatible or stale legacy patches within matching Season 1 (%#)',
    (seasonalPerks) => {
      expect(() =>
        projectSeasonalPerks(
          { seasonalPerks },
          'pvp-season',
          adaptSeasonalCatalog(catalog(SEASON_ONE_ID))
        )
      ).toThrow('Seasonal perk corrections incompatible');
    }
  );
  it.each<OverlayRecords>([
    { personal: { id: 'common', effects: [] } },
    { personal: { effects: 'invalid' } },
    { personal: { effects: [{ effectId: 123 }] } },
    { 'preview:untar-control:perk': { effects: [] } },
  ])(
    'still fails closed on malformed legacy patches even when upstream switched to a new season (%#)',
    (seasonalPerks) => {
      expect(() =>
        projectSeasonalPerks(
          { seasonalPerks },
          'pvp-season',
          adaptSeasonalCatalog(catalog(SYNTHETIC_NEW_SEASON_ID))
        )
      ).toThrow('Seasonal perk corrections incompatible');
    }
  );
  it.each<unknown>([
    null,
    [],
    { 'preview:untar-control': { personal: { effects: [] } } },
    { 'season-2': { personal: { effects: [] } } },
    { [SYNTHETIC_NEW_SEASON_ID]: null },
    { [SYNTHETIC_NEW_SEASON_ID]: { absent_in_new_season: { effects: [] } } },
    { [SYNTHETIC_NEW_SEASON_ID]: { personal: { id: 'common', effects: [] } } },
    { [SYNTHETIC_NEW_SEASON_ID]: { personal: { effects: 'bad' } } },
    { [SYNTHETIC_NEW_SEASON_ID]: { 'preview:untar-control:perk': { effects: [] } } },
  ])(
    'rejects malformed or stale-ID seasonalPerksBySeason sections (%#)',
    (seasonalPerksBySeason) => {
      expect(() =>
        projectSeasonalPerks(
          { seasonalPerksBySeason },
          'pvp-season',
          adaptSeasonalCatalog(catalog(SYNTHETIC_NEW_SEASON_ID))
        )
      ).toThrow('Seasonal perk corrections incompatible');
    }
  );
});
