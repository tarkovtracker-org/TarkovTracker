<template>
  <div
    class="hover:bg-state-hover flex min-h-7 items-center rounded-md transition-colors pointer-coarse:min-h-9"
  >
    <button
      type="button"
      role="checkbox"
      :aria-checked="visible"
      :data-layer="item.key"
      class="focus-visible:ring-primary-400 flex min-h-7 min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-0.5 text-left text-xs focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset pointer-coarse:min-h-9"
      @click="emit('toggle', item)"
    >
      <MapCheckboxMark :state="visible" />
      <span
        class="flex w-5 shrink-0 items-center justify-center"
        data-testid="map-layer-swatch"
        aria-hidden="true"
      >
        <UIcon v-if="item.swatch === 'label'" name="i-mdi-format-text" class="size-5" />
        <span
          v-else-if="item.swatch === 'objective'"
          class="size-4 rounded-full border-2 border-white"
          :class="MAP_OBJECTIVE_CHIP_SKIN_CLASS"
          :style="{ backgroundColor: item.color }"
        />
        <MapMarkerGlyph v-else :kind="item.swatch" :color="item.color" />
      </span>
      <span class="flex min-w-0 flex-1 flex-col">
        <span :class="visible ? 'text-surface-100' : 'text-surface-300'">
          {{ item.label }}
        </span>
        <span v-if="item.hint" class="text-surface-400 text-[11px] leading-snug">
          {{ item.hint }}
        </span>
      </span>
    </button>
    <slot name="trailing" />
  </div>
</template>
<script setup lang="ts">
  import MapCheckboxMark from '@/features/maps/MapCheckboxMark.vue';
  import MapMarkerGlyph from '@/features/maps/MapMarkerGlyph.vue';
  import { MAP_OBJECTIVE_CHIP_SKIN_CLASS } from '@/features/maps/utils/objectiveGlyphs';
  import type { MapLayerItem } from '@/features/maps/utils/mapLayerGroups';
  /**
   * One Layers row: a checkbox, the marker as the map draws it, and its name. The marker keeps its
   * color while the row is off, so the list doubles as the color key.
   */
  const props = defineProps<{ item: MapLayerItem }>();
  const emit = defineEmits<{ toggle: [item: MapLayerItem] }>();
  const visible = computed(() => props.item.visible.value);
</script>
