import { useMetadataStore, type CraftSource } from '@/stores/useMetadata';
import { useProgressStore } from '@/stores/useProgress';
import { logger } from '@/utils/logger';
export interface CraftSourceStatus extends CraftSource {
  currentLevel: number;
  isAvailable: boolean;
  missingLevels: number;
}
export interface UseCraftableItemReturn {
  craftSources: ComputedRef<CraftSource[]>;
  isCraftable: ComputedRef<boolean>;
  craftSourceStatuses: ComputedRef<CraftSourceStatus[]>;
  isCraftableAvailable: ComputedRef<boolean>;
  craftStationTargetId: ComputedRef<string>;
  craftableIconClass: ComputedRef<string>;
  craftableTitle: ComputedRef<string>;
  goToCraftStation: () => Promise<void>;
}
const byStationLevel = (a: CraftSourceStatus, b: CraftSourceStatus) =>
  a.stationLevel - b.stationLevel;
// Fewest missing levels first, then the lowest station level.
const byClosestToAvailable = (a: CraftSourceStatus, b: CraftSourceStatus) => {
  if (a.missingLevels !== b.missingLevels) {
    return a.missingLevels - b.missingLevels;
  }
  return a.stationLevel - b.stationLevel;
};
/**
 * The craft source a craft link opens: the lowest-level source available now, otherwise the
 * source closest to becoming available. Sorting copies keeps the statuses unchanged.
 */
export const pickCraftTarget = (
  statuses: readonly CraftSourceStatus[]
): CraftSourceStatus | undefined => {
  const available = statuses.filter((source) => source.isAvailable);
  return available.length > 0
    ? available.sort(byStationLevel)[0]
    : [...statuses].sort(byClosestToAvailable)[0];
};
/**
 * Composable for craftable item logic.
 * Provides craft source information, availability status, and navigation.
 *
 * @param itemId - Reactive or raw item ID to check craftability
 * @returns Craftable item state and actions
 */
export function useCraftableItem(
  itemId: MaybeRefOrGetter<string | undefined>
): UseCraftableItemReturn {
  const metadataStore = useMetadataStore();
  const progressStore = useProgressStore();
  const { t } = useI18n({ useScope: 'global' });
  const craftSources = computed(() => {
    const currentItemId = toValue(itemId);
    if (!currentItemId) {
      return [];
    }
    return metadataStore.craftSourcesByItemId.get(currentItemId) ?? [];
  });
  const isCraftable = computed(() => craftSources.value.length > 0);
  const craftSourceStatuses = computed((): CraftSourceStatus[] => {
    return craftSources.value.map((source) => {
      const currentLevel = progressStore.hideoutLevels?.[source.stationId]?.self ?? 0;
      return {
        ...source,
        currentLevel,
        isAvailable: currentLevel >= source.stationLevel,
        missingLevels: Math.max(0, source.stationLevel - currentLevel),
      };
    });
  });
  const isCraftableAvailable = computed(() => {
    return craftSourceStatuses.value.some((source) => source.isAvailable);
  });
  const craftStationTargetId = computed(() => {
    if (!isCraftable.value) {
      return '';
    }
    return pickCraftTarget(craftSourceStatuses.value)?.stationId ?? '';
  });
  const craftableIconClass = computed(() => {
    if (!isCraftable.value) {
      return '';
    }
    return isCraftableAvailable.value ? 'text-success-400' : 'text-error-500 light:text-error-800';
  });
  const craftableTitle = computed(() => {
    if (!isCraftable.value) {
      return '';
    }
    const status = isCraftableAvailable.value
      ? t('needed_items.craft.available')
      : t('needed_items.craft.unavailable');
    const preview = craftSourceStatuses.value.slice(0, 3).map((source) =>
      t('needed_items.craft.source', {
        station: source.stationName,
        level: source.stationLevel,
        current: source.currentLevel,
      })
    );
    const remainingCount = craftSourceStatuses.value.length - preview.length;
    const more = remainingCount > 0 ? t('needed_items.craft.more', { count: remainingCount }) : '';
    return t('needed_items.craft.title', { status, sources: preview.join(', '), more });
  });
  const goToCraftStation = async () => {
    if (!craftStationTargetId.value) {
      return;
    }
    try {
      await navigateTo({
        path: '/hideout',
        query: { station: craftStationTargetId.value },
      });
    } catch (error) {
      const stationId = craftStationTargetId.value;
      const message = `[useCraftableItem] Failed to navigate to craft station (stationId: ${stationId}).`;
      logger.error(message, { stationId, error });
      throw new Error(message, { cause: error });
    }
  };
  return {
    craftSources,
    isCraftable,
    craftSourceStatuses,
    isCraftableAvailable,
    craftStationTargetId,
    craftableIconClass,
    craftableTitle,
    goToCraftStation,
  };
}
