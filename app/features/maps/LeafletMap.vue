<template>
  <div
    ref="mapSurfaceRef"
    tabindex="0"
    class="focus-visible:ring-primary-500 focus-visible:ring-offset-surface-900 @container relative isolate w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
    :class="{ 'flex h-full min-h-0 flex-col': props.fill }"
    @pointerdown.capture="focusMapSurface"
  >
    <div
      v-if="isMapUnavailable"
      class="bg-surface-900 flex w-full flex-col items-center justify-center rounded"
      :class="props.fill ? 'min-h-0 flex-1' : 'h-100 sm:h-125 lg:h-150'"
      :style="mapHeightStyle"
    >
      <UIcon name="i-mdi-map-marker-off" class="text-surface-500 mb-4 h-16 w-16" />
      <h3 class="text-surface-300 mb-2 text-lg font-semibold">
        {{ t('maps.not_available_title') }}
      </h3>
      <p class="text-surface-500 max-w-md text-center text-sm">
        {{
          t('maps.not_available_description', {
            mapName: props.map?.name || t('maps.placeholder'),
          })
        }}
      </p>
    </div>
    <template v-else>
      <div
        class="pointer-events-none absolute inset-2 z-1000 flex flex-wrap content-start items-start justify-between gap-2 @max-[30rem]:static @max-[30rem]:mb-2"
      >
        <MapFloorControl
          v-if="hasMultipleFloors"
          :floors="floors"
          :groups="floorGroups"
          :selected-floor="selectedFloor"
          @select="setFloor"
        />
        <div
          class="pointer-events-none order-first ml-auto flex max-h-full min-h-0 max-w-full flex-col items-end gap-2 pb-40 @max-[30rem]:w-full @max-[30rem]:pb-0 @min-[30rem]:order-last"
        >
          <div
            class="bg-surface-850/95 border-line-subtle pointer-events-auto flex max-w-full flex-wrap items-center gap-1 rounded-lg border p-1 shadow-lg"
            data-testid="map-toolbar"
          >
            <button
              v-if="layerGroups.length > 0"
              type="button"
              data-testid="map-layers-toggle"
              :aria-expanded="isLayersPanelOpen"
              :aria-controls="layersPanelId"
              class="focus-visible:ring-primary-500 focus-visible:ring-offset-surface-850 flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
              :class="isLayersPanelOpen ? MAP_BUTTON_ACTIVE_CLASS : MAP_BUTTON_INACTIVE_CLASS"
              @click="isLayersPanelOpen = !isLayersPanelOpen"
            >
              <UIcon name="i-mdi-layers-outline" class="h-4 w-4 shrink-0" />
              <span class="whitespace-nowrap">{{ t('maps.layers.title') }}</span>
              <span
                v-if="hiddenLayerCount > 0"
                data-testid="map-layers-hidden-count"
                class="bg-surface-700 text-surface-200 rounded-full px-1.5 py-px text-[10px] leading-4 tabular-nums"
              >
                {{ t('maps.layers.hidden_count', { count: hiddenLayerCount }) }}
              </span>
              <UIcon
                :name="isLayersPanelOpen ? 'i-mdi-chevron-up' : 'i-mdi-chevron-down'"
                class="h-4 w-4 shrink-0 opacity-70"
              />
            </button>
            <MapRaidPositionControl :session="props.raidPosition" />
            <MapSatelliteToggle
              :available="satelliteAvailable"
              :active="satelliteActive"
              :disabled="satelliteToggleDisabled"
              :failed="satelliteLoadFailed"
              @toggle="toggleSatellite"
            />
            <div v-if="layerGroups.length > 0" class="mx-1 h-6 w-px bg-white/10" />
            <div class="flex items-center gap-1">
              <AppTooltip
                :text="t('settings.interface.maps.colors.title')"
                :disabled="mapColorsOpen"
                :content="{ side: 'bottom' }"
              >
                <UPopover
                  v-model:open="mapColorsOpen"
                  arrow
                  :content="{ align: 'end', side: 'bottom', sideOffset: 8 }"
                  @update:open="onPopoverOpenChange('colors', $event)"
                >
                  <button
                    :ref="(el) => (popoverTriggers.colors = el as HTMLElement | null)"
                    type="button"
                    :aria-label="t('settings.interface.maps.colors.title')"
                    class="focus-visible:ring-primary-500 focus-visible:ring-offset-surface-850 flex h-8 w-8 items-center justify-center rounded-md border transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2"
                    :class="
                      mapColorsOpen
                        ? MAP_BUTTON_ACTIVE_CLASS
                        : 'text-surface-300 hover:text-surface-100 hover:bg-state-hover border-transparent'
                    "
                  >
                    <UIcon name="i-mdi-palette" class="h-4 w-4" />
                  </button>
                  <template #content>
                    <div class="w-80 space-y-3 p-3 md:w-96">
                      <div class="flex items-start justify-between gap-3">
                        <div class="space-y-0.5">
                          <p class="text-surface-200 text-xs font-semibold tracking-wide uppercase">
                            {{ t('settings.interface.maps.colors.title') }}
                          </p>
                          <p class="text-surface-400 text-xs">
                            {{ t('settings.interface.maps.colors.description') }}
                          </p>
                        </div>
                        <UButton
                          color="neutral"
                          size="xs"
                          variant="ghost"
                          @click="preferencesStore.resetMapMarkerColors()"
                        >
                          {{ t('common.reset') }}
                        </UButton>
                      </div>
                      <MapObjectiveColorControls class="border-surface-700 border-b pb-3" />
                      <MapMarkerColorControls compact />
                    </div>
                  </template>
                </UPopover>
              </AppTooltip>
              <AppTooltip
                :text="t('maps.map_settings')"
                :disabled="mapSettingsOpen"
                :content="{ side: 'bottom' }"
              >
                <UPopover
                  v-model:open="mapSettingsOpen"
                  arrow
                  :content="{ align: 'end', side: 'bottom', sideOffset: 8 }"
                  @update:open="onPopoverOpenChange('settings', $event)"
                >
                  <button
                    :ref="(el) => (popoverTriggers.settings = el as HTMLElement | null)"
                    type="button"
                    :aria-label="t('maps.map_settings')"
                    class="focus-visible:ring-primary-500 focus-visible:ring-offset-surface-850 flex h-8 w-8 items-center justify-center rounded-md border transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2"
                    :class="
                      mapSettingsOpen
                        ? MAP_BUTTON_ACTIVE_CLASS
                        : 'text-surface-300 hover:text-surface-100 hover:bg-state-hover border-transparent'
                    "
                  >
                    <UIcon name="i-mdi-cog" class="h-4 w-4" />
                  </button>
                  <template #content>
                    <div class="w-56 space-y-2 p-3">
                      <p class="text-surface-200 text-xs font-semibold tracking-wide uppercase">
                        {{ t('maps.map_settings') }}
                      </p>
                      <div class="space-y-2">
                        <div class="space-y-1">
                          <div
                            class="text-surface-400 flex items-center justify-between text-[10px] font-semibold uppercase"
                          >
                            <span>{{ t('common.zoom_speed') }}</span>
                            <span class="text-surface-200 tabular-nums">{{ zoomSpeedLabel }}</span>
                          </div>
                          <input
                            v-model.number="mapZoomSpeed"
                            type="range"
                            :min="ZOOM_SPEED_MIN"
                            :max="ZOOM_SPEED_MAX"
                            step="0.1"
                            class="accent-primary-500 h-1.5 w-full cursor-pointer"
                            :aria-label="t('common.zoom_speed')"
                          />
                        </div>
                        <div class="space-y-1">
                          <div
                            class="text-surface-400 flex items-center justify-between text-[10px] font-semibold uppercase"
                          >
                            <span>{{ t('common.pan_speed') }}</span>
                            <span class="text-surface-200 tabular-nums">{{ panSpeedLabel }}</span>
                          </div>
                          <input
                            v-model.number="mapPanSpeed"
                            type="range"
                            :min="PAN_SPEED_MIN"
                            :max="PAN_SPEED_MAX"
                            step="0.1"
                            class="accent-primary-500 h-1.5 w-full cursor-pointer"
                            :aria-label="t('common.pan_speed')"
                          />
                        </div>
                        <div class="space-y-1">
                          <div
                            class="text-surface-400 flex items-center justify-between text-[10px] font-semibold uppercase"
                          >
                            <span>{{ t('common.zone_opacity') }}</span>
                            <span class="text-surface-200 tabular-nums">
                              {{ zoneOpacityLabel }}
                            </span>
                          </div>
                          <input
                            v-model.number="mapZoneOpacity"
                            type="range"
                            :min="ZONE_OPACITY_MIN"
                            :max="ZONE_OPACITY_MAX"
                            step="0.01"
                            class="accent-primary-500 h-1.5 w-full cursor-pointer"
                            :aria-label="t('common.zone_opacity')"
                          />
                        </div>
                        <div class="flex items-center justify-between">
                          <span class="text-surface-400 text-[10px] font-semibold uppercase">
                            {{ t('maps.tooltip_density') }}
                          </span>
                          <button
                            type="button"
                            class="rounded px-2 py-0.5 text-[10px] font-medium transition-colors"
                            :class="
                              mapTooltipDensity === 'compact'
                                ? 'bg-surface-600 text-surface-100'
                                : 'bg-surface-800 text-surface-400 hover:text-surface-200'
                            "
                            :aria-label="t('maps.aria.tooltip_density')"
                            @click="
                              mapTooltipDensity =
                                mapTooltipDensity === 'compact' ? 'default' : 'compact'
                            "
                          >
                            {{
                              mapTooltipDensity === 'compact'
                                ? t('common.compact')
                                : t('common.default')
                            }}
                          </button>
                        </div>
                      </div>
                    </div>
                  </template>
                </UPopover>
              </AppTooltip>
              <AppTooltip
                :text="t('maps.help.title')"
                :disabled="mapHelpOpen"
                :content="{ side: 'bottom' }"
              >
                <UPopover
                  v-model:open="mapHelpOpen"
                  arrow
                  :content="{ align: 'end', side: 'bottom', sideOffset: 8 }"
                  @update:open="onPopoverOpenChange('help', $event)"
                >
                  <button
                    :ref="(el) => (popoverTriggers.help = el as HTMLElement | null)"
                    type="button"
                    data-testid="map-help-toggle"
                    :aria-label="t('maps.help.title')"
                    class="focus-visible:ring-primary-500 focus-visible:ring-offset-surface-850 relative flex h-8 w-8 items-center justify-center rounded-md border transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2"
                    :class="
                      mapHelpOpen
                        ? MAP_BUTTON_ACTIVE_CLASS
                        : 'text-surface-300 hover:text-surface-100 hover:bg-state-hover border-transparent'
                    "
                  >
                    <span
                      v-if="!mapHelpSeen"
                      data-testid="map-help-unseen-dot"
                      class="bg-primary-400 absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full"
                    />
                    <UIcon name="i-mdi-help-circle-outline" class="h-4 w-4" />
                  </button>
                  <template #content>
                    <div class="w-80 space-y-2.5 p-3">
                      <p class="text-surface-200 text-xs font-semibold tracking-wide uppercase">
                        {{ t('maps.help.title') }}
                      </p>
                      <div class="grid grid-cols-2 gap-x-3 gap-y-2.5">
                        <div class="space-y-1">
                          <p
                            class="text-surface-400 text-[10px] font-semibold tracking-wide uppercase"
                          >
                            {{ t('maps.help.groups.navigate') }}
                          </p>
                          <i18n-t
                            keypath="maps.help.pan"
                            tag="p"
                            scope="global"
                            class="text-surface-300 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px]"
                          >
                            <template #keys>
                              <kbd
                                class="bg-surface-700 text-surface-200 rounded px-1 py-0.5 font-mono text-[10px]"
                              >
                                {{ 'WASD' }}
                              </kbd>
                              <span>/</span>
                              <kbd
                                class="bg-surface-700 text-surface-200 rounded px-1 py-0.5 font-mono text-[10px]"
                              >
                                {{ '←↑↓→' }}
                              </kbd>
                            </template>
                          </i18n-t>
                          <i18n-t
                            keypath="maps.help.zoom"
                            tag="p"
                            scope="global"
                            class="text-surface-300 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px]"
                          >
                            <template #keys>
                              <kbd
                                class="bg-surface-700 text-surface-200 rounded px-1 py-0.5 font-mono text-[10px]"
                              >
                                {{ 'Shift' }}
                              </kbd>
                              <kbd
                                class="bg-surface-700 text-surface-200 rounded px-1 py-0.5 font-mono text-[10px]"
                              >
                                {{ 'Scroll' }}
                              </kbd>
                              <span>/</span>
                              <kbd
                                class="bg-surface-700 text-surface-200 rounded px-1 py-0.5 font-mono text-[10px]"
                              >
                                {{ 'Q/E' }}
                              </kbd>
                            </template>
                          </i18n-t>
                          <i18n-t
                            keypath="maps.help.reset"
                            tag="p"
                            scope="global"
                            class="text-surface-300 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px]"
                          >
                            <template #key>
                              <kbd
                                class="bg-surface-700 text-surface-200 rounded px-1 py-0.5 font-mono text-[10px]"
                              >
                                {{ 'R' }}
                              </kbd>
                            </template>
                          </i18n-t>
                        </div>
                        <div class="space-y-1">
                          <div v-if="hasMultipleFloors" class="space-y-1">
                            <p
                              class="text-surface-400 text-[10px] font-semibold tracking-wide uppercase"
                            >
                              {{ t('maps.help.groups.floors') }}
                            </p>
                            <i18n-t
                              keypath="maps.help.cycle_floors"
                              tag="p"
                              scope="global"
                              class="text-surface-300 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px]"
                            >
                              <template #keys>
                                <kbd
                                  class="bg-surface-700 text-surface-200 rounded px-1 py-0.5 font-mono text-[10px]"
                                >
                                  {{ 'Ctrl' }}
                                </kbd>
                                <kbd
                                  class="bg-surface-700 text-surface-200 rounded px-1 py-0.5 font-mono text-[10px]"
                                >
                                  {{ 'Scroll' }}
                                </kbd>
                              </template>
                            </i18n-t>
                            <p class="text-surface-400 text-[11px]">
                              {{ t('maps.help.floor_panel') }}
                            </p>
                          </div>
                          <p
                            class="text-surface-400 pt-1 text-[10px] font-semibold tracking-wide uppercase"
                          >
                            {{ t('maps.help.groups.interact') }}
                          </p>
                          <i18n-t
                            keypath="maps.help.click_at_cursor"
                            tag="p"
                            scope="global"
                            class="text-surface-300 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px]"
                          >
                            <template #key>
                              <kbd
                                class="bg-surface-700 text-surface-200 rounded px-1 py-0.5 font-mono text-[10px]"
                              >
                                {{ 'F' }}
                              </kbd>
                            </template>
                          </i18n-t>
                          <i18n-t
                            keypath="maps.help.copy_coordinates"
                            tag="p"
                            scope="global"
                            class="text-surface-300 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px]"
                          >
                            <template #key>
                              <kbd
                                class="bg-surface-700 text-surface-200 rounded px-1 py-0.5 font-mono text-[10px]"
                              >
                                {{ 'C' }}
                              </kbd>
                            </template>
                          </i18n-t>
                          <p class="text-surface-300 text-[11px]">
                            {{ t('maps.help.click_marker') }}
                          </p>
                        </div>
                        <div class="col-span-2 space-y-1">
                          <p
                            class="text-surface-400 text-[10px] font-semibold tracking-wide uppercase"
                          >
                            {{ t('maps.help.groups.view') }}
                          </p>
                          <p class="text-surface-300 text-[11px]">
                            {{ t('maps.help.fullscreen') }}
                          </p>
                          <p class="text-surface-300 text-[11px]">
                            {{ t('maps.help.resize') }}
                          </p>
                          <p class="text-surface-300 text-[11px]">
                            {{ t('maps.help.coordinates') }}
                          </p>
                        </div>
                      </div>
                    </div>
                  </template>
                </UPopover>
              </AppTooltip>
            </div>
          </div>
          <MapLayersPanel
            v-if="isLayersPanelOpen && layerGroups.length > 0"
            :id="layersPanelId"
            v-model:always-show-names="alwaysShowNames"
            :groups="layerGroups"
            :boss-spawns="props.map.bossSpawns"
            :objective-kind-colors="objectiveKindColors"
            @toggle="toggleLayer"
            @show-all="showAllLayers"
          />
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
        data-testid="map-viewport"
      >
        <div
          ref="mapContainer"
          class="bg-surface-900 w-full rounded ring-1 ring-white/10 ring-inset"
          :class="props.fill ? 'h-full' : 'h-100 sm:h-125 lg:h-150'"
          :style="mapHeightStyle"
        />
        <div
          class="pointer-events-none absolute bottom-2 left-2 z-650 flex max-w-[calc(100%-4rem)] flex-col items-start gap-1"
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
            v-if="artworkAttribution && isWebUrl(artworkAttribution.url)"
            :href="artworkAttribution.url"
            target="_blank"
            rel="noopener noreferrer"
            class="text-surface-300 pointer-events-auto rounded bg-black/70 px-1.5 py-0.5 text-[10px] leading-snug underline-offset-2 hover:underline"
          >
            {{ t('maps.basemap_credit', { name: artworkAttribution.name }) }}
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
          class="bg-surface-850/95 border-line absolute right-2 bottom-2 z-1000 flex flex-col overflow-hidden rounded-md border shadow-lg"
        >
          <AppTooltip :text="t('maps.tooltips.zoom_in')" :kbds="['E']">
            <button
              type="button"
              data-testid="map-zoom-in"
              :disabled="!canZoomIn"
              :aria-label="t('maps.tooltips.zoom_in')"
              class="focus-visible:ring-primary-500 text-surface-200 hover:text-surface-50 focus-visible:ring-offset-surface-850 disabled:hover:text-surface-200 hover:bg-state-hover flex h-9 w-9 items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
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
              class="focus-visible:ring-primary-500 text-surface-200 hover:text-surface-50 focus-visible:ring-offset-surface-850 disabled:hover:text-surface-200 hover:bg-state-hover flex h-9 w-9 items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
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
              class="focus-visible:ring-primary-500 text-surface-200 hover:text-surface-50 focus-visible:ring-offset-surface-850 hover:bg-state-hover flex h-9 w-9 items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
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
                class="focus-visible:ring-primary-500 text-surface-200 hover:text-surface-50 focus-visible:ring-offset-surface-850 hover:bg-state-hover flex h-9 w-9 items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                @click="emit('toggle-fullscreen')"
              >
                <UIcon
                  :name="props.isFullscreen ? 'i-mdi-fullscreen-exit' : 'i-mdi-fullscreen'"
                  class="h-4.5 w-4.5"
                />
              </button>
            </AppTooltip>
          </template>
        </div>
        <div
          v-if="showFirstUseHint"
          data-testid="map-first-use-hint"
          class="bg-surface-850/95 border-line absolute bottom-3 left-1/2 z-1001 w-max max-w-[calc(100%-1.5rem)] -translate-x-1/2 rounded-lg border p-3 shadow-xl"
        >
          <p class="text-surface-100 text-xs font-semibold">{{ t('maps.hint.title') }}</p>
          <p class="text-surface-300 mt-1 text-xs">
            {{ hasMultipleFloors ? t('maps.hint.summary_multi_floor') : t('maps.hint.summary') }}
          </p>
          <div class="mt-2.5 flex items-center gap-3">
            <button
              type="button"
              class="bg-primary-500 light:bg-primary-800 hover:bg-primary-400 light:hover:bg-primary-900 text-surface-950 rounded px-3 py-1 text-xs font-semibold transition-colors"
              data-testid="map-hint-dismiss"
              @click="dismissFirstUseHint"
            >
              {{ t('common.got_it') }}
            </button>
            <button
              type="button"
              class="text-primary-300 hover:text-primary-200 text-xs font-medium underline-offset-2 transition-colors hover:underline"
              data-testid="map-hint-all-controls"
              @click="openHelpFromHint"
            >
              {{ t('maps.hint.all_controls') }}
            </button>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
<script setup lang="ts">
  import 'leaflet/dist/leaflet.css';
  import { useElementSize, useStorage } from '@vueuse/core';
  import { createApp, render } from 'vue';
  import { type MapViewState, useLeafletMap, withoutZoomSnap } from '@/composables/useLeafletMap';
  import {
    mapObjectiveCategory,
    type MapObjectiveCategory,
  } from '@/composables/useMapObjectiveMarks';
  import { useExtractRuleData } from '@/features/maps/composables/useExtractRuleData';
  import {
    MAP_BUTTON_ACTIVE_CLASS,
    MAP_BUTTON_INACTIVE_CLASS,
    PAN_SPEED_MAX,
    PAN_SPEED_MIN,
    ZONE_OPACITY_MAX,
    ZONE_OPACITY_MIN,
    ZOOM_SPEED_MAX,
    ZOOM_SPEED_MIN,
    useLeafletMapControls,
  } from '@/features/maps/composables/useLeafletMapControls';
  import { useRaidPositionMarker } from '@/features/maps/composables/useRaidPositionMarker';
  import LeafletObjectiveStack from '@/features/maps/LeafletObjectiveStack.vue';
  import LeafletObjectiveTooltip from '@/features/maps/LeafletObjectiveTooltip.vue';
  import MapBossSpawnDetails from '@/features/maps/MapBossSpawnDetails.vue';
  import MapCursorCoordinates from '@/features/maps/MapCursorCoordinates.vue';
  import MapFloorControl from '@/features/maps/MapFloorControl.vue';
  import MapLayersPanel from '@/features/maps/MapLayersPanel.vue';
  import MapMarkerColorControls from '@/features/maps/MapMarkerColorControls.vue';
  import MapObjectiveColorControls from '@/features/maps/MapObjectiveColorControls.vue';
  import MapRaidPositionControl from '@/features/maps/MapRaidPositionControl.vue';
  import MapSatelliteToggle from '@/features/maps/MapSatelliteToggle.vue';
  import { getBossPins, type BossPin } from '@/features/maps/utils/bossSpawnLocations';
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
    type MapElevation,
  } from '@/features/maps/utils/mapElevation';
  import {
    buildMapLayerGroups,
    countHiddenLayers,
    type MapLayerItem,
  } from '@/features/maps/utils/mapLayerGroups';
  import { isSavedMapLayerKey } from '@/features/maps/utils/mapLayerVisibility';
  import {
    createMapPinElement,
    dimOffFloorPin,
    getExtractGlyphKind,
    MAP_MARKER_GLYPH_COLOR_KEYS,
    MAP_PIN_ICON_CLASS,
    type MapMarkerGlyphKind,
  } from '@/features/maps/utils/markerGlyphs';
  import { getMarksHash, type MapMark } from '@/features/maps/utils/marksHash';
  import {
    getObjectiveTypeColors,
    MAP_OBJECTIVE_PALETTES,
  } from '@/features/maps/utils/objectiveColors';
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
    focusStackWhenPopupAttached as scheduleStackFocus,
    restoreMapFocusAfterPopupClose,
    selectStackedObjective,
    type ObjectivePopupControl,
    type ObjectiveStackEntry,
  } from '@/features/maps/utils/objectiveStack';
  import { zoneOutlineStyle, zoneScreenSize } from '@/features/maps/utils/objectiveZoneOutline';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { isEditableTarget } from '@/utils/editableTarget';
  import { isWebUrl } from '@/utils/externalUrl';
  import { useLocaleNumberFormatter } from '@/utils/formatters';
  import { logger } from '@/utils/logger';
  import { clusterSpawns } from '@/utils/mapClustering';
  import {
    gameToLatLng,
    outlineToLatLngArray,
    isValidMapSvgConfig,
    isValidMapTileConfig,
  } from '@/utils/mapCoordinates';
  import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
  import type { MapTaskVisibilityActions } from '@/features/maps/utils/mapTaskVisibility';
  import type { TarkovMap } from '@/types/tarkov';
  import type L from 'leaflet';
  const MAP_CONTROLS_HINT_KEY = 'mapControlsHintSeen';
  const MAP_HELP_SEEN_KEY = 'mapHelpSeen';
  const MAP_HELP_SEEN_EVENT = 'map-help-seen';
  const mapControlsHintSeen = ref(false);
  const mapHelpSeen = ref(false);
  const onMapHelpSeenElsewhere = () => {
    mapHelpSeen.value = true;
  };
  onMounted(() => {
    try {
      mapControlsHintSeen.value = window.localStorage.getItem(MAP_CONTROLS_HINT_KEY) === 'true';
      mapHelpSeen.value = window.localStorage.getItem(MAP_HELP_SEEN_KEY) === 'true';
    } catch (error) {
      logger.warn('[LeafletMap] Failed to read map hint flags:', error);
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
  const dismissMapControlsHint = () => {
    mapControlsHintSeen.value = true;
    try {
      window.localStorage.setItem(MAP_CONTROLS_HINT_KEY, 'true');
    } catch (error) {
      logger.warn('[LeafletMap] Failed to persist map controls hint flag:', error);
    }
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
  const mapHeightStyle = computed(() => {
    if (props.fill) return undefined;
    if (typeof props.height !== 'number' || Number.isNaN(props.height)) return undefined;
    return { height: `${props.height}px` };
  });
  const isMapUnavailable = computed(() => {
    return props.map?.unavailable === true;
  });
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
  const {
    mapInstance,
    leaflet,
    selectedFloor,
    floors,
    hasMultipleFloors,
    isLoading,
    satelliteAvailable,
    satelliteActive,
    satelliteToggleDisabled,
    satelliteLoadFailed,
    artworkAttribution,
    toggleSatellite,
    objectiveLayer,
    extractLayer,
    spawnLayer,
    transitLayer,
    bossLayer,
    setFloor,
    refreshView,
    getFitZoom,
    clearMarkers,
  } = useLeafletMap({
    containerRef: mapContainer,
    map: toRef(props, 'map'),
    initialView: props.initialView ?? null,
    initialFloor: props.initialFloor,
  });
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
    elevationLabel: (delta) =>
      t(delta > 0 ? 'maps.elevation.above' : 'maps.elevation.below', { count: Math.abs(delta) }),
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
  const SPAWN_CLUSTER_ZOOM_THRESHOLD = 3.5;
  const SPAWN_CLUSTER_GRID_SIZE = 50;
  const SPAWN_CLUSTER_MIN_RADIUS = 6;
  const SPAWN_CLUSTER_MAX_RADIUS = 14;
  const MARKER_SVG_LOAD_DELAY_MS = 500;
  const {
    hasTransits,
    mapTransits,
    showTransits,
    showBossSpawns,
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
    panSpeedLabel,
    showPmcExtracts,
    showPmcSpawns,
    showScavExtracts,
    showSharedExtracts,
    showCoopExtracts,
    zoomSpeedLabel,
    zoneOpacityLabel,
  } = useLeafletMapControls({
    map: toRef(props, 'map'),
    preferencesStore,
    showExtracts: props.showExtracts,
    showPmcExtracts: props.showPmcExtracts,
    showPmcSpawns: props.showPmcSpawns,
    showScavExtracts: props.showScavExtracts,
    gameMode: currentGameMode,
  });
  const mapColorsOpen = ref(false);
  const mapSettingsOpen = ref(false);
  const mapHelpOpen = ref(false);
  const popoverTriggers = { colors: null, settings: null, help: null } as Record<
    'colors' | 'settings' | 'help',
    HTMLElement | null
  >;
  let lastUserOpenedPopover: 'colors' | 'settings' | 'help' | null = null;
  const onPopoverOpenChange = (key: 'colors' | 'settings' | 'help', isOpen: boolean) => {
    if (isOpen) {
      lastUserOpenedPopover = key;
      return;
    }
    if (lastUserOpenedPopover !== key) return;
    lastUserOpenedPopover = null;
    nextTick(() => popoverTriggers[key]?.focus());
  };
  watch(mapHelpOpen, (isOpen) => {
    if (!isOpen) return;
    markMapHelpSeen();
  });
  watch([mapColorsOpen, mapSettingsOpen, mapHelpOpen], ([colors, settings, help]) => {
    if (colors) {
      mapSettingsOpen.value = false;
      mapHelpOpen.value = false;
    } else if (settings) {
      mapColorsOpen.value = false;
      mapHelpOpen.value = false;
    } else if (help) {
      mapColorsOpen.value = false;
      mapSettingsOpen.value = false;
    }
  });
  const layersPanelId = `map-layers-${useId()}`;
  const hasRenderConfig = computed(
    () => isValidMapSvgConfig(props.map.svg) || isValidMapTileConfig(props.map.tile)
  );
  const bossPins = computed(() =>
    showBossSpawns.value && hasRenderConfig.value ? getBossPins(props.map) : []
  );
  const appContext = getCurrentInstance()!.appContext;
  const layerGroups = computed(() =>
    buildMapLayerGroups({
      t,
      colors: mapColors.value,
      objectiveColorMode: preferencesStore.getMapObjectiveColorMode,
      objectives: {
        self: mapShowSelfObjectives,
        pinned: mapShowPinnedObjectives,
        team: mapShowTeamObjectives,
      },
      extracts: {
        pmc: showPmcExtracts,
        scav: showScavExtracts,
        shared: showSharedExtracts,
        coop: showCoopExtracts,
      },
      transit: showTransits,
      spawns: showPmcSpawns,
      bosses: showBossSpawns,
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
      },
    })
  );
  const hiddenLayerCount = computed(() => countHiddenLayers(layerGroups.value));
  /** The Objective icons key shows type colors only while chips are colored by type. */
  const objectiveKindColors = computed(() =>
    preferencesStore.getMapObjectiveColorMode === 'type'
      ? getObjectiveTypeColors(MAP_OBJECTIVE_PALETTES[preferencesStore.getMapObjectivePalette])
      : null
  );
  const extractRuleData = useExtractRuleData();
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
    layerGroups.value.forEach((group) => group.items.forEach(showLayer));
  };
  const showLayer = (item: MapLayerItem) => {
    // Every row is saved, including ones already visible by default, so a later default change
    // cannot hide what the user chose to show.
    if (!item.visible.value) item.visible.value = true;
    rememberLayer(item);
  };
  // The panel opens by default where there is room beside the map, and stays closed on narrow
  // screens where it would push the map down. An explicit open/close choice is remembered.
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
  const LAYERS_PANEL_MIN_WIDTH = 480;
  const isLayersPanelOpen = computed({
    get: () => layersPanelPreference.value ?? mapSurfaceWidth.value >= LAYERS_PANEL_MIN_WIDTH,
    set: (open: boolean) => {
      layersPanelPreference.value = open;
    },
  });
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
    refitLocationPopups(extractLayer.value);
    // Resize can refit the whole map after the Leaflet resize event and override popup auto-pan.
    void nextTick(() => refitLocationPopups(bossLayer.value));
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
  const showFirstUseHint = computed(() => {
    return !mapControlsHintSeen.value && !isLoading.value && Boolean(mapInstance.value);
  });
  const dismissFirstUseHint = () => {
    dismissMapControlsHint();
  };
  const openHelpFromHint = () => {
    dismissMapControlsHint();
    mapHelpOpen.value = true;
  };
  let firstUseHintListeners: { instance: L.Map; dismiss: () => void } | null = null;
  watch(
    showFirstUseHint,
    (visible) => {
      if (visible) {
        const instance = mapInstance.value;
        if (!instance) return;
        const dismiss = () => dismissMapControlsHint();
        firstUseHintListeners = { instance, dismiss };
        instance.on('dragstart', dismiss);
        instance.on('zoomstart', dismiss);
        return;
      }
      if (firstUseHintListeners) {
        firstUseHintListeners.instance.off('dragstart', firstUseHintListeners.dismiss);
        firstUseHintListeners.instance.off('zoomstart', firstUseHintListeners.dismiss);
        firstUseHintListeners = null;
      }
    },
    { immediate: true }
  );
  const pressedMapKeys = new Set<'up' | 'down' | 'left' | 'right' | 'zoom-in' | 'zoom-out'>();
  let mapKeyboardFrameId: number | null = null;
  let mapKeyboardLastTick = 0;
  let keyboardCursorHoverTarget: Element | null = null;
  const MAP_KEYBOARD_PAN_SPEED = 225;
  const MAP_KEYBOARD_ZOOM_SPEED = 1.7;
  const normalizeMapControlKey = (
    key: string,
    code?: string
  ): 'up' | 'down' | 'left' | 'right' | 'zoom-in' | 'zoom-out' | null => {
    const normalizedKey = key.toLowerCase();
    switch (normalizedKey) {
      case 'w':
      case 'arrowup':
        return 'up';
      case 's':
      case 'arrowdown':
        return 'down';
      case 'a':
      case 'arrowleft':
        return 'left';
      case 'd':
      case 'arrowright':
        return 'right';
      case 'e':
        return 'zoom-in';
      case 'q':
        return 'zoom-out';
      default:
        break;
    }
    switch (code) {
      case 'KeyW':
        return 'up';
      case 'KeyS':
        return 'down';
      case 'KeyA':
        return 'left';
      case 'KeyD':
        return 'right';
      case 'KeyE':
        return 'zoom-in';
      case 'KeyQ':
        return 'zoom-out';
      default:
        return null;
    }
  };
  const isMapKeyboardActive = (): boolean => {
    if (!mapInstance.value) return false;
    const mapSurface = mapSurfaceRef.value;
    if (!mapSurface) return false;
    const activeElement = document.activeElement;
    return activeElement instanceof HTMLElement && mapSurface.contains(activeElement);
  };
  const stopMapKeyboardLoop = (clearKeys = false) => {
    if (mapKeyboardFrameId !== null) {
      window.cancelAnimationFrame(mapKeyboardFrameId);
      mapKeyboardFrameId = null;
    }
    mapKeyboardLastTick = 0;
    if (clearKeys) {
      pressedMapKeys.clear();
    }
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
  const applyMapKeyboardStep = (elapsedMs: number) => {
    const instance = mapInstance.value;
    if (!instance || !pressedMapKeys.size) return;
    const panDelta = MAP_KEYBOARD_PAN_SPEED * mapPanSpeed.value * (elapsedMs / 1000);
    const zoomDelta = MAP_KEYBOARD_ZOOM_SPEED * mapZoomSpeed.value * (elapsedMs / 1000);
    let panX = 0;
    let panY = 0;
    const moveUp = pressedMapKeys.has('up');
    const moveDown = pressedMapKeys.has('down');
    const moveLeft = pressedMapKeys.has('left');
    const moveRight = pressedMapKeys.has('right');
    if (moveUp && !moveDown) panY -= panDelta;
    if (moveDown && !moveUp) panY += panDelta;
    if (moveLeft && !moveRight) panX -= panDelta;
    if (moveRight && !moveLeft) panX += panDelta;
    if (panX !== 0 || panY !== 0) {
      instance.panBy([panX, panY], {
        animate: false,
        noMoveStart: true,
      });
    }
    const zoomIn = pressedMapKeys.has('zoom-in');
    const zoomOut = pressedMapKeys.has('zoom-out');
    if ((zoomIn && zoomOut) || (!zoomIn && !zoomOut)) {
      syncKeyboardCursorHover();
      return;
    }
    const currentZoom = instance.getZoom();
    const minZoom = Number.isFinite(instance.getMinZoom()) ? instance.getMinZoom() : currentZoom;
    const maxZoom = Number.isFinite(instance.getMaxZoom()) ? instance.getMaxZoom() : currentZoom;
    let nextZoom = currentZoom;
    if (zoomIn) {
      nextZoom = Math.min(maxZoom, currentZoom * (1 + zoomDelta));
    } else {
      nextZoom = Math.max(minZoom, currentZoom / (1 + zoomDelta));
    }
    if (nextZoom === currentZoom) {
      syncKeyboardCursorHover();
      return;
    }
    const container = instance.getContainer();
    const center = instance.containerPointToLatLng([
      container.clientWidth / 2,
      container.clientHeight / 2,
    ]);
    const originalZoomSnap = instance.options.zoomSnap ?? 0;
    instance.options.zoomSnap = 0;
    try {
      instance.setZoomAround(center, nextZoom, { animate: false });
    } finally {
      instance.options.zoomSnap = originalZoomSnap;
    }
    syncKeyboardCursorHover();
  };
  const runMapKeyboardLoop = (timestamp: number) => {
    if (!isMapKeyboardActive() || !pressedMapKeys.size) {
      clearKeyboardCursorHover();
      showKeyboardCursor.value = false;
      stopMapKeyboardLoop(true);
      return;
    }
    const elapsedMs = mapKeyboardLastTick ? Math.min(48, timestamp - mapKeyboardLastTick) : 16;
    mapKeyboardLastTick = timestamp;
    applyMapKeyboardStep(elapsedMs);
    mapKeyboardFrameId = window.requestAnimationFrame(runMapKeyboardLoop);
  };
  const startMapKeyboardLoop = () => {
    if (mapKeyboardFrameId !== null) return;
    mapKeyboardLastTick = 0;
    mapKeyboardFrameId = window.requestAnimationFrame(runMapKeyboardLoop);
  };
  const focusMapSurface = () => {
    clearKeyboardCursorHover();
    showKeyboardCursor.value = false;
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
  const onGlobalMapKeydown = (event: KeyboardEvent) => {
    const normalizedKey = event.key.toLowerCase();
    const normalizedCode = event.code.toLowerCase();
    if (normalizedKey === 'f' || normalizedCode === 'keyf') {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;
      if (!isMapKeyboardActive()) return;
      event.preventDefault();
      showKeyboardCrosshair();
      syncKeyboardCursorHover();
      if (event.repeat) return;
      triggerCenterMapClick();
      return;
    }
    if (normalizedKey === 'r' || normalizedCode === 'keyr') {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;
      if (!isMapKeyboardActive()) return;
      event.preventDefault();
      showKeyboardCrosshair();
      if (event.repeat) return;
      refreshView();
      window.requestAnimationFrame(syncKeyboardCursorHover);
      return;
    }
    const controlKey = normalizeMapControlKey(event.key, event.code);
    if (!controlKey) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (isEditableTarget(event.target)) return;
    if (!isMapKeyboardActive()) return;
    event.preventDefault();
    showKeyboardCrosshair();
    syncKeyboardCursorHover();
    pressedMapKeys.add(controlKey);
    startMapKeyboardLoop();
  };
  const onGlobalMapKeyup = (event: KeyboardEvent) => {
    const controlKey = normalizeMapControlKey(event.key, event.code);
    if (!controlKey) return;
    pressedMapKeys.delete(controlKey);
    if (!pressedMapKeys.size) {
      stopMapKeyboardLoop();
    }
  };
  const onMapWindowBlur = () => {
    clearKeyboardCursorHover();
    showKeyboardCursor.value = false;
    stopMapKeyboardLoop(true);
  };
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
  const waitForSvgAndUpdateMarkers = (instance: L.Map) => {
    teardownSvgReadyWatcher();
    if (!isValidMapSvgConfig(props.map.svg)) {
      updateMarkers();
      return;
    }
    const finalizeUpdate = () => {
      teardownSvgReadyWatcher();
      updateMarkers();
    };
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
  type ObjectiveHitSource =
    | {
        kind: 'zone';
        objectiveId: string;
        latLngs: L.LatLngExpression[];
        area: number;
        polygon: L.Polygon;
        centerMarker: L.CircleMarker;
        control: ObjectivePopupControl;
      }
    | {
        kind: 'point';
        objectiveId: string;
        marker: L.CircleMarker;
        control: ObjectivePopupControl;
      };
  let objectiveHitSources: ObjectiveHitSource[] = [];
  const toHitShape = (map: L.Map, source: ObjectiveHitSource): ObjectiveHitShape => {
    const project = (latLng: L.LatLngExpression) => map.latLngToContainerPoint(latLng);
    if (source.kind === 'zone') {
      return projectObjectiveHitShape(
        {
          kind: 'zone',
          objectiveId: source.objectiveId,
          ring: source.latLngs,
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
    component: typeof LeafletObjectiveTooltip | typeof LeafletObjectiveStack,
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
  const mountObjectiveTooltip = (objectiveId: string, onClose: () => void) =>
    mountPopupContent(LeafletObjectiveTooltip, {
      objectiveId,
      onClose,
      taskVisibilityActions: props.taskVisibilityActions,
    });
  const mountObjectiveStack = (
    objectiveIds: string[],
    onSelect: (objectiveId: string) => void,
    onClose: () => void
  ): MountedPopupContent =>
    mountPopupContent(LeafletObjectiveStack, { objectiveIds, onSelect, onClose });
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
      chip?.classList.toggle('is-selected', selected);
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
      setLayerSelected(false);
      if (activePinnedPopupCleanup === unpinAndHide) {
        activePinnedPopupCleanup = null;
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
    const control: ObjectivePopupControl = { showPopup: (pinned) => showPopup(pinned) };
    const mountLayerPopup = (pinned: boolean, entries: ObjectiveStackEntry[]) => {
      if (entries.length < 2) return mountObjectiveTooltip(objectiveId, unpinAndHide);
      const onSelect = (id: string) => selectStackedObjective(entries, id, unpinAndHide);
      return mountObjectiveStack(
        entries.map((entry) => entry.objectiveId),
        onSelect,
        unpinAndHide
      );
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
    objectiveMarkers.clear();
    objectiveHitSources = [];
    zoneOutlines = [];
    taskChips.clear();
    releaseMarkerHover();
    const zoneEntries: Array<{
      polygon: L.Polygon;
      centerMarker: L.CircleMarker;
      chip: HTMLElement | null;
      latLngs: L.LatLngExpression[];
      area: number;
      objectiveId: string;
      taskId: string | undefined;
    }> = [];
    const pointEntries: Array<{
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
    const categoryEnabled: Record<MapObjectiveCategory, boolean> = {
      self: mapShowSelfObjectives.value,
      pinned: mapShowPinnedObjectives.value,
      team: mapShowTeamObjectives.value,
    };
    props.marks.forEach((mark) => {
      const objectiveId = mark.id;
      if (!objectiveId) return;
      const category = mapObjectiveCategory(mark.pinned === true, mark.users ?? []);
      if (!categoryEnabled[category]) return;
      const markerColor = mark.color ?? categoryColors[category];
      const taskId = mark.taskId;
      const glyphKind = getObjectiveGlyphKind(mark.type);
      mark.possibleLocations?.forEach((location) => {
        if (location.map.id !== props.map.id) return;
        const positions = location.positions;
        if (!positions || positions.length === 0) return;
        const pos = positions[0];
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
        registerTaskChip(taskId, chip);
        pointEntries.push({ marker, chip, objectiveId, taskId });
      });
      mark.zones.forEach((zone) => {
        if (zone.map.id !== props.map.id) return;
        if (zone.outline.length < 3) return;
        const latLngs = outlineToLatLngArray(zone.outline);
        if (latLngs.length < 3) return;
        const zoneColor = markerColor;
        const polygonLatLngs = latLngs.map((ll) => [ll.lat, ll.lng]) as L.LatLngExpression[];
        const polygon = L.polygon(polygonLatLngs, {
          color: zoneColor,
          fillColor: zoneColor,
          ...zoneOutlineStyle(Number.POSITIVE_INFINITY, false, mapZoneOpacity.value),
        });
        const center = polygon.getBounds().getCenter();
        const centerMarker = L.circleMarker([center.lat, center.lng], {
          radius: OBJECTIVE_DOT_RADIUS,
          fillColor: zoneColor,
          color: mapColors.value.MARKER_BORDER,
          weight: 1.5,
          ...OBJECTIVE_HIT_DOT_STYLE,
        });
        const offFloor = addObjectiveElevation(centerMarker, zone);
        const chip = addGlyph(center, glyphKind, zoneColor, offFloor);
        registerTaskChip(taskId, chip);
        const area = calculateZoneArea(zone.outline);
        zoneEntries.push({
          polygon,
          centerMarker,
          chip,
          latLngs: polygonLatLngs,
          area,
          objectiveId,
          taskId,
        });
      });
    });
    zoneEntries
      .sort((a, b) => b.area - a.area)
      .forEach(({ polygon, centerMarker, chip, latLngs, area, objectiveId, taskId }) => {
        if (objectiveId) {
          const zoneControl = attachHoverPinPopup(
            polygon,
            objectiveId,
            () => polygon.getBounds().getCenter(),
            chip
          );
          attachHoverPinPopup(centerMarker, objectiveId, () => centerMarker.getLatLng(), chip);
          if (zoneControl) {
            objectiveHitSources.push({
              kind: 'zone',
              objectiveId,
              latLngs,
              area,
              polygon,
              centerMarker,
              control: zoneControl,
            });
          }
        }
        trackZoneOutline(polygon, latLngs, [polygon, centerMarker], taskId);
        liftChipOnHover(polygon, chip, taskId);
        liftChipOnHover(centerMarker, chip, taskId);
        objectiveLayer.value!.addLayer(polygon);
        objectiveLayer.value!.addLayer(centerMarker);
      });
    pointEntries.forEach(({ marker, chip, objectiveId, taskId }) => {
      if (objectiveId) {
        const control = attachHoverPinPopup(marker, objectiveId, () => marker.getLatLng(), chip);
        if (control) objectiveHitSources.push({ kind: 'point', objectiveId, marker, control });
      }
      liftChipOnHover(marker, chip, taskId);
      objectiveLayer.value!.addLayer(marker);
    });
    glyphMarkers.forEach((glyph) => objectiveLayer.value!.addLayer(glyph));
    applyTaskHighlight();
  }
  type ZoneOutline = {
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
    zone.polygon.setStyle(zoneOutlineStyle(size, highlighted, mapZoneOpacity.value));
  }
  function refreshZoneOutlines(): void {
    zoneOutlines.forEach(applyZoneOutline);
  }
  /** Hovering the zone or the chip at its centre shows the outline, even on a small zone. */
  function trackZoneOutline(
    polygon: L.Polygon,
    ring: L.LatLngExpression[],
    hoverTargets: L.Layer[],
    taskId: string | undefined
  ): void {
    const zone: ZoneOutline = { polygon, ring, hovered: false, taskId };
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
    refreshZoneOutlines();
  }
  function createExtractMarkers(): void {
    if (!leaflet.value || !extractLayer.value || !props.map) return;
    const L = leaflet.value;
    if (!isValidMapSvgConfig(props.map.svg) && !isValidMapTileConfig(props.map.tile)) return;
    extractLayer.value.clearLayers();
    mapExtracts.value.forEach((extract) => {
      if (!extract.position) return;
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
        formatNumber,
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
    element.appendChild(indicator);
    return true;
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
      // Leaflet anchors the badge at the dot's centre, 6 px left of it for a left tooltip; this
      // puts its right edge 2 px clear of the chip's edge.
      offset: [4 - OBJECTIVE_DOT_RADIUS, 0],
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
  /** Objective popups are 320 px wide, narrowing (and scrolling) inside small maps. */
  function fitObjectivePopup(popup: L.Popup): void {
    const size = mapInstance.value?.getSize();
    if (!size) return;
    const maxWidth = Math.max(120, Math.min(OBJECTIVE_POPUP_WIDTH, size.x - 24));
    Object.assign(popup.options, {
      maxWidth,
      minWidth: Math.min(256, maxWidth),
      maxHeight: Math.max(160, size.y - 60),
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
    const icon = leafletApi.divIcon({
      className: `${className} ${MAP_PIN_ICON_CLASS}`,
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
  const LOCATION_POPUP_CLASS =
    '[&_.leaflet-popup-content-wrapper]:border [&_.leaflet-popup-content-wrapper]:border-line';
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
    bossPins.value.forEach((pin) => layer.addLayer(createBossMarker(leafletApi, pin)));
  }
  /** Rebuild source-map transit labels, clearing stale markers when none are visible. */
  function createTransitMarkers(): void {
    const layer = transitLayer.value;
    const L = leaflet.value;
    if (!layer || !L) return;
    layer.clearLayers();
    visibleTransits.value.forEach((transit) => {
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
  let lastSpawnZoomAboveThreshold: boolean | null = null;
  function createPmcSpawnMarkers(): void {
    if (!leaflet.value || !spawnLayer.value || !props.map) return;
    if (!isValidMapSvgConfig(props.map.svg) && !isValidMapTileConfig(props.map.tile)) return;
    spawnLayer.value.clearLayers();
    if (!showPmcSpawns.value || mapPmcSpawns.value.length === 0) return;
    const L = leaflet.value;
    const currentZoom = mapInstance.value?.getZoom() ?? 0;
    const aboveThreshold = currentZoom >= SPAWN_CLUSTER_ZOOM_THRESHOLD;
    lastSpawnZoomAboveThreshold = aboveThreshold;
    if (aboveThreshold) {
      mapPmcSpawns.value.forEach((spawn) => {
        const position = spawn.position;
        if (!position) return;
        const latLng = gameToLatLng(position.x, position.z);
        const marker = L.circleMarker([latLng.lat, latLng.lng], {
          radius: 3,
          fillColor: mapColors.value.PMC_SPAWN,
          fillOpacity: 0.9,
          color: mapColors.value.MARKER_BORDER,
          weight: 1,
          interactive: false,
        });
        spawnLayer.value!.addLayer(marker);
      });
    } else {
      const clusters = clusterSpawns(mapPmcSpawns.value, SPAWN_CLUSTER_GRID_SIZE);
      for (const cluster of clusters) {
        const latLng = gameToLatLng(cluster.centerX, cluster.centerZ);
        if (cluster.count === 1) {
          const marker = L.circleMarker([latLng.lat, latLng.lng], {
            radius: 3,
            fillColor: mapColors.value.PMC_SPAWN,
            fillOpacity: 0.9,
            color: mapColors.value.MARKER_BORDER,
            weight: 1,
            interactive: false,
          });
          spawnLayer.value!.addLayer(marker);
        } else {
          const clampedCount = Math.min(cluster.count, 20);
          const radius =
            SPAWN_CLUSTER_MIN_RADIUS +
            ((clampedCount - 2) / 18) * (SPAWN_CLUSTER_MAX_RADIUS - SPAWN_CLUSTER_MIN_RADIUS);
          const marker = L.circleMarker([latLng.lat, latLng.lng], {
            radius,
            fillColor: mapColors.value.PMC_SPAWN,
            fillOpacity: 0.6,
            color: mapColors.value.MARKER_BORDER,
            weight: 1.5,
            interactive: false,
          });
          spawnLayer.value!.addLayer(marker);
          const label = L.tooltip({
            permanent: true,
            direction: 'center',
            className: 'spawn-cluster-label',
          })
            .setContent(String(cluster.count))
            .setLatLng([latLng.lat, latLng.lng]);
          spawnLayer.value!.addLayer(label as unknown as L.Layer);
        }
      }
    }
  }
  function handleSpawnZoomChange(): void {
    if (!mapInstance.value || !showPmcSpawns.value) return;
    const currentZoom = mapInstance.value.getZoom();
    const aboveThreshold = currentZoom >= SPAWN_CLUSTER_ZOOM_THRESHOLD;
    if (aboveThreshold === lastSpawnZoomAboveThreshold) return;
    createPmcSpawnMarkers();
  }
  function updateMarkers(): void {
    try {
      createObjectiveMarkers();
      createExtractMarkers();
      createTransitMarkers();
      createPmcSpawnMarkers();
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
  watch([() => metadataStore.currentGameMode, () => metadataStore.itemsById, extractRuleData], () =>
    createExtractMarkers()
  );
  watch(showPmcSpawns, () => createPmcSpawnMarkers());
  watch([leaflet, transitLayer, visibleTransits], () => createTransitMarkers());
  watch([leaflet, bossLayer, bossPins, selectedFloor, mapColors], createBossMarkers);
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
      lastSpawnZoomAboveThreshold = null;
      updateMarkers();
    }
  );
  watch(selectedFloor, () => {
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
    window.addEventListener('keydown', onGlobalMapKeydown);
    window.addEventListener('keyup', onGlobalMapKeyup);
    window.addEventListener('blur', onMapWindowBlur);
  });
  watch(
    [isLoading, objectiveLayer, extractLayer, spawnLayer, mapInstance],
    (
      [loading, objectiveMarkersLayer, extractMarkersLayer, spawnMarkersLayer, instance],
      oldValues
    ) => {
      const oldInstance = oldValues?.[4] as L.Map | null | undefined;
      if (oldInstance && oldInstance !== instance) {
        oldInstance.off('zoomend', handleSpawnZoomChange);
        oldInstance.off('zoomend', updateCurrentMapZoom);
        oldInstance.off('zoomend', refreshZoneOutlines);
        oldInstance.off('resize', updateCurrentMapZoom);
        oldInstance.off('click', closeOpenPin);
      }
      if (
        loading ||
        !instance ||
        !objectiveMarkersLayer ||
        !extractMarkersLayer ||
        !spawnMarkersLayer
      )
        return;
      lastMarksHash.value = '';
      instance.off('zoomend', handleSpawnZoomChange);
      instance.on('zoomend', handleSpawnZoomChange);
      instance.off('zoomend', updateCurrentMapZoom);
      instance.on('zoomend', updateCurrentMapZoom);
      instance.off('zoomend', refreshZoneOutlines);
      instance.on('zoomend', refreshZoneOutlines);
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
  const activateObjectivePopup = (objectiveId: string): boolean => {
    const markerData = objectiveMarkers.get(objectiveId);
    if (!markerData) return false;
    markerData.showPopup(true);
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
    window.removeEventListener('keydown', onGlobalMapKeydown);
    window.removeEventListener('keyup', onGlobalMapKeyup);
    window.removeEventListener('blur', onMapWindowBlur);
    window.removeEventListener(MAP_HELP_SEEN_EVENT, onMapHelpSeenElsewhere);
    clearKeyboardCursorHover();
    stopMapKeyboardLoop(true);
    teardownSvgReadyWatcher();
    if (firstUseHintListeners) {
      firstUseHintListeners.instance.off('dragstart', firstUseHintListeners.dismiss);
      firstUseHintListeners.instance.off('zoomstart', firstUseHintListeners.dismiss);
      firstUseHintListeners = null;
    }
    if (mapInstance.value) {
      mapInstance.value.off('zoomend', handleSpawnZoomChange);
      mapInstance.value.off('zoomend', updateCurrentMapZoom);
      mapInstance.value.off('zoomend', refreshZoneOutlines);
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
