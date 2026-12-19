<template>
  <div v-if="timelineEvents.length" class="space-y-2">
    <section v-for="[date, events] in groups" :key="date">
      <h3 class="text-surface-300 py-2 text-xs font-semibold tracking-wide">
        {{ date }}
      </h3>
      <ProfileTimelineRow
        v-for="event in events"
        :key="event.key"
        :event="event"
        :timeline-tone-classes="timelineToneClasses"
        :format-date-time="formatDateTime"
      />
    </section>
  </div>
  <UAlert
    v-else
    icon="i-mdi-map-marker-question"
    color="neutral"
    variant="soft"
    :title="t('page.profile.no_timeline')"
  />
</template>
<script setup lang="ts">
  import ProfileTimelineRow from '@/features/profile/ProfileTimelineRow.vue';
  import type { groupedActivity } from '@/features/profile/profileTimeline';
  import type { TimelineTone } from '@/features/profile/profileTypes';
  interface Props {
    timelineEvents: ReturnType<typeof groupedActivity>;
    timelineToneClasses: Record<TimelineTone, { chip: string; icon: string }>;
    formatDate: (timestamp: number | null) => string;
    formatDateTime: (timestamp: number) => string;
  }
  const props = defineProps<Props>();
  const { t } = useI18n({ useScope: 'global' });
  const groups = computed(() =>
    Array.from(Map.groupBy(props.timelineEvents, (event) => props.formatDate(event.timestamp)))
  );
</script>
