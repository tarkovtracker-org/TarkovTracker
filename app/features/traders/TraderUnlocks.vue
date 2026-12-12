<template>
  <section class="border-line bg-surface-900 space-y-3 rounded-lg border p-4">
    <div>
      <h2 class="text-surface-100 text-base font-semibold">
        {{ $t('page.traders.unlocks.title') }}
      </h2>
      <p class="text-surface-300 mt-1 text-sm">
        {{ $t('page.traders.unlocks.description') }}
      </p>
    </div>
    <div v-if="ready" class="flex flex-wrap gap-3">
      <label class="text-surface-300 grid gap-1 text-sm">
        {{ $t('page.traders.unlocks.tier_filter') }}
        <select
          v-model="tierSelection"
          class="border-line bg-surface-800 text-surface-100 min-h-10 rounded-md border px-2"
        >
          <option value="">{{ $t('common.all') }}</option>
          <option v-for="level in tiers" :key="level" :value="String(level)">
            {{ $t('page.dashboard.traders.loyalty_short', { level }) }}
          </option>
        </select>
      </label>
      <label class="text-surface-300 grid gap-1 text-sm">
        {{ $t('page.traders.unlocks.type_filter') }}
        <select
          v-model="kind"
          class="border-line bg-surface-800 text-surface-100 min-h-10 rounded-md border px-2"
        >
          <option v-for="option in kinds" :key="option.value" :value="option.value">
            {{ $t(option.label) }}
          </option>
        </select>
      </label>
    </div>
    <p v-if="incomplete" class="text-warning-400 text-sm">
      {{ $t('page.traders.unlocks.incomplete') }}
    </p>
    <p v-if="!ready" class="text-surface-300 text-sm" role="status">
      {{ $t(unavailable ? 'page.traders.unlocks.unavailable' : 'page.traders.unlocks.loading') }}
    </p>
    <p v-else-if="showEmpty" class="text-surface-300 text-sm" role="status">
      {{ $t(emptyMessage) }}
    </p>
    <p v-if="rewardsPending" class="text-surface-300 text-sm" role="status">
      {{ $t('page.traders.unlocks.rewards_loading') }}
    </p>
    <div v-if="groups.length" class="grid items-start gap-3 sm:grid-cols-2">
      <TraderUnlockGroupCard
        v-for="group in groups"
        :key="`${group.type}:${group.method}:${group.value}`"
        :title="groupLabel(group)"
        :entries="group.entries"
      />
    </div>
  </section>
</template>
<script setup lang="ts">
  import { formatComparison, formatReputation } from '@/features/tasks/requirement-format';
  import TraderUnlockGroupCard from '@/features/traders/TraderUnlockGroupCard.vue';
  import {
    collectTraderUnlocks,
    filterTraderUnlocks,
    isLoyaltyTier,
    unlockGroupTier,
    type TraderUnlockFilter,
  } from '@/features/traders/traderUnlocks';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { useProgressStore } from '@/stores/useProgress';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { isTaskRelevant } from '@/utils/taskStatus';
  import type { Task, Trader } from '@/types/tarkov';
  const props = defineProps<{ trader: Trader }>();
  const route = useRoute();
  const router = useRouter();
  const { t } = useI18n();
  const metadata = useMetadataStore();
  const progress = useProgressStore();
  const tarkov = useTarkovStore();
  const unavailable = computed(
    () => !!(metadata.initializationFailed || metadata.error || metadata.hideoutError)
  );
  const currentMode = computed(() => tarkov.getCurrentGameMode());
  const currentCatalog = computed(
    () =>
      metadata.currentGameMode === currentMode.value &&
      metadata.tasksCoreGameMode === currentMode.value
  );
  const refreshing = computed(
    () => metadata.loading || metadata.tasksCoreRefreshing || metadata.hideoutLoading
  );
  const ready = computed(
    () => currentCatalog.value && metadata.hasInitialized && !refreshing.value && !unavailable.value
  );
  const rewardsReady = computed(
    () => metadata.tasksRewardsHydrated && metadata.tasksRewardsGameMode === currentMode.value
  );
  const kinds = [
    { value: 'all', label: 'common.all' },
    { value: 'task', label: 'common.tasks' },
    { value: 'hideout', label: 'common.hideout' },
    { value: 'purchase', label: 'page.traders.unlocks.purchase' },
  ] as const;
  const kind = ref<TraderUnlockFilter>('all');
  const rewardsPending = computed(
    () => ready.value && !rewardsReady.value && (kind.value === 'purchase' || kind.value === 'all')
  );
  const tier = computed(() => {
    const value = route.query.tier;
    if (typeof value !== 'string' || !/^\d+$/.test(value)) return undefined;
    const parsed = Number(value);
    return isLoyaltyTier(parsed) ? parsed : undefined;
  });
  const tierSelection = computed({
    get: () => (tier.value === undefined ? '' : String(tier.value)),
    set: (value: string) => {
      const { tier: _tier, ...query } = route.query;
      void router.replace({ query: value ? { ...query, tier: value } : query });
    },
  });
  const isTaskApplicable = (task: Task) =>
    isTaskRelevant(task, {
      faction: tarkov.getPMCFaction(),
      gameEditionValue: tarkov.getGameEdition(),
      editions: metadata.editions,
      prestigeLevel: tarkov.getPrestigeLevel(),
      prestigeTaskMap: metadata.prestigeTaskMap,
    });
  const canEarnPurchase = (task: Task) =>
    !tarkov.isTaskComplete(task.id) &&
    !tarkov.isTaskFailed(task.id) &&
    progress.invalidTasks[task.id]?.self !== true &&
    isTaskApplicable(task);
  const canStartTask = (task: Task) => !tarkov.isTaskActive(task.id) && canEarnPurchase(task);
  const result = computed(() => {
    let incomplete = false;
    const groups = ready.value
      ? collectTraderUnlocks({
          onUnknownRequirement: () => {
            incomplete = true;
          },
          traderId: props.trader.id,
          standing: {
            level: tarkov.getTraderLevel(props.trader.id),
            reputation: tarkov.getTraderReputation(props.trader.id),
          },
          tasks: metadata.tasks,
          stations: metadata.hideoutStations,
          canStartTask,
          canEarnPurchase: rewardsReady.value ? canEarnPurchase : undefined,
          isUpgradeComplete: (station, level) =>
            level.level <= (progress.hideoutLevels[station.id]?.self ?? 0),
        })
      : [];
    return { groups, incomplete };
  });
  const tiers = computed(() => {
    const values = [
      ...Array.from(props.trader.levels ?? [], ({ level }) => level),
      ...result.value.groups.map(unlockGroupTier),
      tier.value,
    ];
    const validTiers = values.filter(
      (value): value is number => value !== undefined && isLoyaltyTier(value)
    );
    return [...new Set(validTiers)].sort((a, b) => a - b);
  });
  const groups = computed(() => filterTraderUnlocks(result.value.groups, tier.value, kind.value));
  const incomplete = computed(() => result.value.incomplete);
  const showEmpty = computed(
    () => !groups.value.length && !rewardsPending.value && !incomplete.value
  );
  const emptyMessage = computed(() =>
    tierSelection.value || kind.value !== 'all'
      ? 'page.traders.unlocks.no_matches'
      : 'page.traders.unlocks.empty'
  );
  type Group = ReturnType<typeof collectTraderUnlocks>[number];
  const groupLabel = (group: Group) => {
    if (group.type === 'purchase') {
      return t('page.traders.unlocks.purchase_tier', { level: group.value });
    }
    const reputation = group.type === 'reputation';
    return t(reputation ? 'page.traders.unlocks.reputation' : 'page.traders.unlocks.loyalty', {
      requirement: formatComparison(
        t,
        group.method,
        reputation ? formatReputation(group.value) : group.value
      ),
    });
  };
</script>
