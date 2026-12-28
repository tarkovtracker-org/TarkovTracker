<template>
  <section class="bg-surface-800/50 rounded-lg p-2 sm:p-3" :aria-label="mapName">
    <div class="mb-2 flex justify-center">
      <TaskMapRaidClock
        data-testid="map-raid-clock"
        class="bg-surface-900/50 border-line-subtle inline-flex max-w-full flex-wrap items-center justify-center gap-x-4 gap-y-1 rounded-full border px-4 py-1"
        separator-class="bg-surface-600 hidden h-5 w-px sm:block"
        :entries="view.clockEntries"
      />
    </div>
    <!-- Without a map there is no bar to reopen the panel with, so its notice always shows. -->
    <div v-show="expanded || !view.map" id="tasks-map-panel-content">
      <TaskMapCanvas
        v-if="view.map"
        ref="canvas"
        v-model:minimum-reputation="minimumReputation"
        :view="view"
        :can-cleanup-screenshots="canCleanupScreenshots"
        :height="resize.mapHeight.value"
        @highlight="$emit('highlight', $event)"
        @toggle-highlight-lock="$emit('toggle-highlight-lock', $event)"
        @objective-hover="$emit('objective-hover', $event)"
        @toggle-fullscreen="$emit('open-fullscreen')"
      />
      <UAlert
        v-else
        icon="i-mdi-alert-circle"
        color="warning"
        variant="soft"
        :title="t('alerts.no_map_data')"
      />
    </div>
    <TaskMapResizeHandle v-if="view.map" :resize="resize" class="mt-1" />
    <MapRequiredItemsSummary
      v-if="view.map"
      v-show="expanded || !view.map"
      :map-id="view.map.id"
      :objective-visibility="objectiveVisibility"
      :tasks="summaryTasks"
    />
  </section>
</template>
<script setup lang="ts">
  import TaskMapCanvas from '@/features/tasks/TaskMapCanvas.vue';
  import TaskMapRaidClock from '@/features/tasks/TaskMapRaidClock.vue';
  import TaskMapResizeHandle from '@/features/tasks/TaskMapResizeHandle.vue';
  import type { MapObjectiveVisibility } from '@/composables/useMapObjectiveMarks';
  import type { UseMapResizeReturn } from '@/composables/useMapResize';
  import type { TaskMapView } from '@/features/tasks/taskMapView';
  import type { Task } from '@/types/tarkov';
  /**
   * The Tasks map: raid clock, map and resize bar. The map selector above the card names the map,
   * so the card does not repeat it.
   */
  const props = defineProps<{
    view: TaskMapView;
    /** Whether the map under the raid clock is shown. */
    expanded: boolean;
    canCleanupScreenshots: boolean;
    /** Height state and handlers for the resize bar under the map; owned by the page. */
    resize: UseMapResizeReturn;
    objectiveVisibility: ReadonlyMap<string, MapObjectiveVisibility>;
    /** Tasks whose required items the summary under the map aggregates. */
    summaryTasks: Task[];
  }>();
  defineEmits<{
    'open-fullscreen': [];
    highlight: [taskId: string | null];
    'toggle-highlight-lock': [taskId: string];
    'objective-hover': [taskId: string | null];
  }>();
  const minimumReputation = defineModel<number | null>('minimumReputation', { required: true });
  const { t } = useI18n({ useScope: 'global' });
  const mapName = computed(() => props.view.map?.name || t('tasks.view.map'));
  const canvas = useTemplateRef('canvas');
  const leafletMap = computed(() => canvas.value?.leafletMap ?? null);
  defineExpose({ leafletMap });
</script>
