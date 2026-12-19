<template>
  <figure class="bg-surface-950/50 border-line-subtle rounded-lg border p-3.5">
    <figcaption>
      <h3 class="text-surface-100 mb-1 text-sm font-semibold">
        {{ t('page.profile.progress_overview') }}
      </h3>
      <p class="text-surface-400 mb-2 text-xs">
        {{ t('page.profile.progress_overview_subtitle') }}
      </p>
      <div class="text-surface-300 flex gap-4 text-xs">
        <span>
          <span class="bg-success-500 inline-block size-2 rounded-sm"></span>
          {{ t('page.profile.activity_tasks') }}
        </span>
        <span>
          <span class="bg-info-500 inline-block size-2 rounded-sm"></span>
          {{ t('page.profile.activity_goals') }}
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
</template>
<script setup lang="ts">
  import type { dailyActivity } from '@/features/profile/profileTimeline';
  const props = defineProps<{
    days: ReturnType<typeof dailyActivity>;
    formatDate: (timestamp: number | null) => string;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const peak = computed(() => Math.max(1, ...props.days.map((day) => day.tasks + day.objectives)));
  function dayLabel(day: (typeof props.days)[number]) {
    return [
      props.formatDate(day.date),
      t('page.profile.activity_tasks') + ' ' + day.tasks,
      t('page.profile.activity_goals') + ' ' + day.objectives,
    ].join(' · ');
  }
</script>
