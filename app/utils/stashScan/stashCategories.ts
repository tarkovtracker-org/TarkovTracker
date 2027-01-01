import type { ScanItem } from '@/utils/stashScan/types';
// Existing Tarkov.dev category, not a list of individual Twitch/LATAM item IDs.
const PROMO_CONTAINER_CATEGORY = '6ae87512fecaa8d499032d51';
/** Promo containers are not stash loot the importer handles. */
export function excludedStashItemIds(items: readonly ScanItem[]): Set<string> {
  return new Set(
    items
      .filter((item) => item.categoryIds?.includes(PROMO_CONTAINER_CATEGORY))
      .map((item) => item.id)
  );
}
