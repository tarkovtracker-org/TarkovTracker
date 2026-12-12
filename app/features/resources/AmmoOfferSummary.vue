<template>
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
<script setup lang="ts">
  import AmmoOfferTable from '@/features/resources/AmmoOfferTable.vue';
  import type { ammoSummary } from '@/features/resources/ammoAvailability';
  defineProps<{ summary: ReturnType<typeof ammoSummary> }>();
  const { t } = useI18n({ useScope: 'global' });
  const labels = computed(() => ({
    types: t('page.ammo.types'),
    flea: t('page.ammo.flea'),
    restricted: t('page.ammo.restricted'),
    ready: t('page.ammo.ready'),
    locked: t('page.ammo.locked'),
    unverified: t('page.ammo.unverified'),
    quest: t('page.ammo.quest'),
    loyalty: t('page.ammo.loyalty'),
    total: t('page.ammo.total'),
    trader: t('page.ammo.trader'),
  }));
  const metrics = ['types', 'flea', 'restricted'] as const;
</script>
