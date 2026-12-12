<template>
  <section class="border-line bg-surface-900 rounded-lg border p-4 sm:p-5">
    <h2 class="text-surface-100 text-base font-semibold">
      {{ $t('page.traders.recommendations') }}
    </h2>
    <p class="text-surface-300 mt-1 mb-3 text-sm">
      {{ $t('page.traders.recommendations_hint', { trader: trader.name }) }}
    </p>
    <p v-if="targetLevel !== undefined" class="text-surface-100 mb-3 text-sm font-medium">
      {{
        remaining > 0
          ? $t('page.traders.reputation_remaining', {
              level: targetLevel,
              value: remainingLabel,
            })
          : $t('page.traders.reputation_met', { level: targetLevel })
      }}
    </p>
    <TraderNextStep :trader-id="trader.id">
      <p v-if="ready && !rewards.length" class="text-surface-400 text-sm">
        {{ $t('page.traders.empty') }}
      </p>
    </TraderNextStep>
    <TraderRewardStatus v-if="!ready" />
    <ul v-else-if="rewards.length" class="divide-line-subtle divide-y">
      <li v-for="reward in visibleRewards" :key="reward.task.id">
        <TraderRewardLink :reward="reward" />
      </li>
    </ul>
    <UButton
      v-if="ready && rewards.length > previewCount"
      class="mt-2"
      variant="ghost"
      color="neutral"
      size="sm"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      {{
        expanded
          ? $t('page.tasks.requirements.show_less')
          : $t('page.traders.reputation_show_more', { count: rewards.length - previewCount })
      }}
    </UButton>
  </section>
</template>
<script setup lang="ts">
  import { useUpNextTaskSets } from '@/composables/useDashboardUpNext';
  import { traderReputationMinimum } from '@/features/dashboard/traderStanding';
  import { formatStandingGap, reputationTasks } from '@/features/traders/traderPlan';
  import { useTraderRewardsReady } from '@/features/traders/useTraderRewardsReady';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { useProgressStore } from '@/stores/useProgress';
  import { useTarkovStore } from '@/stores/useTarkov';
  import type { Trader } from '@/types/tarkov';
  const props = defineProps<{ trader: Trader; targetLevel?: number }>();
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
  const ready = useTraderRewardsReady();
  const previewCount = 4;
  const expanded = ref(false);
  watch(
    () => props.trader.id,
    () => {
      expanded.value = false;
    }
  );
  const remaining = computed(() => {
    if (props.targetLevel === undefined) return 0;
    const target = traderReputationMinimum(props.trader, props.targetLevel);
    const current = tarkovStore.getTraderReputation(props.trader.id);
    return Math.max(0, target - current);
  });
  const remainingLabel = computed(() => formatStandingGap(remaining.value));
  const rewards = computed(() =>
    reputationTasks(
      available.value,
      props.trader.id,
      preferencesStore.getHiddenTaskIds,
      remaining.value
    )
  );
  const visibleRewards = computed(() =>
    expanded.value ? rewards.value : rewards.value.slice(0, previewCount)
  );
</script>
