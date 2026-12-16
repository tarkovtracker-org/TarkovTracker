<template>
  <template v-if="visible">
    <GenericCard
      icon="mdi-backup-restore"
      icon-color="primary"
      highlight-color="primary"
      :fill-height="false"
      :title="$t('common.backup_restore')"
      title-classes="text-lg font-semibold"
    >
      <template #content>
        <div class="space-y-3 px-4 py-4">
          <input
            ref="backupFileInputRef"
            type="file"
            accept=".json"
            class="hidden"
            @change="handleBackupFileChange"
          />
          <p class="text-surface-500 text-sm">
            {{ $t('settings.data_management.backup_restore_section_description') }}
          </p>
          <template v-if="!isAnyImportPreviewActive && !eftLogsIsParsing">
            <div class="grid gap-3" :class="{ 'md:grid-cols-2': !props.restoreOnly }">
              <div
                v-if="!props.restoreOnly"
                class="bg-surface-900/80 border-line space-y-4 rounded-md border p-4"
              >
                <div class="flex items-start gap-3">
                  <div
                    class="bg-primary-900/70 light:bg-primary-100 text-primary-200 border-primary-700/60 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border"
                  >
                    <UIcon name="i-mdi-download" class="h-5 w-5" />
                  </div>
                  <div class="min-w-0 space-y-1">
                    <p class="text-surface-100 text-sm font-semibold">
                      {{ $t('settings.data_management.export_button') }}
                    </p>
                    <p class="text-surface-400 text-sm">
                      {{ $t('settings.data_management.export_description') }}
                    </p>
                  </div>
                </div>
                <UButton
                  icon="i-mdi-download"
                  block
                  :ui="{
                    base: 'bg-primary-900 light:bg-primary-50 hover:bg-primary-800 light:hover:bg-primary-100 active:bg-primary-700 light:active:bg-primary-100 text-primary-200 focus-visible:ring focus-visible:ring-primary-500',
                  }"
                  :disabled="isAnyImportActive"
                  @click="handleExportProgress"
                >
                  {{ $t('settings.data_management.export_button') }}
                </UButton>
              </div>
              <div class="bg-surface-900/80 border-line space-y-4 rounded-md border p-4">
                <div class="flex items-start gap-3">
                  <div
                    class="bg-primary-900/70 light:bg-primary-100 text-primary-200 border-primary-700/60 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border"
                  >
                    <UIcon name="i-mdi-file-upload-outline" class="h-5 w-5" />
                  </div>
                  <div class="min-w-0 space-y-1">
                    <p class="text-surface-100 text-sm font-semibold">
                      {{ $t('settings.data_management.import_backup_title') }}
                    </p>
                    <p class="text-surface-400 text-sm">
                      {{ $t('settings.data_management.import_backup_description') }}
                    </p>
                  </div>
                </div>
                <UButton
                  ref="backupImportButtonRef"
                  icon="i-mdi-file-upload-outline"
                  block
                  :ui="{
                    base: 'bg-primary-900 light:bg-primary-50 hover:bg-primary-800 light:hover:bg-primary-100 active:bg-primary-700 light:active:bg-primary-100 text-primary-200 focus-visible:ring focus-visible:ring-primary-500',
                  }"
                  :disabled="isAnyImportActive"
                  @click="backupFileInputRef?.click()"
                >
                  {{ $t('settings.data_management.import_backup_button') }}
                </UButton>
              </div>
            </div>
          </template>
          <RecoveryCopiesPanel
            v-if="!props.restoreOnly || recoveryCopiesImport"
            :backup="dataManagementSession.backup"
            :parsing="isBackupBusy"
            :locked="isAnyImportActive"
          />
          <BackupReadingStatus
            :label="backupReadingLabel"
            :parsing="backupImportState === 'parsing'"
            @cancel="cancelBackupParsing"
          />
          <RecoveryArchiveEntryList
            :entries="recoveryArchiveEntries"
            :selected="selectedRecoveryArchiveEntry"
            :disabled="isBackupBusy"
            @review="reviewRecoveryArchiveEntry"
          />
          <template v-if="backupImportState === 'preview' && backupPreview">
            <BackupImportPreview
              v-model="importTarget"
              :preview="backupPreview"
              :exported-at="formatDate(backupPreview.exportedAt)"
              :edition-label="editionLabelFromBackup"
            />
            <ImportConfirmationActions
              @cancel="resetBackupPreview"
              @confirm="handleBackupConfirm"
            />
          </template>
          <DataImportResult
            :state="backupImportState"
            :success-title="$t('settings.data_management.import_success_title')"
            :success-description="$t('settings.data_management.import_success_description')"
            :error-title="$t('common.import_failed')"
            :error="backupImportError"
          />
        </div>
      </template>
    </GenericCard>
    <BugReportCard
      v-if="showBugReport"
      :backup="dataManagementSession.backup"
      :disabled="isAnyImportActive"
    />
  </template>
</template>
<script setup lang="ts">
  import GenericCard from '@/components/ui/GenericCard.vue';
  import BackupImportPreview from '@/features/settings/BackupImportPreview.vue';
  import BackupReadingStatus from '@/features/settings/BackupReadingStatus.vue';
  import BugReportCard from '@/features/settings/BugReportCard.vue';
  import DataImportResult from '@/features/settings/DataImportResult.vue';
  import { formatDate, useEditionLabel } from '@/features/settings/dataManagementShared';
  import ImportConfirmationActions from '@/features/settings/ImportConfirmationActions.vue';
  import RecoveryArchiveEntryList from '@/features/settings/RecoveryArchiveEntryList.vue';
  import RecoveryCopiesPanel from '@/features/settings/RecoveryCopiesPanel.vue';
  import { GAME_MODES, TRACKING_GAME_MODES, type GameMode } from '@/utils/constants';
  import { logger } from '@/utils/logger';
  import type { BackupImportTargetModes } from '@/composables/useDataBackup';
  import type { DataManagementSession } from '@/features/settings/useDataManagementSession';
  const { t } = useI18n({ useScope: 'global' });
  const props = defineProps<{
    session: DataManagementSession;
    visible: boolean;
    restoreOnly?: boolean;
    showBugReport: boolean;
    anyImportActive: boolean;
    anyImportPreviewActive: boolean;
    backupBusy: boolean;
  }>();
  const toast = useToast();
  const isAnyImportActive = toRef(() => props.anyImportActive);
  const isAnyImportPreviewActive = toRef(() => props.anyImportPreviewActive);
  const isBackupBusy = toRef(() => props.backupBusy);
  const dataManagementSession = props.session;
  const { isParsing: eftLogsIsParsing } = dataManagementSession.eftLogs;
  const {
    exportProgress,
    recoveryArchiveEntries,
    selectedRecoveryArchiveEntry,
    reviewRecoveryArchiveEntry,
    recoveryCopiesImport,
    exportError: backupExportError,
    importState: backupImportState,
    importPreview: backupPreview,
    importError: backupImportError,
    parseBackupFile,
    confirmBackupImport,
    resetImport: resetBackupImport,
  } = dataManagementSession.backup;
  const backupReadingLabel = computed(() =>
    backupImportState.value === 'parsing' ? t('settings.data_management.reading_backup') : ''
  );
  const backupFileInputRef = ref<HTMLInputElement | null>(null);
  const backupImportButtonRef = ref<{ $el?: HTMLElement } | null>(null);
  const importTarget = ref<GameMode | 'all'>('all');
  function resetBackupPreview() {
    importTarget.value = 'all';
    resetBackupImport();
  }
  function cancelBackupParsing() {
    resetBackupPreview();
    // Cancellation unmounts the focused control; return to the file picker.
    void nextTick(() => backupImportButtonRef.value?.$el?.focus());
  }
  async function handleExportProgress() {
    try {
      await exportProgress();
    } catch (err) {
      logger.error('DataManagementCard: exportProgress failed', err, backupExportError.value);
      if (!backupExportError.value) return;
      toast.add({
        title: t('settings.data_management.export_error_title'),
        description: backupExportError.value,
        color: 'error',
      });
    }
  }
  /** A superseded-progress file adds copies to Recovery copies instead of opening a preview. */
  function announceRecoveryCopiesImport() {
    const result = recoveryCopiesImport.value;
    if (!result) return;
    toast.add(
      result.added > 0
        ? {
            title: t(
              'settings.data_management.recovery_copies_added',
              { count: result.added },
              result.added
            ),
            color: 'success',
          }
        : { title: t('settings.data_management.recovery_copies_already_present'), color: 'info' }
    );
  }
  async function handleBackupFileChange(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    importTarget.value = 'all';
    await parseBackupFile(file);
    input.value = '';
    announceRecoveryCopiesImport();
  }
  const buildBackupImportSelection = (
    target: GameMode | 'all',
    hasSeasonalData: boolean
  ): BackupImportTargetModes => {
    const targetIncludes = (mode: GameMode): boolean => target === 'all' || target === mode;
    return {
      pvp: targetIncludes(GAME_MODES.PVP),
      pve: targetIncludes(GAME_MODES.PVE),
      seasonal:
        TRACKING_GAME_MODES.includes(GAME_MODES.SEASONAL) &&
        hasSeasonalData &&
        targetIncludes(GAME_MODES.SEASONAL),
    };
  };
  async function handleBackupConfirm() {
    const selection = buildBackupImportSelection(
      importTarget.value,
      backupPreview.value?.seasonal !== null
    );
    try {
      await confirmBackupImport(selection);
      if (backupImportState.value === 'success') {
        toast.add({
          title: t('settings.data_management.import_success_title', 'Backup Imported'),
          description: t(
            'settings.data_management.import_success_description',
            'Your progress data has been restored successfully.'
          ),
          color: 'success',
        });
      }
    } catch (error) {
      logger.error('[DataManagementCard] Backup import failed:', error);
      toast.add({
        title: t('settings.data_management.import_error_title', 'Backup Import Failed'),
        description: t(
          'settings.data_management.import_error_description',
          'Your backup could not be imported. Please try again.'
        ),
        color: 'error',
      });
    }
  }
  const getEditionLabel = useEditionLabel();
  const editionLabelFromBackup = computed(() => getEditionLabel(backupPreview.value?.gameEdition));
</script>
