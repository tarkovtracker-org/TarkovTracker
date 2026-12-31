<template>
  <button
    type="button"
    data-testid="map-options-toggle"
    data-map-panel-toggle="options"
    :aria-expanded="open"
    :aria-controls="open ? panelId : undefined"
    :title="t('maps.panel.title')"
    class="focus-visible:ring-primary-400 flex h-8 items-center gap-1.5 rounded-md border px-2 text-xs font-medium whitespace-nowrap transition-colors focus:outline-hidden focus-visible:ring-2"
    :class="open ? MAP_BUTTON_ACTIVE_CLASS : MAP_BUTTON_INACTIVE_CLASS"
  >
    <UIcon name="i-mdi-tune-variant" class="size-4 shrink-0" aria-hidden="true" />
    <span class="@max-[30rem]:sr-only">{{ t('maps.panel.title') }}</span>
  </button>
</template>
<script setup lang="ts">
  import {
    MAP_BUTTON_ACTIVE_CLASS,
    MAP_BUTTON_INACTIVE_CLASS,
  } from '@/features/maps/composables/useLeafletMapControls';
  /** Opens the settings and legend panel. */
  defineProps<{ open: boolean; panelId: string }>();
  const { t } = useI18n({ useScope: 'global' });
</script>
