<template>
  <div v-for="task in tasks" :key="task.id" class="pb-2">
    <TaskCard
      :accent-variant="accentFor(task)"
      :task="task"
      @on-task-action="$emit('on-task-action', $event)"
    />
  </div>
</template>
<script setup lang="ts">
  import TaskCard from '@/features/tasks/TaskCard.vue';
  import type { TaskActionPayload } from '@/composables/useTaskActions';
  import type { Task } from '@/types/tarkov';
  withDefaults(
    defineProps<{
      tasks: Task[];
      /** Card accent per task; omitted cards keep the TaskCard default. */
      accentFor?: (task: Task) => 'default' | 'global' | undefined;
    }>(),
    // Function-typed prop defaults are used as-is, not called as factories.
    { accentFor: () => undefined }
  );
  defineEmits<{ 'on-task-action': [payload: TaskActionPayload] }>();
</script>
