import { isPlainObject } from './deepMerge';
import { logger } from './logger';
import { overlayEntries, scopedOverlay } from './overlayProjectors';
import { adaptHideoutResponse, adaptItemsResponse } from './tarkov-json';
import type { OverlayData } from './overlayTypes';
import type { Craft, HideoutStation, TarkovItem } from '@/types/tarkov';
export const addFallbackItems = (
  items: TarkovItem[],
  overlay: OverlayData,
  mode: string
): TarkovItem[] => {
  const existing = new Set(items.map((item) => item.id));
  const additions = overlayEntries(scopedOverlay(overlay, 'itemsAdd', mode)).filter(
    (item) => !existing.has(String(item.id))
  );
  return [...items, ...adaptItemsResponse({ items: additions }).data.items];
};
const craftTaskUnlock = (raw: Record<string, unknown>) => {
  if (typeof raw.taskUnlock === 'string') return { id: raw.taskUnlock };
  if (raw.taskUnlock && typeof raw.taskUnlock === 'object') return raw.taskUnlock;
  return null;
};
const adaptAddedCraft = (raw: Record<string, unknown>) => {
  const taskUnlock = craftTaskUnlock(raw);
  return {
    ...raw,
    rewardItems: raw.productItem ? [raw.productItem] : [],
    taskUnlock,
    unlockState: taskUnlock ? 'task' : 'unknown',
  };
};
export const addFallbackCrafts = (
  stations: HideoutStation[],
  overlay: OverlayData,
  mode: string
): HideoutStation[] => {
  const existing = new Set(
    stations.flatMap((station) =>
      station.levels.flatMap((level) => level.crafts?.map((craft) => craft.id) ?? [])
    )
  );
  const additions = overlayEntries(scopedOverlay(overlay, 'craftsAdd', mode)).filter(
    (craft) => !existing.has(String(craft.id))
  );
  const locations = new Set(
    stations.flatMap((station) => station.levels.map((level) => `${station.id}:${level.level}`))
  );
  const unmatched = additions.filter((craft) => !locations.has(`${craft.station}:${craft.level}`));
  if (unmatched.length)
    logger.warn(
      'Unconsumed craft additions:',
      unmatched.map((craft) => craft.id)
    );
  return stations.map((station) => ({
    ...station,
    levels: station.levels.map((level) => {
      const rawCrafts = additions
        .filter((craft) => craft.station === station.id && craft.level === level.level)
        .map(adaptAddedCraft);
      const adapted =
        adaptHideoutResponse([
          { id: station.id, levels: [{ level: level.level, crafts: rawCrafts }] },
        ]).data.hideoutStations[0]?.levels[0]?.crafts ?? [];
      return { ...level, crafts: [...(level.crafts ?? []), ...adapted] };
    }),
  }));
};
const patchFor = (patches: unknown, id: string): Record<string, unknown> => {
  const patch = isPlainObject(patches) ? patches[id] : undefined;
  return isPlainObject(patch) ? patch : {};
};
const flagUnlessReplaced = (flag: true | undefined, list: unknown): true | undefined =>
  Array.isArray(list) ? undefined : flag;
const unflagCraft = (craft: Craft, patch: Record<string, unknown>): Craft => ({
  ...craft,
  inputsUnreadable: flagUnlessReplaced(craft.inputsUnreadable, patch.requiredItems),
  questInputsUnreadable: flagUnlessReplaced(craft.questInputsUnreadable, patch.requiredQuestItems),
});
/** A list an overlay patch replaces is no longer the one the adapter had to fill in. */
export const clearRepairedCraftFlags = (
  station: HideoutStation,
  patch: Record<string, unknown>
): HideoutStation => {
  if (!isPlainObject(patch.levels)) return station;
  return {
    ...station,
    levels: station.levels.map((level) => {
      const patches = patchFor(patch.levels, level.id).crafts;
      return {
        ...level,
        crafts: level.crafts?.map((craft) => unflagCraft(craft, patchFor(patches, craft.id))),
      };
    }),
  };
};
