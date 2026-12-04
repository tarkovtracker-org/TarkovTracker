import { useProgressImportClaim } from '@/composables/useGameModeSwitch';
import {
  useProgressImportAnalytics,
  type ProgressImportSurface,
} from '@/composables/useProgressImportAnalytics';
import { captureStartupOwnership } from '@/stores/tarkov/startupOwnership';
import { useMetadataStore } from '@/stores/useMetadata';
import { useTarkovStore } from '@/stores/useTarkov';
import {
  configuredTraderUnlockTaskIds,
  GAME_MODE_VALUES,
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
  selectEftImportEvents,
  type EftLogImportSelection,
} from '@/utils/eftLogImportSelection';
import {
  hasOutsideSeasonEvents,
  isEligibleImportEvent,
  isEftQuestEvidenceLogFileName,
  knownQuestEventTime,
  parseEftLogsForQuestImport,
  UNKNOWN_LOG_VERSION,
  type EftParsedLogFile,
  type EftQuestImportPreview,
  type EftQuestImportEvent,
} from '@/utils/eftLogQuestParser';
import { EftLogRecordSizeError } from '@/utils/eftLogRecordReader';
import { logger } from '@/utils/logger';
import { importedAcceptanceSignature } from '@/utils/shiftingBalanceAcceptance';
import { otherRequirementsSignature } from '@/utils/taskOtherRequirements';
import {
  applyTaskAvailabilityRequirements,
  completeTaskForProgress,
  failTaskForProgress,
  recordImpliedStoryObjectives,
} from '@/utils/taskProgress';
import { getCompletionFlags } from '@/utils/taskStatus';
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
type ImportTaskIds = Record<GameMode, Set<string>>;
type ImportTaskSets = {
  completed: ImportTaskIds;
  completedAt: Record<GameMode, Map<string, number>>;
  started: ImportTaskIds;
  failed: ImportTaskIds;
};
/** Reports whether any authoritative task state will be applied to a destination. */
const hasModeImports = (sets: ImportTaskSets, mode: GameMode) =>
  [sets.completed[mode], sets.started[mode], sets.failed[mode]].some((ids) => ids.size > 0);
/** Reconciles routed events into disjoint completion, start, and failure sets for every mode. */
const buildImportTaskSets = (
  preview: EftLogsImportPreviewData,
  targetMode: GameMode,
  selection: EftLogImportSelection
): ImportTaskSets => {
  const create = (): ImportTaskIds => ({ pvp: new Set(), pve: new Set(), seasonal: new Set() });
  const completedAt: ImportTaskSets['completedAt'] = {
    pvp: new Map(),
    pve: new Map(),
    seasonal: new Map(),
  };
  const sets = { completed: create(), started: create(), failed: create(), completedAt };
  for (const event of selectEftImportEvents(preview.events, selection, targetMode)) {
    if (!isEligibleImportEvent(event)) continue;
    sets[event.status][event.mode].add(event.questId);
    const time = knownQuestEventTime(event);
    if (event.status === 'completed' && time !== null)
      completedAt[event.mode].set(event.questId, time);
  }
  return sets;
};
/** Applies completion requirements without overriding explicit imported states or existing completions. */
const applyCompletedImports = (
  store: ReturnType<typeof useTarkovStore>,
  tasksMap: Map<string, Task>,
  completedTaskIds: Set<string>,
  completedAt: ReadonlyMap<string, number>,
  explicitOtherStates: Set<string>
) => {
  const processedCompleted = new Set<string>();
  const processedFailed = new Set<string>();
  const recordCompletionTime = (taskId: string, latestPossibleCompletion?: number) => {
    const observedAt = completedAt.get(taskId) ?? latestPossibleCompletion;
    if (observedAt !== undefined && !explicitOtherStates.has(taskId))
      store.recordEftQuestCompletionTime(taskId, observedAt);
  };
  const completeTask = (taskId: string, latestPossibleCompletion?: number) => {
    const task = tasksMap.get(taskId);
    if (!task) return;
    if (processedCompleted.has(taskId) || explicitOtherStates.has(taskId)) return;
    recordImpliedStoryObjectives(store, task);
    completeTaskForProgress({ store, taskId, tasksMap });
    recordCompletionTime(taskId, latestPossibleCompletion);
    processedCompleted.add(taskId);
  };
  const failTask = (taskId: string) => {
    if (
      [completedTaskIds, explicitOtherStates, processedFailed].some((ids) => ids.has(taskId)) ||
      store.isTaskComplete(taskId)
    )
      return;
    failTaskForProgress({ store, taskId, tasksMap });
    processedFailed.add(taskId);
  };
  const datedFirst = [...completedTaskIds].toSorted(
    (left, right) => (completedAt.get(left) ?? Infinity) - (completedAt.get(right) ?? Infinity)
  );
  for (const taskId of datedFirst) {
    const task = tasksMap.get(taskId);
    const observedAt = completedAt.get(taskId);
    if (task) {
      applyTaskAvailabilityRequirements({
        getCompletion: (id) => store.getCurrentProgressData().taskCompletions?.[id],
        // A completion log does not identify which OR route the player used.
        skipTaskRequirements: Boolean(task.storyUnlocks?.length),
        onCompleteRequirement: (id) => completeTask(id, observedAt),
        onSatisfiedCompletionRequirement: (id) => recordCompletionTime(id, observedAt),
        onFailRequirement: failTask,
        task,
      });
    }
    completeTask(taskId);
  }
};
/** Allows restarts of failed tasks while preserving successful completed progress. */
const shouldStartImportedTask = (
  alreadyCompleted: boolean,
  flags: ReturnType<typeof getCompletionFlags>
) => !alreadyCompleted && (!flags.complete || flags.failed);
/** Restores active task state for imported starts that are not already successfully completed. */
const applyStartedImports = (
  store: ReturnType<typeof useTarkovStore>,
  tasksMap: Map<string, Task>,
  completedTaskIds: Set<string>,
  startedTaskIds: Set<string>
) => {
  const completions = store.getCurrentProgressData().taskCompletions ?? {};
  for (const taskId of startedTaskIds) {
    const flags = getCompletionFlags(completions[taskId]);
    if (!shouldStartImportedTask(completedTaskIds.has(taskId), flags)) continue;
    store.setTaskUncompleted(taskId);
    // The game only lets a task start once its start gates are met, so an imported start records
    // its story objectives and confirms its gate signature (after the status write, so it counts).
    const task = tasksMap.get(taskId) ?? { id: taskId };
    recordImpliedStoryObjectives(store, task);
    const signature =
      otherRequirementsSignature(task, completions) ?? importedAcceptanceSignature(taskId);
    if (signature) store.confirmTaskAvailability(taskId, signature);
  }
};
/** Persists explicit failures as manual failures so automatic state repair cannot remove them. */
const applyFailedImports = (
  store: ReturnType<typeof useTarkovStore>,
  tasksMap: Map<string, Task>,
  failed: Set<string>
) => {
  for (const taskId of failed) {
    if (store.isTaskComplete(taskId)) continue;
    failTaskForProgress({ store, taskId, tasksMap, manual: true });
    // A task can only fail after it started, so its start gates (story objectives) were met.
    recordImpliedStoryObjectives(store, tasksMap.get(taskId) ?? { id: taskId });
  }
};
/** Applies catalog-filtered events to one mode and tracks switches for later restoration. */
const applyModeImports = async (
  store: ReturnType<typeof useTarkovStore>,
  catalogs: Map<GameMode, Task[]>,
  mode: GameMode,
  activeMode: GameMode,
  taskSets: ImportTaskSets,
  onModeSwitched: (mode: GameMode) => void,
  ownsSession: () => boolean
): Promise<GameMode> => {
  const tasksMap = new Map((catalogs.get(mode) ?? []).map((task) => [task.id, task]));
  const filter = (ids: Set<string>) => new Set([...ids].filter((id) => tasksMap.has(id)));
  const recoveryIds = new Set(configuredTraderUnlockTaskIds(mode));
  const completed = new Set(
    [...taskSets.completed[mode]].filter((id) => tasksMap.has(id) || recoveryIds.has(id))
  );
  const started = filter(taskSets.started[mode]);
  const failed = filter(taskSets.failed[mode]);
  if (![completed, started, failed].some((ids) => ids.size > 0)) return activeMode;
  if (activeMode !== mode) {
    onModeSwitched(mode);
    await store.switchGameMode(mode);
  }
  if (!ownsSession()) return mode;
  applyCompletedImports(
    store,
    tasksMap,
    completed,
    taskSets.completedAt[mode],
    new Set([...started, ...failed])
  );
  // Only explicit, mode-allowlisted completions may recover without metadata. Do not infer gates or objectives.
  completed.forEach((id) => {
    if (tasksMap.has(id)) return;
    store.setTaskComplete(id);
    const observedAt = taskSets.completedAt[mode].get(id);
    if (observedAt !== undefined) store.recordEftQuestCompletionTime(id, observedAt);
  });
  applyFailedImports(store, tasksMap, failed);
  applyStartedImports(store, tasksMap, completed, started);
  return mode;
};
/** Restores the original mode after success or failure without losing the original import error. */
const restoreImportMode = async (
  store: ReturnType<typeof useTarkovStore>,
  activeMode: GameMode,
  originalMode: GameMode,
  importFailure: unknown
): Promise<unknown> => {
  if (activeMode === originalMode) return importFailure;
  try {
    await store.switchGameMode(originalMode);
    return importFailure;
  } catch (error) {
    logger.error('[EftLogsImport] Failed restoring game mode:', error);
    return importFailure ?? error;
  }
};
/** Applies each destination sequentially and returns enough state to restore the original mode. */
const applyAllModeImports = async (
  store: ReturnType<typeof useTarkovStore>,
  catalogs: Map<GameMode, Task[]>,
  originalMode: GameMode,
  taskSets: ImportTaskSets,
  ownsSession: () => boolean
): Promise<{ activeMode: GameMode; error: unknown }> => {
  let activeMode = originalMode;
  const trackMode = (mode: GameMode) => {
    activeMode = mode;
  };
  try {
    for (const mode of GAME_MODE_VALUES) {
      if (!ownsSession()) break;
      activeMode = await applyModeImports(
        store,
        catalogs,
        mode,
        activeMode,
        taskSets,
        trackMode,
        ownsSession
      );
    }
    return { activeMode, error: null };
  } catch (error) {
    return { activeMode, error };
  }
};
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
    selection.value = createEftLogImportSelection(previewData.value.events);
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
    selection.value = createEftLogImportSelection(previewData.value.events);
    importState.value = 'preview';
    analytics.preview();
  }
  type ParsedLogImport = ReturnType<typeof parseEftLogsForQuestImport>;
  async function loadPreviewCatalogs(parsed: ParsedLogImport) {
    const modes = new Set<GameMode>();
    for (const event of parsed.events) {
      if (event.mode === UNKNOWN_MODE) GAME_MODE_VALUES.forEach((mode) => modes.add(mode));
      else modes.add(event.mode);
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
    selection.value = createEftLogImportSelection(previewData.value.events);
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
    const taskSets = buildImportTaskSets(preview, targetMode, selection.value);
    if (!GAME_MODE_VALUES.some((mode) => hasModeImports(taskSets, mode))) {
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
    getCatalogTasks,
    confirmImport,
    reset,
  };
}
