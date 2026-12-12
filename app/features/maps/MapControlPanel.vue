<template>
  <div
    :id="id"
    role="region"
    :aria-label="t('maps.panel.title')"
    data-testid="map-layers-panel"
    class="bg-surface-850/95 border-line-subtle pointer-events-auto flex min-h-0 w-80 max-w-full flex-col rounded-lg border shadow-lg @max-[30rem]:max-h-[45vh] @max-[30rem]:w-full"
  >
    <UTabs
      v-model="tab"
      :items="tabItems"
      :content="false"
      size="xs"
      class="shrink-0 p-1.5 pb-0"
      :ui="{ trigger: 'flex-1 justify-center' }"
    />
    <div class="min-h-0 flex-1 overflow-y-auto p-3" data-testid="map-panel-body">
      <div v-if="tab === 'layers'" class="-mx-2 space-y-3">
        <MapBasemapControl
          v-if="basemap"
          class="border-line-subtle border-b pb-3"
          :prefers-satellite="basemap.prefersSatellite"
          :available="basemap.available"
          :busy="basemap.busy"
          :failed="basemap.failed"
          @select="emit('select-basemap', $event)"
        />
        <MapLayerList
          :groups="groups"
          :boss-spawns="bossSpawns"
          @toggle="emit('toggle', $event)"
          @toggle-group="emit('toggle-group', $event)"
        />
      </div>
      <MapLegendPanel
        v-else-if="tab === 'legend'"
        :color-mode="colorMode"
        :category-colors="categoryColors"
        :objective-kind-colors="objectiveKindColors"
        :objective-kinds="objectiveKinds"
        @change-colors="tab = 'view'"
      />
      <MapViewSettings
        v-else
        v-model:always-show-names="alwaysShowNames"
        v-model:tooltip-density="tooltipDensity"
        v-model:zone-opacity="zoneOpacity"
        v-model:zoom-speed="zoomSpeed"
        v-model:pan-speed="panSpeed"
      />
    </div>
    <button
      v-if="tab === 'layers' && hiddenCount > 0"
      type="button"
      data-testid="map-layers-show-all"
      class="text-primary-300 hover:text-primary-200 light:text-primary-800 focus-visible:ring-primary-500 border-line-subtle hover:bg-state-hover shrink-0 border-t px-3 py-2 text-left text-xs font-medium transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset"
      @click="emit('show-all')"
    >
      {{ t('maps.layers.show_all') }}
    </button>
  </div>
</template>
<script setup lang="ts">
  import MapBasemapControl from '@/features/maps/MapBasemapControl.vue';
  import MapLayerList from '@/features/maps/MapLayerList.vue';
  import MapLegendPanel from '@/features/maps/MapLegendPanel.vue';
  import MapViewSettings from '@/features/maps/MapViewSettings.vue';
  import {
    countHiddenLayers,
    type MapLayerGroup,
    type MapLayerItem,
  } from '@/features/maps/utils/mapLayerGroups';
  import type { MapObjectiveColorMode } from '@/features/maps/utils/objectiveColors';
  import type { MapObjectiveGlyphKind } from '@/features/maps/utils/objectiveGlyphs';
  import type { MapBossSpawn } from '@/types/tarkov';
  export type MapPanelTab = 'layers' | 'legend' | 'view';
  /**
   * The map's one options panel. Layers decides what is drawn, Legend explains what it means,
   * and View sets how the map looks and moves; each tab uses one kind of control.
   */
  const props = defineProps<{
    id: string;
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
    toggle: [item: MapLayerItem];
    'toggle-group': [group: MapLayerGroup];
    'show-all': [];
    'select-basemap': [satellite: boolean];
  }>();
  const tab = defineModel<MapPanelTab>('tab', { required: true });
  const alwaysShowNames = defineModel<boolean>('alwaysShowNames', { required: true });
  const tooltipDensity = defineModel<'default' | 'compact'>('tooltipDensity', { required: true });
  const zoneOpacity = defineModel<number>('zoneOpacity', { required: true });
  const zoomSpeed = defineModel<number>('zoomSpeed', { required: true });
  const panSpeed = defineModel<number>('panSpeed', { required: true });
  const { t } = useI18n({ useScope: 'global' });
  const hiddenCount = computed(() => countHiddenLayers(props.groups));
  const tabItems = computed(() => [
    { label: t('maps.layers.title'), value: 'layers', icon: 'i-mdi-layers-outline' },
    { label: t('maps.panel.legend'), value: 'legend', icon: 'i-mdi-map-legend' },
    { label: t('maps.panel.view'), value: 'view', icon: 'i-mdi-tune-variant' },
  ]);
</script>
