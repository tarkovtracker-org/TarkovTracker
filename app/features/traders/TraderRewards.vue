<template>
  <section class="border-line bg-surface-900 rounded-lg border p-4 sm:p-5">
    <h2 class="text-surface-100 text-base font-semibold">
      {{ $t('page.traders.recommendations') }}
    </h2>
    <p class="text-surface-300 mt-1 mb-3 text-sm">
      {{ $t('page.traders.recommendations_hint', { trader: trader.name }) }}
    </p>
    <p v-if="!metadataStore.tasksRewardsHydrated" class="text-surface-400 text-sm">
      {{ $t('page.traders.loading') }}
    </p>
    <p v-else-if="!rewards.length" class="text-surface-400 text-sm">
      {{ $t('page.traders.empty') }}
    </p>
    <ul v-else class="divide-line-subtle divide-y">
      <li v-for="{ task, change } in rewards" :key="task.id">
        <NuxtLink
          :to="{ path: '/tasks', query: { task: task.id } }"
          class="hover:bg-state-hover focus-visible:ring-primary-500 flex min-h-12 items-center justify-between gap-3 rounded-md px-2 py-2 focus-visible:ring-2"
        >
          <span class="grid gap-0.5">
            <span class="text-surface-100 text-sm font-medium">{{ task.name }}</span>
            <span class="text-surface-400 text-xs">{{ task.trader?.name }}</span>
          </span>
          <span
            class="text-success-400 light:text-success-800 shrink-0 text-sm font-semibold tabular-nums"
          >
            +{{ change.toFixed(2) }}
          </span>
        </NuxtLink>
      </li>
    </ul>
  </section>
</template>
<script setup lang="ts">
  import { useUpNextTaskSets } from '@/composables/useDashboardUpNext';
  import { reputationTasks } from '@/features/traders/traderPlan';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { useProgressStore } from '@/stores/useProgress';
  import { useTarkovStore } from '@/stores/useTarkov';
  import type { Trader } from '@/types/tarkov';
  const props = defineProps<{ trader: Trader }>();
  const tarkovStore = useTarkovStore();
  const metadataStore = useMetadataStore();
  const preferencesStore = usePreferencesStore();
  const progressStore = useProgressStore();
  const { available } = useUpNextTaskSets({
    metadataStore,
    preferencesStore,
    progressStore,
    tarkovStore,
  });
  const rewards = computed(() =>
    reputationTasks(available.value, props.trader.id, preferencesStore.getHiddenTaskIds)
  );
</script>
