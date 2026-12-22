<template>
  <div class="mb-6 space-y-3">
    <StatusTabBar
      :tabs="statusTabs"
      :model-value="selectedTab"
      :group-label="t('page.tasks.status_tabs_label')"
      :inert-when-selected="!isSearchActive"
      @update:model-value="setSecondaryView"
    >
      <template #actions>
        <div :class="auditControlsClass">
          <TaskTeamFilter />
          <!-- The graph lays tasks out by dependency, so sorting only applies to list views. -->
          <SortControl
            v-if="!isGraphView"
            v-model="taskSortMode"
            :items="sortOptions"
            :label="t('page.tasks.sort.aria_label')"
            :leading-icon="currentSortIcon"
            :direction="taskSortDirection"
            select-class="min-w-0 flex-1 sm:w-40 sm:flex-none 2xl:w-44"
            @toggle-direction="toggleSortDirection"
          />
          <TaskFiltersPopover v-model:trader-ids="traderIds" :trader-options="listTraderOptions" />
        </div>
      </template>
    </StatusTabBar>
    <ActiveFilterChips
      :class="auditChipsClass"
      test-id-prefix="task-active-filters"
      :filters="activeFilters"
    />
    <!-- Phones keep one scrolling row (the selected map is scrolled into view); wider screens wrap
         so every map and its count is visible at once. -->
    <div
      v-if="primaryView === 'maps' && maps.length > 0"
      ref="mapPickerRef"
      data-testid="task-map-picker"
      class="relative w-full scrollbar-thin overflow-x-auto pb-1 [-webkit-overflow-scrolling:touch] sm:overflow-visible sm:pb-0"
    >
      <div
        class="bg-surface-900 border-line flex w-max min-w-full gap-1.5 rounded-lg border px-3 py-3 shadow-sm sm:w-full sm:flex-wrap sm:px-4"
      >
        <UButton
          v-for="mapOption in mapOptions"
          :key="mapOption.value"
          type="button"
          variant="ghost"
          color="neutral"
          size="sm"
          :disabled="mapOption.selected"
          :aria-pressed="mapOption.selected"
          :class="['shrink-0 gap-1.5', ...mapOption.tabClass]"
          @click="onMapSelect(mapOption)"
        >
          <UIcon
            name="i-mdi-map-marker"
            :class="[
              'text-primary-300 light:text-primary-700 size-3.5 shrink-0',
              mapOption.iconClass,
            ]"
            aria-hidden="true"
          />
          <span :class="['text-xs whitespace-nowrap', mapOption.labelClass]">
            {{ mapOption.label }}
          </span>
          <span
            :class="[
              'light:text-surface-50 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold text-white',
              mapOption.countClass,
            ]"
          >
            {{ mapOption.count }}
          </span>
        </UButton>
      </div>
    </div>
    <div
      v-if="showTraderPicker && traders.length > 0"
      class="w-full scrollbar-thin overflow-x-auto pb-1 [-webkit-overflow-scrolling:touch]"
    >
      <div
        class="bg-surface-900 border-line flex w-max min-w-full gap-1 rounded-lg border px-3 py-3 shadow-sm sm:px-4"
      >
        <UButton
          v-for="trader in traders"
          :key="trader.id"
          type="button"
          variant="ghost"
          color="neutral"
          size="sm"
          :disabled="preferencesStore.getTaskTraderView === trader.id"
          :aria-pressed="preferencesStore.getTaskTraderView === trader.id"
          :class="['gap-2', ...getPickerTabClass(preferencesStore.getTaskTraderView === trader.id)]"
          @click="onTraderSelect(trader.id)"
        >
          <div class="relative">
            <div class="bg-surface-800 h-8 w-8 overflow-hidden rounded-full">
              <img
                v-if="trader.imageLink"
                :src="trader.imageLink"
                :alt="trader.name"
                class="h-full w-full object-cover"
              />
              <UIcon v-else name="i-mdi-account-circle" class="text-surface-500 h-full w-full" />
            </div>
            <span
              class="bg-pve-500 light:text-surface-50 absolute -top-1 -right-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-0.5 text-[10px] font-bold text-white"
            >
              {{ traderCounts[trader.id] }}
            </span>
          </div>
          <span class="text-xs font-medium whitespace-nowrap">{{ trader.name }}</span>
        </UButton>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { useResizeObserver } from '@vueuse/core';
  import ActiveFilterChips from '@/components/ui/ActiveFilterChips.vue';
  import SortControl from '@/components/ui/SortControl.vue';
  import StatusTabBar from '@/components/ui/StatusTabBar.vue';
  import { useTaskFiltering } from '@/composables/useTaskFiltering';
  import { useTaskContentFilters } from '@/features/tasks/composables/useTaskContentFilters';
  import TaskFiltersPopover from '@/features/tasks/TaskFiltersPopover.vue';
  import TaskTeamFilter from '@/features/tasks/TaskTeamFilter.vue';
  import { tradersWithTasks } from '@/features/traders/traderPlan';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { TASK_SORT_MODES } from '@/types/taskSort';
  import { ALL_TAB_ICON, getPickerTabClass } from '@/utils/statusTones';
  import {
    getTaskSecondaryViewForPrimaryView,
    normalizeSecondaryView,
    normalizeSortMode,
  } from '@/utils/taskTypeFilters';
  import type { TaskStatusCounts } from '@/features/tasks/composables/useTaskFilters';
  import type { TaskSecondaryView } from '@/types/taskFilter';
  import type { TaskSortDirection, TaskSortMode } from '@/types/taskSort';
  import type { StatusTabItem, StatusTone } from '@/utils/statusTones';
  const props = defineProps<{
    compactTraderView?: boolean;
    /** A search is typed, so status tabs narrow it instead of saving a preference. */
    isSearchActive?: boolean;
    /** Status the list currently filters by; `all` while a search spans every status. */
    activeStatusView?: TaskSecondaryView;
    searchStatusCounts?: TaskStatusCounts | null;
    /** Undefined means the administrator-only diagnostic tab is unavailable. */
    invalidCount?: number | null;
    invalidActive?: boolean;
  }>();
  const traderIds = defineModel<string[]>('traderIds', { default: () => [] });
  const emit = defineEmits<{
    'pin-status': [status: TaskSecondaryView];
    'select-invalid': [active: boolean];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const preferencesStore = usePreferencesStore();
  const metadataStore = useMetadataStore();
  const { activeFilters: contentFilters } = useTaskContentFilters();
  const { calculateMapTaskTotals, calculateStatusCounts, calculateTraderCounts } =
    useTaskFiltering();
  const primaryView = computed(() => preferencesStore.getTaskPrimaryView);
  const isGraphView = computed(() => primaryView.value === 'graph');
  const showTraderPicker = computed(() => isGraphView.value || props.compactTraderView);
  const isTraderHubTaskView = computed(
    () => primaryView.value === 'traders' && !props.compactTraderView
  );
  const listTraderOptions = computed(() =>
    primaryView.value === 'all'
      ? tradersWithTasks(metadataStore.sortedTraders, metadataStore.tasks)
      : []
  );
  const activeFilters = computed(() => {
    // Clear all invokes every chip before the parent can echo the new v-model value.
    const selected = new Set(traderIds.value);
    return [
      ...contentFilters.value,
      ...listTraderOptions.value
        .filter((trader) => selected.has(trader.id))
        .map((trader) => ({
          key: `trader-${trader.id}`,
          label: trader.name,
          clear: () => {
            selected.delete(trader.id);
            traderIds.value = [...selected];
          },
        })),
    ];
  });
  const maps = computed(() => metadataStore.mapsWithSvg);
  const secondaryView = computed(() =>
    getTaskSecondaryViewForPrimaryView(primaryView.value, preferencesStore.getTaskSecondaryView)
  );
  const selectedStatusView = computed(() => props.activeStatusView ?? secondaryView.value);
  const auditControlsClass = computed(() => (props.invalidActive ? 'hidden' : 'contents'));
  const auditChipsClass = computed(() => (props.invalidActive ? 'hidden' : undefined));
  const showInvalid = computed(
    () => primaryView.value === 'all' && props.invalidCount !== undefined
  );
  const selectedTab = computed(() =>
    showInvalid.value && props.invalidActive ? 'invalid' : selectedStatusView.value
  );
  const traderCounts = computed(() => {
    const userView = preferencesStore.getTaskUserView;
    return calculateTraderCounts(userView, selectedStatusView.value);
  });
  // The compact picker shows only traders with tasks for the selected status.
  const traders = computed(() => {
    if (!showTraderPicker.value) return [];
    return metadataStore.sortedTraders.filter((trader) => (traderCounts.value[trader.id] ?? 0) > 0);
  });
  const onTraderSelect = (traderId: string) => {
    if (preferencesStore.getTaskTraderView !== traderId) {
      preferencesStore.setTaskTraderView(traderId);
    }
  };
  const showAllStatusButton = computed(
    () => isGraphView.value || preferencesStore.getShowAllFilter
  );
  const statusViewVisibility = computed<Record<TaskSecondaryView, boolean>>(() => ({
    all: showAllStatusButton.value,
    available: !isGraphView.value && preferencesStore.getShowAvailableFilter,
    locked: !isGraphView.value && preferencesStore.getShowLockedFilter,
    completed: !isGraphView.value && preferencesStore.getShowCompletedFilter,
    failed: !isGraphView.value && preferencesStore.getShowFailedFilter,
  }));
  const visibleStatusViews = computed<TaskSecondaryView[]>(() => {
    return (['all', 'available', 'locked', 'completed', 'failed'] as const).filter(
      (view) => statusViewVisibility.value[view]
    );
  });
  const statusTraderIds = computed(() => {
    if (primaryView.value === 'traders') return [preferencesStore.getTaskTraderView];
    if (primaryView.value === 'all') return traderIds.value;
    return undefined;
  });
  // Calculate task counts for badges
  const statusCounts = computed(() => {
    const userView = preferencesStore.getTaskUserView;
    return calculateStatusCounts(userView, statusTraderIds.value);
  });
  const displayStatusCounts = computed(() => props.searchStatusCounts ?? statusCounts.value);
  const STATUS_TABS: Array<{
    value: TaskSecondaryView;
    labelKey: string;
    icon: string;
    tone: StatusTone;
  }> = [
    { value: 'all', labelKey: 'common.all', icon: ALL_TAB_ICON, tone: 'neutral' },
    {
      value: 'available',
      labelKey: 'common.available',
      icon: 'i-mdi-clipboard-text',
      tone: 'info',
    },
    { value: 'locked', labelKey: 'common.locked', icon: 'i-mdi-lock', tone: 'locked' },
    {
      value: 'completed',
      labelKey: 'common.completed',
      icon: 'i-mdi-check-circle',
      tone: 'success',
    },
    { value: 'failed', labelKey: 'common.failed', icon: 'i-mdi-close-circle', tone: 'error' },
  ];
  // Badge changes should never rewrite the saved status or remove the selected tab.
  const hasVisibleCount = (view: TaskSecondaryView) => {
    if (!isTraderHubTaskView.value) return true;
    if (view === selectedStatusView.value) return true;
    return ['completed', 'failed'].includes(view) ? displayStatusCounts.value[view] > 0 : true;
  };
  const statusTabs = computed<StatusTabItem<TaskSecondaryView | 'invalid'>[]>(() => {
    const tabs: StatusTabItem<TaskSecondaryView | 'invalid'>[] = STATUS_TABS.filter(
      (tab) => statusViewVisibility.value[tab.value] && hasVisibleCount(tab.value)
    ).map((tab) => ({
      value: tab.value,
      label: t(tab.labelKey),
      icon: tab.icon,
      tone: tab.tone,
      count: displayStatusCounts.value[tab.value],
    }));
    if (showInvalid.value)
      tabs.push({
        value: 'invalid',
        label: t('page.tasks.catalog_audit.tab'),
        icon: 'i-mdi-alert-circle-outline',
        tone: 'error',
        count: props.invalidCount ?? 0,
        countPending: props.invalidCount === null,
      });
    return tabs;
  });
  type SortOption = {
    value: TaskSortMode;
    label: string;
    icon: string;
  };
  const SORT_MODE_ICONS: Record<TaskSortMode, string> = {
    none: 'i-mdi-sort',
    impact: 'i-mdi-chart-line',
    alphabetical: 'i-mdi-sort-alphabetical-ascending',
    level: 'i-mdi-sort-numeric-ascending',
    progression: 'i-mdi-stairs-up',
    trader: 'i-mdi-account',
    teammates: 'i-mdi-account-multiple',
    xp: 'i-mdi-star',
  };
  const sortOptions = computed<SortOption[]>(() =>
    TASK_SORT_MODES.map((mode) => ({
      value: mode,
      label: t(`page.tasks.sort.${mode}`),
      icon: SORT_MODE_ICONS[mode],
    }))
  );
  const taskSortMode = computed({
    get: (): TaskSortMode => normalizeSortMode(preferencesStore.getTaskSortMode),
    set: (value: TaskSortMode) => preferencesStore.setTaskSortMode(normalizeSortMode(value)),
  });
  const taskSortDirection = computed({
    get: () => preferencesStore.getTaskSortDirection,
    set: (value: TaskSortDirection) => preferencesStore.setTaskSortDirection(value),
  });
  const toggleSortDirection = () => {
    taskSortDirection.value = taskSortDirection.value === 'asc' ? 'desc' : 'asc';
  };
  const currentSortIcon = computed(() => {
    return SORT_MODE_ICONS[taskSortMode.value] ?? 'i-mdi-sort';
  });
  const mergedMaps = computed(() => {
    return maps.value.map((map) => {
      const mergedIds = (map as { mergedIds?: string[] }).mergedIds || [];
      const normalizedIds = mergedIds.includes(map.id) ? mergedIds : [map.id, ...mergedIds];
      return {
        id: map.id,
        mergedIds: normalizedIds.length ? normalizedIds : [map.id],
      };
    });
  });
  const mapTaskCounts = computed(() => {
    if (!metadataStore.tasks.length || !mergedMaps.value.length) return {};
    return calculateMapTaskTotals(
      mergedMaps.value,
      metadataStore.tasks,
      preferencesStore.getHideGlobalTasks,
      preferencesStore.getTaskUserView,
      normalizeSecondaryView(preferencesStore.getTaskSecondaryView),
      preferencesStore.getHideCompletedMapObjectives
    );
  });
  const ensureSelectedTrader = (visibleTraders: Array<{ id: string }>) => {
    const firstTrader = visibleTraders[0];
    if (firstTrader?.id) preferencesStore.setTaskTraderView(firstTrader.id);
  };
  const ensureSelectedMap = (availableMaps: Array<{ id: string }>) => {
    const firstMap = availableMaps[0];
    if (firstMap?.id) preferencesStore.setTaskMapView(firstMap.id);
  };
  // Secondary view (available / locked / completed)
  // A tab picked during a search only narrows that search; the saved tab is left alone. While
  // searching every tab stays clickable so it can pin the search; otherwise the shown tab is inert.
  const setSecondaryView = (view: string) => {
    if (view === 'invalid') {
      if (showInvalid.value) emit('select-invalid', true);
      return;
    }
    emit('select-invalid', false);
    const normalizedView = getTaskSecondaryViewForPrimaryView(primaryView.value, view);
    emit('pin-status', normalizedView);
    if (props.isSearchActive) return;
    if (preferencesStore.getTaskSecondaryView === normalizedView) return;
    preferencesStore.setTaskSecondaryView(normalizedView);
  };
  // Map selection
  const mapOptions = computed(() => {
    const counts = mapTaskCounts.value;
    const selectedMap = preferencesStore.getTaskMapView;
    return maps.value.map((map) => {
      const count = counts[map.id] ?? 0;
      const selected = map.id === selectedMap;
      return {
        label: map.name,
        value: map.id,
        count,
        countClass: count > 0 ? 'bg-pve-500' : 'bg-surface-600',
        selected,
        tabClass: getPickerTabClass(selected),
        labelClass: selected ? 'font-semibold' : 'font-medium',
        iconClass: selected ? '' : 'hidden',
      };
    });
  });
  const onMapSelect = (selected: { label: string; value: string }) => {
    if (selected?.value && preferencesStore.getTaskMapView !== selected.value) {
      preferencesStore.setTaskMapView(selected.value);
    }
  };
  // In the single scrolling row on phones, keep the selected map in view, including after a resize
  // or rotation switches between the wrapped and scrolling layouts. Wrapped rows never overflow,
  // so this is a no-op there.
  const mapPickerRef = ref<HTMLElement | null>(null);
  const scrollSelectedMapIntoView = () => {
    const picker = mapPickerRef.value;
    const selected = picker?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!picker || !selected || picker.scrollWidth <= picker.clientWidth) return;
    const left = selected.offsetLeft - (picker.clientWidth - selected.offsetWidth) / 2;
    picker.scrollTo({ left: Math.max(0, left) });
  };
  watch(
    [() => preferencesStore.getTaskMapView, mapPickerRef],
    () => nextTick(scrollSelectedMapIntoView),
    { flush: 'post' }
  );
  useResizeObserver(mapPickerRef, scrollSelectedMapIntoView);
  watch(
    [showTraderPicker, traders, () => preferencesStore.getTaskTraderView],
    ([showsTrader, visibleTraders, selectedTrader]) => {
      if (!showsTrader) return;
      if (visibleTraders.some((trader) => trader.id === selectedTrader)) return;
      ensureSelectedTrader(visibleTraders);
    },
    { immediate: true }
  );
  // The maps route always shows one map; land on the first when none is picked yet.
  watch(
    [primaryView, maps, () => preferencesStore.getTaskMapView],
    ([view, availableMaps, selectedMap]) => {
      if (view !== 'maps') return;
      if (availableMaps.some((map) => map.id === selectedMap)) return;
      ensureSelectedMap(availableMaps);
    },
    { immediate: true }
  );
  watch(
    [secondaryView, visibleStatusViews],
    ([selectedStatusView, statusViews]) => {
      if (statusViewVisibility.value[selectedStatusView]) return;
      preferencesStore.setTaskSecondaryView(statusViews[0] ?? 'all');
    },
    { immediate: true }
  );
</script>
