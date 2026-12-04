import { defineStore } from 'pinia';
import { useProgressImportBlocked, useProgressImportClaim } from '@/composables/useGameModeSwitch';
import {
  useRememberedEftLogsFolder,
  type EftLogsDirectoryHandle,
} from '@/composables/useRememberedEftLogsFolder';
import { captureStartupOwnership } from '@/stores/tarkov/startupOwnership';
import { useMetadataStore } from '@/stores/useMetadata';
import { useTarkovStore } from '@/stores/useTarkov';
import { GAME_MODES, GAME_MODE_VALUES, type GameMode } from '@/utils/constants';
import { loadEftImportTaskCatalog } from '@/utils/eftLogImportCatalog';
import { computeEftLogsImportDelta, type EftLogDeltaTask } from '@/utils/eftLogImportDelta';
import { createEftLogImportSelection } from '@/utils/eftLogImportSelection';
import { createEftLogLiveTailer, type EftLogLiveTailer } from '@/utils/eftLogLiveTailer';
import {
  applyAllModeImports,
  buildImportTaskSets,
  hasModeImports,
  restoreImportMode,
} from '@/utils/eftLogProgressApply';
import { isCurrentSeasonLogEvent, type EftQuestImportEvent } from '@/utils/eftLogQuestParser';
import { logger } from '@/utils/logger';
import { getCurrentSupabaseUserId } from '@/utils/userScopedStorage';
import type { ManualActivityEntry } from '@/types/progress';
import type { Task } from '@/types/tarkov';
export type EftLogLiveSyncStatus =
  'unlinked' | 'paused' | 'needs_permission' | 'watching' | 'syncing' | 'needs_review' | 'error';
export type EftLogLiveReviewReason = 'multiple_accounts' | 'unknown_mode' | null;
export interface EftLogLiveRecentUpdate {
  id: string;
  questId: string;
  title: string;
  status: 'completed' | 'started' | 'failed';
  mode: GameMode;
  syncedAt: number;
}
type BroadcastPayload =
  | { type: 'leader_released'; tabId: string }
  | {
      type: 'state_sync';
      tabId: string;
      owner: string | null;
      status: EftLogLiveSyncStatus;
      reviewReason: EftLogLiveReviewReason;
      detectedAccountIds: string[];
      lastCheckedAt: number | null;
      lastSyncedAt: number | null;
      recentUpdates: EftLogLiveRecentUpdate[];
    };
interface BrowserFileSystemObserver {
  observe(handle: EftLogsDirectoryHandle, options?: { recursive?: boolean }): Promise<void>;
  disconnect(): void;
}
type FileSystemObserverCtor = new (callback: () => void) => BrowserFileSystemObserver;
const LOCK_NAME = 'tt-eft-live-log-sync';
const CHANNEL_NAME = 'tarkovtracker-eft-log-sync';
const POLL_INTERVAL_MS = 4_000;
const OBSERVER_DEBOUNCE_MS = 300;
const MAX_RECENT_UPDATES = 10;
const TAB_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tab-${Math.random().toString(36).slice(2)}`;
function getObserverCtor(): FileSystemObserverCtor | undefined {
  return (globalThis as typeof globalThis & { FileSystemObserver?: FileSystemObserverCtor })
    .FileSystemObserver;
}
function isVisibleDocument(): boolean {
  return typeof document === 'undefined' || document.visibilityState === 'visible';
}
/**
 * App-scoped store keeping EFT Logs live tailing alive across route transitions, reload
 * permission restoration, and cross-tab leader election.
 */
export const useEftLogLiveSyncStore = defineStore('eftLogLiveSync', () => {
  const folder = useRememberedEftLogsFolder();
  const tarkovStore = useTarkovStore();
  const metadataStore = useMetadataStore();
  const progressImportBlocked = useProgressImportBlocked();
  const claimImport = useProgressImportClaim();
  const toast = useToast();
  const { t } = useI18n({ useScope: 'global' });
  const status = ref<EftLogLiveSyncStatus>('unlinked');
  const reviewReason = ref<EftLogLiveReviewReason>(null);
  const detectedAccountIds = ref<string[]>([]);
  const lastCheckedAt = ref<number | null>(null);
  const recentUpdates = ref<EftLogLiveRecentUpdate[]>([]);
  const isLeaderTab = ref(false);
  const errorMessage = ref<string | null>(null);
  const supported = computed(() => folder.supported.value);
  const rememberedFolderName = computed(() => folder.directory.value?.name ?? null);
  const permissionState = computed(() => folder.permissionState.value);
  const liveSyncEnabled = computed(() => folder.prefs.value.liveSyncEnabled);
  const pinnedAccountId = computed(() => folder.prefs.value.pinnedAccountId);
  const lastSyncedAt = computed(() => folder.prefs.value.lastSyncedAt);
  const folderBusy = computed(() => folder.busy.value);
  const folderError = computed(() => folder.error.value);
  const prefs = computed(() => folder.prefs.value);
  let tailer: EftLogLiveTailer | null = null;
  let hydrated = false;
  let hydratedOwner: string | null = null;
  let watchGeneration = 0;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let observerDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  let observer: BrowserFileSystemObserver | null = null;
  let releaseLockHandle: (() => void) | null = null;
  let channel: BroadcastChannel | null = null;
  let listenersAttached = false;
  let tickInFlight: Promise<void> | null = null;
  let pendingEvents: EftQuestImportEvent[] = [];
  const catalogCache = new Map<GameMode, Task[]>();
  function ownerKey(): string | null {
    return getCurrentSupabaseUserId();
  }
  function createTailer() {
    const since = folder.prefs.value.lastLiveEventAt ?? folder.prefs.value.lastSyncedAt ?? null;
    tailer = createEftLogLiveTailer({
      initialSeenKeys: folder.prefs.value.recentLiveEventKeys,
      sinceTimestamp: since,
    });
  }
  function broadcast(payload: BroadcastPayload): void {
    try {
      channel?.postMessage(payload);
    } catch {
      // BroadcastChannel is best-effort across tabs.
    }
  }
  function publishState(): void {
    broadcast({
      type: 'state_sync',
      tabId: TAB_ID,
      owner: hydratedOwner,
      status: status.value,
      reviewReason: reviewReason.value,
      detectedAccountIds: [...detectedAccountIds.value],
      lastCheckedAt: lastCheckedAt.value,
      lastSyncedAt: folder.prefs.value.lastSyncedAt,
      recentUpdates: [...recentUpdates.value],
    });
  }
  function stopTimersAndObserver(): void {
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (observerDebounceTimer !== null) {
      clearTimeout(observerDebounceTimer);
      observerDebounceTimer = null;
    }
    if (observer) {
      try {
        observer.disconnect();
      } catch {
        // Ignore observer teardown errors on stale handles.
      }
      observer = null;
    }
  }
  function releaseLeaderLock(): void {
    const wasLeader = isLeaderTab.value;
    isLeaderTab.value = false;
    if (releaseLockHandle) {
      const release = releaseLockHandle;
      releaseLockHandle = null;
      release();
    }
    if (wasLeader) broadcast({ type: 'leader_released', tabId: TAB_ID });
  }
  function stopWatching(): void {
    watchGeneration += 1;
    stopTimersAndObserver();
    releaseLeaderLock();
  }
  function readModeTaskCompletions(mode: GameMode) {
    const stateCompletions = tarkovStore.$state?.[mode]?.taskCompletions;
    if (stateCompletions) return stateCompletions;
    if (mode === GAME_MODES.PVP) return tarkovStore.getPvPProgressData?.()?.taskCompletions;
    if (mode === GAME_MODES.PVE) return tarkovStore.getPvEProgressData?.()?.taskCompletions;
    return undefined;
  }
  async function loadCatalogsForEvents(
    events: EftQuestImportEvent[]
  ): Promise<Map<GameMode, Task[]>> {
    const modes = new Set<GameMode>();
    for (const event of events) {
      if (event.mode !== 'unknown') modes.add(event.mode);
    }
    await Promise.all(
      [...modes].map(async (mode) => {
        if (!catalogCache.has(mode)) {
          catalogCache.set(mode, await loadEftImportTaskCatalog(mode));
        }
      })
    );
    return new Map(catalogCache);
  }
  function recordActivityEntries(
    entries: Array<{ task: EftLogDeltaTask; action: 'complete' | 'uncomplete' | 'fail' }>,
    syncedAt: number
  ): void {
    if (entries.length === 0) return;
    const manualEntries: ManualActivityEntry[] = entries.map(({ task, action }, index) => ({
      id: `eft-live-${task.mode}-${task.id}-${syncedAt}-${index}`,
      timestamp: syncedAt,
      type: 'task',
      action,
      title: task.name,
      details: t('settings.log_import.live_sync.activity_detail'),
    }));
    tarkovStore.addManualActivityEntries?.(manualEntries);
  }
  function announceSyncedTasks(
    tasks: Array<{ task: EftLogDeltaTask; status: 'completed' | 'started' | 'failed' }>,
    syncedAt: number
  ): void {
    const additions: EftLogLiveRecentUpdate[] = tasks.map(({ task, status: taskStatus }, idx) => ({
      id: `${task.mode}-${task.id}-${syncedAt}-${idx}`,
      questId: task.id,
      title: task.name,
      status: taskStatus,
      mode: task.mode,
      syncedAt,
    }));
    recentUpdates.value = [...additions, ...recentUpdates.value].slice(0, MAX_RECENT_UPDATES);
    if (tasks.length === 1) {
      const only = tasks[0]!;
      toast.add({
        title: t(`settings.log_import.live_sync.toast_single_${only.status}`, {
          quest: only.task.name,
        }),
        color: 'success',
      });
      return;
    }
    toast.add({
      title: t('settings.log_import.live_sync.toast_batch', { count: tasks.length }),
      color: 'success',
    });
  }
  async function applyDeltaEvents(events: EftQuestImportEvent[]): Promise<void> {
    const seasonalSafe = events.filter(
      (event) => event.mode !== GAME_MODES.SEASONAL || isCurrentSeasonLogEvent(event)
    );
    if (seasonalSafe.length === 0) return;
    const catalogs = await loadCatalogsForEvents(seasonalSafe);
    const selection = createEftLogImportSelection(seasonalSafe);
    const catalogsByMode = Object.fromEntries(
      GAME_MODE_VALUES.map((mode) => [mode, catalogs.get(mode) ?? metadataStore.tasks ?? []])
    );
    const completionsByMode = Object.fromEntries(
      GAME_MODE_VALUES.map((mode) => [mode, readModeTaskCompletions(mode)])
    );
    const delta = computeEftLogsImportDelta({
      events: seasonalSafe,
      selection,
      catalogsByMode,
      completionsByMode,
    });
    const eventKeys = seasonalSafe.map((event) => event.eventKey);
    if (delta.totalNewChanges === 0) {
      folder.recordLiveSyncCheckpoint(eventKeys);
      return;
    }
    if (progressImportBlocked.value) {
      pendingEvents = [...pendingEvents, ...seasonalSafe];
      return;
    }
    const release = claimImport();
    if (!release) {
      pendingEvents = [...pendingEvents, ...seasonalSafe];
      return;
    }
    const owner = getCurrentSupabaseUserId();
    const ownsGeneration = captureStartupOwnership();
    const ownsSession = () => ownsGeneration() && getCurrentSupabaseUserId() === owner;
    try {
      const taskSets = buildImportTaskSets(seasonalSafe, undefined, selection);
      if (!GAME_MODE_VALUES.some((mode) => hasModeImports(taskSets, mode))) return;
      const originalMode = tarkovStore.getCurrentGameMode();
      const applied = await applyAllModeImports(
        tarkovStore,
        catalogs,
        originalMode,
        taskSets,
        ownsSession
      );
      if (!ownsSession()) return;
      const syncedAt = Date.now();
      const appliedTasks = [
        ...delta.newCompleted.map((task) => ({
          task,
          status: 'completed' as const,
          action: 'complete' as const,
        })),
        ...delta.newFailed.map((task) => ({
          task,
          status: 'failed' as const,
          action: 'fail' as const,
        })),
        ...delta.newStarted.map((task) => ({
          task,
          status: 'started' as const,
          action: 'uncomplete' as const,
        })),
      ];
      recordActivityEntries(appliedTasks, syncedAt);
      const failure = await restoreImportMode(
        tarkovStore,
        applied.activeMode,
        originalMode,
        applied.error
      );
      if (failure) throw failure;
      const saved = await tarkovStore.saveProgressNow();
      if (!saved) {
        logger.warn('[EftLogLiveSync] Progress applied locally; cloud save did not confirm yet.');
      }
      folder.recordLiveSyncCheckpoint(eventKeys, syncedAt);
      announceSyncedTasks(appliedTasks, syncedAt);
    } finally {
      release();
    }
  }
  async function runTick(handleOverride?: EftLogsDirectoryHandle): Promise<void> {
    if (tickInFlight) return tickInFlight;
    const handle = handleOverride ?? folder.directory.value;
    if (!handle) return;
    const task = (async () => {
      const prevStatus = status.value;
      status.value = 'syncing';
      errorMessage.value = null;
      try {
        if (!tailer) createTailer();
        const knownTaskIds = (metadataStore.tasks ?? []).map((item) => item.id);
        const result = await tailer!.tick(handle, {
          preferredAccountId: folder.prefs.value.pinnedAccountId,
          knownTaskIds: knownTaskIds.length > 0 ? knownTaskIds : undefined,
        });
        lastCheckedAt.value = Date.now();
        detectedAccountIds.value = result.detectedAccountIds;
        if (
          result.hasMultipleAccounts &&
          (!folder.prefs.value.pinnedAccountId ||
            !result.detectedAccountIds.includes(folder.prefs.value.pinnedAccountId))
        ) {
          status.value = 'needs_review';
          reviewReason.value = 'multiple_accounts';
          publishState();
          return;
        }
        const batch = [...pendingEvents, ...result.newEvents];
        pendingEvents = [];
        if (batch.length > 0) {
          await applyDeltaEvents(batch);
          reviewReason.value = null;
        } else if (result.hasUnknownModeEvents) {
          status.value = 'needs_review';
          reviewReason.value = 'unknown_mode';
          publishState();
          return;
        }
        if (status.value === 'syncing') {
          status.value = folder.prefs.value.liveSyncEnabled
            ? 'watching'
            : prevStatus === 'paused'
              ? 'paused'
              : 'watching';
        }
        reviewReason.value = null;
        publishState();
      } catch (error) {
        logger.warn('[EftLogLiveSync] Tail tick failed:', error);
        if (error instanceof DOMException && error.name === 'NotAllowedError') {
          stopWatching();
          status.value = 'needs_permission';
        } else {
          status.value = 'error';
          errorMessage.value =
            error instanceof Error && error.message ? error.message : 'Live log sync failed.';
        }
        publishState();
      }
    })();
    tickInFlight = task.finally(() => {
      tickInFlight = null;
    });
    return tickInFlight;
  }
  function startObserverAndPolling(handle: EftLogsDirectoryHandle, generation: number): void {
    const ObserverCtor = getObserverCtor();
    if (ObserverCtor) {
      try {
        const instance = new ObserverCtor(() => {
          if (generation !== watchGeneration) return;
          if (observerDebounceTimer !== null) clearTimeout(observerDebounceTimer);
          observerDebounceTimer = setTimeout(() => {
            observerDebounceTimer = null;
            if (generation === watchGeneration) void runTick(handle);
          }, OBSERVER_DEBOUNCE_MS);
        });
        observer = instance;
        void instance.observe(handle, { recursive: true }).catch(() => {
          if (observer === instance) observer = null;
        });
      } catch {
        observer = null;
      }
    }
    pollTimer = setInterval(() => {
      if (generation !== watchGeneration || !isVisibleDocument()) return;
      void runTick(handle);
    }, POLL_INTERVAL_MS);
    void runTick(handle);
  }
  async function startWatching(handle: EftLogsDirectoryHandle): Promise<void> {
    stopWatching();
    const generation = watchGeneration;
    if (!tailer) createTailer();
    status.value = 'watching';
    publishState();
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    if (!locks?.request) {
      isLeaderTab.value = true;
      startObserverAndPolling(handle, generation);
      return;
    }
    void locks
      .request(LOCK_NAME, { ifAvailable: true }, async (lock) => {
        if (lock === null || generation !== watchGeneration) return;
        isLeaderTab.value = true;
        startObserverAndPolling(handle, generation);
        await new Promise<void>((resolve) => {
          releaseLockHandle = resolve;
        });
      })
      .catch((error) => {
        logger.warn('[EftLogLiveSync] Web Lock failed, falling back to local watcher:', error);
        if (generation === watchGeneration && !isLeaderTab.value) {
          isLeaderTab.value = true;
          startObserverAndPolling(handle, generation);
        }
      });
  }
  function attachGlobalListeners(): void {
    if (listenersAttached || typeof globalThis === 'undefined') return;
    listenersAttached = true;
    const onForeground = () => {
      if (!isVisibleDocument()) return;
      if (isLeaderTab.value && folder.prefs.value.liveSyncEnabled && folder.directory.value) {
        void runTick();
      }
    };
    if (typeof document !== 'undefined')
      document.addEventListener('visibilitychange', onForeground);
    if (typeof window !== 'undefined') window.addEventListener('focus', onForeground);
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent<BroadcastPayload>) => {
        const message = event.data;
        if (!message || message.tabId === TAB_ID) return;
        if (message.type === 'leader_released') {
          if (
            !isLeaderTab.value &&
            folder.prefs.value.liveSyncEnabled &&
            folder.directory.value &&
            permissionState.value === 'granted'
          ) {
            void startWatching(folder.directory.value);
          }
          return;
        }
        if (
          message.type === 'state_sync' &&
          message.owner === hydratedOwner &&
          !isLeaderTab.value
        ) {
          status.value = message.status;
          reviewReason.value = message.reviewReason;
          detectedAccountIds.value = message.detectedAccountIds;
          lastCheckedAt.value = message.lastCheckedAt;
          recentUpdates.value = message.recentUpdates;
          folder.reloadPrefs();
        }
      };
    }
  }
  async function hydrateOnStartup(): Promise<void> {
    if (!import.meta.client) return;
    const currentOwner = ownerKey();
    if (hydrated && hydratedOwner === currentOwner) return;
    hydrated = true;
    hydratedOwner = currentOwner;
    attachGlobalListeners();
    folder.reloadPrefs();
    if (!folder.supported.value) {
      status.value = 'unlinked';
      return;
    }
    const handle = await folder.load();
    if (currentOwner !== ownerKey()) return;
    if (!handle) {
      status.value = 'unlinked';
      return;
    }
    if (!folder.prefs.value.liveSyncEnabled) {
      status.value = 'paused';
      return;
    }
    const permission = await handle.queryPermission?.({ mode: 'read' }).catch(() => 'prompt');
    if (permission === 'granted') {
      await startWatching(handle);
    } else {
      status.value = 'needs_permission';
    }
  }
  async function rehydrateForSession(): Promise<void> {
    stopWatching();
    tailer = null;
    pendingEvents = [];
    recentUpdates.value = [];
    detectedAccountIds.value = [];
    reviewReason.value = null;
    errorMessage.value = null;
    hydrated = false;
    await hydrateOnStartup();
  }
  async function linkFolder(options: { remember?: boolean; enableLive?: boolean } = {}) {
    const handle = await folder.pickFolder({ remember: options.remember });
    if (!handle) return null;
    if (options.remember !== false) {
      tailer = null;
      if (options.enableLive) {
        folder.setLiveSyncEnabled(true);
        await startWatching(handle);
      } else {
        status.value = folder.prefs.value.liveSyncEnabled ? 'watching' : 'paused';
        if (folder.prefs.value.liveSyncEnabled) await startWatching(handle);
      }
    }
    return handle;
  }
  async function forgetFolder(): Promise<void> {
    stopWatching();
    tailer = null;
    pendingEvents = [];
    detectedAccountIds.value = [];
    reviewReason.value = null;
    errorMessage.value = null;
    await folder.forget();
    status.value = 'unlinked';
    publishState();
  }
  async function enableLiveSync(): Promise<boolean> {
    folder.setLiveSyncEnabled(true);
    const handle = folder.directory.value;
    if (!handle) {
      status.value = 'unlinked';
      return false;
    }
    const granted = await folder.ensureReadPermission(handle);
    if (!granted) {
      status.value = 'needs_permission';
      publishState();
      return false;
    }
    createTailer();
    await startWatching(handle);
    return true;
  }
  function disableLiveSync(): void {
    folder.setLiveSyncEnabled(false);
    stopWatching();
    status.value = folder.directory.value ? 'paused' : 'unlinked';
    reviewReason.value = null;
    publishState();
  }
  async function resumeWithPermission(): Promise<boolean> {
    const handle = folder.directory.value;
    if (!handle) return false;
    const granted = await folder.ensureReadPermission(handle);
    if (!granted) {
      status.value = 'needs_permission';
      publishState();
      return false;
    }
    createTailer();
    await startWatching(handle);
    return true;
  }
  async function syncNow(): Promise<boolean> {
    const handle = folder.directory.value;
    if (!handle) return false;
    const granted = await folder.ensureReadPermission(handle);
    if (!granted) {
      status.value = 'needs_permission';
      publishState();
      return false;
    }
    if (!tailer) createTailer();
    await runTick(handle);
    return status.value !== 'error';
  }
  async function selectPinnedAccount(accountId: string): Promise<void> {
    folder.setPinnedAccount(accountId);
    reviewReason.value = null;
    if (folder.directory.value && folder.prefs.value.liveSyncEnabled) {
      await syncNow();
    }
  }
  return {
    supported,
    status,
    reviewReason,
    rememberedFolderName,
    permissionState,
    liveSyncEnabled,
    pinnedAccountId,
    detectedAccountIds,
    lastCheckedAt,
    lastSyncedAt,
    recentUpdates,
    isLeaderTab,
    errorMessage,
    folderBusy,
    folderError,
    prefs,
    directory: computed(() => folder.directory.value),
    reloadPrefs: folder.reloadPrefs,
    ensureReadPermission: folder.ensureReadPermission,
    recordLastSynced: folder.recordLastSynced,
    setPinnedAccount: folder.setPinnedAccount,
    setAccountAlias: folder.setAccountAlias,
    hydrateOnStartup,
    rehydrateForSession,
    linkFolder,
    forgetFolder,
    enableLiveSync,
    disableLiveSync,
    resumeWithPermission,
    syncNow,
    selectPinnedAccount,
  };
});
