<template>
  <div class="text-surface-300 space-y-1 px-1.5 text-xs">
    <label :for="id" class="block">{{ t('page.tasks.map.raid_plan.trader_reputation') }}</label>
    <select
      :id="id"
      v-model="minimum"
      data-testid="map-reputation-filter"
      :disabled="levels.length === 0"
      class="bg-surface-800 border-surface-700 text-surface-100 focus-visible:ring-primary-400 disabled:text-surface-400 min-h-8 w-full min-w-0 rounded-md border px-2 text-xs focus-visible:ring-2 disabled:cursor-not-allowed"
    >
      <option :value="null">{{ unrestrictedLabel }}</option>
      <option v-if="levels.length > 0" :value="0">
        {{ t('page.tasks.map.raid_plan.grants_reputation') }}
      </option>
      <option v-for="amount in levels.slice(1)" :key="amount" :value="amount">
        {{ t('page.tasks.map.raid_plan.minimum_reputation', { amount: formatAmount(amount) }) }}
      </option>
    </select>
  </div>
</template>
<script setup lang="ts">
  /**
   * Narrows the map's quests to those that grant trader reputation. The smallest level matches the
   * same quests as "Grants trader reputation", so only the levels above it are listed.
   */
  const props = defineProps<{
    levels: readonly number[];
    /** Quest rewards are loaded; until then an empty list says nothing about this map. */
    ready: boolean;
  }>();
  /** null for all quests, 0 for any reputation gain, otherwise the smallest reward to show. */
  const minimum = defineModel<number | null>({ required: true });
  const id = useId();
  const { n, t } = useI18n({ useScope: 'global' });
  const formatAmount = (amount: number) =>
    n(amount, { minimumFractionDigits: 2, maximumFractionDigits: 20 });
  const unrestrictedLabel = computed(() =>
    props.ready && props.levels.length === 0
      ? t('page.tasks.map.raid_plan.no_reputation_rewards')
      : t('page.tasks.map.raid_plan.all_quests')
  );
</script>
