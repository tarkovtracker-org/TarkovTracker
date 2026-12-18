<template>
  <section
    class="border-line bg-surface-900/60 space-y-3 rounded-xl border p-3 sm:p-4"
    :aria-labelledby="heading"
  >
    <h2 :id="heading" class="text-primary-300 text-lg font-semibold">
      {{ t('page.armor_plates.class_name', { value: armorClass }) }}
    </h2>
    <p v-if="!plates.length" class="text-surface-400 text-sm">{{ t('page.armor_plates.empty') }}</p>
    <div
      v-else
      class="focus-visible:outline-primary-400 relative max-w-full overflow-x-auto"
      role="region"
      :aria-labelledby="heading"
      tabindex="0"
    >
      <table class="w-full min-w-232 border-collapse text-left text-sm tabular-nums">
        <thead class="bg-surface-800/60">
          <tr>
            <th scope="col" class="px-3 py-2">{{ t('page.armor_plates.plate') }}</th>
            <th scope="col" class="px-3 py-2">{{ t('page.armor_plates.placement') }}</th>
            <th
              v-for="key in columns"
              :key="key"
              scope="col"
              :aria-sort="sortState(key)"
              class="px-3 py-2"
              :class="statTone(key)"
            >
              {{ t(columnLabels[key]) }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="plate in plates" :key="plate.id" class="border-line border-t">
            <th scope="row" class="min-w-36 px-3 py-2 font-medium">
              <a :href="buildItemPageUrl(plate.id)" class="hover:underline">{{ plate.name }}</a>
              <span v-if="plate.material" class="text-surface-400 block text-xs font-normal">
                {{ t(materialLabels[plate.material]) }}
              </span>
            </th>
            <td class="px-3 py-2">{{ positionText(plate) }}</td>
            <td
              v-for="key in columns"
              :key="key"
              class="px-3 py-2 whitespace-nowrap"
              :class="statTone(key)"
            >
              <component :is="statTag(plate, key)">
                {{ cell(plate, key) }}
                <span class="sr-only">{{ bestStatLabel(plate, key) }}</span>
              </component>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
<script setup lang="ts">
  import {
    columnLabels,
    materialLabels,
    positionLabels,
  } from '@/features/resources/armorPlateLabels';
  import {
    bestArmorPlateValues,
    hasBestArmorPlateValue,
    PLATE_SORTS,
    plateSortAscending,
  } from '@/features/resources/armorPlates';
  import { buildItemPageUrl } from '@/utils/tarkovUrls';
  import type { ArmorClass, ArmorPlate, PlateSort } from '@/features/resources/armorPlates';
  const props = defineProps<{
    armorClass: ArmorClass;
    plates: readonly ArmorPlate[];
    metric: PlateSort;
    reverse: boolean;
  }>();
  const { t, locale } = useI18n({ useScope: 'global' });
  const heading = useId();
  const best = computed(() => bestArmorPlateValues(props.plates));
  const columns = computed(() => [
    props.metric,
    ...PLATE_SORTS.filter((key) => key !== props.metric),
  ]);
  const number = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 }));
  const percent = computed(
    () =>
      new Intl.NumberFormat(locale.value, {
        style: 'percent',
        maximumFractionDigits: 2,
        signDisplay: 'exceptZero',
      })
  );
  const loss = computed(
    () => new Intl.NumberFormat(locale.value, { style: 'percent', maximumFractionDigits: 2 })
  );
  const statTone = (key: PlateSort) => (key === props.metric ? 'text-primary-300' : undefined);
  const winsStat = (plate: ArmorPlate, key: PlateSort) =>
    hasBestArmorPlateValue(plate, key, best.value);
  const statTag = (plate: ArmorPlate, key: PlateSort) => (winsStat(plate, key) ? 'strong' : 'span');
  const bestStatLabel = (plate: ArmorPlate, key: PlateSort) =>
    winsStat(plate, key) ? t('page.armor_plates.best_stat') : '';
  function positionText(plate: ArmorPlate) {
    return (
      plate.positions.map((position) => t(positionLabels[position])).join(' / ') ||
      t('page.armor_plates.unknown')
    );
  }
  function sortState(key: PlateSort) {
    if (key !== props.metric) return undefined;
    return plateSortAscending(key) !== props.reverse ? 'ascending' : 'descending';
  }
  function repair(range: readonly [number, number] | undefined) {
    return range
      ? loss.value.format(range[0]) + '–' + loss.value.format(range[1])
      : t('page.armor_plates.unknown');
  }
  function formatted(value: number | undefined, formatter: Intl.NumberFormat) {
    return value === undefined ? t('page.armor_plates.unknown') : formatter.format(value);
  }
  const cellFormats: Record<PlateSort, (plate: ArmorPlate) => string> = {
    effective: (plate) => formatted(plate.effective, number.value),
    kit: (plate) => repair(plate.kit),
    trader: (plate) => repair(plate.trader),
    durability: (plate) => formatted(plate.durability, number.value),
    weight: (plate) => formatted(plate.weight, number.value),
    movement: (plate) => formatted(plate.movement, percent.value),
    turn: (plate) => formatted(plate.turn, percent.value),
    ergonomics: (plate) => formatted(plate.ergonomics, percent.value),
  };
  const cell = (plate: ArmorPlate, key: PlateSort) => cellFormats[key](plate);
</script>
