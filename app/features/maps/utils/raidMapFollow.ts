import type { TarkovMap } from '@/types/tarkov';
export type RaidMapFollowMode = 'off' | 'raid_start' | 'screenshot';
type RaidMapSignal = { location: string; raidId: string; startedAt: number };
export function resolveRaidMap(
  location: string,
  catalog: TarkovMap[],
  rendered: TarkovMap[]
): string | undefined {
  const normalized = location.trim().toLowerCase();
  const match = catalog.find((map) => hasRaidLocation(map, normalized));
  if (!match) return undefined;
  return rendered.find((map) => displaysRaidMap(map, match.id))?.id;
}
function hasRaidLocation(map: TarkovMap, location: string) {
  return map.nameId?.toLowerCase() === location || map.scenePath?.toLowerCase() === location;
}
function displaysRaidMap(map: TarkovMap, id: string) {
  return !map.unavailable && belongsToMap(map, id);
}
function belongsToMap(map: TarkovMap, id: string) {
  return map.id === id || map.mergedIds?.includes(id);
}
export function raidMapTrigger(mode: RaidMapFollowMode, raid: RaidMapSignal, captureTime?: number) {
  if (mode === 'raid_start') return 'raid:' + raid.raidId + ':' + raid.startedAt;
  if (mode !== 'screenshot') return null;
  return screenshotTrigger(raid, captureTime);
}
function screenshotTrigger(raid: RaidMapSignal, captureTime?: number) {
  if (captureTime === undefined || captureTime < raid.startedAt) return null;
  return 'screenshot:' + raid.raidId + ':' + captureTime;
}
