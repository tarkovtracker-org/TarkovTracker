<template>
  <div
    :id="id"
    role="region"
    :aria-label="t('maps.panel.title')"
    data-testid="map-layers-panel"
    class="flex min-h-0 flex-col @max-[30rem]:max-h-[45vh]"
  >
    <UTabs
      v-model="tab"
      :items="tabItems"
      size="xs"
      class="min-h-0 flex-1 gap-0"
      :ui="{
        list: 'mx-1.5 mt-1.5 shrink-0',
        trigger: 'flex-1 justify-center',
        content: 'min-h-0 flex-1 overflow-y-auto p-3',
      }"
    >
      <template #layers>
        <div class="-mx-2 space-y-3">
          <MapBasemapControl
            v-if="basemap"
            class="border-line-subtle border-b pb-3"
            :prefers-satellite="basemap.prefersSatellite"
            :available="basemap.available"
            :busy="basemap.busy"
            :failed="basemap.failed"
            @select="emit('select-basemap', $event)"
          />
          <div
            v-if="storyLayer?.total.value"
            class="border-line-subtle space-y-1 border-b px-2 pb-2"
          >
            <label
              class="flex min-h-9 cursor-pointer items-center justify-between gap-2 text-xs font-semibold"
            >
              <span>{{ t('maps.story.title') }} · {{ storyLayer.marks.value.length }}</span>
              <input
                v-model="storyLayer.enabled.value"
                type="checkbox"
                data-testid="story-map-toggle"
                class="accent-warning-400 size-4 shrink-0"
              />
            </label>
            <p v-if="storyLayer.enabled.value" class="text-surface-300 text-xs">
              {{ t('maps.story.hint') }}
            </p>
            <details
              v-if="storyLayer.enabled.value && storyLayer.marks.value.length"
              class="text-xs"
            >
              <summary class="cursor-pointer py-2 font-medium">
                {{ t('maps.story.browse') }}
              </summary>
              <button
                v-for="mark in storyLayer.marks.value"
                :key="mark.id"
                type="button"
                data-testid="story-map-locate"
                class="border-line-subtle hover:bg-surface-700 block w-full border-t px-1 py-2 text-left"
                @click="emit('locate-story', mark.id)"
              >
                <span class="text-surface-300 block">
                  {{ mark.story.chapter }} · {{ t('page.tasks.storyline.' + mark.story.status) }}
                </span>
                {{ mark.story.description }}
              </button>
            </details>
          </div>
          <button
            v-if="landmarks != null"
            type="button"
            role="checkbox"
            data-layer="landmarks"
            :aria-checked="landmarks"
            class="border-line-subtle focus-visible:ring-primary-400 hover:bg-state-hover flex min-h-9 w-full items-center gap-2 rounded-md border-b px-2 py-2 text-left text-xs font-semibold focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset"
            @click="emit('toggle-landmarks')"
          >
            <MapCheckboxMark :state="landmarks" />
            {{ t('maps.layers.landmarks') }}
          </button>
          <MapLayerList
            :groups="groups"
            :boss-spawns="bossSpawns"
            @toggle="emit('toggle', $event)"
            @toggle-group="emit('toggle-group', $event)"
          />
        </div>
      </template>
      <template #legend>
        <MapLegendPanel
          :color-mode="colorMode"
          :category-colors="categoryColors"
          :objective-kind-colors="objectiveKindColors"
          :objective-kinds="objectiveKinds"
          @change-colors="tab = 'view'"
        />
      </template>
      <template #view>
        <MapViewSettings
          v-model:current-floor-only="currentFloorOnly"
          v-model:always-show-names="alwaysShowNames"
          v-model:tooltip-density="tooltipDensity"
          v-model:zone-opacity="zoneOpacity"
          v-model:zoom-speed="zoomSpeed"
          v-model:pan-speed="panSpeed"
          v-model:input-preferences="inputPreferences"
          :has-multiple-floors="props.hasMultipleFloors"
        />
      </template>
    </UTabs>
    <button
      v-if="tab === 'layers' && hiddenCount > 0"
      type="button"
      data-testid="map-layers-show-all"
      class="text-primary-300 hover:text-primary-200 light:text-primary-800 focus-visible:ring-primary-400 border-line-subtle hover:bg-state-hover shrink-0 border-t px-3 py-2 text-left text-xs font-medium transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset"
      @click="emit('show-all')"
    >
      {{ t('maps.layers.show_all') }}
    </button>
  </div>
</template>
<script setup lang="ts">
  import MapBasemapControl from '@/features/maps/MapBasemapControl.vue';
  import MapCheckboxMark from '@/features/maps/MapCheckboxMark.vue';
  import MapLayerList from '@/features/maps/MapLayerList.vue';
  import MapLegendPanel from '@/features/maps/MapLegendPanel.vue';
  import MapViewSettings from '@/features/maps/MapViewSettings.vue';
  import { storyLayerKey } from '@/features/maps/storyLayer';
  import {
    countHiddenLayers,
    type MapLayerGroup,
    type MapLayerItem,
  } from '@/features/maps/utils/mapLayerGroups';
  import type { MapInputPreferences } from '@/features/maps/utils/mapInput';
  import type { MapObjectiveGlyphKind } from '@/features/maps/utils/objectiveGlyphs';
  import type { MapBossSpawn } from '@/types/tarkov';
  import type { MapObjectiveColorMode } from '@/utils/maps/objectiveColors';
  const storyLayer = inject(storyLayerKey, null);
  export type MapPanelTab = 'layers' | 'legend' | 'view';
  /**
   * The map's one options panel. Layers decides what is drawn, Legend explains what it means,
   * and View sets how the map looks and moves; each tab uses one kind of control.
   */
  const props = defineProps<{
    hasMultipleFloors?: boolean;
    id: string;
    landmarks: boolean | null;
    groups: MapLayerGroup[];
    bossSpawns?: MapBossSpawn[];
    colorMode: MapObjectiveColorMode;
    categoryColors: Array<{ key: string; label: string; color: string }>;
    objectiveKindColors?: Record<MapObjectiveGlyphKind, string> | null;
    objectiveKinds?: ReadonlySet<MapObjectiveGlyphKind>;
    /** Map style state for maps with satellite imagery; null hides the choice. */
    basemap?: {
      prefersSatellite: boolean;
      available: boolean;
      busy: boolean;
      failed: boolean;
    } | null;
  }>();
  const emit = defineEmits<{
    'locate-story': [id: string];
    'toggle-landmarks': [];
    toggle: [item: MapLayerItem];
    'toggle-group': [group: MapLayerGroup];
    'show-all': [];
    'select-basemap': [satellite: boolean];
  }>();
  const tab = defineModel<MapPanelTab>('tab', { required: true });
  const currentFloorOnly = defineModel<boolean>('currentFloorOnly', { default: false });
  const alwaysShowNames = defineModel<boolean>('alwaysShowNames', { required: true });
  const tooltipDensity = defineModel<'default' | 'compact'>('tooltipDensity', { required: true });
  const zoneOpacity = defineModel<number>('zoneOpacity', { required: true });
  const zoomSpeed = defineModel<number>('zoomSpeed', { required: true });
  const panSpeed = defineModel<number>('panSpeed', { required: true });
  const inputPreferences = defineModel<MapInputPreferences>('inputPreferences', { required: true });
  const { t } = useI18n({ useScope: 'global' });
  const hiddenCount = computed(() => countHiddenLayers(props.groups));
  const tabItems = computed(() => [
    {
      label: t('maps.layers.title'),
      value: 'layers',
      slot: 'layers',
      icon: 'i-mdi-layers-outline',
    },
    { label: t('maps.panel.legend'), value: 'legend', slot: 'legend', icon: 'i-mdi-map-legend' },
    { label: t('maps.panel.view'), value: 'view', slot: 'view', icon: 'i-mdi-tune-variant' },
  ]);
</script>
