<template>
  <div class="hover:bg-state-hover flex min-h-8 items-center rounded-md transition-colors">
    <button
      type="button"
      role="checkbox"
      :aria-checked="visible"
      :data-layer="item.key"
      class="focus-visible:ring-primary-500 flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1 text-left text-xs focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset"
      @click="emit('toggle', item)"
    >
      <MapCheckboxMark :state="visible" />
      <span
        class="flex size-6 shrink-0 items-center justify-center transition"
        :class="visible ? '' : 'opacity-40 grayscale'"
        aria-hidden="true"
      >
        <span
          v-if="dotClass"
          class="rounded-full border-white"
          :class="dotClass"
          :style="{ backgroundColor: item.color }"
        />
        <MapMarkerGlyph v-else :kind="glyphKind" :color="item.color" />
      </span>
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="font-medium" :class="visible ? 'text-surface-100' : 'text-surface-400'">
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
  import type { MapLayerItem, MapLayerSwatch } from '@/features/maps/utils/mapLayerGroups';
  import type { MapMarkerGlyphKind } from '@/features/maps/utils/markerGlyphs';
  /** One Layers row: a checkbox, the marker as the map draws it, and its name. */
  const props = defineProps<{ item: MapLayerItem }>();
  const emit = defineEmits<{ toggle: [item: MapLayerItem] }>();
  const visible = computed(() => props.item.visible.value);
  type DotSwatch = Exclude<MapLayerSwatch, MapMarkerGlyphKind>;
  // Objective rows use the map's raised chip; spawn markers are plain circles on the map.
  const DOT_CLASSES: Record<DotSwatch, string> = {
    objective: `size-4 border-2 ${MAP_OBJECTIVE_CHIP_SKIN_CLASS}`,
    spawn: 'h-2 w-2 border',
  };
  const isDotSwatch = (swatch: MapLayerSwatch): swatch is DotSwatch => swatch in DOT_CLASSES;
  const dotClass = computed(() =>
    isDotSwatch(props.item.swatch) ? DOT_CLASSES[props.item.swatch] : undefined
  );
  const glyphKind = computed<MapMarkerGlyphKind>(() =>
    isDotSwatch(props.item.swatch) ? 'extract' : props.item.swatch
  );
</script>
