<template>
  <div class="mx-auto w-full max-w-7xl space-y-5 px-4 py-6 sm:px-6">
    <NuxtLink to="/resources" class="text-primary-300 inline-flex items-center gap-1 text-sm">
      <UIcon name="i-mdi-chevron-left" />
      {{ t('page.resources.title') }}
    </NuxtLink>
    <PageHeader :title="t('page.ammo.title')" :description="t('page.ammo.subtitle')" />
    <p v-if="pending" role="status">{{ t('page.ammo.loading') }}</p>
    <div v-else-if="failed || !currentCatalog" role="alert" class="space-y-3">
      <p>{{ t('page.ammo.error') }}</p>
      <UButton :label="t('common.retry')" @click="load(true)" />
    </div>
    <template v-else>
      <section class="border-line bg-surface-900/60 space-y-4 rounded-2xl border p-3 sm:p-5">
        <UInput
          v-model="filters.search"
          type="text"
          autocomplete="off"
          icon="i-mdi-magnify"
          class="w-full sm:w-72"
          :placeholder="t('page.ammo.search')"
          :aria-label="t('page.ammo.search')"
          :ui="{ trailing: 'pe-1' }"
        >
          <template v-if="filters.search" #trailing>
            <UButton
              color="neutral"
              variant="link"
              size="sm"
              icon="i-mdi-close-circle"
              :aria-label="t('common.clear_search')"
              @click="filters.search = ''"
            />
          </template>
        </UInput>
        <AmmoScatterPlot v-model="filters.caliber" :rows="filtered" :legend="legend" />
        <div class="border-line flex flex-wrap items-center gap-x-5 gap-y-3 border-t pt-4 text-sm">
          <label class="flex items-center gap-2">
            <input v-model="filters.total" type="checkbox" class="accent-primary-400 size-4" />
            {{ t('page.ammo.total_damage') }}
          </label>
          <label class="flex items-center gap-2">
            <input v-model="filters.ready" type="checkbox" class="accent-primary-400 size-4" />
            {{ t('page.ammo.ready_only') }}
          </label>
          <label
            v-for="(title, key) in thresholds"
            :key="key"
            class="text-surface-300 flex items-center gap-2 text-xs"
          >
            {{ title }}
            <input
              v-model.number="filters[key]"
              type="number"
              min="0"
              :placeholder="key === 'max_price' ? '∞' : '0'"
              class="border-line bg-surface-800 text-surface-100 w-20 rounded-md border px-2 py-1.5"
            />
          </label>
          <UButton
            color="neutral"
            variant="ghost"
            icon="i-mdi-restore"
            :label="t('common.reset')"
            @click="filters = defaults()"
          />
        </div>
      </section>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="text-surface-400 max-w-xl text-xs">
          <p v-if="preview" class="text-warning-300 light:text-warning-800">
            {{ t('page.ammo.preview_note', { level: preview }) }}
          </p>
          <p>{{ t('page.ammo.pricing') }}</p>
        </div>
        <AmmoLevelPreview v-if="summary.rows.length" v-model="preview" />
      </div>
      <div
        v-if="!accessReady"
        role="status"
        class="text-warning-300 light:text-warning-800 flex flex-wrap items-center gap-2 text-sm"
      >
        {{ t('page.ammo.access_unknown') }}
        <UButton :label="t('common.retry')" size="xs" variant="soft" @click="load(true)" />
      </div>
      <AmmoStatsTable :rows="filtered" :legend="legend" />
      <AmmoOfferSummary :summary="summary" />
    </template>
  </div>
</template>
<script setup lang="ts">
  import PageHeader from '@/components/ui/PageHeader.vue';
  import { resolveTraderUnlock } from '@/features/dashboard/traderLockStatus';
  import { useTraderLockDeps } from '@/features/dashboard/useTraderLockDeps';
  import { ammoSummary, matchesRound } from '@/features/resources/ammoAvailability';
  import AmmoLevelPreview from '@/features/resources/AmmoLevelPreview.vue';
  import AmmoOfferSummary from '@/features/resources/AmmoOfferSummary.vue';
  import { ammoLegend, damageMode } from '@/features/resources/ammoPlot';
  import AmmoScatterPlot from '@/features/resources/AmmoScatterPlot.vue';
  import AmmoStatsTable from '@/features/resources/AmmoStatsTable.vue';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { useTarkovStore } from '@/stores/useTarkov';
  const { t } = useI18n({ useScope: 'global' });
  const metadata = useMetadataStore();
  const player = useTarkovStore();
  const { traderGameMode: mode, traderLockDeps } = useTraderLockDeps();
  const hasRewards = computed(
    () => metadata.tasksRewardsHydrated && metadata.tasksRewardsGameMode === mode.value
  );
  const accessReady = computed(
    () =>
      hasRewards.value && metadata.storyChaptersGameMode === mode.value && !metadata.editionsError
  );
  const pending = ref(true);
  const failed = ref(false);
  const preview = ref(0);
  const summary = computed(() =>
    ammoSummary(metadata.items, metadata.traders, {
      level: (id) => preview.value || player.getTraderLevel(id),
      completed: (id) => player.isTaskComplete(id),
      playerLevel: player.playerLevel(),
      taskName: (id) => metadata.taskById.get(id)?.name,
      unlock: (trader) =>
        accessReady.value ? resolveTraderUnlock(trader, traderLockDeps.value) : { kind: 'pending' },
    })
  );
  const legend = computed(() => ammoLegend(summary.value.stats));
  const thresholds = computed(() => ({
    min_damage: t('page.ammo.min_damage'),
    min_penetration: t('page.ammo.min_penetration'),
    max_price: t('page.ammo.max_price'),
  }));
  const defaults = () => ({
    search: '',
    caliber: '',
    ready: false,
    total: false,
    min_damage: '' as number | '',
    min_penetration: '' as number | '',
    max_price: '' as number | '',
  });
  const filters = ref(defaults());
  watch(legend, (next) => {
    if (!next.has(filters.value.caliber)) filters.value.caliber = '';
  });
  const filtered = computed(() => {
    const { search, caliber, ready, total, min_damage, min_penetration, max_price } = filters.value;
    return summary.value.stats
      .filter((row) => matchesRound(row, search))
      .filter((row) => !caliber || row.caliber === caliber)
      .filter((row) => !ready || row.offer?.status === 'ready')
      .map((row) => damageMode(row, total))
      .filter((row) => !min_damage || (row.damage ?? -1) >= min_damage)
      .filter((row) => !min_penetration || (row.penetration ?? -1) >= min_penetration)
      .filter((row) => max_price === '' || (row.price ?? Infinity) <= max_price);
  });
  const itemsInScope = computed(
    () =>
      metadata.itemsLanguage === metadata.languageCode &&
      metadata.itemsGameMode === metadata.getApiGameMode()
  );
  const currentCatalog = computed(
    () =>
      metadata.itemsFullLoaded && itemsInScope.value && metadata.tasksCoreGameMode === mode.value
  );
  let request = 0;
  let initializingRequest = 0;
  async function loadCatalog(current: number, forceRefresh: boolean) {
    if (forceRefresh || metadata.tasksCoreGameMode !== mode.value) {
      initializingRequest = current;
      await metadata.initialize({ gameMode: mode.value, forceRefresh });
    }
    if (current !== request) return;
    initializingRequest = 0;
    await Promise.all([
      metadata.fetchItemsFullData(forceRefresh),
      (forceRefresh ? metadata.fetchEditionsData(true) : metadata.ensureEditionsData()).catch(
        () => undefined
      ),
      hasRewards.value
        ? undefined
        : metadata.fetchTaskRewardsData(forceRefresh).catch(() => undefined),
    ]);
  }
  async function load(forceRefresh = false) {
    const current = ++request;
    pending.value = true;
    failed.value = false;
    try {
      await loadCatalog(current, forceRefresh);
    } catch {
      if (current === request) failed.value = true;
    } finally {
      if (current === request) pending.value = false;
    }
  }
  onMounted(() => {
    watch([mode, () => metadata.languageCode], () => load(), { immediate: true });
    // A forced lite refresh can intentionally replace full data without changing scope.
    watch(
      () => metadata.itemsFullLoaded,
      (loaded) => {
        if (loaded || metadata.itemsError) return;
        // Initialization publishes lite items before this request fetches the full catalog.
        if (pending.value && initializingRequest === request) return;
        if (itemsInScope.value) void load();
      }
    );
  });
</script>
