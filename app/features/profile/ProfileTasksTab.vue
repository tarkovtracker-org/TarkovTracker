<template>
  <div>
    <UAlert
      v-if="!countedTasks.length"
      icon="i-mdi-clipboard-text-off-outline"
      color="neutral"
      variant="soft"
      :title="t('page.profile.no_tasks')"
    />
    <div v-else class="space-y-4">
      <div v-for="section in sections" :key="section.key">
        <button
          v-if="section.rows.length"
          type="button"
          class="mb-2 flex w-full items-center gap-2 text-left"
          @click="toggleSection(section.key)"
        >
          <div
            class="flex h-8 w-8 items-center justify-center rounded-md"
            :class="section.chipClass"
          >
            <UIcon :name="section.icon" class="h-5 w-5" :class="section.iconClass" />
          </div>
          <span class="text-surface-100 text-sm font-semibold">{{ section.label }}</span>
          <UBadge color="neutral" variant="soft" size="xs">
            {{ section.rows.length }}
          </UBadge>
          <UIcon
            name="i-mdi-chevron-down"
            class="text-surface-400 ml-auto h-5 w-5 transition-transform duration-200"
            :class="sectionChevronClass(section.key)"
          />
        </button>
        <div v-if="showsSectionRows(section)" class="bg-surface-900 border-line rounded-lg border">
          <ProfileTaskRow
            v-for="(row, idx) in section.rows"
            :key="row.task.id"
            :task="row.task"
            :status="row.status"
            :dimmed="row.dimmed"
            :last="idx === section.rows.length - 1"
            :expanded="expandedTasks.has(row.task.id)"
            :objective-completions="objectiveCompletions"
            @toggle="toggleTask"
          />
        </div>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import ProfileTaskRow from '@/features/profile/ProfileTaskRow.vue';
  import type { Task } from '@/types/tarkov';
  const TASK_STATUS_PRESENTATION = {
    failed: { icon: 'i-mdi-close-circle', color: 'text-error-400' },
    complete: { icon: 'i-mdi-check-circle', color: 'text-success-400' },
    locked: { icon: 'i-mdi-lock', color: 'text-locked-400' },
    available: { icon: 'i-mdi-circle-outline', color: 'text-primary-400' },
  };
  type TaskStatus = keyof typeof TASK_STATUS_PRESENTATION;
  type SectionKey = 'available' | 'completed' | 'locked';
  /** Failed and completed tasks share the completed section. */
  const SECTION_BY_STATUS: Record<TaskStatus, SectionKey> = {
    failed: 'completed',
    complete: 'completed',
    locked: 'locked',
    available: 'available',
  };
  interface ObjectiveCompletion {
    complete?: boolean;
    count?: number;
    timestamp?: number;
  }
  interface Props {
    countedTasks: Task[];
    isTaskSuccessful: (taskId: string) => boolean;
    isTaskFailed: (taskId: string) => boolean;
    isTaskLocked: (taskId: string) => boolean;
    objectiveCompletions: Record<string, ObjectiveCompletion>;
  }
  const props = defineProps<Props>();
  const { t } = useI18n({ useScope: 'global' });
  const collapsedSections = ref(new Set<string>());
  const expandedTasks = ref(new Set<string>());
  const toggleSection = (key: string) => {
    const next = new Set(collapsedSections.value);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    collapsedSections.value = next;
  };
  const toggleTask = (taskId: string) => {
    const next = new Set(expandedTasks.value);
    if (next.has(taskId)) {
      next.delete(taskId);
    } else {
      next.add(taskId);
    }
    expandedTasks.value = next;
  };
  interface TaskRow {
    task: Task;
    status: (typeof TASK_STATUS_PRESENTATION)[TaskStatus];
    dimmed: boolean;
  }
  interface StatusSection {
    key: SectionKey;
    label: string;
    icon: string;
    chipClass: string;
    iconClass: string;
    rows: TaskRow[];
  }
  /** A failed flag wins over completion, and completion over the lock state. */
  const taskStatus = (taskId: string): TaskStatus => {
    if (props.isTaskFailed(taskId)) return 'failed';
    if (props.isTaskSuccessful(taskId)) return 'complete';
    return props.isTaskLocked(taskId) ? 'locked' : 'available';
  };
  const rowsBySection = (): Record<SectionKey, TaskRow[]> => {
    const rows: Record<SectionKey, TaskRow[]> = { available: [], locked: [], completed: [] };
    for (const task of props.countedTasks) {
      const status = taskStatus(task.id);
      rows[SECTION_BY_STATUS[status]].push({
        task,
        status: TASK_STATUS_PRESENTATION[status],
        dimmed: props.isTaskSuccessful(task.id),
      });
    }
    return rows;
  };
  const sections = computed<StatusSection[]>(() => {
    const rows = rowsBySection();
    return [
      {
        key: 'available',
        label: t('common.available', 'Available'),
        icon: 'i-mdi-clipboard-check-outline',
        chipClass: 'bg-primary-700/25',
        iconClass: 'text-primary-300',
        rows: rows.available,
      },
      {
        key: 'locked',
        label: t('common.locked', 'Locked'),
        icon: 'i-mdi-lock-outline',
        chipClass: 'bg-locked-700/25',
        iconClass: 'text-locked-300',
        rows: rows.locked,
      },
      {
        key: 'completed',
        label: t('common.completed', 'Completed'),
        icon: 'i-mdi-check-circle-outline',
        chipClass: 'bg-success-700/25',
        iconClass: 'text-success-300',
        rows: rows.completed,
      },
    ];
  });
  const sectionChevronClass = (key: SectionKey): string =>
    collapsedSections.value.has(key) ? '-rotate-90' : '';
  const showsSectionRows = (section: StatusSection): boolean =>
    section.rows.length > 0 && !collapsedSections.value.has(section.key);
</script>
