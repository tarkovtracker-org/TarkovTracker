<template>
  <div class="space-y-3 text-xs" data-testid="map-legend">
    <MapPanelSection v-if="colorMode !== 'category'" :title="t('maps.panel.marker_colors')">
      <template #action>
        <button
          type="button"
          data-testid="map-legend-change-colors"
          class="text-primary-300 hover:text-primary-200 light:text-primary-800 focus-visible:ring-primary-400 rounded-sm text-[11px] font-medium underline-offset-2 hover:underline focus:outline-hidden focus-visible:ring-2"
          @click="emit('change-colors')"
        >
          {{ t('maps.panel.change_colors') }}
        </button>
      </template>
      <p class="text-surface-400 text-[11px] leading-snug" data-testid="map-legend-color-mode">
        {{ t(`maps.panel.color_source.${colorMode}`) }}
      </p>
    </MapPanelSection>
    <MapPanelSection
      :title="t('maps.objective_icons.legend_title')"
      data-testid="map-objective-icon-legend"
    >
      <ul class="grid grid-cols-2 gap-x-3 gap-y-1.5">
        <li v-for="kind in shownKinds" :key="kind" class="flex items-center gap-2">
          <span
            class="inline-flex size-5 shrink-0 items-center justify-center border-2"
            :class="[
              MAP_OBJECTIVE_CHIP_SKIN_CLASS,
              objectiveKindColors ? '' : 'bg-surface-500 text-white',
            ]"
            :style="kindChipStyle(kind)"
            aria-hidden="true"
          >
            <svg viewBox="0 0 24 24" class="size-3">
              <path fill="currentColor" :d="MAP_OBJECTIVE_GLYPH_PATHS[kind]" />
            </svg>
          </span>
          <span class="text-surface-200 min-w-0 break-words">
            {{ t(`maps.objective_icons.kinds.${kind}`) }}
          </span>
        </li>
      </ul>
    </MapPanelSection>
    <MapPanelSection
      :title="t('maps.extract_requirements.legend_title')"
      data-testid="map-extract-icon-legend"
    >
      <ul class="grid grid-cols-2 gap-x-3 gap-y-1.5">
        <li v-for="key in MAP_REQUIREMENT_LEGEND_KEYS" :key="key" class="flex items-center gap-2">
          <span
            class="text-warning-500 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-black/85 ring-1 ring-white/25"
            aria-hidden="true"
          >
            <svg viewBox="0 0 24 24" class="size-3">
              <path fill="currentColor" :d="MAP_REQUIREMENT_ICON_PATHS[key]" />
            </svg>
          </span>
          <span class="text-surface-200 min-w-0 break-words">
            {{ t(`maps.extract_requirements.tags.${key}`) }}
          </span>
        </li>
      </ul>
    </MapPanelSection>
    <MapPanelSection :title="t('maps.floors')">
      <p class="flex items-center gap-2">
        <span
          class="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-black/85 text-white ring-1 ring-white/80"
          aria-hidden="true"
        >
          <svg viewBox="0 0 24 24" class="size-3">
            <path fill="currentColor" :d="MAP_ELEVATION_ARROW_PATHS.up" />
          </svg>
        </span>
        <span class="text-surface-200">{{ t('maps.elevation.legend') }}</span>
      </p>
    </MapPanelSection>
  </div>
</template>
<script setup lang="ts">
  import MapPanelSection from '@/features/maps/MapPanelSection.vue';
  import {
    MAP_ELEVATION_ARROW_PATHS,
    MAP_REQUIREMENT_ICON_PATHS,
    MAP_REQUIREMENT_LEGEND_KEYS,
  } from '@/features/maps/utils/mapIcons';
  import {
    MAP_OBJECTIVE_CHIP_SKIN_CLASS,
    MAP_OBJECTIVE_GLYPH_LEGEND_KINDS,
    MAP_OBJECTIVE_GLYPH_PATHS,
    type MapObjectiveGlyphKind,
  } from '@/features/maps/utils/objectiveGlyphs';
  import { getGlyphInk } from '@/utils/maps/colorContrast';
  import type { MapObjectiveColorMode } from '@/utils/maps/objectiveColors';
  /**
   * Legend tab: what the icons inside markers mean. Marker colors are not repeated here, because
   * every Layers row and quest already shows its own; a note says where to look when chips are not
   * colored by category. Settings owns appearance.
   */
  const props = defineProps<{
    colorMode: MapObjectiveColorMode;
    /** Objective-type chip colors while chips are colored by type; null keeps neutral chips. */
    objectiveKindColors?: Record<MapObjectiveGlyphKind, string> | null;
    /** Objective types drawn on this map; every type is listed when the map has none. */
    objectiveKinds?: ReadonlySet<MapObjectiveGlyphKind>;
  }>();
  const emit = defineEmits<{ 'change-colors': [] }>();
  const { t } = useI18n({ useScope: 'global' });
  const shownKinds = computed(() => {
    const present = props.objectiveKinds;
    if (!present?.size) return MAP_OBJECTIVE_GLYPH_LEGEND_KINDS;
    return MAP_OBJECTIVE_GLYPH_LEGEND_KINDS.filter((kind) => present.has(kind));
  });
  const kindChipStyle = (kind: MapObjectiveGlyphKind) => {
    const color = props.objectiveKindColors?.[kind];
    return color ? { backgroundColor: color, color: getGlyphInk(color) } : undefined;
  };
</script>
