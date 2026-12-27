<template>
  <NuxtLink
    v-if="roster.length"
    to="/traders"
    class="hover:bg-state-hover focus-visible:ring-primary-400 flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-4 py-2 text-sm transition-colors focus-visible:ring-2"
  >
    <span class="flex items-center gap-2 font-semibold">
      <UIcon name="i-mdi-account-group-outline" class="text-primary-400 size-5" />
      {{ $t('common.traders') }}
    </span>
    <span class="text-surface-300 tabular-nums max-sm:order-last max-sm:w-full max-sm:text-xs">
      {{ $t('page.traders.summary', summary) }}
    </span>
    <span
      class="text-primary-400 light:text-primary-800 ms-auto flex items-center gap-1 font-medium"
    >
      <span class="max-sm:sr-only">{{ $t('page.traders.manage') }}</span>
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
