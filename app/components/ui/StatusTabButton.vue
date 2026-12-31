<template>
  <UButton
    variant="ghost"
    color="neutral"
    size="sm"
    :class="[
      'min-w-0 flex-1 flex-col justify-center gap-1 px-0.5 py-1.5 sm:flex-none sm:flex-row sm:gap-1.5 sm:px-1.5 @2xl:px-2.5',
      ...getTabClass(tab.tone, selected),
      { 'cursor-default!': inert },
    ]"
    :aria-pressed="selected"
    :aria-description="tab.description?.join(' ')"
    :data-help-target="tab.helpTarget"
  >
    <UIcon :name="tab.icon" class="h-4 w-4 shrink-0" />
    <span class="sr-only text-xs uppercase sm:not-sr-only">{{ tab.label }}</span>
    <span
      :class="[
        'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold text-white',
        getStatusBadgeClass(tab.tone, tab.count),
      ]"
    >
      {{ tab.countPending ? '—' : tab.count }}
    </span>
  </UButton>
</template>
<script setup lang="ts">
  import { getStatusBadgeClass, getTabClass } from '@/utils/statusTones';
  import type { StatusTabItem } from '@/utils/statusTones';
  defineProps<{
    tab: StatusTabItem<string>;
    selected: boolean;
    /** The selected tab ignores clicks, so it does not look clickable. */
    inert: boolean;
  }>();
</script>
