<template>
  <TaskLeafletMap
    v-if="view.map"
    ref="leafletMap"
    :raid-position="view.raidPosition"
    :can-cleanup-screenshots="canCleanupScreenshots"
    :task-visibility-actions="view.taskVisibilityActions"
    :highlighted-task-id="view.highlightedTaskId"
    :quest-count="questCount"
    :map="view.map"
    :marks="view.marks"
    :show-extracts="view.showExtracts"
    :show-extract-toggle="true"
    :show-legend="true"
    :show-fullscreen-toggle="true"
    @objective-hover="$emit('objective-hover', $event)"
    @toggle-fullscreen="$emit('toggle-fullscreen')"
  >
    <template #quests>
      <MapTaskVisibilityPanel
        v-model:minimum-reputation="minimumReputation"
        :reputation-levels="view.reputationLevels"
        :reputation-ready="view.reputationReady"
        :has-map-quests="view.hasMapQuests"
        :tasks="view.planTasks"
        :hidden-task-ids="view.hiddenTaskIds"
        :task-colors="view.taskColors"
        :highlighted-task-id="view.highlightedTaskId"
        :locked-task-id="view.lockedTaskId"
        @highlight="$emit('highlight', $event)"
        @toggle-highlight-lock="$emit('toggle-highlight-lock', $event)"
      />
    </template>
  </TaskLeafletMap>
</template>
<script setup lang="ts">
  import MapTaskVisibilityPanel from '@/features/maps/MapTaskVisibilityPanel.vue';
  import { TaskLeafletMap } from '@/features/tasks/taskMapView';
  import type { TaskLeafletMapHandle, TaskMapView } from '@/features/tasks/taskMapView';
  /** The Tasks map with its Quests panel; the page card and the full screen view both render it. */
  const props = defineProps<{ view: TaskMapView; canCleanupScreenshots: boolean }>();
  defineEmits<{
    'toggle-fullscreen': [];
    highlight: [taskId: string | null];
    'toggle-highlight-lock': [taskId: string];
    'objective-hover': [taskId: string | null];
  }>();
  const minimumReputation = defineModel<number | null>('minimumReputation', { required: true });
  const questCount = computed(() => {
    const { planTasks, hiddenTaskIds } = props.view;
    const shown = planTasks.filter((task) => !hiddenTaskIds.has(task.id)).length;
    return { shown, total: planTasks.length };
  });
  const leafletMap = useTemplateRef<TaskLeafletMapHandle>('leafletMap');
  defineExpose({ leafletMap });
</script>
