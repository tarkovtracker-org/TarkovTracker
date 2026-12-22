<script setup lang="ts">
  import { useTaskBlockerText } from '@/composables/useTaskBlockerText';
  import { buildLightkeeperPaths } from '@/features/tasks/lightkeeperPathModel';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { useProgressStore } from '@/stores/useProgress';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { getTaskStatusFromFlags } from '@/utils/taskStatus';
  const { t } = useI18n({ useScope: 'global' });
  const metadata = useMetadataStore();
  const progress = useProgressStore();
  const tarkov = useTarkovStore();
  const blockerText = useTaskBlockerText();
  const paths = computed(() => {
    const mode = tarkov.getCurrentGameMode();
    if (metadata.tasksCoreGameMode !== mode) return [];
    const trader = metadata.traders.find((entry) => entry.normalizedName === 'lightkeeper');
    return buildLightkeeperPaths(
      metadata.tasks,
      mode,
      {
        faction: tarkov.getPMCFaction(),
        gameEditionValue: tarkov.getGameEdition(),
        editions: metadata.editions,
        prestigeLevel: tarkov.getPrestigeLevel(),
        prestigeTaskMap: metadata.prestigeTaskMap,
      },
      metadata.tasksRewardsHydrated ? trader?.id : undefined
    );
  });
  const routeLabel = (reward: boolean) =>
    reward
      ? t('page.tasks.graph.lightkeeper_reward')
      : t('page.tasks.graph.lightkeeper_configured');
  const availabilityText = (id: string) => {
    const evaluation = progress.taskEvaluations[id]?.self;
    if (!evaluation) return t('common.unknown');
    if (evaluation.available) return t('common.available');
    return evaluation.blockers.map(blockerText).join(' ') || t('common.unknown');
  };
  const traderLabel = (name?: string) => (name ? ` · ${name}` : '');
  const details = (id: string) => {
    const status = getTaskStatusFromFlags(tarkov.getCurrentProgressData().taskCompletions?.[id]);
    return status === 'incomplete' ? availabilityText(id) : t(`common.${status}`);
  };
</script>
<template>
  <section class="space-y-3" aria-labelledby="lightkeeper-title">
    <h2 id="lightkeeper-title" class="text-lg font-semibold">
      {{ t('page.tasks.graph.lightkeeper_path') }}
    </h2>
    <p class="text-surface-300 text-sm">{{ t('page.tasks.graph.lightkeeper_intro') }}</p>
    <p v-if="!paths.length">{{ t('page.tasks.graph.lightkeeper_missing') }}</p>
    <p v-if="paths.length > 1">{{ t('page.tasks.graph.kappa_any_one') }}</p>
    <div v-for="path in paths" :key="path.goal" class="space-y-2">
      <p v-if="!path.tasks.length">{{ t('page.tasks.graph.lightkeeper_missing') }}</p>
      <template v-else>
        <h3 class="font-semibold">{{ routeLabel(path.reward) }}</h3>
        <p v-if="path.incomplete" class="text-warning-400 text-sm">
          {{ t('page.tasks.graph.kappa_incomplete_data') }}
        </p>
        <ol class="list-decimal space-y-2 ps-6">
          <li v-for="task in path.tasks" :key="task.id">
            <NuxtLink
              class="text-primary-300 underline"
              :to="{ path: '/tasks', query: { task: task.id } }"
            >
              {{ task.name || task.id }}
            </NuxtLink>
            <span class="text-surface-400 text-sm">{{ traderLabel(task.trader?.name) }}</span>
            <p class="text-surface-300 text-sm">{{ details(task.id) }}</p>
          </li>
        </ol>
      </template>
    </div>
  </section>
</template>
