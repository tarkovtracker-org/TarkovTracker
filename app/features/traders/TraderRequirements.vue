<template>
  <h3 class="text-base font-semibold">
    {{ $t(heading, { level: tier.level }) }}
  </h3>
  <div v-for="row in requirements" :key="row.label" class="space-y-1.5">
    <div class="text-surface-200 flex flex-wrap justify-between gap-1 text-sm">
      <span>{{ $t(row.label) }}</span>
      <span class="font-medium tabular-nums">{{ row.current }} / {{ row.target }}</span>
    </div>
    <DashboardProgressBar
      :aria-label="$t(row.label)"
      :percentage="row.percent"
      :color="row.met ? 'success' : 'primary'"
    />
    <div class="text-surface-400 text-end text-xs">
      {{
        row.met ? $t('page.traders.met') : $t('page.traders.remaining', { value: row.remaining })
      }}
    </div>
  </div>
  <p v-if="tier.requiredCommerce > 0" class="text-surface-300 flex items-start gap-2 text-sm">
    <UIcon name="i-mdi-store-outline" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
    {{ $t('page.traders.commerce', { value: tier.requiredCommerce.toLocaleString(locale) }) }}
  </p>
</template>
<script setup lang="ts">
  import { traderReputationMinimum } from '@/features/dashboard/traderStanding';
  import { formatStandingGap } from '@/features/traders/traderPlan';
  import { useTarkovStore } from '@/stores/useTarkov';
  import type { Trader, TraderLoyaltyLevel } from '@/types/tarkov';
  const props = defineProps<{ trader: Trader; tier: TraderLoyaltyLevel; currentLevel: number }>();
  const { locale } = useI18n();
  const heading = computed(() => {
    if (props.tier.level <= props.currentLevel) return 'page.traders.achieved';
    return props.tier.level === props.currentLevel + 1
      ? 'page.traders.next'
      : 'page.traders.future';
  });
  const tarkovStore = useTarkovStore();
  function requirement(label: string, current: number, target: number, digits: number) {
    const met = current >= target;
    return {
      label,
      current: current.toFixed(digits),
      target: target.toFixed(digits),
      met,
      percent: met ? 100 : Math.max(0, Math.round((current / Math.max(target, 0.01)) * 100)),
      remaining: digits ? formatStandingGap(target - current) : String(target - current),
    };
  }
  const requirements = computed(() => [
    requirement('page.traders.level', tarkovStore.playerLevel(), props.tier.requiredPlayerLevel, 0),
    requirement(
      'page.dashboard.traders.reputation',
      tarkovStore.getTraderReputation(props.trader.id),
      traderReputationMinimum(props.trader, props.tier.level),
      2
    ),
  ]);
</script>
