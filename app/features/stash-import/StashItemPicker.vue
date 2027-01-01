<template>
  <div class="space-y-2">
    <button
      v-if="row.itemId"
      type="button"
      class="text-surface-300 hover:text-surface-50 flex w-full items-center justify-between gap-2 text-left text-xs"
      :aria-expanded="correctionOpen"
      @click="correctionOpen = !correctionOpen"
    >
      <span>{{ $t('stash_import.search_item') }}</span>
      <UIcon :name="correctionOpen ? 'i-mdi-chevron-up' : 'i-mdi-chevron-down'" class="size-4" />
    </button>
    <div v-if="correctionOpen || !row.itemId" class="space-y-2">
      <StashItemSearch v-model="search" />
      <StashItemList
        :items="choices"
        :searching="Boolean(search)"
        :selected-id="row.itemId"
        :tracked="tracked"
        :image-for="imageFor"
        @choose="$emit('choose', $event)"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
  import StashItemList from '@/features/stash-import/StashItemList.vue';
  import StashItemSearch from '@/features/stash-import/StashItemSearch.vue';
  import type {
    ReviewedCell,
    ScanCandidate,
    ScanItem,
    ScanItemImages,
  } from '@/utils/stashScan/types';
  /** Suggestions and catalog search for one row. Keyed by cell, so its state is per row. */
  const props = defineProps<{
    row: ReviewedCell;
    items: ScanItem[];
    tracked?: ReadonlySet<string>;
    imageFor?: (id: string) => ScanItemImages | undefined;
  }>();
  defineEmits<{ choose: [item: ScanItem] }>();
  const search = ref('');
  const correctionOpen = ref(!props.row.reviewed || !props.row.itemId);
  const itemsById = computed(() => new Map(props.items.map((item) => [item.id, item])));
  const matchesSearch = (item: ScanItem, query: string) =>
    [item.name, item.shortName, item.id].some((value) => value.toLocaleLowerCase().includes(query));
  const conflictsWithObservedBlue = (candidate: ScanCandidate) => {
    if (!props.row.cell.backgroundReranked || props.row.cell.backgroundColor !== 'blue')
      return false;
    const color = itemsById.value.get(candidate.itemId)?.backgroundColor;
    // Yellow is a validated contrast; a known neutral/different tint with weak
    // artwork is not a useful suggestion either. Manual search is unaffected.
    return color === 'yellow' || Boolean(color && color !== 'blue' && candidate.artScore < 0.8);
  };
  const choices = computed(() => {
    const query = search.value.trim().toLocaleLowerCase();
    if (query) return props.items.filter((item) => matchesSearch(item, query)).slice(0, 30);
    // Only display candidates plausible enough to suggest and close enough to the
    // best match to be ambiguous. The full catalog remains available in search.
    const best = props.row.cell.candidates[0]?.score ?? 0;
    const plausible = props.row.cell.candidates.filter(
      (candidate) =>
        candidate.score >= 0.5 &&
        best - candidate.score <= 0.08 &&
        !conflictsWithObservedBlue(candidate)
    );
    const ids = new Set([props.row.itemId, ...plausible.map((candidate) => candidate.itemId)]);
    return [...ids].flatMap((id) => {
      const item = itemsById.value.get(id);
      return item ? [item] : [];
    });
  });
</script>
