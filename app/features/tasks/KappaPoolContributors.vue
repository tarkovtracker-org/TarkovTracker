<script setup lang="ts">
  import type { PoolGroup } from '@/features/tasks/task-pool';
  defineProps<{ groups: PoolGroup[] }>();
  const { t } = useI18n({ useScope: 'global' });
  const taskLink = (id: string) => ({ path: '/tasks', query: { task: id } });
  const groupLabel = (anyOf: boolean) =>
    t(anyOf ? 'page.tasks.graph.kappa_any_one' : 'page.tasks.graph.kappa_all_one');
</script>
<template>
  <div class="space-y-1">
    <p class="text-surface-300">{{ t('page.tasks.graph.kappa_pool_contributors') }}</p>
    <ul class="space-y-1" data-testid="kappa-pool-contributors">
      <li v-for="group in groups" :key="group.key" class="flex flex-wrap gap-x-2">
        <span v-if="group.tasks.length > 1" class="text-surface-400">
          {{ groupLabel(group.anyOf) }}
        </span>
        <NuxtLink
          v-for="task in group.tasks"
          :key="task.id"
          :to="taskLink(task.id)"
          class="text-primary-300 underline"
        >
          {{ task.name }}
          <template v-if="task.status === 'completed'">
            <UIcon
              name="i-mdi-check-circle-outline"
              class="text-success-400 inline-block size-4 align-text-bottom"
              aria-hidden="true"
            />
            <span class="sr-only">({{ t('common.completed') }})</span>
          </template>
        </NuxtLink>
      </li>
    </ul>
  </div>
</template>
