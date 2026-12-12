<template>
  <TraderNextStep v-if="!trader.unlock" :trader-id="trader.id" />
  <div class="grid items-start gap-4" :class="{ 'xl:grid-cols-2': showRewards }">
    <section class="border-line bg-surface-900 space-y-4 rounded-lg border p-4 sm:p-5">
      <div class="flex min-w-0 items-center gap-3">
        <NuxtImg
          v-if="trader.imageLink"
          :src="trader.imageLink"
          width="56"
          height="56"
          sizes="56px"
          alt=""
          class="size-14 rounded-lg object-cover"
        />
        <div>
          <h2 class="text-surface-50 text-xl font-bold">
            {{ trader.name }}
          </h2>
          <NuxtLink
            class="text-primary-400 light:text-primary-800 inline-flex items-center gap-1 text-sm hover:underline"
            :to="taskLink"
          >
            {{
              $t('page.traders.tasks_done', {
                done: trader.completedTasks,
                total: trader.totalTasks,
              })
            }}
            <UIcon name="i-mdi-arrow-right" aria-hidden="true" />
          </NuxtLink>
        </div>
      </div>
      <DashboardTraderEditor v-if="editable" :key="trader.id" :trader="trader" />
      <h3 v-if="tiers.length" class="border-line-subtle border-t pt-4 text-sm font-semibold">
        {{ $t('page.traders.preview_tiers') }}
      </h3>
      <TraderTierPicker
        v-if="tiers.length"
        :tiers="tiers"
        :level="level"
        :selected="tier?.level"
        @preview="preview = $event"
      />
      <TraderRequirements v-if="tier" :trader="trader" :tier="tier" :current-level="level" />
      <p v-if="atMaximum" class="text-success-400 flex items-center gap-2 font-medium">
        <UIcon name="i-mdi-check-circle-outline" />
        {{ $t('page.traders.maximum') }}
      </p>
      <div
        class="border-line-subtle flex flex-wrap items-center justify-between gap-2 border-t pt-3"
      >
        <NuxtLink
          v-if="tier"
          class="text-primary-400 light:text-primary-800 flex items-center gap-1 text-sm font-semibold hover:underline"
          :to="{ path: '/traders/unlocks', query: { trader: trader.id, tier: String(tier.level) } }"
        >
          {{ $t('page.traders.see_unlocks', { level: tier.level }) }}
          <UIcon name="i-mdi-arrow-right" aria-hidden="true" />
        </NuxtLink>
        <UButton variant="link" class="px-0" trailing-icon="i-mdi-arrow-right" :to="taskLink">
          {{ $t('page.dashboard.traders.view_tasks', { name: trader.name }) }}
        </UButton>
      </div>
    </section>
    <TraderRewards v-if="showRewards" :trader="trader" :target-level="targetLevel" />
  </div>
</template>
<script setup lang="ts">
  import { hasTraderLoyalty, hasTraderReputation } from '@/features/dashboard/traderStanding';
  import { nextTier } from '@/features/traders/traderPlan';
  import { useTraderTaskFilters } from '@/features/traders/useTraderTaskFilters';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { TASK_ROUTE_PATHS } from '@/utils/taskRouteView';
  import type { TraderUnlockRequirement } from '@/features/dashboard/traderLockStatus';
  import type { Trader } from '@/types/tarkov';
  const props = defineProps<{
    trader: Trader & {
      completedTasks: number;
      totalTasks: number;
      unlock: TraderUnlockRequirement | null;
    };
  }>();
  const tarkovStore = useTarkovStore();
  const taskFilters = useTraderTaskFilters();
  const taskLink = computed(() => ({
    path: TASK_ROUTE_PATHS.traders,
    query: { trader: props.trader.id, ...taskFilters.value },
  }));
  const loyalty = computed(() => !props.trader.unlock && hasTraderLoyalty(props.trader));
  const reputation = computed(() => hasTraderReputation(props.trader));
  const editable = computed(() => !props.trader.unlock && (loyalty.value || reputation.value));
  const showRewards = computed(() => reputation.value && !props.trader.unlock);
  const tiers = computed(() =>
    loyalty.value ? (props.trader.levels ?? []).toSorted((a, b) => a.level - b.level) : []
  );
  const preview = ref<number>();
  const level = computed(() => tarkovStore.getTraderLevel(props.trader.id));
  watch(level, () => {
    preview.value = undefined;
  });
  const tier = computed(() => {
    if (!loyalty.value) return undefined;
    return (
      tiers.value.find((step) => step.level === preview.value) ??
      nextTier(props.trader, level.value)
    );
  });
  const atMaximum = computed(() => tiers.value.length > 0 && !tier.value);
  const targetLevel = computed(() =>
    tier.value && tier.value.level > level.value ? tier.value.level : undefined
  );
</script>
