import { useDocumentVisibility, useNow } from '@vueuse/core';
/**
 * Calculates Escape from Tarkov in-game time.
 *
 * Logic:
 * - Time flows 7x faster than real life (TARKOV_RATE).
 * - The UTC-based game clock is (RealTimestamp * 7) modulo 24 hours.
 * - The former UTC+3 offset no longer applies (tarkov.dev fix 78484c9, 2026-12-19).
 * - The secondary time represents the alternate in-game timezone (exactly 12 hours
 *   offset) the game uses to show the opposite cycle or a different map/region.
 * - Secondary time = primary time ± 12 hours; use it for dual-map time displays
 *   (e.g., showing day/night for another server/map) or syncing events across maps.
 */
const ONE_HOUR = 60 * 60 * 1000;
const TARKOV_RATE = 7;
const SECONDARY_OFFSET = 12;
const pad = (value: number) => value.toString().padStart(2, '0');
export function useTarkovTime(intervalMs = 1000) {
  const { now, pause, resume } = useNow({ controls: true, interval: intervalMs });
  const visibility = useDocumentVisibility();
  // No ticking in a hidden tab; resync at once on return instead of waiting for the next tick.
  watch(
    visibility,
    (state) => {
      if (state === 'hidden') return pause();
      now.value = new Date();
      resume();
    },
    { immediate: true }
  );
  const tarkovTime = computed(() => {
    const tarkovMs = (now.value.getTime() * TARKOV_RATE) % (24 * ONE_HOUR);
    const tarkovDate = new Date(tarkovMs);
    const hour = tarkovDate.getUTCHours();
    const minute = tarkovDate.getUTCMinutes();
    const second = tarkovDate.getUTCSeconds();
    const secondaryHour = (hour + SECONDARY_OFFSET) % 24;
    return `${pad(hour)}:${pad(minute)}:${pad(second)} / ${pad(secondaryHour)}:${pad(minute)}:${pad(second)}`;
  });
  return { tarkovTime };
}
