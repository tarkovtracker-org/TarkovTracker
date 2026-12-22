<template>
  <div class="bg-surface-800/50 rounded-lg p-2 sm:p-4">
    <div class="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 sm:flex">
      <div class="contents min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2 sm:flex">
        <h3 class="min-w-0 flex-auto">
          <button
            type="button"
            data-testid="map-panel-toggle"
            :aria-expanded="expanded"
            aria-controls="tasks-map-panel-content"
            class="group hover:bg-surface-700/40 focus-visible:ring-primary-400 focus-visible:ring-offset-surface-800 -m-1.5 flex max-w-full cursor-pointer items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            @click="$emit('toggle')"
          >
            <span
              class="bg-primary-500/15 border-primary-500/25 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border"
            >
              <UIcon name="i-mdi-map-marker-radius-outline" class="text-primary-300 h-4.5 w-4.5" />
            </span>
            <span class="text-surface-100 text-base leading-tight font-semibold wrap-anywhere">
              {{ view.map?.name || t('tasks.view.map') }}
            </span>
          </button>
        </h3>
        <TaskMapRaidClock
          data-testid="map-raid-clock"
          class="bg-surface-900/50 border-line-subtle col-span-full inline-flex max-w-full flex-wrap items-center gap-x-3 gap-y-1 justify-self-start rounded-2xl border px-1.5 py-1 sm:gap-x-1.5 sm:px-2.5"
          separator-class="bg-surface-700/60 hidden h-3 w-px sm:block"
          :entries="view.clockEntries"
        />
        <span v-if="!expanded" class="text-surface-500 col-span-full text-xs font-medium">
          {{ t('page.tasks.map.map_hidden_hint') }}
        </span>
      </div>
      <AppTooltip :text="collapseLabel">
        <UButton
          data-testid="map-collapse-toggle"
          :icon="collapseIcon"
          variant="ghost"
          color="neutral"
          size="sm"
          :aria-expanded="expanded"
          aria-controls="tasks-map-panel-content"
          :aria-label="collapseLabel"
          class="col-start-2 row-start-1 h-8 w-8 shrink-0"
          :ui="{ leadingIcon: 'transition-transform duration-200' }"
          @click="$emit('toggle')"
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
      <div v-show="expanded" id="tasks-map-panel-content">
        <template v-if="view.map">
          <MapTaskVisibilityPanel
            v-model:minimum-reputation="minimumReputation"
            :reputation-options="view.reputationOptions"
            :tasks="view.planTasks"
            :hidden-task-ids="view.hiddenTaskIds"
            :task-colors="view.taskColors"
            :highlighted-task-id="view.highlightedTaskId"
            :locked-task-id="view.lockedTaskId"
            @highlight="$emit('highlight', $event)"
            @toggle-highlight-lock="$emit('toggle-highlight-lock', $event)"
          />
          <TaskLeafletMap
            ref="leafletMap"
            :raid-position="view.raidPosition"
            :can-cleanup-screenshots="canCleanupScreenshots"
            :task-visibility-actions="view.taskVisibilityActions"
            :highlighted-task-id="view.highlightedTaskId"
            :map="view.map"
            :marks="view.marks"
            :show-extracts="view.showExtracts"
            :show-extract-toggle="true"
            :show-legend="true"
            :show-fullscreen-toggle="true"
            :height="mapHeight"
            @objective-hover="$emit('objective-hover', $event)"
            @toggle-fullscreen="$emit('open-fullscreen')"
          />
          <AppTooltip :text="t('maps.tooltips.drag_to_resize')" :content="{ side: 'top' }">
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
              class="group hover:border-primary-500/40 focus-visible:ring-primary-400 focus-visible:ring-offset-surface-900 mt-3 flex h-3.5 w-full cursor-ns-resize touch-none items-center justify-center rounded-md border border-transparent transition focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
              :class="{ 'ring-primary-500 ring-1': isResizing }"
              @pointerdown="startResize"
              @dblclick="resetHeight"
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
          v-if="view.map"
          :map-id="view.map.id"
          :objective-visibility="objectiveVisibility"
          :tasks="summaryTasks"
        />
      </div>
    </Transition>
  </div>
</template>
<script setup lang="ts">
  import MapTaskVisibilityPanel from '@/features/maps/MapTaskVisibilityPanel.vue';
  import TaskMapRaidClock from '@/features/tasks/TaskMapRaidClock.vue';
  import { TaskLeafletMap } from '@/features/tasks/taskMapView';
  import type { MapObjectiveVisibility } from '@/composables/useMapObjectiveMarks';
  import type { UseMapResizeReturn } from '@/composables/useMapResize';
  import type { TaskLeafletMapHandle, TaskMapView } from '@/features/tasks/taskMapView';
  import type { Task } from '@/types/tarkov';
  const props = defineProps<{
    view: TaskMapView;
    /** Whether the map body below the header is shown. */
    expanded: boolean;
    canCleanupScreenshots: boolean;
    /** Height state and handlers for the drag handle under the map; owned by the page. */
    resize: UseMapResizeReturn;
    objectiveVisibility: ReadonlyMap<string, MapObjectiveVisibility>;
    /** Tasks whose required items the summary under the map aggregates. */
    summaryTasks: Task[];
  }>();
  defineEmits<{
    toggle: [];
    'open-fullscreen': [];
    highlight: [taskId: string | null];
    'toggle-highlight-lock': [taskId: string];
    'objective-hover': [taskId: string | null];
  }>();
  const minimumReputation = defineModel<number | null>('minimumReputation', { required: true });
  const { t } = useI18n({ useScope: 'global' });
  // The page keeps one resize state across collapse and fullscreen; the handle element binds here.
  const {
    mapHeight,
    mapHeightMax,
    mapHeightMin,
    resizeHandleRef,
    isResizing,
    startResize,
    onResizeKeydown,
    resetHeight,
  } = props.resize;
  const collapseLabel = computed(() =>
    props.expanded ? t('page.tasks.map.hide_map') : t('page.tasks.map.show_map')
  );
  const collapseIcon = computed(() => (props.expanded ? 'i-mdi-chevron-up' : 'i-mdi-chevron-down'));
  const leafletMap = useTemplateRef<TaskLeafletMapHandle>('leafletMap');
  defineExpose({ leafletMap });
</script>
