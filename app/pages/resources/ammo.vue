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
        <p class="text-surface-400 max-w-xl text-xs">{{ t('page.ammo.pricing') }}</p>
        <AmmoLevelPreview v-if="summary.rows.length" v-model="preview" />
      </div>
      <AmmoStatsTable :rows="filtered" :legend="legend" />
      <details class="border-line bg-surface-900/60 space-y-4 rounded-xl border p-4">
        <summary class="cursor-pointer font-semibold">{{ t('page.ammo.chart') }}</summary>
        <dl class="border-line grid grid-cols-3 gap-2 border-t pt-4">
          <div v-for="key in metrics" :key="key">
            <dt class="text-surface-300 min-h-8 text-xs sm:min-h-0 sm:text-sm">
              {{ labels[key] }}
            </dt>
            <dd class="text-xl font-semibold tabular-nums sm:text-2xl">{{ summary[key] }}</dd>
          </div>
        </dl>
        <AmmoOfferTable v-if="summary.rows.length" :rows="summary.rows" :labels="labels" />
        <p v-else role="status">{{ t('page.ammo.empty') }}</p>
        <div class="text-surface-400 space-y-1 text-sm">
          <p>{{ t('page.ammo.note') }}</p>
          <p>{{ t('page.ammo.limits') }}</p>
        </div>
      </details>
    </template>
  </div>
</template>
<script setup lang="ts">
  import PageHeader from '@/components/ui/PageHeader.vue';
  import { ammoSummary } from '@/features/resources/ammoAvailability';
  import AmmoLevelPreview from '@/features/resources/AmmoLevelPreview.vue';
  import AmmoOfferTable from '@/features/resources/AmmoOfferTable.vue';
  import { ammoLegend, damageMode } from '@/features/resources/ammoPlot';
  import AmmoScatterPlot from '@/features/resources/AmmoScatterPlot.vue';
  import AmmoStatsTable from '@/features/resources/AmmoStatsTable.vue';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { useTarkovStore } from '@/stores/useTarkov';
  const { t } = useI18n({ useScope: 'global' });
  const metadata = useMetadataStore();
  const player = useTarkovStore();
  const mode = computed(() => player.getCurrentGameMode());
  const pending = ref(true);
  const failed = ref(false);
  const preview = ref(0);
  const labels = computed(() => ({
    types: t('page.ammo.types'),
    flea: t('page.ammo.flea'),
    restricted: t('page.ammo.restricted'),
    ready: t('page.ammo.ready'),
    quest: t('page.ammo.quest'),
    loyalty: t('page.ammo.loyalty'),
    total: t('page.ammo.total'),
    trader: t('page.ammo.trader'),
  }));
  const metrics = ['types', 'flea', 'restricted'] as const;
  const summary = computed(() =>
    ammoSummary(metadata.items, metadata.traders, {
      level: (id) => preview.value || player.getTraderLevel(id),
      completed: (id) => player.isTaskComplete(id),
    })
  );
  const legend = computed(() => ammoLegend(summary.value.stats));
  const thresholds = computed(() => ({
    min_damage: t('page.ammo.min_damage'),
    min_penetration: t('page.ammo.min_penetration'),
    max_price: t('page.ammo.max_price'),
  }));
  const defaults = () => ({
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
    const { caliber, ready, total, min_damage, min_penetration, max_price } = filters.value;
    return summary.value.stats
      .filter((row) => !caliber || row.caliber === caliber)
      .filter((row) => !ready || row.offer?.status === 'ready')
      .map((row) => damageMode(row, total))
      .filter((row) => !min_damage || (row.damage ?? -1) >= min_damage)
      .filter((row) => !min_penetration || (row.penetration ?? -1) >= min_penetration)
      .filter((row) => max_price === '' || (row.price ?? Infinity) <= max_price);
  });
  const currentCatalog = computed(
    () =>
      metadata.itemsFullLoaded &&
      metadata.itemsLanguage === metadata.languageCode &&
      metadata.itemsGameMode === metadata.getApiGameMode() &&
      metadata.tasksCoreGameMode === mode.value
  );
  let request = 0;
  async function loadCatalog(current: number, forceRefresh: boolean) {
    if (forceRefresh || metadata.tasksCoreGameMode !== mode.value) {
      await metadata.initialize({ gameMode: mode.value, forceRefresh });
    }
    if (current !== request) return;
    await metadata.fetchItemsFullData(forceRefresh);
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
  onMounted(() => watch([mode, () => metadata.languageCode], () => load(), { immediate: true }));
</script>
