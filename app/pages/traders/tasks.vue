<template>
  <TasksPage>
    <template #header><TraderHub /></template>
  </TasksPage>
</template>
<script setup lang="ts">
  import { traderTaskRosterKey } from '@/features/tasks/task-context';
  import { useTraderRoster } from '@/features/traders/useTraderRoster';
  import TasksPage from '@/pages/tasks.vue';
  provide(traderTaskRosterKey, useTraderRoster());
  definePageMeta({ usesWindowScroll: true });
</script>
