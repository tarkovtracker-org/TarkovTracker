import { useStorage } from '@vueuse/core';
export const RAID_MARKER_SIZE_MIN = 60;
export const RAID_MARKER_SIZE_MAX = 140;
export const RAID_MARKER_STYLES = ['standard', 'arrow'] as const;
export interface RaidMarkerAppearance {
  style: (typeof RAID_MARKER_STYLES)[number];
  size: number;
}
export const DEFAULT_RAID_MARKER_APPEARANCE: Readonly<RaidMarkerAppearance> = {
  style: 'standard',
  size: 100,
};
function normalizeAppearance(saved?: Partial<RaidMarkerAppearance> | null): RaidMarkerAppearance {
  const size = saved?.size ?? DEFAULT_RAID_MARKER_APPEARANCE.size;
  return {
    style: saved?.style === 'arrow' ? 'arrow' : 'standard',
    size: Number.isFinite(size)
      ? Math.min(RAID_MARKER_SIZE_MAX, Math.max(RAID_MARKER_SIZE_MIN, size))
      : DEFAULT_RAID_MARKER_APPEARANCE.size,
  };
}
/** One browser preference shared by the settings panel and all map instances. */
export function useRaidMarkerAppearance() {
  const saved = useStorage<RaidMarkerAppearance>('map_raid_marker_appearance', {
    ...DEFAULT_RAID_MARKER_APPEARANCE,
  });
  return computed({
    get: () => normalizeAppearance(saved.value),
    set: (value: RaidMarkerAppearance) => {
      saved.value = normalizeAppearance(value);
    },
  });
}
