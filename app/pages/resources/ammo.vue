<template>
  <div class="mx-auto w-full max-w-5xl space-y-5 px-4 py-6 sm:px-6">
    <NuxtLink to="/resources" class="text-primary-300 inline-flex items-center gap-1 text-sm">
      <UIcon name="i-mdi-chevron-left" />
      {{ t('page.resources.title') }}
    </NuxtLink>
    <PageHeader :title="t('page.ammo.title')" :description="t('page.ammo.subtitle')" />
    <p v-if="pending" role="status">{{ t('page.ammo.loading') }}</p>
    <div
      v-else-if="failed || !currentCatalog || !summary.rows.length"
      role="alert"
      class="space-y-3"
    >
      <p>{{ t('page.ammo.error') }}</p>
      <UButton :label="t('common.retry')" @click="load(true)" />
    </div>
    <template v-else>
      <section class="border-line bg-surface-900/60 space-y-5 rounded-2xl border p-4 sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="text-lg font-semibold">{{ t('page.ammo.chart') }}</h2>
          <div
            role="group"
            :aria-label="t('page.ammo.preview')"
            class="grid w-full grid-cols-4 gap-1 sm:flex sm:w-auto sm:flex-wrap"
          >
            <UButton
              v-for="choice in [0, 1, 2, 3, 4]"
              :key="choice"
              size="sm"
              class="justify-center first:col-span-4"
              :aria-pressed="preview === choice"
              :variant="preview === choice ? 'solid' : 'soft'"
              :color="preview === choice ? 'primary' : 'neutral'"
              @click="preview = choice"
            >
              {{ choice ? t('page.ammo.level', { level: choice }) : t('page.ammo.mine') }}
            </UButton>
          </div>
        </div>
        <div class="text-surface-300 flex flex-wrap gap-x-5 gap-y-2 text-xs">
          <span v-for="key in statuses" :key="key" class="inline-flex items-center gap-2">
            <span class="size-2.5 rounded-sm" :class="colors[key]" />
            {{ labels[key] }}
          </span>
        </div>
        <div class="space-y-3" aria-hidden="true">
          <div
            v-for="row in summary.rows"
            :key="row.id"
            class="grid grid-cols-[1fr_2rem] items-center gap-x-2 gap-y-1 text-sm tabular-nums sm:grid-cols-[10rem_1fr_2rem]"
          >
            <div class="col-span-2 flex items-center gap-2 sm:col-span-1">
              <img
                v-if="row.imageLink"
                :src="row.imageLink"
                alt=""
                class="hidden size-8 rounded-full sm:block"
              />
              <span class="truncate">{{ row.trader }}</span>
              <span class="text-surface-400 ml-auto shrink-0 text-xs">
                {{ t('page.ammo.level', { level: row.level }) }}
              </span>
            </div>
            <div class="bg-surface-800 flex h-6 overflow-hidden rounded">
              <div
                v-for="key in statuses"
                :key="key"
                :class="colors[key]"
                class="text-surface-950 grid place-items-center overflow-hidden text-xs font-semibold motion-safe:transition-[width]"
                :style="{ width: (row[key] / max) * 100 + '%' }"
              >
                {{ row[key] / max >= 0.15 ? row[key] : '' }}
              </div>
            </div>
            <span class="text-right font-semibold">{{ row.total }}</span>
          </div>
        </div>
        <dl class="border-line grid grid-cols-3 gap-2 border-t pt-4">
          <div v-for="key in metrics" :key="key">
            <dt class="text-surface-300 min-h-8 text-xs sm:min-h-0 sm:text-sm">
              {{ labels[key] }}
            </dt>
            <dd class="text-xl font-semibold tabular-nums sm:text-2xl">{{ summary[key] }}</dd>
          </div>
        </dl>
      </section>
      <h2 class="text-lg font-semibold">{{ t('page.ammo.table') }}</h2>
      <div class="border-line overflow-x-auto rounded-xl border">
        <table class="w-full text-right text-sm tabular-nums">
          <caption class="sr-only">{{ t('page.ammo.table') }}</caption>
          <thead class="bg-surface-800">
            <tr>
              <th
                v-for="key in columns"
                :key="key"
                scope="col"
                class="first:bg-surface-800 px-3 py-3 first:sticky first:left-0 first:text-left"
                :aria-sort="sortKey === key ? direction : 'none'"
              >
                <button class="inline-flex cursor-pointer items-center gap-1" @click="sort(key)">
                  {{ labels[key] }}
                  <UIcon v-if="sortKey === key" class="size-4 shrink-0" :name="arrow" />
                </button>
              </th>
            </tr>
          </thead>
          <tbody class="divide-surface-800 divide-y">
            <tr v-for="row in sorted" :key="row.id" class="hover:bg-surface-800/50">
              <th scope="row" class="bg-surface-900 sticky left-0 px-3 py-3 text-left font-medium">
                {{ row.trader }}
                <span class="sr-only">{{ t('page.ammo.level', { level: row.level }) }}</span>
              </th>
              <td v-for="key in counts" :key="key" class="px-3 py-3">{{ row[key] }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="text-surface-400 space-y-1 text-sm">
        <p>{{ t('page.ammo.note') }}</p>
        <p>{{ t('page.ammo.limits') }}</p>
      </div>
    </template>
  </div>
</template>
<script setup lang="ts">
  import PageHeader from '@/components/ui/PageHeader.vue';
  import { ammoSummary, statuses, type Column } from '@/features/resources/ammoAvailability';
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
  const colors = { ready: 'bg-success-400', quest: 'bg-warning-400', loyalty: 'bg-surface-500' };
  const counts = [...statuses, 'total'] as const;
  const columns = ['trader', ...counts] as const;
  const summary = computed(() =>
    ammoSummary(metadata.items, metadata.traders, {
      level: (id) => preview.value || player.getTraderLevel(id),
      completed: (id) => player.isTaskComplete(id),
    })
  );
  const max = computed(() => summary.value.rows[0]?.total ?? 1);
  const sortKey = ref<Column>('total');
  const direction = ref<'ascending' | 'descending'>('descending');
  const arrow = computed(() =>
    direction.value === 'ascending' ? 'i-mdi-arrow-up' : 'i-mdi-arrow-down'
  );
  function sort(key: Column) {
    const asc = sortKey.value === key ? direction.value === 'descending' : key === 'trader';
    direction.value = asc ? 'ascending' : 'descending';
    sortKey.value = key;
  }
  const sorted = computed(() => {
    const key = sortKey.value;
    const sign = direction.value === 'ascending' ? 1 : -1;
    return [...summary.value.rows].sort(
      (a, b) => sign * (key === 'trader' ? a.trader.localeCompare(b.trader) : a[key] - b[key])
    );
  });
  const currentCatalog = computed(
    () =>
      metadata.itemsFullLoaded &&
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
  onMounted(() => watch(mode, () => load(), { immediate: true }));
</script>
