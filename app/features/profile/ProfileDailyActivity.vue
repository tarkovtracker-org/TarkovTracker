<template>
  <figure class="bg-surface-950/50 border-line-subtle rounded-lg border p-3.5">
    <figcaption>
      <h3 class="text-surface-100 mb-1 text-sm font-semibold">
        {{ t('page.profile.progress_overview') }}
      </h3>
      <p class="text-surface-400 mb-2 text-xs">
        {{ t('page.profile.progress_overview_subtitle') }}
      </p>
      <div class="text-surface-300 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <span>
          <span class="bg-success-500 inline-block size-2 rounded-sm"></span>
          {{ t('page.profile.activity_tasks') }}
        </span>
        <span>
          <span class="bg-info-500 inline-block size-2 rounded-sm"></span>
          {{ t('page.profile.activity_goals') }}
        </span>
        <span v-if="peak" class="text-surface-400 ms-auto tabular-nums">
          {{ t('page.profile.activity_peak', { count: peak }) }}
        </span>
      </div>
    </figcaption>
    <div class="mt-3 flex h-24 gap-1">
      <UTooltip v-for="day in days" :key="day.date" :text="dayLabel(day)">
        <button
          type="button"
          :aria-label="dayLabel(day)"
          class="bg-surface-800/50 hover:bg-surface-700 flex flex-1 flex-col justify-end overflow-hidden rounded-sm"
        >
          <span
            v-if="day.tasks || day.objectives"
            class="flex min-h-1 w-full flex-col"
            :style="{ height: ((day.tasks + day.objectives) / peak) * 100 + '%' }"
          >
            <span class="bg-info-500" :style="{ flexGrow: day.objectives }"></span>
            <span class="bg-success-500" :style="{ flexGrow: day.tasks }"></span>
          </span>
        </button>
      </UTooltip>
    </div>
    <div class="text-surface-400 mt-1 flex justify-between text-xs">
      <span>{{ formatDate(days[0]?.date ?? null) }}</span>
      <span>{{ formatDate(days.at(-1)?.date ?? null) }}</span>
    </div>
  </figure>
</template>
<script setup lang="ts">
  import type { dailyActivity } from '@/features/profile/profileTimeline';
  const props = defineProps<{
    days: ReturnType<typeof dailyActivity>;
    formatDate: (timestamp: number | null) => string;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const peak = computed(() => Math.max(0, ...props.days.map((day) => day.tasks + day.objectives)));
  function dayLabel(day: (typeof props.days)[number]) {
    return [
      props.formatDate(day.date),
      t('page.profile.activity_tasks') + ' ' + day.tasks,
      t('page.profile.activity_goals') + ' ' + day.objectives,
    ].join(' · ');
  }
</script>
