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
      <DashboardTraderEditor v-if="editing && editable" :trader="trader" />
      <template v-if="tier">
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
              row.met
                ? $t('page.traders.met')
                : $t('page.traders.remaining', { value: row.remaining })
            }}
          </div>
        </div>
        <p v-if="tier.requiredCommerce > 0" class="text-warning-400 text-sm">
          {{ $t('page.traders.commerce', { value: tier.requiredCommerce }) }}
        </p>
      </template>
      <template v-else-if="!trader.unlock">
        <p
          v-if="loyalty && trader.levels?.length"
          class="text-success-400 flex items-center gap-2 font-medium"
        >
          <UIcon name="i-mdi-check-circle-outline" />
          {{ $t('page.traders.maximum') }}
        </p>
        <p v-if="reputation" class="text-surface-200 text-sm">
          {{
            $t(loyalty ? 'page.dashboard.traders.reputation' : 'page.dashboard.traders.scav_karma')
          }}
          · {{ rep.toFixed(2) }}
        </p>
      </template>
      <UButton
        variant="link"
        class="px-0"
        trailing-icon="i-mdi-arrow-right"
        :to="{
          path: '/traders/tasks',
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
    <section
      v-if="reputation && !trader.unlock"
      class="border-line bg-surface-900 rounded-lg border p-4 sm:p-5"
    >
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
  </div>
</template>
<script setup lang="ts">
  import { useUpNextTaskSets } from '@/composables/useDashboardUpNext';
  import {
    hasTraderLoyalty,
    hasTraderReputation,
    traderReputationMinimum,
  } from '@/features/dashboard/traderStanding';
  import { nextTier, reputationTasks } from '@/features/traders/traderPlan';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { useProgressStore } from '@/stores/useProgress';
  import { useTarkovStore } from '@/stores/useTarkov';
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
  const metadataStore = useMetadataStore();
  const preferencesStore = usePreferencesStore();
  const progressStore = useProgressStore();
  const { available } = useUpNextTaskSets({
    metadataStore,
    preferencesStore,
    progressStore,
    tarkovStore,
  });
  const editing = ref(false);
  const loyalty = computed(() => !props.trader.unlock && hasTraderLoyalty(props.trader));
  const reputation = computed(() => hasTraderReputation(props.trader));
  const editable = computed(() => !props.trader.unlock && (loyalty.value || reputation.value));
  const level = computed(() => tarkovStore.getTraderLevel(props.trader.id));
  const rep = computed(() => tarkovStore.getTraderReputation(props.trader.id));
  const tier = computed(() => (loyalty.value ? nextTier(props.trader, level.value) : undefined));
  const rewards = computed(() =>
    reputationTasks(available.value, props.trader.id, preferencesStore.getHiddenTaskIds)
  );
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
  const requirements = computed(() =>
    tier.value
      ? [
          requirement(
            'page.traders.level',
            tarkovStore.playerLevel(),
            tier.value.requiredPlayerLevel,
            0
          ),
          requirement(
            'page.dashboard.traders.reputation',
            rep.value,
            traderReputationMinimum(props.trader, tier.value.level),
            2
          ),
        ]
      : []
  );
</script>
