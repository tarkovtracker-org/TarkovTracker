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
          v-if="section.tasks.length"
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
            {{ section.tasks.length }}
          </UBadge>
          <UIcon
            name="i-mdi-chevron-down"
            class="text-surface-400 ml-auto h-5 w-5 transition-transform duration-200"
            :class="collapsedSections.has(section.key) ? '-rotate-90' : ''"
          />
        </button>
        <div
          v-if="section.tasks.length && !collapsedSections.has(section.key)"
          class="bg-surface-900 border-line rounded-lg border"
        >
          <div v-for="(task, idx) in section.tasks" :key="task.id">
            <button
              type="button"
              class="flex w-full items-center gap-2 px-3 py-2 text-left"
              :class="[
                idx !== section.tasks.length - 1 && !expandedTasks.has(task.id)
                  ? 'border-line-subtle border-b'
                  : '',
                isTaskSuccessful(task.id) ? 'opacity-50' : '',
              ]"
              @click="toggleTask(task.id)"
            >
              <UIcon
                :name="taskStatusIcon(task.id)"
                class="h-4 w-4 shrink-0"
                :class="taskStatusColor(task.id)"
              />
              <span class="text-surface-200 min-w-0 flex-1 truncate text-sm">
                {{ task.name || t('common.task', 'Task') }}
              </span>
              <span
                v-if="task.trader?.name"
                class="text-surface-500 hidden shrink-0 text-xs sm:inline"
              >
                {{ task.trader.name }}
              </span>
              <UBadge
                v-if="task.minPlayerLevel && task.minPlayerLevel > 1"
                color="neutral"
                variant="soft"
                size="xs"
                class="shrink-0"
              >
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
                :class="expandedTasks.has(task.id) ? 'rotate-180' : ''"
              />
            </button>
            <div
              v-if="expandedTasks.has(task.id)"
              class="border-line-subtle border-b px-3 pb-3"
              :class="idx !== section.tasks.length - 1 ? '' : 'border-b-0'"
            >
              <div
                v-if="task.objectives?.length"
                class="bg-surface-950/50 border-line-subtle ml-6 space-y-1 rounded-md border p-2"
              >
                <div
                  v-for="objective in task.objectives"
                  :key="objective.id"
                  class="flex items-start gap-2"
                >
                  <UIcon
                    :name="objectiveIcon(objective.id)"
                    class="mt-0.5 h-3.5 w-3.5 shrink-0"
                    :class="objectiveColor(objective.id)"
                  />
                  <span class="text-surface-300 text-xs leading-relaxed">
                    {{ objective.description || t('common.objective', 'Objective') }}
                  </span>
                  <span
                    v-if="objective.count && objective.count > 1"
                    class="text-surface-500 ml-auto shrink-0 text-xs"
                  >
                    {{ objectiveCount(objective.id) }}/{{ objective.count }}
                  </span>
                </div>
              </div>
              <div v-else class="text-surface-500 ml-6 py-1 text-xs">
                {{ t('page.profile.no_objectives') }}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import type { Task } from '@/types/tarkov';
  type ProfileTaskStatus = 'failed' | 'complete' | 'active' | 'locked' | 'default';
  const TASK_STATUS_PRESENTATION: Record<ProfileTaskStatus, { icon: string; color: string }> = {
    failed: { icon: 'i-mdi-close-circle', color: 'text-error-400' },
    complete: { icon: 'i-mdi-check-circle', color: 'text-success-400' },
    active: { icon: 'i-mdi-play-circle', color: 'text-primary-400' },
    locked: { icon: 'i-mdi-lock', color: 'text-locked-400' },
    default: { icon: 'i-mdi-circle-outline', color: 'text-info-400' },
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
    isTaskActive: (taskId: string) => boolean;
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
  interface StatusSection {
    key: string;
    label: string;
    icon: string;
    chipClass: string;
    iconClass: string;
    tasks: Task[];
  }
  const sections = computed<StatusSection[]>(() => {
    const active: Task[] = [];
    const available: Task[] = [];
    const locked: Task[] = [];
    const completed: Task[] = [];
    for (const task of props.countedTasks) {
      if (props.isTaskSuccessful(task.id) || props.isTaskFailed(task.id)) {
        completed.push(task);
      } else if (props.isTaskActive(task.id)) {
        active.push(task);
      } else if (props.isTaskLocked(task.id)) {
        locked.push(task);
      } else {
        available.push(task);
      }
    }
    return [
      {
        key: 'active',
        label: t('common.active', 'Active'),
        icon: 'i-mdi-play-circle-outline',
        chipClass: 'bg-primary-700/25',
        iconClass: 'text-primary-300',
        tasks: active,
      },
      {
        key: 'available',
        label: t('common.available', 'Available'),
        icon: 'i-mdi-clipboard-check-outline',
        chipClass: 'bg-info-700/25',
        iconClass: 'text-info-300',
        tasks: available,
      },
      {
        key: 'locked',
        label: t('common.locked', 'Locked'),
        icon: 'i-mdi-lock-outline',
        chipClass: 'bg-locked-700/25',
        iconClass: 'text-locked-300',
        tasks: locked,
      },
      {
        key: 'completed',
        label: t('common.completed', 'Completed'),
        icon: 'i-mdi-check-circle-outline',
        chipClass: 'bg-success-700/25',
        iconClass: 'text-success-300',
        tasks: completed,
      },
    ];
  });
  const getTaskStatusPresentation = (taskId: string) => {
    const checks: Array<{ status: ProfileTaskStatus; matches: () => boolean }> = [
      { status: 'failed', matches: () => props.isTaskFailed(taskId) },
      { status: 'complete', matches: () => props.isTaskSuccessful(taskId) },
      { status: 'active', matches: () => props.isTaskActive(taskId) },
      { status: 'locked', matches: () => props.isTaskLocked(taskId) },
    ];
    const status = checks.find(({ matches }) => matches())?.status ?? 'default';
    return TASK_STATUS_PRESENTATION[status];
  };
  const taskStatusIcon = (taskId: string): string => getTaskStatusPresentation(taskId).icon;
  const taskStatusColor = (taskId: string): string => getTaskStatusPresentation(taskId).color;
  const objectiveIcon = (objectiveId: string): string => {
    return props.objectiveCompletions[objectiveId]?.complete
      ? 'i-mdi-check-circle'
      : 'i-mdi-circle-outline';
  };
  const objectiveColor = (objectiveId: string): string => {
    return props.objectiveCompletions[objectiveId]?.complete
      ? 'text-success-400'
      : 'text-surface-500';
  };
  const objectiveCount = (objectiveId: string): number => {
    return props.objectiveCompletions[objectiveId]?.count ?? 0;
  };
</script>
