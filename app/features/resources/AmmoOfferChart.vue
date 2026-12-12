<template>
  <p v-if="!rows.length" role="status">{{ t('page.ammo.empty') }}</p>
  <div v-else class="text-surface-300 flex flex-wrap gap-x-5 gap-y-2 text-xs">
    <span v-for="key in statuses" :key="key" class="inline-flex items-center gap-2">
      <span class="size-2.5 rounded-sm" :class="colors[key]" />
      {{ labels[key] }}
    </span>
  </div>
  <div class="space-y-3" aria-hidden="true">
    <div
      v-for="row in rows"
      :key="row.id"
      class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm tabular-nums sm:flex-nowrap"
    >
      <div class="flex w-full items-center gap-2 sm:w-40 sm:shrink-0">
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
      <div class="bg-surface-800 flex h-6 min-w-0 flex-1 overflow-hidden rounded">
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
      <span class="w-8 text-right font-semibold">{{ row.total }}</span>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { statuses, type ammoSummary } from '@/features/resources/ammoAvailability';
  const { t } = useI18n({ useScope: 'global' });
  const props = defineProps<{
    rows: ReturnType<typeof ammoSummary>['rows'];
    labels: Record<(typeof statuses)[number], string>;
  }>();
  const colors = { ready: 'bg-success-400', quest: 'bg-warning-400', loyalty: 'bg-surface-500' };
  const max = computed(() => props.rows[0]?.total ?? 1);
</script>
