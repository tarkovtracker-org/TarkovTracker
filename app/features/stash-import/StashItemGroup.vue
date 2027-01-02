<template>
  <details class="group border-surface-700 rounded-md border" data-testid="stash-visual-group">
    <summary
      class="hover:bg-surface-700 flex cursor-pointer list-none items-center gap-2.5 rounded-md px-2 py-1.5 text-sm"
    >
      <img v-if="groupIcon" :src="groupIcon" alt="" class="size-8 shrink-0 object-contain" />
      <span class="min-w-0 flex-1 truncate">{{ items[0]!.name }}</span>
      <span class="bg-surface-700 text-surface-200 rounded px-1.5 py-0.5 text-xs">
        {{ items.length }}
      </span>
      <UIcon v-if="holdsSelection" name="i-mdi-check" class="text-primary-300 shrink-0" />
      <UIcon
        name="i-mdi-chevron-down"
        class="size-4 shrink-0 group-open:rotate-180"
        aria-hidden="true"
      />
    </summary>
    <div class="space-y-1 p-1">
      <StashItemChoice
        v-for="item in items"
        :key="item.id"
        :item="item"
        :label="`${item.name} · ${item.id.slice(-6)}`"
        :selected="selectedId === item.id"
        :icon="imageFor?.(item.id)?.icon"
        @choose="$emit('choose', item)"
      />
    </div>
  </details>
</template>
<script setup lang="ts">
  import StashItemChoice from '@/features/stash-import/StashItemChoice.vue';
  import type { ScanItem, ScanItemImages } from '@/utils/stashScan/types';
  /** Look-alike items the scanner cannot tell apart, offered as one collapsed choice. */
  const props = defineProps<{
    items: ScanItem[];
    selectedId: string;
    imageFor?: (id: string) => ScanItemImages | undefined;
  }>();
  defineEmits<{ choose: [item: ScanItem] }>();
  const groupIcon = computed(() => props.imageFor?.(props.items[0]!.id)?.icon);
  const holdsSelection = computed(() => props.items.some((item) => item.id === props.selectedId));
</script>
