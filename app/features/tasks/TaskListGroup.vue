<template>
  <div>
    <div class="mb-3 flex items-center gap-2">
      <div class="bg-surface-700 h-px flex-1" />
      <div class="flex items-center gap-2">
        <UIcon :name="icon" class="text-primary-400 h-4 w-4" />
        <h3 class="text-surface-200 text-sm font-medium">
          {{ title }}
        </h3>
      </div>
      <div class="bg-surface-700 h-px flex-1" />
    </div>
    <div>
      <TaskCardList
        :tasks="tasks"
        :accent-for="accentFor"
        @on-task-action="$emit('on-task-action', $event)"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
  import TaskCardList from '@/features/tasks/TaskCardList.vue';
  import type { TaskActionPayload } from '@/composables/useTaskActions';
  import type { Task } from '@/types/tarkov';
  defineProps<{
    icon: string;
    title: string;
    tasks: Task[];
    accentFor: (task: Task) => 'default' | 'global';
  }>();
  defineEmits<{ 'on-task-action': [payload: TaskActionPayload] }>();
</script>
