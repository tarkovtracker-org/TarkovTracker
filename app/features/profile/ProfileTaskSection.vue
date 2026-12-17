<template>
  <div v-if="rows.length">
    <button
      type="button"
      :aria-expanded="!collapsed"
      class="mb-2 flex w-full items-center gap-2 text-left"
      @click="emit('toggleSection')"
    >
      <div class="flex h-8 w-8 items-center justify-center rounded-md" :class="chipClass">
        <UIcon :name="icon" class="h-5 w-5" :class="iconClass" />
      </div>
      <span class="text-surface-100 text-sm font-semibold">{{ label }}</span>
      <UBadge color="neutral" variant="soft" size="xs">{{ rows.length }}</UBadge>
      <UIcon
        name="i-mdi-chevron-down"
        class="text-surface-400 ml-auto h-5 w-5 transition-transform duration-200"
        :class="collapsed ? '-rotate-90' : ''"
      />
    </button>
    <div v-if="!collapsed" class="bg-surface-900 border-line rounded-lg border">
      <ProfileTaskRow
        v-for="(row, idx) in rows"
        :key="row.task.id"
        :task="row.task"
        :status="row.status"
        :dimmed="row.dimmed"
        :last="idx === rows.length - 1"
        :expanded="expandedTasks.has(row.task.id)"
        :objective-completions="objectiveCompletions"
        @toggle="emit('toggleTask', $event)"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
  import ProfileTaskRow from '@/features/profile/ProfileTaskRow.vue';
  import type { Task } from '@/types/tarkov';
  interface TaskRow {
    task: Task;
    status: { icon: string; color: string };
    dimmed: boolean;
  }
  interface ObjectiveCompletion {
    complete?: boolean;
    count?: number;
    timestamp?: number;
  }
  defineProps<{
    label: string;
    icon: string;
    chipClass: string;
    iconClass: string;
    rows: readonly TaskRow[];
    collapsed: boolean;
    expandedTasks: ReadonlySet<string>;
    objectiveCompletions: Record<string, ObjectiveCompletion>;
  }>();
  const emit = defineEmits<{ toggleSection: []; toggleTask: [taskId: string] }>();
</script>
