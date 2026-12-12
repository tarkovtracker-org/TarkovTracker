<template>
  <div class="grid items-start gap-4 xl:grid-cols-2">
    <section class="border-line bg-surface-900 space-y-5 rounded-lg border p-4 sm:p-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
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
              <span v-if="loyalty" class="text-primary-400 light:text-primary-800 text-base">
                {{ $t('page.dashboard.traders.loyalty_short', { level }) }}
              </span>
            </h2>
            <p class="text-surface-300 text-sm">
              {{
                $t('page.traders.tasks_done', {
                  done: trader.completedTasks,
                  total: trader.totalTasks,
                })
              }}
            </p>
          </div>
        </div>
        <UButton
          v-if="editable"
          color="neutral"
          variant="outline"
          size="sm"
          icon="i-mdi-pencil-outline"
          :aria-expanded="editing"
          @click="editing = !editing"
        >
          {{ $t(editing ? 'page.traders.close' : 'page.traders.adjust') }}
        </UButton>
      </div>
      <DashboardTraderEditor v-if="showEditor" :trader="trader" />
      <TraderRequirements v-if="tier" :trader="trader" :tier="tier" />
      <template v-else-if="!trader.unlock">
        <p v-if="hasTiers" class="text-success-400 flex items-center gap-2 font-medium">
          <UIcon name="i-mdi-check-circle-outline" />
          {{ $t('page.traders.maximum') }}
        </p>
        <p v-if="reputation" class="text-surface-200 text-sm">
          {{ $t(reputationLabel) }}
          · {{ rep.toFixed(2) }}
        </p>
      </template>
      <UButton
        variant="link"
        class="px-0"
        trailing-icon="i-mdi-arrow-right"
        :to="{
          path: TASK_ROUTE_PATHS.traders,
          query: {
            trader: trader.id,
            status: 'available',
            sort: preferencesStore.getTaskSortMode,
            sortDir: preferencesStore.getTaskSortDirection,
          },
        }"
      >
        {{ $t('page.dashboard.traders.view_tasks', { name: trader.name }) }}
      </UButton>
    </section>
    <TraderRewards v-if="showRewards" :trader="trader" />
  </div>
</template>
<script setup lang="ts">
  import { hasTraderLoyalty, hasTraderReputation } from '@/features/dashboard/traderStanding';
  import { nextTier } from '@/features/traders/traderPlan';
  import { usePreferencesStore } from '@/stores/usePreferences';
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
  const preferencesStore = usePreferencesStore();
  const editing = ref(false);
  const loyalty = computed(() => !props.trader.unlock && hasTraderLoyalty(props.trader));
  const reputation = computed(() => hasTraderReputation(props.trader));
  const editable = computed(() => !props.trader.unlock && (loyalty.value || reputation.value));
  const showEditor = computed(() => editing.value && editable.value);
  const showRewards = computed(() => reputation.value && !props.trader.unlock);
  const hasTiers = computed(() => loyalty.value && props.trader.levels?.length);
  const reputationLabel = computed(() =>
    loyalty.value ? 'page.dashboard.traders.reputation' : 'page.dashboard.traders.scav_karma'
  );
  const level = computed(() => tarkovStore.getTraderLevel(props.trader.id));
  const rep = computed(() => tarkovStore.getTraderReputation(props.trader.id));
  const tier = computed(() => (loyalty.value ? nextTier(props.trader, level.value) : undefined));
</script>
