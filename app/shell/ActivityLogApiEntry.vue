<template>
  <div class="mt-1">
    <p class="text-surface-100 text-xs font-semibold">
      {{ t('activity_log.api_synced', 'API Progress Synced') }}
    </p>
    <div class="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs">
      <button
        v-for="task in visibleTasks"
        :key="task.id"
        class="text-surface-300 hover:text-primary-400 text-[11px] underline decoration-dotted underline-offset-2 transition-colors"
        @click="emit('navigate', task.id)"
      >
        {{ metadataStore.getTaskById(task.id)?.name ?? task.id }}
        <span class="text-surface-400">{{ getStateLabel(task.state) }}</span>
      </button>
      <button
        v-if="tasks.length > taskPreviewLimit"
        type="button"
        :aria-expanded="expanded"
        class="text-surface-300 hover:text-primary-400 text-[11px] underline decoration-dotted underline-offset-2 transition-colors"
        @click="expanded = !expanded"
      >
        {{
          expanded
            ? t('activity_log.show_less')
            : t('activity_log.more_count', {
                count: tasks.length - taskPreviewLimit,
              })
        }}
      </button>
      <span v-if="unrecordedTaskCount > 0" class="text-surface-400 text-[10px]">
        {{
          t('activity_log.details_unavailable', {
            count: unrecordedTaskCount,
          })
        }}
      </span>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { countApiTaskUpdates } from '@tarkovtracker/progress-contracts/apiTaskUpdates';
  import { useMetadataStore } from '@/stores/useMetadata';
  import type { ApiTaskUpdate, ApiUpdateMeta } from '@/stores/progressState';
  const props = defineProps<{ metadata: unknown }>();
  const emit = defineEmits<{ navigate: [taskId: string] }>();
  const metadataStore = useMetadataStore();
  const { t } = useI18n({ useScope: 'global' });
  const taskPreviewLimit = 3;
  const expanded = ref(false);
  const update = computed(() =>
    props.metadata && typeof props.metadata === 'object' ? (props.metadata as ApiUpdateMeta) : null
  );
  const tasks = computed(() => (Array.isArray(update.value?.tasks) ? update.value.tasks : []));
  const visibleTasks = computed(() =>
    expanded.value ? tasks.value : tasks.value.slice(0, taskPreviewLimit)
  );
  const unrecordedTaskCount = computed(() =>
    update.value ? Math.max(0, countApiTaskUpdates(update.value) - tasks.value.length) : 0
  );
  const getStateLabel = (state: ApiTaskUpdate['state']): string => {
    const icons: Record<ApiTaskUpdate['state'], string> = {
      active: '▶',
      completed: '✓',
      failed: '✗',
      uncompleted: '○',
    };
    return `${icons[state]} ${t(`toast.api_updated.state.${state}`)}`;
  };
</script>
