<template>
  <div
    class="max-h-44 space-y-1 overflow-y-auto"
    role="group"
    :aria-label="$t('stash_import.matches')"
  >
    <template v-for="group in choiceGroups" :key="group[0]!.id">
      <StashItemChoice
        v-if="group.length === 1 || noTrackedVariant(group)"
        :item="preferredVariant(group)"
        :selected="selectedId === preferredVariant(group).id"
        :icon="imageFor?.(preferredVariant(group).id)?.icon"
        @choose="$emit('choose', preferredVariant(group))"
      />
      <StashItemGroup
        v-else
        :items="group"
        :selected-id="selectedId"
        :image-for="imageFor"
        @choose="$emit('choose', $event)"
      />
    </template>
    <p v-if="!items.length" class="text-surface-400 px-1 py-2 text-sm">
      {{ $t(searching ? 'stash_import.no_search_results' : 'stash_import.no_suggestions') }}
    </p>
  </div>
</template>
<script setup lang="ts">
  import StashItemChoice from '@/features/stash-import/StashItemChoice.vue';
  import StashItemGroup from '@/features/stash-import/StashItemGroup.vue';
  import { untrackedVisualGroup, visualGroupOf } from '@/utils/stashScan/visualGroups';
  import type { ScanItem, ScanItemImages } from '@/utils/stashScan/types';
  const props = defineProps<{
    items: ScanItem[];
    searching: boolean;
    selectedId: string;
    tracked?: ReadonlySet<string>;
    imageFor?: (id: string) => ScanItemImages | undefined;
  }>();
  defineEmits<{ choose: [item: ScanItem] }>();
  const choiceGroups = computed(() => {
    const groups = new Map<string, ScanItem[]>();
    for (const item of props.items) {
      const key = visualGroupOf(item.id) ?? item.id;
      const group = groups.get(key) ?? [];
      group.push(item);
      groups.set(key, group);
    }
    return [...groups.values()];
  });
  // With no tracked requirement for either crate, the original detected ID
  // can be retained without burdening the player with an indistinguishable choice.
  // If tracking data is unavailable or either variant matters, keep both IDs accessible.
  const noTrackedVariant = (group: ScanItem[]) =>
    group.every((item) => untrackedVisualGroup(item.id, props.tracked));
  const preferredVariant = (group: ScanItem[]) =>
    group.find((item) => item.id === props.selectedId) ?? group[0]!;
</script>
