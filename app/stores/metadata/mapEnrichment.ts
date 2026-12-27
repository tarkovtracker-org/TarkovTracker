import {
  MAP_NAME_MAPPING,
  MAP_NORMALIZED_NAME_MAPPING,
  sortMapsByGameOrder,
} from '@/utils/constants';
import { logger } from '@/utils/logger';
import { resolveMergedBossSpawns } from '@/utils/maps/bossSpawnLocations';
import type {
  MapExtract,
  MapSpawn,
  StaticMapData,
  TarkovMap,
  TarkovMapSpawnsQueryResult,
} from '@/types/tarkov';
type StaticMapEntry = StaticMapData[string];
/** Upstream shares the artwork for these variants, while each variant retains its own raid data. */
const MAP_ARTWORK_ALIASES: Record<string, string> = {
  infectedfactory: 'factory',
  infectedlab: 'lab',
};
const getMapArtwork = (data: StaticMapData, key: string): StaticMapEntry | undefined =>
  data[key] ?? data[MAP_ARTWORK_ALIASES[key] ?? ''];
const deriveStaticMapKey = (mapName: string, normalizedName?: string): string => {
  if (normalizedName) {
    return MAP_NORMALIZED_NAME_MAPPING[normalizedName] ?? normalizedName.replace(/-/g, '');
  }
  const lower = mapName.toLowerCase();
  return MAP_NAME_MAPPING[lower] ?? lower.replace(/[\s+-]/g, '');
};
const isMapExtractPresent = (existing: MapExtract[], addition: MapExtract): boolean =>
  existing.some(
    (ext) =>
      (addition.id && ext.id === addition.id) || (addition.name && ext.name === addition.name)
  );
const withStaticNameKey = (extract: MapExtract, additions: MapExtract[]): MapExtract => {
  if (extract.nameKey) return extract;
  const nameKey = additions.find((add) => isMapExtractPresent([extract], add))?.nameKey;
  return nameKey ? { ...extract, nameKey } : extract;
};
const resolveMergedMapExtracts = (
  baseExtracts?: MapExtract[],
  additions?: MapExtract[]
): MapExtract[] | undefined => {
  if (!additions || additions.length === 0) return baseExtracts;
  const current = (baseExtracts ?? []).map((extract) => withStaticNameKey(extract, additions));
  const missing = additions.reduce<MapExtract[]>(
    (added, add) => (isMapExtractPresent([...current, ...added], add) ? added : [...added, add]),
    []
  );
  return [...current, ...missing];
};
/** Variants that resolve to one static entry form a group, in first-seen order. */
const groupMapsByStaticKey = (maps: TarkovMap[]): Record<string, TarkovMap[]> => {
  const groups: Record<string, TarkovMap[]> = {};
  maps.forEach((map) => {
    const mapKey = deriveStaticMapKey(map.name, map.normalizedName);
    (groups[mapKey] ??= []).push(map);
  });
  return groups;
};
/** The variant that names a merged map and supplies its extracts, whatever order upstream uses. */
const PRIMARY_MAP_NAMES = new Set(['ground-zero', 'the-lab']);
const isPrimaryMap = ({ name, normalizedName }: TarkovMap): boolean =>
  PRIMARY_MAP_NAMES.has(normalizedName ?? name.toLowerCase().replace(/\s+/g, '-'));
const primaryMapOf = (maps: TarkovMap[]): TarkovMap | undefined =>
  maps.find(isPrimaryMap) ?? maps[0];
const hasArtwork = (artwork: StaticMapEntry | undefined): artwork is StaticMapEntry =>
  Boolean(artwork?.svg || artwork?.tile);
const warnMissingStaticData = (
  staticData: StaticMapEntry | undefined,
  mapName: string,
  mapKey: string
) => {
  if (staticData) return;
  logger.warn(
    `[MetadataStore] Static SVG data not found for map: ${mapName} (lookup key: ${mapKey})`
  );
};
const mergeMapGroup = (
  staticMapData: StaticMapData,
  mapKey: string,
  maps: TarkovMap[]
): TarkovMap | null => {
  const primaryMap = primaryMapOf(maps);
  if (!primaryMap) return null;
  const staticData = staticMapData[mapKey];
  const artwork = getMapArtwork(staticMapData, mapKey);
  const mergedIds = maps.map((map) => map.id);
  // Check for unavailable before svg check (unavailable maps may not have svg)
  const { unavailable, extractsAdd }: StaticMapEntry = staticData ?? {};
  const extracts = resolveMergedMapExtracts(primaryMap.extracts, extractsAdd);
  const bossSpawns = resolveMergedBossSpawns(maps);
  if (hasArtwork(artwork)) {
    return {
      ...primaryMap,
      extracts,
      bossSpawns,
      svg: artwork.svg,
      tile: artwork.tile,
      unavailable,
      mergedIds,
    };
  }
  warnMissingStaticData(staticData, primaryMap.name, mapKey);
  return {
    ...primaryMap,
    extracts,
    bossSpawns,
    unavailable,
    mergedIds,
  };
};
/**
 * Merge each group of map variants with its static artwork, extracts and availability, then sort
 * the merged maps in game progression order.
 */
export const buildMapsWithSvg = (maps: TarkovMap[], staticMapData: StaticMapData): TarkovMap[] => {
  const mergedMaps = Object.entries(groupMapsByStaticKey(maps))
    .map(([mapKey, group]) => mergeMapGroup(staticMapData, mapKey, group))
    .filter((map): map is TarkovMap => map !== null);
  // Sort maps by task progression order using the mapKey for lookup
  return sortMapsByGameOrder(mergedMaps, (map) => deriveStaticMapKey(map.name, map.normalizedName));
};
const spawnsByMapId = (spawnMaps: TarkovMapSpawnsQueryResult['maps'] | undefined) =>
  new Map((spawnMaps || []).map((map) => [map.id, map.spawns || []] as const));
const withSpawns = (map: TarkovMap, spawns: MapSpawn[] | undefined): TarkovMap =>
  spawns ? { ...map, spawns } : map;
/** Attach spawn lists to their loaded maps; null when no loaded map has a spawn entry. */
export const mergeSpawnsIntoMaps = (
  maps: TarkovMap[],
  spawnMaps: TarkovMapSpawnsQueryResult['maps'] | undefined
): TarkovMap[] | null => {
  const spawns = spawnsByMapId(spawnMaps);
  if (!maps.some((map) => spawns.has(map.id))) return null;
  return maps.map((map) => withSpawns(map, spawns.get(map.id)));
};
