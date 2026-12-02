<template>
  <div
    :id="id"
    data-testid="map-layers-panel"
    class="bg-surface-850/95 border-line-subtle pointer-events-auto flex min-h-0 w-60 flex-col rounded-lg border shadow-lg @max-[30rem]:max-h-[45vh] @max-[30rem]:w-full"
  >
    <div class="min-h-0 overflow-y-auto p-1.5">
      <div
        v-for="group in groups"
        :key="group.key"
        role="group"
        :aria-labelledby="`${id}-${group.key}`"
        class="not-first:border-line-subtle not-first:mt-1.5 not-first:border-t not-first:pt-1.5"
      >
        <p
          :id="`${id}-${group.key}`"
          class="text-surface-400 px-2 pt-0.5 pb-1 text-[10px] font-medium tracking-wide uppercase"
        >
          {{ group.label }}
        </p>
        <template v-for="item in group.items" :key="item.key">
          <MapLayerRow :item="item" @toggle="emit('toggle', $event)" />
          <div
            v-if="item.key === 'bosses' && item.visible.value && bossSpawns?.length"
            class="bg-surface-900/60 border-line-subtle mx-2 mt-1 rounded-md border p-2 text-[11px] leading-snug"
          >
            <MapBossSpawnDetails :bosses="bossSpawns" expandable />
          </div>
        </template>
      </div>
      <div class="border-line-subtle mt-1.5 border-t pt-1.5">
        <button
          type="button"
          role="switch"
          :aria-checked="alwaysShowNames"
          data-testid="map-layers-always-names"
          class="focus-visible:ring-primary-500 focus-visible:ring-offset-surface-850 hover:bg-state-hover flex min-h-8 w-full items-center gap-2.5 rounded-md px-2 py-1 text-left text-xs transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2"
          @click="alwaysShowNames = !alwaysShowNames"
        >
          <UIcon name="i-mdi-label-outline" class="text-surface-300 h-4.5 w-4.5 shrink-0" />
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="text-surface-100 truncate font-medium">
              {{ t('maps.layers.always_show_names') }}
            </span>
            <span class="text-surface-500 text-[10px] leading-tight">
              {{ t('maps.layers.names_hint') }}
            </span>
          </span>
          <span
            class="relative h-4 w-7 shrink-0 rounded-full transition-colors"
            :class="alwaysShowNames ? 'bg-primary-500' : 'bg-surface-600'"
            aria-hidden="true"
          >
            <span
              class="absolute top-0.5 left-0.5 h-3 w-3 rounded-full bg-white transition-transform"
              :class="alwaysShowNames ? 'translate-x-3' : ''"
            />
          </span>
        </button>
      </div>
      <details
        class="group/objectives border-line-subtle mt-1.5 border-t px-2 pt-2 pb-1 text-[10px] leading-snug"
        data-testid="map-objective-icon-legend"
      >
        <summary
          class="text-surface-400 hover:text-surface-200 flex cursor-pointer list-none items-center gap-1 font-semibold uppercase [&::-webkit-details-marker]:hidden"
        >
          <UIcon
            name="i-mdi-chevron-right"
            class="h-3 w-3 shrink-0 transition-transform group-open/objectives:rotate-90"
          />
          {{ t('maps.objective_icons.legend_title') }}
        </summary>
        <ul class="text-surface-300 mt-1.5 grid grid-cols-2 gap-x-2 gap-y-1">
          <li
            v-for="kind in MAP_OBJECTIVE_GLYPH_LEGEND_KINDS"
            :key="kind"
            class="flex items-center gap-1"
          >
            <span
              class="inline-flex size-4.5 shrink-0 items-center justify-center border-2"
              :class="[
                MAP_OBJECTIVE_CHIP_SKIN_CLASS,
                objectiveKindColors ? '' : 'bg-surface-500 text-white',
              ]"
              :style="kindChipStyle(kind)"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" class="size-3">
                <path fill="currentColor" :d="MAP_OBJECTIVE_GLYPH_PATHS[kind]" />
              </svg>
            </span>
            <span class="truncate">{{ t(`maps.objective_icons.kinds.${kind}`) }}</span>
          </li>
        </ul>
      </details>
      <details
        class="group/key border-line-subtle mt-1.5 border-t px-2 pt-2 pb-1 text-[10px] leading-snug"
      >
        <summary
          class="text-surface-400 hover:text-surface-200 flex cursor-pointer list-none items-center gap-1 font-semibold uppercase [&::-webkit-details-marker]:hidden"
        >
          <UIcon
            name="i-mdi-chevron-right"
            class="h-3 w-3 shrink-0 transition-transform group-open/key:rotate-90"
          />
          {{ t('maps.extract_requirements.legend_title') }}
        </summary>
        <ul class="text-surface-300 mt-1.5 grid grid-cols-2 gap-x-2 gap-y-1">
          <li v-for="key in MAP_REQUIREMENT_LEGEND_KEYS" :key="key" class="flex items-center gap-1">
            <span
              class="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-black/85 text-amber-300 ring-1 ring-white/25"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" class="size-2.5">
                <path fill="currentColor" :d="MAP_REQUIREMENT_ICON_PATHS[key]" />
              </svg>
            </span>
            <span class="truncate">{{ t(`maps.extract_requirements.tags.${key}`) }}</span>
          </li>
          <li class="col-span-2 flex items-center gap-1">
            <span
              class="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-black/85 text-white ring-1 ring-white/80"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" class="size-3">
                <path fill="currentColor" :d="MAP_ELEVATION_ARROW_PATHS.up" />
              </svg>
            </span>
            <span>{{ t('maps.elevation.legend') }}</span>
          </li>
        </ul>
      </details>
    </div>
    <button
      v-if="hiddenCount > 0"
      type="button"
      data-testid="map-layers-show-all"
      class="text-primary-300 hover:text-primary-200 light:text-primary-800 focus-visible:ring-primary-500 border-line-subtle hover:bg-state-hover border-t px-3 py-2 text-left text-xs font-medium transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset"
      @click="emit('show-all')"
    >
      {{ t('maps.layers.show_all') }}
    </button>
  </div>
</template>
<script setup lang="ts">
  import MapBossSpawnDetails from '@/features/maps/MapBossSpawnDetails.vue';
  import MapLayerRow from '@/features/maps/MapLayerRow.vue';
  import { getGlyphInk } from '@/features/maps/utils/colorContrast';
  import {
    MAP_ELEVATION_ARROW_PATHS,
    MAP_REQUIREMENT_ICON_PATHS,
    MAP_REQUIREMENT_LEGEND_KEYS,
  } from '@/features/maps/utils/mapIcons';
  import {
    countHiddenLayers,
    type MapLayerGroup,
    type MapLayerItem,
  } from '@/features/maps/utils/mapLayerGroups';
  import {
    MAP_OBJECTIVE_CHIP_SKIN_CLASS,
    MAP_OBJECTIVE_GLYPH_LEGEND_KINDS,
    MAP_OBJECTIVE_GLYPH_PATHS,
    type MapObjectiveGlyphKind,
  } from '@/features/maps/utils/objectiveGlyphs';
  import type { MapBossSpawn } from '@/types/tarkov';
  /** Combined legend and visibility list; each row shows a marker type and toggles it. */
  const props = defineProps<{
    id: string;
    groups: MapLayerGroup[];
    bossSpawns?: MapBossSpawn[];
    /** Objective-type chip colors while chips are colored by type; null keeps neutral chips. */
    objectiveKindColors?: Record<MapObjectiveGlyphKind, string> | null;
  }>();
  const emit = defineEmits<{ toggle: [item: MapLayerItem]; 'show-all': [] }>();
  const alwaysShowNames = defineModel<boolean>('alwaysShowNames', { required: true });
  const { t } = useI18n({ useScope: 'global' });
  const hiddenCount = computed(() => countHiddenLayers(props.groups));
  const kindChipStyle = (kind: MapObjectiveGlyphKind) => {
    const color = props.objectiveKindColors?.[kind];
    return color ? { backgroundColor: color, color: getGlyphInk(color) } : undefined;
  };
</script>
