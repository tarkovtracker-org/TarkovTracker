<template>
  <NuxtLink
    :to="{ path: '/tasks/maps', query: { map: item.mapId, recommendation: item.mode } }"
    class="border-line-subtle bg-surface-800/40 hover:border-primary-500/40 hover:bg-surface-800/80 focus-visible:ring-primary-400 flex h-full flex-col gap-2 rounded-lg border p-3 transition-colors focus-visible:ring-2 focus-visible:outline-none"
    :data-testid="`recommended-map-${item.mapId}`"
  >
    <div class="flex items-start justify-between gap-2">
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
      <AppTooltip :text="scoreTooltip">
        <span
          class="text-surface-300 inline-flex shrink-0 items-center gap-1 text-xs tabular-nums"
          data-testid="recommended-map-score"
        >
          {{ scoreBadge }}
          <UIcon name="i-mdi-information-outline" class="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </AppTooltip>
    </div>
    <p class="text-surface-300 text-xs tabular-nums">
      {{ countsSummary }}
    </p>
    <p
      v-if="squadSummary"
      class="text-primary-300 light:text-primary-800 text-xs tabular-nums"
      data-testid="recommended-map-squad-summary"
    >
      {{ squadSummary }}
    </p>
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
  import AppTooltip from '@/components/ui/AppTooltip.vue';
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
  // Nuxt precompiles English messages. Resolve them before passing a string fallback to t().
  const scoreBadge = computed(() => {
    const values = { score: props.item.breakdown.totalScore };
    return t('recommended_maps.score_badge', values, rt(defaults.score_badge, values));
  });
  const BADGE_KEYS = {
    'trader-unlock': 'badge_trader_unlock',
    pinned: 'badge_pinned',
    lightkeeper: 'badge_lightkeeper',
    kappa: 'badge_kappa',
  } as const;
  const countsSummary = computed(() => {
    const { taskCount, objectiveCount } = props.item.breakdown;
    const tasks = t('recommended_maps.tasks_count', taskCount, {
      default: rt(defaults.tasks_count, taskCount),
    });
    const objectives = t('recommended_maps.objectives_count', objectiveCount, {
      default: rt(defaults.objectives_count, objectiveCount),
    });
    return `${tasks} · ${objectives}`;
  });
  const squadSummary = computed(() => {
    const { activeMemberCount, sharedTaskCount } = props.item.breakdown;
    if (props.item.mode !== 'squad' || activeMemberCount < 2) return '';
    const members = t('recommended_maps.members_count', activeMemberCount, {
      default: rt(defaults.members_count, activeMemberCount),
    });
    if (sharedTaskCount === 0) return members;
    const shared = t('recommended_maps.shared_tasks', sharedTaskCount, {
      default: rt(defaults.shared_tasks, sharedTaskCount),
    });
    return `${members} · ${shared}`;
  });
  const badges = computed(() =>
    props.item.highlights.slice(0, 3).map((key) => ({
      key,
      icon: HIGHLIGHT_ICONS[key],
      tone: HIGHLIGHT_TONES[key],
      label: t(`recommended_maps.${BADGE_KEYS[key]}`, rt(defaults[BADGE_KEYS[key]])),
    }))
  );
  const soloBonusFactors = computed(() => {
    const { traderUnlockCount, pinnedCount, lightkeeperCount, kappaCount } = props.item.breakdown;
    const entries = [
      [traderUnlockCount, 'factor_trader_unlock'],
      [pinnedCount, 'factor_pinned'],
      [lightkeeperCount, 'factor_lightkeeper'],
      [kappaCount, 'factor_kappa'],
    ] as const;
    return entries
      .filter(([count]) => count > 0)
      .map(([count, key]) =>
        t(`recommended_maps.${key}`, count, { default: rt(defaults[key], count) })
      );
  });
  const scoreTooltip = computed(() => {
    const { baseScore, overlapBonus, coverageBonus, squadMultiplier, totalScore } =
      props.item.breakdown;
    if (props.item.mode === 'squad' && props.item.breakdown.activeMemberCount >= 2) {
      const values = {
        base: baseScore,
        overlap: overlapBonus,
        coverage: coverageBonus,
        multiplier: squadMultiplier,
        total: totalScore,
      };
      return t(
        'recommended_maps.score_summary_squad',
        values,
        rt(defaults.score_summary_squad, values)
      );
    }
    const details = [countsSummary.value, ...soloBonusFactors.value].join(' · ');
    const values = { total: totalScore, details };
    return t(
      'recommended_maps.score_summary_solo',
      values,
      rt(defaults.score_summary_solo, values)
    );
  });
</script>
