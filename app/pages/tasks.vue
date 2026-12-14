<template>
  <div class="flex min-h-full overflow-x-hidden">
    <div class="min-w-0 flex-1 px-3 py-6 sm:px-6">
      <div class="mx-auto" :class="pageWidthClass">
        <slot name="header" />
        <RaidServerDetails />
        <TaskLoadingState v-if="isLoading" />
        <div v-else>
          <TaskLinkUnavailable
            :key="`${catalogMode}:${unavailableTaskId}`"
            :task-id="unavailableTaskId"
            :mode="catalogMode"
            :switch-error="switchModeError"
            @switch-mode="switchMode"
            @dismiss="dismissTaskLink"
          />
          <!-- Narrow Graph shows only its explanation; v-show keeps the bar's selection watchers. -->
          <TaskFilterBar
            v-show="!isNarrowGraphView"
            v-model:trader-ids="selectedTraderIds"
            :compact-trader-view="compactTraderView"
            :is-search-active="hasSearchQuery"
            :active-status-view="effectiveTaskSecondaryView"
            :search-status-counts="searchStatusCounts"
            @pin-status="pinSearchStatus"
          />
          <TaskSearchScopeHint
            :visible="showSearchScopeHint"
            :query="normalizedSearch"
            :pinned-status="pinnedSearchStatus"
            :return-status="savedTaskSecondaryView"
            @clear="clearSearch"
          />
          <TaskGraphView v-if="showGraphView" :allowed-task-ids="graphVisibleTaskIds" />
          <template v-else>
            <div v-if="showMapDisplay" ref="mapContainerRef" class="mb-6">
              <div class="bg-surface-800/50 rounded-lg p-2 sm:p-4">
                <div
                  class="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 sm:flex"
                >
                  <div
                    class="contents min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2 sm:flex"
                  >
                    <h3 class="min-w-0 flex-auto">
                      <button
                        type="button"
                        data-testid="map-panel-toggle"
                        :aria-expanded="isMapPanelExpanded"
                        aria-controls="tasks-map-panel-content"
                        class="group hover:bg-surface-700/40 focus-visible:ring-primary-500 focus-visible:ring-offset-surface-800 -m-1.5 flex max-w-full cursor-pointer items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                        @click="toggleMapPanelVisibility"
                      >
                        <span
                          class="bg-primary-500/15 border-primary-500/25 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border"
                        >
                          <UIcon
                            name="i-mdi-map-marker-radius-outline"
                            class="text-primary-300 h-4.5 w-4.5"
                          />
                        </span>
                        <span
                          class="text-surface-100 text-base leading-tight font-semibold wrap-anywhere"
                        >
                          {{ selectedMapData?.name || t('tasks.view.map') }}
                        </span>
                      </button>
                    </h3>
                    <AppTooltip
                      :text="t('page.tasks.map.raid_time_tooltip')"
                      :content="{ side: 'bottom' }"
                    >
                      <span
                        data-testid="map-raid-clock"
                        class="bg-surface-900/50 border-line-subtle col-span-full inline-flex max-w-full flex-wrap items-center gap-x-3 gap-y-1 justify-self-start rounded-2xl border px-1.5 py-1 sm:gap-x-1.5 sm:px-2.5"
                      >
                        <template
                          v-for="(entry, index) in mapTimeEntries"
                          :key="`${entry.value}-${index}`"
                        >
                          <span
                            v-if="index > 0"
                            class="bg-surface-700/60 hidden h-3 w-px sm:block"
                          />
                          <span class="flex items-center gap-1 text-[11px]">
                            <UIcon
                              :name="entry.icon"
                              :class="['h-3.5 w-3.5 shrink-0', clockEntryIconClass(entry.period)]"
                            />
                            <span
                              class="tracking-wide uppercase"
                              :class="clockEntryLabelClass(entry.period)"
                            >
                              {{ getMapTimeLabel(entry.period) }}
                            </span>
                            <span class="tabular-nums" :class="clockEntryValueClass(entry.period)">
                              {{ entry.value }}
                            </span>
                          </span>
                        </template>
                      </span>
                    </AppTooltip>
                    <span
                      v-if="!isMapPanelExpanded"
                      class="text-surface-500 col-span-full text-xs font-medium"
                    >
                      {{ t('page.tasks.map.map_hidden_hint') }}
                    </span>
                  </div>
                  <AppTooltip
                    :text="
                      isMapPanelExpanded
                        ? t('page.tasks.map.hide_map')
                        : t('page.tasks.map.show_map')
                    "
                  >
                    <UButton
                      data-testid="map-collapse-toggle"
                      :icon="isMapPanelExpanded ? 'i-mdi-chevron-up' : 'i-mdi-chevron-down'"
                      variant="ghost"
                      color="neutral"
                      size="sm"
                      :aria-expanded="isMapPanelExpanded"
                      aria-controls="tasks-map-panel-content"
                      :aria-label="
                        isMapPanelExpanded
                          ? t('page.tasks.map.hide_map')
                          : t('page.tasks.map.show_map')
                      "
                      class="col-start-2 row-start-1 h-8 w-8 shrink-0"
                      :ui="{ leadingIcon: 'transition-transform duration-200' }"
                      @click="toggleMapPanelVisibility"
                    />
                  </AppTooltip>
                </div>
                <Transition
                  enter-active-class="transition duration-150 ease-out"
                  enter-from-class="opacity-0 -translate-y-1"
                  enter-to-class="opacity-100 translate-y-0"
                  leave-active-class="transition duration-100 ease-in"
                  leave-from-class="opacity-100 translate-y-0"
                  leave-to-class="opacity-0 -translate-y-1"
                >
                  <div v-show="isMapPanelExpanded" id="tasks-map-panel-content">
                    <template v-if="selectedMapData">
                      <MapTaskVisibilityPanel
                        v-model:minimum-reputation="minimumMapReputation"
                        :reputation-options="mapReputationOptions"
                        :tasks="mapPlanTasks"
                        :hidden-task-ids="hiddenTaskIds"
                        :task-colors="mapTaskColors"
                        :highlighted-task-id="highlightedMapTaskId"
                        :locked-task-id="lockedMapTaskId"
                        @highlight="setLegendMapTask"
                        @toggle-highlight-lock="toggleLockedMapTask"
                      />
                      <LeafletMapComponent
                        ref="leafletMapRef"
                        :raid-position="mapRaidPosition"
                        :can-cleanup-screenshots="canCleanupInlineScreenshots"
                        :task-visibility-actions="mapTaskVisibilityActions"
                        :highlighted-task-id="highlightedMapTaskId"
                        :map="selectedMapData"
                        :marks="combinedMarks"
                        :show-extracts="preferencesStore.getShowMapExtracts"
                        :show-extract-toggle="true"
                        :show-legend="true"
                        :show-fullscreen-toggle="true"
                        :height="mapHeight"
                        @objective-hover="setMarkerMapTask"
                        @toggle-fullscreen="openMapFullscreen"
                      />
                      <AppTooltip
                        :text="t('maps.tooltips.drag_to_resize')"
                        :content="{ side: 'top' }"
                      >
                        <div
                          ref="resizeHandleRef"
                          role="separator"
                          aria-orientation="horizontal"
                          :aria-label="t('page.tasks.map.resize_handle')"
                          :aria-description="t('maps.tooltips.drag_to_resize')"
                          :aria-valuemin="mapHeightMin"
                          :aria-valuemax="mapHeightMax"
                          :aria-valuenow="mapHeight"
                          tabindex="0"
                          class="group hover:border-primary-500/40 focus-visible:ring-primary-500 focus-visible:ring-offset-surface-900 mt-3 flex h-3.5 w-full cursor-ns-resize touch-none items-center justify-center rounded-md border border-transparent transition focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                          :class="{ 'ring-primary-500 ring-1': isResizing }"
                          @pointerdown="startResize"
                          @dblclick="resetMapHeight"
                          @keydown="onResizeKeydown"
                        >
                          <span
                            class="bg-surface-600 group-hover:bg-primary-400 h-1 w-8 rounded-full transition-colors"
                            :class="{ 'bg-primary-400': isResizing }"
                          />
                        </div>
                      </AppTooltip>
                    </template>
                    <UAlert
                      v-else
                      icon="i-mdi-alert-circle"
                      color="warning"
                      variant="soft"
                      :title="t('alerts.no_map_data')"
                    />
                    <MapRequiredItemsSummary
                      v-if="selectedMapData"
                      :map-id="selectedMapData.id"
                      :objective-visibility="mapObjectiveVisibility"
                      :tasks="filteredTasks"
                    />
                  </div>
                </Transition>
              </div>
            </div>
            <TaskStorylineProgress :visible="showStorylineProgress" class="mb-4" />
            <div v-if="mapReputationFilteredTasks.length === 0" class="py-6">
              <TaskEmptyState
                v-model:trader-ids="selectedTraderIds"
                :is-searching="isSearchActive"
                :reputation-filtered="filteredTasks.length > 0"
                @clear-reputation="minimumMapReputation = null"
              />
              <MapTaskVisibilityNotice
                v-if="showMapTaskVisibilityNotice"
                class="mt-4"
                :count="mapCompleteTasksCountOnMap"
                :is-hiding="getHideCompletedMapObjectives"
                @toggle="toggleMapTaskVisibilityFilter"
              />
            </div>
            <div v-else ref="taskListRef" data-testid="task-list">
              <TraderTaskStory :is-searching="isSearchActive" />
              <MapTaskExpansionToggle
                :count="mapCardCount"
                :has-expanded="hasExpandedMapCards"
                @toggle="toggleMapCards"
              />
              <MapHiddenTasksSection
                v-if="userHiddenListTasks.length > 0"
                variant="list"
                :count="userHiddenListTasks.length"
                @show-all="unhideListedTasks"
              >
                <div
                  v-for="task in userHiddenListTasks"
                  :key="`user-hidden-${task.id}`"
                  :class="taskCardGapClass"
                >
                  <TaskCard :task="task" @on-task-action="handleTaskAction" />
                </div>
              </MapHiddenTasksSection>
              <MapHiddenTasksSection
                v-if="hiddenListTasks.length > 0"
                :count="hiddenListTasks.length"
                @show-all="showHiddenListTasks"
              >
                <div
                  v-for="task in hiddenListTasks"
                  :key="`hidden-${task.id}`"
                  :class="taskCardGapClass"
                >
                  <TaskCard :task="task" @on-task-action="handleTaskAction" />
                </div>
              </MapHiddenTasksSection>
              <div
                v-if="focusedTaskInSlice.length > 0"
                data-testid="focused-task-section"
                :class="taskSectionGapClass"
              >
                <div class="mb-3 flex items-center justify-between gap-3">
                  <div class="flex min-w-0 items-center gap-2">
                    <UIcon name="i-mdi-crosshairs-gps" class="text-primary-400 h-4 w-4 shrink-0" />
                    <div class="min-w-0">
                      <h3 class="text-surface-100 text-sm font-medium">
                        {{ t('page.tasks.focused_task_section') }}
                      </h3>
                      <p class="text-surface-400 text-xs">
                        {{ t('page.tasks.focused_task_description') }}
                      </p>
                    </div>
                  </div>
                  <UButton
                    color="neutral"
                    variant="ghost"
                    size="xs"
                    :aria-label="t('common.clear_focus')"
                    @click="clearPinnedTask"
                  >
                    {{ t('common.clear_focus') }}
                  </UButton>
                </div>
                <div>
                  <div
                    v-for="task in focusedTaskInSlice"
                    :key="`focused-${task.id}`"
                    :class="taskCardGapClass"
                  >
                    <TaskCard
                      :accent-variant="
                        shouldGroupGlobalTasks && isGlobalTask(task) ? 'global' : 'default'
                      "
                      :task="task"
                      @on-task-action="handleTaskAction"
                    />
                  </div>
                </div>
              </div>
              <div v-if="pinnedTasksInSlice.length > 0" :class="taskSectionGapClass">
                <div class="mb-3 flex items-center gap-2">
                  <div class="bg-surface-700 h-px flex-1" />
                  <div class="flex items-center gap-2">
                    <UIcon name="i-mdi-pin" class="text-primary-400 h-4 w-4" />
                    <h3 class="text-surface-200 text-sm font-medium">
                      {{ t('page.tasks.pinned_tasks_section') }}
                    </h3>
                  </div>
                  <div class="bg-surface-700 h-px flex-1" />
                </div>
                <div>
                  <div
                    v-for="task in pinnedTasksInSlice"
                    :key="`pinned-${task.id}`"
                    :class="taskCardGapClass"
                  >
                    <TaskCard
                      :accent-variant="
                        shouldGroupGlobalTasks && isGlobalTask(task) ? 'global' : 'default'
                      "
                      :task="task"
                      @on-task-action="handleTaskAction"
                    />
                  </div>
                </div>
              </div>
              <MapTaskVisibilityNotice
                v-if="
                  showMapTaskVisibilityNotice &&
                  (mapSpecificTasksInSlice.length > 0 || globalTasksInSlice.length === 0)
                "
                class="mb-6"
                :count="mapCompleteTasksCountOnMap"
                :is-hiding="getHideCompletedMapObjectives"
                @toggle="toggleMapTaskVisibilityFilter"
              />
              <TraderTaskSections
                :tasks="mapSpecificTasksInSlice"
                :grouped="shouldGroupTraderTasks"
                :section-gap-class="taskSectionGapClass"
                :card-gap-class="taskCardGapClass"
                @on-task-action="handleTaskAction"
              />
              <div v-if="globalTasksInSlice.length > 0" class="mt-2" :class="taskSectionGapClass">
                <div class="mb-3 flex items-center gap-2">
                  <div class="bg-surface-700 h-px flex-1" />
                  <div class="flex items-center gap-2">
                    <UIcon name="i-mdi-earth" class="text-primary-400 h-4 w-4" />
                    <h3 class="text-surface-200 text-sm font-medium">
                      {{ t('page.tasks.global_tasks_section') }}
                    </h3>
                  </div>
                  <div class="bg-surface-700 h-px flex-1" />
                </div>
                <div>
                  <div
                    v-for="task in globalTasksInSlice"
                    :key="`global-${task.id}`"
                    :class="taskCardGapClass"
                  >
                    <TaskCard
                      accent-variant="global"
                      :task="task"
                      @on-task-action="handleTaskAction"
                    />
                  </div>
                </div>
              </div>
              <MapTaskVisibilityNotice
                v-if="
                  showMapTaskVisibilityNotice &&
                  mapSpecificTasksInSlice.length === 0 &&
                  globalTasksInSlice.length > 0
                "
                class="mb-6"
                :count="mapCompleteTasksCountOnMap"
                :is-hiding="getHideCompletedMapObjectives"
                @toggle="toggleMapTaskVisibilityFilter"
              />
              <div
                v-if="hasMoreTasks"
                ref="loadMoreSentinel"
                class="flex items-center justify-center py-4"
              >
                <UIcon name="i-mdi-loading" class="text-surface-400 h-5 w-5 animate-spin" />
              </div>
            </div>
          </template>
        </div>
      </div>
    </div>
    <Transition
      enter-active-class="transition-all duration-200 ease-out"
      enter-from-class="translate-x-4 opacity-0"
      enter-to-class="translate-x-0 opacity-100"
      leave-active-class="transition-all duration-200 ease-in"
      leave-from-class="translate-x-0 opacity-100"
      leave-to-class="translate-x-4 opacity-0"
    >
      <div v-if="isDesktopSideRailOpen" class="hidden w-104 shrink-0 px-4 py-6 lg:block">
        <PageHelpPanel v-if="isDesktopHelpPanelOpen" page-key="tasks" mode="docked" />
      </div>
    </Transition>
    <Teleport to="body">
      <Transition
        enter-active-class="transition-all duration-200 ease-out"
        enter-from-class="translate-y-2 opacity-0 sm:translate-x-4 sm:translate-y-0"
        enter-to-class="translate-y-0 opacity-100 sm:translate-x-0"
        leave-active-class="transition-all duration-150 ease-in"
        leave-from-class="translate-y-0 opacity-100 sm:translate-x-0"
        leave-to-class="translate-y-2 opacity-0 sm:translate-x-4 sm:translate-y-0"
      >
        <PageHelpPanel v-if="isMobileHelpPanelOpen" page-key="tasks" mode="overlay" />
      </Transition>
    </Teleport>
    <Teleport to="body">
      <Transition
        enter-active-class="transition duration-200 ease-out"
        enter-from-class="opacity-0"
        enter-to-class="opacity-100"
        leave-active-class="transition duration-150 ease-in"
        leave-from-class="opacity-100"
        leave-to-class="opacity-0"
      >
        <dialog
          v-if="isMapFullscreen"
          open
          data-testid="map-fullscreen-overlay"
          aria-modal="true"
          :aria-label="t('page.tasks.map.fullscreen_label')"
          class="bg-surface-950 text-surface-200 fixed inset-0 z-(--z-modal) flex h-full max-h-none w-full max-w-none flex-col"
        >
          <div
            class="bg-surface-900 border-surface-800 flex items-center justify-between gap-3 border-b px-4 py-3"
          >
            <div class="flex min-w-0 items-center gap-2.5">
              <span
                class="bg-primary-500/15 border-primary-500/25 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border"
              >
                <UIcon
                  name="i-mdi-map-marker-radius-outline"
                  class="text-primary-300 h-4.5 w-4.5"
                />
              </span>
              <h3 class="text-surface-100 truncate text-base leading-tight font-semibold">
                {{ selectedMapData?.name || t('tasks.view.map') }}
              </h3>
              <span class="text-surface-500 hidden text-xs font-medium sm:inline">
                {{ t('page.tasks.map.fullscreen_label') }}
              </span>
              <AppTooltip
                :text="t('page.tasks.map.raid_time_tooltip')"
                :content="{ side: 'bottom' }"
              >
                <span
                  class="bg-surface-950/60 border-line-subtle hidden items-center gap-1.5 rounded-full border px-2.5 py-1 md:inline-flex"
                >
                  <template
                    v-for="(entry, index) in mapTimeEntries"
                    :key="`fullscreen-${entry.value}-${index}`"
                  >
                    <span v-if="index > 0" class="h-3 w-px bg-white/10" />
                    <span class="flex items-center gap-1 text-[11px]">
                      <UIcon
                        :name="entry.icon"
                        :class="['h-3.5 w-3.5 shrink-0', clockEntryIconClass(entry.period)]"
                      />
                      <span
                        class="tracking-wide uppercase"
                        :class="clockEntryLabelClass(entry.period)"
                      >
                        {{ getMapTimeLabel(entry.period) }}
                      </span>
                      <span class="tabular-nums" :class="clockEntryValueClass(entry.period)">
                        {{ entry.value }}
                      </span>
                    </span>
                  </template>
                </span>
              </AppTooltip>
            </div>
            <AppTooltip :text="t('maps.tooltips.exit_fullscreen')">
              <UButton
                data-testid="map-fullscreen-exit"
                icon="i-mdi-fullscreen-exit"
                color="neutral"
                variant="soft"
                size="sm"
                class="h-8 w-8"
                :aria-label="t('maps.tooltips.exit_fullscreen')"
                @click="closeMapFullscreen"
              />
            </AppTooltip>
          </div>
          <div v-if="selectedMapData" class="bg-surface-900 px-4 pt-3">
            <MapTaskVisibilityPanel
              v-model:minimum-reputation="minimumMapReputation"
              :reputation-options="mapReputationOptions"
              :tasks="mapPlanTasks"
              :hidden-task-ids="hiddenTaskIds"
              :task-colors="mapTaskColors"
              :highlighted-task-id="highlightedMapTaskId"
              :locked-task-id="lockedMapTaskId"
              @highlight="setLegendMapTask"
              @toggle-highlight-lock="toggleLockedMapTask"
            />
          </div>
          <div v-if="selectedMapData" class="flex min-h-0 flex-1">
            <LeafletMapComponent
              ref="fullscreenLeafletMapRef"
              :raid-position="mapRaidPosition"
              :can-cleanup-screenshots="isMapFullscreen"
              :task-visibility-actions="mapTaskVisibilityActions"
              :highlighted-task-id="highlightedMapTaskId"
              :map="selectedMapData"
              :marks="combinedMarks"
              :show-extracts="preferencesStore.getShowMapExtracts"
              :show-extract-toggle="true"
              :show-legend="true"
              :show-fullscreen-toggle="true"
              :is-fullscreen="true"
              fill
              :initial-view="fullscreenMapView"
              :initial-floor="fullscreenInitialFloor"
              @objective-hover="setMarkerMapTask"
              @toggle-fullscreen="closeMapFullscreen"
            />
          </div>
        </dialog>
      </Transition>
    </Teleport>
  </div>
</template>
<script setup lang="ts">
  import { useScrollLock, useStorage } from '@vueuse/core';
  import { storeToRefs } from 'pinia';
  import {
    type DashboardFocusProgressInteraction,
    useDashboardFocusAnalytics,
  } from '@/composables/useDashboardFocusAnalytics';
  import { useGameModeSwitch } from '@/composables/useGameModeSwitch';
  import { useInfiniteScroll } from '@/composables/useInfiniteScroll';
  import { useMapObjectiveMarks } from '@/composables/useMapObjectiveMarks';
  import { useMapObjectivePopup } from '@/composables/useMapObjectivePopup';
  import { useMapResize } from '@/composables/useMapResize';
  import { useMapTime } from '@/composables/useMapTime';
  import { usePageHelpState } from '@/composables/usePageHelpState';
  import { useSharedBreakpoints } from '@/composables/useSharedBreakpoints';
  import { useStorylineChapters } from '@/composables/useStorylineChapters';
  import { useTarkovTime } from '@/composables/useTarkovTime';
  import { useTaskDeepLink } from '@/composables/useTaskDeepLink';
  import { useTaskFiltering } from '@/composables/useTaskFiltering';
  import { useTaskNotification } from '@/composables/useTaskNotification';
  import { useTaskRouteSync } from '@/composables/useTaskRouteSync';
  import { useMapTaskHighlight } from '@/features/maps/composables/useMapTaskHighlight';
  import MapTaskVisibilityPanel from '@/features/maps/MapTaskVisibilityPanel.vue';
  import RaidServerDetails from '@/features/maps/RaidServerDetails.vue';
  import { storyMarks, storyLayerKey, storyStatusMatches } from '@/features/maps/storyLayer';
  import {
    getHiddenMapTaskIds,
    getMapReputationOptions,
    meetsMapReputationMinimum,
    type MapTaskVisibilityActions,
  } from '@/features/maps/utils/mapTaskVisibility';
  import { storyMapProgress } from '@/features/storyline/mapProgress';
  import {
    mapTaskExpansionKey,
    useMapTaskExpansion,
  } from '@/features/tasks/composables/useMapTaskExpansion';
  import { useTaskFilters } from '@/features/tasks/composables/useTaskFilters';
  import {
    resolveEffectiveSecondaryView,
    useTaskSearchQuery,
  } from '@/features/tasks/composables/useTaskSearchQuery';
  import { useTasksPageEffects } from '@/features/tasks/composables/useTasksPageEffects';
  import { getListHiddenTaskIds } from '@/features/tasks/hiddenTasks';
  import MapHiddenTasksSection from '@/features/tasks/MapHiddenTasksSection.vue';
  import MapTaskExpansionToggle from '@/features/tasks/MapTaskExpansionToggle.vue';
  import MapTaskVisibilityNotice from '@/features/tasks/MapTaskVisibilityNotice.vue';
  import {
    impactEligibleTaskIdsKey,
    isMapViewKey,
    jumpToMapObjectiveKey,
    type MapTaskVisibilityContext,
    mapTaskVisibilityKey,
    trackTaskProgressInteractionKey,
  } from '@/features/tasks/task-context';
  import TaskCard from '@/features/tasks/TaskCard.vue';
  import TaskEmptyState from '@/features/tasks/TaskEmptyState.vue';
  import TaskLinkUnavailable from '@/features/tasks/TaskLinkUnavailable.vue';
  import TaskLoadingState from '@/features/tasks/TaskLoadingState.vue';
  import TaskSearchScopeHint from '@/features/tasks/TaskSearchScopeHint.vue';
  import TaskStorylineProgress from '@/features/tasks/TaskStorylineProgress.vue';
  import {
    hasTraderTaskGroups,
    orderTasksByTraderSection,
  } from '@/features/tasks/traderTaskGroups';
  import TraderTaskSections from '@/features/tasks/TraderTaskSections.vue';
  import { tradersWithTasks } from '@/features/traders/traderPlan';
  import { useAppRaidPosition } from '@/shell/useAppRaidPosition';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { useProgressStore } from '@/stores/useProgress';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { isGameMode } from '@/utils/constants';
  import { debounce, isDebounceRejection } from '@/utils/debounce';
  import { logger } from '@/utils/logger';
  import { getQueryString, queueQueryWrite } from '@/utils/routeHelpers';
  import { STORAGE_KEYS } from '@/utils/storageKeys';
  import { isCompactTaskTraderPath, resolveTaskRouteView } from '@/utils/taskRouteView';
  import { buildTaskTypeFilterOptions, filterTasksByTypeSettings } from '@/utils/taskTypeFilters';
  import type { MapViewState } from '@/composables/useLeafletMap';
  import type { TaskActionPayload } from '@/composables/useTaskActions';
  import type { Task } from '@/types/tarkov';
  import type { TaskFilterAndSortOptions, TaskPrimaryView } from '@/types/taskFilter';
  const LeafletMapComponent = defineAsyncComponent(() => import('@/features/maps/LeafletMap.vue'));
  const TaskGraphView = defineAsyncComponent(() => import('@/features/tasks/TaskGraphView.vue'));
  const { t } = useI18n({ useScope: 'global' });
  const preferencesStore = usePreferencesStore();
  const {
    getTaskPrimaryView,
    getTaskSecondaryView,
    getTaskUserView,
    getTaskMapView,
    getTaskTraderView,
    getTaskSortMode,
    getTaskSortDirection,
    getTaskSharedByAllOnly,
    getHideNonKappaTasks,
    getShowNonSpecialTasks,
    getShowLightkeeperTasks,
    getOnlyTasksWithRequiredKeys,
    getRespectTaskFiltersForImpact,
    getHideGlobalTasks,
    getHideCompletedMapObjectives,
    getPinnedTaskIds,
    getHiddenTaskIds,
  } = storeToRefs(preferencesStore);
  const metadataStore = useMetadataStore();
  const { tasks, loading: tasksLoading } = storeToRefs(metadataStore);
  const taskDetailsReady = useTaskDetailReadiness();
  const maps = computed(() => metadataStore.mapsWithSvg);
  const sortedTraders = computed(() =>
    tradersWithTasks(metadataStore.sortedTraders, metadataStore.tasks)
  );
  const editions = computed(() => metadataStore.editions);
  const progressStore = useProgressStore();
  const { tasksCompletions, unlockedTasks, tasksFailed, objectiveCompletions } =
    storeToRefs(progressStore);
  const { isGlobalTask, visibleTasks, updateVisibleTasks, calculateFilteredTasksForOptions } =
    useTaskFiltering();
  const {
    cleanup: cleanupTaskSearch,
    hasQuery: hasSearchQuery,
    isSearchActive,
    normalizedSearch,
    pinnedStatus: pinnedSearchStatus,
    pinStatus: pinSearchStatus,
    searchQuery,
    searchStatusOverride,
  } = useTaskSearchQuery();
  const clearSearch = () => {
    searchQuery.value = '';
  };
  const savedTaskSecondaryView = computed(() =>
    resolveEffectiveSecondaryView(getTaskPrimaryView.value, getTaskSecondaryView.value, null)
  );
  const effectiveTaskSecondaryView = computed(() =>
    resolveEffectiveSecondaryView(
      getTaskPrimaryView.value,
      getTaskSecondaryView.value,
      searchStatusOverride.value
    )
  );
  const tarkovStore = useTarkovStore();
  const userGameEdition = computed(() => tarkovStore.getGameEdition());
  const { tarkovTime } = useTarkovTime();
  const { isOpen: isHelpOpen } = usePageHelpState('tasks');
  const showMapDisplay = computed(() => {
    return getTaskPrimaryView.value === 'maps' && getTaskMapView.value !== 'all';
  });
  // The map needs the room, so Maps widens past the other views on large screens.
  const pageWidthClass = computed(() =>
    getTaskPrimaryView.value === 'maps' ? 'max-w-350 xl:max-w-440 2xl:max-w-560' : 'max-w-350'
  );
  const taskCardGapClass = 'pb-2';
  const taskSectionGapClass = 'mb-4';
  const showGraphView = computed(() => {
    return getTaskPrimaryView.value === 'graph';
  });
  const { lgAndUp } = useSharedBreakpoints();
  // Below lg the Graph route explains its width requirement, and the toolbar has nothing to act on.
  const isNarrowGraphView = computed(() => showGraphView.value && !lgAndUp.value);
  const showStorylineProgress = computed(
    () => getTaskPrimaryView.value !== 'maps' && !isSearchActive.value
  );
  const showSearchScopeHint = computed(() => isSearchActive.value && !showGraphView.value);
  const { isDesktopHelpPanelOpen, isDesktopSideRailOpen, isMobileHelpPanelOpen } =
    usePageSideRailState({
      helpOpen: isHelpOpen,
    });
  const shouldShowCompletedObjectives = computed(() => {
    return ['completed', 'all'].includes(effectiveTaskSecondaryView.value);
  });
  const shouldShowLockedObjectives = computed(() =>
    ['locked', 'all'].includes(effectiveTaskSecondaryView.value)
  );
  const selectedMapData = computed(() => {
    const mapId = getTaskMapView.value;
    if (!mapId || mapId === 'all') return null;
    return maps.value.find((m) => m.id === mapId) || null;
  });
  const selectedMapId = computed(() => selectedMapData.value?.id ?? null);
  const route = useRoute();
  const compactTraderView = computed(() => isCompactTaskTraderPath(route.path));
  const raidPosition = import.meta.client ? useAppRaidPosition() : undefined;
  const mapRaidPosition = computed(() =>
    resolveTaskRouteView(route.path) === 'maps' ? raidPosition : undefined
  );
  watch(
    () => (mapRaidPosition.value ? selectedMapId.value : null),
    (mapId) => {
      if (mapId) raidPosition?.scopeToMap(mapId, Boolean(raidPosition.confirmedMapId?.value));
    },
    { immediate: true, flush: 'sync' }
  );
  const { getMapTimeLabel, mapTimeEntries } = useMapTime(getTaskMapView, tarkovTime);
  type MapClockPeriod = 'dawn' | 'day' | 'dusk' | 'night' | 'default';
  interface ClockEntryStyle {
    icon: string;
    label: string;
    value: string;
  }
  const DEFAULT_CLOCK_ENTRY_STYLE: ClockEntryStyle = {
    icon: 'text-surface-300/80',
    label: 'text-surface-300/70',
    value: 'text-surface-200/85',
  };
  const MAP_CLOCK_ENTRY_STYLES: Record<MapClockPeriod, ClockEntryStyle> = {
    dawn: {
      icon: 'text-primary-300/80',
      label: 'text-primary-300/70',
      value: 'text-primary-200/85',
    },
    day: {
      icon: 'text-warning-300/80',
      label: 'text-warning-300/70',
      value: 'text-warning-200/85',
    },
    dusk: {
      icon: 'text-warning-300/70',
      label: 'text-warning-300/60 light:text-warning-900',
      value: 'text-warning-200/80',
    },
    night: {
      icon: 'text-info-300/80',
      label: 'text-info-300/70',
      value: 'text-info-200/85',
    },
    default: DEFAULT_CLOCK_ENTRY_STYLE,
  };
  const getClockEntryStyle = (period: string): ClockEntryStyle =>
    MAP_CLOCK_ENTRY_STYLES[period as MapClockPeriod] ?? DEFAULT_CLOCK_ENTRY_STYLE;
  const clockEntryIconClass = (period: string) => getClockEntryStyle(period).icon;
  const clockEntryLabelClass = (period: string) => getClockEntryStyle(period).label;
  const clockEntryValueClass = (period: string) => getClockEntryStyle(period).value;
  const {
    mapHeight,
    mapHeightMax,
    mapHeightMin,
    resizeHandleRef,
    isResizing,
    startResize,
    stopResize,
    onResizeKeydown,
    resetHeight: resetMapHeight,
  } = useMapResize();
  const isMapPanelExpanded = useStorage<boolean>(STORAGE_KEYS.tasksMapPanelExpanded, true);
  const toggleMapPanelVisibility = () => {
    if (isMapFullscreen.value) {
      closeMapFullscreen();
      return;
    }
    if (isMapPanelExpanded.value) {
      stopResize();
    }
    isMapPanelExpanded.value = !isMapPanelExpanded.value;
  };
  // Set from the deep-link pin below; the map shows exactly the tasks the list shows.
  const mapFocusTaskId = ref<string | null>(null);
  const minimumMapReputation = ref<number | null>(null);
  const mapReputationOptions = computed(() => getMapReputationOptions(tasks.value));
  watchEffect(() => {
    const minimum = minimumMapReputation.value;
    if (
      minimum &&
      taskDetailsReady.value &&
      metadataStore.tasksRewardsHydrated &&
      !mapReputationOptions.value.includes(minimum)
    ) {
      minimumMapReputation.value = null;
    }
  });
  const matchesMapReputation = (task: Task) =>
    task.id === mapFocusTaskId.value || meetsMapReputationMinimum(task, minimumMapReputation.value);
  const userHiddenMapTaskIds = computed(() =>
    getListHiddenTaskIds(getHiddenTaskIds.value, {
      searchActive: isSearchActive.value,
      secondaryView: effectiveTaskSecondaryView.value,
      focusTaskId: mapFocusTaskId.value,
    })
  );
  const isIncludedMapTask = (task: Task) =>
    !userHiddenMapTaskIds.value.has(task.id) && matchesMapReputation(task);
  const sourceMapTasks = computed(() =>
    (isSearchActive.value ? filteredTasks.value : visibleTasks.value).filter(isIncludedMapTask)
  );
  const { mapObjectiveMarks, mapObjectiveVisibility, mapTaskIds, hiddenTaskIds, mapTaskColors } =
    useMapObjectiveMarks({
      mapId: selectedMapId,
      shouldShowCompletedObjectives,
      shouldShowLockedObjectives,
      tasks: sourceMapTasks,
    });
  const {
    highlightedTaskId: highlightedMapTaskId,
    lockedTaskId: lockedMapTaskId,
    setMarkerTask: setMarkerMapTask,
    setLegendTask: setLegendMapTask,
    toggleLockedTask: toggleLockedMapTask,
  } = useMapTaskHighlight({
    shownTaskIds: computed(
      () => new Set(mapTaskIds.value.filter((taskId) => !hiddenTaskIds.value.has(taskId)))
    ),
    enabled: computed(() => preferencesStore.getMapObjectiveColorMode === 'task'),
  });
  const { normalizedChapters } = useStorylineChapters();
  const storyEnabled = ref(true);
  const storyProgress = computed(() => storyMapProgress(normalizedChapters.value));
  const storyCandidates = computed(() =>
    showMapDisplay.value && selectedMapId.value
      ? storyMarks(
          storyProgress.value,
          selectedMapId.value,
          searchQuery.value ?? '',
          metadataStore.maps
        )
      : []
  );
  const matchingStory = computed(() =>
    storyCandidates.value.filter((mark) =>
      storyStatusMatches(mark.story.status, effectiveTaskSecondaryView.value)
    )
  );
  const shownStory = computed(() => (storyEnabled.value ? matchingStory.value : []));
  provide(storyLayerKey, {
    enabled: storyEnabled,
    marks: matchingStory,
    total: computed(() => storyCandidates.value.length),
  });
  const combinedMarks = computed(() =>
    shownStory.value.length
      ? [...mapObjectiveMarks.value, ...shownStory.value]
      : mapObjectiveMarks.value
  );
  const mapPlanTasks = computed(() => {
    const taskIds = new Set(mapTaskIds.value);
    return sourceMapTasks.value.filter((task) => taskIds.has(task.id));
  });
  const mapTaskVisibilityContext = computed<MapTaskVisibilityContext | null>(() => {
    if (!showMapDisplay.value) return null;
    return { taskIds: mapTaskIds.value, hiddenTaskIds: hiddenTaskIds.value };
  });
  const impactEligibleTaskIds = computed<Set<string> | undefined>(() => {
    if (!getRespectTaskFiltersForImpact.value) return undefined;
    const options = buildTaskTypeFilterOptions(preferencesStore, tarkovStore, metadataStore);
    const typeFilteredTasks = filterTasksByTypeSettings(tasks.value, options);
    const filteredTasks = getOnlyTasksWithRequiredKeys.value
      ? typeFilteredTasks.filter((task) => (task.requiredKeys?.length ?? 0) > 0)
      : typeFilteredTasks;
    return new Set(filteredTasks.map((task) => task.id));
  });
  const mapContainerRef = ref<HTMLElement | null>(null);
  interface MapComponentRef {
    activateObjectivePopup: (id: string) => boolean;
    closeActivePopup: () => void;
    getViewState: () => MapViewState | null;
    setViewState: (state: MapViewState) => void;
    getFloor: () => string;
    setFloor: (floor: string) => void;
  }
  const leafletMapRef = ref<MapComponentRef | null>(null);
  const { jumpToMapObjective, cleanup: cleanupMapPopup } = useMapObjectivePopup({
    leafletMapRef,
    mapContainerRef,
  });
  const fullscreenLeafletMapRef = ref<MapComponentRef | null>(null);
  const fullscreenMapView = ref<MapViewState | null>(null);
  const fullscreenInitialFloor = ref<string | undefined>(undefined);
  const isMapFullscreen = ref(false);
  const canCleanupInlineScreenshots = computed(
    () => isMapPanelExpanded.value && !isMapFullscreen.value
  );
  const FULLSCREEN_OVERLAY_SELECTOR = '[data-testid="map-fullscreen-overlay"]';
  const getFullscreenOverlay = (): HTMLElement | null =>
    document.querySelector<HTMLElement>(FULLSCREEN_OVERLAY_SELECTOR);
  const FULLSCREEN_FOCUSABLE_SELECTOR = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',');
  const getFullscreenFocusableElements = (container: HTMLElement): HTMLElement[] => {
    return Array.from(
      container.querySelectorAll<HTMLElement>(FULLSCREEN_FOCUSABLE_SELECTOR)
    ).filter((element) => element.getAttribute('aria-hidden') !== 'true');
  };
  let fullscreenOpenerElement: HTMLElement | null = null;
  let fullscreenMapId: string | null = null;
  let inertBackgroundElements: HTMLElement[] = [];
  const collectInertSiblings = (element: HTMLElement): HTMLElement[] => {
    const parent = element.parentElement;
    if (!parent) return [];
    return Array.from(parent.children).filter(
      (child): child is HTMLElement => child !== element && child instanceof HTMLElement
    );
  };
  const collectFullscreenBackgroundElements = (overlay: HTMLElement): HTMLElement[] => {
    const elements: HTMLElement[] = [];
    let node: HTMLElement | null = overlay;
    while (node && node !== document.body) {
      elements.push(...collectInertSiblings(node));
      node = node.parentElement;
    }
    return elements;
  };
  const applyFullscreenBackgroundInert = () => {
    const overlay = getFullscreenOverlay();
    if (!overlay) return;
    inertBackgroundElements = collectFullscreenBackgroundElements(overlay);
    inertBackgroundElements.forEach((element) => {
      element.inert = true;
    });
  };
  const clearFullscreenBackgroundInert = () => {
    inertBackgroundElements.forEach((element) => {
      element.inert = false;
    });
    inertBackgroundElements = [];
  };
  const isInInertBackground = (element: HTMLElement): boolean =>
    inertBackgroundElements.some((background) => background.contains(element));
  const readFullscreenMapView = (): MapViewState | null =>
    fullscreenLeafletMapRef.value?.getViewState() ?? null;
  const readFullscreenFloor = (): string | undefined => fullscreenLeafletMapRef.value?.getFloor();
  const restoreInlineMapView = (view: MapViewState): void => {
    if (fullscreenMapId !== selectedMapId.value) return;
    leafletMapRef.value?.setViewState(view);
  };
  const restoreInlineMapFloor = (floor: string | undefined): void => {
    if (!floor || fullscreenMapId !== selectedMapId.value) return;
    leafletMapRef.value?.setFloor(floor);
  };
  const openMapFullscreen = () => {
    fullscreenMapId = selectedMapId.value;
    const inlineMap = leafletMapRef.value;
    if (inlineMap) {
      fullscreenMapView.value = inlineMap.getViewState();
      fullscreenInitialFloor.value = inlineMap.getFloor();
    }
    // The overlay covers whichever marker was hovered, which then never fires mouseout.
    setMarkerMapTask(null);
    isMapFullscreen.value = true;
  };
  const closeMapFullscreen = () => {
    const overlayView = readFullscreenMapView();
    const overlayFloor = readFullscreenFloor();
    isMapFullscreen.value = false;
    fullscreenMapView.value = null;
    fullscreenInitialFloor.value = undefined;
    // The overlay unmounts only after its leave transition, so release its marker hover now. Only
    // the marker source is cleared; a legend hover or a locked quest is kept.
    setMarkerMapTask(null);
    restoreInlineMapFloor(overlayFloor);
    if (overlayView) nextTick(() => restoreInlineMapView(overlayView));
  };
  const PORTALLED_POPOVER_SELECTOR = '[data-reka-popper-content-wrapper]';
  const isFocusInsidePortalledPopover = (): boolean => {
    const activeElement = document.activeElement;
    if (!(activeElement instanceof HTMLElement)) return false;
    return Boolean(activeElement.closest(PORTALLED_POPOVER_SELECTOR));
  };
  const isPopoverLayerOpen = (): boolean => {
    const layers = document.querySelectorAll<HTMLElement>(
      `${PORTALLED_POPOVER_SELECTOR} [role="dialog"][data-state="open"]`
    );
    return Array.from(layers).some((layer) => !isInInertBackground(layer));
  };
  const shouldCloseOnEscape = (event: KeyboardEvent): boolean =>
    !event.defaultPrevented && !isPopoverLayerOpen();
  const resolveFullscreenTabTarget = (
    event: KeyboardEvent,
    overlay: HTMLElement
  ): HTMLElement | undefined => {
    const focusable = getFullscreenFocusableElements(overlay);
    const [edge, wrap] = event.shiftKey
      ? [focusable[0], focusable[focusable.length - 1]]
      : [focusable[focusable.length - 1], focusable[0]];
    if (document.activeElement === edge) return wrap;
    return overlay.contains(document.activeElement) ? undefined : wrap;
  };
  const trapFullscreenTab = (event: KeyboardEvent) => {
    const overlay = getFullscreenOverlay();
    if (!overlay || isFocusInsidePortalledPopover()) return;
    const target = resolveFullscreenTabTarget(event, overlay);
    if (!target) return;
    event.preventDefault();
    target.focus();
  };
  const handleFullscreenKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Tab') {
      trapFullscreenTab(event);
      return;
    }
    if (event.key === 'Escape' && shouldCloseOnEscape(event)) {
      closeMapFullscreen();
    }
  };
  const bodyScrollLock = useScrollLock(document.body);
  watch(isMapFullscreen, (isActive) => {
    bodyScrollLock.value = isActive;
    if (isActive) {
      fullscreenOpenerElement =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      window.addEventListener('keydown', handleFullscreenKeydown);
      nextTick(() => {
        applyFullscreenBackgroundInert();
        getFullscreenOverlay()
          ?.querySelector<HTMLElement>('[data-testid="map-fullscreen-exit"]')
          ?.focus();
      });
    } else {
      clearFullscreenBackgroundInert();
      window.removeEventListener('keydown', handleFullscreenKeydown);
      if (fullscreenOpenerElement) {
        fullscreenOpenerElement.focus();
        fullscreenOpenerElement = null;
      }
    }
  });
  watch(showMapDisplay, (isMapView) => {
    if (isMapView) return;
    minimumMapReputation.value = null;
    if (isMapFullscreen.value) closeMapFullscreen();
  });
  // Jumping to an objective of a hidden quest shows that quest again so its marker can open.
  const revealObjectiveTask = (objectiveId: string) => {
    const taskId = metadataStore.objectives.find((entry) => entry.id === objectiveId)?.taskId;
    if (taskId && hiddenTaskIds.value.has(taskId)) {
      preferencesStore.clearMapTaskVisibility([taskId]);
    }
  };
  const mapTaskVisibilityActions: MapTaskVisibilityActions = {
    hideTask: (taskId) => preferencesStore.toggleMapHiddenTask(taskId),
    showOnlyTask: (taskId) => preferencesStore.showOnlyMapTask(taskId, mapTaskIds.value),
  };
  const handleJumpToMapObjective = async (objectiveId: string) => {
    isMapPanelExpanded.value = true;
    revealObjectiveTask(objectiveId);
    try {
      await jumpToMapObjective(objectiveId);
    } catch (error) {
      logger.error(`[Tasks] Failed to jump to map objective ${objectiveId}:`, error);
    }
  };
  const {
    taskStatusUpdated,
    taskStatus,
    showUndoButton,
    onTaskAction,
    undoLastAction,
    closeNotification,
    cleanup: cleanupNotification,
  } = useTaskNotification();
  const toast = useToast();
  let activeTaskToastId: ReturnType<typeof toast.add>['id'] | null = null;
  watch(
    [taskStatusUpdated, taskStatus, showUndoButton],
    ([isOpen, message, canUndo]) => {
      if (!isOpen || !message) {
        if (activeTaskToastId !== null) {
          toast.remove(activeTaskToastId);
          activeTaskToastId = null;
        }
        return;
      }
      const toastPayload = {
        title: message,
        color: 'neutral' as const,
        // The notification composable restarts its timer for each task action.
        duration: 0,
        actions: canUndo
          ? [
              {
                label: t('page.tasks.questcard.undo'),
                color: 'primary' as const,
                variant: 'soft' as const,
                onClick: () => {
                  undoLastAction();
                },
              },
            ]
          : undefined,
      };
      const isLive =
        activeTaskToastId !== null &&
        toast.toasts.value.some((item) => item.id === activeTaskToastId);
      if (isLive && activeTaskToastId !== null) {
        toast.update(activeTaskToastId, toastPayload);
        return;
      }
      const notification = toast.add({
        ...toastPayload,
        'onUpdate:open': (open: boolean) => {
          if (!open && activeTaskToastId === notification.id) {
            activeTaskToastId = null;
            closeNotification();
          }
        },
      });
      activeTaskToastId = notification.id;
    },
    { flush: 'post' }
  );
  onScopeDispose(() => {
    if (activeTaskToastId !== null) {
      toast.remove(activeTaskToastId);
      activeTaskToastId = null;
    }
  });
  const { trackFocusedTaskAction, trackFocusedTaskProgress } = useDashboardFocusAnalytics();
  const mergedMaps = computed(() => {
    return (maps.value || []).map((map) => ({
      id: map.id,
      name: map.name,
      mergedIds: (map as unknown as { mergedIds?: string[] }).mergedIds || [map.id],
    }));
  });
  const selectedTraderIds = ref<string[]>([]);
  const mapTaskVisibilityFilterOptions = computed<TaskFilterAndSortOptions>(() => ({
    primaryView: getTaskPrimaryView.value as TaskPrimaryView,
    secondaryView: effectiveTaskSecondaryView.value,
    userView: getTaskUserView.value,
    mapView: getTaskMapView.value,
    traderView: getTaskTraderView.value,
    traderIds: selectedTraderIds.value,
    mergedMaps: mergedMaps.value,
    sortMode: getTaskSortMode.value,
    sortDirection: getTaskSortDirection.value,
  }));
  const toggleMapTaskVisibilityFilter = () => {
    preferencesStore.setHideCompletedMapObjectives(!getHideCompletedMapObjectives.value);
  };
  const router = useRouter();
  useTaskRouteSync({ maps, traders: sortedTraders });
  const { dataLoading, switchMode, switchModeError } = useGameModeSwitch();
  const linkedTaskId = computed(() => getQueryString(route.query.task));
  const catalogMode = computed(() => {
    const mode = metadataStore.currentGameMode;
    return isGameMode(mode) ? mode : undefined;
  });
  watch(catalogMode, () => {
    selectedTraderIds.value = [];
  });
  watch(linkedTaskId, (id) => {
    if (id && selectedTraderIds.value.length) selectedTraderIds.value = [];
  });
  const unavailableTaskId = computed(() => {
    const id = linkedTaskId.value;
    if (!id || !tasks.value.length) return undefined;
    return metadataStore.getTaskById(id) ? undefined : id;
  });
  watch(linkedTaskId, () => {
    switchModeError.value = '';
  });
  const dismissTaskLink = (taskId: string) => {
    const path = router.currentRoute.value.path;
    void queueQueryWrite(async () => {
      const current = router.currentRoute.value;
      if (current.path !== path || getQueryString(current.query.task) !== taskId) return;
      await router.replace({
        query: {
          ...current.query,
          task: undefined,
          highlightObjective: undefined,
          focus: undefined,
        },
      });
    }).catch((error) => logger.error('[Tasks] Failed to dismiss the quest link:', error));
  };
  const canRefreshVisibleTasks = computed(
    () =>
      metadataStore.hasInitialized &&
      !tasksLoading.value &&
      !metadataStore.tasksCoreRefreshing &&
      taskDetailsReady.value
  );
  // Metadata readiness can precede the first debounced filter refresh.
  const hasRefreshedVisibleTasks = ref(false);
  let visibleTaskRefreshGeneration = 0;
  /** Refresh filters before allowing initial results to replace the loading state. */
  const refreshVisibleTasks = async () => {
    const generation = ++visibleTaskRefreshGeneration;
    try {
      await updateVisibleTasks(mapTaskVisibilityFilterOptions.value, tasksLoading.value);
    } catch (error) {
      logger.error('[Tasks] Failed to refresh tasks:', error);
    } finally {
      if (generation === visibleTaskRefreshGeneration) {
        hasRefreshedVisibleTasks.value = canRefreshVisibleTasks.value;
      }
    }
  };
  const debouncedRefreshVisibleTasks = debounce(refreshVisibleTasks, 50);
  // Bumped only for this page's own task actions, so a progress-caused list
  // change can restore the scroll anchor while background updates cannot.
  const localTaskProgressRevision = ref(0);
  const handleTaskAction = (payload: TaskActionPayload) => {
    localTaskProgressRevision.value += 1;
    onTaskAction(payload);
    trackFocusedTaskAction(payload);
    void nextTick(() => {
      void refreshVisibleTasks();
      debouncedRefreshVisibleTasks.cancel();
    });
  };
  watch(
    [
      getTaskPrimaryView,
      effectiveTaskSecondaryView,
      getTaskUserView,
      getTaskMapView,
      getTaskTraderView,
      selectedTraderIds,
      getTaskSortMode,
      getTaskSortDirection,
      getTaskSharedByAllOnly,
      getHideNonKappaTasks,
      getShowNonSpecialTasks,
      getShowLightkeeperTasks,
      getOnlyTasksWithRequiredKeys,
      getRespectTaskFiltersForImpact,
      getHideGlobalTasks,
      getHideCompletedMapObjectives,
      getPinnedTaskIds,
      () => metadataStore.hasInitialized,
      taskDetailsReady,
      tasksLoading,
      tasks,
      maps,
      tasksCompletions,
      unlockedTasks,
      tasksFailed,
      objectiveCompletions,
      userGameEdition,
      editions,
    ],
    () => {
      if (!canRefreshVisibleTasks.value) {
        visibleTaskRefreshGeneration += 1;
        hasRefreshedVisibleTasks.value = false;
        debouncedRefreshVisibleTasks.cancel();
        return;
      }
      void debouncedRefreshVisibleTasks().catch((error) => {
        if (isDebounceRejection(error)) return;
        logger.error('[Tasks] Debounced refresh failed:', error);
      });
    },
    { immediate: true, flush: 'post' }
  );
  const isLoading = computed(
    () => dataLoading.value || !canRefreshVisibleTasks.value || !hasRefreshedVisibleTasks.value
  );
  const {
    filteredTasks,
    mapCompleteTasksCountOnMap,
    mapReputationFilteredTasks,
    searchStatusCounts,
    showMapTaskVisibilityNotice,
  } = useTaskFilters({
    calculateFilteredTasksForOptions: (taskList, options, hideCompletedMapObjectives, overrides) =>
      calculateFilteredTasksForOptions(
        taskList,
        options,
        hideCompletedMapObjectives ?? false,
        overrides
      ),
    getTaskMapView,
    hideCompletedMapObjectives: getHideCompletedMapObjectives,
    isIncludedMapTask,
    mapTaskVisibilityFilterOptions,
    matchesMapReputation,
    normalizedSearch,
    showMapDisplay,
    tasks,
    visibleTasks,
  });
  const graphVisibleTaskIds = computed(() => new Set(visibleTasks.value.map((task) => task.id)));
  const {
    pinnedTask,
    clearPinnedTask,
    handleTaskQueryParam,
    cleanup: cleanupDeepLink,
  } = useTaskDeepLink({
    filteredTasks,
    expandMapPanel: () => {
      isMapPanelExpanded.value = true;
    },
    leafletMapRef,
  });
  watch(
    () => pinnedTask.value?.id ?? null,
    (taskId) => {
      mapFocusTaskId.value = taskId;
    },
    { immediate: true, flush: 'sync' }
  );
  const handleTrackedTaskProgressInteraction = (
    taskId: string,
    interaction: DashboardFocusProgressInteraction
  ) => {
    trackFocusedTaskProgress(taskId, interaction);
  };
  provide(jumpToMapObjectiveKey, handleJumpToMapObjective);
  provide(isMapViewKey, showMapDisplay);
  provide(mapTaskVisibilityKey, mapTaskVisibilityContext);
  provide(impactEligibleTaskIdsKey, impactEligibleTaskIds);
  provide(trackTaskProgressInteractionKey, handleTrackedTaskProgressInteraction);
  const BATCH_SIZE = 8;
  const visibleTaskCount = ref(BATCH_SIZE);
  const taskListRef = ref<HTMLElement | null>(null);
  // Every deliberate change that redefines the visible list. While this key is
  // unchanged, a filtered-list change came from progress (tasks completing,
  // failing, unlocking or reordering) and preserves the loaded batches.
  const deliberateTaskListContextKey = computed(() =>
    [
      route.path,
      catalogMode.value ?? '',
      getTaskPrimaryView.value,
      effectiveTaskSecondaryView.value,
      getTaskUserView.value,
      getTaskMapView.value,
      getTaskTraderView.value,
      selectedTraderIds.value.join(','),
      getTaskSortMode.value,
      getTaskSortDirection.value,
      getTaskSharedByAllOnly.value,
      getHideNonKappaTasks.value,
      getShowNonSpecialTasks.value,
      getShowLightkeeperTasks.value,
      getOnlyTasksWithRequiredKeys.value,
      getRespectTaskFiltersForImpact.value,
      getHideGlobalTasks.value,
      getHideCompletedMapObjectives.value,
      minimumMapReputation.value ?? '',
      normalizedSearch.value,
    ].join('|')
  );
  const loadMoreSentinel = ref<HTMLElement | null>(null);
  // Quests hidden from the map leave the main list so it matches the map; the task opened from a
  // link stays in its own section.
  const hiddenListTaskIds = computed<ReadonlySet<string>>(() => {
    if (!showMapDisplay.value) return new Set();
    const hidden = getHiddenMapTaskIds(mapTaskIds.value, hiddenTaskIds.value);
    return new Set(hidden.filter((taskId) => taskId !== pinnedTask.value?.id));
  });
  // Quests the user hid from task lists sit in their own collapsed section; hiding is view-only.
  const userHiddenListTaskIds = computed(() =>
    getListHiddenTaskIds(getHiddenTaskIds.value, {
      searchActive: isSearchActive.value,
      secondaryView: effectiveTaskSecondaryView.value,
      focusTaskId: pinnedTask.value?.id ?? null,
    })
  );
  const unorderedListedTasks = computed(() =>
    mapReputationFilteredTasks.value.filter(
      (task) => !hiddenListTaskIds.value.has(task.id) && !userHiddenListTaskIds.value.has(task.id)
    )
  );
  // The trader view mirrors the in-game Loyalty Level / Essential Tasks sections when the overlay
  // supplies groups; otherwise it stays one sorted list. Search stays flat to preserve relevance ordering.
  const shouldGroupTraderTasks = computed(
    () =>
      getTaskPrimaryView.value === 'traders' &&
      !isSearchActive.value &&
      hasTraderTaskGroups(unorderedListedTasks.value)
  );
  const listedTasks = computed(() =>
    shouldGroupTraderTasks.value
      ? orderTasksByTraderSection(unorderedListedTasks.value, new Set(getPinnedTaskIds.value))
      : unorderedListedTasks.value
  );
  const hiddenListTasks = computed(() =>
    mapReputationFilteredTasks.value.filter(
      (task) => hiddenListTaskIds.value.has(task.id) && !userHiddenListTaskIds.value.has(task.id)
    )
  );
  const userHiddenListTasks = computed(() =>
    mapReputationFilteredTasks.value.filter((task) => userHiddenListTaskIds.value.has(task.id))
  );
  const unhideListedTasks = () => {
    preferencesStore.unhideTasks(userHiddenListTasks.value.map((task) => task.id));
  };
  const showHiddenListTasks = () => {
    preferencesStore.clearMapTaskVisibility([...hiddenListTaskIds.value]);
  };
  const visibleTasksSlice = computed(() => {
    if (!pinnedTask.value) {
      return listedTasks.value.slice(0, visibleTaskCount.value);
    }
    const remaining = listedTasks.value.filter((task) => task.id !== pinnedTask.value?.id);
    const sliceCount = Math.max(visibleTaskCount.value - 1, 0);
    return [pinnedTask.value, ...remaining.slice(0, sliceCount)];
  });
  const focusedTaskInSlice = computed(() => {
    if (!pinnedTask.value) return [];
    return [pinnedTask.value];
  });
  const focusTaskId = computed(() => pinnedTask.value?.id ?? null);
  const mapCardScope = computed(() =>
    getTaskPrimaryView.value === 'maps' ? [catalogMode.value, getTaskMapView.value].join(':') : null
  );
  const {
    cards,
    count: mapCardCount,
    hasExpanded: hasExpandedMapCards,
    toggleAll: toggleMapCards,
  } = useMapTaskExpansion(listedTasks, focusTaskId, linkedTaskId, mapCardScope);
  provide(mapTaskExpansionKey, cards);
  const pinnedTasksInSlice = computed(() => {
    const pinnedIds = getPinnedTaskIds.value.filter((id) => id !== focusTaskId.value);
    if (!pinnedIds.length) return [];
    const pinnedIdSet = new Set(pinnedIds);
    return visibleTasksSlice.value.filter((task) => pinnedIdSet.has(task.id));
  });
  const unpinnedTasksInSlice = computed(() => {
    const pinnedIds = getPinnedTaskIds.value.filter((id) => id !== focusTaskId.value);
    if (!pinnedIds.length) {
      return visibleTasksSlice.value.filter((task) => task.id !== focusTaskId.value);
    }
    const pinnedIdSet = new Set(pinnedIds);
    return visibleTasksSlice.value.filter(
      (task) => task.id !== focusTaskId.value && !pinnedIdSet.has(task.id)
    );
  });
  const shouldGroupGlobalTasks = computed(() => {
    return showMapDisplay.value && !getHideGlobalTasks.value;
  });
  const mapSpecificTasksInSlice = computed(() => {
    if (!shouldGroupGlobalTasks.value) return unpinnedTasksInSlice.value;
    return unpinnedTasksInSlice.value.filter((task) => !isGlobalTask(task));
  });
  const globalTasksInSlice = computed(() => {
    if (!shouldGroupGlobalTasks.value) return [];
    return unpinnedTasksInSlice.value.filter((task) => isGlobalTask(task));
  });
  const hasMoreTasks = computed(() => visibleTaskCount.value < listedTasks.value.length);
  const loadMoreTasks = () => {
    if (!hasMoreTasks.value) return;
    visibleTaskCount.value = Math.min(
      visibleTaskCount.value + BATCH_SIZE,
      listedTasks.value.length
    );
  };
  const { checkAndLoadMore } = useInfiniteScroll(loadMoreSentinel, loadMoreTasks, {
    autoLoadOnReady: false,
    enabled: hasMoreTasks,
    maxAutoLoads: 8,
    rootMargin: '700px',
  });
  useTasksPageEffects({
    batchSize: BATCH_SIZE,
    checkAndLoadMore,
    deliberateContextKey: deliberateTaskListContextKey,
    filteredTasks,
    handleTaskQueryParam,
    localProgressRevision: localTaskProgressRevision,
    metadataStore,
    route,
    selectedMapData,
    showMapDisplay,
    stopResize,
    taskListRef,
    tasksLoading: isLoading,
    visibleTaskCount,
  });
  watch(
    () =>
      showMapDisplay.value &&
      Boolean(selectedMapData.value) &&
      (isMapPanelExpanded.value || isMapFullscreen.value),
    (visible) => raidPosition?.setScreenshotCleanupMapVisible(visible),
    { immediate: true, flush: 'sync' }
  );
  onBeforeUnmount(() => {
    debouncedRefreshVisibleTasks.cancel();
    cleanupTaskSearch();
    stopResize();
    cleanupMapPopup();
    cleanupNotification();
    cleanupDeepLink();
    isMapFullscreen.value = false;
    raidPosition?.setScreenshotCleanupMapVisible(false);
    bodyScrollLock.value = false;
    fullscreenOpenerElement = null;
    clearFullscreenBackgroundInert();
    window.removeEventListener('keydown', handleFullscreenKeydown);
  });
</script>
