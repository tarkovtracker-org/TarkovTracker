<template>
  <dialog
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
          <UIcon name="i-mdi-map-marker-radius-outline" class="text-primary-300 h-4.5 w-4.5" />
        </span>
        <h3 class="text-surface-100 truncate text-base leading-tight font-semibold">
          {{ view.map?.name || t('tasks.view.map') }}
        </h3>
        <span class="text-surface-500 hidden text-xs font-medium sm:inline">
          {{ t('page.tasks.map.fullscreen_label') }}
        </span>
        <TaskMapRaidClock
          data-testid="map-fullscreen-raid-clock"
          class="bg-surface-950/60 border-line-subtle hidden items-center gap-1.5 rounded-full border px-2.5 py-1 md:inline-flex"
          separator-class="h-3 w-px bg-white/10"
          :entries="view.clockEntries"
        />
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
          @click="$emit('close')"
        />
      </AppTooltip>
    </div>
    <template v-if="view.map">
      <div class="bg-surface-900 px-4 pt-3">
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
      </div>
      <div class="flex min-h-0 flex-1">
        <TaskLeafletMap
          ref="leafletMap"
          :raid-position="view.raidPosition"
          :can-cleanup-screenshots="true"
          :task-visibility-actions="view.taskVisibilityActions"
          :highlighted-task-id="view.highlightedTaskId"
          :map="view.map"
          :marks="view.marks"
          :show-extracts="view.showExtracts"
          :show-extract-toggle="true"
          :show-legend="true"
          :show-fullscreen-toggle="true"
          :is-fullscreen="true"
          fill
          :initial-view="initialView"
          :initial-floor="initialFloor"
          @objective-hover="$emit('objective-hover', $event)"
          @toggle-fullscreen="$emit('close')"
        />
      </div>
    </template>
  </dialog>
</template>
<script setup lang="ts">
  import MapTaskVisibilityPanel from '@/features/maps/MapTaskVisibilityPanel.vue';
  import TaskMapRaidClock from '@/features/tasks/TaskMapRaidClock.vue';
  import { TaskLeafletMap } from '@/features/tasks/taskMapView';
  import type { MapViewState } from '@/composables/useLeafletMap';
  import type { TaskLeafletMapHandle, TaskMapView } from '@/features/tasks/taskMapView';
  defineProps<{
    view: TaskMapView;
    /** Inline map view and floor captured when fullscreen opened. */
    initialView?: MapViewState | null;
    initialFloor?: string;
  }>();
  defineEmits<{
    close: [];
    highlight: [taskId: string | null];
    'toggle-highlight-lock': [taskId: string];
    'objective-hover': [taskId: string | null];
  }>();
  const minimumReputation = defineModel<number | null>('minimumReputation', { required: true });
  const { t } = useI18n({ useScope: 'global' });
  const leafletMap = useTemplateRef<TaskLeafletMapHandle>('leafletMap');
  defineExpose({ leafletMap });
</script>
