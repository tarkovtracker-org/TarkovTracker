<template>
  <div class="flex items-center justify-between gap-2">
    <h2 id="ammo-stats-title" class="text-lg font-semibold">{{ t('page.ammo.statistics') }}</h2>
    <span class="text-surface-300 text-sm tabular-nums" role="status">
      {{ t('page.ammo.count', { count: rows.length }) }}
    </span>
  </div>
  <div v-if="rows.length" class="border-line max-h-[70vh] overflow-auto rounded-xl border">
    <table
      id="ammo-stats"
      aria-labelledby="ammo-stats-title"
      class="w-full text-right text-xs tabular-nums sm:text-sm"
    >
      <thead class="bg-surface-800 sticky top-0 z-10">
        <tr>
          <th
            v-for="(title, key) in columns"
            :key="key"
            scope="col"
            class="first:bg-surface-800 p-3 first:sticky first:left-0 first:text-left"
            :aria-sort="sortKey === key ? direction : 'none'"
          >
            <button
              class="inline-flex cursor-pointer items-center gap-1 hover:underline"
              @click="sort(key)"
            >
              {{ title }}
              <UIcon v-if="sortKey === key" class="size-4 shrink-0" :name="arrow" />
            </button>
          </th>
        </tr>
      </thead>
      <tbody class="divide-surface-800 divide-y">
        <tr v-for="row in displayed" :key="row.id" class="group hover:bg-surface-800/60">
          <th
            scope="row"
            class="bg-surface-900 group-hover:bg-surface-800 sticky left-0 px-3 py-2 text-left font-medium"
          >
            <div class="flex w-28 items-center gap-3 sm:w-72">
              <img
                v-if="row.icon"
                :src="row.icon"
                alt=""
                loading="lazy"
                class="bg-surface-800 hidden size-11 rounded sm:block"
                @error="hideImage"
              />
              <div class="min-w-0 wrap-anywhere">
                {{ row.name }}
                <AmmoAccess :row="row" />
              </div>
            </div>
          </th>
          <td class="px-3 py-2 whitespace-nowrap">
            <svg
              viewBox="-7 -7 14 14"
              aria-hidden="true"
              class="inline size-4 fill-current"
              :class="row.marker.color"
            >
              <path :d="row.marker.shape" />
            </svg>
            {{ row.caliber }}
          </td>
          <td class="px-3 py-2">{{ row.damageText }}</td>
          <td class="px-3 py-2">{{ row.penetrationText }}</td>
          <td class="px-3 py-2">{{ row.armorText }}</td>
          <td class="px-3 py-2">
            {{ row.fragmentationText }}
          </td>
          <td class="px-3 py-2 whitespace-nowrap">
            {{ row.priceText }}
            <div class="text-surface-300 text-xs">{{ row.source }}</div>
            <div
              class="text-warning-300 light:text-warning-800 ml-auto max-w-32 text-xs text-wrap wrap-anywhere sm:max-w-52"
            >
              {{ row.lock }}
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <p v-else role="status">{{ t('page.ammo.no_results') }}</p>
</template>
<script setup lang="ts">
  import AmmoAccess from '@/features/resources/AmmoAccess.vue';
  import type { AmmoRound } from '@/features/resources/ammoAvailability';
  import type { AmmoLegend } from '@/features/resources/ammoPlot';
  const { t, locale } = useI18n({ useScope: 'global' });
  const props = defineProps<{ rows: AmmoRound[]; legend: AmmoLegend }>();
  const currency = computed(
    () =>
      new Intl.NumberFormat(locale.value, {
        style: 'currency',
        currency: 'RUB',
        currencyDisplay: 'narrowSymbol',
        maximumFractionDigits: 0,
      })
  );
  const percent = computed(
    () => new Intl.NumberFormat(locale.value, { style: 'percent', maximumFractionDigits: 2 })
  );
  const columns = computed(() => ({
    name: t('page.ammo.name'),
    caliber: t('page.ammo.caliber'),
    damage: t('page.ammo.damage'),
    penetration: t('page.ammo.penetration'),
    armor: t('page.ammo.armor'),
    fragmentation: t('page.ammo.fragmentation'),
    price: t('page.ammo.price'),
  }));
  type Key = keyof typeof columns.value;
  const sortKey = ref<Key>('caliber');
  const direction = ref<'ascending' | 'descending'>('ascending');
  const arrow = computed(() =>
    direction.value === 'ascending' ? 'i-mdi-arrow-up' : 'i-mdi-arrow-down'
  );
  function sort(key: Key) {
    const asc =
      sortKey.value === key
        ? direction.value === 'descending'
        : ['name', 'caliber', 'price'].includes(key);
    direction.value = asc ? 'ascending' : 'descending';
    sortKey.value = key;
  }
  const collator = computed(() => new Intl.Collator(locale.value, { numeric: true }));
  function compare(a: AmmoRound, b: AmmoRound) {
    const left = a[sortKey.value];
    const right = b[sortKey.value];
    if (left === undefined || right === undefined)
      return Number(left === undefined) - Number(right === undefined);
    const sign = direction.value === 'ascending' ? 1 : -1;
    return sign * compareValues(left, right);
  }
  function compareValues(left: string | number, right: string | number) {
    if (typeof left === 'number' && typeof right === 'number') return left - right;
    return collator.value.compare(String(left), String(right));
  }
  function hideImage(event: Event) {
    (event.target as HTMLImageElement).hidden = true;
  }
  function formatted(value: number | undefined, formatter?: Intl.NumberFormat) {
    if (value === undefined) return '—';
    return formatter ? formatter.format(value) : String(value);
  }
  function offerText(offer: AmmoRound['offer']) {
    if (!offer) return {};
    return {
      source: offer.trader + ' ' + t('page.ammo.level', { level: offer.level }),
      lock: offer.requirement,
    };
  }
  const displayed = computed(() =>
    [...props.rows].sort(compare).map((row) => ({
      ...row,
      ...offerText(row.offer),
      marker: props.legend.get(row.caliber) ?? { color: undefined, shape: undefined },
      damageText: formatted(row.damage),
      penetrationText: formatted(row.penetration),
      armorText: formatted(row.armor),
      fragmentationText: formatted(row.fragmentation, percent.value),
      priceText: formatted(row.price, currency.value),
    }))
  );
</script>
