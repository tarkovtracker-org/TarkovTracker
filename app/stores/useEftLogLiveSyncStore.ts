import { useTimeout } from '@vueuse/core';
import { defineStore } from 'pinia';
import { useProgressImportBlocked, useProgressImportClaim } from '@/composables/useGameModeSwitch';
import { useRaidServerEndpoint } from '@/composables/useRaidServerEndpoint';
import {
  useRememberedEftLogsFolder,
  type EftLogsDirectoryHandle,
} from '@/composables/useRememberedEftLogsFolder';
import { prestigeImportCutoffs } from '@/stores/tarkov/prestige';
import { captureStartupOwnership } from '@/stores/tarkov/startupOwnership';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { useTarkovStore } from '@/stores/useTarkov';
import { GAME_MODES, TRACKING_GAME_MODES, type GameMode } from '@/utils/constants';
import { loadEftImportTaskCatalog } from '@/utils/eftLogImportCatalog';
import { computeEftLogsImportDelta, type EftLogDeltaTask } from '@/utils/eftLogImportDelta';
import { createEftLogImportSelection } from '@/utils/eftLogImportSelection';
import {
  createEftLogLiveTailer,
  type EftLogLiveTailer,
  type EftLogLiveTailTickResult,
} from '@/utils/eftLogLiveTailer';
import {
  applyAllModeImports,
  buildImportTaskSets,
  hasModeImports,
  restoreImportMode,
} from '@/utils/eftLogProgressApply';
import {
  isCurrentSeasonLogEvent,
  knownQuestEventTime,
  type EftQuestImportEvent,
} from '@/utils/eftLogQuestParser';
import { logger } from '@/utils/logger';
import { getCurrentSupabaseUserId } from '@/utils/userScopedStorage';
import type { ManualActivityEntry } from '@/types/progress';
import type { Task } from '@/types/tarkov';
import type { EftLiveRaid } from '@/utils/eftLogRaidParser';
export type EftLogLiveSyncStatus =
  'unlinked' | 'paused' | 'needs_permission' | 'watching' | 'syncing' | 'needs_review' | 'error';
type EftLogLiveReviewReason = 'multiple_accounts' | 'unknown_mode' | null;
export interface EftLogLiveRecentUpdate {
  id: string;
  questId: string;
  title: string;
  status: 'completed' | 'started' | 'failed';
  mode: GameMode;
  syncedAt: number;
}
type TickOwnership = { ownsSession: () => boolean; ownsUser: () => boolean };
type BroadcastControl = 'controls_changed' | 'sync_requested' | 'folder_forgotten';
type BroadcastPayload =
  | { type: BroadcastControl; tabId: string; owner: string | null }
  | { type: 'manual_import_saved'; tabId: string; owner: string | null; eventKeys: string[] }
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
      currentRaid: EftLiveRaid | null;
      raidSessionName?: string | null;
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
  const nuxtApp = tryUseNuxtApp();
  const folder = useRememberedEftLogsFolder(ownerKey);
  const tarkovStore = useTarkovStore();
  const metadataStore = useMetadataStore();
  const preferences = usePreferencesStore();
  const progressImportBlocked = useProgressImportBlocked();
  const claimImport = useProgressImportClaim();
  const toast = useToast();
  const { t } = useI18n({ useScope: 'global' });
  const status = ref<EftLogLiveSyncStatus>('unlinked');
  const reviewReason = ref<EftLogLiveReviewReason>(null);
  const detectedAccountIds = ref<string[]>([]);
  const lastCheckedAt = ref<number | null>(null);
  const recentUpdates = ref<EftLogLiveRecentUpdate[]>([]);
  const currentRaid = shallowRef<EftLiveRaid | null>(null);
  // Never return the raw ref from this store: it is not persistence, Pinia state or tab handoff.
  const serverEndpoint = useRaidServerEndpoint(nuxtApp);
  let raidSessionName: string | null = null;
  const isLeaderTab = ref(false);
  // A suspended leader may miss the request. Allow retry after two polling intervals.
  const remoteSync = useTimeout(2 * POLL_INTERVAL_MS, { controls: true, immediate: false });
  const errorMessage = ref<string | null>(null);
  const supported = computed(() => folder.supported.value);
  const rememberedFolderName = computed(() => folder.directory.value?.name ?? null);
  const permissionState = computed(() => folder.permissionState.value);
  const liveSyncEnabled = computed(() => folder.prefs.value.liveSyncEnabled);
  const canCaptureServer = computed(
    () => isLeaderTab.value && liveSyncEnabled.value && !preferences.getStreamerMode
  );
  const pinnedAccountId = computed(() => folder.prefs.value.pinnedAccountId);
  const lastSyncedAt = computed(() => {
    const { lastLiveEventAt, lastSyncedAt: manualSyncAt } = folder.prefs.value;
    return Math.max(lastLiveEventAt ?? 0, manualSyncAt ?? 0) || null;
  });
  const folderBusy = computed(() => folder.busy.value);
  const folderError = computed(() => folder.error.value);
  const prefs = computed(() => folder.prefs.value);
  let tailer: EftLogLiveTailer | null = null;
  let resumeSessionName: string | null = null;
  let hydrated = false;
  let hydratedOwner: string | null = null;
  let watchGeneration = 0;
  let sessionSuspended = false;
  let sessionGeneration = 0;
  let lockRequest: AbortController | null = null;
  let savePending = false;
  let pendingAppliedTasks: ReturnType<typeof activityForDelta> = [];
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let observerDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  let observer: BrowserFileSystemObserver | null = null;
  let releaseLockHandle: (() => void) | null = null;
  let channel: BroadcastChannel | null = null;
  let listenersAttached = false;
  let detachListeners: (() => void) | null = null;
  onScopeDispose(() => {
    stopWatching();
    detachListeners?.();
  });
  let tickInFlight: Promise<void> | null = null;
  let pendingEvents: EftQuestImportEvent[] = [];
  const catalogCache = new Map<GameMode, Task[]>();
  function ownerKey(): string | null {
    return nuxtApp?.$supabase ? nuxtApp.$supabase.user.id || null : getCurrentSupabaseUserId();
  }
  function captureUserOwnership() {
    const owner = ownerKey();
    const generation = sessionGeneration;
    const ownsStartup = captureStartupOwnership();
    return () =>
      !sessionSuspended &&
      generation === sessionGeneration &&
      owner === ownerKey() &&
      ownsStartup();
  }
  function captureTickOwnership(ownsUser = captureUserOwnership()) {
    const generation = watchGeneration;
    return () => generation === watchGeneration && ownsUser();
  }
  function clearServerDetails() {
    serverEndpoint.value = null;
    tailer?.setServerDetailsEnabled(false);
  }
  watch(
    canCaptureServer,
    (allowed) => {
      if (allowed) tailer?.setServerDetailsEnabled(true);
      else clearServerDetails();
    },
    { flush: 'sync' }
  );
  function clearPending(resumeFrom: string | null = null) {
    clearServerDetails();
    currentRaid.value = null;
    raidSessionName = null;
    tailer = null;
    resumeSessionName = resumeFrom;
    pendingEvents = [];
    savePending = false;
    pendingAppliedTasks = [];
  }
  function publishControl(type: BroadcastControl) {
    broadcast({ type, tabId: TAB_ID, owner: ownerKey() });
  }
  function createTailer() {
    const since = folder.prefs.value.lastLiveEventAt ?? folder.prefs.value.lastSyncedAt ?? null;
    tailer = createEftLogLiveTailer({
      initialSeenKeys: folder.prefs.value.recentLiveEventKeys,
      sinceTimestamp: since,
      resumeSessionName,
      captureServerDetails: canCaptureServer.value,
      resumeRaid:
        currentRaid.value && raidSessionName
          ? { raid: currentRaid.value, sessionName: raidSessionName }
          : null,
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
      recentUpdates: recentUpdates.value.map((entry) => ({ ...entry })),
      currentRaid: currentRaid.value,
      raidSessionName,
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
    isLeaderTab.value = false;
    if (releaseLockHandle) {
      const release = releaseLockHandle;
      releaseLockHandle = null;
      release();
    }
  }
  function stopWatching(): void {
    remoteSync.stop();
    clearServerDetails();
    currentRaid.value = null;
    raidSessionName = null;
    tailer?.resetRaid();
    watchGeneration += 1;
    lockRequest?.abort();
    lockRequest = null;
    stopTimersAndObserver();
    releaseLeaderLock();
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
    entries: Array<{ task: EftLogDeltaTask; action: 'complete' | 'active' | 'fail' }>,
    syncedAt: number
  ): void {
    const byMode = new Map<GameMode, ManualActivityEntry[]>();
    entries.forEach(({ task, action }, index) => {
      const manualEntries = byMode.get(task.mode) ?? [];
      manualEntries.push({
        id: `eft-live-${task.mode}-${task.id}-${syncedAt}-${index}`,
        timestamp: syncedAt,
        type: 'task',
        action,
        title: task.name,
        details: t('settings.log_import.live_sync.activity_detail'),
      });
      byMode.set(task.mode, manualEntries);
    });
    for (const [mode, manualEntries] of byMode)
      tarkovStore.addManualActivityEntries(manualEntries, mode);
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
  function describeBatch(seasonalSafe: EftQuestImportEvent[], catalogs: Map<GameMode, Task[]>) {
    const selection = createEftLogImportSelection(
      seasonalSafe,
      prestigeImportCutoffs(tarkovStore.$state)
    );
    const catalogsByMode = Object.fromEntries(
      TRACKING_GAME_MODES.map((mode) => [mode, catalogs.get(mode) ?? metadataStore.tasks ?? []])
    );
    const progressByMode = Object.fromEntries(
      TRACKING_GAME_MODES.map((mode) => [mode, tarkovStore.getModeProgressData(mode)])
    );
    const delta = computeEftLogsImportDelta({
      events: seasonalSafe,
      selection,
      catalogsByMode,
      progressByMode,
    });
    return { delta, selection };
  }
  async function applyDeltaEvents(
    events: EftQuestImportEvent[],
    ownership: TickOwnership
  ): Promise<boolean> {
    const { ownsSession } = ownership;
    const seasonalSafe = events.filter(
      (event) =>
        event.mode !== GAME_MODES.SEASONAL ||
        (TRACKING_GAME_MODES.includes(GAME_MODES.SEASONAL) && isCurrentSeasonLogEvent(event))
    );
    if (seasonalSafe.length === 0) return true;
    const catalogs = await loadCatalogsForEvents(seasonalSafe);
    if (!ownsSession()) return false;
    const { delta, selection } = describeBatch(seasonalSafe, catalogs);
    if (delta.totalNewChanges === 0 && !savePending) {
      checkpoint(seasonalSafe);
      return true;
    }
    if (progressImportBlocked.value) return false;
    const release = claimImport();
    if (!release) return false;
    try {
      if (!ownsSession()) return false;
      savePending = true;
      return await applyClaimedBatch(seasonalSafe, catalogs, selection, delta, ownership);
    } finally {
      release();
    }
  }
  function activityForDelta(delta: ReturnType<typeof computeEftLogsImportDelta>) {
    return [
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
        action: 'active' as const,
      })),
    ];
  }
  async function applyClaimedBatch(
    seasonalSafe: EftQuestImportEvent[],
    catalogs: Map<GameMode, Task[]>,
    selection: ReturnType<typeof createEftLogImportSelection>,
    delta: ReturnType<typeof computeEftLogsImportDelta>,
    { ownsSession, ownsUser }: TickOwnership
  ): Promise<boolean> {
    if (delta.totalNewChanges === 0) {
      return await saveAndCheckpoint(seasonalSafe, ownsSession);
    }
    const taskSets = buildImportTaskSets(seasonalSafe, undefined, selection);
    if (!TRACKING_GAME_MODES.some((mode) => hasModeImports(taskSets, mode))) {
      return await saveAndCheckpoint(seasonalSafe, ownsSession);
    }
    const originalMode = tarkovStore.getCurrentGameMode();
    const applied = await applyAllModeImports(
      tarkovStore,
      catalogs,
      originalMode,
      taskSets,
      ownsSession
    );
    if (!ownsUser()) return false;
    const failure = await restoreImportMode(
      tarkovStore,
      applied.activeMode,
      originalMode,
      applied.error
    );
    if (!ownsSession()) return false;
    if (failure) throw failure;
    const syncedAt = Date.now();
    const appliedTasks = activityForDelta(delta);
    recordActivityEntries(appliedTasks, syncedAt);
    pendingAppliedTasks = [...pendingAppliedTasks, ...appliedTasks];
    return saveAndCheckpoint(seasonalSafe, ownsSession);
  }
  function acknowledgeManualImport(eventKeys: string[]) {
    if (!eventKeys.length || !folder.directory.value || sessionSuspended) return;
    // Store the keys without advancing the event-time checkpoint for unread live events.
    folder.recordLiveSyncCheckpoint(eventKeys, 0);
    tailer?.acknowledge(eventKeys);
    broadcast({ type: 'manual_import_saved', tabId: TAB_ID, owner: ownerKey(), eventKeys });
  }
  function checkpoint(events: EftQuestImportEvent[]) {
    const latestEventAt = events.reduce(
      (latest, event) => Math.max(latest, knownQuestEventTime(event) ?? 0),
      folder.prefs.value.lastLiveEventAt ?? 0
    );
    folder.recordLiveSyncCheckpoint(
      events.map((event) => event.eventKey),
      latestEventAt
    );
  }
  async function saveAndCheckpoint(events: EftQuestImportEvent[], ownsSession: () => boolean) {
    const saved = await tarkovStore.saveProgressNow();
    if (!ownsSession()) return false;
    if (!saved) throw new Error(t('settings.log_import.live_sync.save_failed'));
    checkpoint(events);
    savePending = false;
    if (pendingAppliedTasks.length) announceSyncedTasks(pendingAppliedTasks, Date.now());
    pendingAppliedTasks = [];
    return true;
  }
  function reportTickFailure(error: unknown) {
    clearServerDetails();
    logger.warn('[EftLogLiveSync] Tail tick failed:', error);
    if (error instanceof DOMException && error.name === 'NotAllowedError') {
      stopWatching();
      status.value = 'needs_permission';
    } else {
      status.value = 'error';
      errorMessage.value =
        error instanceof Error && error.message
          ? error.message
          : t('settings.log_import.live_sync.sync_failed');
    }
    publishState();
  }
  function holdForReview(
    result: EftLogLiveTailTickResult,
    reason: Exclude<EftLogLiveReviewReason, null>
  ) {
    status.value = 'needs_review';
    reviewReason.value = reason;
    detectedAccountIds.value = result.detectedAccountIds;
    publishState();
  }
  function accountRequiresReview(result: EftLogLiveTailTickResult) {
    if (!result.sessionName) return false;
    const pinned = folder.prefs.value.pinnedAccountId;
    return pinned ? !result.detectedAccountIds.includes(pinned) : result.hasMultipleAccounts;
  }
  function queueEvents(events: EftQuestImportEvent[]) {
    const batch = new Map(pendingEvents.map((event) => [event.eventKey, event]));
    for (const event of events) batch.set(event.eventKey, event);
    pendingEvents = [...batch.values()];
  }
  async function flushEvents(ownership: TickOwnership) {
    if (!pendingEvents.length) return;
    const applied = await applyDeltaEvents(pendingEvents, ownership);
    if (applied && ownership.ownsSession()) pendingEvents = [];
  }
  function discardCancelledRead(reader: EftLogLiveTailer, sessionName: string | null) {
    if (tailer !== reader) return;
    clearServerDetails();
    // The cursor advanced, but the cancelled tick did not queue its events.
    tailer = null;
    resumeSessionName = sessionName;
  }
  function acceptTickResult(result: EftLogLiveTailTickResult) {
    lastCheckedAt.value = Date.now();
    detectedAccountIds.value = result.detectedAccountIds;
    if (accountRequiresReview(result)) {
      currentRaid.value = null;
      raidSessionName = null;
      resumeSessionName = result.sessionName;
      holdForReview(result, 'multiple_accounts');
      return false;
    }
    currentRaid.value = folder.prefs.value.liveSyncEnabled ? result.currentRaid : null;
    raidSessionName = currentRaid.value ? result.sessionName : null;
    resumeSessionName = null;
    queueEvents(result.newEvents);
    if (!result.hasUnknownModeEvents) return true;
    holdForReview(result, 'unknown_mode');
    return false;
  }
  function clearStaleServerDetails(reader: EftLogLiveTailer) {
    if (serverEndpoint.value !== reader.getServerDetails()) serverEndpoint.value = null;
  }
  function cancelServerDetailsAfterFlush(reader: EftLogLiveTailer) {
    if (tailer === reader) clearServerDetails();
  }
  async function processTick(handle: EftLogsDirectoryHandle, ownership: TickOwnership) {
    const { ownsSession } = ownership;
    if (!tailer) createTailer();
    const knownTaskIds = metadataStore.tasks?.map((task) => task.id);
    const activeTailer = tailer!;
    activeTailer.setServerDetailsEnabled(canCaptureServer.value);
    const result = await activeTailer.tick(handle, {
      preferredAccountId: folder.prefs.value.pinnedAccountId,
      knownTaskIds: knownTaskIds?.length ? knownTaskIds : undefined,
    });
    if (!ownsSession()) return discardCancelledRead(activeTailer, result.sessionName);
    if (!acceptTickResult(result)) {
      errorMessage.value = null;
      clearServerDetails();
      return;
    }
    clearStaleServerDetails(activeTailer);
    await flushEvents(ownership);
    if (!ownsSession()) return cancelServerDetailsAfterFlush(activeTailer);
    errorMessage.value = null;
    serverEndpoint.value = canCaptureServer.value ? activeTailer.getServerDetails() : null;
    status.value = folder.prefs.value.liveSyncEnabled ? 'watching' : 'paused';
    reviewReason.value = null;
    publishState();
  }
  async function runTick(handleOverride?: EftLogsDirectoryHandle): Promise<void> {
    if (tickInFlight) return tickInFlight;
    const handle = handleOverride ?? folder.directory.value;
    if (!handle || sessionSuspended) return;
    const ownsUser = captureUserOwnership();
    const ownsSession = captureTickOwnership(ownsUser);
    // A live watcher stays connected during polls, observer reads and focus catch-ups.
    if (!liveSyncEnabled.value) status.value = 'syncing';
    const task = processTick(handle, { ownsSession, ownsUser }).catch((error: unknown) => {
      if (ownsSession()) reportTickFailure(error);
    });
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
      if (generation !== watchGeneration) return;
      void runTick(handle);
    }, POLL_INTERVAL_MS);
    void runTick(handle);
  }
  async function startWatching(handle: EftLogsDirectoryHandle): Promise<void> {
    stopWatching();
    const generation = watchGeneration;
    status.value = 'watching';
    publishState();
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    if (!locks?.request) {
      beginLeading(handle, generation);
      return;
    }
    const controller = new AbortController();
    lockRequest = controller;
    void locks
      .request(LOCK_NAME, { signal: controller.signal }, async (lock) => {
        if (lock === null || !beginLeading(handle, generation)) return;
        await new Promise<void>((resolve) => {
          releaseLockHandle = resolve;
        });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        logger.warn('[EftLogLiveSync] Web Lock failed, falling back to local watcher:', error);
        if (!isLeaderTab.value) beginLeading(handle, generation);
      });
  }
  function beginLeading(handle: EftLogsDirectoryHandle, generation: number) {
    if (generation !== watchGeneration) return false;
    folder.reloadPrefs();
    if (!folder.prefs.value.liveSyncEnabled) return false;
    remoteSync.stop();
    isLeaderTab.value = true;
    if (!pendingEvents.length && !savePending) createTailer();
    startObserverAndPolling(handle, generation);
    return true;
  }
  /** True while this tab leads an enabled live sync of a linked folder. */
  function isWatchingLeader(): boolean {
    return Boolean(
      isLeaderTab.value && folder.prefs.value.liveSyncEnabled && folder.directory.value
    );
  }
  function attachGlobalListeners(): void {
    if (listenersAttached || typeof globalThis === 'undefined') return;
    listenersAttached = true;
    const onForeground = () => {
      if (isVisibleDocument() && isWatchingLeader()) void runTick();
    };
    if (typeof document !== 'undefined')
      document.addEventListener('visibilitychange', onForeground);
    if (typeof window !== 'undefined') window.addEventListener('focus', onForeground);
    detachListeners = () => {
      if (typeof document !== 'undefined')
        document.removeEventListener('visibilitychange', onForeground);
      if (typeof window !== 'undefined') window.removeEventListener('focus', onForeground);
      channel?.close();
      channel = null;
    };
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent<BroadcastPayload>) => receiveBroadcast(event.data);
    }
  }
  function receiveBroadcast(message: BroadcastPayload) {
    if (!message || message.tabId === TAB_ID) return;
    if (message.type === 'folder_forgotten') {
      clearFolderWatch();
      folder.reloadPrefs();
      void folder.load();
      return;
    }
    if (message.owner !== ownerKey()) return;
    if (message.type === 'controls_changed') return reconcileControls();
    if (message.type === 'sync_requested') return runRequestedSync();
    if (message.type === 'manual_import_saved') {
      folder.reloadPrefs();
      return tailer?.acknowledge(message.eventKeys);
    }
    if (message.type === 'state_sync') mirrorLeaderState(message);
  }
  function runRequestedSync() {
    if (isLeaderTab.value && folder.prefs.value.liveSyncEnabled) void runTick();
  }
  function mirrorLeaderState(message: Extract<BroadcastPayload, { type: 'state_sync' }>) {
    if (message.owner !== hydratedOwner || isLeaderTab.value) return;
    remoteSync.stop();
    status.value = message.status;
    reviewReason.value = message.reviewReason;
    detectedAccountIds.value = message.detectedAccountIds;
    lastCheckedAt.value = message.lastCheckedAt;
    recentUpdates.value = message.recentUpdates;
    folder.reloadPrefs();
    currentRaid.value = folder.prefs.value.liveSyncEnabled ? (message.currentRaid ?? null) : null;
    raidSessionName = currentRaid.value ? (message.raidSessionName ?? null) : null;
  }
  function stopDisabledWatcher(wasEnabled: boolean) {
    if (wasEnabled || lockRequest || isLeaderTab.value) pauseWatching();
  }
  function reconcileControls() {
    const { liveSyncEnabled: wasEnabled, pinnedAccountId: previousPin } = folder.prefs.value;
    folder.reloadPrefs();
    const { liveSyncEnabled: enabled, pinnedAccountId: pin } = folder.prefs.value;
    if (pin !== previousPin) clearPending(resumeSessionName);
    if (!enabled) return stopDisabledWatcher(wasEnabled);
    if (
      (!wasEnabled || pin !== previousPin) &&
      folder.directory.value &&
      permissionState.value === 'granted'
    ) {
      void startWatching(folder.directory.value);
    }
  }
  async function hydrateOnStartup(): Promise<void> {
    if (!import.meta.client || sessionSuspended) return;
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
    const ownsSession = captureTickOwnership();
    const handle = await folder.load();
    if (!ownsSession()) return;
    await resumeRememberedDirectory(handle, ownsSession);
  }
  async function resumeRememberedDirectory(
    handle: EftLogsDirectoryHandle | null | undefined,
    ownsSession: () => boolean
  ) {
    if (!handle) {
      status.value = 'unlinked';
      return;
    }
    if (!folder.prefs.value.liveSyncEnabled) {
      status.value = 'paused';
      return;
    }
    const permission = await handle.queryPermission?.({ mode: 'read' }).catch(() => 'prompt');
    if (!ownsSession()) return;
    if (permission === 'granted') {
      await startWatching(handle);
    } else {
      status.value = 'needs_permission';
    }
  }
  function suspendForSessionChange() {
    sessionGeneration++;
    sessionSuspended = true;
    stopWatching();
    clearPending();
    recentUpdates.value = [];
    detectedAccountIds.value = [];
    reviewReason.value = null;
    errorMessage.value = null;
    status.value = 'unlinked';
    hydrated = false;
  }
  async function rehydrateForSession(): Promise<void> {
    suspendForSessionChange();
    sessionSuspended = false;
    await hydrateOnStartup();
  }
  async function linkFolder(options: { remember?: boolean; enableLive?: boolean } = {}) {
    const ownsSession = captureTickOwnership();
    const handle = await folder.pickFolder({ remember: options.remember });
    if (!ownsSession()) return null;
    if (!handle || options.remember === false) return handle;
    disableLiveSync();
    clearPending();
    if (options.enableLive) await enableLiveSync();
    return handle;
  }
  function clearFolderWatch() {
    stopWatching();
    clearPending();
    detectedAccountIds.value = [];
    reviewReason.value = null;
    errorMessage.value = null;
    recentUpdates.value = [];
    lastCheckedAt.value = null;
    status.value = 'unlinked';
  }
  async function forgetFolder(): Promise<void> {
    const ownsUser = captureUserOwnership();
    clearFolderWatch();
    const forgotten = await folder.forget();
    if (!ownsUser()) return;
    if (forgotten !== null) {
      status.value = folder.directory.value ? 'paused' : 'unlinked';
      return;
    }
    publishControl('folder_forgotten');
  }
  /** Accepts a read-permission result only for the current session; a denial asks again. */
  function applyReadPermission(granted: boolean, ownsSession: () => boolean): boolean {
    if (!ownsSession()) return false;
    if (!granted) {
      status.value = 'needs_permission';
      publishState();
    }
    return granted;
  }
  async function enableLiveSync(): Promise<boolean> {
    if (sessionSuspended) return false;
    folder.setLiveSyncEnabled(true);
    publishControl('controls_changed');
    const handle = folder.directory.value;
    if (!handle) {
      status.value = 'unlinked';
      return false;
    }
    const ownsSession = captureTickOwnership();
    const granted = await folder.ensureReadPermission(handle);
    if (!applyReadPermission(granted, ownsSession)) return false;
    await startWatching(handle);
    return true;
  }
  function pauseWatching() {
    stopWatching();
    status.value = folder.directory.value ? 'paused' : 'unlinked';
    reviewReason.value = null;
    publishState();
  }
  function disableLiveSync(): void {
    folder.setLiveSyncEnabled(false);
    pauseWatching();
    publishControl('controls_changed');
  }
  async function resumeWithPermission(): Promise<boolean> {
    if (!folder.prefs.value.liveSyncEnabled) return false;
    const handle = folder.directory.value;
    if (!handle) return false;
    const ownsSession = captureTickOwnership();
    const granted = await folder.ensureReadPermission(handle);
    if (!applyReadPermission(granted, ownsSession)) return false;
    await startWatching(handle);
    return true;
  }
  async function syncNow(): Promise<boolean> {
    const handle = folder.directory.value;
    if (!handle) return false;
    const ownsSession = captureTickOwnership();
    const granted = await folder.ensureReadPermission(handle);
    if (!ownsSession()) return false;
    if (!granted) {
      status.value = 'needs_permission';
      publishState();
      return false;
    }
    if (folder.prefs.value.liveSyncEnabled && status.value === 'needs_permission') {
      await startWatching(handle);
      return true;
    }
    if (folder.prefs.value.liveSyncEnabled && !isLeaderTab.value) {
      remoteSync.start();
      publishControl('sync_requested');
      return true;
    }
    await runTick(handle);
    return status.value !== 'error';
  }
  function setPinnedAccount(accountId: string | null) {
    if (accountId === folder.prefs.value.pinnedAccountId) return;
    folder.setPinnedAccount(accountId);
    clearPending(resumeSessionName);
    if (isLeaderTab.value && folder.directory.value) void startWatching(folder.directory.value);
    publishControl('controls_changed');
  }
  async function selectPinnedAccount(accountId: string): Promise<void> {
    setPinnedAccount(accountId);
    reviewReason.value = null;
    if (isLeaderTab.value && folder.prefs.value.liveSyncEnabled) await syncNow();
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
    currentRaid,
    isLeaderTab,
    remoteSyncPending: computed(() => remoteSync.isPending.value),
    errorMessage,
    folderBusy,
    folderError,
    prefs,
    directory: computed(() => folder.directory.value),
    reloadPrefs: folder.reloadPrefs,
    ensureReadPermission: folder.ensureReadPermission,
    recordLastSynced: folder.recordLastSynced,
    acknowledgeManualImport,
    setPinnedAccount,
    setAccountAlias: folder.setAccountAlias,
    hydrateOnStartup,
    rehydrateForSession,
    suspendForSessionChange,
    linkFolder,
    forgetFolder,
    enableLiveSync,
    disableLiveSync,
    resumeWithPermission,
    syncNow,
    selectPinnedAccount,
  };
});
