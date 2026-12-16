import { compactObject, stringId, toRecordArray } from '@/server/tarkov-json/records';
import { projectBossSpawns } from '@/server/utils/bossSpawnProjection';
import type { JsonMapsPayload } from '@/server/tarkov-json/adapters/context';
import type { JsonRecord } from '@/server/tarkov-json/records';
import type { TarkovMap, TarkovMapSpawnsQueryResult } from '@/types/tarkov';
export function adaptMap(raw: JsonRecord, mobs: unknown): TarkovMap {
  const id = stringId(raw) ?? '';
  return compactObject({
    ...raw,
    bossSpawns: projectBossSpawns(raw.bosses, mobs, id),
    id,
    name: typeof raw.name === 'string' ? raw.name : '',
  }) as TarkovMap;
}
export function adaptMapSpawnsResponse(mapsPayload: JsonMapsPayload): {
  data: TarkovMapSpawnsQueryResult;
} {
  return {
    data: {
      maps: toRecordArray(mapsPayload.maps).map((map) => ({
        id: stringId(map) ?? '',
        name: typeof map.name === 'string' ? map.name : '',
        spawns: Array.isArray(map.spawns) ? map.spawns : [],
      })),
    },
  };
}
