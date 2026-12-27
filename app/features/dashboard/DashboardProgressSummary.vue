<template>
  <section
    class="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 px-1 text-sm"
    data-testid="dashboard-progress-summary"
  >
    <dl class="flex w-full flex-wrap gap-x-4 gap-y-1 sm:w-auto sm:gap-x-5">
      <div v-for="stat in stats" :key="stat.key" class="flex min-w-0 items-baseline gap-1.5">
        <dt class="text-surface-400 text-xs wrap-anywhere sm:text-sm">{{ stat.label }}</dt>
        <dd class="text-surface-50 font-semibold tabular-nums" :data-testid="`summary-${stat.key}`">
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
      class="text-primary-400 hover:text-primary-300 light:text-primary-800 flex min-h-8 items-center gap-1 text-xs font-medium transition-colors hover:underline sm:text-sm"
      :class="{ 'ml-auto': !$slots.actions }"
    >
      {{ $t('page.dashboard.progress.view_full_progress') }}
      <UIcon name="i-mdi-arrow-right" class="h-4 w-4" aria-hidden="true" />
    </NuxtLink>
    <div
      v-if="$slots.actions"
      class="flex flex-wrap items-center gap-2 sm:ml-auto"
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
