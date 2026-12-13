<template>
  <section
    class="bg-surface-900 border-line mb-4 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-lg border px-3 py-3 text-sm sm:px-4"
    data-testid="dashboard-progress-summary"
  >
    <dl class="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:gap-x-5">
      <div
        v-for="stat in stats"
        :key="stat.key"
        class="flex min-w-0 flex-col justify-between gap-1 sm:flex-row sm:items-baseline sm:gap-1.5"
      >
        <dt class="text-surface-400 text-xs wrap-anywhere sm:text-sm">{{ stat.label }}</dt>
        <dd
          class="text-surface-50 text-base font-semibold tabular-nums sm:text-sm"
          :data-testid="`summary-${stat.key}`"
        >
          {{ stat.value }}
        </dd>
      </div>
    </dl>
    <AppTooltip
      v-if="hasDashboardFiltersActive"
      :text="$t('page.dashboard.progress.filtered_warning_tooltip')"
    >
      <span
        class="text-warning-300 flex items-center gap-1 text-xs"
        data-testid="dashboard-filter-notice"
      >
        <UIcon name="i-mdi-filter-variant-minus" class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {{ $t('page.dashboard.progress.filtered_status_active') }}
      </span>
    </AppTooltip>
    <NuxtLink
      to="/profile"
      class="text-primary-400 hover:text-primary-300 light:text-primary-800 flex items-center gap-1 font-medium transition-colors hover:underline"
      :class="{ 'ml-auto': !$slots.actions }"
    >
      {{ $t('page.dashboard.progress.view_full_progress') }}
      <UIcon name="i-mdi-arrow-right" class="h-4 w-4" aria-hidden="true" />
    </NuxtLink>
    <div
      v-if="$slots.actions"
      class="border-line-subtle ml-auto flex flex-wrap items-center gap-2 max-sm:w-full max-sm:justify-between max-sm:border-t max-sm:pt-3"
      data-testid="dashboard-summary-actions"
    >
      <slot name="actions" />
    </div>
  </section>
</template>
<script setup lang="ts">
  import { useDashboardFilters } from '@/composables/useDashboardFilters';
  const { t } = useI18n({ useScope: 'global' });
  const dashboardStats = useDashboardStats();
  const { hasDashboardFiltersActive } = useDashboardFilters();
  // Integer floor (multiply first to avoid 29/100 -> 28.99…) so unfinished never reads 100%.
  const percent = (completed: number, total: number) =>
    `${total > 0 ? Math.floor((completed * 100) / total) : 0}%`;
  const stats = computed(() => [
    {
      key: 'tasks',
      label: t('common.tasks'),
      value: percent(dashboardStats.completedTasks.value, dashboardStats.totalTasks.value),
    },
    {
      key: 'kappa',
      label: t('common.kappa'),
      value: `${dashboardStats.completedKappaTasks.value}/${dashboardStats.totalKappaTasks.value}`,
    },
    {
      key: 'hideout',
      label: t('page.dashboard.progress.hideout_items'),
      value: percent(
        dashboardStats.completedHideoutItems.value,
        dashboardStats.totalHideoutItems.value
      ),
    },
  ]);
</script>
