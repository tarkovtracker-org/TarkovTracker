<template>
  <div
    ref="mapSurfaceRef"
    tabindex="0"
    class="focus-visible:ring-primary-400 focus-visible:ring-offset-surface-900 @container relative isolate w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
    :class="{ 'flex h-full min-h-0 flex-col': props.fill }"
    @pointerdown.capture="focusMapSurface"
  >
    <div
      v-if="isMapUnavailable"
      class="bg-surface-900 flex w-full flex-col items-center justify-center rounded"
      :class="{ 'min-h-0 flex-1': props.fill, 'h-100 sm:h-125 lg:h-150': !props.fill }"
      :style="mapHeightStyle"
    >
      <UIcon name="i-mdi-map-marker-off" class="text-surface-500 mb-4 h-16 w-16" />
      <h3 class="text-surface-300 mb-2 text-lg font-semibold">
        {{ t('maps.not_available_title') }}
      </h3>
      <p class="text-surface-500 max-w-md text-center text-sm">
        {{ t('maps.not_available_description', { mapName: unavailableMapName }) }}
      </p>
    </div>
    <template v-else>
      <div
        data-map-controls
        class="pointer-events-none absolute inset-2 z-1000 flex flex-wrap content-start items-start justify-between gap-2 @max-[30rem]:static @max-[30rem]:mb-2"
      >
        <MapFloorControl
          v-if="hasMultipleFloors"
          v-model:current-floor-only="currentFloorOnly"
          :floors="floors"
          :groups="floorGroups"
          :selected-floor="selectedFloor"
          @select="setFloor"
        />
        <div
          class="pointer-events-none order-first ml-auto flex max-h-full min-h-0 max-w-full items-start justify-end gap-2 @max-[30rem]:w-full @max-[30rem]:flex-col @max-[30rem]:items-stretch @min-[30rem]:order-last @min-[30rem]:h-full"
        >
          <div
            class="bg-surface-850/95 border-line-subtle pointer-events-auto flex shrink-0 items-center gap-1 rounded-lg border p-1 shadow-lg @max-[30rem]:self-end"
            data-testid="map-toolbar"
          >
            <MapRaidPositionControl :session="props.raidPosition" />
            <MapTeamPositionsControl :session="teamPositions" :raid-position="props.raidPosition" />
            <div class="flex items-center gap-1">
              <AppTooltip
                :text="t('maps.help.title')"
                :disabled="mapHelpOpen"
                :content="{ side: 'bottom' }"
              >
                <UPopover
                  v-model:open="mapHelpOpen"
                  arrow
                  :content="{ align: 'end', side: 'bottom', sideOffset: 8 }"
                  @update:open="onHelpOpenChange"
                >
                  <button
                    ref="helpTrigger"
                    type="button"
                    data-testid="map-help-toggle"
                    :aria-label="t('maps.help.title')"
                    class="focus-visible:ring-primary-400 focus-visible:ring-offset-surface-850 relative flex h-8 w-8 items-center justify-center rounded-md border transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2"
                    :class="helpToggleClass"
                  >
                    <span
                      v-if="!mapHelpSeen"
                      data-testid="map-help-unseen-dot"
                      class="bg-primary-400 absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full"
                    />
                    <UIcon name="i-mdi-help-circle-outline" class="h-4 w-4" />
                  </button>
                  <template #content>
                    <MapHelpContent
                      :has-multiple-floors="hasMultipleFloors"
                      :input-preferences="mapInput"
                      :resizable="!props.fill"
                    />
                  </template>
                </UPopover>
              </AppTooltip>
            </div>
          </div>
          <div
            v-if="layerGroups.length > 0"
            data-testid="map-options"
            class="bg-surface-850/95 border-line-subtle pointer-events-auto flex min-h-0 max-w-full flex-col overflow-hidden rounded-lg border shadow-lg @max-[30rem]:w-full"
            :class="{ 'w-80 @min-[30rem]:h-full': isLayersPanelOpen }"
          >
            <button
              type="button"
              data-testid="map-layers-toggle"
              :aria-expanded="isLayersPanelOpen"
              :aria-controls="layersPanelId"
              class="focus-visible:ring-primary-400 text-surface-100 hover:bg-state-hover flex h-10 w-full shrink-0 items-center gap-2 px-3 text-left text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset"
              :class="{ 'border-line-subtle border-b': isLayersPanelOpen }"
              @click="isLayersPanelOpen = !isLayersPanelOpen"
            >
              <UIcon name="i-mdi-tune-variant" class="text-primary-300 size-4 shrink-0" />
              <span class="flex-1 whitespace-nowrap">{{ t('maps.panel.title') }}</span>
              <span
                v-if="hiddenLayerCount > 0"
                data-testid="map-layers-hidden-count"
                class="bg-surface-700 text-surface-200 rounded-full px-1.5 py-px text-[10px] leading-4 font-medium tabular-nums"
              >
                {{ t('maps.layers.hidden_count', { count: hiddenLayerCount }) }}
              </span>
              <UIcon :name="layersToggleIcon" class="text-surface-300 size-4 shrink-0" />
            </button>
            <MapControlPanel
              v-if="isLayersPanelOpen"
              :id="layersPanelId"
              v-model:tab="panelTab"
              v-model:current-floor-only="currentFloorOnly"
              v-model:always-show-names="alwaysShowNames"
              v-model:tooltip-density="mapTooltipDensity"
              v-model:zone-opacity="mapZoneOpacity"
              v-model:zoom-speed="mapZoomSpeed"
              v-model:pan-speed="mapPanSpeed"
              v-model:input-preferences="mapInput"
              :has-multiple-floors="hasMultipleFloors"
              class="min-h-0 flex-1"
              :groups="layerGroups"
              :boss-spawns="props.map.bossSpawns"
              :color-mode="preferencesStore.getMapObjectiveColorMode"
              :category-colors="categoryColors"
              :objective-kind-colors="objectiveKindColors"
              :objective-kinds="objectiveKinds"
              :basemap="basemap"
              @locate-story="locateStory"
              @toggle="toggleLayer"
              @toggle-group="toggleLayerGroup"
              @show-all="showAllLayers"
              @select-basemap="setSatellitePreferred"
            />
          </div>
        </div>
      </div>
      <div
        v-if="isLoading"
        class="bg-surface-900/50 absolute inset-0 z-1001 flex items-center justify-center"
      >
        <UIcon name="i-mdi-loading" class="text-surface-200 h-8 w-8 animate-spin" />
      </div>
      <div
        class="relative"
        :class="{ 'min-h-0 flex-1': props.fill, 'map-names-visible': showAllNames }"
        :style="pinScaleStyle"
        data-testid="map-viewport"
      >
        <div
          ref="mapContainer"
          data-testid="map-canvas"
          class="bg-surface-900 w-full scroll-mt-18 scroll-mb-4 rounded ring-1 ring-white/10 ring-inset"
          :class="{ 'h-full': props.fill, 'h-100 sm:h-125 lg:h-150': !props.fill }"
          :style="mapHeightStyle"
          @wheel.passive="onMapHintWheel"
        />
        <div
          class="pointer-events-none absolute bottom-2 left-2 z-650 flex flex-col items-start gap-1"
          :class="{
            'max-w-[calc(100%-22rem)]': panelCoversMap,
            'max-w-[calc(100%-4rem)]': !panelCoversMap,
          }"
        >
          <MapCursorCoordinates
            :map="mapInstance"
            :crosshair-shown="showKeyboardCursor"
            :keyboard-activity="keyboardCursorActivity"
            :has-keyboard-focus="isMapKeyboardActive"
            :map-name="props.map.name"
            :floor="coordinatesFloor"
          />
          <p
            v-if="extractSource"
            data-testid="map-extract-source"
            class="text-surface-300 pointer-events-auto rounded bg-black/70 px-1.5 py-0.5 text-[10px] leading-snug"
            :title="extractSource.detail"
          >
            {{ extractSource.label }} · {{ t('maps.extract_requirements.raid_notice') }}
          </p>
          <a
            v-if="artworkCredit"
            :href="artworkCredit.url"
            target="_blank"
            rel="noopener noreferrer"
            class="text-surface-300 pointer-events-auto rounded bg-black/70 px-1.5 py-0.5 text-[10px] leading-snug underline-offset-2 hover:underline"
          >
            {{ t('maps.basemap_credit', { name: artworkCredit.name }) }}
          </a>
        </div>
        <div
          v-if="showKeyboardCursor"
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 z-1000"
        >
          <div
            class="border-surface-50/80 bg-surface-950/40 ring-surface-950/80 absolute top-1/2 left-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border ring-1"
          >
            <div
              class="bg-surface-50 absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
            />
          </div>
        </div>
        <div
          class="bg-surface-850/95 border-line absolute bottom-2 z-1000 flex flex-col overflow-hidden rounded-md border shadow-lg"
          :class="{ 'right-84': panelCoversMap, 'right-2': !panelCoversMap }"
        >
          <AppTooltip :text="t('maps.tooltips.zoom_in')" :kbds="['E']">
            <button
              type="button"
              data-testid="map-zoom-in"
              :disabled="!canZoomIn"
              :aria-label="t('maps.tooltips.zoom_in')"
              class="focus-visible:ring-primary-400 text-surface-200 hover:text-surface-50 focus-visible:ring-offset-surface-850 disabled:hover:text-surface-200 hover:bg-state-hover flex h-9 w-9 items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
              @click="zoomMapIn"
            >
              <UIcon name="i-mdi-plus" class="h-4.5 w-4.5" />
            </button>
          </AppTooltip>
          <AppTooltip :text="t('maps.tooltips.zoom_out')" :kbds="['Q']">
            <button
              type="button"
              data-testid="map-zoom-out"
              :disabled="!canZoomOut"
              :aria-label="t('maps.tooltips.zoom_out')"
              class="focus-visible:ring-primary-400 text-surface-200 hover:text-surface-50 focus-visible:ring-offset-surface-850 disabled:hover:text-surface-200 hover:bg-state-hover flex h-9 w-9 items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
              @click="zoomMapOut"
            >
              <UIcon name="i-mdi-minus" class="h-4.5 w-4.5" />
            </button>
          </AppTooltip>
          <div class="mx-1 h-px bg-white/10" />
          <AppTooltip :text="t('maps.tooltips.reset_view')" :kbds="['R']">
            <button
              type="button"
              data-testid="map-reset-view"
              :aria-label="t('maps.tooltips.reset_view')"
              class="focus-visible:ring-primary-400 text-surface-200 hover:text-surface-50 focus-visible:ring-offset-surface-850 hover:bg-state-hover flex h-9 w-9 items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
              @click="resetMapView"
            >
              <UIcon name="i-mdi-restore" class="h-4.5 w-4.5" />
            </button>
          </AppTooltip>
          <template v-if="props.showFullscreenToggle">
            <div class="mx-1 h-px bg-white/10" />
            <AppTooltip :text="fullscreenToggleLabel">
              <button
                type="button"
                data-testid="map-fullscreen-toggle"
                :aria-label="fullscreenToggleLabel"
                class="focus-visible:ring-primary-400 text-surface-200 hover:text-surface-50 focus-visible:ring-offset-surface-850 hover:bg-state-hover flex h-9 w-9 items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                @click="emit('toggle-fullscreen')"
              >
                <UIcon :name="fullscreenToggleIcon" class="h-4.5 w-4.5" />
              </button>
            </AppTooltip>
          </template>
        </div>
        <p
          v-if="showScrollHint"
          role="status"
          data-testid="map-scroll-hint"
          class="bg-surface-850/95 border-line text-surface-100 pointer-events-none absolute inset-x-3 bottom-12 z-1001 mx-auto w-fit rounded-md border px-3 py-2 text-center text-xs font-medium shadow-lg"
        >
          {{ scrollHintText }}
        </p>
      </div>
    </template>
  </div>
</template>
<script setup lang="ts">
  import 'leaflet/dist/leaflet.css';
  import { useElementSize, useStorage } from '@vueuse/core';
  import { createApp, render } from 'vue';
  import {
    focusedElementWithin,
    type PanZoomDirections,
    useKeyboardPanZoom,
  } from '@/composables/useKeyboardPanZoom';
  import { type MapViewState, useLeafletMap, withoutZoomSnap } from '@/composables/useLeafletMap';
  import {
    mapObjectiveCategory,
    type MapObjectiveCategory,
  } from '@/composables/useMapObjectiveMarks';
  import { useSkillCalculation } from '@/composables/useSkillCalculation';
  import { useOptionalAppTeamMapPositions } from '@/features/maps/composables/useAppTeamMapPositions';
  import { useExtractRuleData } from '@/features/maps/composables/useExtractRuleData';
  import {
    MAP_BUTTON_ACTIVE_CLASS,
    MAP_BUTTON_INACTIVE_CLASS,
    useLeafletMapControls,
  } from '@/features/maps/composables/useLeafletMapControls';
  import { useMapLandmarks } from '@/features/maps/composables/useMapLandmarks';
  import { useRaidPositionMarker } from '@/features/maps/composables/useRaidPositionMarker';
  import { useTacticalMapLayers } from '@/features/maps/composables/useTacticalMapLayers';
  import { useTeamPositionLabels } from '@/features/maps/composables/useTeamPositionLabels';
  import { useTeamPositionMarkers } from '@/features/maps/composables/useTeamPositionMarkers';
  import LeafletObjectiveStack from '@/features/maps/LeafletObjectiveStack.vue';
  import LeafletObjectiveTooltip from '@/features/maps/LeafletObjectiveTooltip.vue';
  import MapBossSpawnDetails from '@/features/maps/MapBossSpawnDetails.vue';
  import MapControlPanel, { type MapPanelTab } from '@/features/maps/MapControlPanel.vue';
  import MapCursorCoordinates from '@/features/maps/MapCursorCoordinates.vue';
  import MapFloorControl from '@/features/maps/MapFloorControl.vue';
  import MapHelpContent from '@/features/maps/MapHelpContent.vue';
  import MapRaidPositionControl from '@/features/maps/MapRaidPositionControl.vue';
  import MapTeamPositionsControl from '@/features/maps/MapTeamPositionsControl.vue';
  import { storyGlyph, storySpawnAt } from '@/features/maps/storyLayer';
  import StoryMapPopup from '@/features/maps/StoryMapPopup.vue';
  import {
    appendExtractRequirementTags,
    createExtractDetails,
    describeExtractSource,
    getExtractDataSource,
    getExtractRequirements,
    type ExtractRequirements,
  } from '@/features/maps/utils/extractRequirements';
  import {
    createElevationIndicator,
    getMapFloorDelta,
    getPositionFloor,
    type MapElevation,
  } from '@/features/maps/utils/mapElevation';
  import {
    DEFAULT_MAP_INPUT,
    isPlainMapWheel,
    normalizeMapInput,
    type MapInputPreferences,
  } from '@/features/maps/utils/mapInput';
  import { applyMapKeyboardFrame } from '@/features/maps/utils/mapKeyboardPanZoom';
  import {
    buildMapLayerGroups,
    countHiddenLayers,
    getLayerGroupToggleTargets,
    standardLayerGroups,
    type MapLayerGroup,
    type MapLayerItem,
  } from '@/features/maps/utils/mapLayerGroups';
  import {
    objectiveAreas,
    objectivePieces,
    zoneCenterX,
    zoneRings,
  } from '@/features/maps/utils/mapZoneUnion';
  import {
    createMapPinElement,
    dimOffFloorPin,
    getExtractGlyphKind,
    extractLabelSize,
    spaceExtractPin,
    MAP_MARKER_GLYPH_COLOR_KEYS,
    MAP_PIN_ICON_CLASS,
    type MapMarkerGlyphKind,
  } from '@/features/maps/utils/markerGlyphs';
  import {
    getMarksHash,
    type MapMark,
    type MapMarkLocation,
  } from '@/features/maps/utils/marksHash';
  import {
    createObjectiveGlyphElement,
    getObjectiveGlyphKind,
    OBJECTIVE_CHIP_SIZE,
    type MapObjectiveGlyphKind,
  } from '@/features/maps/utils/objectiveGlyphs';
  import {
    findObjectiveHitStackAtPoint,
    projectObjectiveHitShape,
    type ObjectiveHitShape,
  } from '@/features/maps/utils/objectiveHitTest';
  import {
    createObjectiveStackButton,
    focusStackWhenPopupAttached as scheduleStackFocus,
    getSeparatingZoom,
    groupObjectiveChips,
    restoreMapFocusAfterPopupClose,
    selectStackedObjective,
    uniqueStackEntries,
    type ObjectivePopupControl,
    type ObjectiveStackEntry,
  } from '@/features/maps/utils/objectiveStack';
  import { zoneOutlineStyle, zoneScreenSize } from '@/features/maps/utils/objectiveZoneOutline';
  import { groupSpawnLocations } from '@/features/maps/utils/spawnLocations';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { isWebUrl } from '@/utils/externalUrl';
  import { useLocaleNumberFormatter } from '@/utils/formatters';
  import { logger } from '@/utils/logger';
  import { gameToLatLng, isValidMapSvgConfig, isValidMapTileConfig } from '@/utils/mapCoordinates';
  import { getBossPins, type BossPin } from '@/utils/maps/bossSpawnLocations';
  import { isSavedMapLayerKey } from '@/utils/maps/mapLayerVisibility';
  import { getObjectiveTypeColors, MAP_OBJECTIVE_PALETTES } from '@/utils/maps/objectiveColors';
  import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
  import type { TarkovMap } from '@/types/tarkov';
  import type { MapTaskVisibilityActions } from '@/utils/maps/mapTaskVisibility';
  import type L from 'leaflet';
  const MAP_HELP_SEEN_KEY = 'mapHelpSeen';
  const MAP_HELP_SEEN_EVENT = 'map-help-seen';
  const mapHelpSeen = ref(false);
  const onMapHelpSeenElsewhere = () => {
    mapHelpSeen.value = true;
  };
  onMounted(() => {
    try {
      mapHelpSeen.value = window.localStorage.getItem(MAP_HELP_SEEN_KEY) === 'true';
    } catch (error) {
      logger.warn('[LeafletMap] Failed to read map help flag:', error);
    }
    window.addEventListener(MAP_HELP_SEEN_EVENT, onMapHelpSeenElsewhere);
  });
  const markMapHelpSeen = () => {
    if (mapHelpSeen.value) return;
    mapHelpSeen.value = true;
    try {
      window.localStorage.setItem(MAP_HELP_SEEN_KEY, 'true');
    } catch (error) {
      logger.warn('[LeafletMap] Failed to persist map help seen flag:', error);
    }
    window.dispatchEvent(new CustomEvent(MAP_HELP_SEEN_EVENT));
  };
  interface Props {
    map: TarkovMap;
    marks?: MapMark[];
    showExtracts?: boolean;
    showPmcExtracts?: boolean;
    showScavExtracts?: boolean;
    showExtractToggle?: boolean;
    showPmcSpawns?: boolean;
    showSpawnToggle?: boolean;
    showLegend?: boolean;
    showFullscreenToggle?: boolean;
    isFullscreen?: boolean;
    fill?: boolean;
    height?: number;
    initialView?: MapViewState | null;
    initialFloor?: string;
    taskVisibilityActions?: MapTaskVisibilityActions | null;
    raidPosition?: RaidPositionSession;
    canCleanupScreenshots?: boolean;
    /** Quest whose markers stand out while the rest fade (#920); null highlights none. */
    highlightedTaskId?: string | null;
  }
  const props = withDefaults(defineProps<Props>(), {
    marks: () => [],
    showExtracts: true,
    // Explicit undefined keeps Vue from casting absent booleans to false, so these fall back to
    // showExtracts / the spawn default instead of hiding extracts on first load.
    showPmcExtracts: undefined,
    showScavExtracts: undefined,
    showPmcSpawns: undefined,
    showExtractToggle: true,
    showSpawnToggle: true,
    showLegend: true,
    showFullscreenToggle: false,
    isFullscreen: false,
    fill: false,
    height: undefined,
    initialView: null,
    initialFloor: undefined,
    taskVisibilityActions: null,
    raidPosition: undefined,
    canCleanupScreenshots: false,
    highlightedTaskId: null,
  });
  const emit = defineEmits<{
    'toggle-fullscreen': [];
    /** The quest of the objective under the pointer, or null when the pointer leaves it. */
    'objective-hover': [taskId: string | null];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const formatNumber = useLocaleNumberFormatter();
  const router = useRouter();
  const metadataStore = useMetadataStore();
  const preferencesStore = usePreferencesStore();
  const currentGameMode = computed(() => metadataStore.currentGameMode ?? 'pvp');
  const mapSurfaceRef = ref<HTMLElement | null>(null);
  const showKeyboardCursor = ref(false);
  /** Counts keyboard map actions; the coordinate readout follows the crosshair after each one. */
  const keyboardCursorActivity = ref(0);
  const showKeyboardCrosshair = () => {
    showKeyboardCursor.value = true;
    keyboardCursorActivity.value += 1;
  };
  const fullscreenToggleLabel = computed(() =>
    props.isFullscreen ? t('maps.tooltips.exit_fullscreen') : t('maps.tooltips.open_fullscreen')
  );
  const fullscreenToggleIcon = computed(() =>
    props.isFullscreen ? 'i-mdi-fullscreen-exit' : 'i-mdi-fullscreen'
  );
  const mapHeightStyle = computed(() => {
    if (props.fill) return undefined;
    if (typeof props.height !== 'number' || Number.isNaN(props.height)) return undefined;
    return { height: `${props.height}px` };
  });
  const isMapUnavailable = computed(() => {
    return props.map?.unavailable === true;
  });
  const unavailableMapName = computed(() => props.map?.name || t('maps.placeholder'));
  const mapShowSelfObjectives = computed({
    get: () => preferencesStore.getMapShowSelfObjectives,
    set: (value: boolean) => preferencesStore.setMapShowSelfObjectives(value),
  });
  const mapShowPinnedObjectives = computed({
    get: () => preferencesStore.getMapShowPinnedObjectives,
    set: (value: boolean) => preferencesStore.setMapShowPinnedObjectives(value),
  });
  const mapShowTeamObjectives = computed({
    get: () => preferencesStore.getMapShowTeamObjectives,
    set: (value: boolean) => preferencesStore.setMapShowTeamObjectives(value),
  });
  const mapContainer = ref<HTMLElement | null>(null);
  const savedMapInput = useStorage<MapInputPreferences>('map_input_preferences', {
    ...DEFAULT_MAP_INPUT,
  });
  const mapInput = computed({
    get: () => normalizeMapInput(savedMapInput.value),
    set: (value: MapInputPreferences) => {
      savedMapInput.value = normalizeMapInput(value);
    },
  });
  const scrollHintSeen = useStorage('map_scroll_hint_seen', false);
  /** Drawn map or satellite imagery; one remembered choice for every map that has imagery. */
  const basemapStyle = useStorage<'drawn' | 'satellite'>('map_basemap_style', 'drawn');
  const prefersSatellite = computed({
    get: () => basemapStyle.value === 'satellite',
    set: (satellite: boolean) => {
      basemapStyle.value = satellite ? 'satellite' : 'drawn';
    },
  });
  const {
    mapInstance,
    leaflet,
    selectedFloor,
    floors,
    hasMultipleFloors,
    isLoading,
    satelliteSupported,
    satelliteAvailable,
    satelliteToggleDisabled,
    satelliteLoadFailed,
    artworkAttribution,
    setSatellitePreferred,
    objectiveLayer,
    extractLayer,
    spawnLayer,
    transitLayer,
    bossLayer,
    tacticalLayer,
    setFloor,
    refreshView,
    getFitZoom,
    clearMarkers,
  } = useLeafletMap({
    containerRef: mapContainer,
    map: toRef(props, 'map'),
    initialView: props.initialView ?? null,
    initialFloor: props.initialFloor,
    prefersSatellite,
    inputPreferences: mapInput,
  });
  const basemap = computed(() =>
    satelliteSupported.value
      ? {
          prefersSatellite: prefersSatellite.value,
          available: satelliteAvailable.value,
          busy: satelliteToggleDisabled.value,
          failed: satelliteLoadFailed.value,
        }
      : null
  );
  /** The basemap artist credit, linked only when its address is a web URL. */
  const artworkCredit = computed(() => {
    const attribution = artworkAttribution.value;
    return attribution && isWebUrl(attribution.url) ? attribution : null;
  });
  const elevationLabel = (delta: number) =>
    t(delta > 0 ? 'maps.elevation.above' : 'maps.elevation.below', { count: Math.abs(delta) });
  useRaidPositionMarker({
    session: () => props.raidPosition,
    canCleanupScreenshots: () => props.canCleanupScreenshots,
    map: () => props.map,
    instance: mapInstance,
    leaflet,
    loading: isLoading,
    floor: selectedFloor,
    setFloor,
    positionLabel: () => t('maps.raid_position.marker'),
    playerLabel: () => t('maps.raid_position.you'),
    elevationLabel,
  });
  const teamPositions = useOptionalAppTeamMapPositions();
  useTeamPositionMarkers({
    session: teamPositions,
    map: () => props.map,
    instance: mapInstance,
    leaflet,
    floor: selectedFloor,
    elevationLabel,
    ...useTeamPositionLabels(),
  });
  const floorGroups = computed(() => props.map.tile?.floorGroups);
  /** The floor named in copied coordinates, written as the floor panel shows it. */
  const coordinatesFloor = computed(() => selectedFloor.value.replace(/_/g, ' ') || null);
  /** Objective chips are raised 26 px coins; the invisible dot under each one takes input. */
  const OBJECTIVE_DOT_RADIUS = OBJECTIVE_CHIP_SIZE / 2;
  /** Hit-test dots are invisible: the chip above them is the visible marker. */
  const OBJECTIVE_HIT_DOT_STYLE = { opacity: 0, fillOpacity: 0 } as const;
  /** Content width of objective popups (`w-80`); Leaflet's limit must not cut it off. */
  const OBJECTIVE_POPUP_WIDTH = 320;
  /** Glyphs sit above objective dots and below extract pins; pointer input reaches the dots. */
  const OBJECTIVE_GLYPH_PANE = 'objectiveGlyphs';
  const MARKER_SVG_LOAD_DELAY_MS = 500;
  const {
    hasTransits,
    mapTransits,
    showTransits,
    showLandmarks,
    showBossSpawns,
    showHazards,
    showSwitches,
    showLocks,
    hasCoopExtracts,
    hasPmcExtracts,
    hasPmcSpawns,
    hasScavExtracts,
    hasSharedExtracts,
    hasUnknownFactionExtracts,
    mapColors,
    mapExtracts,
    mapPanSpeed,
    mapPmcSpawns,
    mapTooltipDensity,
    mapZoneOpacity,
    mapZoomSpeed,
    showPmcExtracts,
    showPmcSpawns,
    showScavExtracts,
    showSharedExtracts,
    showCoopExtracts,
  } = useLeafletMapControls({
    map: toRef(props, 'map'),
    preferencesStore,
    showExtracts: props.showExtracts,
    showPmcExtracts: props.showPmcExtracts,
    showPmcSpawns: props.showPmcSpawns,
    showScavExtracts: props.showScavExtracts,
    gameMode: currentGameMode,
  });
  const mapHelpOpen = ref(false);
  const helpTrigger = ref<HTMLElement | null>(null);
  const helpToggleClass = computed(() =>
    mapHelpOpen.value
      ? MAP_BUTTON_ACTIVE_CLASS
      : 'text-surface-300 hover:text-surface-100 hover:bg-state-hover border-transparent'
  );
  let helpOpenedByUser = false;
  /** Return focus to the Help button after the user closes the popover they opened. */
  const onHelpOpenChange = (isOpen: boolean) => {
    if (isOpen) {
      helpOpenedByUser = true;
      return;
    }
    if (!helpOpenedByUser) return;
    helpOpenedByUser = false;
    nextTick(() => helpTrigger.value?.focus());
  };
  watch(mapHelpOpen, (isOpen) => {
    if (!isOpen) return;
    markMapHelpSeen();
  });
  const layersPanelId = `map-layers-${useId()}`;
  const panelTab = useStorage<MapPanelTab>('map_panel_tab', 'layers');
  const hasRenderConfig = computed(
    () => isValidMapSvgConfig(props.map.svg) || isValidMapTileConfig(props.map.tile)
  );
  const hasLandmarks = useMapLandmarks(
    mapInstance,
    toRef(props, 'map'),
    selectedFloor,
    showLandmarks
  );
  const bossPins = computed(() =>
    showBossSpawns.value && hasRenderConfig.value ? getBossPins(props.map) : []
  );
  const LOCATION_POPUP_CLASS =
    '[&_.leaflet-popup-content-wrapper]:border [&_.leaflet-popup-content-wrapper]:border-line';
  const objectiveVisibility: Record<MapObjectiveCategory, Ref<boolean>> = {
    self: mapShowSelfObjectives,
    pinned: mapShowPinnedObjectives,
    team: mapShowTeamObjectives,
  };
  const currentFloorOnly = useStorage('map_current_floor_only', false);
  // Rebuild on floor changes even with filtering off so arrows and fades stay current.
  const floorFilter = computed(() => {
    const floor = selectedFloor.value;
    const enabled = currentFloorOnly.value && hasMultipleFloors.value;
    return (elevation: MapElevation) =>
      !enabled || getMapFloorDelta(props.map, floor, elevation) === 0;
  });
  const { available: tacticalAvailable } = useTacticalMapLayers({
    map: () => props.map,
    drawable: () => hasRenderConfig.value,
    instance: mapInstance,
    leaflet,
    layer: tacticalLayer,
    floorFilter,
    visible: { hazards: showHazards, switches: showSwitches, locks: showLocks },
    visibleMarks: () => props.marks.filter(isObjectiveMarkVisible).filter(hasVisibleLocation),
    neededColor: () => mapColors.value.SELF_OBJECTIVE,
    popupClass: LOCATION_POPUP_CLASS,
    fitPopup: fitLocationPopup,
    markElevation: addPinElevation,
    floorHint: (elevation) => elevationIndicator(elevation)?.getAttribute('aria-label') ?? null,
    t,
  });
  function visiblePoint(location: MapMarkLocation) {
    if (location.map.id !== props.map.id) return;
    const position = location.positions?.[0];
    if (position && floorFilter.value({ position })) return position;
  }
  function hasVisibleLocation(mark: MapMark): boolean {
    if (mark.possibleLocations?.some(visiblePoint)) return true;
    return objectivePieces(props.map, mark.zones).some(({ elevation }) =>
      floorFilter.value(elevation)
    );
  }
  function isObjectiveMarkVisible(mark: MapMark): boolean {
    return objectiveVisibility[mapObjectiveCategory(mark.pinned === true, mark.users ?? [])].value;
  }
  const appContext = getCurrentInstance()!.appContext;
  const layerGroups = computed(() =>
    buildMapLayerGroups({
      t,
      colors: mapColors.value,
      objectiveColorMode: preferencesStore.getMapObjectiveColorMode,
      objectives: objectiveVisibility,
      extracts: {
        pmc: showPmcExtracts,
        scav: showScavExtracts,
        shared: showSharedExtracts,
        coop: showCoopExtracts,
      },
      transit: showTransits,
      spawns: showPmcSpawns,
      bosses: showBossSpawns,
      landmarks: showLandmarks,
      hazards: showHazards,
      switches: showSwitches,
      locks: showLocks,
      available: {
        pmc: props.showExtractToggle && hasPmcExtracts.value,
        scav: props.showExtractToggle && hasScavExtracts.value,
        shared:
          props.showExtractToggle && (hasSharedExtracts.value || hasUnknownFactionExtracts.value),
        unknownFaction: hasUnknownFactionExtracts.value,
        coop: props.showExtractToggle && hasCoopExtracts.value,
        transit: hasTransits.value,
        spawns: props.showSpawnToggle && hasPmcSpawns.value,
        bosses: Boolean(props.map.bossSpawns?.length),
        landmarks: hasLandmarks.value,
        ...tacticalAvailable.value,
      },
    })
  );
  const hiddenLayerCount = computed(() => countHiddenLayers(layerGroups.value));
  /** The Legend tab lists the category colors while chips are colored by category. */
  const categoryColors = computed(() => [
    { key: 'self', label: t('maps.legend.regular'), color: mapColors.value.SELF_OBJECTIVE },
    { key: 'pinned', label: t('maps.legend.pinned'), color: mapColors.value.PINNED_OBJECTIVE },
    { key: 'team', label: t('common.team'), color: mapColors.value.TEAM_OBJECTIVE },
  ]);
  /** Objective icons the map can draw, so the Legend tab skips types this map never shows. */
  const objectiveKinds = computed(
    () => new Set(props.marks.map((mark) => getObjectiveGlyphKind(mark.type)))
  );
  /** The Objective icons key shows type colors only while chips are colored by type. */
  const objectiveKindColors = computed(() =>
    preferencesStore.getMapObjectiveColorMode === 'type'
      ? getObjectiveTypeColors(MAP_OBJECTIVE_PALETTES[preferencesStore.getMapObjectivePalette])
      : null
  );
  const extractRuleData = useExtractRuleData();
  const { getSkillMetadata } = useSkillCalculation();
  /** Which extract glyph categories are drawn; markers and the source line share this rule. */
  const extractVisibility = computed<Record<ReturnType<typeof getExtractGlyphKind>, boolean>>(
    () => ({
      pmc: showPmcExtracts.value,
      scav: showScavExtracts.value,
      shared: showSharedExtracts.value,
      coop: showCoopExtracts.value,
      // Extracts without a known faction follow the Shared row, the closest legend entry.
      extract: showSharedExtracts.value,
    })
  );
  const anyExtractsVisible = computed(() =>
    mapExtracts.value.some(
      (extract) =>
        Boolean(extract.position) &&
        extractVisibility.value[getExtractGlyphKind(extract, currentGameMode.value)]
    )
  );
  /** One map-level line names the requirement data source and that it is not live status. */
  const extractSource = computed(() => {
    const source = getExtractDataSource(
      props.map.id,
      metadataStore.currentGameMode ?? 'pvp',
      extractRuleData.value
    );
    if (!source || !anyExtractsVisible.value) return null;
    return describeExtractSource(source, t);
  });
  /** Extract, transit and spawn rows remember the user's choice across visits. */
  const rememberLayer = (item: MapLayerItem) => {
    if (isSavedMapLayerKey(item.key))
      preferencesStore.setMapLayerVisible(item.key, item.visible.value);
  };
  const toggleLayer = (item: MapLayerItem) => {
    item.visible.value = !item.visible.value;
    rememberLayer(item);
  };
  const showAllLayers = () => {
    standardLayerGroups(layerGroups.value).forEach((group) => group.items.forEach(showLayer));
  };
  /** A group checkbox shows the group's hidden rows, or hides every row once all are shown. */
  const toggleLayerGroup = (group: MapLayerGroup) => {
    getLayerGroupToggleTargets(group).forEach(toggleLayer);
  };
  const showLayer = (item: MapLayerItem) => {
    // Every row is saved, including ones already visible by default, so a later default change
    // cannot hide what the user chose to show.
    if (!item.visible.value) item.visible.value = true;
    rememberLayer(item);
  };
  // The panel covers part of the map, so it opens by default only where the map stays mostly
  // visible beside it. An explicit open/close choice is remembered.
  const { width: mapSurfaceWidth } = useElementSize(mapSurfaceRef);
  const layersPanelPreference = useStorage<boolean | null>(
    'map_layers_panel_open',
    null,
    undefined,
    {
      serializer: {
        read: (raw: string) => (raw === 'true' ? true : raw === 'false' ? false : null),
        write: (value: boolean | null) => (value === null ? '' : String(value)),
      },
    }
  );
  const LAYERS_PANEL_MIN_WIDTH = 768;
  const isLayersPanelOpen = computed({
    get: () => layersPanelPreference.value ?? mapSurfaceWidth.value >= LAYERS_PANEL_MIN_WIDTH,
    set: (open: boolean) => {
      layersPanelPreference.value = open;
    },
  });
  const layersToggleIcon = computed(() =>
    isLayersPanelOpen.value ? 'i-mdi-chevron-up' : 'i-mdi-chevron-down'
  );
  /** The 30rem container width where the panel sits over the map instead of above it. */
  const PANEL_OVERLAY_MIN_WIDTH = 480;
  const panelCoversMap = computed(
    () =>
      isLayersPanelOpen.value &&
      layerGroups.value.length > 0 &&
      mapSurfaceWidth.value >= PANEL_OVERLAY_MIN_WIDTH
  );
  const currentMapZoom = ref(0);
  const canZoomIn = computed(() => {
    const instance = mapInstance.value;
    if (!instance) return false;
    return currentMapZoom.value < instance.getMaxZoom();
  });
  const canZoomOut = computed(() => {
    const instance = mapInstance.value;
    if (!instance) return false;
    return currentMapZoom.value > instance.getMinZoom();
  });
  const updateCurrentMapZoom = () => {
    currentMapZoom.value = mapInstance.value?.getZoom() ?? 0;
    fitZoom.value = getFitZoom();
    // Resize can refit the whole map after the Leaflet resize event and override popup auto-pan.
    void nextTick(() => {
      // Objective stacks recalculate extract popup anchors later in the zoomend event.
      refitLocationPopups(extractLayer.value);
      refitLocationPopups(bossLayer.value);
      refitLocationPopups(tacticalLayer.value);
    });
  };
  function refitLocationPopups(group: L.LayerGroup | null): void {
    group?.eachLayer?.((layer) => {
      const popup = (layer as L.Marker).getPopup?.();
      if (popup) fitLocationPopup(popup);
    });
  }
  // Names appear for every pin once the user zooms in past the whole-map view, where there is room
  // for them; hover and tap show a single name at any zoom.
  const NAMES_ZOOM_DELTA = 1;
  const fitZoom = ref<number | null>(null);
  // Grow pins over the first two zoom levels relative to each map's fitted view.
  const pinScaleStyle = computed(() => {
    const delta = currentMapZoom.value - (fitZoom.value ?? currentMapZoom.value);
    const growth = Math.min(2, Math.max(0, delta)) * 7.5;
    return {
      '--map-extract-scale': (68 + growth) / 100,
      '--map-pin-scale': (80 + growth) / 100,
      '--map-lock-scale': (65 + growth) / 100,
    };
  });
  const alwaysShowNames = useStorage<boolean>('map_always_show_names', false);
  const showAllNames = computed(
    () =>
      alwaysShowNames.value ||
      (fitZoom.value !== null && currentMapZoom.value >= fitZoom.value + NAMES_ZOOM_DELTA)
  );
  const zoomMapBy = (direction: 1 | -1) => {
    const instance = mapInstance.value;
    if (!instance) return;
    withoutZoomSnap(instance, () => {
      if (direction > 0) {
        instance.zoomIn();
        return;
      }
      instance.zoomOut();
    });
  };
  const zoomMapIn = () => {
    zoomMapBy(1);
  };
  const zoomMapOut = () => {
    zoomMapBy(-1);
  };
  const resetMapView = () => {
    refreshView();
  };
  const SCROLL_HINT_MS = 2200;
  const showScrollHint = ref(false);
  const canShowScrollHint = computed(() => {
    const { scrollHint, wheelZoom } = mapInput.value;
    if (wheelZoom === 'scroll' || wheelZoom === 'off') return false;
    return scrollHint === 'always' || (scrollHint === 'once' && !scrollHintSeen.value);
  });
  const scrollHintText = computed(() => {
    const { wheelZoom, wheelFloor } = mapInput.value;
    if (wheelZoom === 'shift') {
      return hasMultipleFloors.value && wheelFloor === 'ctrl'
        ? t('maps.hint.scroll_multi_floor')
        : t('maps.hint.scroll');
    }
    return t('maps.controls.scroll_tip', { shortcut: t(`maps.controls.binding.${wheelZoom}`) });
  });
  let scrollHintTimer: ReturnType<typeof setTimeout> | undefined;
  const hideScrollHint = () => {
    clearTimeout(scrollHintTimer);
    showScrollHint.value = false;
  };
  const onMapHintWheel = (event: WheelEvent) => {
    if (!isPlainMapWheel(event)) return hideScrollHint();
    if (event.deltaY === 0 || !canShowScrollHint.value) return;
    showScrollHint.value = true;
    scrollHintSeen.value = true;
    clearTimeout(scrollHintTimer);
    scrollHintTimer = setTimeout(hideScrollHint, SCROLL_HINT_MS);
  };
  watch(mapInput, hideScrollHint);
  let keyboardCursorHoverTarget: Element | null = null;
  const isMapKeyboardActive = (): boolean => {
    if (!mapInstance.value) return false;
    const focusedElement = focusedElementWithin(mapSurfaceRef.value);
    // Keys pressed in the floor picker, toolbars or Map options panel belong to those controls.
    return focusedElement !== null && !focusedElement.closest('[data-map-controls]');
  };
  const getMapCenterTarget = (): {
    clientX: number;
    clientY: number;
    target: Element;
  } | null => {
    const instance = mapInstance.value;
    if (!instance) return null;
    const container = instance.getContainer();
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const clientX = rect.left + rect.width / 2;
    const clientY = rect.top + rect.height / 2;
    const eventTarget = document.elementFromPoint(clientX, clientY);
    const target =
      eventTarget instanceof Element && container.contains(eventTarget) ? eventTarget : container;
    return { clientX, clientY, target };
  };
  const dispatchCenterMouseEvent = (
    type: string,
    target: Element,
    clientX: number,
    clientY: number,
    buttons = 0,
    detail = 0
  ) => {
    target.dispatchEvent(
      new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        buttons,
        clientX,
        clientY,
        detail,
        view: window,
      })
    );
  };
  const clearKeyboardCursorHover = () => {
    if (!keyboardCursorHoverTarget) return;
    const centerTarget = getMapCenterTarget();
    if (centerTarget) {
      dispatchCenterMouseEvent(
        'mouseout',
        keyboardCursorHoverTarget,
        centerTarget.clientX,
        centerTarget.clientY
      );
      dispatchCenterMouseEvent(
        'mouseleave',
        keyboardCursorHoverTarget,
        centerTarget.clientX,
        centerTarget.clientY
      );
    }
    keyboardCursorHoverTarget = null;
  };
  const syncKeyboardCursorHover = () => {
    if (!showKeyboardCursor.value) {
      clearKeyboardCursorHover();
      return;
    }
    const centerTarget = getMapCenterTarget();
    if (!centerTarget) return;
    const { clientX, clientY, target } = centerTarget;
    if (keyboardCursorHoverTarget !== target) {
      if (keyboardCursorHoverTarget) {
        dispatchCenterMouseEvent('mouseout', keyboardCursorHoverTarget, clientX, clientY);
        dispatchCenterMouseEvent('mouseleave', keyboardCursorHoverTarget, clientX, clientY);
      }
      dispatchCenterMouseEvent('mouseover', target, clientX, clientY);
      dispatchCenterMouseEvent('mouseenter', target, clientX, clientY);
      keyboardCursorHoverTarget = target;
    }
    dispatchCenterMouseEvent('mousemove', target, clientX, clientY);
  };
  const applyMapKeyboardStep = (elapsedMs: number, directions: PanZoomDirections) => {
    const instance = mapInstance.value;
    if (!instance) return;
    applyMapKeyboardFrame(instance, directions, {
      elapsedMs,
      panSpeed: mapPanSpeed.value,
      zoomSpeed: mapZoomSpeed.value,
    });
    syncKeyboardCursorHover();
  };
  const hideKeyboardCrosshair = () => {
    clearKeyboardCursorHover();
    showKeyboardCursor.value = false;
  };
  /** Shows the crosshair and hovers whatever sits under it, as a pointer there would. */
  const showKeyboardCrosshairHover = () => {
    showKeyboardCrosshair();
    syncKeyboardCursorHover();
  };
  const focusMapSurface = () => {
    hideKeyboardCrosshair();
    mapSurfaceRef.value?.focus({ preventScroll: true });
  };
  const triggerCenterMapClick = () => {
    const centerTarget = getMapCenterTarget();
    if (!centerTarget) return;
    const { clientX, clientY, target } = centerTarget;
    dispatchCenterMouseEvent('mousedown', target, clientX, clientY, 1);
    dispatchCenterMouseEvent('mouseup', target, clientX, clientY);
    dispatchCenterMouseEvent('click', target, clientX, clientY, 0, 1);
  };
  /** Resets the view, then hovers whatever lands under the crosshair once it has redrawn. */
  const refreshViewUnderCrosshair = () => {
    refreshView();
    window.requestAnimationFrame(syncKeyboardCursorHover);
  };
  // F clicks under the crosshair and R resets the view. Physical keys also count, so the map
  // responds on non-Latin keyboard layouts.
  const mapKeyboard = useKeyboardPanZoom({
    match: 'key-or-code',
    isActive: isMapKeyboardActive,
    step: applyMapKeyboardStep,
    shortcuts: [
      { letter: 'f', press: showKeyboardCrosshairHover, trigger: triggerCenterMapClick },
      { letter: 'r', press: showKeyboardCrosshair, trigger: refreshViewUnderCrosshair },
    ],
    onHold: showKeyboardCrosshairHover,
    onRelease: hideKeyboardCrosshair,
  });
  const baseZoomDelta = ref<number | null>(null);
  const baseZoomSnap = ref<number | null>(null);
  let svgReadyFallbackTimeout: ReturnType<typeof setTimeout> | null = null;
  let svgReadyListener: EventListener | null = null;
  let svgReadyElement: SVGElement | null = null;
  let svgReadyObserver: MutationObserver | null = null;
  const teardownSvgReadyWatcher = () => {
    if (svgReadyObserver) {
      svgReadyObserver.disconnect();
      svgReadyObserver = null;
    }
    if (svgReadyFallbackTimeout !== null) {
      clearTimeout(svgReadyFallbackTimeout);
      svgReadyFallbackTimeout = null;
    }
    if (svgReadyElement && svgReadyListener) {
      svgReadyElement.removeEventListener('load', svgReadyListener);
    }
    svgReadyElement = null;
    svgReadyListener = null;
  };
  const getMapSvgElement = (instance: L.Map): SVGElement | null => {
    const mapBackgroundSvg = instance.getPane('mapBackground')?.querySelector('svg');
    if (mapBackgroundSvg instanceof SVGElement) {
      return mapBackgroundSvg;
    }
    const markerLayerSvg = instance.getPane('overlayPane')?.querySelector('svg');
    if (markerLayerSvg instanceof SVGElement) {
      return markerLayerSvg;
    }
    const containerSvg = instance.getContainer().querySelector('svg');
    return containerSvg instanceof SVGElement ? containerSvg : null;
  };
  const isSvgReady = (svgElement: SVGElement | null): boolean => {
    if (!svgElement) return false;
    if (svgElement.childElementCount > 0) return true;
    return (
      !!svgElement.getAttribute('viewBox') ||
      (!!svgElement.getAttribute('width') && !!svgElement.getAttribute('height'))
    );
  };
  /** Counts marker draws on the finished map; 0 while it loads, when a redraw is still due. */
  const objectiveDraw = ref(0);
  let objectiveDrawCount = 0;
  let isArtworkSettled = false;
  const resetObjectiveDraw = () => {
    isArtworkSettled = false;
    objectiveDraw.value = 0;
  };
  /** A map switch first draws on the outgoing layers; only the finished map's draw counts. */
  const reportObjectiveDraw = () => {
    if (!isArtworkSettled || isLoading.value || !objectiveLayer.value) return;
    objectiveDrawCount += 1;
    objectiveDraw.value = objectiveDrawCount;
  };
  const waitForSvgAndUpdateMarkers = (instance: L.Map) => {
    teardownSvgReadyWatcher();
    const finalizeUpdate = () => {
      teardownSvgReadyWatcher();
      isArtworkSettled = true;
      updateMarkers();
    };
    if (!isValidMapSvgConfig(props.map.svg)) {
      finalizeUpdate();
      return;
    }
    const ensureSvgLoadListener = (svgElement: SVGElement | null) => {
      if (!svgElement || svgReadyElement === svgElement) return;
      if (svgReadyElement && svgReadyListener) {
        svgReadyElement.removeEventListener('load', svgReadyListener);
      }
      svgReadyElement = svgElement;
      svgReadyListener = () => finalizeUpdate();
      svgReadyElement.addEventListener('load', svgReadyListener, { once: true });
    };
    const tryUpdateMarkers = () => {
      const svgElement = getMapSvgElement(instance);
      ensureSvgLoadListener(svgElement);
      if (isSvgReady(svgElement)) {
        finalizeUpdate();
      }
    };
    const observerTarget =
      instance.getPane('mapBackground') ??
      instance.getPane('overlayPane') ??
      instance.getContainer();
    svgReadyObserver = new MutationObserver(() => {
      tryUpdateMarkers();
    });
    svgReadyObserver.observe(observerTarget, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['viewBox', 'width', 'height'],
    });
    tryUpdateMarkers();
    if (svgReadyObserver || svgReadyElement) {
      svgReadyFallbackTimeout = setTimeout(() => {
        finalizeUpdate();
      }, MARKER_SVG_LOAD_DELAY_MS);
    }
  };
  const popupOptions = {
    autoClose: false,
    closeOnClick: false,
    closeButton: false,
  };
  let activePinnedPopupCleanup: (() => void) | null = null;
  const objectiveMarkers = new Map<
    string,
    { layer: L.Layer; getLatLng: () => L.LatLngExpression; showPopup: (pinned: boolean) => void }
  >();
  const lastMarksHash = ref('');
  type ObjectiveHitSource = (
    | {
        kind: 'zone';
        objectiveId: string;
        latLngs: L.LatLngExpression[];
        holes: L.LatLngExpression[][];
        area: number;
        polygon: L.Polygon;
        centerMarker: L.CircleMarker;
        control: ObjectivePopupControl;
      }
    | {
        kind: 'point';
        locationIndex: number;
        objectiveId: string;
        marker: L.CircleMarker;
        control: ObjectivePopupControl;
      }
  ) & { chip: HTMLElement | null; taskId: string | undefined };
  let objectiveHitSources: ObjectiveHitSource[] = [];
  let objectiveStackLayer: L.LayerGroup | null = null;
  /** Chips closer than this share a numbered marker. */
  const OBJECTIVE_CHIP_SPACING = OBJECTIVE_CHIP_SIZE + 4;
  const objectiveStackTasks = new Map<HTMLElement, Set<string>>();
  const objectiveCenter = (source: ObjectiveHitSource) =>
    source.kind === 'zone' ? source.centerMarker : source.marker;
  function showObjectiveOccurrence(source: ObjectiveHitSource, visible: boolean): void {
    source.chip?.classList.toggle('hidden!', !visible);
    const badge = objectiveCenter(source).getTooltip();
    const element = badge?.getElement();
    if (!badge || !element) return;
    const wasHidden = element.classList.contains('hidden!');
    element.classList.toggle('hidden!', !visible);
    // Leaflet places a hidden badge as if it had no size, so place it again once it shows.
    if (visible && wasHidden) badge.update();
  }
  /** Shown in place of a numbered marker while its popup is open after a jump. */
  let jumpedObjectiveId: string | null = null;
  function setJumpedObjective(objectiveId: string | null): void {
    if (jumpedObjectiveId === objectiveId) return;
    jumpedObjectiveId = objectiveId;
    refreshObjectiveStacks();
  }
  function showJumpedObjective(group: ObjectiveHitSource[]): boolean {
    const jumped = group.find((entry) => entry.objectiveId === jumpedObjectiveId);
    if (!jumped) return false;
    group.forEach((entry) => showObjectiveOccurrence(entry, entry === jumped));
    return true;
  }
  function addObjectiveStack(group: ObjectiveHitSource[], layer: L.LayerGroup): void {
    const api = leaflet.value;
    const anchor = group[0];
    if (!api || !anchor) return;
    if (group.length < 2) return;
    const entries = uniqueStackEntries(group);
    group.forEach((entry) =>
      showObjectiveOccurrence(entry, entry === anchor && entries.length === 1)
    );
    if (entries.length > 1) addObjectiveStackButton(api, layer, anchor, entries);
  }
  function toStackEntry(source: ObjectiveHitSource): ObjectiveStackEntry {
    const badge = objectiveCenter(source).getTooltip()?.getContent();
    const floorLabel = badge instanceof HTMLElement ? badge.getAttribute('aria-label') : null;
    return {
      objectiveId: source.objectiveId,
      control: source.control,
      ...(floorLabel && { floorLabel }),
    };
  }
  function addObjectiveStackButton(
    api: NonNullable<typeof leaflet.value>,
    layer: L.LayerGroup,
    anchor: ObjectiveHitSource,
    entries: ObjectiveHitSource[]
  ): void {
    const count = entries.length;
    const button = createObjectiveStackButton(
      count,
      t('maps.tooltip.stacked_objectives', { count }),
      () => anchor.control.showPopup(true, entries.map(toStackEntry))
    );
    objectiveStackTasks.set(
      button,
      new Set(entries.flatMap(({ taskId }) => (taskId ? [taskId] : [])))
    );
    api.DomEvent.disableClickPropagation(button);
    const size = OBJECTIVE_CHIP_SIZE;
    const icon = api.divIcon({
      className: 'map-objective-stack-icon',
      html: button,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
    layer.addLayer(api.marker(objectiveCenter(anchor).getLatLng(), { icon, keyboard: false }));
  }
  function refreshObjectiveStacks(): void {
    const map = mapInstance.value;
    const layer = objectiveStackLayer;
    if (!map || !layer) return;
    const active = document.activeElement;
    const hadFocus =
      map.getContainer().contains(active) && active?.matches('.map-objective-stack-button');
    layer.clearLayers();
    objectiveStackTasks.clear();
    if (hadFocus) mapSurfaceRef.value?.focus({ preventScroll: true });
    const candidates = objectiveHitSources.map((entry) => {
      showObjectiveOccurrence(entry, true);
      return { point: map.latLngToContainerPoint(objectiveCenter(entry).getLatLng()), entry };
    });
    positionExtractPins(
      map,
      candidates.map(({ point }) => point)
    );
    groupObjectiveChips(candidates, OBJECTIVE_CHIP_SPACING).forEach((group) => {
      if (!showJumpedObjective(group)) addObjectiveStack(group, layer);
    });
    applyStackHighlight();
  }
  const toHitShape = (map: L.Map, source: ObjectiveHitSource): ObjectiveHitShape => {
    const project = (latLng: L.LatLngExpression) => map.latLngToContainerPoint(latLng);
    if (source.kind === 'zone') {
      return projectObjectiveHitShape(
        {
          kind: 'zone',
          objectiveId: source.objectiveId,
          ring: source.latLngs,
          holes: source.holes,
          area: source.area,
          center: source.centerMarker.getLatLng(),
          radius: source.centerMarker.getRadius(),
          strokeWidth: source.polygon.options.weight ?? 0,
          centerHitTolerance: (source.centerMarker.options.weight ?? 0) / 2,
        },
        project
      );
    }
    return projectObjectiveHitShape(
      {
        kind: 'point',
        objectiveId: source.objectiveId,
        center: source.marker.getLatLng(),
        radius: source.marker.getRadius(),
        hitTolerance: (source.marker.options.weight ?? 0) / 2,
      },
      project
    );
  };
  /** Every objective under the pointer (#919), falling back to the hovered one. */
  const objectivesAtEvent = (
    event: L.LeafletMouseEvent | undefined,
    fallbackId: string,
    fallbackControl: ObjectivePopupControl
  ): ObjectiveStackEntry[] => {
    const fallback = { objectiveId: fallbackId, control: fallbackControl };
    const map = mapInstance.value;
    if (!map || !event?.containerPoint) return [fallback];
    const candidates = objectiveHitSources.map((source) => ({
      shape: toHitShape(map, source),
      source,
    }));
    return findObjectiveHitStackAtPoint(candidates, event.containerPoint, fallback);
  };
  type MountedPopupContent = {
    element: HTMLElement;
    unmount: () => void;
    focusFirstButton?: () => void;
  };
  const mountPopupContent = (
    component: typeof LeafletObjectiveTooltip | typeof LeafletObjectiveStack | typeof StoryMapPopup,
    rootProps: Record<string, unknown>
  ): MountedPopupContent => {
    const container = document.createElement('div');
    const app = createApp(component, { ...rootProps, t });
    app.provide('router', router);
    const componentInstance = app.mount(container) as unknown as {
      focusFirstEntry?: () => void;
    };
    return {
      element: container,
      unmount: () => app.unmount(),
      focusFirstButton: () => componentInstance.focusFirstEntry?.(),
    };
  };
  const storyById = computed(
    () =>
      new Map(
        props.marks.flatMap((mark) =>
          mark.story && mark.id ? [[mark.id, mark.story] as const] : []
        )
      )
  );
  const mountObjectiveTooltip = (objectiveId: string, onClose: () => void) => {
    const story = storyById.value.get(objectiveId);
    if (story)
      return mountPopupContent(StoryMapPopup, {
        story,
        onClose,
        onOpen: () => {
          onClose();
          void router.push({
            path: '/storyline',
            query: { chapter: story.chapterId, objective: story.objectiveId },
          });
        },
      });
    return mountPopupContent(LeafletObjectiveTooltip, {
      objectiveId,
      onClose,
      spotChoices: props.marks.find((mark) => mark.id === objectiveId)?.spotChoices,
      taskVisibilityActions: props.taskVisibilityActions,
    });
  };
  const mountObjectiveStack = (
    entries: ObjectiveStackEntry[],
    onSelect: (objectiveId: string) => void,
    onClose: () => void
  ): MountedPopupContent =>
    mountPopupContent(LeafletObjectiveStack, {
      objectiveIds: entries.map(({ objectiveId }) => objectiveId),
      floorLabels: new Map(
        entries.flatMap(({ objectiveId, floorLabel }) =>
          floorLabel ? [[objectiveId, floorLabel]] : []
        )
      ),
      stories: storyById.value,
      onSelect,
      onClose,
    });
  const POPUP_HIDE_DELAY = 100;
  const attachHoverPinPopup = (
    layer: L.Layer,
    objectiveId: string,
    getLatLng: () => L.LatLngExpression,
    chip: HTMLElement | null = null
  ): ObjectivePopupControl | null => {
    if (!leaflet.value || !mapInstance.value) return null;
    const popup = leaflet.value.popup({
      ...popupOptions,
      className: 'map-objective-popup',
      // The tip touches the top of the chip instead of covering its glyph.
      offset: [0, 7 - OBJECTIVE_DOT_RADIUS],
      maxWidth: OBJECTIVE_POPUP_WIDTH,
      minWidth: 256,
    });
    let isPinned = false;
    let isHovering = false;
    let popupHideTimer: ReturnType<typeof setTimeout> | null = null;
    let currentMountedComponent: { element: HTMLElement; unmount: () => void } | null = null;
    let popupListenersAttached = false;
    const styledLayer = layer as L.CircleMarker | L.Polygon;
    const originalFillColor = styledLayer.options?.fillColor || mapColors.value.SELF_OBJECTIVE;
    const originalStrokeColor = styledLayer.options?.color || mapColors.value.SELF_OBJECTIVE;
    const isCircleMarker = 'getRadius' in styledLayer;
    const setLayerSelected = (selected: boolean) => {
      // Every place of the objective lights up, so its choices stand out from other quests.
      objectiveHitSources
        .filter((source) => source.objectiveId === objectiveId)
        .forEach((source) => source.chip?.classList.toggle('is-selected', selected));
      if (!('setStyle' in styledLayer)) return;
      if (selected) {
        if (isCircleMarker) {
          styledLayer.setStyle({ fillColor: mapColors.value.SELECTED });
        } else {
          styledLayer.setStyle({
            color: mapColors.value.SELECTED,
            fillColor: mapColors.value.SELECTED,
          });
        }
        return;
      }
      if (isCircleMarker) {
        styledLayer.setStyle({ fillColor: originalFillColor });
        return;
      }
      styledLayer.setStyle({ color: originalStrokeColor, fillColor: originalFillColor });
    };
    const cleanupMountedComponent = () => {
      if (currentMountedComponent) {
        currentMountedComponent.unmount();
        currentMountedComponent = null;
      }
    };
    const unpinAndHide = () => {
      isPinned = false;
      // Closing a hover popup leaves the highlights of the pinned one alone.
      if (activePinnedPopupCleanup === unpinAndHide) {
        activePinnedPopupCleanup = null;
        setLayerSelected(false);
        setJumpedObjective(null);
      }
      if (mapInstance.value) {
        restoreMapFocusAfterPopupClose(
          popup.getElement() ?? null,
          mapSurfaceRef.value ?? null,
          document.activeElement
        );
        popup.remove();
        cleanupMountedComponent();
      }
    };
    let showPopup = (_pinned: boolean, _entries?: ObjectiveStackEntry[]) => {};
    const control: ObjectivePopupControl = {
      showPopup: (pinned, entries) => showPopup(pinned, entries),
    };
    const mountLayerPopup = (pinned: boolean, entries: ObjectiveStackEntry[]) => {
      if (entries.length < 2) return mountObjectiveTooltip(objectiveId, unpinAndHide);
      const onSelect = (id: string) => selectStackedObjective(entries, id, unpinAndHide);
      return mountObjectiveStack(entries, onSelect, unpinAndHide);
    };
    const focusStackWhenPopupAttached = (
      pinned: boolean,
      entries: ObjectiveStackEntry[],
      popupIsOpen: boolean,
      mountedComponent: MountedPopupContent
    ) => {
      if (!pinned || entries.length < 2) return;
      const focusFirstEntry = () => {
        mountedComponent.focusFirstButton?.();
      };
      scheduleStackFocus(
        popupIsOpen,
        (focus) => popup.once('add', focus),
        () => currentMountedComponent === mountedComponent,
        focusFirstEntry
      );
    };
    showPopup = (pinned: boolean, entries = [{ objectiveId, control }]) => {
      const map = mapInstance.value;
      if (!map) return;
      if (pinned && activePinnedPopupCleanup) {
        activePinnedPopupCleanup();
      }
      isPinned = pinned;
      popup.options.autoPan = pinned;
      if (pinned) {
        setLayerSelected(true);
      }
      cleanupMountedComponent();
      currentMountedComponent = mountLayerPopup(pinned, entries);
      const mountedComponent = currentMountedComponent;
      popup.setContent(currentMountedComponent.element);
      fitObjectivePopup(popup);
      popup.setLatLng(getLatLng());
      const popupIsOpen = map.hasLayer(popup);
      focusStackWhenPopupAttached(pinned, entries, popupIsOpen, mountedComponent);
      if (!popupIsOpen) popup.addTo(map);
      if (pinned) {
        activePinnedPopupCleanup = unpinAndHide;
      }
    };
    const hidePopup = () => {
      if (!isPinned && mapInstance.value) {
        popup.remove();
        cleanupMountedComponent();
      }
    };
    objectiveMarkers.set(objectiveId, {
      layer,
      getLatLng,
      showPopup: (pinned) => showPopup(pinned),
    });
    layer.on('mouseover', (event: L.LeafletMouseEvent) => {
      isHovering = true;
      if (popupHideTimer) {
        clearTimeout(popupHideTimer);
        popupHideTimer = null;
      }
      if (!isPinned) {
        showPopup(false, objectivesAtEvent(event, objectiveId, control));
      }
    });
    layer.on('mouseout', () => {
      isHovering = false;
      if (popupHideTimer) {
        clearTimeout(popupHideTimer);
      }
      popupHideTimer = setTimeout(() => {
        popupHideTimer = null;
        if (!isHovering && !isPinned) {
          hidePopup();
        }
      }, POPUP_HIDE_DELAY);
    });
    layer.on('click', (event: L.LeafletMouseEvent) => {
      leaflet.value?.DomEvent.stop(event);
      if (isPinned) {
        unpinAndHide();
        return;
      }
      if (activePinnedPopupCleanup) {
        activePinnedPopupCleanup();
      }
      showPopup(true, objectivesAtEvent(event, objectiveId, control));
    });
    const handlePopupMouseEnter = () => {
      isHovering = true;
      if (popupHideTimer) {
        clearTimeout(popupHideTimer);
        popupHideTimer = null;
      }
    };
    const handlePopupMouseLeave = () => {
      isHovering = false;
      if (!isPinned) {
        if (popupHideTimer) {
          clearTimeout(popupHideTimer);
        }
        popupHideTimer = setTimeout(() => {
          popupHideTimer = null;
          if (!isHovering) {
            hidePopup();
          }
        }, POPUP_HIDE_DELAY);
      }
    };
    popup.on('add', () => {
      if (popupListenersAttached) return;
      const popupElement = popup.getElement();
      if (popupElement) {
        popupElement.addEventListener('mouseenter', handlePopupMouseEnter);
        popupElement.addEventListener('mouseleave', handlePopupMouseLeave);
        popupListenersAttached = true;
      }
    });
    popup.on('remove', () => {
      if (!popupListenersAttached) return;
      const popupElement = popup.getElement();
      if (popupElement) {
        popupElement.removeEventListener('mouseenter', handlePopupMouseEnter);
        popupElement.removeEventListener('mouseleave', handlePopupMouseLeave);
        popupListenersAttached = false;
      }
    });
    layer.on('remove', () => {
      if (popupHideTimer) {
        clearTimeout(popupHideTimer);
        popupHideTimer = null;
      }
      popup.remove();
      objectiveMarkers.delete(objectiveId);
      cleanupMountedComponent();
    });
    return control;
  };
  function createObjectiveMarkers(): void {
    if (!leaflet.value || !objectiveLayer.value || !props.map) return;
    const L = leaflet.value;
    if (!isValidMapSvgConfig(props.map.svg) && !isValidMapTileConfig(props.map.tile)) return;
    const currentHash = getMarksHash(props.marks, props.map.id);
    if (currentHash === lastMarksHash.value && objectiveMarkers.size > 0) {
      return;
    }
    lastMarksHash.value = currentHash;
    if (activePinnedPopupCleanup) {
      activePinnedPopupCleanup();
      activePinnedPopupCleanup = null;
    }
    objectiveLayer.value.clearLayers();
    objectiveStackLayer = L.layerGroup().addTo(objectiveLayer.value);
    objectiveMarkers.clear();
    objectiveHitSources = [];
    zoneOutlines = [];
    taskChips.clear();
    releaseMarkerHover();
    const zoneEntries: Array<{
      offFloor: boolean;
      polygon: L.Polygon;
      centerMarker: L.CircleMarker;
      chip: HTMLElement | null;
      latLngs: L.LatLngExpression[];
      holes: L.LatLngExpression[][];
      area: number;
      objectiveId: string;
      taskId: string | undefined;
    }> = [];
    const pointEntries: Array<{
      locationIndex: number;
      marker: L.CircleMarker;
      chip: HTMLElement | null;
      objectiveId: string;
      taskId: string | undefined;
    }> = [];
    const glyphMarkers: L.Marker[] = [];
    const addGlyph = (
      latLng: L.LatLngExpression,
      kind: MapObjectiveGlyphKind,
      color: string,
      offFloor: boolean
    ): HTMLElement | null => {
      const glyph = createObjectiveGlyph(L, latLng, kind, { color, offFloor });
      if (!glyph) return null;
      glyphMarkers.push(glyph.marker);
      return glyph.chip;
    };
    const calculateZoneArea = (outline: Array<{ x: number; z: number }>): number => {
      if (outline.length < 3) return 0;
      let sum = 0;
      for (let i = 0; i < outline.length; i++) {
        const current = outline[i];
        const next = outline[(i + 1) % outline.length];
        if (!current || !next) continue;
        sum += current.x * next.z - next.x * current.z;
      }
      return Math.abs(sum / 2);
    };
    const categoryColors: Record<MapObjectiveCategory, string> = {
      self: mapColors.value.SELF_OBJECTIVE,
      pinned: mapColors.value.PINNED_OBJECTIVE,
      team: mapColors.value.TEAM_OBJECTIVE,
    };
    props.marks.forEach((mark) => {
      const objectiveId = mark.id;
      if (!objectiveId) return;
      const category = mapObjectiveCategory(mark.pinned === true, mark.users ?? []);
      if (!mark.story && !isObjectiveMarkVisible(mark)) return;
      const markerColor = mark.color ?? categoryColors[category];
      const taskId = mark.taskId;
      const glyphKind = getObjectiveGlyphKind(mark.type);
      mark.possibleLocations?.forEach((location, locationIndex) => {
        const pos = visiblePoint(location);
        if (!pos) return;
        const latLng = gameToLatLng(pos.x, pos.z);
        const marker = L.circleMarker([latLng.lat, latLng.lng], {
          radius: OBJECTIVE_DOT_RADIUS,
          fillColor: markerColor,
          color: mapColors.value.MARKER_BORDER,
          weight: 2,
          ...OBJECTIVE_HIT_DOT_STYLE,
        });
        const offFloor = addObjectiveElevation(marker, { position: pos });
        const chip = addGlyph([latLng.lat, latLng.lng], glyphKind, markerColor, offFloor);
        if (chip && mark.story) {
          chip.dataset.story = mark.story.status;
          chip.textContent = storyGlyph[mark.story.status];
          chip.classList.add('font-extrabold');
        }
        registerTaskChip(taskId, chip);
        pointEntries.push({ locationIndex, marker, chip, objectiveId, taskId });
      });
      objectiveAreas(props.map, mark.zones).forEach((zone) => {
        if (!floorFilter.value(zone.elevation)) return;
        const rings = zoneRings(zone.outline, zone.holes);
        const zoneColor = markerColor;
        const polygon = L.polygon(rings, {
          color: zoneColor,
          fillColor: zoneColor,
        });
        const center = polygon.getBounds().getCenter();
        center.lng = zoneCenterX(zone, center.lng, center.lat);
        const centerMarker = L.circleMarker([center.lat, center.lng], {
          radius: OBJECTIVE_DOT_RADIUS,
          fillColor: zoneColor,
          color: mapColors.value.MARKER_BORDER,
          weight: 1.5,
          ...OBJECTIVE_HIT_DOT_STYLE,
        });
        const offFloor = addObjectiveElevation(centerMarker, zone.elevation);
        const chip = addGlyph(center, glyphKind, zoneColor, offFloor);
        registerTaskChip(taskId, chip);
        const area =
          calculateZoneArea(zone.outline) -
          zone.holes.reduce((sum, hole) => sum + calculateZoneArea(hole), 0);
        zoneEntries.push({
          offFloor,
          polygon,
          centerMarker,
          chip,
          latLngs: rings[0]!,
          holes: rings.slice(1),
          area,
          objectiveId,
          taskId,
        });
      });
    });
    zoneEntries
      .sort((a, b) => b.area - a.area)
      .forEach((entry) => {
        const { polygon, centerMarker, chip, latLngs, holes, area, objectiveId, taskId, offFloor } =
          entry;
        if (objectiveId) {
          const zoneControl = attachHoverPinPopup(
            polygon,
            objectiveId,
            () => centerMarker.getLatLng(),
            chip
          );
          attachHoverPinPopup(centerMarker, objectiveId, () => centerMarker.getLatLng(), chip);
          if (zoneControl) {
            objectiveHitSources.push({
              kind: 'zone',
              objectiveId,
              latLngs,
              holes,
              area,
              polygon,
              centerMarker,
              control: zoneControl,
              chip,
              taskId,
            });
          }
        }
        trackZoneOutline({ polygon, ring: latLngs, hovered: false, taskId, offFloor }, [
          polygon,
          centerMarker,
        ]);
        liftChipOnHover(polygon, chip, taskId);
        liftChipOnHover(centerMarker, chip, taskId);
        objectiveLayer.value!.addLayer(polygon);
        objectiveLayer.value!.addLayer(centerMarker);
      });
    pointEntries.forEach(({ locationIndex, marker, chip, objectiveId, taskId }) => {
      if (objectiveId) {
        const control = attachHoverPinPopup(marker, objectiveId, () => marker.getLatLng(), chip);
        if (control)
          objectiveHitSources.push({
            kind: 'point',
            locationIndex,
            objectiveId,
            marker,
            control,
            chip,
            taskId,
          });
      }
      liftChipOnHover(marker, chip, taskId);
      objectiveLayer.value!.addLayer(marker);
    });
    glyphMarkers.forEach((glyph) => objectiveLayer.value!.addLayer(glyph));
    applyTaskHighlight();
    refreshObjectiveStacks();
  }
  type ZoneOutline = {
    offFloor: boolean;
    polygon: L.Polygon;
    ring: L.LatLngExpression[];
    hovered: boolean;
    taskId: string | undefined;
  };
  let zoneOutlines: ZoneOutline[] = [];
  /** Draws or hides one zone's outline from its current on-screen size and hover state. */
  function applyZoneOutline(zone: ZoneOutline): void {
    const map = mapInstance.value;
    const size = map
      ? zoneScreenSize(zone.ring.map((latLng) => map.latLngToContainerPoint(latLng)))
      : Number.POSITIVE_INFINITY;
    const highlighted = zone.hovered || isHighlightedTask(zone.taskId);
    zone.polygon.setStyle(zoneOutlineStyle(size, highlighted, mapZoneOpacity.value, zone.offFloor));
  }
  function refreshZoneOutlines(): void {
    zoneOutlines.forEach(applyZoneOutline);
  }
  /** Hovering the zone or the chip at its centre shows the outline, even on a small zone. */
  function trackZoneOutline(zone: ZoneOutline, hoverTargets: L.Layer[]): void {
    applyZoneOutline(zone);
    zoneOutlines.push(zone);
    const setHovered = (hovered: boolean) => {
      zone.hovered = hovered;
      applyZoneOutline(zone);
    };
    hoverTargets.forEach((layer) => {
      layer.on('mouseover', () => setHovered(true));
      layer.on('mouseout', () => setHovered(false));
    });
  }
  /**
   * The chip cannot take pointer input, so the dot or zone under it raises it on hover. Hovering
   * also reports the objective's quest, so the legend can highlight it.
   */
  function liftChipOnHover(layer: L.Layer, chip: HTMLElement | null, taskId?: string): void {
    layer.on('mouseover', () => {
      chip?.classList.add('is-hovered');
      if (taskId) reportMarkerHover(taskId);
    });
    layer.on('mouseout', () => {
      chip?.classList.remove('is-hovered');
      if (taskId) reportMarkerHover(null);
    });
  }
  /** The quest this map last reported from a marker hover; the legend owns its own hover. */
  let markerHoverTaskId: string | null = null;
  function reportMarkerHover(taskId: string | null): void {
    markerHoverTaskId = taskId;
    emit('objective-hover', taskId);
  }
  /**
   * A removed or redrawn layer, or an unmounted map, never fires mouseout, so release a hover the
   * markers reported. A legend hover or a locked highlight is not this map's to clear.
   */
  function releaseMarkerHover(): void {
    if (markerHoverTaskId !== null) reportMarkerHover(null);
  }
  /** Objective chips by quest, rebuilt with the markers, so a highlight never redraws them. */
  const taskChips = new Map<string, HTMLElement[]>();
  function registerTaskChip(taskId: string | undefined, chip: HTMLElement | null): void {
    if (!taskId || !chip) return;
    const chips = taskChips.get(taskId);
    if (chips) chips.push(chip);
    else taskChips.set(taskId, [chip]);
  }
  const isHighlightedTask = (taskId: string | undefined): boolean =>
    Boolean(taskId) && taskId === props.highlightedTaskId;
  /** Grows the highlighted quest's chips and outlines its zones; every other chip fades. */
  function applyTaskHighlight(): void {
    const highlighted = props.highlightedTaskId ?? null;
    const active = highlighted !== null && taskChips.has(highlighted);
    taskChips.forEach((chips, taskId) => {
      chips.forEach((chip) => {
        chip.classList.toggle('is-task-highlighted', active && taskId === highlighted);
        chip.classList.toggle('is-task-dimmed', active && taskId !== highlighted);
      });
    });
    applyStackHighlight();
    refreshZoneOutlines();
  }
  function applyStackHighlight(): void {
    const taskId = props.highlightedTaskId;
    const active = Boolean(taskId && taskChips.has(taskId));
    objectiveStackTasks.forEach((ids, button) => {
      const highlighted = Boolean(taskId && ids.has(taskId));
      button.classList.toggle('scale-115', active && highlighted);
      button.classList.toggle('opacity-30', active && !highlighted);
    });
  }
  const extractPins: Array<{
    pin: HTMLElement;
    latLng: L.LatLngLiteral;
    popupAnchor: L.PointTuple;
  }> = [];
  function positionExtractPins(map: L.Map, objectives: L.Point[]): void {
    // Read all label dimensions before changing any styles.
    const sizes = extractPins.map(({ pin }) => extractLabelSize(pin));
    for (const [index, { pin, latLng, popupAnchor }] of extractPins.entries()) {
      const tip = map.latLngToContainerPoint(latLng);
      popupAnchor[1] = -spaceExtractPin(pin, tip, objectives, sizes[index]);
    }
  }
  function createExtractMarkers(): void {
    if (!leaflet.value || !extractLayer.value || !props.map) return;
    const L = leaflet.value;
    if (!isValidMapSvgConfig(props.map.svg) && !isValidMapTileConfig(props.map.tile)) return;
    extractLayer.value.clearLayers();
    extractPins.length = 0;
    mapExtracts.value.forEach((extract) => {
      if (!extract.position || !floorFilter.value(extract)) return;
      const kind = getExtractGlyphKind(extract, currentGameMode.value);
      if (!extractVisibility.value[kind]) return;
      const extractName = extract.nameKey ? t(extract.nameKey, extract.name) : extract.name;
      const requirements = getExtractRequirements({
        mapId: props.map.id,
        extract,
        mode: metadataStore.currentGameMode ?? 'pvp',
        t,
        data: extractRuleData.value,
        itemName: (id) => metadataStore.itemsById?.get(id)?.name,
        skillName: (id) => getSkillMetadata(id)?.name,
        formatNumber,
        raidDuration: props.map.raidDuration,
      });
      extractLayer.value!.addLayer(
        createPinMarker(
          L,
          kind,
          extractName,
          extract.position,
          'extract-marker',
          extract,
          requirements
        )
      );
    });
    const map = mapInstance.value;
    if (map && extractPins.length) {
      positionExtractPins(
        map,
        objectiveHitSources.map((source) =>
          map.latLngToContainerPoint(objectiveCenter(source).getLatLng())
        )
      );
    }
  }
  function elevationIndicator(elevation: MapElevation, onPin = true): HTMLElement | null {
    const delta = getMapFloorDelta(props.map, selectedFloor.value, elevation);
    return createElevationIndicator(
      delta,
      t(delta > 0 ? 'maps.elevation.above' : 'maps.elevation.below', { count: Math.abs(delta) }),
      onPin
    );
  }
  function appendElevation(element: HTMLElement, elevation: MapElevation): boolean {
    const indicator = elevationIndicator(elevation);
    if (!indicator) return false;
    element.setAttribute(
      'aria-label',
      `${element.getAttribute('aria-label')}, ${indicator.getAttribute('aria-label')}`
    );
    element.querySelector('.map-pin-artwork')!.appendChild(indicator);
    return true;
  }
  /** Badge and fade a pin on another floor. */
  function addPinElevation(pin: HTMLElement, elevation: MapElevation): void {
    if (appendElevation(pin, elevation)) dimOffFloorPin(pin);
  }
  /**
   * An objective on another floor gets a floor badge beside it; its chip fades like an
   * off-floor pin. Returns whether the objective is off the selected floor.
   */
  function addObjectiveElevation(layer: L.CircleMarker, elevation: MapElevation): boolean {
    const indicator = elevationIndicator(elevation, false);
    if (!indicator) return false;
    layer.bindTooltip(indicator, {
      permanent: true,
      direction: 'left',
      // Leaflet adds 6 px on the left. Overlap the chip's upper-left rim.
      offset: [1, 3 - OBJECTIVE_DOT_RADIUS],
      className: 'map-elevation-tooltip border-0! bg-transparent! p-0! shadow-none! before:hidden',
      opacity: 1,
    });
    return true;
  }
  function objectiveGlyphPane(map: L.Map): string {
    if (map.getPane(OBJECTIVE_GLYPH_PANE)) return OBJECTIVE_GLYPH_PANE;
    const pane = map.createPane(OBJECTIVE_GLYPH_PANE);
    // Above the overlay pane's dots (400), below shadows (500) and extract pins (600).
    pane.style.zIndex = '450';
    pane.style.pointerEvents = 'none';
    return OBJECTIVE_GLYPH_PANE;
  }
  /** A non-interactive chip centred on an objective dot, naming the action it asks for. */
  function createObjectiveGlyph(
    leafletApi: NonNullable<typeof leaflet.value>,
    latLng: L.LatLngExpression,
    kind: MapObjectiveGlyphKind,
    { color, offFloor }: { color: string; offFloor: boolean }
  ): { marker: L.Marker; chip: HTMLElement } | null {
    const map = mapInstance.value;
    if (!map) return null;
    const size = OBJECTIVE_CHIP_SIZE;
    const chip = createObjectiveGlyphElement(kind, {
      color,
      selectedColor: mapColors.value.SELECTED,
      offFloor,
    });
    const icon = leafletApi.divIcon({
      className: 'map-objective-glyph-icon',
      html: chip,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
    const marker = leafletApi.marker(latLng, {
      icon,
      interactive: false,
      keyboard: false,
      pane: objectiveGlyphPane(map),
    });
    return { marker, chip };
  }
  let openPin: HTMLElement | null = null;
  /** Tap or click shows one pin's name until another pin or the map is clicked. */
  function togglePinName(pin: HTMLElement): void {
    if (openPin && openPin !== pin) openPin.classList.remove('is-open');
    openPin = pin.classList.toggle('is-open') ? pin : null;
  }
  /** A map click outside every pin closes the open name. Pin clicks do not reach the map
   * (Leaflet markers default to `bubblingMouseEvents: false`); the guard covers any that do. */
  function closeOpenPin(event?: L.LeafletMouseEvent): void {
    const target = event?.originalEvent?.target;
    if (target instanceof Element && target.closest('.map-pin')) return;
    openPin?.classList.remove('is-open');
    openPin = null;
  }
  /** Height the popup's frame, tip and chip offset add around its content. */
  const POPUP_FRAME_HEIGHT = 60;
  /** Room above the topmost place while a jump opens its popup; null for any other popup. */
  let jumpPopupSpace: number | null = null;
  /** Objective popups are 320 px wide, narrowing (and scrolling) inside small maps. */
  function fitObjectivePopup(popup: L.Popup): void {
    const size = mapInstance.value?.getSize();
    if (!size) return;
    const maxWidth = Math.max(120, Math.min(OBJECTIVE_POPUP_WIDTH, size.x - 24));
    Object.assign(popup.options, {
      maxWidth,
      minWidth: Math.min(256, maxWidth),
      maxHeight: Math.max(100, (jumpPopupSpace ?? size.y) - POPUP_FRAME_HEIGHT),
    });
    if (mapInstance.value?.hasLayer(popup)) popup.update();
  }
  /** Keep location details inside the current map, including after viewport changes. */
  function fitLocationPopup(popup: L.Popup): void {
    const size = mapInstance.value?.getSize();
    if (!size) return;
    const maxWidth = Math.max(80, Math.min(280, size.x - 60));
    Object.assign(popup.options, {
      maxWidth,
      minWidth: Math.min(200, maxWidth),
      maxHeight: Math.max(60, size.y - 100),
    });
    if (popup.isOpen()) popup.update();
  }
  /** Place a glyph pin whose tail tip is the game position; its name shows on demand. */
  function createPinMarker(
    leafletApi: NonNullable<typeof leaflet.value>,
    kind: MapMarkerGlyphKind,
    label: string,
    position: { x: number; y?: number; z: number },
    className: string,
    elevation: MapElevation = { position },
    requirements?: ExtractRequirements
  ): L.Marker {
    const color = mapColors.value[MAP_MARKER_GLYPH_COLOR_KEYS[kind]];
    const pin = createMapPinElement(kind, color, label);
    const offFloor = appendElevation(pin, elevation);
    const popupAnchor: L.PointTuple = [0, 0];
    const icon = leafletApi.divIcon({
      className: `${className} ${MAP_PIN_ICON_CLASS}`,
      popupAnchor,
      html: pin,
      iconAnchor: [0, 0],
      iconSize: undefined,
    });
    const latLng = gameToLatLng(position.x, position.z);
    const marker = leafletApi.marker([latLng.lat, latLng.lng], {
      icon,
      // Extracts expose their requirement details to keyboard users as well as pointer users.
      // Transit pins keep the map surface keyboard controls.
      interactive: true,
      keyboard: Boolean(requirements) || kind === 'boss',
      zIndexOffset: 1000,
    });
    if (requirements) extractPins.push({ pin, latLng, popupAnchor });
    attachExtractDetails(marker, pin, kind, label, requirements);
    if (offFloor) dimOffFloorPin(pin);
    if (kind !== 'boss') marker.on('click', () => togglePinName(pin));
    return marker;
  }
  function attachExtractDetails(
    marker: L.Marker,
    pin: HTMLElement,
    kind: MapMarkerGlyphKind,
    label: string,
    requirements?: ExtractRequirements
  ): void {
    if (!requirements) return;
    // The co-op pin glyph is already the handshake, so its requirement strip skips it.
    appendExtractRequirementTags(pin, requirements, [kind]);
    marker.bindPopup(createExtractDetails(label, requirements), {
      className: `map-extract-popup ${LOCATION_POPUP_CLASS}`,
      // Open above the pin head so the pin and its name stay visible.
      offset: [0, -28],
    });
    marker.on('popupopen', (event: L.PopupEvent) => fitLocationPopup(event.popup));
  }
  const visibleTransits = computed(() =>
    showTransits.value && hasRenderConfig.value ? mapTransits.value : []
  );
  function createBossMarker(leafletApi: NonNullable<typeof leaflet.value>, pin: BossPin): L.Marker {
    const label = [...new Set(pin.encounters.map(({ boss }) => boss.name))].join(' · ');
    const marker = createPinMarker(leafletApi, 'boss', label, pin.position, 'boss-spawn-marker');
    const container = document.createElement('div');
    const bosses = pin.encounters.map(({ boss, location }) => ({ ...boss, locations: [location] }));
    marker.bindPopup(container, {
      className: LOCATION_POPUP_CLASS,
      offset: [0, -28],
    });
    marker.on('popupopen', (event: L.PopupEvent) => {
      const content = h(MapBossSpawnDetails, { bosses });
      content.appContext = appContext;
      render(content, container);
      fitLocationPopup(event.popup);
    });
    marker.on('popupclose', () => render(null, container));
    return marker;
  }
  function createBossMarkers(): void {
    const layer = bossLayer.value;
    const leafletApi = leaflet.value;
    if (!layer || !leafletApi) return;
    layer.clearLayers();
    bossPins.value
      .filter((pin) => floorFilter.value({ position: pin.position }))
      .forEach((pin) => layer.addLayer(createBossMarker(leafletApi, pin)));
  }
  /** Rebuild source-map transit labels, clearing stale markers when none are visible. */
  function createTransitMarkers(): void {
    const layer = transitLayer.value;
    const L = leaflet.value;
    if (!layer || !L) return;
    layer.clearLayers();
    visibleTransits.value.filter(floorFilter.value).forEach((transit) => {
      layer.addLayer(
        createPinMarker(
          L,
          'transit',
          transit.description,
          transit.position,
          'extract-marker transit-marker',
          transit
        )
      );
    });
  }
  /**
   * One pin per spawn location, at the center of its points: a squad spawns together, so the
   * individual points (usually five a few meters apart) add noise without telling players more.
   */
  function createPmcSpawnMarkers(): void {
    const layer = spawnLayer.value;
    const L = leaflet.value;
    if (!layer || !L || !hasRenderConfig.value) return;
    layer.clearLayers();
    if (!showPmcSpawns.value) return;
    const label = t('common.pmc_spawn');
    const floorOf = ({ x, y, z }: { x: number; y?: number; z: number }) =>
      y === undefined ? undefined : getPositionFloor(props.map, { x, y, z });
    groupSpawnLocations(mapPmcSpawns.value, floorOf).forEach(({ position }) => {
      if (!floorFilter.value({ position })) return;
      layer.addLayer(createPinMarker(L, 'spawn', label, position, 'extract-marker spawn-marker'));
    });
  }
  function updateMarkers(): void {
    try {
      createObjectiveMarkers();
      createExtractMarkers();
      createTransitMarkers();
      createPmcSpawnMarkers();
      reportObjectiveDraw();
    } catch (error) {
      logger.error('Error updating map markers:', error);
    }
  }
  const applyZoomSpeed = (instance: L.Map | null, speed: number) => {
    if (!instance) return;
    if (baseZoomDelta.value === null) {
      baseZoomDelta.value = instance.options.zoomDelta ?? 0.35;
    }
    if (baseZoomSnap.value === null) {
      baseZoomSnap.value = instance.options.zoomSnap ?? 0.25;
    }
    instance.options.zoomDelta = baseZoomDelta.value * speed;
    if (baseZoomSnap.value !== null) {
      const nextZoomSnap =
        speed < 1 ? Math.max(0.05, baseZoomSnap.value * speed) : baseZoomSnap.value;
      instance.options.zoomSnap = nextZoomSnap;
    }
  };
  watch(
    () => props.marks,
    () => updateMarkers(),
    { deep: true }
  );
  watch(mapZoomSpeed, (speed) => {
    applyZoomSpeed(mapInstance.value, speed);
  });
  watch(
    mapColors,
    () => {
      lastMarksHash.value = '';
      updateMarkers();
    },
    { deep: true }
  );
  watch(() => props.highlightedTaskId, applyTaskHighlight);
  watch(mapZoneOpacity, () => {
    lastMarksHash.value = '';
    updateMarkers();
  });
  watch([mapShowSelfObjectives, mapShowPinnedObjectives, mapShowTeamObjectives], () => {
    lastMarksHash.value = '';
    updateMarkers();
  });
  // A changed default (e.g. the saved preference arriving from account sync after the map
  // mounted) applies to every extract row the user has not set and whose visibility the page did
  // not set explicitly.
  const defaultableExtractLayers = (): Ref<boolean>[] => {
    const saved = preferencesStore.getMapLayerVisibility;
    return (
      [
        ['pmc', showPmcExtracts, props.showPmcExtracts],
        ['scav', showScavExtracts, props.showScavExtracts],
        ['shared', showSharedExtracts, undefined],
        ['coop', showCoopExtracts, undefined],
      ] as const
    )
      .filter(([key, , explicit]) => explicit === undefined && saved[key] === undefined)
      .map(([, layer]) => layer);
  };
  watch(
    () => props.showExtracts,
    (visible) => defaultableExtractLayers().forEach((layer) => (layer.value = visible))
  );
  watch([showPmcExtracts, showScavExtracts, showSharedExtracts, showCoopExtracts], () =>
    createExtractMarkers()
  );
  // Tasks carry the skill names that skill-gated extracts show.
  watch(
    [
      () => metadataStore.currentGameMode,
      () => metadataStore.itemsById,
      () => metadataStore.tasks,
      extractRuleData,
    ],
    () => createExtractMarkers()
  );
  watch(showPmcSpawns, () => createPmcSpawnMarkers());
  watch([leaflet, transitLayer, visibleTransits], () => createTransitMarkers());
  watch([leaflet, bossLayer, bossPins, floorFilter, mapColors], createBossMarkers);
  watch(
    () => props.showPmcSpawns,
    (value) => {
      if (typeof value === 'boolean') {
        showPmcSpawns.value = value;
      }
    }
  );
  watch(
    () => props.map,
    () => {
      lastMarksHash.value = '';
      updateMarkers();
    }
  );
  watch(floorFilter, () => {
    lastMarksHash.value = '';
    updateMarkers();
  });
  watch(
    mapInstance,
    (instance) => {
      teardownSvgReadyWatcher();
      if (instance) {
        baseZoomDelta.value = instance.options.zoomDelta ?? 0.35;
        baseZoomSnap.value = instance.options.zoomSnap ?? 0.25;
        applyZoomSpeed(instance, mapZoomSpeed.value);
      }
    },
    { immediate: true }
  );
  onMounted(() => {
    mapKeyboard.addWindowListeners();
  });
  watch(
    [isLoading, objectiveLayer, extractLayer, spawnLayer, mapInstance],
    (
      [loading, objectiveMarkersLayer, extractMarkersLayer, spawnMarkersLayer, instance],
      oldValues
    ) => {
      const oldInstance = oldValues?.[4] as L.Map | null | undefined;
      if (oldInstance && oldInstance !== instance) {
        oldInstance.off('zoomend', updateCurrentMapZoom);
        oldInstance.off('zoomend', refreshZoneOutlines);
        oldInstance.off('zoomend', refreshObjectiveStacks);
        oldInstance.off('resize', updateCurrentMapZoom);
        oldInstance.off('click', closeOpenPin);
      }
      resetObjectiveDraw();
      if (
        loading ||
        !instance ||
        !objectiveMarkersLayer ||
        !extractMarkersLayer ||
        !spawnMarkersLayer
      )
        return;
      lastMarksHash.value = '';
      instance.off('zoomend', updateCurrentMapZoom);
      instance.on('zoomend', updateCurrentMapZoom);
      instance.off('zoomend', refreshZoneOutlines);
      instance.on('zoomend', refreshZoneOutlines);
      instance.off('zoomend', refreshObjectiveStacks);
      instance.on('zoomend', refreshObjectiveStacks);
      // A resize changes the whole-map fit zoom that the names threshold is measured from.
      instance.off('resize', updateCurrentMapZoom);
      instance.on('resize', updateCurrentMapZoom);
      instance.off('click', closeOpenPin);
      instance.on('click', closeOpenPin);
      updateCurrentMapZoom();
      waitForSvgAndUpdateMarkers(instance);
    },
    { immediate: true, flush: 'post' }
  );
  const nextStoryPoint = new Map<string, number>();
  const storyTarget = (id: string) => {
    const mark = props.marks.find((candidate) => candidate.id === id);
    const spawn = storySpawnAt(mark?.possibleLocations, nextStoryPoint.get(id) ?? 0);
    return spawn && { index: spawn.index, floor: getPositionFloor(props.map, spawn.position) };
  };
  const locateStory = async (id: string) => {
    const target = storyTarget(id);
    if (!target) return;
    const { index, floor } = target;
    if (floor) setFloor(floor);
    isLayersPanelOpen.value = false;
    await nextTick();
    // Off-floor locations may be absent from the rendered list.
    const point = objectiveHitSources.find(
      (source) =>
        source.kind === 'point' && source.objectiveId === id && source.locationIndex === index
    );
    if (!point) return;
    nextStoryPoint.set(id, index + 1);
    mapInstance.value?.panTo(objectiveCenter(point).getLatLng(), { animate: false });
    point.control.showPopup(true);
  };
  const CLOSE_UP_ZOOM_DELTA = 2;
  /** Close enough to recognize the area, while a large zone still fits on screen. */
  const getCloseUpZoom = (map: L.Map, objectiveId: string): number => {
    const closeUp = (getFitZoom() ?? map.getZoom()) + CLOSE_UP_ZOOM_DELTA;
    const zone = objectiveHitSources.find((source) => source.objectiveId === objectiveId);
    if (zone?.kind !== 'zone') return closeUp;
    return Math.min(closeUp, map.getBoundsZoom(zone.polygon.getBounds()));
  };
  /** Center an objective and zoom in until its marker no longer shares a numbered one. */
  const zoomToObjective = (objectiveId: string, latLng: L.LatLngExpression) => {
    const map = mapInstance.value;
    if (!map) return;
    const target = map.latLngToContainerPoint(latLng);
    const neighbors = objectiveHitSources
      .filter((source) => source.objectiveId !== objectiveId)
      .map((source) => map.latLngToContainerPoint(objectiveCenter(source).getLatLng()));
    const zoom = getSeparatingZoom(target, neighbors, OBJECTIVE_CHIP_SPACING * 1.1, {
      zoom: map.getZoom(),
      minimum: Math.max(map.getZoom(), getCloseUpZoom(map, objectiveId)),
      maximum: map.getMaxZoom(),
    });
    withoutZoomSnap(map, () => map.setView(latLng, zoom, { animate: false }));
  };
  /** Every place of an objective, topmost first; overlapping copies count once. */
  const getObjectivePlaces = (map: L.Map, objectiveId: string): ObjectiveHitSource[] => {
    const places = new Map<string, ObjectiveHitSource>();
    for (const source of objectiveHitSources) {
      if (source.objectiveId !== objectiveId) continue;
      const { lat, lng } = objectiveCenter(source).getLatLng();
      places.set(`${lat},${lng}`, source);
    }
    const screenY = (source: ObjectiveHitSource) =>
      map.latLngToContainerPoint(objectiveCenter(source).getLatLng()).y;
    return [...places.values()].sort((a, b) => screenY(a) - screenY(b));
  };
  const JUMP_POPUP_SPACE = 340;
  /** The open options panel, its margin and half a chip. */
  const OPTIONS_PANEL_SPACE = 352;
  /** Room the open options panel takes on the right. Small maps close it to show the places. */
  const reserveOptionsPanel = (mapWidth: number): number => {
    if (panelCoversMap.value && mapWidth < LAYERS_PANEL_MIN_WIDTH) isLayersPanelOpen.value = false;
    return panelCoversMap.value ? OPTIONS_PANEL_SPACE : 0;
  };
  /** Fit all places below the popup, which opens above the topmost one. */
  const fitObjectivePlaces = (map: L.Map, places: ObjectiveHitSource[]) => {
    const { x, y } = map.getSize();
    const side = x * 0.22;
    const popupSpace = Math.min(JUMP_POPUP_SPACE, y * 0.6);
    const right = Math.max(side, reserveOptionsPanel(x));
    jumpPopupSpace = popupSpace;
    const bounds = places.map((place) => {
      const { lat, lng } = objectiveCenter(place).getLatLng();
      return [lat, lng] as L.LatLngTuple;
    });
    withoutZoomSnap(map, () =>
      map.fitBounds(bounds, {
        paddingTopLeft: [side, popupSpace],
        paddingBottomRight: [right, OBJECTIVE_CHIP_SPACING * 2],
        animate: false,
      })
    );
  };
  /** Bring an objective into view and return the marker whose popup should open. */
  const frameObjective = (
    map: L.Map,
    objectiveId: string,
    marker: { getLatLng: () => L.LatLngExpression; showPopup: (pinned: boolean) => void }
  ): { showPopup: (pinned: boolean) => void } => {
    const places = getObjectivePlaces(map, objectiveId);
    if (places.length < 2) {
      zoomToObjective(objectiveId, marker.getLatLng());
      return marker;
    }
    fitObjectivePlaces(map, places);
    return places[0]!.control;
  };
  const activateObjectivePopup = (objectiveId: string, { zoom = false } = {}): boolean => {
    const markerData = objectiveMarkers.get(objectiveId);
    if (!markerData) return false;
    const map = mapInstance.value;
    const target = zoom && map ? frameObjective(map, objectiveId, markerData) : markerData;
    target.showPopup(true);
    jumpPopupSpace = null;
    // Opening the popup closes the previous one, which clears the previous jump.
    if (zoom) setJumpedObjective(objectiveId);
    return true;
  };
  const closeActivePopup = (): void => {
    if (activePinnedPopupCleanup) {
      activePinnedPopupCleanup();
    }
  };
  const hasLaidOutContainer = (instance: L.Map): boolean => {
    const size = instance.getSize();
    return size.x > 0 && size.y > 0;
  };
  const getViewState = (): MapViewState | null => {
    const instance = mapInstance.value;
    if (!instance || !hasLaidOutContainer(instance)) return null;
    const center = instance.getCenter();
    return { center: [center.lat, center.lng], zoom: instance.getZoom() };
  };
  const setViewState = (state: MapViewState): void => {
    const instance = mapInstance.value;
    if (!instance || !hasLaidOutContainer(instance)) return;
    if (instance.getZoom() === state.zoom) {
      instance.panTo(state.center, { animate: false });
      return;
    }
    withoutZoomSnap(instance, () => instance.setView(state.center, state.zoom, { animate: false }));
  };
  const getFloor = (): string => selectedFloor.value;
  defineExpose({
    activateObjectivePopup,
    objectiveDraw,
    closeActivePopup,
    refreshView,
    getViewState,
    setViewState,
    getFloor,
    setFloor,
  });
  // Emit before teardown, while the parent still listens.
  onBeforeUnmount(releaseMarkerHover);
  onUnmounted(() => {
    mapKeyboard.removeWindowListeners();
    window.removeEventListener(MAP_HELP_SEEN_EVENT, onMapHelpSeenElsewhere);
    clearKeyboardCursorHover();
    mapKeyboard.stop(true);
    teardownSvgReadyWatcher();
    hideScrollHint();
    if (mapInstance.value) {
      mapInstance.value.off('zoomend', updateCurrentMapZoom);
      mapInstance.value.off('zoomend', refreshZoneOutlines);
      mapInstance.value.off('zoomend', refreshObjectiveStacks);
      mapInstance.value.off('resize', updateCurrentMapZoom);
      mapInstance.value.off('click', closeOpenPin);
    }
    if (activePinnedPopupCleanup) {
      activePinnedPopupCleanup();
    }
    objectiveMarkers.clear();
    objectiveHitSources = [];
    zoneOutlines = [];
    clearMarkers();
  });
</script>
