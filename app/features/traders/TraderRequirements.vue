<template>
  <h3 class="text-base font-semibold">
    {{ $t('page.traders.next', { level: tier.level }) }}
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
  <p v-if="tier.requiredCommerce > 0" class="text-warning-400 text-sm">
    {{ $t('page.traders.commerce', { value: tier.requiredCommerce }) }}
  </p>
</template>
<script setup lang="ts">
  import { traderReputationMinimum } from '@/features/dashboard/traderStanding';
  import { useTarkovStore } from '@/stores/useTarkov';
  import type { Trader, TraderLoyaltyLevel } from '@/types/tarkov';
  const props = defineProps<{ trader: Trader; tier: TraderLoyaltyLevel }>();
  const tarkovStore = useTarkovStore();
  function requirement(label: string, current: number, target: number, digits: number) {
    const met = current >= target;
    return {
      label,
      current: current.toFixed(digits),
      target: target.toFixed(digits),
      met,
      percent: met ? 100 : Math.max(0, Math.round((current / Math.max(target, 0.01)) * 100)),
      remaining: (target - current).toFixed(digits),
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
