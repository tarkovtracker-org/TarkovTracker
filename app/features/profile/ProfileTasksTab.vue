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
      <div class="flex flex-wrap items-center gap-2">
        <UInput
          v-model="searchQuery"
          type="search"
          icon="i-mdi-magnify"
          :aria-label="t('page.profile.tasks_search')"
          :placeholder="t('page.profile.tasks_search')"
          class="w-full sm:w-64"
        />
        <div class="flex flex-wrap gap-1">
          <UButton
            v-for="item in statusFilterOptions"
            :key="item.key"
            size="sm"
            :aria-pressed="statusFilter === item.key"
            :color="statusFilter === item.key ? 'primary' : 'neutral'"
            :variant="statusFilter === item.key ? 'soft' : 'ghost'"
            @click="statusFilter = item.key"
          >
            {{ item.label }}
          </UButton>
        </div>
      </div>
      <UAlert
        v-if="!hasVisibleRows"
        icon="i-mdi-filter-off-outline"
        color="neutral"
        variant="soft"
        :title="t('page.profile.tasks_filter_empty')"
      />
      <ProfileTaskSection
        v-for="section in sections"
        :key="section.key"
        :label="section.label"
        :icon="section.icon"
        :chip-class="section.chipClass"
        :icon-class="section.iconClass"
        :rows="section.rows"
        :collapsed="collapsedSections.has(section.key)"
        :expanded-tasks="expandedTasks"
        :objective-completions="objectiveCompletions"
        @toggle-section="toggleSection(section.key)"
        @toggle-task="toggleTask"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
  import ProfileTaskSection from '@/features/profile/ProfileTaskSection.vue';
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
  const searchQuery = ref('');
  const statusFilter = ref<'all' | SectionKey>('all');
  const statusFilterOptions = computed(
    () =>
      [
        { key: 'all', label: t('common.all', 'All') },
        { key: 'available', label: t('common.available', 'Available') },
        { key: 'locked', label: t('common.locked', 'Locked') },
        { key: 'completed', label: t('common.completed', 'Completed') },
      ] as const
  );
  const toggleSection = (key: string) => {
    const next = new Set(collapsedSections.value);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    collapsedSections.value = next;
  };
  const toggleTask = (taskId: string) => {
    const next = new Set(expandedTasks.value);
    if (next.has(taskId)) next.delete(taskId);
    else next.add(taskId);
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
  const matchesTaskFilter = (task: Task, sectionKey: SectionKey, term: string): boolean => {
    if (statusFilter.value !== 'all' && statusFilter.value !== sectionKey) return false;
    if (!term) return true;
    return [task.name ?? '', task.trader?.name ?? ''].join(' ').toLocaleLowerCase().includes(term);
  };
  const rowsBySection = (): Record<SectionKey, TaskRow[]> => {
    const rows: Record<SectionKey, TaskRow[]> = { available: [], locked: [], completed: [] };
    const term = searchQuery.value.trim().toLocaleLowerCase();
    for (const task of props.countedTasks) {
      const status = taskStatus(task.id);
      const sectionKey = SECTION_BY_STATUS[status];
      if (!matchesTaskFilter(task, sectionKey, term)) continue;
      rows[sectionKey].push({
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
  const hasVisibleRows = computed(() => sections.value.some((section) => section.rows.length > 0));
</script>
