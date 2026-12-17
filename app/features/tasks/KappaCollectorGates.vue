<script setup lang="ts">
  import { useTaskRequirements } from '@/features/tasks/composables/useTaskRequirements';
  import TaskRequirementDetail from '@/features/tasks/TaskRequirementDetail.vue';
  import type { Task } from '@/types/tarkov';
  const props = defineProps<{ task: Task; complete: boolean }>();
  const { t } = useI18n({ useScope: 'global' });
  const { summary, groupTraderRows } = useTaskRequirements(() => props.task);
  const rows = computed(() =>
    groupTraderRows(summary.value.filter(({ kind }) => kind !== 'task_pool'))
  );
  const statusLabel = (met: boolean) =>
    t(met ? 'page.tasks.graph.kappa_gate_met' : 'page.tasks.graph.kappa_gate_not_met');
  const statusIcon = (met: boolean) =>
    met ? 'i-mdi-check-circle-outline' : 'i-mdi-circle-outline';
  const statusColor = (met: boolean) => (met ? 'text-success-400' : 'text-surface-400');
</script>
<template>
  <section class="bg-surface-900 border-line space-y-2 rounded-lg border p-3">
    <div class="flex flex-wrap items-baseline gap-2">
      <h3 class="text-surface-100 font-semibold">{{ t('page.tasks.graph.kappa_goal') }}</h3>
      <NuxtLink
        :to="{ path: '/tasks', query: { task: task.id } }"
        class="text-primary-300 underline"
      >
        {{ task.name || task.id }}
      </NuxtLink>
      <span v-if="complete" class="text-success-400 text-sm">{{ t('common.completed') }}</span>
    </div>
    <ul class="text-surface-300 grid gap-1.5 text-sm md:grid-cols-2">
      <li v-for="(row, index) in rows" :key="index" class="flex items-start gap-1.5">
        <UIcon
          :name="statusIcon(row.met)"
          :class="statusColor(row.met)"
          class="mt-0.5 size-4 shrink-0"
          aria-hidden="true"
        />
        <div class="min-w-0">
          <span class="sr-only">{{ statusLabel(row.met) }}:</span>
          <NuxtLink v-if="row.to" :to="row.to" class="text-primary-300 underline">
            {{ row.label }}
          </NuxtLink>
          <template v-else>{{ row.label }}</template>
          <span v-if="row.progress" class="ml-1">· {{ row.progress }}</span>
          <TaskRequirementDetail v-if="row.detail" :text="row.detail" />
          <p v-if="row.hint" class="text-warning-400 mt-0.5 text-xs">{{ row.hint }}</p>
        </div>
      </li>
    </ul>
  </section>
</template>
