<template>
  <li class="bg-surface-950 flex min-w-0 items-center gap-2 rounded px-2 py-1">
    <StashCellThumb class="size-9 shrink-0" :bitmap="bitmap" :cell="group.cell" />
    <AppTooltip :text="group.name" :disabled="!abbreviated">
      <p
        class="text-surface-100 min-w-0 flex-1 text-xs font-medium break-words"
        :tabindex="abbreviated ? 0 : undefined"
        :aria-label="group.name"
      >
        {{ group.shortName || group.name }}
      </p>
    </AppTooltip>
    <span
      class="text-surface-300 shrink-0 text-xs tabular-nums"
      :aria-label="$t('stash_import.units', { count: group.quantity })"
    >
      ×{{ group.quantity }}
    </span>
  </li>
</template>
<script setup lang="ts">
  import AppTooltip from '@/components/ui/AppTooltip.vue';
  import StashCellThumb from '@/features/stash-import/StashCellThumb.vue';
  import type { SellGroup } from '@/features/stash-import/sellAdvice';
  const props = defineProps<{ group: SellGroup; bitmap?: ImageBitmap }>();
  /** The short name is shown, so the full name is offered on hover and focus. */
  const abbreviated = computed(
    () => Boolean(props.group.shortName) && props.group.shortName !== props.group.name
  );
</script>
