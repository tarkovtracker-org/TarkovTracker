<script setup lang="ts">
  import KappaCollectorGates from '@/features/tasks/KappaCollectorGates.vue';
  import { buildKappaPath } from '@/features/tasks/kappaPathModel';
  import KappaPathPools from '@/features/tasks/KappaPathPools.vue';
  import KappaPathSections from '@/features/tasks/KappaPathSections.vue';
  import {
    genericProgressionLabel,
    poolContributorGroups,
    poolProgressLabel,
    poolRequirementLabel,
  } from '@/features/tasks/task-pool';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { isTaskComplete, isTaskRelevant } from '@/utils/taskStatus';
  import type { KappaPoolGate } from '@/features/tasks/kappaPathModel';
  import type { PoolTaskContext } from '@/features/tasks/task-pool';
  const { t } = useI18n({ useScope: 'global' });
  const metadata = useMetadataStore();
  const tarkov = useTarkovStore();
  const progress = computed(() => tarkov.getCurrentProgressData());
  const completion = (id: string) => progress.value.taskCompletions?.[id];
  const complete = (id: string) => isTaskComplete(completion(id));
  const eligibility = computed(() => ({
    faction: progress.value.pmcFaction ?? 'USEC',
    gameEditionValue: tarkov.getGameEdition(),
    editions: metadata.editions,
    prestigeLevel: tarkov.getPrestigeLevel(),
    prestigeTaskMap: metadata.prestigeTaskMap,
  }));
  const path = computed(() =>
    buildKappaPath(metadata.tasks, complete, (task) => isTaskRelevant(task, eligibility.value))
  );
  const traderNames = computed(
    () => new Map(metadata.traders.map((trader) => [trader.id, trader.name]))
  );
  const contributorContext: PoolTaskContext = {
    currentTaskId: '',
    taskById: (id) => metadata.getTaskById(id),
    completion,
    available: () => false,
    unavailable: () => false,
  };
  const gateLabel = (gate: KappaPoolGate) => {
    if (!gate.pool && !gate.verified) return genericProgressionLabel(t);
    const trader = traderNames.value.get(gate.pool?.traderId ?? '');
    return poolRequirementLabel(t, gate.pool, trader, gate.compareMethod, gate.required);
  };
  const poolLevel = (gate: KappaPoolGate) => gate.loyaltyLevel ?? 5;
  const poolTraderName = (gate: KappaPoolGate) => traderNames.value.get(gate.traderId ?? '') ?? '';
  const gateOrder = (a: KappaPoolGate, b: KappaPoolGate) =>
    poolLevel(a) - poolLevel(b) ||
    poolTraderName(a).localeCompare(poolTraderName(b)) ||
    a.required - b.required;
  const pools = computed(() =>
    path.value.pools.toSorted(gateOrder).map((gate) => ({
      ...gate,
      label: gateLabel(gate),
      progressLabel: poolProgressLabel(t, gate.current, gate.required, gate.compareMethod),
      targetNames: gate.targetTasks.map((task) => task.name || task.id).join(', '),
      groups:
        gate.verified && gate.contributors
          ? poolContributorGroups(gate.contributors, contributorContext)
          : [],
    }))
  );
  const hasSections = computed(() => path.value.sections.length > 0);
  const hasPools = computed(() => pools.value.length > 0);
  const hasAlternatives = computed(
    () => path.value.hasAlternativePrerequisites || path.value.unlistedPrerequisiteIds.length > 0
  );
  const pathNotice = computed(() => {
    if (!path.value.collector && !hasSections.value) return 'kappa_catalog_missing';
    if (!path.value.collector) return 'kappa_collector_missing';
    if (hasAlternatives.value) return 'kappa_incomplete_data';
    return '';
  });
  const routeLinks = computed(() =>
    [
      hasSections.value && {
        href: '#kappa-groups-title',
        label: t('page.tasks.graph.kappa_groups_title'),
        icon: '',
      },
      hasPools.value && {
        href: '#kappa-pool-title',
        label: t('page.tasks.graph.kappa_pool_short'),
        icon: 'i-mdi-plus',
      },
      path.value.collector && {
        href: '#kappa-collector',
        label: path.value.collector.name || t('page.tasks.graph.kappa_goal'),
        icon: 'i-mdi-arrow-right',
      },
    ].filter((link) => link !== false && link !== undefined)
  );
</script>
<template>
  <section class="space-y-5" aria-labelledby="kappa-path-title">
    <header class="space-y-1">
      <h2 id="kappa-path-title" class="text-surface-100 text-xl font-semibold">
        {{ t('page.tasks.graph.kappa_path') }}
      </h2>
      <p class="text-surface-300 max-w-3xl text-sm">
        {{ t('page.tasks.graph.kappa_intro') }}
      </p>
    </header>
    <nav
      v-if="routeLinks.length"
      :aria-label="t('page.tasks.graph.kappa_path')"
      class="flex flex-wrap items-center gap-2"
    >
      <span v-for="(link, index) in routeLinks" :key="link.href" class="flex items-center gap-2">
        <UIcon
          v-if="index && link.icon"
          :name="link.icon"
          class="text-surface-400 size-4"
          aria-hidden="true"
        />
        <a :href="link.href" class="text-primary-300 underline">{{ link.label }}</a>
      </span>
    </nav>
    <KappaCollectorGates
      v-if="path.collector"
      id="kappa-collector"
      :task="path.collector"
      :complete="path.collectorComplete"
    />
    <p v-if="pathNotice" class="text-warning-400 text-sm">
      {{ t(`page.tasks.graph.${pathNotice}`) }}
    </p>
    <KappaPathPools v-if="hasPools" :pools="pools" />
    <KappaPathSections v-if="hasSections" :sections="path.sections" />
  </section>
</template>
