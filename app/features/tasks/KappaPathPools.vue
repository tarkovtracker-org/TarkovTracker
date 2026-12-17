<script setup lang="ts">
  import KappaPoolContributors from '@/features/tasks/KappaPoolContributors.vue';
  import type { PoolGroup } from '@/features/tasks/task-pool';
  import type { Task } from '@/types/tarkov';
  defineProps<{
    pools: {
      key: string;
      label: string;
      progressLabel: string;
      targetNames: string;
      verified: boolean;
      targetTasks: Task[];
      groups: PoolGroup[];
    }[];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const taskLink = (id: string) => ({ path: '/tasks', query: { task: id } });
</script>
<template>
  <section class="space-y-2" aria-labelledby="kappa-pool-title">
    <h3 id="kappa-pool-title" class="text-surface-100 font-semibold">
      {{ t('page.tasks.graph.kappa_pool_title') }}
    </h3>
    <p class="text-surface-400 max-w-3xl text-sm">
      {{ t('page.tasks.graph.kappa_pool_hint') }}
    </p>
    <div class="grid gap-2 lg:grid-cols-2">
      <details
        v-for="gate in pools"
        :key="gate.key"
        data-testid="kappa-pool"
        class="bg-surface-900 border-line rounded-lg border px-3 py-2"
      >
        <summary class="text-surface-100 cursor-pointer text-sm font-medium">
          {{ gate.label }}
          <span class="text-surface-400 ml-1 text-xs">{{ gate.progressLabel }}</span>
          <span class="text-surface-300 block pl-4 text-xs">
            {{ t('page.tasks.graph.kappa_pool_target_summary', { tasks: gate.targetNames }) }}
          </span>
        </summary>
        <div class="mt-2 space-y-2 text-sm">
          <p v-if="!gate.verified" class="text-warning-400">
            {{ t('page.tasks.graph.kappa_pool_unverified') }}
          </p>
          <p class="text-surface-300">{{ t('page.tasks.graph.kappa_pool_targets') }}</p>
          <ul class="space-y-1">
            <li v-for="task in gate.targetTasks" :key="task.id">
              <NuxtLink :to="taskLink(task.id)" class="text-primary-300 underline">
                {{ task.name || task.id }}
              </NuxtLink>
            </li>
          </ul>
          <KappaPoolContributors v-if="gate.groups.length" :groups="gate.groups" />
        </div>
      </details>
    </div>
  </section>
</template>
