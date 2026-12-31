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
          <!-- Keep the trader selection watchers mounted when only the graph scope is visible. -->
          <TaskFilterBar
            v-show="!hideTaskToolbar"
            v-model:trader-ids="selectedTraderIds"
            :compact-trader-view="compactTraderView"
            :is-search-active="hasSearchQuery"
            :active-status-view="effectiveTaskSecondaryView"
            :search-status-counts="searchStatusCounts"
            :invalid-count="invalidCount"
            :invalid-active="invalidActive"
            @select-invalid="selectInvalid"
            @pin-status="pinSearchStatus"
          />
          <TaskSearchScopeHint
            :visible="showTaskSearchHint"
            :query="normalizedSearch"
            :pinned-status="pinnedSearchStatus"
            :return-status="savedTaskSecondaryView"
            @clear="clearSearch"
          />
          <component
            :is="alternateTaskView"
            v-if="showAlternateTaskView"
            v-bind="alternateTaskViewProps"
          />
          <template v-else>
            <div v-if="showMapDisplay" ref="mapContainerRef" class="mb-6">
              <TaskMapDisplayCard
                ref="mapCard"
                v-model:minimum-reputation="minimumMapReputation"
                :view="taskMapView"
                :expanded="isMapPanelExpanded"
                :can-cleanup-screenshots="canCleanupInlineScreenshots"
                :resize="mapResize"
                :objective-visibility="mapObjectiveVisibility"
                :summary-tasks="filteredTasks"
                @open-fullscreen="openMapFullscreen"
                @highlight="setLegendMapTask"
                @toggle-highlight-lock="toggleLockedMapTask"
                @objective-hover="setMarkerMapTask"
              />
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
              <TaskListSections
                ref="taskListSections"
                :user-hidden-tasks="userHiddenListTasks"
                :hidden-tasks="hiddenListTasks"
                :focused-tasks="focusedTaskInSlice"
                :pinned-tasks="pinnedTasksInSlice"
                :map-specific-tasks="mapSpecificTasksInSlice"
                :global-tasks="globalTasksInSlice"
                :group-trader-tasks="shouldGroupTraderTasks"
                :trader-sections="traderTaskSectionSlice?.groups"
                :group-global-tasks="shouldGroupGlobalTasks"
                :is-global-task="isGlobalTask"
                :show-visibility-notice="showMapTaskVisibilityNotice"
                :completed-on-map-count="mapCompleteTasksCountOnMap"
                :hiding-completed-on-map="getHideCompletedMapObjectives"
                :has-more="hasMoreTasks"
                @on-task-action="handleTaskAction"
                @show-user-hidden="unhideListedTasks"
                @show-hidden="showHiddenListTasks"
                @clear-focus="clearPinnedTask"
                @toggle-visibility-notice="toggleMapTaskVisibilityFilter"
                @toggle-trader-section="toggleTraderSection"
              />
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
        <TaskMapFullscreenModal
          v-if="isMapFullscreen"
          ref="fullscreenMap"
          v-model:minimum-reputation="minimumMapReputation"
          :view="taskMapView"
          :initial-view="fullscreenMapView"
          :initial-floor="fullscreenInitialFloor"
          @close="closeMapFullscreen"
          @highlight="setLegendMapTask"
          @toggle-highlight-lock="toggleLockedMapTask"
          @objective-hover="setMarkerMapTask"
        />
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
  import { useMapTime } from '@/composables/useMapTime';
  import { usePageHelpState } from '@/composables/usePageHelpState';
  import { useSharedBreakpoints } from '@/composables/useSharedBreakpoints';
  import { useStorylineChapters } from '@/composables/useStorylineChapters';
  import { useTarkovTime } from '@/composables/useTarkovTime';
  import { useTaskAccountScope } from '@/composables/useTaskAccountScope';
  import { useTaskDeepLink } from '@/composables/useTaskDeepLink';
  import { useTaskFiltering } from '@/composables/useTaskFiltering';
  import { useTaskNotification } from '@/composables/useTaskNotification';
  import { useTaskRouteSync } from '@/composables/useTaskRouteSync';
  import { useAppRaidPosition } from '@/features/maps/composables/useAppRaidPosition';
  import { useMapTaskHighlight } from '@/features/maps/composables/useMapTaskHighlight';
  import RaidServerDetails from '@/features/maps/RaidServerDetails.vue';
  import { storyLayerKey, useStoryMapLayer } from '@/features/maps/storyLayer';
  import { useAdminTaskAuditAccess } from '@/features/tasks/composables/useAdminTaskAuditAccess';
  import { useMapReputationFilter } from '@/features/tasks/composables/useMapReputationFilter';
  import {
    mapTaskExpansionKey,
    useMapTaskExpansion,
  } from '@/features/tasks/composables/useMapTaskExpansion';
  import { useTaskFilters } from '@/features/tasks/composables/useTaskFilters';
  import { useTaskMapResize } from '@/features/tasks/composables/useTaskMapResize';
  import {
    resolveEffectiveSecondaryView,
    useTaskSearchQuery,
  } from '@/features/tasks/composables/useTaskSearchQuery';
  import { useTasksPageEffects } from '@/features/tasks/composables/useTasksPageEffects';
  import { useTraderSectionCollapse } from '@/features/tasks/composables/useTraderSectionCollapse';
  import { getListHiddenTaskIds } from '@/features/tasks/hiddenTasks';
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
  import { auditTaskCatalog } from '@/features/tasks/taskCatalogAudit';
  import TaskCatalogAudit from '@/features/tasks/TaskCatalogAudit.vue';
  import TaskEmptyState from '@/features/tasks/TaskEmptyState.vue';
  import TaskLinkUnavailable from '@/features/tasks/TaskLinkUnavailable.vue';
  import TaskListSections from '@/features/tasks/TaskListSections.vue';
  import TaskLoadingState from '@/features/tasks/TaskLoadingState.vue';
  import TaskMapDisplayCard from '@/features/tasks/TaskMapDisplayCard.vue';
  import TaskMapFullscreenModal from '@/features/tasks/TaskMapFullscreenModal.vue';
  import TaskSearchScopeHint from '@/features/tasks/TaskSearchScopeHint.vue';
  import TaskStorylineProgress from '@/features/tasks/TaskStorylineProgress.vue';
  import {
    expandedBudgetForTraderSection,
    hasTraderTaskGroups,
    orderTasksByTraderSection,
    sliceTraderTaskSections,
    type TraderLoyaltySection,
  } from '@/features/tasks/traderTaskGroups';
  import { tradersWithTasks } from '@/features/traders/traderPlan';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { useProgressStore } from '@/stores/useProgress';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { isGameMode } from '@/utils/constants';
  import { debounce, isDebounceRejection } from '@/utils/debounce';
  import { logger } from '@/utils/logger';
  import {
    getHiddenMapTaskIds,
    meetsMapReputationMinimum,
    type MapTaskVisibilityActions,
  } from '@/utils/maps/mapTaskVisibility';
  import { getQueryString, queueQueryWrite } from '@/utils/routeHelpers';
  import { STORAGE_KEYS } from '@/utils/storageKeys';
  import { isCompactTaskTraderPath, resolveTaskRouteView } from '@/utils/taskRouteView';
  import { buildTaskTypeFilterOptions, filterTasksByTypeSettings } from '@/utils/taskTypeFilters';
  import type { MapViewState } from '@/composables/useLeafletMap';
  import type { TaskActionPayload } from '@/composables/useTaskActions';
  import type { TaskMapClockEntry, TaskMapView } from '@/features/tasks/taskMapView';
  import type { Task } from '@/types/tarkov';
  import type { TaskFilterAndSortOptions, TaskPrimaryView } from '@/types/taskFilter';
  const TaskGraphScope = defineAsyncComponent(() => import('@/features/tasks/TaskGraphScope.vue'));
  const { t, locale } = useI18n({ useScope: 'global' });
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
  const {
    isGlobalTask,
    visibleTasks,
    teamMapAccounts,
    updateVisibleTasks,
    calculateFilteredTasksForOptions,
  } = useTaskFiltering();
  const { shownMemberKey } = useTaskAccountScope();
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
  const showGraphView = computed(() => {
    return getTaskPrimaryView.value === 'graph';
  });
  const { lgAndUp } = useSharedBreakpoints();
  // Below lg the Graph route explains its width requirement, and the toolbar has nothing to act on.
  const graphGoal = computed<'kappa' | 'lightkeeper' | 'trader'>(() => {
    const goal = getQueryString(route.query.goal);
    return goal === 'kappa' || goal === 'lightkeeper' ? goal : 'trader';
  });
  const hideTaskToolbar = computed(
    () => showGraphView.value && (!lgAndUp.value || graphGoal.value !== 'trader')
  );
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
  const mapClockEntries = computed<TaskMapClockEntry[]>(() =>
    mapTimeEntries.value.map(({ cultist, cultistScope, icon, period, value }) => ({
      cultist,
      cultistScope,
      icon,
      period,
      value,
      label: getMapTimeLabel(period),
    }))
  );
  const isMapPanelExpanded = useStorage<boolean>(STORAGE_KEYS.tasksMapPanelExpanded, true);
  const mapResize = useTaskMapResize(isMapPanelExpanded);
  const { stopResize } = mapResize;
  // Set from the deep-link pin below; the map shows exactly the tasks the list shows.
  const mapFocusTaskId = ref<string | null>(null);
  const { levels: mapReputationLevels, minimum: minimumMapReputation } = useMapReputationFilter(
    () => {
      const onMap = new Set(eligibleMapTaskIds.value);
      return eligibleMapTasks.value.filter((task) => onMap.has(task.id));
    }
  );
  const matchesMapReputation = (task: Task) =>
    task.id === mapFocusTaskId.value || meetsMapReputationMinimum(task, minimumMapReputation.value);
  const userHiddenMapTaskIds = computed(() =>
    getListHiddenTaskIds(getHiddenTaskIds.value, {
      searchActive: isSearchActive.value,
      secondaryView: effectiveTaskSecondaryView.value,
      focusTaskId: mapFocusTaskId.value,
    })
  );
  const isEligibleMapTask = (task: Task) => !userHiddenMapTaskIds.value.has(task.id);
  const isIncludedMapTask = (task: Task) => isEligibleMapTask(task) && matchesMapReputation(task);
  // Every quest the map would list before the reputation filter, which takes its choices from them.
  const eligibleMapTasks = computed(() =>
    (isSearchActive.value ? filteredTasks.value : visibleTasks.value).filter(isEligibleMapTask)
  );
  const sourceMapTasks = computed(() => eligibleMapTasks.value.filter(matchesMapReputation));
  const sourceMapTaskIds = computed(() => new Set(sourceMapTasks.value.map((task) => task.id)));
  const {
    mapObjectiveMarks,
    mapObjectiveVisibility,
    mapTaskIds,
    eligibleTaskIds: eligibleMapTaskIds,
    hasMapQuests,
    hiddenTaskIds,
    mapTaskColors,
  } = useMapObjectiveMarks({
    mapId: selectedMapId,
    shouldShowCompletedObjectives,
    shouldShowLockedObjectives,
    tasks: eligibleMapTasks,
    isTaskIncluded: (taskId) => sourceMapTaskIds.value.has(taskId),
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
  const storyLayer = useStoryMapLayer({
    chapters: normalizedChapters,
    mapId: computed(() => (showMapDisplay.value ? selectedMapId.value : null)),
    search: normalizedSearch,
    view: effectiveTaskSecondaryView,
    maps: computed(() => metadataStore.maps),
    baseMarks: mapObjectiveMarks,
  });
  provide(storyLayerKey, {
    enabled: storyLayer.enabled,
    marks: storyLayer.marks,
    total: storyLayer.total,
  });
  const combinedMarks = storyLayer.combinedMarks;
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
  const mapCard = useTemplateRef('mapCard');
  const leafletMapRef = computed(() => mapCard.value?.leafletMap ?? null);
  const {
    jumpToMapObjective,
    openObjectivePopup,
    cleanup: cleanupMapPopup,
  } = useMapObjectivePopup({
    leafletMapRef,
    mapContainerRef,
  });
  const fullscreenMap = useTemplateRef('fullscreenMap');
  const fullscreenLeafletMapRef = computed(() => fullscreenMap.value?.leafletMap ?? null);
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
    // The raid clock is hidden on narrow screens, and a hidden element cannot take focus.
    return Array.from(
      container.querySelectorAll<HTMLElement>(FULLSCREEN_FOCUSABLE_SELECTOR)
    ).filter(
      (element) =>
        element.getAttribute('aria-hidden') !== 'true' && (element.checkVisibility?.() ?? true)
    );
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
  // Read only while the inline card or the fullscreen overlay is mounted, as the inline map was.
  const taskMapView = computed<TaskMapView>(() => ({
    map: selectedMapData.value,
    marks: combinedMarks.value,
    raidPosition: mapRaidPosition.value,
    taskVisibilityActions: mapTaskVisibilityActions,
    showExtracts: preferencesStore.getShowMapExtracts,
    clockEntries: mapClockEntries.value,
    planTasks: mapPlanTasks.value,
    hiddenTaskIds: hiddenTaskIds.value,
    taskColors: mapTaskColors.value,
    reputationLevels: mapReputationLevels.value,
    reputationReady: metadataStore.tasksRewardsHydrated,
    hasMapQuests: hasMapQuests.value,
    highlightedTaskId: highlightedMapTaskId.value,
    lockedTaskId: lockedMapTaskId.value,
  }));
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
  const adminAuditAccess = useAdminTaskAuditAccess();
  const canViewInvalid = computed(
    () => adminAuditAccess.value && getTaskPrimaryView.value === 'all'
  );
  const invalidRequested = ref(false);
  const invalidActive = computed(() => canViewInvalid.value && invalidRequested.value);
  const selectInvalid = (active: boolean) => {
    invalidRequested.value = active && canViewInvalid.value;
  };
  watch(
    canViewInvalid,
    (allowed) => {
      if (!allowed) invalidRequested.value = false;
    },
    { flush: 'sync' }
  );
  const taskCatalogModeReady = computed(
    () =>
      Boolean(catalogMode.value) &&
      metadataStore.tasksCoreGameMode === catalogMode.value &&
      metadataStore.tasksRewardsGameMode === catalogMode.value &&
      metadataStore.tasksRewardsHydrated
  );
  const catalogAuditReady = computed(
    () =>
      taskCatalogModeReady.value &&
      canRefreshVisibleTasks.value &&
      metadataStore.prestigeCatalogReady &&
      !dataLoading.value
  );
  const catalogIssues = computed(() => {
    if (!canViewInvalid.value || !catalogAuditReady.value || !catalogMode.value) return [];
    return auditTaskCatalog(tasks.value, catalogMode.value, metadataStore.prestigeTaskMap);
  });
  const alternateTaskView = computed(() =>
    invalidActive.value ? TaskCatalogAudit : TaskGraphScope
  );
  const showAlternateTaskView = computed(() => invalidActive.value || showGraphView.value);
  const alternateTaskViewProps = computed(() =>
    invalidActive.value
      ? {
          issues: catalogIssues.value,
          ready: catalogAuditReady.value,
          unavailable: Boolean(metadataStore.prestigeError),
        }
      : {
          goal: graphGoal.value,
          allowedTaskIds: graphVisibleTaskIds.value,
          canEdit: canEditGraphTask.value,
          'onOn-task-action': handleTaskAction,
        }
  );
  const showTaskSearchHint = computed(() => showSearchScopeHint.value && !invalidActive.value);
  const availableInvalidCount = computed(() =>
    catalogAuditReady.value ? catalogIssues.value.length : null
  );
  const invalidCount = computed(() =>
    canViewInvalid.value ? availableInvalidCount.value : undefined
  );
  watch(catalogMode, () => {
    selectedTraderIds.value = [];
  });
  watch(linkedTaskId, (id) => {
    if (!id) return;
    invalidRequested.value = false;
    if (selectedTraderIds.value.length) selectedTraderIds.value = [];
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
      teamMapAccounts,
      shownMemberKey,
      userGameEdition,
      editions,
      locale,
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
  // Only this personal page supplies editing controls. Other graph consumers are read-only.
  const canEditGraphTask = computed(
    () =>
      getTaskUserView.value === 'self' &&
      !metadataStore.tasksCoreRefreshing &&
      metadataStore.tasksCoreGameMode === tarkovStore.getCurrentGameMode()
  );
  // A pending personal Undo must not survive a change of character or viewing scope.
  watch([getTaskUserView, () => tarkovStore.getCurrentGameMode()], () => {
    if (showGraphView.value) closeNotification();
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
    openObjectivePopup,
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
      shownMemberKey.value,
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
  const taskListSections = useTemplateRef('taskListSections');
  const loadMoreSentinel = computed(() => taskListSections.value?.sentinel ?? null);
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
  const traderSectionScope = computed(() =>
    getTaskPrimaryView.value === 'traders' && catalogMode.value && getTaskTraderView.value
      ? `${catalogMode.value}:${getTaskTraderView.value}`
      : null
  );
  const { collapsedSections: collapsedTraderSections, toggle: toggleCollapsedTraderSection } =
    useTraderSectionCollapse(traderSectionScope);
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
  const pinnedListTaskIdSet = computed(
    () => new Set(getPinnedTaskIds.value.filter((id) => id !== focusTaskId.value))
  );
  const pinnedListedTaskCount = computed(() => {
    if (!pinnedListTaskIdSet.value.size) return 0;
    return listedTasks.value.filter((task) => pinnedListTaskIdSet.value.has(task.id)).length;
  });
  const pinnedTasksInSlice = computed(() => {
    if (!pinnedListTaskIdSet.value.size) return [];
    return visibleTasksSlice.value.filter((task) => pinnedListTaskIdSet.value.has(task.id));
  });
  const unpinnedTasksInSlice = computed(() => {
    if (!pinnedListTaskIdSet.value.size) {
      return visibleTasksSlice.value.filter((task) => task.id !== focusTaskId.value);
    }
    return visibleTasksSlice.value.filter(
      (task) => task.id !== focusTaskId.value && !pinnedListTaskIdSet.value.has(task.id)
    );
  });
  const unpinnedListedTasks = computed(() =>
    listedTasks.value.filter(
      (task) => task.id !== focusTaskId.value && !pinnedListTaskIdSet.value.has(task.id)
    )
  );
  const fixedPrefixTotal = computed(
    () => focusedTaskInSlice.value.length + pinnedListedTaskCount.value
  );
  const hasMorePinnedTasks = computed(
    () => pinnedTasksInSlice.value.length < pinnedListedTaskCount.value
  );
  const traderExpandedBudget = computed(() =>
    Math.max(visibleTaskCount.value - fixedPrefixTotal.value, 0)
  );
  // Pinned tasks load first: sections wait so their headers never sit above an unloaded pin.
  const traderTaskSectionSlice = computed(() => {
    if (!shouldGroupTraderTasks.value) return null;
    if (hasMorePinnedTasks.value) return { groups: [], hasMore: true };
    return sliceTraderTaskSections(
      unpinnedListedTasks.value,
      collapsedTraderSections.value,
      traderExpandedBudget.value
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
  // A map-focused task can sit outside the list, yet still takes one of the visible slots.
  const loadableTaskCount = computed(
    () => unpinnedListedTasks.value.length + fixedPrefixTotal.value
  );
  const hasMoreTasks = computed(() =>
    traderTaskSectionSlice.value
      ? traderTaskSectionSlice.value.hasMore
      : visibleTaskCount.value < loadableTaskCount.value
  );
  const loadMoreTasks = () => {
    if (!hasMoreTasks.value) return;
    visibleTaskCount.value = Math.min(visibleTaskCount.value + BATCH_SIZE, loadableTaskCount.value);
  };
  const { checkAndLoadMore } = useInfiniteScroll(loadMoreSentinel, loadMoreTasks, {
    autoLoadOnReady: false,
    enabled: hasMoreTasks,
    maxAutoLoads: 8,
    rootMargin: '700px',
  });
  const toggleTraderSection = (section: TraderLoyaltySection) => {
    const collapsed = toggleCollapsedTraderSection(section);
    if (!collapsed && shouldGroupTraderTasks.value) {
      const required = expandedBudgetForTraderSection(
        unpinnedListedTasks.value,
        collapsedTraderSections.value,
        section,
        BATCH_SIZE
      );
      visibleTaskCount.value = Math.max(visibleTaskCount.value, fixedPrefixTotal.value + required);
    }
    void nextTick(() => {
      void checkAndLoadMore();
    });
  };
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
