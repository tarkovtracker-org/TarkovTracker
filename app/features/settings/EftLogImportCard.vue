<template>
  <GenericCard
    v-if="visible"
    id="eft-logs"
    class="scroll-mt-32 lg:scroll-mt-24"
    icon="mdi-folder-upload-outline"
    icon-color="info"
    highlight-color="info"
    :fill-height="false"
    :title="$t('settings.data_management.eft_logs_section_title')"
    title-classes="text-lg font-semibold"
  >
    <template #content>
      <div class="space-y-3 px-4 py-4">
        <p class="text-surface-500 text-sm">
          {{ $t('settings.data_management.eft_logs_section_description') }}
        </p>
        <template v-if="!isAnyImportPreviewActive && !eftLogsIsParsing">
          <EftLogDropzone
            ref="eftLogsDropzoneRef"
            :disabled="isAnyImportActive"
            :directory-picker-supported="rememberedLogsFolderSupported"
            :remembered-folder-name="rememberedLogsFolderName"
            :remembered-account-label="rememberedLogsAccountLabel"
            :last-synced-label="rememberedLogsLastSyncedLabel"
            :permission-state="rememberedLogsPermissionState"
            :folder-busy="rememberedLogsFolderBusy"
            :live-sync-enabled="rememberedLogsLiveSyncEnabled"
            :live-sync-status="rememberedLogsLiveSyncStatus"
            @select-files="handleEftLogsFiles"
            @link-folder="handleLinkEftLogsFolder"
            @sync-remembered="handleSyncRememberedEftLogs"
            @change-folder="handleChangeEftLogsFolder"
            @forget-folder="handleForgetEftLogsFolder"
            @toggle-live-sync="handleToggleEftLiveSync"
            @resume-live-sync="handleResumeEftLiveSync"
          />
          <EftLogsFolderHelp
            :folder-alert="eftLogsFolderAlert"
            :default-logs-path="eftDefaultLogsPath"
            :session-folder-example-path="eftSessionFolderExamplePath"
          />
        </template>
        <EftLogParseProgress
          :parsing="eftLogsIsParsing"
          :progress="eftLogsParseProgress"
          @cancel="cancelEftLogsParsing()"
        />
        <template v-if="eftLogsImportState === 'preview' && eftLogsPreview">
          <EftLogImportAccount
            v-model:editing="editingAccountAlias"
            v-model:alias-draft="accountAliasDraft"
            :multiple="eftLogsPreview.hasMultipleAccounts"
            :selected-account="eftLogsPreview.selectedAccount"
            :items="eftLogsAccountItems"
            :disabled="eftLogsEditLocked"
            :selected-label="eftLogsSelectedAccountBadge"
            @select="handleEftLogsAccountChange"
            @save-alias="saveAccountAlias"
            @edit-alias="beginEditAccountAlias"
          />
          <EftLogImportDeltaSummary
            :delta="eftLogsDelta"
            :offer-full-rescan="eftLogsOfferFullRescan"
            :disabled="eftLogsIsImporting"
            @full-rescan="handleFullEftLogsRescan"
          />
          <EftLogVersionFilter
            v-if="eftLogsAvailableVersions.length > 0"
            :versions="eftLogsAvailableVersions"
            :included="eftLogsIncludedVersions"
            :disabled="eftLogsEditLocked"
            :format-label="formatEftLogsVersionLabel"
            @toggle="handleEftLogsVersionToggle"
          />
          <EftLogImportPrestigeCutoff
            :selection="eftLogsSelection"
            :events="eftLogsPreviewEvents"
            :target-mode="eftLogsTargetMode"
            :prestige-cutoffs="eftLogsPrestigeCutoffs"
            :prestige-levels="eftLogsPreviewPrestigeLevels"
            :live-prestige-levels="trackerPrestigeLevels"
            :task-name="eftLogsTaskName"
            :disabled="eftLogsPrestigeCutoffLocked"
            @save-prestige-start="handleEftLogsSavePrestigeStart"
          />
          <EftLogImportControls
            v-if="(eftLogsPreview.events ?? []).length > 0"
            :model-value="eftLogsSelection"
            :events="eftLogsPreview.events ?? []"
            :target-mode="eftLogsTargetMode"
            :disabled="eftLogsEditLocked"
            @update:model-value="setEftLogsSelection"
          />
          <EftLogImportScanDetails
            :preview="eftLogsPreview"
            :completed-count="eftLogsCompletedCount"
            :active-count="eftLogsActiveCount"
            :mode-summary-label="eftLogsModeSummaryLabel"
            :unknown-count="eftLogsUnknownCount"
            :unknown-completed-task-ids="eftLogsUnknownCompletedTaskIds"
            :unknown-started-task-ids="eftLogsUnknownStartedTaskIds"
            :unknown-failed-task-ids="eftLogsUnknownFailedTaskIds"
            :format-task="formatEftLogsUnknownTask"
          />
          <EftLogImportConfirm
            v-model:target-mode="eftLogsTargetMode"
            :preview="eftLogsPreview"
            :failed-count="eftLogsFailedCount"
            :skipped-events-message="eftLogsSkippedEventsMessage"
            :preview-error="eftLogsPreviewError"
            :requires-manual-mode-selection="eftLogsRequiresManualModeSelection"
            :disabled-target-modes="eftLogsDisabledTargetModes"
            :effective-event-count="eftLogsEffectiveEvents.length"
            :selected-mode-label="eftLogsSelectedModeLabel"
            :is-importing="eftLogsIsImporting"
            :import-blocked="progressImportBlocked"
            :selection-invalid="eftLogsSelectionInvalid"
            :needs-save-retry="eftLogsNeedsSaveRetry"
            @cancel="resetEftLogsImport()"
            @confirm="handleEftLogsConfirm"
          />
        </template>
        <DataImportResult
          :state="eftLogsImportState"
          :success-title="$t('settings.log_import.success_title')"
          :success-description="
            $t('settings.log_import.success_description', {
              active_count: eftLogsActiveCount,
              complete_count: eftLogsCompletedCount,
              failed_count: eftLogsFailedCount,
            })
          "
          :error-title="$t('settings.log_import.error_title')"
          :error="eftLogsImportError"
        />
      </div>
    </template>
  </GenericCard>
</template>
<script setup lang="ts">
  import GenericCard from '@/components/ui/GenericCard.vue';
  import { eftLogAccountSuffix, useEftLogAccountNames } from '@/composables/useEftLogAccountNames';
  import DataImportResult from '@/features/settings/DataImportResult.vue';
  import { formatDate, useTrackerPrestigeLevels } from '@/features/settings/dataManagementShared';
  import EftLogDropzone from '@/features/settings/EftLogDropzone.vue';
  import EftLogImportAccount from '@/features/settings/EftLogImportAccount.vue';
  import EftLogImportConfirm from '@/features/settings/EftLogImportConfirm.vue';
  import EftLogImportControls from '@/features/settings/EftLogImportControls.vue';
  import EftLogImportDeltaSummary from '@/features/settings/EftLogImportDeltaSummary.vue';
  import EftLogImportPrestigeCutoff from '@/features/settings/EftLogImportPrestigeCutoff.vue';
  import EftLogImportScanDetails from '@/features/settings/EftLogImportScanDetails.vue';
  import EftLogParseProgress from '@/features/settings/EftLogParseProgress.vue';
  import EftLogsFolderHelp from '@/features/settings/EftLogsFolderHelp.vue';
  import EftLogVersionFilter from '@/features/settings/EftLogVersionFilter.vue';
  import { useEftLogLiveSyncStore } from '@/stores/useEftLogLiveSyncStore';
  import {
    useMetadataStore,
    type MetadataStore,
    type MetadataStoreTaskLookup,
  } from '@/stores/useMetadata';
  import { useTarkovStore } from '@/stores/useTarkov';
  import {
    GAME_MODES,
    TRACKING_GAME_MODES,
    getGameModeLabel,
    type GameMode,
  } from '@/utils/constants';
  import { computeEftLogsImportDelta } from '@/utils/eftLogImportDelta';
  import { hasInvalidEftLogCutoff, selectEftImportEvents } from '@/utils/eftLogImportSelection';
  import {
    hasOutsideSeasonEvents,
    isCurrentSeasonLogEvent,
    latestEftQuestEvents,
    isEligibleImportEvent,
    UNIDENTIFIED_LOG_ACCOUNT,
    type EftLogAccountSummary,
  } from '@/utils/eftLogQuestParser';
  import { logger } from '@/utils/logger';
  import type { EftLogsDirectoryHandle } from '@/composables/useRememberedEftLogsFolder';
  import type { DataManagementSession } from '@/features/settings/useDataManagementSession';
  const { t } = useI18n({ useScope: 'global' });
  const { $supabase } = useNuxtApp();
  const readEftLogsOwner = () => $supabase?.user?.id || null;
  const props = defineProps<{
    session: DataManagementSession;
    visible: boolean;
    anyImportActive: boolean;
    anyImportPreviewActive: boolean;
    importBlocked: boolean;
  }>();
  const toast = useToast();
  const tarkovStore = useTarkovStore();
  const metadataStore: MetadataStore = useMetadataStore();
  const progressImportBlocked = toRef(() => props.importBlocked);
  const isAnyImportActive = toRef(() => props.anyImportActive);
  const isAnyImportPreviewActive = toRef(() => props.anyImportPreviewActive);
  const dataManagementSession = props.session;
  const trackerPrestigeLevels = useTrackerPrestigeLevels();
  const currentImportableMode = (): GameMode => tarkovStore.getCurrentGameMode();
  const {
    isImporting: eftLogsIsImporting,
    needsSaveRetry: eftLogsNeedsSaveRetry,
    importState: eftLogsImportState,
    previewData: eftLogsPreview,
    importError: eftLogsImportError,
    isParsing: eftLogsIsParsing,
    parseProgress: eftLogsParseProgress,
    lastScanMeta: eftLogsSessionScanMeta,
    parseFiles: parseEftLogsFiles,
    parseDirectoryHandle: parseEftLogsDirectoryHandle,
    setIncludedVersions: setEftLogsIncludedVersions,
    setAccount: setEftLogsAccount,
    selection: eftLogsSelection,
    setSelection: setEftLogsSelection,
    prestigeCutoffs: eftLogsPrestigeCutoffs,
    previewPrestigeLevels: eftLogsPreviewPrestigeLevels,
    savePrestigeStart: saveEftLogsPrestigeStart,
    getCatalogTasks: getEftLogsCatalogTasks,
    confirmImport: confirmEftLogsImport,
    reset: resetEftLogsImport,
  } = dataManagementSession.eftLogs;
  const eftLogsSavingPrestigeStart = ref(false);
  const eftLogsPreviewEvents = computed(() => eftLogsPreview.value?.events ?? []);
  const eftLogsPrestigeCutoffLocked = computed(
    () => eftLogsEditLocked.value || eftLogsSavingPrestigeStart.value
  );
  function eftLogsTaskName(mode: GameMode, questId: string): string {
    return getEftLogsCatalogTasks(mode).find((task) => task.id === questId)?.name ?? questId;
  }
  async function handleEftLogsSavePrestigeStart(mode: GameMode): Promise<void> {
    eftLogsSavingPrestigeStart.value = true;
    try {
      const saved = await saveEftLogsPrestigeStart(mode);
      toast.add({
        title: saved
          ? t('settings.log_import.prestige_cutoff.saved')
          : t('settings.log_import.prestige_cutoff.save_error'),
        color: saved ? 'success' : 'error',
      });
    } finally {
      eftLogsSavingPrestigeStart.value = false;
    }
  }
  const eftLogsLastScanMeta = computed(
    () =>
      eftLogsSessionScanMeta?.value ?? {
        isIncremental: false,
        skippedOlderSessions: 0,
        totalSessionFolders: 0,
      }
  );
  const liveLogsSyncStore = useEftLogLiveSyncStore();
  const accountNames = useEftLogAccountNames(() => liveLogsSyncStore.prefs.accountAliases);
  const rememberedLogsFolderSupported = computed(() => liveLogsSyncStore.supported);
  const rememberedLogsFolderHandle = computed(() => liveLogsSyncStore.directory);
  const rememberedLogsFolderName = computed(() => liveLogsSyncStore.rememberedFolderName);
  const rememberedLogsPermissionState = computed(() => liveLogsSyncStore.permissionState);
  const rememberedLogsFolderBusy = computed(() => liveLogsSyncStore.folderBusy);
  const rememberedLogsLiveSyncEnabled = computed(() => liveLogsSyncStore.liveSyncEnabled);
  const rememberedLogsLiveSyncStatus = computed(() => liveLogsSyncStore.status);
  let rememberedLogsPreview: {
    directory: EftLogsDirectoryHandle;
    owner: string | null;
    startedAt: number;
  } | null = null;
  const eftLogsPermissionDenied = ref(false);
  const editingAccountAlias = ref(false);
  const accountAliasDraft = ref('');
  const eftLogsFolderAlert = computed(() => {
    if (eftLogsPermissionDenied.value) return t('settings.log_import.folder_access_denied');
    if (liveLogsSyncStore.folderError) return t('settings.log_import.folder_storage_error');
    return null;
  });
  const rememberedLogsLastSyncedLabel = computed(() => {
    const ts = liveLogsSyncStore.lastSyncedAt;
    return ts ? t('settings.log_import.last_synced_label', { time: formatDate(ts) }) : null;
  });
  const rememberedLogsAccountLabel = computed(() => {
    const pinnedId = liveLogsSyncStore.pinnedAccountId;
    if (!pinnedId || pinnedId === UNIDENTIFIED_LOG_ACCOUNT) return null;
    return formatIdentifiedAccountName(pinnedId);
  });
  watch(
    () => eftLogsPreview.value?.availableAccounts,
    (accounts) => {
      if (!accounts?.length) return;
      void accountNames.resolveAccounts(accounts.map((account) => account.id));
    },
    { immediate: true }
  );
  const eftLogsEditLocked = computed(() => eftLogsIsImporting.value || eftLogsNeedsSaveRetry.value);
  const eftLogsSelectionInvalid = computed(() =>
    eftLogsNeedsSaveRetry.value
      ? false
      : eftLogsHasOutsideSeasonEvents.value ||
        !eftLogsEffectiveEvents.value.length ||
        eftLogsInvalidDate.value
  );
  const eftDefaultLogsPath = computed(() => t('settings.log_import.default_path_value'));
  const eftSessionFolderExamplePath = computed(() =>
    t('settings.log_import.session_folder_example_path')
  );
  const eftLogsOfferFullRescan = computed(
    () =>
      eftLogsLastScanMeta.value.isIncremental &&
      eftLogsLastScanMeta.value.skippedOlderSessions > 0 &&
      Boolean(rememberedLogsFolderHandle.value)
  );
  const eftLogsDropzoneRef = ref<{ focusFolderButton?: () => void } | null>(null);
  const eftLogsTargetMode = ref<GameMode>();
  watch([eftLogsImportState, () => eftLogsPreview.value?.selectedAccount], () => {
    eftLogsTargetMode.value = undefined;
    editingAccountAlias.value = false;
  });
  const eftLogsDisabledTargetModes = computed(() =>
    TRACKING_GAME_MODES.filter(
      (mode) => eftLogsEditLocked.value || !eftLogsSelection.value.modes.includes(mode)
    )
  );
  const eftLogsNoQuestEventsError = computed(() =>
    t('settings.log_import.errors.no_quest_events_found')
  );
  const eftLogsNoNotificationLogsError = computed(() =>
    t('settings.log_import.errors.no_notification_logs_found')
  );
  const shouldShowEftLogsCleanupHelpToast = computed(
    () =>
      eftLogsImportState.value === 'error' &&
      (eftLogsImportError.value === eftLogsNoQuestEventsError.value ||
        eftLogsImportError.value === eftLogsNoNotificationLogsError.value)
  );
  /** Cancelling unmounts the Cancel button, so return focus to the picker it replaced. */
  function cancelEftLogsParsing() {
    resetEftLogsImport();
    void nextTick(() => eftLogsDropzoneRef.value?.focusFolderButton?.());
  }
  async function parseEftLogsFromDirectory(
    handle: EftLogsDirectoryHandle,
    options: { full: boolean; remembered?: boolean }
  ) {
    if (!parseEftLogsDirectoryHandle) return;
    liveLogsSyncStore.reloadPrefs();
    const remembered = options.remembered !== false && liveLogsSyncStore.directory === handle;
    rememberedLogsPreview = remembered
      ? { directory: handle, owner: readEftLogsOwner(), startedAt: Date.now() }
      : null;
    const since = options.full ? undefined : (liveLogsSyncStore.prefs.lastSyncedAt ?? undefined);
    await parseEftLogsDirectoryHandle(handle, {
      since,
      preferredAccountId: liveLogsSyncStore.pinnedAccountId,
      isIncremental: !options.full && since !== undefined,
    });
    if (shouldShowEftLogsCleanupHelpToast.value) {
      toast.add({
        title: t('settings.log_import.cleared_logs_toast_title'),
        description: t('settings.log_import.cleared_logs_toast_description'),
        color: 'info',
      });
    }
  }
  async function handleLinkEftLogsFolder(remember: boolean) {
    if (isAnyImportActive.value) return;
    eftLogsPermissionDenied.value = false;
    try {
      const handle = await liveLogsSyncStore.linkFolder({ remember });
      if (!handle) return;
      await parseEftLogsFromDirectory(handle, { full: true, remembered: remember });
    } catch (err) {
      logger.error('DataManagementCard: handleLinkEftLogsFolder failed', err);
    }
  }
  async function handleChangeEftLogsFolder(remember: boolean) {
    await handleLinkEftLogsFolder(remember);
  }
  async function handleSyncRememberedEftLogs(options: { full: boolean }) {
    const handle = liveLogsSyncStore.directory;
    if (!handle || isAnyImportActive.value) return;
    eftLogsPermissionDenied.value = false;
    try {
      const granted = await liveLogsSyncStore.ensureReadPermission(handle);
      if (!granted) {
        eftLogsPermissionDenied.value = true;
        return;
      }
      await parseEftLogsFromDirectory(handle, options);
    } catch (err) {
      logger.error('DataManagementCard: handleSyncRememberedEftLogs failed', err);
    }
  }
  async function handleFullEftLogsRescan() {
    resetEftLogsImport();
    await handleSyncRememberedEftLogs({ full: true });
  }
  async function handleForgetEftLogsFolder() {
    eftLogsPermissionDenied.value = false;
    await liveLogsSyncStore.forgetFolder();
  }
  async function handleToggleEftLiveSync(enabled: boolean) {
    eftLogsPermissionDenied.value = false;
    if (enabled) {
      const started = await liveLogsSyncStore.enableLiveSync();
      if (!started && liveLogsSyncStore.status === 'needs_permission') {
        eftLogsPermissionDenied.value = true;
      }
    } else {
      liveLogsSyncStore.disableLiveSync();
    }
  }
  async function handleResumeEftLiveSync() {
    eftLogsPermissionDenied.value = false;
    const resumed = await liveLogsSyncStore.resumeWithPermission();
    if (!resumed && liveLogsSyncStore.status === 'needs_permission') {
      eftLogsPermissionDenied.value = true;
    }
  }
  async function handleEftLogsFiles(files: File[]) {
    try {
      if (files.length === 0 || isAnyImportActive.value) return;
      rememberedLogsPreview = null;
      await parseEftLogsFiles(files);
      if (shouldShowEftLogsCleanupHelpToast.value) {
        toast.add({
          title: t('settings.log_import.cleared_logs_toast_title'),
          description: t('settings.log_import.cleared_logs_toast_description'),
          color: 'info',
        });
      }
    } catch (err) {
      logger.error('DataManagementCard: parseEftLogsFiles failed', err, eftLogsImportError.value);
    }
  }
  async function handleEftLogsFolderChange(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    await handleEftLogsFiles(files);
    input.value = '';
  }
  function handleEftLogsVersionToggle(version: string, enabled: boolean) {
    try {
      const nextVersions = new Set(eftLogsIncludedVersions.value);
      if (enabled) {
        nextVersions.add(version);
      } else {
        nextVersions.delete(version);
      }
      if (nextVersions.size === 0) return;
      setEftLogsIncludedVersions(Array.from(nextVersions));
    } catch (err) {
      logger.error(
        'DataManagementCard: setEftLogsIncludedVersions failed',
        err,
        eftLogsImportError.value
      );
    }
  }
  function handleEftLogsAccountChange(accountId: string) {
    try {
      setEftLogsAccount(accountId);
    } catch (err) {
      logger.error('DataManagementCard: setEftLogsAccount failed', err, eftLogsImportError.value);
    }
  }
  async function handleEftLogsConfirm() {
    if (eftLogsDestinationError.value) return;
    const preview = eftLogsPreview.value;
    const selectedAccount = preview?.selectedAccount ?? null;
    const advanceScan = canAdvanceEftLogScan(preview, selectedAccount);
    const source = rememberedLogsPreview;
    const owner = readEftLogsOwner();
    const resolvedKeys = resolvedUnknownLogEventKeys(preview);
    try {
      await confirmEftLogsImport(eftLogsTargetMode.value ?? currentImportableMode());
      if (eftLogsImportState.value === 'success' && owner === readEftLogsOwner()) {
        completeEftLogsSync(source, selectedAccount, advanceScan);
        liveLogsSyncStore.acknowledgeManualImport(resolvedKeys);
      }
    } catch (err) {
      logger.error(
        'DataManagementCard: confirmEftLogsImport failed',
        err,
        eftLogsImportError.value
      );
      return;
    }
  }
  function resolvedUnknownLogEventKeys(preview: typeof eftLogsPreview.value): string[] {
    const unknownKeys = new Set(
      (preview?.events ?? [])
        .filter((event) => event.mode === 'unknown')
        .map((event) => event.eventKey)
    );
    return eftLogsEffectiveEvents.value
      .map((event) => event.eventKey)
      .filter((key) => unknownKeys.has(key));
  }
  function canAdvanceEftLogScan(preview: typeof eftLogsPreview.value, account: string | null) {
    const accountCanAdvanceScan =
      !eftLogsLastScanMeta.value.isIncremental || account === liveLogsSyncStore.pinnedAccountId;
    return accountCanAdvanceScan && isCompleteEftLogSelection(preview);
  }
  function isCompleteEftLogSelection(preview: typeof eftLogsPreview.value) {
    return Boolean(
      preview &&
      !preview.hasMultipleAccounts &&
      preview.selectedAccount !== UNIDENTIFIED_LOG_ACCOUNT &&
      preview.availableVersions.length === preview.includedVersions.length &&
      latestEftQuestEvents(preview.events, eftLogsTargetMode.value).filter(isEligibleImportEvent)
        .length === eftLogsEffectiveEvents.value.length
    );
  }
  function completeEftLogsSync(
    source: typeof rememberedLogsPreview,
    account: string | null,
    advanceScan: boolean
  ) {
    if (source && source.owner !== readEftLogsOwner()) return;
    if (account && account !== UNIDENTIFIED_LOG_ACCOUNT)
      liveLogsSyncStore.setPinnedAccount(account);
    if (advanceScan) recordRememberedLogsSync(source);
  }
  function recordRememberedLogsSync(source: typeof rememberedLogsPreview) {
    if (!source || source.directory !== liveLogsSyncStore.directory) return;
    if (source.owner !== readEftLogsOwner()) return;
    liveLogsSyncStore.recordLastSynced(source.startedAt);
  }
  function formatIdentifiedAccountName(accountId: string): string {
    const resolved = accountNames.resolve(accountId);
    const suffix = eftLogAccountSuffix(accountId);
    return resolved
      ? t('settings.log_import.account_with_name', { name: resolved.nickname, suffix })
      : t('settings.log_import.account_label', { suffix });
  }
  /** Labels accounts by resolved nickname and short ID suffix only, never exposing full UIDs. */
  function formatEftLogsAccountLabel(account: EftLogAccountSummary): string {
    const name =
      account.id === UNIDENTIFIED_LOG_ACCOUNT
        ? t('settings.log_import.account_unidentified')
        : formatIdentifiedAccountName(account.id);
    const modes = (account.modes ?? []).map((mode) => t(getGameModeLabel(mode))).join(', ');
    const modePart = modes ? ` · ${modes}` : '';
    const lastSeen = account.lastSeen === null ? '' : ` · ${formatDate(account.lastSeen)}`;
    return `${name}${modePart} (${account.sessionCount})${lastSeen}`;
  }
  const eftLogsAccountItems = computed(() =>
    (eftLogsPreview.value?.availableAccounts ?? []).map((account) => ({
      value: account.id,
      label: formatEftLogsAccountLabel(account),
    }))
  );
  const selectedIdentifiedAccount = computed(() => {
    const selected = eftLogsPreview.value?.selectedAccount;
    if (!selected || selected === UNIDENTIFIED_LOG_ACCOUNT) return null;
    return (
      eftLogsPreview.value?.availableAccounts?.find((account) => account.id === selected) ?? null
    );
  });
  const eftLogsSelectedAccountBadge = computed(() => {
    const account = selectedIdentifiedAccount.value;
    if (!account) return null;
    const base = formatIdentifiedAccountName(account.id);
    const resolved = accountNames.resolve(account.id);
    const badges: string[] = [];
    if (resolved?.source === 'linked') badges.push(t('settings.log_import.account_linked_badge'));
    if (liveLogsSyncStore.pinnedAccountId === account.id) {
      badges.push(t('settings.log_import.account_pinned_badge'));
    }
    return badges.length > 0 ? `${base} (${badges.join(' · ')})` : base;
  });
  function beginEditAccountAlias() {
    const account = selectedIdentifiedAccount.value;
    if (!account) return;
    accountAliasDraft.value = liveLogsSyncStore.prefs.accountAliases[account.id] ?? '';
    editingAccountAlias.value = true;
  }
  function saveAccountAlias() {
    const account = selectedIdentifiedAccount.value;
    if (!account) return;
    liveLogsSyncStore.setAccountAlias(account.id, accountAliasDraft.value);
    editingAccountAlias.value = false;
  }
  const eftUnknownVersionKey = 'unknown';
  function formatEftLogsVersionLabel(version: string): string {
    const versionLabel =
      version === eftUnknownVersionKey ? t('settings.log_import.version_unknown') : version;
    const sessionCount = eftLogsVersionSessionCounts.value[version] ?? 0;
    return `${versionLabel} (${sessionCount})`;
  }
  function formatEftLogsUnknownTask(
    taskId: string,
    metadataSource: MetadataStoreTaskLookup = metadataStore
  ): string {
    const task =
      typeof metadataSource.getTaskById === 'function'
        ? metadataSource.getTaskById(taskId)
        : metadataSource.tasks?.find((candidate) => candidate.id === taskId);
    const taskName = typeof task?.name === 'string' ? task.name.trim() : '';
    if (!taskName) return taskId;
    return `${taskName} (${taskId})`;
  }
  /** Uses only eligible, in-season latest states for the selected destination's preview totals. */
  const eftLogsSelectedEvents = computed(() =>
    selectEftImportEvents(
      eftLogsPreview.value?.events ?? [],
      eftLogsSelection.value,
      eftLogsTargetMode.value
    )
  );
  const eftLogsEffectiveEvents = computed(() =>
    eftLogsSelectedEvents.value
      .filter(isEligibleImportEvent)
      .filter((event) => event.mode !== GAME_MODES.SEASONAL || isCurrentSeasonLogEvent(event))
  );
  /** Applies the confirmation guard before enabling a Seasonal import. */
  const eftLogsHasOutsideSeasonEvents = computed(() =>
    hasOutsideSeasonEvents(
      eftLogsSelectedEvents.value,
      eftLogsTargetMode.value ?? currentImportableMode()
    )
  );
  const eftLogsInvalidDate = computed(() =>
    hasInvalidEftLogCutoff(eftLogsSelection.value, eftLogsTargetMode.value)
  );
  /** Shows selection errors immediately while preserving application errors. */
  function eftLogsSelectionError(): string | null {
    if (eftLogsInvalidDate.value) return t('settings.log_import.errors.invalid_date');
    if (eftLogsHasOutsideSeasonEvents.value)
      return t('settings.log_import.errors.outside_active_season');
    if (
      eftLogsLastScanMeta.value.isIncremental &&
      eftLogsLastScanMeta.value.skippedOlderSessions > 0 &&
      eftLogsPreview.value?.events.length === 0
    )
      return null;
    if (!eftLogsEffectiveEvents.value.length)
      return t('settings.log_import.errors.empty_selection');
    return null;
  }
  const eftLogsDestinationError = computed(() => {
    if (!eftLogsRequiresManualModeSelection.value) return null;
    const target = eftLogsTargetMode.value;
    if (target && eftLogsSelection.value.modes.includes(target)) return null;
    return t('settings.log_import.errors.choose_unknown_mode');
  });
  const eftLogsPreviewError = computed(
    () => eftLogsImportError.value ?? eftLogsDestinationError.value ?? eftLogsSelectionError()
  );
  const eftLogsSelectedModeLabel = computed(
    () =>
      TRACKING_GAME_MODES.filter((mode) =>
        eftLogsEffectiveEvents.value.some((event) => event.mode === mode)
      )
        .map((mode) => t(getGameModeLabel(mode)))
        .join(' + ') || t('settings.log_import.no_modes')
  );
  const eftLogsCompletedCount = computed(
    () => eftLogsEffectiveEvents.value.filter((event) => event.status === 'completed').length
  );
  const eftLogsActiveCount = computed(
    () => eftLogsEffectiveEvents.value.filter((event) => event.status === 'started').length
  );
  const eftLogsFailedCount = computed(
    () => eftLogsEffectiveEvents.value.filter((event) => event.status === 'failed').length
  );
  const eftLogsDelta = computed(() => {
    const catalogsByMode = Object.fromEntries(
      TRACKING_GAME_MODES.map((mode) => [
        mode,
        getEftLogsCatalogTasks ? getEftLogsCatalogTasks(mode) : (metadataStore.tasks ?? []),
      ])
    );
    const progressByMode = Object.fromEntries(
      TRACKING_GAME_MODES.map((mode) => [mode, tarkovStore.getModeProgressData(mode)])
    );
    return computeEftLogsImportDelta({
      events: eftLogsPreview.value?.events ?? [],
      selection: eftLogsSelection.value,
      targetMode: eftLogsTargetMode.value,
      catalogsByMode,
      progressByMode,
    });
  });
  const eftLogsAvailableVersions = computed(() => eftLogsPreview.value?.availableVersions ?? []);
  const eftLogsIncludedVersions = computed(() => eftLogsPreview.value?.includedVersions ?? []);
  const eftLogsVersionSessionCounts = computed(
    () => eftLogsPreview.value?.versionSessionCounts ?? {}
  );
  /** Formats a nonzero skipped-event count using the appropriate singular or plural message. */
  const eftLogsSkippedClause = (kind: 'malformed' | 'seasonal', count: number) => {
    if (count <= 0) return '';
    return t(`settings.log_import.skipped_${kind}.${count === 1 ? 'single' : 'plural'}`, { count });
  };
  /** Combines only the applicable malformed-record and out-of-season warnings. */
  const eftLogsSkippedEventsMessage = computed(() => {
    const preview = eftLogsPreview.value;
    if (!preview) return '';
    const malformed = preview.parseErrorCount ?? 0;
    const seasonal = preview.skippedSeasonalEventCount ?? 0;
    return [
      eftLogsSkippedClause('malformed', malformed),
      eftLogsSkippedClause('seasonal', seasonal),
    ]
      .filter(Boolean)
      .join(' ');
  });
  /** Counts eligible raw mode buckets before the user routes unresolved events. */
  const eftLogsModeCount = (mode: GameMode | 'unknown') => {
    const preview = eftLogsPreview.value;
    if (!preview) return 0;
    return [
      preview.matchedTaskIdsByMode,
      preview.matchedStartedTaskIdsByMode,
      preview.matchedFailedTaskIdsByMode,
    ].reduce((count, buckets) => count + (buckets?.[mode]?.length ?? 0), 0);
  };
  const eftLogsUnknownCount = computed(() => eftLogsModeCount('unknown'));
  const eftLogsUnknownCompletedTaskIds = computed(
    () => eftLogsPreview.value?.matchedTaskIdsByMode?.unknown ?? []
  );
  const eftLogsUnknownStartedTaskIds = computed(
    () => eftLogsPreview.value?.matchedStartedTaskIdsByMode?.unknown ?? []
  );
  const eftLogsUnknownFailedTaskIds = computed(
    () => eftLogsPreview.value?.matchedFailedTaskIdsByMode?.unknown ?? []
  );
  const eftLogsRequiresManualModeSelection = computed(
    () => eftLogsUnknownCount.value > 0 && eftLogsSelection.value.modes.includes('unknown')
  );
  const eftLogsModeSummaryLabel = computed(() => {
    const labels = [GAME_MODES.PVP, GAME_MODES.PVE, GAME_MODES.SEASONAL]
      .filter((mode) => eftLogsModeCount(mode) > 0)
      .map((mode) => t(getGameModeLabel(mode)));
    return labels.length ? labels.join(' + ') : t('common.unknown');
  });
</script>
