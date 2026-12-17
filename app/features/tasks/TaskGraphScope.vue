<script setup lang="ts">
  import { useRouteSearchQuery } from '@/composables/useRouteSearchQuery';
  const props = defineProps<{ kappa: boolean; allowedTaskIds: Set<string> }>();
  const KappaPathView = defineAsyncComponent(() => import('@/features/tasks/KappaPathView.vue'));
  const TaskGraphView = defineAsyncComponent(() => import('@/features/tasks/TaskGraphView.vue'));
  const { t } = useI18n({ useScope: 'global' });
  const route = useRoute();
  const { searchQuery } = useRouteSearchQuery();
  const graphScopes = computed(() =>
    (['trader', 'kappa'] as const).map((key) => ({
      key,
      active: props.kappa === (key === 'kappa'),
      label: t(`page.tasks.graph.${key}_path`),
      to: {
        path: route.path,
        query: {
          ...route.query,
          q: searchQuery.value || undefined,
          goal: key === 'kappa' ? 'kappa' : undefined,
        },
      },
    }))
  );
</script>
<template>
  <nav class="mb-4 flex flex-wrap gap-2" :aria-label="t('page.tasks.graph.scope_label')">
    <UButton
      v-for="scope in graphScopes"
      :key="scope.key"
      :to="scope.to"
      :color="scope.active ? 'primary' : 'neutral'"
      :variant="scope.active ? 'soft' : 'outline'"
      :aria-current="scope.active ? 'page' : undefined"
      size="sm"
    >
      {{ scope.label }}
    </UButton>
  </nav>
  <KappaPathView v-if="kappa" />
  <TaskGraphView v-else :allowed-task-ids="allowedTaskIds" />
</template>
