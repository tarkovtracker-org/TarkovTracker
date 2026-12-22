<script setup lang="ts">
  import { useRouteSearchQuery } from '@/composables/useRouteSearchQuery';
  import TaskCard from '@/features/tasks/TaskCard.vue';
  import type { TaskActionPayload } from '@/composables/useTaskActions';
  const emit = defineEmits<{ 'on-task-action': [payload: TaskActionPayload] }>();
  const props = defineProps<{
    canEdit?: boolean;
    goal: 'kappa' | 'lightkeeper' | 'trader';
    allowedTaskIds: Set<string>;
  }>();
  const LightkeeperPathView = defineAsyncComponent(
    () => import('@/features/tasks/LightkeeperPathView.vue')
  );
  const KappaPathView = defineAsyncComponent(() => import('@/features/tasks/KappaPathView.vue'));
  const TaskGraphView = defineAsyncComponent(() => import('@/features/tasks/TaskGraphView.vue'));
  const { t } = useI18n({ useScope: 'global' });
  const route = useRoute();
  const { searchQuery } = useRouteSearchQuery();
  const graphScopes = computed(() =>
    (['trader', 'kappa', 'lightkeeper'] as const).map((key) => ({
      key,
      active: props.goal === key,
      label: t(`page.tasks.graph.${key}_path`),
      to: {
        path: route.path,
        query: {
          q: searchQuery.value || undefined,
          goal: key === 'trader' ? undefined : key,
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
  <KappaPathView v-if="goal === 'kappa'" />
  <LightkeeperPathView v-else-if="goal === 'lightkeeper'" />
  <TaskGraphView v-else :allowed-task-ids="allowedTaskIds">
    <template #inspector="{ task }">
      <TaskCard
        v-if="canEdit && !task.disabled"
        :key="task.id"
        :task="task"
        @on-task-action="emit('on-task-action', $event)"
      />
      <p v-else class="text-surface-300 text-sm">{{ t('page.tasks.graph.read_only') }}</p>
    </template>
  </TaskGraphView>
</template>
