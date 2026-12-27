<template>
  <NuxtLink
    :to="{ path: '/tasks/maps', query: { map: item.mapId, recommendation: item.mode } }"
    class="border-line-subtle bg-surface-800/40 hover:border-primary-500/40 hover:bg-surface-800/80 focus-visible:ring-primary-400 flex h-full flex-col gap-2 rounded-lg border p-3 transition-colors focus-visible:ring-2 focus-visible:outline-none"
    :data-testid="`recommended-map-${item.mapId}`"
  >
    <div class="flex min-w-0 items-center gap-2">
      <span
        class="bg-primary-500/15 text-primary-300 light:text-primary-800 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums"
      >
        {{ rank }}
      </span>
      <span class="text-surface-100 light:text-surface-50 truncate font-semibold">
        {{ item.mapName }}
      </span>
    </div>
    <div class="text-xs tabular-nums" data-testid="recommended-map-summary">
      <p class="text-surface-200 font-medium">{{ summary.main }}</p>
      <p v-if="summary.detail" class="text-surface-400 mt-0.5">{{ summary.detail }}</p>
    </div>
    <div v-if="badges.length > 0" class="mt-auto flex flex-wrap gap-1.5 pt-1">
      <span
        v-for="badge in badges"
        :key="badge.key"
        class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
        :class="badge.tone"
      >
        <UIcon :name="badge.icon" class="h-3.5 w-3.5" aria-hidden="true" />
        {{ badge.label }}
      </span>
    </div>
  </NuxtLink>
</template>
<script setup lang="ts">
  import english from '@/locales/en.json';
  import type { MapHighlightKey, RecommendedMapItem } from '@/utils/mapRecommender';
  const props = defineProps<{
    item: RecommendedMapItem;
    rank: number;
  }>();
  const HIGHLIGHT_ICONS: Record<MapHighlightKey, string> = {
    'trader-unlock': 'i-mdi-lock-open-variant',
    pinned: 'i-mdi-pin',
    lightkeeper: 'i-mdi-lighthouse',
    kappa: 'i-mdi-trophy',
  };
  const HIGHLIGHT_TONES: Record<MapHighlightKey, string> = {
    'trader-unlock': 'bg-primary-500/15 text-primary-300 light:text-primary-800',
    pinned: 'bg-warning-500/15 text-warning-300 light:text-warning-800',
    lightkeeper: 'bg-lightkeeper/15 text-lightkeeper-400 light:text-lightkeeper-700',
    kappa: 'bg-kappa/15 text-kappa-400 light:text-kappa-700',
  };
  const defaults = english.recommended_maps;
  const { t, rt } = useI18n({ useScope: 'global' });
  const BADGE_KEYS = {
    'trader-unlock': 'badge_trader_unlock',
    pinned: 'badge_pinned',
    lightkeeper: 'badge_lightkeeper',
    kappa: 'badge_kappa',
  } as const;
  // Nuxt precompiles English messages. Resolve them before passing a string fallback to t().
  const countLabel = (
    key: 'tasks_to_do' | 'objectives_left' | 'shared_tasks' | 'single_player_tasks',
    count: number
  ) => t(`recommended_maps.${key}`, count, { default: rt(defaults[key], count) });
  const soloSummary = () => {
    const { taskCount, objectiveCount } = props.item.breakdown;
    return {
      main: countLabel('tasks_to_do', taskCount),
      detail: countLabel('objectives_left', objectiveCount),
    };
  };
  const separateTasksDetail = () => {
    const values = { players: props.item.breakdown.activeMemberCount };
    return t('recommended_maps.separate_tasks', values, rt(defaults.separate_tasks, values));
  };
  // Objective totals count each player's copy, so squad cards talk about tasks only.
  const squadSummary = () => {
    const { sharedTaskCount, taskCount } = props.item.breakdown;
    if (sharedTaskCount === 0) {
      return { main: countLabel('tasks_to_do', taskCount), detail: separateTasksDetail() };
    }
    const remaining = taskCount - sharedTaskCount;
    return {
      main: countLabel('shared_tasks', sharedTaskCount),
      detail: remaining > 0 ? countLabel('single_player_tasks', remaining) : '',
    };
  };
  const summary = computed(() => {
    const isSquad = props.item.mode === 'squad' && props.item.breakdown.activeMemberCount > 1;
    return isSquad ? squadSummary() : soloSummary();
  });
  const badges = computed(() =>
    props.item.highlights.slice(0, 3).map((key) => ({
      key,
      icon: HIGHLIGHT_ICONS[key],
      tone: HIGHLIGHT_TONES[key],
      label: t(`recommended_maps.${BADGE_KEYS[key]}`, rt(defaults[BADGE_KEYS[key]])),
    }))
  );
</script>
