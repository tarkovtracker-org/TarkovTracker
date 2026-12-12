<template>
  <div class="mx-auto w-full max-w-5xl space-y-5 px-4 py-6 sm:px-6">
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
      <section class="border-line bg-surface-900/60 space-y-5 rounded-2xl border p-4 sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="text-lg font-semibold">{{ t('page.ammo.chart') }}</h2>
          <AmmoLevelPreview v-if="summary.rows.length" v-model="preview" />
        </div>
        <AmmoOfferChart :rows="summary.rows" :labels="labels" />
        <dl class="border-line grid grid-cols-3 gap-2 border-t pt-4">
          <div v-for="key in metrics" :key="key">
            <dt class="text-surface-300 min-h-8 text-xs sm:min-h-0 sm:text-sm">
              {{ labels[key] }}
            </dt>
            <dd class="text-xl font-semibold tabular-nums sm:text-2xl">{{ summary[key] }}</dd>
          </div>
        </dl>
      </section>
      <AmmoOfferTable v-if="summary.rows.length" :rows="summary.rows" :labels="labels" />
      <div class="text-surface-400 space-y-1 text-sm">
        <p>{{ t('page.ammo.note') }}</p>
        <p>{{ t('page.ammo.limits') }}</p>
      </div>
    </template>
  </div>
</template>
<script setup lang="ts">
  import PageHeader from '@/components/ui/PageHeader.vue';
  import { ammoSummary } from '@/features/resources/ammoAvailability';
  import AmmoLevelPreview from '@/features/resources/AmmoLevelPreview.vue';
  import AmmoOfferChart from '@/features/resources/AmmoOfferChart.vue';
  import AmmoOfferTable from '@/features/resources/AmmoOfferTable.vue';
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
