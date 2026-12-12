<template>
  <div class="mb-5 space-y-4">
    <PageHeader :title="$t('common.traders')" :description="$t('seo.routes.traders.description')">
      <template #actions>
        <div class="flex items-center gap-1">
          <SelectMenuFixed
            :model-value="traderSortMode"
            :items="traderSortOptions"
            value-key="value"
            size="sm"
            class="w-24 sm:w-28"
            :aria-label="$t('page.dashboard.traders.sort.aria_label')"
            @update:model-value="traderSortMode = $event"
          />
          <UButton
            v-show="traderSortMode !== 'default'"
            variant="ghost"
            color="neutral"
            size="sm"
            :icon="
              traderSortDirection === 'desc' ? 'i-mdi-sort-descending' : 'i-mdi-sort-ascending'
            "
            :aria-label="$t('page.dashboard.traders.sort.direction_aria_label')"
            @click="toggleSortDirection"
          />
        </div>
      </template>
    </PageHeader>
    <template v-if="selected">
      <div
        ref="choices"
        class="relative flex gap-2 overflow-x-auto p-0.5 pb-2 sm:grid sm:grid-cols-3 sm:overflow-visible sm:pb-0.5 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6"
      >
        <TraderChoice
          v-for="trader in sorted"
          :key="trader.id"
          :trader="trader"
          class="max-sm:w-48 max-sm:shrink-0"
          :completed-tasks="trader.completedTasks"
          :total-tasks="trader.totalTasks"
          :percentage="trader.percentage"
          :unlock="trader.unlock"
          :selected="trader.id === selected.id"
          @select="selectTrader(trader.id)"
        />
      </div>
      <nav
        :aria-label="$t('common.traders')"
        class="bg-surface-900 border-line grid w-full grid-cols-3 gap-1 rounded-lg border p-1 shadow-sm"
      >
        <NuxtLink
          v-for="tab in tabs"
          :key="tab.path"
          :to="{ path: tab.path, query: tab.query }"
          :aria-current="currentPath === tab.path ? 'page' : undefined"
          class="focus-visible:ring-primary-500 flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-md border px-1.5 py-1.5 text-center text-xs leading-tight font-semibold wrap-break-word transition-colors focus:outline-none focus-visible:ring-2 sm:px-3 sm:text-sm"
          :class="
            currentPath === tab.path
              ? 'border-primary-500/45 bg-primary-500/12 ring-primary-500/25 light:text-primary-700 text-white ring-1'
              : 'text-surface-300 light:hover:text-surface-50 hover:border-line hover:bg-state-hover border-transparent hover:text-white'
          "
        >
          <UIcon :name="tab.icon" class="hidden size-4 shrink-0 sm:block" aria-hidden="true" />
          <span class="min-w-0">{{ $t(tab.label) }}</span>
        </NuxtLink>
      </nav>
      <TraderNextStep v-if="selected.unlock" :trader-id="selected.id" :unlock="selected.unlock">
        <DashboardTraderUnlockLink :trader="selected" :unlock="selected.unlock" />
      </TraderNextStep>
      <slot :key="traderGameMode + selected.id" :trader="selected" />
    </template>
    <p v-else role="status" class="text-surface-300 text-sm">
      {{ $t(loadingLabel) }}
    </p>
  </div>
</template>
<script setup lang="ts">
  import { traderTaskRosterKey } from '@/features/tasks/task-context';
  import { useTraderRoster } from '@/features/traders/useTraderRoster';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { getQueryString } from '@/utils/routeHelpers';
  import { normalizeSecondaryView } from '@/utils/taskFilterNormalization';
  import { TASK_ROUTE_PATHS } from '@/utils/taskRouteView';
  const route = useRoute();
  const router = useRouter();
  const metadata = useMetadataStore();
  const loadingLabel = computed(() =>
    metadata.initializationFailed || metadata.error
      ? 'page.traders.unavailable'
      : 'page.traders.loading'
  );
  const preferences = usePreferencesStore();
  const {
    roster,
    sorted,
    traderGameMode,
    traderSortMode,
    traderSortDirection,
    toggleSortDirection,
    traderSortOptions,
  } = inject(traderTaskRosterKey, useTraderRoster, true);
  const currentPath = computed(() => route.path.replace(/\/+$/, ''));
  const selected = computed(() => {
    const id = getQueryString(route.query.trader) ?? preferences.getTaskTraderView;
    const preferred = roster.value.find((entry) => entry.id === id);
    return preferred ?? roster.value.find((entry) => !entry.unlock) ?? roster.value[0];
  });
  const taskFilters = computed(() => ({
    status: normalizeSecondaryView(preferences.taskSecondaryView ?? 'available'),
    sort: preferences.getTaskSortMode,
    sortDir: preferences.getTaskSortDirection,
  }));
  const tabs = computed(() => {
    const query = { trader: selected.value?.id };
    return [
      { path: '/traders', label: 'common.overview', icon: 'i-mdi-view-dashboard-outline', query },
      {
        path: TASK_ROUTE_PATHS.traders,
        label: 'page.traders.tasks_tab',
        icon: 'i-mdi-format-list-checks',
        query: { ...query, ...taskFilters.value },
      },
      {
        path: '/traders/unlocks',
        label: 'page.traders.unlocks_tab',
        icon: 'i-mdi-lock-open-outline',
        query,
      },
    ];
  });
  const selectTrader = (id: string) => {
    const filters = currentPath.value === TASK_ROUTE_PATHS.traders ? taskFilters.value : {};
    return router.push({ path: route.path, query: { ...filters, ...route.query, trader: id } });
  };
  const choices = useTemplateRef('choices');
  watch(
    [
      () => selected.value?.id,
      () => sorted.value.findIndex((entry) => entry.id === selected.value?.id),
      choices,
    ],
    () => {
      if (!choices.value) return;
      const active = choices.value.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (active && choices.value.scrollWidth > choices.value.clientWidth)
        choices.value.scrollLeft =
          active.offsetLeft - (choices.value.clientWidth - active.offsetWidth) / 2;
    },
    { flush: 'post' }
  );
</script>
