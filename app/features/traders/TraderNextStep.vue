<template>
  <section
    v-if="step?.blocker"
    class="border-primary-500/30 bg-primary-500/5 space-y-2 rounded-lg border p-4"
    data-testid="trader-next-step"
  >
    <h3 class="text-surface-100 flex items-center gap-2 text-sm font-semibold">
      <UIcon
        name="i-mdi-lock-outline"
        class="text-primary-400 size-4 shrink-0"
        aria-hidden="true"
      />
      {{ $t('page.traders.next_step') }}
    </h3>
    <p class="text-surface-200 text-sm">{{ blockerText(step.blocker) }}</p>
    <p class="text-surface-300 text-xs">
      {{ $t('page.traders.required_for', { tasks: taskNames }) }}
    </p>
    <div class="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
      <NuxtLink
        :to="{
          path: TASK_ROUTE_PATHS.traders,
          query: {
            trader: traderId,
            status: 'locked',
            sort: preferences.getTaskSortMode,
            sortDir: preferences.getTaskSortDirection,
          },
        }"
        class="text-surface-300 hover:underline"
      >
        {{ $t('page.traders.view_locked') }}
      </NuxtLink>
      <NuxtLink
        v-if="step.storylineTarget"
        :to="{ path: '/storyline', query: { ...step.storylineTarget } }"
        class="text-primary-400 light:text-primary-800 inline-flex items-center gap-1 font-semibold hover:underline"
      >
        {{ $t('page.traders.open_story') }}
        <UIcon name="i-mdi-arrow-right" aria-hidden="true" />
      </NuxtLink>
      <NuxtLink
        v-else
        :to="{ path: '/tasks', query: { task: step.taskId } }"
        class="text-primary-400 light:text-primary-800 font-semibold hover:underline"
      >
        {{ $t('page.traders.open_task') }}
      </NuxtLink>
    </div>
  </section>
  <slot v-else />
</template>
<script setup lang="ts">
  import { useTraderNextStep } from '@/composables/useDashboardUpNext';
  import { useTaskBlockerText } from '@/composables/useTaskBlockerText';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { TASK_ROUTE_PATHS } from '@/utils/taskRouteView';
  const props = defineProps<{ traderId: string }>();
  const preferences = usePreferencesStore();
  const step = useTraderNextStep(() => props.traderId);
  const blockerText = useTaskBlockerText();
  const { t } = useI18n();
  const taskNames = computed(() => {
    const names = step.value?.related;
    if (!names) return step.value?.taskName;
    const tasks = names.slice(0, 3).join(', ');
    return names.length > 3
      ? t('page.traders.more_tasks', { tasks, count: names.length - 3 })
      : tasks;
  });
</script>
