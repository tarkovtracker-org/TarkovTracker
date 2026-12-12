<template>
  <TasksPage>
    <template #header><TraderHub /></template>
  </TasksPage>
</template>
<script setup lang="ts">
  import TasksPage from '@/pages/tasks.vue';
  definePageMeta({ usesWindowScroll: true });
</script>
