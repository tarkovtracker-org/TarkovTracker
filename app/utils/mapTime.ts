export const STATIC_TIME_MAPS: Record<string, string> = {
  '55f2d3fd4bdc2d5f408b4567': '15:28:00 / 03:28:00', // Factory
  '5b0fc42d86f7744a585f9105': '15:28:00 / 03:28:00', // The Lab
};
/**
 * Live-clock maps backed by json.tarkov.dev `sectantPriest` boss spawn metadata across regular,
 * pve, and pvp-season modes. Static-time maps (including Factory / Night Factory), non-Cultist
 * maps, and unverified map IDs fail closed.
 */
export type CultistWindowScope = 'standard' | 'ground-zero-21';
const GROUND_ZERO_CULTIST_MAP_IDS: ReadonlySet<string> = new Set([
  '653e6760052c01c1c805532f', // Ground Zero (merged view includes Ground Zero 21+)
  '65b8d6f5cdde2479cb2a3125', // Ground Zero 21+
]);
export const CULTIST_WINDOW_MAPS: ReadonlySet<string> = new Set([
  '56f40101d2720b2a4d8b45d6', // Customs
  '5704e3c2d2720bac5b8b4567', // Woods
  '5704e554d2720bac5b8b456e', // Shoreline
  ...GROUND_ZERO_CULTIST_MAP_IDS,
]);
const isValidHour = (hour: number): boolean => Number.isInteger(hour) && hour >= 0 && hour <= 23;
/** Cultists appear from 22:00 up to, but not including, 07:00 raid time. */
export function isCultistWindow(hour: number): boolean {
  return isValidHour(hour) && (hour >= 22 || hour < 7);
}
/** Whether a map ID should display the live-clock Cultist window marker (fails closed). */
export function isCultistWindowMap(mapId: string | null | undefined): boolean {
  return Boolean(mapId && !STATIC_TIME_MAPS[mapId] && CULTIST_WINDOW_MAPS.has(mapId));
}
/** Resolves Cultist window applicability for a map ID, distinguishing Ground Zero's 21+ queue. */
export function getCultistWindowScope(
  mapId: string | null | undefined
): CultistWindowScope | undefined {
  if (!isCultistWindowMap(mapId)) return undefined;
  return GROUND_ZERO_CULTIST_MAP_IDS.has(mapId!) ? 'ground-zero-21' : 'standard';
}
export function resolveStaticDisplayTime(staticTime: string, tarkovTime: string): string {
  const secondsMatch = /^(\d{1,2}):(\d{2}):(\d{2})/.exec(tarkovTime);
  const currentSeconds = secondsMatch?.[3] ?? '00';
  return staticTime
    .split('/')
    .map((part) => {
      const partMatch = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(part.trim());
      if (!partMatch) return part.trim();
      return `${partMatch[1]}:${partMatch[2]}:${currentSeconds}`;
    })
    .join(' / ');
}
