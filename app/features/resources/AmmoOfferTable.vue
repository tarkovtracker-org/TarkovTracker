<template>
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
</template>
<script setup lang="ts">
  import { statuses, type ammoSummary, type Column } from '@/features/resources/ammoAvailability';
  const { t } = useI18n({ useScope: 'global' });
  const props = defineProps<{
    rows: ReturnType<typeof ammoSummary>['rows'];
    labels: Record<Column, string>;
  }>();
  const counts = [...statuses, 'total'] as const;
  const columns = ['trader', ...counts] as const;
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
    return [...props.rows].sort(
      (a, b) => sign * (key === 'trader' ? a.trader.localeCompare(b.trader) : a[key] - b[key])
    );
  });
</script>
