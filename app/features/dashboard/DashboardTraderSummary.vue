<template>
  <NuxtLink
    v-if="roster.length"
    to="/traders"
    class="border-line bg-surface-900 hover:bg-surface-800 focus-visible:ring-primary-500 mb-6 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border px-4 py-3 focus-visible:ring-2"
  >
    <span class="flex items-center gap-2 font-semibold">
      <UIcon name="i-mdi-account-group-outline" class="text-primary-400 size-5" />
      {{ $t('common.traders') }}
    </span>
    <span class="text-surface-300 text-sm tabular-nums">
      {{ $t('page.traders.summary', summary) }}
    </span>
    <span
      class="text-primary-400 light:text-primary-800 ms-auto flex items-center gap-1 text-sm font-medium"
    >
      {{ $t('page.traders.manage') }}
      <UIcon name="i-mdi-arrow-right" class="size-4 rtl:rotate-180" />
    </span>
  </NuxtLink>
</template>
<script setup lang="ts">
  import { summarizeTraders } from '@/features/traders/traderPlan';
  import { useTraderRoster } from '@/features/traders/useTraderRoster';
  import { useTarkovStore } from '@/stores/useTarkov';
  const { roster } = useTraderRoster();
  const tarkov = useTarkovStore();
  const summary = computed(() => summarizeTraders(roster.value, tarkov.getTraderLevel));
</script>
