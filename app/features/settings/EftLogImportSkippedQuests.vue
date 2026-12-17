<template>
  <details v-if="events.length > 0" class="space-y-1">
    <summary class="text-info-300 cursor-pointer text-xs font-semibold">
      {{ $t('settings.log_import.prestige_cutoff.skipped_list_label') }}
    </summary>
    <ul class="space-y-0.5">
      <li
        v-for="item in visible"
        :key="item.key"
        class="text-surface-300 flex flex-wrap gap-x-2 text-xs"
      >
        <span class="text-surface-100">{{ item.name }}</span>
        <span>{{ item.status }}</span>
        <span class="text-surface-400">{{ item.time }}</span>
      </li>
    </ul>
    <p v-if="hiddenCount > 0" class="text-surface-400 text-xs">
      {{ $t('settings.log_import.prestige_cutoff.more_skipped', { count: hiddenCount }) }}
    </p>
    <p v-if="hasUndated" class="text-surface-400 text-xs" data-testid="skipped-unknown-time-hint">
      {{ $t('settings.log_import.prestige_cutoff.unknown_time_hint') }}
    </p>
  </details>
</template>
<script setup lang="ts">
  import { knownQuestEventTime, type EftQuestImportEvent } from '@/utils/eft-logs/questParser';
  const LIMIT = 50;
  const STATE_LABELS = {
    completed: 'settings.log_import.states.completed',
    started: 'settings.log_import.states.started',
    failed: 'settings.log_import.states.failed',
  } as const;
  const props = defineProps<{
    /** Newest first. */
    events: EftQuestImportEvent[];
    taskName: (questId: string) => string;
    formatTime: (time: number) => string;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  // A start-time cutoff cannot place an undated event in either run, so it is always skipped.
  const formatEventTime = (event: EftQuestImportEvent) => {
    const time = knownQuestEventTime(event);
    return time === null
      ? t('settings.log_import.prestige_cutoff.unknown_time')
      : props.formatTime(time);
  };
  const hasUndated = computed(() =>
    props.events.some((event) => knownQuestEventTime(event) === null)
  );
  const visible = computed(() =>
    props.events.slice(0, LIMIT).map((event) => ({
      key: `${event.questId}:${event.status}`,
      name: props.taskName(event.questId),
      status: t(STATE_LABELS[event.status]),
      time: formatEventTime(event),
    }))
  );
  const hiddenCount = computed(() => Math.max(0, props.events.length - LIMIT));
</script>
