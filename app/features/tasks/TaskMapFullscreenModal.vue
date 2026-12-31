<template>
  <dialog
    open
    data-testid="map-fullscreen-overlay"
    aria-modal="true"
    :aria-label="t('page.tasks.map.fullscreen_label')"
    class="bg-surface-950 text-surface-200 fixed inset-0 z-(--z-modal) flex h-full max-h-none w-full max-w-none flex-col"
  >
    <div
      class="bg-surface-900 border-surface-800 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 border-b px-3 py-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
    >
      <h3 class="text-surface-100 truncate text-base leading-tight font-semibold">
        {{ view.map?.name || t('tasks.view.map') }}
      </h3>
      <TaskMapRaidClock
        data-testid="map-fullscreen-raid-clock"
        class="bg-surface-950/60 border-line-subtle order-last col-span-full inline-flex max-w-full flex-wrap items-center justify-center gap-x-4 gap-y-1 justify-self-center rounded-full border px-4 py-1 sm:order-none sm:col-span-1"
        separator-class="bg-surface-600 hidden h-5 w-px sm:block"
        :entries="view.clockEntries"
      />
      <AppTooltip :text="t('maps.tooltips.exit_fullscreen')">
        <UButton
          data-testid="map-fullscreen-exit"
          icon="i-mdi-fullscreen-exit"
          color="neutral"
          variant="soft"
          size="sm"
          class="h-8 w-8 justify-self-end"
          :aria-label="t('maps.tooltips.exit_fullscreen')"
          @click="$emit('close')"
        />
      </AppTooltip>
    </div>
    <div v-if="view.map" class="flex min-h-0 flex-1">
      <TaskMapCanvas
        ref="canvas"
        v-model:minimum-reputation="minimumReputation"
        :view="view"
        :can-cleanup-screenshots="true"
        :is-fullscreen="true"
        fill
        :initial-view="initialView"
        :initial-floor="initialFloor"
        @highlight="$emit('highlight', $event)"
        @toggle-highlight-lock="$emit('toggle-highlight-lock', $event)"
        @objective-hover="$emit('objective-hover', $event)"
        @toggle-fullscreen="$emit('close')"
      />
    </div>
  </dialog>
</template>
<script setup lang="ts">
  import TaskMapCanvas from '@/features/tasks/TaskMapCanvas.vue';
  import TaskMapRaidClock from '@/features/tasks/TaskMapRaidClock.vue';
  import type { MapViewState } from '@/composables/useLeafletMap';
  import type { TaskMapView } from '@/features/tasks/taskMapView';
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
  const canvas = useTemplateRef('canvas');
  const leafletMap = computed(() => canvas.value?.leafletMap ?? null);
  defineExpose({ leafletMap });
</script>
