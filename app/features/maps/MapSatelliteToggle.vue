<template>
  <button
    v-if="available"
    type="button"
    :aria-pressed="active"
    :disabled="disabled"
    class="focus-visible:ring-primary-500 focus-visible:ring-offset-surface-850 flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2"
    :class="active ? MAP_BUTTON_ACTIVE_CLASS : MAP_BUTTON_INACTIVE_CLASS"
    @click="emit('toggle')"
  >
    <UIcon name="i-mdi-satellite-variant" class="h-4 w-4 shrink-0" />
    {{ t('maps.satellite_view') }}
  </button>
  <span v-if="failed" role="status" class="text-surface-300 px-2 text-xs">
    {{ t('maps.satellite_unavailable') }}
  </span>
</template>
<script setup lang="ts">
  import {
    MAP_BUTTON_ACTIVE_CLASS,
    MAP_BUTTON_INACTIVE_CLASS,
  } from '@/features/maps/composables/useLeafletMapControls';
  defineProps<{ available: boolean; active: boolean; disabled: boolean; failed: boolean }>();
  const emit = defineEmits<{ toggle: [] }>();
  const { t } = useI18n();
</script>
