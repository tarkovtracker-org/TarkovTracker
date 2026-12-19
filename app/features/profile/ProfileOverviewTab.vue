<template>
  <div class="grid gap-4 xl:grid-cols-3">
    <div class="space-y-4 xl:col-span-2">
      <GenericCard
        icon="i-mdi-timeline-clock"
        :highlight-color="timelineHighlight"
        :title="t('page.profile.activity_timeline')"
        :subtitle="t('page.profile.timeline_subtitle')"
        :fill-height="false"
      >
        <template #content>
          <div class="space-y-3 p-4">
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div class="bg-surface-900/80 border-line rounded-md border p-2.5">
                <div class="text-surface-500 text-[11px] font-semibold tracking-wider uppercase">
                  {{ t('page.profile.started') }}
                </div>
                <div class="text-surface-100 mt-1 text-sm font-medium">
                  {{ firstProgressLabel }}
                </div>
              </div>
              <div class="bg-surface-900/80 border-line rounded-md border p-2.5">
                <div class="text-surface-500 text-[11px] font-semibold tracking-wider uppercase">
                  {{ t('page.profile.latest_activity') }}
                </div>
                <div class="text-surface-100 mt-1 text-sm font-medium">
                  {{ latestProgressLabel }}
                </div>
              </div>
              <div class="bg-surface-900/80 border-line rounded-md border p-2.5">
                <div class="text-surface-500 text-[11px] font-semibold tracking-wider uppercase">
                  {{ t('page.profile.recent_momentum') }}
                </div>
                <div class="text-surface-100 mt-1 text-sm font-medium">
                  {{
                    t('page.profile.recent_momentum_value', {
                      count: formatNumber(recentCompletedTasks),
                    })
                  }}
                </div>
              </div>
            </div>
            <div v-if="timelineEvents.length" class="space-y-2">
              <section v-for="[date, events] in groups" :key="date">
                <h3 class="text-surface-300 py-2 text-xs font-semibold tracking-wide">
                  {{ date }}
                </h3>
                <article
                  v-for="event in events"
                  :key="event.key"
                  class="border-line relative ml-1 flex items-start gap-2 border-l py-2 pl-4"
                >
                  <span
                    class="absolute top-5 -left-1 size-2 rounded-full"
                    :class="nodes[event.tone]"
                  ></span>
                  <img
                    v-if="event.portrait"
                    :src="event.portrait"
                    alt=""
                    class="size-8 shrink-0 rounded-md object-cover"
                  />
                  <div
                    v-else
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
                    <div class="text-surface-100 text-sm font-medium break-words">
                      {{ event.title }}
                    </div>
                    <div class="text-surface-400 flex flex-wrap gap-x-2 text-xs">
                      <span class="break-words">{{ event.subtitle }}</span>
                      <span class="text-surface-300 tabular-nums sm:hidden">
                        {{ formatDateTime(event.timestamp) }}
                      </span>
                    </div>
                    <details v-if="event.children?.length" class="mt-1 text-xs">
                      <summary
                        class="bg-info-500/10 text-info-300 hover:bg-info-500/20 w-fit cursor-pointer rounded-full px-2 py-2 sm:py-1"
                      >
                        {{ t('page.profile.activity_objectives', event.children.length) }}
                      </summary>
                      <ul class="text-surface-300 mt-2 list-disc space-y-1 pl-4 break-words">
                        <li v-for="child in event.children" :key="child.key">{{ child.title }}</li>
                      </ul>
                    </details>
                  </div>
                  <div class="text-surface-300 hidden shrink-0 text-xs tabular-nums sm:block">
                    {{ formatDateTime(event.timestamp) }}
                  </div>
                </article>
              </section>
            </div>
            <UAlert
              v-else
              icon="i-mdi-map-marker-question"
              color="neutral"
              variant="soft"
              :title="t('page.profile.no_timeline')"
            />
          </div>
        </template>
      </GenericCard>
    </div>
    <div class="space-y-4">
      <GenericCard
        icon="i-mdi-book-open-variant"
        :highlight-color="storyHighlight"
        :title="t('page.profile.progress_overview')"
        :subtitle="t('page.profile.progress_overview_subtitle')"
        :fill-height="false"
      >
        <template #content>
          <div class="space-y-3 p-4 text-sm">
            <figure>
              <figcaption class="text-surface-300 flex gap-4 text-xs">
                <span>
                  <span class="bg-success-500 inline-block size-2 rounded-sm"></span>
                  {{ t('page.profile.activity_tasks') }}
                </span>
                <span>
                  <span class="bg-info-500 inline-block size-2 rounded-sm"></span>
                  {{ t('page.profile.activity_goals') }}
                </span>
              </figcaption>
              <div class="mt-3 flex h-24 gap-1">
                <UTooltip v-for="day in days" :key="day.date" :text="dayLabel(day)">
                  <button
                    type="button"
                    :aria-label="dayLabel(day)"
                    class="bg-surface-800/50 hover:bg-surface-700 flex flex-1 flex-col justify-end overflow-hidden rounded-sm"
                  >
                    <span
                      class="bg-info-500 w-full"
                      :style="{ height: (day.objectives / peak) * 100 + '%' }"
                    ></span>
                    <span
                      class="bg-success-500 w-full"
                      :style="{ height: (day.tasks / peak) * 100 + '%' }"
                    ></span>
                  </button>
                </UTooltip>
              </div>
              <div class="text-surface-400 mt-1 flex justify-between text-xs">
                <span>{{ formatDate(days[0]?.date ?? null) }}</span>
                <span>{{ formatDate(days.at(-1)?.date ?? null) }}</span>
              </div>
            </figure>
            <div class="bg-surface-900/80 border-line rounded-md border p-3">
              <div class="text-surface-500 text-[11px] font-semibold tracking-wider uppercase">
                {{ t('page.profile.next_milestone') }}
              </div>
              <p class="text-surface-200 mt-1">{{ current.toFixed(1) }}% → {{ target }}%</p>
              <div class="my-2 grid grid-cols-10 gap-1" aria-hidden="true">
                <div v-for="i in 10" :key="i" class="bg-surface-700 h-2 overflow-hidden rounded-sm">
                  <div
                    class="bg-success-500 h-full"
                    :style="{
                      width:
                        Math.min(100, Math.max(0, (current / target) * 1000 - (i - 1) * 100)) + '%',
                    }"
                  ></div>
                </div>
              </div>
              <p class="text-surface-300 text-xs">{{ nextMilestoneCopy }}</p>
            </div>
            <div class="bg-surface-900/80 border-line rounded-md border p-3">
              <div class="text-surface-500 text-[11px] font-semibold tracking-wider uppercase">
                {{ t('page.profile.total_actions') }}
              </div>
              <p class="text-surface-200 mt-1">
                {{
                  t('page.profile.total_actions_value', {
                    count: formatNumber(totalTrackedActions),
                  })
                }}
              </p>
            </div>
          </div>
        </template>
      </GenericCard>
      <GenericCard
        icon="i-mdi-flag-checkered"
        highlight-color="kappa"
        :title="t('page.profile.milestones')"
        :subtitle="t('page.profile.achievements_subtitle')"
        :fill-height="false"
      >
        <template #content>
          <div class="space-y-3 p-4">
            <article
              v-for="achievement in achievementRows"
              :key="achievement.id"
              class="bg-surface-900/80 border-line rounded-md border p-3"
            >
              <div class="mb-2 flex items-center justify-between gap-2">
                <div class="flex min-w-0 items-center gap-2 leading-none">
                  <UIcon
                    :name="achievement.icon"
                    class="h-4.5 w-4.5 shrink-0"
                    :class="achievement.iconClass"
                  />
                  <span class="text-surface-100 truncate text-sm leading-none font-medium">
                    {{ achievement.title }}
                  </span>
                </div>
                <span class="text-surface-400 shrink-0 text-xs leading-none">
                  {{ formatNumber(achievement.completed) }}/{{ formatNumber(achievement.total) }}
                </span>
              </div>
              <div class="bg-surface-800/60 h-1.5 overflow-hidden rounded-full">
                <div
                  class="h-full rounded-full transition-[width] duration-300"
                  :class="achievement.barClass"
                  :style="{ width: `${achievement.percentage.toFixed(2)}%` }"
                ></div>
              </div>
            </article>
          </div>
        </template>
      </GenericCard>
      <GenericCard
        icon="i-mdi-timeline-check-outline"
        highlight-color="primary"
        :title="t('page.profile.kappa_projection')"
        :subtitle="t('page.profile.kappa_projection_subtitle')"
        :fill-height="false"
      >
        <template #content>
          <div class="space-y-3 p-4 text-sm">
            <p class="text-surface-100 font-semibold">{{ kappaProjection.headline }}</p>
            <p class="text-surface-300">{{ kappaProjection.detail }}</p>
            <div
              v-if="kappaProjection.etaTimestamp"
              class="bg-surface-900/80 border-line rounded-md border p-3"
            >
              <div class="text-surface-500 text-[11px] font-semibold tracking-wider uppercase">
                {{ t('page.profile.estimated_finish') }}
              </div>
              <p class="text-surface-100 mt-1 text-sm font-medium">
                {{ formatDate(kappaProjection.etaTimestamp) }}
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <UBadge
                v-if="kappaProjection.confidence"
                variant="soft"
                :class="kappaConfidenceClass"
              >
                {{ kappaConfidenceLabel }}
              </UBadge>
              <UBadge color="neutral" variant="soft">
                {{
                  t('page.profile.kappa_remaining', {
                    count: formatNumber(Math.max(totalKappaTasks - completedKappaTasks, 0)),
                  })
                }}
              </UBadge>
            </div>
          </div>
        </template>
      </GenericCard>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { useLocaleNumberFormatter } from '@/utils/formatters';
  import type { dailyActivity, groupedActivity } from '@/features/profile/profileTimeline';
  import type {
    AchievementRow,
    KappaProjection,
    TimelineTone,
  } from '@/features/profile/profileTypes';
  import type { SemanticColor } from '@/types/theme';
  interface Props {
    timelineHighlight: SemanticColor;
    storyHighlight: SemanticColor;
    firstProgressLabel: string;
    latestProgressLabel: string;
    recentCompletedTasks: number;
    timelineEvents: ReturnType<typeof groupedActivity>;
    timelineToneClasses: Record<TimelineTone, { chip: string; icon: string }>;
    days: ReturnType<typeof dailyActivity>;
    current: number;
    target: number;
    nextMilestoneCopy: string;
    totalTrackedActions: number;
    achievementRows: AchievementRow[];
    kappaProjection: KappaProjection;
    kappaConfidenceClass: string;
    kappaConfidenceLabel: string;
    completedKappaTasks: number;
    totalKappaTasks: number;
    formatDate: (timestamp: number | null) => string;
    formatDateTime: (timestamp: number) => string;
  }
  const props = defineProps<Props>();
  const nodes = {
    success: 'bg-success-500',
    primary: 'bg-warning-500',
    info: 'bg-info-500',
    error: 'bg-error-500',
  };
  const groups = computed(() =>
    Array.from(Map.groupBy(props.timelineEvents, (event) => props.formatDate(event.timestamp)))
  );
  const peak = computed(() => Math.max(1, ...props.days.map((day) => day.tasks + day.objectives)));
  function dayLabel(day: Props['days'][number]) {
    return [
      props.formatDate(day.date),
      t('page.profile.activity_tasks') + ' ' + day.tasks,
      t('page.profile.activity_goals') + ' ' + day.objectives,
    ].join(' · ');
  }
  const { t } = useI18n({ useScope: 'global' });
  const formatNumber = useLocaleNumberFormatter();
</script>
