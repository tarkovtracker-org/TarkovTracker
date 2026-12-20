<template>
  <div class="space-y-3" data-testid="map-view-settings">
    <MapPanelSection :title="t('maps.panel.display')">
      <button
        type="button"
        role="switch"
        :aria-checked="alwaysShowNames"
        data-testid="map-layers-always-names"
        class="focus-visible:ring-primary-500 hover:bg-state-hover -mx-2 flex min-h-8 w-[calc(100%+1rem)] items-center gap-2.5 rounded-md px-2 py-1 text-left text-xs transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset"
        @click="alwaysShowNames = !alwaysShowNames"
      >
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="text-surface-200 font-medium">
            {{ t('maps.layers.always_show_names') }}
          </span>
          <span class="text-surface-400 text-[11px] leading-snug">
            {{ t('maps.layers.names_hint') }}
          </span>
        </span>
        <span
          class="relative h-4 w-7 shrink-0 rounded-full transition-colors"
          :class="alwaysShowNames ? 'bg-switch-on' : 'bg-switch-off'"
          aria-hidden="true"
        >
          <span
            class="absolute top-0.5 left-0.5 h-3 w-3 rounded-full bg-white transition-transform"
            :class="alwaysShowNames ? 'translate-x-3' : ''"
          />
        </span>
      </button>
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
            class="focus-visible:ring-primary-500 rounded px-2 py-1 text-[11px] font-medium transition-colors focus:outline-hidden focus-visible:ring-2"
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
    </MapPanelSection>
    <MapPanelSection :title="t('maps.panel.controls')">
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
    </MapPanelSection>
    <MapRaidMarkerSettings />
    <MapPanelSection :title="t('settings.interface.maps.colors.title')">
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
    </MapPanelSection>
  </div>
</template>
<script setup lang="ts">
  import {
    PAN_SPEED_MAX,
    PAN_SPEED_MIN,
    ZONE_OPACITY_MAX,
    ZONE_OPACITY_MIN,
    ZOOM_SPEED_MAX,
    ZOOM_SPEED_MIN,
  } from '@/features/maps/composables/useLeafletMapControls';
  import MapInputSettings from '@/features/maps/MapInputSettings.vue';
  import MapMarkerColorControls from '@/features/maps/MapMarkerColorControls.vue';
  import MapObjectiveColorControls from '@/features/maps/MapObjectiveColorControls.vue';
  import MapPanelSection from '@/features/maps/MapPanelSection.vue';
  import MapRaidMarkerSettings from '@/features/maps/MapRaidMarkerSettings.vue';
  import MapRangeSetting from '@/features/maps/MapRangeSetting.vue';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import type { MapInputPreferences } from '@/features/maps/utils/mapInput';
  /**
   * View tab: how the map looks and moves. Changes apply to the open map at once, so zoom and pan
   * speed can be tried without leaving it.
   */
  type TooltipDensity = 'default' | 'compact';
  const DENSITIES: readonly TooltipDensity[] = ['default', 'compact'];
  const alwaysShowNames = defineModel<boolean>('alwaysShowNames', { required: true });
  const tooltipDensity = defineModel<TooltipDensity>('tooltipDensity', { required: true });
  const zoneOpacity = defineModel<number>('zoneOpacity', { required: true });
  const zoomSpeed = defineModel<number>('zoomSpeed', { required: true });
  const panSpeed = defineModel<number>('panSpeed', { required: true });
  const inputPreferences = defineModel<MapInputPreferences>('inputPreferences', { required: true });
  const { t } = useI18n({ useScope: 'global' });
  const preferencesStore = usePreferencesStore();
  const densityLabelId = `map-tooltip-density-${useId()}`;
</script>
