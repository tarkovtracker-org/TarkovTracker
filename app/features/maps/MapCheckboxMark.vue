<template>
  <UIcon
    :name="ICONS[String(state)]"
    class="size-4 shrink-0"
    :class="state === false ? 'text-surface-500' : 'text-primary-400'"
    aria-hidden="true"
  />
</template>
<script setup lang="ts">
  import type { MapLayerGroupState } from '@/features/maps/utils/mapLayerGroups';
  /** Checkbox drawing for a Layers row or group; the surrounding button carries the state. */
  defineProps<{ state: MapLayerGroupState }>();
  const ICONS: Record<string, string> = {
    true: 'i-mdi-checkbox-marked',
    false: 'i-mdi-checkbox-blank-outline',
    mixed: 'i-mdi-minus-box',
  };
</script>
