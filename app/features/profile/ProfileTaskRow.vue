<template>
  <div>
    <button
      type="button"
      class="flex w-full items-center gap-2 px-3 py-2 text-left"
      :class="buttonClass"
      @click="emit('toggle', task.id)"
    >
      <UIcon :name="status.icon" class="h-4 w-4 shrink-0" :class="status.color" />
      <span class="text-surface-200 min-w-0 flex-1 truncate text-sm">
        {{ taskName }}
      </span>
      <span v-if="traderName" class="text-surface-500 hidden shrink-0 text-xs sm:inline">
        {{ traderName }}
      </span>
      <UBadge v-if="showsLevelBadge" color="neutral" variant="soft" size="xs" class="shrink-0">
        {{ t('page.profile.level_prefix') }}{{ task.minPlayerLevel }}
      </UBadge>
      <UIcon
        v-if="task.kappaRequired"
        name="i-mdi-trophy"
        class="text-kappa-400 h-3.5 w-3.5 shrink-0"
      />
      <UIcon
        v-if="task.lightkeeperRequired"
        name="i-mdi-lighthouse"
        class="text-lightkeeper-400 h-3.5 w-3.5 shrink-0"
      />
      <UIcon
        name="i-mdi-chevron-down"
        class="text-surface-500 h-4 w-4 shrink-0 transition-transform duration-200"
        :class="chevronClass"
      />
    </button>
    <div v-if="expanded" class="border-line-subtle border-b px-3 pb-3" :class="detailsClass">
      <div
        v-if="objectiveRows.length"
        class="bg-surface-950/50 border-line-subtle ml-6 space-y-1 rounded-md border p-2"
      >
        <div v-for="objective in objectiveRows" :key="objective.id" class="flex items-start gap-2">
          <UIcon
            :name="objective.icon"
            class="mt-0.5 h-3.5 w-3.5 shrink-0"
            :class="objective.color"
          />
          <span class="text-surface-300 text-xs leading-relaxed">
            {{ objective.description }}
          </span>
          <span v-if="objective.progress" class="text-surface-500 ml-auto shrink-0 text-xs">
            {{ objective.progress }}
          </span>
        </div>
      </div>
      <div v-else class="text-surface-500 ml-6 py-1 text-xs">
        {{ t('page.profile.no_objectives') }}
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import type { TaskObjectiveProgress } from '@/types/progress';
  import type { Task, TaskObjective } from '@/types/tarkov';
  const OBJECTIVE_STATES = {
    complete: { icon: 'i-mdi-check-circle', color: 'text-success-400' },
    open: { icon: 'i-mdi-circle-outline', color: 'text-surface-500' },
  } as const;
  interface Props {
    task: Task;
    /** Status icon and its color class. */
    status: { icon: string; color: string };
    /** Dims a successfully completed task. */
    dimmed: boolean;
    /** The last row of its section draws no bottom border. */
    last: boolean;
    expanded: boolean;
    objectiveCompletions: Record<string, TaskObjectiveProgress>;
  }
  const props = defineProps<Props>();
  const emit = defineEmits<{
    toggle: [taskId: string];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const taskName = computed(() => props.task.name || t('common.task', 'Task'));
  const traderName = computed(() => props.task.trader?.name);
  const showsLevelBadge = computed(() =>
    Boolean(props.task.minPlayerLevel && props.task.minPlayerLevel > 1)
  );
  const buttonClass = computed(() => [
    !props.last && !props.expanded ? 'border-line-subtle border-b' : '',
    props.dimmed ? 'opacity-50' : '',
  ]);
  const chevronClass = computed(() => (props.expanded ? 'rotate-180' : ''));
  const detailsClass = computed(() => (props.last ? 'border-b-0' : ''));
  const completedCount = (completion: TaskObjectiveProgress | undefined): number =>
    completion?.count ?? 0;
  /** `done/required` for objectives that need more than one, else null. */
  const objectiveProgress = (
    objective: TaskObjective,
    completion: TaskObjectiveProgress | undefined
  ): string | null =>
    objective.count && objective.count > 1
      ? `${completedCount(completion)}/${objective.count}`
      : null;
  const objectiveRows = computed(() =>
    (props.task.objectives ?? []).map((objective) => {
      const completion = props.objectiveCompletions[objective.id];
      return {
        id: objective.id,
        ...OBJECTIVE_STATES[completion?.complete ? 'complete' : 'open'],
        description: objective.description || t('common.objective', 'Objective'),
        progress: objectiveProgress(objective, completion),
      };
    })
  );
</script>
