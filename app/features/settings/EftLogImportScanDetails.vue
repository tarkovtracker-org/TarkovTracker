<template>
  <details class="bg-surface-900/80 border-line rounded-md border">
    <summary class="text-surface-300 cursor-pointer px-3 py-2 text-xs font-semibold">
      {{ $t('settings.log_import.scan_details_label') }}
    </summary>
    <div class="divide-surface-700 border-line divide-y border-t">
      <div class="flex items-center justify-between px-3 py-2">
        <span class="text-surface-400 text-xs">
          {{ $t('settings.log_import.source_file') }}
        </span>
        <span class="text-surface-100 text-sm font-semibold">
          {{ preview.sourceFileName }}
        </span>
      </div>
      <div class="flex items-center justify-between px-3 py-2">
        <span class="text-surface-400 inline-flex items-center gap-1 text-xs">
          {{ $t('settings.log_import.logs_scanned') }}
          <UTooltip :text="$t('settings.log_import.logs_scanned_tooltip')">
            <UIcon name="i-mdi-information" class="text-surface-500 h-3.5 w-3.5" />
          </UTooltip>
        </span>
        <span class="text-surface-100 text-sm font-semibold">
          {{ preview.filesParsed }}
        </span>
      </div>
      <div class="flex items-center justify-between px-3 py-2">
        <span class="text-surface-400 inline-flex items-center gap-1 text-xs">
          {{ $t('settings.log_import.entries_scanned') }}
          <UTooltip :text="$t('settings.log_import.entries_scanned_tooltip')">
            <UIcon name="i-mdi-information" class="text-surface-500 h-3.5 w-3.5" />
          </UTooltip>
        </span>
        <span class="text-surface-100 text-sm font-semibold">
          {{ preview.scannedEntries }}
        </span>
      </div>
      <div class="flex items-center justify-between px-3 py-2">
        <span class="text-surface-400 inline-flex items-center gap-1 text-xs">
          {{ $t('settings.log_import.chat_messages') }}
          <UTooltip :text="$t('settings.log_import.chat_messages_tooltip')">
            <UIcon name="i-mdi-information" class="text-surface-500 h-3.5 w-3.5" />
          </UTooltip>
        </span>
        <span class="text-surface-100 text-sm font-semibold">
          {{ preview.chatMessageCount }}
        </span>
      </div>
      <div class="flex items-center justify-between px-3 py-2">
        <span class="text-surface-400 inline-flex items-center gap-1 text-xs">
          {{ $t('settings.log_import.completion_events') }}
          <UTooltip :text="$t('settings.log_import.completion_events_tooltip')">
            <UIcon name="i-mdi-information" class="text-surface-500 h-3.5 w-3.5" />
          </UTooltip>
        </span>
        <span class="text-surface-100 text-sm font-semibold">
          {{ preview.dedupedCompletionEventCount }}
        </span>
      </div>
      <div class="flex items-center justify-between px-3 py-2">
        <span class="text-surface-400 inline-flex items-center gap-1 text-xs">
          {{ $t('settings.log_import.started_events') }}
          <UTooltip :text="$t('settings.log_import.started_events_tooltip')">
            <UIcon name="i-mdi-information" class="text-surface-500 h-3.5 w-3.5" />
          </UTooltip>
        </span>
        <span class="text-surface-100 text-sm font-semibold">
          {{ preview.dedupedStartedEventCount }}
        </span>
      </div>
      <div class="flex items-center justify-between px-3 py-2">
        <span class="text-surface-400 inline-flex items-center gap-1 text-xs">
          {{ $t('settings.log_import.matched_tasks') }}
          <UTooltip :text="$t('settings.log_import.matched_tasks_tooltip')">
            <UIcon name="i-mdi-information" class="text-surface-500 h-3.5 w-3.5" />
          </UTooltip>
        </span>
        <span class="text-surface-100 text-sm font-semibold">
          {{ completedCount }}
        </span>
      </div>
      <div class="flex items-center justify-between px-3 py-2">
        <span class="text-surface-400 inline-flex items-center gap-1 text-xs">
          {{ $t('settings.log_import.matched_started_tasks') }}
          <UTooltip :text="$t('settings.log_import.matched_started_tasks_tooltip')">
            <UIcon name="i-mdi-information" class="text-surface-500 h-3.5 w-3.5" />
          </UTooltip>
        </span>
        <span class="text-surface-100 text-sm font-semibold">
          {{ activeCount }}
        </span>
      </div>
      <div class="flex items-center justify-between px-3 py-2">
        <span class="text-surface-400 inline-flex items-center gap-1 text-xs">
          {{ $t('settings.log_import.detected_mode') }}
          <UTooltip :text="$t('settings.log_import.detected_mode_tooltip')">
            <UIcon name="i-mdi-information" class="text-surface-500 h-3.5 w-3.5" />
          </UTooltip>
        </span>
        <span class="text-surface-100 text-sm font-semibold">
          {{ modeSummaryLabel }}
        </span>
      </div>
      <div v-if="unknownCount > 0" class="flex items-center justify-between px-3 py-2">
        <span class="text-surface-400 inline-flex items-center gap-1 text-xs">
          {{ $t('settings.log_import.unknown_mode_events') }}
          <UTooltip :text="$t('settings.log_import.unknown_mode_events_tooltip')">
            <UIcon name="i-mdi-information" class="text-surface-500 h-3.5 w-3.5" />
          </UTooltip>
        </span>
        <span class="text-surface-100 text-sm font-semibold">
          {{ unknownCount }}
        </span>
      </div>
    </div>
  </details>
  <div v-if="unknownCount > 0" class="space-y-1">
    <p class="text-surface-200 text-sm font-semibold">
      {{ $t('settings.log_import.unknown_mode_event_details') }}
    </p>
    <div class="bg-surface-900/80 border-line rounded-md border px-3 py-2">
      <div v-if="unknownCompletedTaskIds.length > 0" class="mb-2 last:mb-0">
        <p class="text-surface-400 mb-1 text-xs">
          {{ $t('settings.log_import.unknown_completion_events') }}
        </p>
        <ul class="text-surface-100 space-y-1 text-xs">
          <li v-for="taskId in unknownCompletedTaskIds" :key="`unknown-completed-${taskId}`">
            {{ formatTask(taskId) }}
          </li>
        </ul>
      </div>
      <div v-if="unknownStartedTaskIds.length > 0">
        <p class="text-surface-400 mb-1 text-xs">
          {{ $t('settings.log_import.unknown_started_events') }}
        </p>
        <ul class="text-surface-100 space-y-1 text-xs">
          <li v-for="taskId in unknownStartedTaskIds" :key="`unknown-started-${taskId}`">
            {{ formatTask(taskId) }}
          </li>
        </ul>
      </div>
    </div>
  </div>
  <div v-if="unknownFailedTaskIds.length" class="space-y-1">
    <p class="text-surface-400 text-xs">
      {{ $t('settings.log_import.unknown_failed_events') }}
    </p>
    <ul class="text-surface-100 space-y-1 text-xs">
      <li v-for="taskId in unknownFailedTaskIds" :key="`unknown-failed-${taskId}`">
        {{ formatTask(taskId) }}
      </li>
    </ul>
  </div>
</template>
<script setup lang="ts">
  import type { EftLogsImportPreviewData } from '@/composables/useEftLogsImport';
  defineProps<{
    preview: EftLogsImportPreviewData;
    completedCount: number;
    activeCount: number;
    modeSummaryLabel: string;
    unknownCount: number;
    unknownCompletedTaskIds: string[];
    unknownStartedTaskIds: string[];
    unknownFailedTaskIds: string[];
    formatTask: (id: string) => string;
  }>();
</script>
