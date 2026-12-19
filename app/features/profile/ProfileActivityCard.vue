<template>
  <section class="bg-surface-900 border-line rounded-xl border p-4 sm:p-5">
    <header class="mb-4 flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 class="font-ui light:text-surface-50 text-base font-semibold text-white">
          {{ t('page.profile.activity_timeline') }}
        </h2>
        <p class="font-ui text-surface-400 text-xs">
          {{ t('page.profile.timeline_subtitle') }}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-3 text-xs">
        <div class="bg-surface-950/60 border-line-subtle rounded-md border px-2.5 py-1">
          <span class="font-ui text-surface-500 mr-1.5">{{ t('page.profile.started') }}</span>
          <span class="text-surface-100 font-mono font-medium">{{ firstProgressLabel }}</span>
        </div>
        <div class="bg-surface-950/60 border-line-subtle rounded-md border px-2.5 py-1">
          <span class="font-ui text-surface-500 mr-1.5">
            {{ t('page.profile.latest_activity') }}
          </span>
          <span class="text-surface-100 font-mono font-medium">{{ latestProgressLabel }}</span>
        </div>
        <div class="bg-surface-950/60 border-line-subtle rounded-md border px-2.5 py-1">
          <span class="font-ui text-surface-500 mr-1.5">
            {{ t('page.profile.recent_momentum') }}
          </span>
          <span class="text-surface-100 font-mono font-medium tabular-nums">
            {{
              t('page.profile.recent_momentum_value', {
                count: formatNumber(recentCompletedTasks),
              })
            }}
          </span>
        </div>
      </div>
    </header>
    <div class="grid gap-5 xl:grid-cols-12">
      <div
        class="bg-surface-950/50 border-line-subtle flex flex-col justify-between rounded-lg border p-3.5 xl:col-span-5"
      >
        <div class="mb-2 flex items-center justify-between gap-2">
          <span class="font-ui text-surface-300 text-xs font-semibold">
            {{ t('page.profile.heatmap_title') }}
          </span>
          <span class="text-surface-400 font-mono text-[11px] tabular-nums">
            {{ t('page.profile.heatmap_total', { count: formatNumber(heatmapTotal) }) }}
          </span>
        </div>
        <div class="overflow-x-auto py-1">
          <div
            class="inline-grid grid-flow-col gap-1"
            role="img"
            :aria-label="t('page.profile.heatmap_title')"
          >
            <div
              v-for="(week, weekIndex) in heatmap"
              :key="weekIndex"
              class="grid grid-rows-7 gap-1"
            >
              <span
                v-for="cell in week"
                :key="cell.dateKey"
                :title="`${cell.dateKey}: ${cell.count}`"
                class="h-3 w-3 rounded-xs border border-transparent transition-colors"
                :class="HEATMAP_CELL_CLASSES[cell.level]"
              ></span>
            </div>
          </div>
        </div>
        <div class="sr-only">
          <p>
            {{ t('page.profile.heatmap_summary', { days: formatNumber(activeDayEntries.length) }) }}
          </p>
          <ul v-if="activeDayEntries.length">
            <li v-for="entry in activeDayEntries" :key="entry.dateKey">
              {{ entry.dateKey }}: {{ formatNumber(entry.count) }}
            </li>
          </ul>
        </div>
        <div class="text-surface-500 mt-2 flex items-center justify-between text-[11px]">
          <span class="font-ui">{{ t('page.profile.heatmap_less') }}</span>
          <div class="flex items-center gap-1">
            <span
              v-for="level in [0, 1, 2, 3, 4] as const"
              :key="level"
              class="h-2.5 w-2.5 rounded-xs"
              :class="HEATMAP_CELL_CLASSES[level]"
            ></span>
          </div>
          <span class="font-ui">{{ t('page.profile.heatmap_more') }}</span>
        </div>
      </div>
      <div class="xl:col-span-7">
        <div v-if="events.length" class="space-y-2">
          <article
            v-for="event in events"
            :key="event.key"
            class="bg-surface-950/50 border-line-subtle flex items-center gap-3 rounded-lg border px-3 py-2.5"
          >
            <div
              class="flex h-8 w-8 shrink-0 items-center justify-center rounded-md"
              :class="timelineToneClasses[event.tone].chip"
            >
              <UIcon
                :name="event.icon"
                class="h-4 w-4"
                :class="timelineToneClasses[event.tone].icon"
              />
            </div>
            <div class="min-w-0 flex-1">
              <div class="font-ui text-surface-100 truncate text-sm font-medium">
                {{ event.title }}
              </div>
              <div class="font-ui text-surface-400 truncate text-xs">
                {{ event.subtitle }}
              </div>
            </div>
            <div class="text-surface-500 shrink-0 font-mono text-[11px] tabular-nums">
              {{ formatDateTime(event.timestamp) }}
            </div>
          </article>
        </div>
        <UAlert
          v-else
          icon="i-mdi-map-marker-question"
          color="neutral"
          variant="soft"
          :title="t('page.profile.no_timeline')"
        />
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { useLocaleNumberFormatter } from '@/utils/formatters';
  import type { HeatmapCell } from '@/features/profile/profileShowcaseHelpers';
  import type { TimelineEvent, TimelineTone } from '@/features/profile/profileTypes';
  const props = defineProps<{
    heatmap: readonly (readonly HeatmapCell[])[];
    events: readonly TimelineEvent[];
    timelineToneClasses: Record<TimelineTone, { chip: string; icon: string }>;
    firstProgressLabel: string;
    latestProgressLabel: string;
    recentCompletedTasks: number;
    formatDateTime: (timestamp: number) => string;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const formatNumber = useLocaleNumberFormatter();
  const activeDayEntries = computed(() =>
    props.heatmap.flatMap((week) => week.filter((cell) => cell.count > 0))
  );
  const heatmapTotal = computed(() =>
    activeDayEntries.value.reduce((sum, cell) => sum + cell.count, 0)
  );
  const HEATMAP_CELL_CLASSES = {
    0: 'bg-surface-800/70 light:bg-surface-200',
    1: 'bg-primary-900/70 light:bg-primary-200',
    2: 'bg-primary-700/80 light:bg-primary-400',
    3: 'bg-primary-500 light:bg-primary-600',
    4: 'bg-primary-300 light:bg-primary-800',
  } as const;
</script>
