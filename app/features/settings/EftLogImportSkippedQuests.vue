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
  </details>
</template>
<script setup lang="ts">
  import { knownQuestEventTime, type EftQuestImportEvent } from '@/utils/eftLogQuestParser';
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
  const formatEventTime = (event: EftQuestImportEvent) => {
    const time = knownQuestEventTime(event);
    return time === null ? t('common.unknown') : props.formatTime(time);
  };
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
