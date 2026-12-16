<template>
  <UAlert
    v-if="isBlockedByOtherDataFlow"
    icon="i-mdi-progress-clock"
    color="warning"
    variant="soft"
    :title="$t('settings.data_management.active_flow_blocked_title')"
    :description="activeDataFlowBlockedDescription"
    class="mb-4"
  />
  <TarkovDevImportCard
    :visible="showProfileImport"
    :session="dataManagementSession"
    :any-import-active="isAnyImportActive"
    :import-blocked="progressImportBlocked"
    @tarkov-dev-imported="emit('tarkovDevImported', $event)"
  />
  <EftLogImportCard
    :visible="showLogImport"
    :session="dataManagementSession"
    :any-import-active="isAnyImportActive"
    :any-import-preview-active="isAnyImportPreviewActive"
    :import-blocked="progressImportBlocked"
  />
  <BackupRestoreCard
    :visible="showBackupTools"
    :session="dataManagementSession"
    :restore-only="props.restoreOnly"
    :show-bug-report="!props.restoreOnly && !isBlockedByOtherDataFlow"
    :any-import-active="isAnyImportActive"
    :any-import-preview-active="isAnyImportPreviewActive"
    :backup-busy="isBackupBusy"
  />
</template>
<script setup lang="ts">
  import { useProgressImportBlocked } from '@/composables/useGameModeSwitch';
  import BackupRestoreCard from '@/features/settings/BackupRestoreCard.vue';
  import EftLogImportCard from '@/features/settings/EftLogImportCard.vue';
  import TarkovDevImportCard from '@/features/settings/TarkovDevImportCard.vue';
  import {
    useDataManagementSession,
    type DataManagementSession,
  } from '@/features/settings/useDataManagementSession';
  import type { GameMode } from '@/utils/constants';
  type DataManagementView = 'all' | 'imports' | 'backup' | 'eft-logs' | 'tarkov-dev';
  const { t } = useI18n({ useScope: 'global' });
  const props = withDefaults(
    defineProps<{
      session?: DataManagementSession;
      restoreOnly?: boolean;
      view?: DataManagementView;
    }>(),
    {
      session: undefined,
      view: 'all',
    }
  );
  const emit = defineEmits<{
    tarkovDevImported: [payload: { mode: GameMode; modes?: GameMode[]; editionResolved: boolean }];
  }>();
  const progressImportBlocked = useProgressImportBlocked();
  const dataManagementSession = props.session ?? useDataManagementSession();
  const { importState: backupImportState, restoringSupersededProgress } =
    dataManagementSession.backup;
  const { importState: tarkovDevImportState } = dataManagementSession.tarkovDev;
  const { importState: eftLogsImportState, isParsing: eftLogsIsParsing } =
    dataManagementSession.eftLogs;
  const isTarkovDevImportPreviewActive = computed(() => tarkovDevImportState.value === 'preview');
  const isEftLogsPreviewActive = computed(() => eftLogsImportState.value === 'preview');
  type ActiveDataFlow = 'backup' | 'eft-logs' | 'tarkov-dev';
  const activeDataFlow = computed<ActiveDataFlow | null>(() => {
    if (tarkovDevImportState.value === 'loading' || isTarkovDevImportPreviewActive.value) {
      return 'tarkov-dev';
    }
    if (isEftLogsPreviewActive.value || eftLogsIsParsing.value) {
      return 'eft-logs';
    }
    if (backupImportState.value === 'preview' || backupImportState.value === 'parsing') {
      return 'backup';
    }
    return null;
  });
  const visibleDataFlows = computed<ActiveDataFlow[]>(() => {
    if (props.view === 'imports') return ['eft-logs', 'tarkov-dev'];
    if (props.view !== 'all') return [props.view];
    return ['backup', 'eft-logs', 'tarkov-dev'];
  });
  const isBlockedByOtherDataFlow = computed(
    () => activeDataFlow.value !== null && !visibleDataFlows.value.includes(activeDataFlow.value)
  );
  const activeDataFlowLabel = computed(() => {
    if (activeDataFlow.value === 'backup') return t('settings.data_management.flow_backup');
    if (activeDataFlow.value === 'eft-logs') return t('settings.data_management.flow_eft_logs');
    if (activeDataFlow.value === 'tarkov-dev') {
      return t('settings.data_management.flow_tarkov_dev');
    }
    return t('settings.data_management.flow_data');
  });
  const activeDataFlowBlockedDescription = computed(() =>
    t('settings.data_management.active_flow_blocked_description', {
      flow: activeDataFlowLabel.value,
    })
  );
  const isBackupOrEftLogsImportPreviewActive = computed(
    () => backupImportState.value === 'preview' || isEftLogsPreviewActive.value
  );
  const showProfileImport = computed(
    () =>
      visibleDataFlows.value.includes('tarkov-dev') &&
      !isBlockedByOtherDataFlow.value &&
      !isBackupOrEftLogsImportPreviewActive.value &&
      !eftLogsIsParsing.value
  );
  const showLogImport = computed(
    () =>
      visibleDataFlows.value.includes('eft-logs') &&
      !isBlockedByOtherDataFlow.value &&
      !isTarkovDevImportPreviewActive.value
  );
  const canShowBackup = computed(
    () => visibleDataFlows.value.includes('backup') && !isBlockedByOtherDataFlow.value
  );
  const showBackupTools = computed(
    () =>
      canShowBackup.value &&
      !isTarkovDevImportPreviewActive.value &&
      !isEftLogsPreviewActive.value &&
      !eftLogsIsParsing.value
  );
  const isAnyImportPreviewActive = computed(
    () => isBackupOrEftLogsImportPreviewActive.value || isTarkovDevImportPreviewActive.value
  );
  const isBackupBusy = computed(
    () => backupImportState.value === 'parsing' || restoringSupersededProgress.value
  );
  const isAnyImportActive = computed(
    () =>
      isAnyImportPreviewActive.value ||
      isBackupBusy.value ||
      tarkovDevImportState.value === 'loading' ||
      eftLogsIsParsing.value
  );
</script>
