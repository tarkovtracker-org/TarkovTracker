<template>
  <div data-testid="map-view-settings">
    <MapSettingsSection
      name="appearance"
      :title="t('maps.panel.appearance')"
      :collapsed="isCollapsed('appearance')"
      @toggle="toggleSection"
    >
      <MapObjectiveColorControls />
      <details class="group/colors" data-testid="map-custom-colors">
        <summary
          class="text-surface-300 hover:text-surface-100 flex cursor-pointer list-none items-center gap-1 text-xs font-medium [&::-webkit-details-marker]:hidden"
        >
          <UIcon
            name="i-mdi-chevron-right"
            class="size-4 shrink-0 transition-transform group-open/colors:rotate-90"
            aria-hidden="true"
          />
          {{ t('maps.panel.customize_colors') }}
        </summary>
        <div class="mt-2 space-y-2">
          <MapMarkerColorControls compact />
          <div class="flex justify-end">
            <UButton
              color="neutral"
              size="xs"
              variant="ghost"
              @click="preferencesStore.resetMapMarkerColors()"
            >
              {{ t('common.reset') }}
            </UButton>
          </div>
        </div>
      </details>
    </MapSettingsSection>
    <MapSettingsSection
      name="controls"
      :title="t('maps.panel.controls')"
      :collapsed="isCollapsed('controls')"
      @toggle="toggleSection"
    >
      <MapInputSettings v-model="inputPreferences" />
      <MapRangeSetting
        v-model="zoomSpeed"
        :label="t('common.zoom_speed')"
        :value-label="`${zoomSpeed.toFixed(1)}x`"
        :min="ZOOM_SPEED_MIN"
        :max="ZOOM_SPEED_MAX"
        :step="0.1"
      />
      <MapRangeSetting
        v-model="panSpeed"
        :label="t('common.pan_speed')"
        :value-label="`${panSpeed.toFixed(1)}x`"
        :min="PAN_SPEED_MIN"
        :max="PAN_SPEED_MAX"
        :step="0.1"
      />
    </MapSettingsSection>
    <MapSettingsSection
      name="display"
      :title="t('maps.panel.display')"
      :collapsed="isCollapsed('display')"
      @toggle="toggleSection"
    >
      <MapDisplaySwitch
        v-model="alwaysShowNames"
        data-testid="map-layers-always-names"
        :label="t('maps.layers.always_show_names')"
        :hint="t('maps.layers.names_hint')"
      />
      <MapDisplaySwitch
        v-if="hasMultipleFloors"
        v-model="currentFloorOnly"
        data-testid="map-current-floor-only"
        :label="t('maps.layers.current_floor_only')"
        :hint="t('maps.layers.current_floor_only_hint')"
      />
      <div class="flex items-center justify-between gap-3 text-xs">
        <span :id="densityLabelId" class="text-surface-200 font-medium">
          {{ t('maps.aria.tooltip_density') }}
        </span>
        <div
          role="group"
          :aria-labelledby="densityLabelId"
          class="bg-surface-900/60 grid shrink-0 grid-cols-2 gap-1 rounded-md p-1"
        >
          <button
            v-for="density in DENSITIES"
            :key="density"
            type="button"
            :data-testid="`map-tooltip-density-${density}`"
            :aria-pressed="tooltipDensity === density"
            class="focus-visible:ring-primary-400 rounded px-2 py-1 text-[11px] font-medium transition-colors focus:outline-hidden focus-visible:ring-2"
            :class="
              tooltipDensity === density
                ? 'bg-surface-600 text-surface-50'
                : 'text-surface-400 hover:text-surface-200 hover:bg-state-hover'
            "
            @click="tooltipDensity = density"
          >
            {{ t(`common.${density}`) }}
          </button>
        </div>
      </div>
      <MapRangeSetting
        v-model="zoneOpacity"
        :label="t('common.zone_opacity')"
        :value-label="`${Math.round(zoneOpacity * 100)}%`"
        :min="ZONE_OPACITY_MIN"
        :max="ZONE_OPACITY_MAX"
        :step="0.01"
      />
    </MapSettingsSection>
    <MapSettingsSection
      name="marker"
      :title="t('maps.raid_position.appearance.title')"
      :collapsed="isCollapsed('marker')"
      @toggle="toggleSection"
    >
      <MapRaidMarkerSettings />
    </MapSettingsSection>
  </div>
</template>
<script setup lang="ts">
  import { useCollapsedMapSections } from '@/features/maps/composables/useCollapsedMapSections';
  import {
    PAN_SPEED_MAX,
    PAN_SPEED_MIN,
    ZONE_OPACITY_MAX,
    ZONE_OPACITY_MIN,
    ZOOM_SPEED_MAX,
    ZOOM_SPEED_MIN,
  } from '@/features/maps/composables/useLeafletMapControls';
  import MapDisplaySwitch from '@/features/maps/MapDisplaySwitch.vue';
  import MapInputSettings from '@/features/maps/MapInputSettings.vue';
  import MapMarkerColorControls from '@/features/maps/MapMarkerColorControls.vue';
  import MapObjectiveColorControls from '@/features/maps/MapObjectiveColorControls.vue';
  import MapRaidMarkerSettings from '@/features/maps/MapRaidMarkerSettings.vue';
  import MapRangeSetting from '@/features/maps/MapRangeSetting.vue';
  import MapSettingsSection from '@/features/maps/MapSettingsSection.vue';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import type { MapInputPreferences } from '@/features/maps/utils/mapInput';
  /**
   * Settings tab: how the map looks and moves. Changes apply to the open map at once, so zoom and pan
   * speed can be tried without leaving it.
   */
  type TooltipDensity = 'default' | 'compact';
  const DENSITIES: readonly TooltipDensity[] = ['default', 'compact'];
  defineProps<{ hasMultipleFloors?: boolean }>();
  const currentFloorOnly = defineModel<boolean>('currentFloorOnly', { default: false });
  const alwaysShowNames = defineModel<boolean>('alwaysShowNames', { required: true });
  const tooltipDensity = defineModel<TooltipDensity>('tooltipDensity', { required: true });
  const zoneOpacity = defineModel<number>('zoneOpacity', { required: true });
  const zoomSpeed = defineModel<number>('zoomSpeed', { required: true });
  const panSpeed = defineModel<number>('panSpeed', { required: true });
  const inputPreferences = defineModel<MapInputPreferences>('inputPreferences', { required: true });
  const { t } = useI18n({ useScope: 'global' });
  const preferencesStore = usePreferencesStore();
  const { isCollapsed, toggleSection } = useCollapsedMapSections('map_settings_collapsed', [
    'marker',
  ]);
  const densityLabelId = `map-tooltip-density-${useId()}`;
</script>
