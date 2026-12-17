import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildMapsWithSvg, mergeSpawnsIntoMaps } from '@/stores/metadata/mapEnrichment';
import { logger } from '@/utils/logger';
import type {
  MapSpawn,
  MapSvgConfig,
  MapTileConfig,
  StaticMapData,
  TarkovMap,
} from '@/types/tarkov';
vi.mock('@/utils/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
const svg = (file: string) => ({ file }) as MapSvgConfig;
const tile = (tilePath: string) => ({ tilePath }) as MapTileConfig;
const staticMaps: StaticMapData = {
  groundzero: { svg: svg('ground-zero.svg') },
  customs: {
    svg: svg('customs.svg'),
    unavailable: false,
    extractsAdd: [
      { id: 'crossroads', name: 'Crossroads', nameKey: 'extracts.crossroads' },
      { id: 'boat', name: 'Boat', nameKey: 'extracts.boat' },
      { id: '', name: 'Smugglers', nameKey: 'extracts.smugglers' },
    ],
  },
  factory: { tile: tile('factory-tiles') },
  lab: { tile: tile('lab-tiles'), unavailable: true },
  terminal: { unavailable: true },
};
const byId = (maps: TarkovMap[]) => new Map(maps.map((map) => [map.id, map]));
describe('buildMapsWithSvg', () => {
  beforeEach(() => vi.clearAllMocks());
  it('merges variants sharing static artwork under the Ground Zero base map', () => {
    const kollontay = { name: 'Kollontay', chance: 0.25, locations: [] };
    const merged = buildMapsWithSvg(
      [
        {
          id: 'gz-high',
          name: 'Ground Zero 21+',
          normalizedName: 'ground-zero-21',
          bossSpawns: [kollontay],
        },
        { id: 'gz', name: 'Ground Zero', normalizedName: 'ground-zero' },
      ],
      staticMaps
    );
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({
      id: 'gz',
      svg: svg('ground-zero.svg'),
      mergedIds: ['gz-high', 'gz'],
    });
    expect(merged[0]?.bossSpawns).toEqual([{ ...kollontay, mapName: 'Ground Zero 21+' }]);
  });
  it('uses the first variant as primary when no Ground Zero base map exists', () => {
    const [merged] = buildMapsWithSvg(
      [
        { id: 'night', name: 'Night Factory', normalizedName: 'night-factory' },
        { id: 'day', name: 'Factory', normalizedName: 'factory' },
      ],
      staticMaps
    );
    expect(merged).toMatchObject({
      id: 'night',
      tile: tile('factory-tiles'),
      mergedIds: ['night', 'day'],
    });
  });
  it('resolves static keys from display names when the normalized name is absent', () => {
    const [merged] = buildMapsWithSvg([{ id: 'lab', name: 'The Lab' }], staticMaps);
    expect(merged).toMatchObject({
      tile: tile('lab-tiles'),
      unavailable: true,
      mergedIds: ['lab'],
    });
  });
  it('reuses aliased artwork without inheriting the base entry data', () => {
    const [merged] = buildMapsWithSvg(
      [{ id: 'infected', name: 'Infected Factory', normalizedName: 'infected-factory' }],
      staticMaps
    );
    expect(merged).toEqual({
      id: 'infected',
      name: 'Infected Factory',
      normalizedName: 'infected-factory',
      extracts: undefined,
      bossSpawns: [],
      svg: undefined,
      tile: tile('factory-tiles'),
      unavailable: undefined,
      mergedIds: ['infected'],
    });
    expect(logger.warn).not.toHaveBeenCalled();
  });
  it('keeps maps without artwork and warns only when the static entry is missing', () => {
    const merged = byId(
      buildMapsWithSvg(
        [
          { id: 'terminal', name: 'Terminal', normalizedName: 'terminal' },
          { id: 'mystery', name: 'Mystery Map' },
        ],
        staticMaps
      )
    );
    expect(merged.get('terminal')).toEqual({
      id: 'terminal',
      name: 'Terminal',
      normalizedName: 'terminal',
      extracts: undefined,
      bossSpawns: [],
      unavailable: true,
      mergedIds: ['terminal'],
    });
    expect(merged.get('mystery')).not.toHaveProperty('svg');
    expect(merged.get('mystery')).toMatchObject({ unavailable: undefined, mergedIds: ['mystery'] });
    expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
      '[MetadataStore] Static SVG data not found for map: Mystery Map (lookup key: mysterymap)'
    );
  });
  it('adds static extracts and name keys without duplicating upstream extracts', () => {
    const [merged] = buildMapsWithSvg(
      [
        {
          id: 'customs',
          name: 'Customs',
          normalizedName: 'customs',
          extracts: [
            { id: 'crossroads', name: 'Crossroads' },
            { id: 'zb', name: 'ZB-1011', nameKey: 'extracts.own' },
            { id: 'smugglers-upstream', name: 'Smugglers' },
          ],
        },
      ],
      staticMaps
    );
    expect(merged?.extracts).toEqual([
      { id: 'crossroads', name: 'Crossroads', nameKey: 'extracts.crossroads' },
      { id: 'zb', name: 'ZB-1011', nameKey: 'extracts.own' },
      { id: 'smugglers-upstream', name: 'Smugglers', nameKey: 'extracts.smugglers' },
      { id: 'boat', name: 'Boat', nameKey: 'extracts.boat' },
    ]);
    expect(merged).toMatchObject({ svg: svg('customs.svg'), unavailable: false });
  });
  it('uses the static extracts when upstream supplies none', () => {
    const [merged] = buildMapsWithSvg(
      [{ id: 'customs', name: 'Customs', normalizedName: 'customs' }],
      staticMaps
    );
    expect(merged?.extracts?.map((extract) => extract.id)).toEqual(['crossroads', 'boat', '']);
  });
  it('orders maps by game progression with unknown maps last by name', () => {
    const merged = buildMapsWithSvg(
      [
        { id: 'zeta', name: 'Zeta' },
        { id: 'terminal', name: 'Terminal', normalizedName: 'terminal' },
        { id: 'alpha', name: 'Alpha' },
        { id: 'customs', name: 'Customs', normalizedName: 'customs' },
        { id: 'gz', name: 'Ground Zero', normalizedName: 'ground-zero' },
      ],
      staticMaps
    );
    expect(merged.map((map) => map.id)).toEqual(['gz', 'customs', 'terminal', 'alpha', 'zeta']);
  });
});
describe('mergeSpawnsIntoMaps', () => {
  const spawn = { position: { x: 1, y: 0, z: 2 } } as MapSpawn;
  const maps: TarkovMap[] = [
    { id: 'woods', name: 'Woods' },
    { id: 'shoreline', name: 'Shoreline', spawns: [spawn] },
  ];
  it('reports no change when no loaded map has a spawn entry', () => {
    expect(mergeSpawnsIntoMaps(maps, undefined)).toBeNull();
    expect(mergeSpawnsIntoMaps(maps, [])).toBeNull();
    expect(
      mergeSpawnsIntoMaps(maps, [{ id: 'reserve', name: 'Reserve', spawns: [spawn] }])
    ).toBeNull();
  });
  it('replaces spawns on matched maps and keeps unmatched maps intact', () => {
    const merged = mergeSpawnsIntoMaps(maps, [
      { id: 'shoreline', name: 'Shoreline' },
      { id: 'reserve', name: 'Reserve', spawns: [spawn] },
    ]);
    expect(merged).toEqual([
      { id: 'woods', name: 'Woods' },
      { id: 'shoreline', name: 'Shoreline', spawns: [] },
    ]);
    expect(merged?.[0]).toBe(maps[0]);
    expect(merged?.[1]).not.toBe(maps[1]);
  });
});
