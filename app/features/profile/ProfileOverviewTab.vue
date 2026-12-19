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
                    t(
                      'page.profile.recent_momentum_value',
                      {
                        count: formatNumber(recentCompletedTasks),
                      },
                      recentCompletedTasks
                    )
                  }}
                </div>
              </div>
            </div>
            <ProfileActivityTimeline
              :timeline-events="timelineEvents"
              :timeline-tone-classes="timelineToneClasses"
              :format-date="formatDate"
              :format-date-time="formatDateTime"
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
  import ProfileActivityTimeline from '@/features/profile/ProfileActivityTimeline.vue';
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
