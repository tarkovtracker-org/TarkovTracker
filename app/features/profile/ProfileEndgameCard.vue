<template>
  <section
    class="bg-surface-900 border-line flex h-full flex-col justify-between gap-4 rounded-xl border p-4 sm:p-5"
  >
    <header class="flex items-center justify-between gap-2">
      <div>
        <h2 class="font-ui light:text-surface-50 text-base font-semibold text-white">
          {{ t('page.profile.endgame_title') }}
        </h2>
        <p class="font-ui text-surface-400 text-xs">
          {{ t('page.profile.kappa_projection_subtitle') }}
        </p>
      </div>
      <UBadge
        v-if="kappaProjection.confidence"
        variant="soft"
        size="xs"
        :class="kappaConfidenceClass"
      >
        {{ kappaConfidenceLabel }}
      </UBadge>
    </header>
    <div class="flex items-center gap-4">
      <div class="relative shrink-0">
        <svg viewBox="0 0 88 88" class="h-20 w-20 -rotate-90" aria-hidden="true">
          <circle
            cx="44"
            cy="44"
            r="36"
            fill="none"
            stroke-width="6"
            class="stroke-surface-800 light:stroke-surface-300"
          />
          <circle
            cx="44"
            cy="44"
            r="36"
            fill="none"
            stroke-width="6"
            stroke-linecap="round"
            :stroke-dasharray="ringCircumference"
            :stroke-dashoffset="ringOffset"
            class="stroke-kappa-400 transition-all duration-300"
          />
        </svg>
        <div class="absolute inset-0 flex flex-col items-center justify-center">
          <span class="light:text-surface-50 font-mono text-sm font-bold text-white tabular-nums">
            {{ kappaPct.toFixed(0) }}%
          </span>
        </div>
      </div>
      <div class="min-w-0 flex-1 space-y-1">
        <div class="flex items-center gap-1.5">
          <UIcon name="i-mdi-trophy" class="text-kappa-400 h-4 w-4 shrink-0" />
          <span class="font-ui light:text-surface-50 text-sm font-semibold text-white">
            {{ t('common.kappa_tasks', 'Kappa Tasks') }}
          </span>
          <span class="text-surface-400 ml-auto font-mono text-xs tabular-nums">
            {{ formatNumber(completedKappaTasks) }}/{{ formatNumber(totalKappaTasks) }}
          </span>
        </div>
        <p class="font-ui text-surface-200 text-xs leading-snug font-medium">
          {{ kappaProjection.headline }}
        </p>
        <p class="font-ui text-surface-400 text-xs leading-snug">
          {{ kappaProjection.detail }}
        </p>
      </div>
    </div>
    <div class="space-y-2.5">
      <UButton
        v-if="showCollectorLink"
        :to="{ path: TASK_ROUTE_PATHS.graph, query: { goal: 'kappa' } }"
        trailing-icon="i-lucide-arrow-right"
        color="neutral"
        variant="outline"
        size="sm"
      >
        {{ t('page.profile.view_collector_requirements') }}
      </UButton>
      <div
        v-if="kappaProjection.etaTimestamp"
        class="bg-surface-950/60 border-line-subtle flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
      >
        <span class="font-ui text-surface-400">{{ t('page.profile.estimated_finish') }}</span>
        <span class="text-surface-100 font-mono font-semibold tabular-nums">
          {{ formatDate(kappaProjection.etaTimestamp) }}
        </span>
      </div>
      <div
        v-if="totalLightkeeperTasks > 0"
        class="bg-surface-950/60 border-line-subtle rounded-lg border p-3"
      >
        <div class="mb-1.5 flex items-center justify-between gap-2 text-xs">
          <span class="font-ui text-surface-100 flex items-center gap-1.5 font-medium">
            <UIcon name="i-mdi-lighthouse" class="text-lightkeeper-400 h-4 w-4 shrink-0" />
            {{ t('common.lightkeeper', 'Lightkeeper') }}
          </span>
          <span class="text-surface-400 font-mono tabular-nums">
            {{ formatNumber(completedLightkeeperTasks) }}/{{ formatNumber(totalLightkeeperTasks) }}
          </span>
        </div>
        <div class="bg-surface-800/70 h-1.5 overflow-hidden rounded-full">
          <div
            class="bg-lightkeeper-500/80 h-full rounded-full transition-[width] duration-300"
            :style="{ width: `${lightkeeperPct.toFixed(2)}%` }"
          ></div>
        </div>
      </div>
      <div
        v-if="prestigeLevel > 0"
        class="bg-surface-950/60 border-line-subtle flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
      >
        <span class="font-ui text-surface-100 flex items-center gap-1.5 font-medium">
          <UIcon name="i-lucide-medal" class="text-warning-400 h-4 w-4 shrink-0" />
          {{ t('page.profile.prestige_label') }}
        </span>
        <span class="text-warning-300 light:text-warning-700 font-mono font-semibold tabular-nums">
          {{ t('page.profile.prestige_badge', { count: formatNumber(prestigeLevel) }) }}
        </span>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { calculatePercentageNum, useLocaleNumberFormatter } from '@/utils/formatters';
  import { TASK_ROUTE_PATHS } from '@/utils/taskRouteView';
  import type { KappaProjection } from '@/features/profile/profileTypes';
  interface Props {
    kappaProjection: KappaProjection;
    kappaConfidenceClass: string;
    kappaConfidenceLabel: string;
    completedKappaTasks: number;
    totalKappaTasks: number;
    showCollectorLink: boolean;
    completedLightkeeperTasks: number;
    totalLightkeeperTasks: number;
    prestigeLevel: number;
    formatDate: (timestamp: number | null) => string;
  }
  const props = defineProps<Props>();
  const { t } = useI18n({ useScope: 'global' });
  const formatNumber = useLocaleNumberFormatter();
  const ringCircumference = 2 * Math.PI * 36;
  const kappaPct = computed(() =>
    calculatePercentageNum(props.completedKappaTasks, props.totalKappaTasks)
  );
  const lightkeeperPct = computed(() =>
    calculatePercentageNum(props.completedLightkeeperTasks, props.totalLightkeeperTasks)
  );
  const ringOffset = computed(() => ringCircumference * (1 - kappaPct.value / 100));
</script>
