<template>
  <div class="mx-auto w-full max-w-7xl space-y-5 px-4 py-6 sm:px-6">
    <NuxtLink to="/resources" class="text-primary-300 inline-flex items-center gap-1 text-sm">
      <UIcon name="i-mdi-chevron-left" />
      {{ t('page.resources.title') }}
    </NuxtLink>
    <PageHeader
      :title="t('page.armor_plates.title')"
      :description="t('page.armor_plates.subtitle')"
    />
    <details class="border-line bg-surface-900/60 space-y-2 rounded-xl border p-4 text-sm">
      <summary class="cursor-pointer font-semibold">
        {{ t('page.armor_plates.method_title') }}
      </summary>
      <p>{{ t('page.armor_plates.repair_note') }}</p>
      <p>{{ t('page.armor_plates.protection_note') }}</p>
      <p>{{ t('page.armor_plates.coverage_note') }}</p>
      <a href="https://json.tarkov.dev/endpoints" class="text-primary-300 underline">
        {{ t('page.armor_plates.source') }}
      </a>
    </details>
    <p v-if="pending" role="status">{{ t('page.armor_plates.loading') }}</p>
    <div v-else-if="failed" role="alert" class="space-y-3">
      <p>{{ t('page.armor_plates.error') }}</p>
      <UButton :label="t('common.retry')" @click="load(true)" />
    </div>
    <template v-else>
      <section
        class="border-line bg-surface-900/60 grid gap-3 rounded-xl border p-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <div class="flex min-w-0 flex-col gap-1 text-sm">
          <label :for="`${filterId}-class-filter`">{{ t('page.armor_plates.class_filter') }}</label>
          <select
            :id="`${filterId}-class-filter`"
            v-model="activeClass"
            class="border-line bg-surface-800 min-h-10 rounded-md border px-2"
          >
            <option value="all">{{ t('page.armor_plates.all_classes') }}</option>
            <option v-for="value in ARMOR_CLASSES" :key="value" :value="value">
              {{ t('page.armor_plates.class_name', { value }) }}
            </option>
          </select>
        </div>
        <div class="flex min-w-0 flex-col gap-1 text-sm">
          <label :for="`${filterId}-carrier-filter`">
            {{ t('page.armor_plates.carrier_filter') }}
          </label>
          <select
            :id="`${filterId}-carrier-filter`"
            v-model="activeCarrier"
            class="border-line bg-surface-800 min-h-10 rounded-md border px-2"
          >
            <option value="">{{ t('page.armor_plates.all_carriers') }}</option>
            <option v-for="carrier in carriers" :key="carrier.id" :value="carrier.id">
              {{ carrier.name }}
            </option>
          </select>
        </div>
        <div class="flex min-w-0 flex-col gap-1 text-sm">
          <label :for="`${filterId}-position-filter`">
            {{ t('page.armor_plates.position_filter') }}
          </label>
          <select
            :id="`${filterId}-position-filter`"
            v-model="activePosition"
            class="border-line bg-surface-800 min-h-10 rounded-md border px-2"
          >
            <option value="all">{{ t('page.armor_plates.all_positions') }}</option>
            <option v-for="position in PLATE_POSITIONS" :key="position" :value="position">
              {{ t(positionLabels[position]) }}
            </option>
          </select>
        </div>
        <div class="flex min-w-0 flex-col gap-1 text-sm">
          <label :for="`${filterId}-sort`">{{ t('page.armor_plates.sort') }}</label>
          <select
            :id="`${filterId}-sort`"
            v-model="metric"
            class="border-line bg-surface-800 min-h-10 rounded-md border px-2"
          >
            <option v-for="key in PLATE_SORTS" :key="key" :value="key">
              {{ t(columnLabels[key]) }}
            </option>
          </select>
        </div>
        <div class="flex min-w-0 flex-col gap-1 text-sm">
          <label :for="`${filterId}-order`">{{ t('page.armor_plates.order') }}</label>
          <select
            :id="`${filterId}-order`"
            v-model="reverse"
            class="border-line bg-surface-800 min-h-10 rounded-md border px-2"
          >
            <option :value="false">{{ t('page.armor_plates.best_first') }}</option>
            <option :value="true">{{ t('page.armor_plates.worst_first') }}</option>
          </select>
        </div>
      </section>
      <p class="text-surface-400 text-sm" role="status">
        {{ t('page.armor_plates.results', { count: rows.length }, rows.length) }}
      </p>
      <p v-if="rows.length" class="text-surface-400 text-sm">
        {{ t('page.armor_plates.best_stat_legend') }}
      </p>
      <ArmorPlateTier
        v-for="group in groups"
        :key="group.armorClass"
        :armor-class="group.armorClass"
        :plates="group.plates"
        :metric="metric"
        :reverse="reverse"
      />
    </template>
  </div>
</template>
<script setup lang="ts">
  import PageHeader from '@/components/ui/PageHeader.vue';
  import {
    carrierOptions,
    compatibleArmorPlates,
    withCatalogPlatePositions,
  } from '@/features/resources/armorPlateFit';
  import { columnLabels, positionLabels } from '@/features/resources/armorPlateLabels';
  import {
    armorPlates,
    ARMOR_CLASSES,
    isCurrentArmorCatalog,
    PLATE_POSITIONS,
    PLATE_SORTS,
    sortArmorPlates,
  } from '@/features/resources/armorPlates';
  import ArmorPlateTier from '@/features/resources/ArmorPlateTier.vue';
  import { useMetadataStore } from '@/stores/useMetadata';
  import type { ArmorClass, PlatePosition, PlateSort } from '@/features/resources/armorPlates';
  definePageMeta({ layout: 'default' });
  const { t, locale } = useI18n({ useScope: 'global' });
  const metadata = useMetadataStore();
  const filterId = useId();
  const mode = computed(() => metadata.getApiGameMode());
  const activeClass = ref<ArmorClass | 'all'>('all');
  const activeCarrier = ref('');
  const activePosition = ref<PlatePosition | 'all'>('all');
  const metric = ref<PlateSort>('effective');
  const reverse = ref(false);
  const pending = ref(true);
  const failed = ref(false);
  const catalog = computed(() =>
    withCatalogPlatePositions(armorPlates(metadata.items), metadata.items)
  );
  const carriers = computed(() => carrierOptions(metadata.items, locale.value));
  const selectedCarrier = computed(() =>
    metadata.items.find(({ id }) => id === activeCarrier.value)
  );
  const candidates = computed(() =>
    selectedCarrier.value
      ? compatibleArmorPlates(catalog.value, selectedCarrier.value)
      : catalog.value
  );
  watch(carriers, (next) => {
    if (activeCarrier.value && !next.some(({ id }) => id === activeCarrier.value))
      activeCarrier.value = '';
  });
  const rows = computed(() =>
    candidates.value
      .filter((plate) => activeClass.value === 'all' || plate.armorClass === activeClass.value)
      .filter(
        (plate) => activePosition.value === 'all' || plate.positions.includes(activePosition.value)
      )
  );
  const groups = computed(() =>
    (activeClass.value === 'all' ? ARMOR_CLASSES : [activeClass.value]).map((armorClass) => ({
      armorClass,
      plates: sortArmorPlates(
        rows.value.filter((plate) => plate.armorClass === armorClass),
        metric.value,
        reverse.value,
        locale.value
      ),
    }))
  );
  let request = 0;
  async function fetchCatalog(force: boolean) {
    try {
      await metadata.fetchItemsFullData(force);
      return (
        isCurrentArmorCatalog(metadata, metadata.languageCode, mode.value) &&
        catalog.value.length > 0
      );
    } catch {
      return false;
    }
  }
  async function load(force = false) {
    const current = ++request;
    pending.value = true;
    failed.value = false;
    const ready = await fetchCatalog(force);
    if (current !== request) return;
    failed.value = !ready;
    pending.value = false;
  }
  onMounted(() =>
    watch([mode, () => metadata.languageCode], () => void load(), { immediate: true })
  );
</script>
