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
        class="border-line flex items-end gap-4 border-b sm:gap-7"
      >
        <NuxtLink
          v-for="tab in tabs"
          :key="tab.path"
          :to="{ path: tab.path, query: tab.query }"
          :aria-current="currentPath === tab.path ? 'page' : undefined"
          class="focus-visible:ring-primary-500 flex min-h-11 items-center gap-2 border-b-2 text-sm font-semibold focus-visible:ring-2"
          :class="
            currentPath === tab.path
              ? 'text-primary-400 light:text-primary-800 border-primary-500'
              : 'text-surface-300 hover:text-surface-100 border-transparent'
          "
        >
          <UIcon :name="tab.icon" class="hidden size-4 sm:block" />
          {{ $t(tab.label) }}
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
        label: 'common.tasks',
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
