<template>
  <p class="text-surface-300 text-sm">
    {{ $t('settings.log_import.failed_tasks', { count: failedCount }) }}
  </p>
  <UAlert
    v-if="preview.parseErrorCount || preview.skippedSeasonalEventCount"
    color="warning"
    :description="skippedEventsMessage"
  />
  <UAlert v-if="previewError" color="error" :description="previewError" />
  <div v-if="requiresManualModeSelection" class="space-y-1">
    <label class="text-surface-200 text-sm font-semibold">
      {{ $t('settings.log_import.import_unknown_to_mode') }}
    </label>
    <GameModeToggle
      :model-value="targetMode"
      :disabled-modes="disabledTargetModes"
      @update:model-value="emit('update:targetMode', $event)"
    />
    <p class="text-surface-400 text-xs">
      {{ $t('settings.log_import.import_unknown_to_mode_hint') }}
    </p>
  </div>
  <p v-else class="text-surface-400 text-xs">
    {{ $t('settings.log_import.auto_mode_hint') }}
  </p>
  <p class="text-surface-200 text-sm" role="status">
    {{
      $t('settings.log_import.selection_summary', {
        count: effectiveEventCount,
        modes: selectedModeLabel,
      })
    }}
  </p>
  <ImportConfirmationActions
    :loading="isImporting"
    :disabled="importBlocked || selectionInvalid"
    :retry="needsSaveRetry"
    @cancel="emit('cancel')"
    @confirm="emit('confirm')"
  />
</template>
<script setup lang="ts">
  import GameModeToggle from '@/features/settings/GameModeToggle.vue';
  import ImportConfirmationActions from '@/features/settings/ImportConfirmationActions.vue';
  import type { EftLogsImportPreviewData } from '@/features/settings/useEftLogsImport';
  import type { GameMode } from '@/utils/constants';
  defineProps<{
    preview: EftLogsImportPreviewData;
    failedCount: number;
    skippedEventsMessage: string;
    previewError: string | null;
    requiresManualModeSelection: boolean;
    targetMode: GameMode | undefined;
    disabledTargetModes: GameMode[];
    effectiveEventCount: number;
    selectedModeLabel: string;
    isImporting: boolean;
    importBlocked: boolean;
    selectionInvalid: boolean;
    needsSaveRetry: boolean;
  }>();
  const emit = defineEmits<{
    'update:targetMode': [mode: GameMode];
    cancel: [];
    confirm: [];
  }>();
</script>
