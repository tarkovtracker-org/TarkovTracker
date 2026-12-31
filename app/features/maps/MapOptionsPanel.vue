<template>
  <MapSidePanel
    :title="t('maps.panel.title')"
    data-testid="map-options-panel"
    @close="emit('close')"
  >
    <UTabs
      v-model="tab"
      :items="tabItems"
      size="xs"
      class="min-h-0 flex-1 gap-0"
      :ui="{
        list: 'mx-1.5 mt-1.5 shrink-0',
        trigger: 'flex-1 justify-center',
        content: 'min-h-0 flex-1 overflow-y-auto overscroll-contain p-3',
      }"
    >
      <template #legend>
        <MapLegendPanel
          :color-mode="colorMode"
          :objective-kind-colors="objectiveKindColors"
          :objective-kinds="objectiveKinds"
          @change-colors="tab = 'settings'"
        />
      </template>
      <template #settings>
        <MapViewSettings
          v-model:current-floor-only="currentFloorOnly"
          v-model:always-show-names="alwaysShowNames"
          v-model:tooltip-density="tooltipDensity"
          v-model:zone-opacity="zoneOpacity"
          v-model:zoom-speed="zoomSpeed"
          v-model:pan-speed="panSpeed"
          v-model:input-preferences="inputPreferences"
          :has-multiple-floors="hasMultipleFloors"
        />
      </template>
    </UTabs>
  </MapSidePanel>
</template>
<script setup lang="ts">
  import MapLegendPanel from '@/features/maps/MapLegendPanel.vue';
  import MapSidePanel from '@/features/maps/MapSidePanel.vue';
  import MapViewSettings from '@/features/maps/MapViewSettings.vue';
  import type { MapInputPreferences } from '@/features/maps/utils/mapInput';
  import type { MapObjectiveGlyphKind } from '@/features/maps/utils/objectiveGlyphs';
  import type { MapObjectiveColorMode } from '@/utils/maps/objectiveColors';
  export type MapOptionsTab = 'legend' | 'settings';
  /**
   * Map options: Legend explains the icons on the map, and Settings changes how the map looks and
   * moves. What the map draws is chosen in the left rail instead.
   */
  defineProps<{
    hasMultipleFloors?: boolean;
    colorMode: MapObjectiveColorMode;
    objectiveKindColors?: Record<MapObjectiveGlyphKind, string> | null;
    objectiveKinds?: ReadonlySet<MapObjectiveGlyphKind>;
  }>();
  const emit = defineEmits<{ close: [] }>();
  const tab = defineModel<MapOptionsTab>('tab', { required: true });
  const currentFloorOnly = defineModel<boolean>('currentFloorOnly', { default: false });
  const alwaysShowNames = defineModel<boolean>('alwaysShowNames', { required: true });
  const tooltipDensity = defineModel<'default' | 'compact'>('tooltipDensity', { required: true });
  const zoneOpacity = defineModel<number>('zoneOpacity', { required: true });
  const zoomSpeed = defineModel<number>('zoomSpeed', { required: true });
  const panSpeed = defineModel<number>('panSpeed', { required: true });
  const inputPreferences = defineModel<MapInputPreferences>('inputPreferences', { required: true });
  const { t } = useI18n({ useScope: 'global' });
  const tabItems = computed(() => [
    { label: t('maps.panel.legend'), value: 'legend', slot: 'legend', icon: 'i-mdi-map-legend' },
    { label: t('common.settings'), value: 'settings', slot: 'settings', icon: 'i-mdi-cog-outline' },
  ]);
</script>
