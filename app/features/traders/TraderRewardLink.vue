<template>
  <NuxtLink
    :to="{ path: '/tasks', query: { task: reward.task.id } }"
    class="hover:bg-state-hover focus-visible:ring-primary-500 flex min-h-12 items-center justify-between gap-3 rounded-md px-2 py-2 focus-visible:ring-2"
  >
    <span class="grid gap-0.5">
      <span class="text-surface-100 text-sm font-medium">{{ reward.task.name }}</span>
      <span class="text-surface-400 text-xs">{{ reward.task.trader?.name }}</span>
      <span v-if="reward.closesGap" class="text-success-400 light:text-success-800 text-xs">
        {{ $t('page.traders.reputation_closes_gap') }}
      </span>
      <span
        v-for="loss in reward.tradeoffs"
        :key="loss.trader.id"
        class="text-warning-400 light:text-warning-800 text-xs"
      >
        {{
          $t('page.traders.reputation_tradeoff', {
            trader: loss.trader.name,
            value: loss.standing.toFixed(2),
          })
        }}
      </span>
    </span>
    <span
      class="text-success-400 light:text-success-800 shrink-0 text-sm font-semibold tabular-nums"
    >
      +{{ reward.change.toFixed(2) }}
    </span>
  </NuxtLink>
</template>
<script setup lang="ts">
  import type { reputationTasks } from '@/features/traders/traderPlan';
  defineProps<{ reward: ReturnType<typeof reputationTasks>[number] }>();
</script>
