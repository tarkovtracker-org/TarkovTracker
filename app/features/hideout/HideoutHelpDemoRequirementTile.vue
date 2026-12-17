<template>
  <div class="relative mb-1.5 h-14 w-14 shrink-0 sm:mb-2 sm:h-16 sm:w-16">
    <GameItem
      v-if="hasImage"
      :item-id="requirement.item.id"
      :item-name="requirement.item.name"
      :dev-link="requirement.item.link"
      :wiki-link="requirement.item.wikiLink"
      :icon-link="requirement.item.iconLink"
      :image512px-link="requirement.item.image512pxLink"
      :background-color="requirement.item.backgroundColor"
      size="small"
      :show-actions="false"
      simple-mode
    />
    <div v-else class="bg-surface-800 flex h-full w-full items-center justify-center rounded">
      <UIcon name="i-mdi-package-variant" class="text-surface-200 h-7 w-7 sm:h-8 sm:w-8" />
    </div>
    <div
      v-if="complete"
      class="bg-success-500/40 absolute inset-0 flex items-center justify-center rounded"
    >
      <UIcon name="i-mdi-check-circle" class="text-success-300 h-6 w-6 sm:h-8 sm:w-8" />
    </div>
    <div v-if="requirement.count > 1" class="absolute right-0 -bottom-1 left-0 flex justify-center">
      <div
        class="border-surface-700 bg-surface-900/90 rounded border px-1 py-0.5 text-[9px] font-bold sm:px-1.5 sm:text-[10px]"
        :class="countClass"
      >
        {{ progressLabel }}
      </div>
    </div>
  </div>
  <div
    class="text-surface-200 line-clamp-2 w-full text-center text-[11px] leading-tight font-medium sm:text-xs"
  >
    {{ requirement.item.name }}
  </div>
</template>
<script setup lang="ts">
  import { useLocaleNumberFormatter } from '@/utils/formatters';
  import type { ItemRequirement } from '@/types/tarkov';
  const props = withDefaults(
    defineProps<{
      requirement: ItemRequirement;
      complete?: boolean;
    }>(),
    { complete: false }
  );
  const formatNumber = useLocaleNumberFormatter();
  const hasImage = computed(() =>
    Boolean(props.requirement.item.iconLink || props.requirement.item.image512pxLink)
  );
  const countClass = computed(() => (props.complete ? 'text-success-400' : 'text-surface-300'));
  const progressLabel = computed(() => {
    const { count } = props.requirement;
    return `${formatNumber(props.complete ? count : 0)}/${formatNumber(count)}`;
  });
</script>
