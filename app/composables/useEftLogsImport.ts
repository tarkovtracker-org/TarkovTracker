import { useProgressImportClaim } from '@/composables/useGameModeSwitch';
import {
  useProgressImportAnalytics,
  type ProgressImportSurface,
} from '@/composables/useProgressImportAnalytics';
import { isFuturePrestigeStart, prestigeImportCutoffs } from '@/stores/tarkov/prestige';
import { captureStartupOwnership } from '@/stores/tarkov/startupOwnership';
import { useMetadataStore } from '@/stores/useMetadata';
import { useTarkovStore } from '@/stores/useTarkov';
import {
  configuredTraderUnlockTaskIds,
  TRACKING_GAME_MODES,
  isGameMode,
  type GameMode,
} from '@/utils/constants';
import { readEftLogDirectory, type EftLogDirectoryLike } from '@/utils/eftLogDirectoryReader';
import {
  EftLogArchiveError,
  readEftLogSources,
  type EftLogReadProgress,
} from '@/utils/eftLogFileReader';
import { EftLogImportBudgetError } from '@/utils/eftLogImportBudget';
import { loadEftImportTaskCatalog } from '@/utils/eftLogImportCatalog';
import {
  createEftLogImportSelection,
  hasInvalidEftLogCutoff,
  isInvalidEftLogCutoff,
  selectEftImportEvents,
  type EftLogImportSelection,
} from '@/utils/eftLogImportSelection';
import {
  applyAllModeImports,
  buildImportTaskSets,
  hasModeImports,
  restoreImportMode,
  type ImportTaskSets,
} from '@/utils/eftLogProgressApply';
import {
  hasOutsideSeasonEvents,
  isEftQuestEvidenceLogFileName,
  parseEftLogsForQuestImport,
  UNKNOWN_LOG_VERSION,
  type EftParsedLogFile,
  type EftQuestImportPreview,
  type EftQuestImportEvent,
} from '@/utils/eftLogQuestParser';
import { EftLogRecordSizeError } from '@/utils/eftLogRecordReader';
import { logger } from '@/utils/logger';
import { getCurrentSupabaseUserId } from '@/utils/userScopedStorage';
import type { Task } from '@/types/tarkov';
const UNKNOWN_MODE = 'unknown' as const;
export type EftLogsImportState = 'idle' | 'preview' | 'success' | 'error';
export interface EftLogsImportPreviewData extends EftQuestImportPreview {
  scannedEntries: number;
  sourceFileName: string;
}
export interface EftLogsScanMeta {
  isIncremental: boolean;
  skippedOlderSessions: number;
  totalSessionFolders: number;
}
export interface EftLogsDirectoryParseOptions {
  since?: number;
  preferredAccountId?: string | null;
  isIncremental?: boolean;
}
export interface UseEftLogsImportReturn {
  isImporting: Ref<boolean>;
  needsSaveRetry: Ref<boolean>;
  importError: Ref<string | null>;
  isParsing: Ref<boolean>;
  parseProgress: Ref<EftLogReadProgress>;
  importState: Ref<EftLogsImportState>;
  lastScanMeta: Ref<EftLogsScanMeta>;
  parseFile: (file: File) => Promise<void>;
  parseFiles: (files: File[]) => Promise<void>;
  parseDirectoryHandle: (
    handle: EftLogDirectoryLike,
    options?: EftLogsDirectoryParseOptions
  ) => Promise<void>;
  previewData: Ref<EftLogsImportPreviewData | null>;
  setIncludedVersions: (versions: string[]) => void;
  setAccount: (accountId: string) => void;
  selection: Ref<EftLogImportSelection>;
  setSelection: (selection: EftLogImportSelection) => void;
  prestigeCutoffs: Ref<Partial<Record<GameMode, number>>>;
  previewPrestigeLevels: Ref<Partial<Record<GameMode, number>>>;
  savePrestigeStart: (mode: GameMode) => Promise<boolean>;
  getCatalogTasks: (mode: GameMode) => readonly Task[];
  confirmImport: (targetMode: GameMode) => Promise<void>;
  reset: () => void;
}
interface EftLogsImportErrorValues {
  [key: string]: string | number;
}
class EftLogsImportError extends Error {
  key: string;
  values?: EftLogsImportErrorValues;
  constructor(key: string, values?: EftLogsImportErrorValues) {
    super(key);
    this.key = key;
    this.values = values;
    this.name = 'EftLogsImportError';
  }
}
type TranslationFn = (key: string, values?: Record<string, unknown>) => string;
/** Creates an error with a translation key and interpolation values for the import UI. */
function createImportError(key: string, values?: EftLogsImportErrorValues): EftLogsImportError {
  return new EftLogsImportError(key, values);
}
/** Maps parser safety/format errors to localized UI messages. */
function translateReadError(error: unknown, t: TranslationFn): string | null {
  if (error instanceof EftLogRecordSizeError) {
    return t('settings.log_import.errors.record_too_large', { path: error.path });
  }
  if (error instanceof EftLogImportBudgetError)
    return t('settings.log_import.errors.budget_exceeded');
  if (error instanceof EftLogArchiveError) return t('settings.log_import.errors.invalid_archive');
  return null;
}
/** Translates known import errors and preserves useful messages from unexpected failures. */
function normalizeErrorMessage(error: unknown, t: TranslationFn): string {
  if (error instanceof EftLogsImportError) {
    return t(error.key, error.values);
  }
  const readError = translateReadError(error, t);
  if (readError) return readError;
  if (error instanceof Error && error.message.trim().length) {
    return error.message;
  }
  return t('settings.log_import.errors.parse_failed');
}
/** Extracts a known major release number for the initial version selection. */
function parseVersionMajor(version: string): number | null {
  if (version === UNKNOWN_LOG_VERSION) return null;
  const [majorPart] = version.split('.');
  const major = Number.parseInt(majorPart ?? '', 10);
  if (!Number.isFinite(major)) return null;
  return major;
}
/** Defaults to the latest known major release while keeping all versions available for selection. */
function selectDefaultIncludedVersions(availableVersions: string[]): string[] {
  if (availableVersions.length === 0) return [];
  const knownVersions = availableVersions.filter((version) => version !== UNKNOWN_LOG_VERSION);
  if (knownVersions.length === 0) {
    return [UNKNOWN_LOG_VERSION];
  }
  const knownMajors = knownVersions
    .map((version) => parseVersionMajor(version))
    .filter((major): major is number => major !== null);
  if (knownMajors.length === 0) {
    return [knownVersions[0]!];
  }
  const latestMajor = Math.max(...knownMajors);
  const latestMajorVersions = knownVersions.filter(
    (version) => parseVersionMajor(version) === latestMajor
  );
  if (latestMajorVersions.length > 0) {
    return latestMajorVersions;
  }
  return [knownVersions[0]!];
}
function captureImportOwner() {
  const owner = getCurrentSupabaseUserId();
  const ownsGeneration = captureStartupOwnership();
  return () => ownsGeneration() && getCurrentSupabaseUserId() === owner;
}
/** Coordinates bounded log reading, isolated metadata loading, preview selection, and guarded progress application. */
export function useEftLogsImport(
  surface: ProgressImportSurface = 'settings'
): UseEftLogsImportReturn {
  const analytics = useProgressImportAnalytics('eft_logs', surface);
  const { t } = useI18n({ useScope: 'global' });
  const metadataStore = useMetadataStore();
  const tarkovStore = useTarkovStore();
  const claimImport = useProgressImportClaim();
  const isImporting = ref(false);
  const needsSaveRetry = ref(false);
  const importState = ref<EftLogsImportState>('idle');
  const previewData = ref<EftLogsImportPreviewData | null>(null);
  const importError = ref<string | null>(null);
  const isParsing = ref(false);
  const parseProgress = ref<EftLogReadProgress>({ bytesRead: 0, totalBytes: 0 });
  const sourceFiles = shallowRef<EftParsedLogFile[]>([]);
  const selectedVersions = ref<string[]>([]);
  const selection = ref<EftLogImportSelection>(createEftLogImportSelection());
  /** Each persistent mode's prestige start, captured when the preview opens; seeds the cutoffs. */
  const prestigeCutoffs = ref<Partial<Record<GameMode, number>>>({});
  /** Prestige levels when the preview opened; a saved cutoff must still describe the same run. */
  const previewPrestigeLevels = ref<Partial<Record<GameMode, number>>>({});
  const requestedAccount = ref<string | undefined>(undefined);
  const sourceFileName = ref(t('settings.log_import.selected_files'));
  const scannedEntriesCount = ref(0);
  const emptyScanMeta = (): EftLogsScanMeta => ({
    isIncremental: false,
    skippedOlderSessions: 0,
    totalSessionFolders: 0,
  });
  const lastScanMeta = ref<EftLogsScanMeta>(emptyScanMeta());
  let parseFilesRequestId = 0;
  let ownsPreview = () => false;
  let activeRead: AbortController | null = null;
  let catalogs = new Map<GameMode, Task[]>();
  function getTaskIds(): string[] {
    return [...new Set([...catalogs.values()].flatMap((tasks) => tasks.map((task) => task.id)))];
  }
  function getCatalogTasks(mode: GameMode): readonly Task[] {
    return catalogs.get(mode) ?? metadataStore.tasks ?? [];
  }
  const isRecoveryCompletion = (event: EftQuestImportEvent): boolean =>
    event.status === 'completed' &&
    [...catalogs.keys()].some(
      (mode) =>
        (event.mode === UNKNOWN_MODE || event.mode === mode) &&
        configuredTraderUnlockTaskIds(mode).includes(event.questId)
    );
  /** Rebuilds the preview against the loaded destination catalogs and selected log versions. */
  function buildPreviewData(taskIds: string[]): EftLogsImportPreviewData {
    const parsed = parseEftLogsForQuestImport(sourceFiles.value, taskIds, {
      includedVersions: selectedVersions.value,
      account: requestedAccount.value,
      taskIdsByMode: Object.fromEntries(
        [...catalogs].map(([mode, tasks]) => [mode, tasks.map((task) => task.id)])
      ),
      completedTaskIdsByMode: Object.fromEntries(
        [...catalogs.keys()].map((mode) => [mode, configuredTraderUnlockTaskIds(mode)])
      ),
    });
    return {
      ...parsed,
      scannedEntries: scannedEntriesCount.value,
      sourceFileName: sourceFileName.value,
    };
  }
  function canEditPreview(): boolean {
    if (isImporting.value || importState.value !== 'preview') return false;
    if (ownsPreview()) return true;
    reset();
    return false;
  }
  /** Re-imported logs skip a previous prestige run by default; the preview lists what is skipped. */
  function createPreviewSelection(events: EftQuestImportEvent[]): EftLogImportSelection {
    prestigeCutoffs.value = prestigeImportCutoffs(tarkovStore.$state);
    previewPrestigeLevels.value = readPrestigeLevels();
    return createEftLogImportSelection(events, prestigeCutoffs.value);
  }
  const readPrestigeLevels = (): Partial<Record<GameMode, number>> => ({
    pvp: tarkovStore.$state.pvp.prestigeLevel ?? 0,
    pve: tarkovStore.$state.pve.prestigeLevel ?? 0,
  });
  /** Whether the preview's cutoff for `mode` can become that mode's prestige start time. */
  function savablePrestigeCutoff(mode: GameMode): number | null {
    const cutoff = selection.value.since[mode];
    if (cutoff === undefined || isInvalidEftLogCutoff(cutoff)) return null;
    // A cutoff chosen for one run must not become the start time of a run archived since then.
    if (readPrestigeLevels()[mode] !== previewPrestigeLevels.value[mode]) return null;
    return isFuturePrestigeStart(cutoff, Date.now()) ? null : cutoff;
  }
  /** Stores the preview's cutoff for `mode` as that mode's prestige start time. */
  async function savePrestigeStart(mode: GameMode): Promise<boolean> {
    if (!canEditPreview() || needsSaveRetry.value) return false;
    const cutoff = savablePrestigeCutoff(mode);
    if (cutoff === null) return false;
    try {
      await tarkovStore.setPrestigeStartedAt(mode, cutoff);
    } catch (error) {
      logger.error('[EftLogsImport] Failed to save prestige start time:', error);
      return false;
    }
    prestigeCutoffs.value = { ...prestigeCutoffs.value, [mode]: cutoff };
    return true;
  }
  /** Copies transient selections so caller mutations cannot change an in-flight import. */
  function setSelection(next: EftLogImportSelection): void {
    if (!canEditPreview() || needsSaveRetry.value) return;
    selection.value = {
      modes: [...next.modes],
      statuses: [...next.statuses],
      since: { ...next.since },
    };
    importError.value = null;
  }
  /** Updates a preview selection only while no import is applying. */
  function setIncludedVersions(versions: string[]): void {
    if (!canEditPreview() || needsSaveRetry.value) return;
    if (!previewData.value) return;
    const availableSet = new Set(previewData.value.availableVersions);
    const normalized = Array.from(new Set(versions)).filter((version) => availableSet.has(version));
    if (normalized.length === 0) return;
    selectedVersions.value = normalized;
    previewData.value = buildPreviewData(getTaskIds());
    importError.value = null;
  }
  /** Switches the account whose sessions are previewed and resets versions to that account's defaults. */
  function setAccount(accountId: string): void {
    if (!canEditPreview() || needsSaveRetry.value) return;
    const preview = previewData.value;
    if (!preview || preview.selectedAccount === accountId) return;
    if (!preview.availableAccounts.some((account) => account.id === accountId)) return;
    requestedAccount.value = accountId;
    selectedVersions.value = [];
    const switched = buildPreviewData(getTaskIds());
    const defaults = selectDefaultIncludedVersions(switched.availableVersions);
    selectedVersions.value = defaults.length > 0 ? defaults : switched.availableVersions;
    previewData.value = buildPreviewData(getTaskIds());
    selection.value = createPreviewSelection(previewData.value.events);
    importError.value = null;
  }
  /** Invalidates pending parsing and clears transient import state unless progress application is active. */
  function reset(): void {
    if (isImporting.value) return;
    needsSaveRetry.value = false;
    parseFilesRequestId++;
    ownsPreview = () => false;
    activeRead?.abort();
    activeRead = null;
    catalogs = new Map();
    importState.value = 'idle';
    previewData.value = null;
    importError.value = null;
    sourceFiles.value = [];
    selectedVersions.value = [];
    selection.value = createEftLogImportSelection();
    prestigeCutoffs.value = {};
    previewPrestigeLevels.value = {};
    requestedAccount.value = undefined;
    sourceFileName.value = t('settings.log_import.selected_files');
    scannedEntriesCount.value = 0;
    lastScanMeta.value = emptyScanMeta();
    isParsing.value = false;
    parseProgress.value = { bytesRead: 0, totalBytes: 0 };
  }
  function classifyReadFailure(error: unknown): Parameters<typeof analytics.failed>[0] {
    if (error instanceof EftLogsImportError) return 'missing_metadata';
    if (error instanceof EftLogImportBudgetError) return 'import_limit_exceeded';
    if (error instanceof EftLogRecordSizeError) return 'file_too_large';
    return 'parse_failed';
  }
  interface LoadedSourcesPayload {
    sources: EftParsedLogFile[];
    scanned: number;
    label: string;
    scanMeta: EftLogsScanMeta;
    preferredAccountId?: string | null;
  }
  function commitIncrementalEmptyPreview(
    importFiles: EftParsedLogFile[],
    scannedEntries: number,
    label: string
  ): void {
    sourceFiles.value = importFiles;
    scannedEntriesCount.value = scannedEntries;
    sourceFileName.value = label;
    selectedVersions.value = [];
    previewData.value = buildPreviewData(getTaskIds());
    selection.value = createPreviewSelection(previewData.value.events);
    importState.value = 'preview';
    analytics.preview();
  }
  type ParsedLogImport = ReturnType<typeof parseEftLogsForQuestImport>;
  async function loadPreviewCatalogs(parsed: ParsedLogImport) {
    const modes = new Set<GameMode>();
    for (const event of parsed.events) {
      if (event.mode === UNKNOWN_MODE) TRACKING_GAME_MODES.forEach((mode) => modes.add(mode));
      else if (TRACKING_GAME_MODES.includes(event.mode)) modes.add(event.mode);
    }
    return Promise.all(
      [...modes].map(async (mode) => {
        try {
          return [mode, await loadEftImportTaskCatalog(mode)] as const;
        } catch {
          throw createImportError('settings.log_import.errors.task_metadata_not_loaded');
        }
      })
    );
  }
  function validatePreviewEvents(
    parsed: ParsedLogImport,
    { sources, scanned, label }: LoadedSourcesPayload,
    isCaughtUpIncremental: boolean
  ): boolean {
    if (
      parsed.dedupedCompletionEventCount === 0 &&
      parsed.dedupedStartedEventCount === 0 &&
      parsed.dedupedFailedEventCount === 0
    ) {
      if (isCaughtUpIncremental && parsed.skippedSeasonalEventCount === 0) {
        commitIncrementalEmptyPreview(sources, scanned, label);
        return false;
      }
      importState.value = 'error';
      const [message, reason] = parsed.skippedSeasonalEventCount
        ? (['outside_active_season', 'outside_active_season'] as const)
        : (['no_quest_events_found', 'no_matching_progress'] as const);
      importError.value = t(`settings.log_import.errors.${message}`);
      analytics.failed(reason);
      return false;
    }
    const catalogIds = new Set(getTaskIds());
    if (
      !parsed.events.some((event) => catalogIds.has(event.questId) || isRecoveryCompletion(event))
    ) {
      importState.value = 'error';
      importError.value = t('settings.log_import.errors.no_matching_tasks_found');
      analytics.failed('no_matching_progress');
      return false;
    }
    return true;
  }
  function initializePreview({
    sources: importFiles,
    scanned: scannedEntries,
    label,
    preferredAccountId,
  }: LoadedSourcesPayload) {
    sourceFiles.value = importFiles;
    scannedEntriesCount.value = scannedEntries;
    sourceFileName.value = label;
    selectedVersions.value = [];
    const initial = buildPreviewData(getTaskIds());
    if (
      preferredAccountId &&
      initial.availableAccounts.some((account) => account.id === preferredAccountId)
    ) {
      requestedAccount.value = preferredAccountId;
    }
    const accountPreview = requestedAccount.value ? buildPreviewData(getTaskIds()) : initial;
    const defaults = selectDefaultIncludedVersions(accountPreview.availableVersions);
    selectedVersions.value = defaults.length > 0 ? defaults : accountPreview.availableVersions;
    previewData.value = buildPreviewData(getTaskIds());
    selection.value = createPreviewSelection(previewData.value.events);
    importState.value = 'preview';
    analytics.preview();
  }
  function parsePreviewSources(
    { sources: importFiles, scanned: scannedEntries, label }: LoadedSourcesPayload,
    isCaughtUpIncremental: boolean
  ): ParsedLogImport | null {
    const tasks = metadataStore.tasks;
    if (!Array.isArray(tasks) || tasks.length === 0) {
      importState.value = 'error';
      importError.value = t('settings.log_import.errors.task_metadata_not_loaded');
      analytics.failed('missing_metadata');
      return null;
    }
    if (!importFiles.some((file) => isEftQuestEvidenceLogFileName(file.name))) {
      if (isCaughtUpIncremental) {
        commitIncrementalEmptyPreview(importFiles, scannedEntries, label);
        return null;
      }
      importState.value = 'error';
      importError.value = t('settings.log_import.errors.no_notification_logs_found');
      analytics.failed('missing_logs');
      return null;
    }
    const taskIds = tasks.map((task) => task.id);
    return parseEftLogsForQuestImport(importFiles, taskIds, { account: null });
  }
  async function executeReadSession(
    read: (
      signal: AbortSignal,
      onProgress: (progress: EftLogReadProgress) => void
    ) => Promise<LoadedSourcesPayload>
  ): Promise<void> {
    if (isImporting.value) return;
    reset();
    const requestId = parseFilesRequestId;
    const ownsRequest = captureImportOwner();
    ownsPreview = ownsRequest;
    const isActiveRequest = () => requestId === parseFilesRequestId && ownsRequest();
    analytics.started();
    const controller = new AbortController();
    activeRead = controller;
    isParsing.value = true;
    try {
      const payload = await read(controller.signal, (progress) => {
        if (isActiveRequest()) parseProgress.value = progress;
      });
      if (!isActiveRequest()) return;
      const { scanMeta } = payload;
      lastScanMeta.value = scanMeta;
      const isCaughtUpIncremental = scanMeta.isIncremental && scanMeta.skippedOlderSessions > 0;
      const parsed = parsePreviewSources(payload, isCaughtUpIncremental);
      if (!parsed) return;
      const loadedCatalogs = await loadPreviewCatalogs(parsed);
      if (!isActiveRequest()) return;
      catalogs = new Map(loadedCatalogs);
      if (!validatePreviewEvents(parsed, payload, isCaughtUpIncremental)) return;
      initializePreview(payload);
    } catch (error) {
      if (!isActiveRequest()) return;
      importState.value = 'error';
      importError.value = normalizeErrorMessage(error, t);
      analytics.failed(classifyReadFailure(error));
      logger.error('[EftLogsImport] Parse error:', error);
    } finally {
      finishParsing(requestId);
    }
  }
  /** Streams selected sources with cancellation and loads all catalogs before previewing. */
  async function parseFiles(files: File[]): Promise<void> {
    if (isImporting.value) return;
    if (!Array.isArray(files) || files.length === 0) {
      reset();
      analytics.started();
      analytics.failed('invalid_input');
      importState.value = 'error';
      importError.value = t('settings.log_import.errors.no_files_selected');
      return;
    }
    const label =
      files.length === 1
        ? (files[0]?.name ?? t('settings.log_import.selected_files'))
        : t('settings.log_import.selected_files_count', { count: files.length });
    await executeReadSession(async (signal, onProgress) => {
      const { sources, scanned } = await readEftLogSources(files, { signal, onProgress });
      return { sources, scanned, label, scanMeta: emptyScanMeta() };
    });
  }
  /** Streams a linked Logs directory handle directly, optionally skipping sessions older than `since`. */
  async function parseDirectoryHandle(
    handle: EftLogDirectoryLike,
    options: EftLogsDirectoryParseOptions = {}
  ): Promise<void> {
    await executeReadSession(async (signal, onProgress) => {
      const result = await readEftLogDirectory(handle, {
        since: options.since,
        signal,
        onProgress,
      });
      return {
        sources: result.sources,
        scanned: result.scanned,
        label: handle.name,
        scanMeta: {
          isIncremental: Boolean(options.isIncremental),
          skippedOlderSessions: result.skippedOlderSessions,
          totalSessionFolders: result.totalSessionFolders,
        },
        preferredAccountId: options.preferredAccountId,
      };
    });
  }
  function finishParsing(requestId: number): void {
    if (requestId !== parseFilesRequestId) return;
    if (!ownsPreview()) {
      reset();
      return;
    }
    isParsing.value = false;
    activeRead = null;
  }
  /** Routes a single selected file through the same guarded multi-source import flow. */
  async function parseFile(file: File): Promise<void> {
    await parseFiles([file]);
  }
  /** Rejects invalid cutoffs and selected Seasonal history without changing the editable preview. */
  function validateSelectedHistory(
    preview: EftLogsImportPreviewData,
    targetMode: GameMode
  ): boolean {
    if (hasInvalidEftLogCutoff(selection.value, targetMode)) {
      importError.value = t('settings.log_import.errors.invalid_date');
      analytics.failed('invalid_input');
      return false;
    }
    if (
      hasOutsideSeasonEvents(
        selectEftImportEvents(preview.events, selection.value, targetMode),
        targetMode
      )
    ) {
      importError.value = t('settings.log_import.errors.outside_active_season');
      analytics.failed('outside_active_season');
      return false;
    }
    return true;
  }
  /** Validates the destination, Seasonal date constraints, and eligible task sets before any mutation. */
  function validateImport(
    preview: EftLogsImportPreviewData,
    targetMode: GameMode
  ): ImportTaskSets | null {
    if (!isGameMode(targetMode)) {
      importState.value = 'error';
      importError.value = t('settings.log_import.errors.invalid_mode');
      analytics.failed('mode_unavailable');
      return null;
    }
    if (!validateSelectedHistory(preview, targetMode)) return null;
    const taskSets = buildImportTaskSets(preview.events, targetMode, selection.value);
    if (!TRACKING_GAME_MODES.some((mode) => hasModeImports(taskSets, mode))) {
      importError.value = t('settings.log_import.errors.empty_selection');
      analytics.failed('empty_selection');
      return null;
    }
    return taskSets;
  }
  /** Prevents concurrent application and restores the original progress mode before reporting the result. */
  async function confirmImport(targetMode: GameMode): Promise<void> {
    if (!canEditPreview()) return;
    if (needsSaveRetry.value) {
      await applySelection(null);
      return;
    }
    const preview = previewData.value;
    if (!preview) return;
    const taskSets = validateImport(preview, targetMode);
    if (!taskSets) return;
    await applySelection(taskSets);
  }
  async function applyProgress(taskSets: ImportTaskSets, ownsSession: () => boolean) {
    const originalMode = tarkovStore.getCurrentGameMode();
    const applied = await applyAllModeImports(
      tarkovStore,
      catalogs,
      originalMode,
      taskSets,
      ownsSession
    );
    if (!ownsSession()) return;
    const failure = await restoreImportMode(
      tarkovStore,
      applied.activeMode,
      originalMode,
      applied.error
    );
    if (failure) throw failure;
  }
  async function saveImportedProgress(ownsSession: () => boolean) {
    if (!ownsSession()) return;
    needsSaveRetry.value = true;
    if (!(await tarkovStore.saveProgressNow()))
      throw new Error('Cloud save did not confirm the log import');
  }
  async function applySelection(taskSets: ImportTaskSets | null) {
    const releaseImport = claimImport();
    if (!releaseImport) return;
    const ownsSession = ownsPreview;
    isImporting.value = true;
    analytics.apply();
    try {
      if (taskSets) await applyProgress(taskSets, ownsSession);
      await saveImportedProgress(ownsSession);
      if (ownsSession()) finishImport(null);
    } catch (error) {
      if (ownsSession()) finishImport(error);
    } finally {
      isImporting.value = false;
      releaseImport();
      if (!ownsSession()) reset();
    }
  }
  /** Converts the completed application result into a translated error or success state. */
  function finishImport(importFailure: unknown): void {
    if (importFailure) {
      if (needsSaveRetry.value) {
        importError.value = t('settings.log_import.errors.save_not_confirmed');
        analytics.failed('save_unconfirmed');
        logger.error('[EftLogsImport] Save error:', importFailure);
        return;
      }
      importState.value = 'error';
      importError.value = t('settings.log_import.errors.apply_import_failed');
      analytics.failed('apply_failed');
      logger.error('[EftLogsImport] Import error:', importFailure);
      return;
    }
    needsSaveRetry.value = false;
    importState.value = 'success';
    importError.value = null;
    analytics.saved(getCurrentSupabaseUserId() !== null);
  }
  return {
    isImporting,
    needsSaveRetry,
    isParsing,
    parseProgress,
    importError,
    importState,
    lastScanMeta,
    parseFile,
    parseFiles,
    parseDirectoryHandle,
    previewData,
    setIncludedVersions,
    setAccount,
    selection,
    setSelection,
    prestigeCutoffs,
    previewPrestigeLevels,
    savePrestigeStart,
    getCatalogTasks,
    confirmImport,
    reset,
  };
}
