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
              t(
                'page.profile.recent_momentum_value',
                { count: formatNumber(recentCompletedTasks) },
                recentCompletedTasks
              )
            }}
          </span>
        </div>
      </div>
    </header>
    <ProfileDailyActivity :days="days" :format-date="formatDate" class="mb-4" />
    <div class="grid gap-5 xl:grid-cols-12">
      <div
        class="bg-surface-950/50 border-line-subtle self-start rounded-lg border p-3.5 xl:col-span-5"
      >
        <div class="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <span class="font-ui text-surface-300 text-xs font-semibold">
            {{ t('page.profile.heatmap_title') }}
          </span>
          <span class="text-surface-400 font-mono text-[11px] tabular-nums">
            {{ t('page.profile.heatmap_total', { count: formatNumber(heatmapTotal) }) }}
          </span>
        </div>
        <div class="mx-auto w-full max-w-96 space-y-2">
          <div
            class="grid auto-cols-fr grid-flow-col gap-1"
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
                class="aspect-square w-full rounded-xs transition-colors"
                :class="HEATMAP_CELL_CLASSES[cell.level]"
              ></span>
            </div>
          </div>
          <div
            v-if="heatmapRange.length"
            class="text-surface-400 flex justify-between font-mono text-[11px] tabular-nums"
          >
            <time v-for="date in heatmapRange" :key="date" :datetime="date">
              {{ heatmapDateFormatter.format(new Date(date)) }}
            </time>
          </div>
          <div class="text-surface-400 flex items-center justify-end gap-2 text-[11px]">
            <span class="font-ui">{{ t('page.profile.heatmap_less') }}</span>
            <div class="flex items-center gap-1" aria-hidden="true">
              <span
                v-for="level in [0, 1, 2, 3, 4] as const"
                :key="level"
                class="size-2.5 rounded-xs"
                :class="HEATMAP_CELL_CLASSES[level]"
              ></span>
            </div>
            <span class="font-ui">{{ t('page.profile.heatmap_more') }}</span>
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
      </div>
      <div class="xl:col-span-7">
        <ProfileActivityTimeline
          :timeline-events="events"
          :timeline-tone-classes="timelineToneClasses"
          :format-date="formatDate"
          :format-date-time="formatDateTime"
        />
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
  import ProfileActivityTimeline from '@/features/profile/ProfileActivityTimeline.vue';
  import ProfileDailyActivity from '@/features/profile/ProfileDailyActivity.vue';
  import { useLocaleNumberFormatter } from '@/utils/formatters';
  import type { HeatmapCell } from '@/features/profile/profileShowcaseHelpers';
  import type { dailyActivity, groupedActivity } from '@/features/profile/profileTimeline';
  import type { TimelineTone } from '@/features/profile/profileTypes';
  const props = defineProps<{
    heatmap: readonly (readonly HeatmapCell[])[];
    events: ReturnType<typeof groupedActivity>;
    days: ReturnType<typeof dailyActivity>;
    formatDate: (timestamp: number | null) => string;
    timelineToneClasses: Record<TimelineTone, { chip: string; icon: string }>;
    firstProgressLabel: string;
    latestProgressLabel: string;
    recentCompletedTasks: number;
    formatDateTime: (timestamp: number) => string;
  }>();
  const { t, locale } = useI18n({ useScope: 'global' });
  const formatNumber = useLocaleNumberFormatter();
  const activeDayEntries = computed(() =>
    props.heatmap.flatMap((week) => week.filter((cell) => cell.count > 0))
  );
  const heatmapTotal = computed(() =>
    activeDayEntries.value.reduce((sum, cell) => sum + cell.count, 0)
  );
  const heatmapRange = computed(() => {
    const first = props.heatmap[0]?.[0]?.dateKey;
    const last = props.heatmap.at(-1)?.at(-1)?.dateKey;
    return first && last ? [...new Set([first, last])] : [];
  });
  const heatmapDateFormatter = computed(
    () => new Intl.DateTimeFormat(locale.value, { month: 'short', day: 'numeric', timeZone: 'UTC' })
  );
  const HEATMAP_CELL_CLASSES = {
    0: 'bg-surface-800/70 light:bg-surface-200',
    1: 'bg-primary-900/70 light:bg-primary-200',
    2: 'bg-primary-700/80 light:bg-primary-400',
    3: 'bg-primary-500 light:bg-primary-600',
    4: 'bg-primary-300 light:bg-primary-800',
  } as const;
</script>
