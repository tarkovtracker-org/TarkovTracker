<template>
  <section
    v-if="guidance && (!storyOnly || guidance.state === 'story')"
    class="flex flex-wrap items-center justify-between gap-4 rounded-lg border p-4"
    :class="
      complete ? 'border-success-500/30 bg-success-500/5' : 'border-primary-500/30 bg-primary-500/5'
    "
    data-testid="trader-next-step"
  >
    <div class="min-w-0 space-y-1 text-sm">
      <h2 class="text-surface-100 flex items-center gap-2 font-semibold">
        <UIcon
          :name="icons[guidance.state]"
          :class="complete ? 'text-success-400' : 'text-primary-400'"
          aria-hidden="true"
        />
        {{ title }}
      </h2>
      <p class="text-surface-200">{{ description }}</p>
      <p v-if="step" class="text-surface-300 text-xs">
        <span class="text-primary-400 light:text-primary-800 font-semibold">
          {{ $t('page.traders.unlock_count', taskCount) }}
        </span>
        · {{ taskNames }}
      </p>
    </div>
    <div v-if="!complete" class="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
      <NuxtLink
        :to="{
          path: TASK_ROUTE_PATHS.traders,
          query: {
            trader: traderId,
            status: list.status,
            sort: preferences.getTaskSortMode,
            sortDir: preferences.getTaskSortDirection,
          },
        }"
        class="text-surface-300 hover:underline"
      >
        {{ list.label }}
      </NuxtLink>
      <NuxtLink
        v-if="action"
        :to="action.to"
        class="text-primary-400 light:text-primary-800 inline-flex items-center gap-1 font-semibold hover:underline"
      >
        {{ action.label }}
        <UIcon name="i-mdi-arrow-right" aria-hidden="true" />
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
  const props = defineProps<{ traderId: string; storyOnly?: boolean }>();
  const preferences = usePreferencesStore();
  const guidance = useTraderNextStep(() => props.traderId);
  const blockerText = useTaskBlockerText();
  const { t } = useI18n();
  const complete = computed(() => guidance.value?.state === 'complete');
  const filtered = computed(() => guidance.value?.state === 'filtered');
  const step = computed(() => guidance.value?.step);
  const taskCount = computed(() => step.value?.related?.length ?? 1);
  const list = computed(() =>
    filtered.value
      ? { status: 'all', label: t('page.traders.review_tasks') }
      : { status: 'locked', label: t('page.traders.view_locked') }
  );
  const action = computed(() => {
    const item = step.value;
    if (!item) return undefined;
    if (item.storylineTarget)
      return {
        to: { path: '/storyline', query: { ...item.storylineTarget } },
        label: t('page.traders.open_story'),
      };
    return {
      to: { path: '/tasks', query: { task: item.taskId } },
      label: t('page.traders.open_task'),
    };
  });
  const icons = {
    complete: 'i-mdi-check-circle-outline',
    filtered: 'i-mdi-filter-outline',
    blocked: 'i-mdi-lock-outline',
    story: 'i-mdi-book-open-page-variant-outline',
  };
  const description = computed(() => {
    if (complete.value) return t('page.traders.finished');
    if (filtered.value) return t('page.traders.review_filters');
    return step.value?.blocker ? blockerText(step.value.blocker) : t('page.traders.locked_hint');
  });
  const title = computed(() => {
    if (guidance.value?.state === 'story') return t('page.traders.unlock_more');
    if (complete.value) return t('page.traders.all_done');
    return t(filtered.value ? 'page.traders.filtered' : 'page.traders.next_step');
  });
  const taskNames = computed(() => {
    const names = step.value?.related;
    if (!names) return step.value?.taskName;
    const tasks = names.slice(0, 3).join(', ');
    return names.length > 3
      ? t('page.traders.more_tasks', { tasks, count: names.length - 3 })
      : tasks;
  });
</script>
