<template>
  <div v-if="isVisible" class="text-xs" :class="tone.container">
    <span :class="tone.label">{{ reasonLabel }}</span>
    <template v-if="sourceRows.length > 0">
      <span class="ml-2 inline-flex flex-wrap items-center gap-x-3 gap-y-1">
        <AppTooltip v-for="source in sourceRows" :key="source.id" :text="source.tooltip">
          <span class="inline-flex items-center gap-1.5">
            <router-link
              :to="`/tasks?task=${source.id}`"
              :class="tone.link"
              class="text-[11px] underline underline-offset-2"
            >
              {{ source.name }}
            </router-link>
            <span :class="tone.status" class="text-[11px]">
              {{ source.statusText }}
            </span>
          </span>
        </AppTooltip>
      </span>
    </template>
    <span v-else class="ml-2" :class="tone.unknown">
      {{ unknownReason }}
    </span>
  </div>
</template>
<script setup lang="ts">
  import { isTaskSuccessful } from '@/composables/useTaskState';
  import { formatExpectedStatuses } from '@/features/tasks/requirement-format';
  import {
    resolveBlockedSources,
    resolveFailureSources,
    type StatusSourceLookup,
    type TaskStatusSource,
  } from '@/features/tasks/taskCardView';
  import { useMetadataStore } from '@/stores/useMetadata';
  import type { Task } from '@/types/tarkov';
  const props = defineProps<{
    task: Task;
    isFailed: boolean;
    isInvalid: boolean;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const metadataStore = useMetadataStore();
  const STATUS_TONES = {
    failed: {
      container: 'text-error-300',
      label: 'text-error-200/70',
      link: 'text-error-200 decoration-error-400/40 hover:decoration-error-400/70',
      status: 'text-error-300',
      unknown: 'text-error-200/80',
    },
    blocked: {
      container: 'text-surface-300',
      label: 'text-surface-500',
      link: 'text-surface-200 decoration-white/30 hover:decoration-white/60',
      status: 'text-surface-400',
      unknown: 'text-surface-400',
    },
  } as const;
  const isVisible = computed(() => props.isFailed || props.isInvalid);
  const tone = computed(() => (props.isFailed ? STATUS_TONES.failed : STATUS_TONES.blocked));
  // The trailing space keeps the label apart from the inline source links that follow it.
  const reasonLabel = computed(() => {
    const label = props.isFailed
      ? t('page.tasks.questcard.failed_because')
      : t('page.tasks.questcard.blocked_because', 'Blocked because');
    return `${label}: `;
  });
  const unknownReason = computed(() =>
    props.isFailed
      ? t('page.tasks.questcard.failed_because_unknown')
      : t('page.tasks.questcard.blocked_because_unknown', 'Blocked by prerequisites')
  );
  const statusLookup = (): StatusSourceLookup => ({
    alternativeSourceIds: metadataStore.alternativeTaskSources[props.task.id] ?? [],
    getTaskById: (taskId) => metadataStore.getTaskById(taskId),
    isTaskSuccessful,
  });
  const sources = computed<TaskStatusSource[]>(() => {
    if (props.isFailed) return resolveFailureSources(props.task.failConditions, statusLookup());
    if (props.isInvalid) return resolveBlockedSources(props.task.taskRequirements, statusLookup());
    return [];
  });
  const sourceTooltip = (name: string, status: string) =>
    props.isFailed
      ? t(
          'page.tasks.questcard.failed_because_status_tooltip',
          { name, status },
          `Auto-failed when "${name}" was ${status}`
        )
      : t(
          'page.tasks.questcard.blocked_because_status_tooltip',
          { name, status },
          `Permanently blocked — "${name}" was ${status}`
        );
  const sourceRows = computed(() =>
    sources.value.map((source) => {
      const status = formatExpectedStatuses(t, source.triggerStatuses);
      return {
        id: source.id,
        name: source.name,
        tooltip: sourceTooltip(source.name, status),
        statusText: t('common.was_status', { status }, `was ${status}`),
      };
    })
  );
</script>
