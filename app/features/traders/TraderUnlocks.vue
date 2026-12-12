<template>
  <section class="border-line bg-surface-900 space-y-3 rounded-lg border p-4">
    <div>
      <h2 class="text-surface-100 text-base font-semibold">
        {{ $t('page.traders.unlocks.title') }}
      </h2>
      <p v-if="groups.length" class="text-surface-300 mt-1 text-sm">
        {{ $t('page.traders.unlocks.description') }}
      </p>
    </div>
    <p v-if="incomplete" class="text-warning-400 text-sm">
      {{ $t('page.traders.unlocks.incomplete') }}
    </p>
    <p v-if="!ready" class="text-surface-300 text-sm">
      {{ $t(unavailable ? 'page.traders.unlocks.unavailable' : 'page.traders.unlocks.loading') }}
    </p>
    <p v-else-if="!groups.length && !incomplete" class="text-surface-300 text-sm">
      {{ $t('page.traders.unlocks.empty') }}
    </p>
    <div v-else class="grid gap-3 sm:grid-cols-2">
      <div
        v-for="group in groups"
        :key="`${group.type}:${group.method}:${group.value}`"
        class="border-line-subtle rounded-md border p-3"
      >
        <h3 class="text-surface-100 text-sm font-medium">{{ groupLabel(group) }}</h3>
        <ul class="mt-2 space-y-2 text-sm">
          <li v-for="entry in group.entries" :key="`${entry.kind}:${entry.id}`">
            <NuxtLink
              :to="entryRoute(entry)"
              class="text-primary-400 hover:text-primary-300 light:text-primary-800 hover:underline focus-visible:underline"
            >
              {{ entryLabel(entry) }}
            </NuxtLink>
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { formatComparison, formatReputation } from '@/features/tasks/requirement-format';
  import { collectTraderUnlocks, type TraderUnlockEntry } from '@/features/traders/traderUnlocks';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { useProgressStore } from '@/stores/useProgress';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { isTaskRelevant } from '@/utils/taskStatus';
  import type { Task, Trader } from '@/types/tarkov';
  const props = defineProps<{ trader: Trader }>();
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
  const isTaskApplicable = (task: Task) =>
    isTaskRelevant(task, {
      faction: tarkov.getPMCFaction(),
      gameEditionValue: tarkov.getGameEdition(),
      editions: metadata.editions,
      prestigeLevel: tarkov.getPrestigeLevel(),
      prestigeTaskMap: metadata.prestigeTaskMap,
    });
  const isTaskUnstarted = (task: Task) =>
    !tarkov.isTaskComplete(task.id) &&
    !tarkov.isTaskActive(task.id) &&
    !tarkov.isTaskFailed(task.id);
  const canStartTask = (task: Task) =>
    isTaskUnstarted(task) &&
    progress.invalidTasks[task.id]?.self !== true &&
    isTaskApplicable(task);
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
          isUpgradeComplete: (station, level) =>
            level.level <= (progress.hideoutLevels[station.id]?.self ?? 0),
        })
      : [];
    return { groups, incomplete };
  });
  const groups = computed(() => result.value.groups);
  const incomplete = computed(() => result.value.incomplete);
  type Group = ReturnType<typeof collectTraderUnlocks>[number];
  const groupLabel = (group: Group) => {
    const reputation = group.type === 'reputation';
    return t(reputation ? 'page.traders.unlocks.reputation' : 'page.traders.unlocks.loyalty', {
      requirement: formatComparison(
        t,
        group.method,
        reputation ? formatReputation(group.value) : group.value
      ),
    });
  };
  const entryRoute = (entry: TraderUnlockEntry) =>
    entry.kind === 'task'
      ? { path: '/tasks', query: { task: entry.id } }
      : { path: '/hideout', query: { station: entry.stationId, module: entry.id } };
  const entryLabel = (entry: TraderUnlockEntry) =>
    entry.kind === 'task'
      ? entry.name
      : t('page.traders.unlocks.hideout_upgrade', { station: entry.name, level: entry.level });
</script>
