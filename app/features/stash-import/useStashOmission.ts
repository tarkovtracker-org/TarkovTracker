import { remainingCollectionUses } from '@/features/stash-import/sellAdvice';
import {
  outsideProtectedCategories,
  useSellCatalogUnavailable,
} from '@/features/stash-import/useStashSellAdvice';
import { useMetadataStore } from '@/stores/useMetadata';
import { useTarkovStore } from '@/stores/useTarkov';
import { canOmit, printedName } from '@/utils/stashScan/omission';
import type { ReviewedCell, ScanItem, ScanResult } from '@/utils/stashScan/types';
/**
 * Marks unconfirmed rows that nothing in the current mode could require. Reads the full task and
 * hideout catalog, never the filtered Needed Items list, and marks nothing while it is incomplete.
 */
export function useStashOmission(
  rows: Ref<ReviewedCell[]>,
  result: MaybeRefOrGetter<ScanResult | undefined>,
  tracked: () => ReadonlySet<string>
) {
  const metadata = useMetadataStore();
  const store = useTarkovStore();
  const openedMode = store.currentGameMode;
  const modeChanged = ref(false);
  watch(
    () => store.currentGameMode,
    () => (modeChanged.value = true),
    { flush: 'sync' }
  );
  const unavailable = useSellCatalogUnavailable(() => openedMode, modeChanged);
  const uses = computed(() =>
    unavailable.value
      ? undefined
      : remainingCollectionUses(metadata.tasks, metadata.hideoutModules, store)
  );
  const catalog = computed(
    () => new Map((toValue(result)?.catalog.items ?? []).map((item) => [item.id, item]))
  );
  // Only the full item catalog lists category membership.
  const awaitingCategories = computed(
    () => Boolean(uses.value?.categoryIds.size) && !metadata.itemsFullLoaded
  );
  watch(
    awaitingCategories,
    (waiting) => {
      if (waiting) void metadata.ensureItemsFullLoaded();
    },
    { immediate: true }
  );
  /** A catalog entry without categories cannot be ruled out of a required category. */
  function categoryRequired(item: ScanItem, categories: ReadonlySet<string>) {
    if (!categories.size) return false;
    return !item.categoryIds?.length || item.categoryIds.some((id) => categories.has(id));
  }
  /** Printed names of everything required, or undefined if any requirement cannot be named. */
  const requiredNames = computed(() => {
    const required = uses.value;
    if (!required || awaitingCategories.value) return undefined;
    const ids = new Set([...required.itemIds, ...tracked()]);
    for (const item of catalog.value.values())
      if (categoryRequired(item, required.categoryIds)) ids.add(item.id);
    // The offline catalog can lag category changes and new items as well as renames.
    for (const item of metadata.items)
      if (!outsideProtectedCategories(item, required.categoryIds)) ids.add(item.id);
    // The offline catalog can lag a rename, so protect the live name as well.
    const names = [...ids].map((id) =>
      [catalog.value.get(id)?.shortName, metadata.getItemById(id)?.shortName].filter(
        (name): name is string => Boolean(name)
      )
    );
    if (names.some((known) => !known.length)) return undefined;
    return new Set(names.flat().map(printedName));
  });
  // Synchronous, so the session never selects a row that is about to be left out.
  watchEffect(
    () => {
      const names = requiredNames.value;
      for (const row of rows.value)
        row.omitted = Boolean(names) && canOmit(row, catalog.value, names!);
    },
    { flush: 'sync' }
  );
}
