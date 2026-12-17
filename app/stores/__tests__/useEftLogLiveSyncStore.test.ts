import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref, watch } from 'vue';
import { invalidateStartupOwnership } from '@/stores/tarkov/startupOwnership';
import { useEftLogLiveSyncStore } from '@/stores/useEftLogLiveSyncStore';
import { TASK_ID_REGISTRY, type GameMode } from '@/utils/constants';
import { loadEftImportTaskCatalog } from '@/utils/eft-logs/importPreview';
import { importedAcceptanceSignature } from '@/utils/shiftingBalanceAcceptance';
import type {
  EftLogsDirectoryHandle,
  EftLogsSyncPreferences,
} from '@/composables/useRememberedEftLogsFolder';
import type { TaskAvailabilityConfirmation } from '@/types/progress';
import type { Task } from '@/types/tarkov';
import type { EftRaidServerDetails } from '@/utils/eft-logs/raid';
const DEFAULT_PREFS: EftLogsSyncPreferences = {
  lastSyncedAt: null,
  pinnedAccountId: null,
  accountAliases: {},
  liveSyncEnabled: false,
  lastLiveEventAt: null,
  recentLiveEventKeys: [],
};
const QUEST_1 = '61604635c725987e815b1a46';
const QUEST_2 = '5ac2426c86f774138762edfe';
const hoisted = vi.hoisted(() => ({
  userId: null as string | null,
  blocked: false,
  toastAdd: vi.fn(),
  tasks: [
    { id: '61604635c725987e815b1a46', name: 'Debut' },
    { id: '5ac2426c86f774138762edfe', name: 'Checking' },
  ] as Task[],
  currentMode: 'pvp' as GameMode,
  pvpCompletions: {} as Record<
    string,
    { active?: boolean; complete?: boolean; failed?: boolean; timestamp?: number }
  >,
  pveCompletions: {} as Record<
    string,
    { active?: boolean; complete?: boolean; failed?: boolean; timestamp?: number }
  >,
  tarkovStore: {
    getCurrentGameMode: vi.fn<() => GameMode>(),
    getCurrentProgressData: vi.fn(),
    getPvPProgressData: vi.fn(),
    getPvEProgressData: vi.fn(),
    isTaskComplete: vi.fn<(id: string) => boolean>(),
    setTaskComplete: vi.fn(),
    setTaskFailed: vi.fn(),
    setTaskActive: vi.fn(),
    getModeProgressData: vi.fn(),
    setTaskUncompleted: vi.fn(),
    setTaskObjectiveComplete: vi.fn(),
    setObjectiveCount: vi.fn(),
    confirmTaskAvailability: vi.fn(),
    isStoryObjectiveComplete: vi.fn(() => false),
    setStoryObjectiveComplete: vi.fn(),
    recordEftQuestCompletionTime: vi.fn(),
    addManualActivityEntries: vi.fn(),
    switchGameMode: vi.fn(async () => undefined),
    saveProgressNow: vi.fn<() => Promise<boolean>>(),
    $state: {
      pvp: {
        taskCompletions: {} as Record<
          string,
          { active?: boolean; complete?: boolean; failed?: boolean; timestamp?: number }
        >,
        taskAvailability: {} as Record<string, TaskAvailabilityConfirmation>,
        prestigeLevel: 0,
        prestigeStartedAt: 0,
      },
      pve: {
        taskCompletions: {} as Record<
          string,
          { active?: boolean; complete?: boolean; failed?: boolean; timestamp?: number }
        >,
      },
      seasonal: {
        taskCompletions: {} as Record<
          string,
          { active?: boolean; complete?: boolean; failed?: boolean; timestamp?: number }
        >,
      },
    },
  },
}));
const blockedRef = ref(false);
const streamerMode = ref(false);
const privateServer = ref<EftRaidServerDetails | null>(null);
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => ({
    get getStreamerMode() {
      return streamerMode.value;
    },
  }),
}));
vi.mock('@/composables/useRaidServerEndpoint', () => ({
  useRaidServerEndpoint: () => privateServer,
}));
let persistedPreferences: EftLogsSyncPreferences | null = null;
const folderState = {
  supported: ref(true),
  directory: ref<EftLogsDirectoryHandle | null>(null),
  permissionState: ref<PermissionState | null>(null),
  busy: ref(false),
  error: ref<'remember' | 'forget' | null>(null),
  prefs: ref<EftLogsSyncPreferences>({ ...DEFAULT_PREFS }),
};
vi.mock('@/composables/useRememberedEftLogsFolder', () => ({
  useRememberedEftLogsFolder: () => ({
    supported: folderState.supported,
    directory: folderState.directory,
    permissionState: folderState.permissionState,
    busy: folderState.busy,
    error: folderState.error,
    prefs: folderState.prefs,
    load: vi.fn(async () => {
      const dir = folderState.directory.value;
      const state = dir ? ((await dir.queryPermission?.({ mode: 'read' })) ?? 'granted') : null;
      folderState.permissionState.value = state;
      return dir;
    }),
    reloadPrefs: vi.fn(() => {
      if (persistedPreferences) folderState.prefs.value = persistedPreferences;
    }),
    pickFolder: vi.fn(),
    forget: vi.fn(async () => {
      folderState.directory.value = null;
      folderState.permissionState.value = null;
      folderState.prefs.value = { ...DEFAULT_PREFS };
      return null;
    }),
    ensureReadPermission: vi.fn(async (dir: EftLogsDirectoryHandle) => {
      let state = (await dir.queryPermission?.({ mode: 'read' })) ?? 'granted';
      if (state === 'prompt') {
        state = (await dir.requestPermission?.({ mode: 'read' })) ?? 'granted';
      }
      folderState.permissionState.value = state;
      return state === 'granted';
    }),
    recordLastSynced: vi.fn((ts = Date.now()) => {
      folderState.prefs.value = { ...folderState.prefs.value, lastSyncedAt: ts };
    }),
    setPinnedAccount: vi.fn((accountId: string | null) => {
      folderState.prefs.value = { ...folderState.prefs.value, pinnedAccountId: accountId };
    }),
    setAccountAlias: vi.fn(),
    setLiveSyncEnabled: vi.fn((enabled: boolean) => {
      folderState.prefs.value = { ...folderState.prefs.value, liveSyncEnabled: enabled };
    }),
    recordLiveSyncCheckpoint: vi.fn((keys: string[], ts = Date.now()) => {
      folderState.prefs.value = {
        ...folderState.prefs.value,
        lastLiveEventAt: ts || folderState.prefs.value.lastLiveEventAt,
        recentLiveEventKeys: [
          ...new Set([...folderState.prefs.value.recentLiveEventKeys, ...keys]),
        ],
      };
    }),
  }),
}));
vi.mock('@/utils/userScopedStorage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/userScopedStorage')>()),
  getCurrentSupabaseUserId: () => hoisted.userId,
}));
vi.mock('@/composables/useGameModeSwitch', () => ({
  useProgressImportBlocked: () => blockedRef,
  useProgressImportClaim: () => () => (blockedRef.value ? null : () => undefined),
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({ tasks: hoisted.tasks }),
}));
vi.mock('@/utils/eft-logs/importPreview', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/eft-logs/importPreview')>()),
  loadEftImportTaskCatalog: vi.fn(async () => hoisted.tasks),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => hoisted.tarkovStore,
}));
mockNuxtImport('useToast', () => () => ({ add: hoisted.toastAdd }));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) => `${key}:${JSON.stringify(params ?? {})}`,
  }),
}));
const questLine = (id: string, questId: string, type: 10 | 11 | 12, ts: string) =>
  `${ts}|Info|push-notifications|Got notification | ChatMessageReceived\n` +
  JSON.stringify({
    type: 'new_message',
    eventId: id,
    message: {
      _id: `msg-${id}`,
      type,
      dt: Date.parse(`${ts.replace(' ', 'T')}Z`) / 1000,
      templateId: `${questId} successMessageText`,
    },
  }) +
  '\n';
function makeDirHandle(
  name: string,
  files: Record<string, string>,
  opts: { query?: PermissionState; request?: PermissionState } = {}
): EftLogsDirectoryHandle {
  const queryPermission = vi.fn().mockResolvedValue(opts.query ?? 'granted');
  const requestPermission = vi.fn().mockResolvedValue(opts.request ?? 'granted');
  const isSameEntry = vi.fn().mockResolvedValue(true);
  const values = vi.fn(async function* () {
    for (const [entryName, content] of Object.entries(files)) {
      yield {
        kind: 'file',
        name: entryName,
        getFile: async () => new File([content], entryName),
      } as never;
    }
  });
  return {
    kind: 'directory',
    name,
    queryPermission,
    requestPermission,
    isSameEntry,
    values,
  } as unknown as EftLogsDirectoryHandle;
}
function setupRememberedFolder(
  handle: EftLogsDirectoryHandle,
  prefs: Partial<EftLogsSyncPreferences> = {}
) {
  folderState.directory.value = handle;
  folderState.permissionState.value = null;
  folderState.prefs.value = { ...DEFAULT_PREFS, ...prefs };
}
describe('useEftLogLiveSyncStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    streamerMode.value = false;
    privateServer.value = null;
    vi.stubGlobal('showDirectoryPicker', vi.fn());
    vi.stubGlobal('useToast', () => ({ add: hoisted.toastAdd }));
    localStorage.clear();
    persistedPreferences = null;
    folderState.supported.value = true;
    folderState.directory.value = null;
    folderState.permissionState.value = null;
    folderState.busy.value = false;
    folderState.error.value = null;
    folderState.prefs.value = { ...DEFAULT_PREFS };
    hoisted.userId = null;
    blockedRef.value = false;
    hoisted.currentMode = 'pvp';
    hoisted.pvpCompletions = {};
    hoisted.pveCompletions = {};
    hoisted.tarkovStore.$state.pvp.taskCompletions = hoisted.pvpCompletions;
    hoisted.tarkovStore.$state.pve.taskCompletions = hoisted.pveCompletions;
    hoisted.tarkovStore.$state.pvp.taskAvailability = {};
    hoisted.tarkovStore.$state.pvp.prestigeLevel = 0;
    hoisted.tarkovStore.$state.pvp.prestigeStartedAt = 0;
    hoisted.toastAdd.mockReset();
    hoisted.tarkovStore.getCurrentGameMode
      .mockReset()
      .mockImplementation(() => hoisted.currentMode);
    hoisted.tarkovStore.getCurrentProgressData
      .mockReset()
      .mockImplementation(() => ({ taskCompletions: hoisted.pvpCompletions }));
    hoisted.tarkovStore.getPvPProgressData
      .mockReset()
      .mockImplementation(() => ({ taskCompletions: hoisted.pvpCompletions }));
    hoisted.tarkovStore.getPvEProgressData
      .mockReset()
      .mockImplementation(() => ({ taskCompletions: hoisted.pveCompletions }));
    hoisted.tarkovStore.isTaskComplete
      .mockReset()
      .mockImplementation((id) => Boolean(hoisted.pvpCompletions[id]?.complete));
    hoisted.tarkovStore.setTaskComplete.mockReset().mockImplementation((id) => {
      hoisted.pvpCompletions[id] = { complete: true };
    });
    hoisted.tarkovStore.setTaskFailed.mockReset();
    hoisted.tarkovStore.setTaskActive.mockReset();
    hoisted.tarkovStore.confirmTaskAvailability.mockReset();
    hoisted.tarkovStore.getModeProgressData
      .mockReset()
      .mockImplementation((mode: GameMode) => hoisted.tarkovStore.$state[mode]);
    hoisted.tarkovStore.setTaskUncompleted.mockReset();
    hoisted.tarkovStore.addManualActivityEntries.mockReset();
    hoisted.tarkovStore.saveProgressNow.mockReset().mockResolvedValue(true);
    hoisted.tarkovStore.switchGameMode.mockReset();
  });
  afterEach(() => {
    const store = useEftLogLiveSyncStore();
    store.disableLiveSync();
    store.$dispose();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  it('publishes a raid from the live watcher and clears it on pause without saving progress', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-07T10:00:05Z'));
    const files = {
      'application_000.log':
        '2026-12-07 10:00:00.000 +00:00|1.3.5.1.48982|Info|application|Session mode: Regular\n',
    };
    setupRememberedFolder(makeDirHandle('log_2026.12.07_10-00-00_1.3.5.1.48982', files), {
      liveSyncEnabled: true,
    });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    await vi.waitFor(() => expect(store.lastCheckedAt).not.toBeNull());
    expect(store.currentRaid).toBeNull();
    files['application_000.log'] +=
      '2026-12-07 10:00:10.000 +00:00|1.3.5.1.48982|Debug|application|TRACE-NetworkGameCreate profileStatus: Status: Busy, Location: bigmap, shortId: ABC123\n' +
      '2026-12-07 10:00:12.000 +00:00|1.3.5.1.48982|Info|application|GameStarted: real: 12\n';
    await store.syncNow();
    expect(store.currentRaid).toEqual({
      location: 'bigmap',
      raidId: 'ABC123',
      startedAt: Date.parse('2026-12-07T10:00:12Z'),
    });
    expect(hoisted.tarkovStore.saveProgressNow).not.toHaveBeenCalled();
    store.disableLiveSync();
    expect(store.currentRaid).toBeNull();
  });
  it('auto-resumes with 0 clicks on startup for guests when permission is granted and applies new events', async () => {
    const handle = makeDirHandle(
      'log_2026.03.01_10-00-00_1.2.0.0.47888',
      {
        'application_000.log':
          '2026-03-01 10:00:00.000|1.2.0.0.47888|Info|application|Session mode: Regular\n',
        'push-notifications_000.log': questLine('evt-1', QUEST_1, 12, '2026-03-01 10:05:00.000'),
      },
      { query: 'granted' }
    );
    setupRememberedFolder(handle, { liveSyncEnabled: true });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    await vi.waitFor(() =>
      expect(hoisted.tarkovStore.setTaskComplete).toHaveBeenCalledWith(QUEST_1)
    );
    expect(store.status).toBe('watching');
    expect(handle.requestPermission).not.toHaveBeenCalled();
    expect(hoisted.tarkovStore.saveProgressNow).toHaveBeenCalledTimes(1);
    expect(hoisted.tarkovStore.addManualActivityEntries).toHaveBeenCalledTimes(1);
    expect(hoisted.toastAdd).toHaveBeenCalledTimes(1);
    expect(store.recentUpdates[0]).toMatchObject({
      questId: QUEST_1,
      title: 'Debut',
      status: 'completed',
    });
  });
  it('skips replayed quest events from before the current prestige run', async () => {
    hoisted.tarkovStore.$state.pvp.prestigeLevel = 1;
    hoisted.tarkovStore.$state.pvp.prestigeStartedAt = Date.parse('2026-03-01T10:03:00Z');
    const handle = makeDirHandle(
      'log_2026.03.01_10-00-00_1.2.0.0.47888',
      {
        'application_000.log':
          '2026-03-01 10:00:00.000|1.2.0.0.47888|Info|application|Session mode: Regular\n',
        'push-notifications_000.log':
          questLine('evt-old', QUEST_1, 12, '2026-03-01 10:01:00.000') +
          questLine('evt-new', QUEST_2, 12, '2026-03-01 10:05:00.000'),
      },
      { query: 'granted' }
    );
    setupRememberedFolder(handle, { liveSyncEnabled: true });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    await vi.waitFor(() =>
      expect(hoisted.tarkovStore.setTaskComplete).toHaveBeenCalledWith(QUEST_2)
    );
    expect(hoisted.tarkovStore.setTaskComplete).not.toHaveBeenCalledWith(QUEST_1);
  });
  it('keeps polling when the elected tab is hidden and file observation is unavailable', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('FileSystemObserver', undefined);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const handle = makeDirHandle('log_2026.03.01_10-00-00_1.2.0.0.47888', {});
    setupRememberedFolder(handle, { liveSyncEnabled: true });
    const store = useEftLogLiveSyncStore();
    try {
      await store.hydrateOnStartup();
      await store.syncNow();
      expect(store.isLeaderTab).toBe(true);
      const transitions = vi.fn();
      const stop = watch(() => store.status, transitions, { flush: 'sync' });
      vi.mocked(handle.values).mockClear();
      await vi.advanceTimersByTimeAsync(4_000);
      stop();
      expect(handle.values).toHaveBeenCalled();
      expect(store.status).toBe('watching');
      expect(transitions).not.toHaveBeenCalled();
    } finally {
      store.disableLiveSync();
      vi.useRealTimers();
    }
  });
  it('transitions to needs_permission when queryPermission is prompt and resumes on 1 click', async () => {
    const handle = makeDirHandle(
      'log_2026.03.01_10-00-00_1.2.0.0.47888',
      {
        'application_000.log':
          '2026-03-01 10:00:00.000|1.2.0.0.47888|Info|application|Session mode: Regular\n',
        'push-notifications_000.log': questLine('evt-2', QUEST_2, 12, '2026-03-01 10:05:00.000'),
      },
      { query: 'prompt', request: 'granted' }
    );
    setupRememberedFolder(handle, { liveSyncEnabled: true });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    expect(store.status).toBe('needs_permission');
    expect(hoisted.tarkovStore.setTaskComplete).not.toHaveBeenCalled();
    const resumed = await store.syncNow();
    expect(resumed).toBe(true);
    expect(store.isLeaderTab).toBe(true);
    await vi.waitFor(() =>
      expect(hoisted.tarkovStore.setTaskComplete).toHaveBeenCalledWith(QUEST_2)
    );
    expect(store.status).toBe('watching');
  });
  it('requires pinning an account when multiple EFT accounts are detected and applies only that account', async () => {
    const handle = makeDirHandle('log_2026.03.01_10-00-00_1.2.0.0.47888', {
      'application_000.log':
        [
          '2026-03-01 10:00:00.000|1.2.0.0.47888|Info|application|Session mode: Regular',
          '2026-03-01 10:00:01.000|1.2.0.0.47888|Info|application|SelectProfile ProfileId:aaa AccountId:1111111',
          '2026-03-01 10:02:00.000|1.2.0.0.47888|Info|application|SelectProfile ProfileId:bbb AccountId:2222222',
        ].join('\n') + '\n',
      'push-notifications_000.log':
        questLine('evt-a', QUEST_1, 12, '2026-03-01 10:01:00.000') +
        questLine('evt-b', QUEST_2, 12, '2026-03-01 10:03:00.000'),
    });
    setupRememberedFolder(handle, { liveSyncEnabled: true });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    await vi.waitFor(() => expect(store.status).toBe('needs_review'));
    expect(store.reviewReason).toBe('multiple_accounts');
    expect(store.detectedAccountIds.sort()).toEqual(['1111111', '2222222']);
    expect(hoisted.tarkovStore.setTaskComplete).not.toHaveBeenCalled();
    await store.selectPinnedAccount('1111111');
    await vi.waitFor(() =>
      expect(hoisted.tarkovStore.setTaskComplete).toHaveBeenCalledWith(QUEST_1)
    );
    expect(hoisted.tarkovStore.setTaskComplete).not.toHaveBeenCalledWith(QUEST_2);
    expect(store.status).toBe('watching');
  });
  it('pauses when the only logged account differs from the pinned account', async () => {
    const handle = makeDirHandle('log_2026.03.01_10-00-00_1.2.0.0.47888', {
      'application_000.log': [
        '2026-03-01 10:00:00.000|1.2.0.0.47888|Info|application|Session mode: Regular',
        '2026-03-01 10:00:01.000|1.2.0.0.47888|Info|application|SelectProfile ProfileId:bbb AccountId:2222222',
        '',
      ].join('\n'),
      'push-notifications_000.log': questLine(
        'evt-mismatch',
        QUEST_1,
        12,
        '2026-03-01 10:05:00.000'
      ),
    });
    setupRememberedFolder(handle, { liveSyncEnabled: true, pinnedAccountId: '1111111' });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    await vi.waitFor(() => expect(store.status).toBe('needs_review'));
    expect(hoisted.tarkovStore.setTaskComplete).not.toHaveBeenCalled();
  });
  it('resumes after a manual import resolves an unknown event and keeps the previous live cutoff', async () => {
    const checkpoint = Date.parse('2026-03-01T10:04:00Z');
    const handle = makeDirHandle('log_2026.03.01_10-00-00_1.2.0.0.47888', {
      'push-notifications_000.log': questLine('evt-manual', QUEST_1, 12, '2026-03-01 10:05:00.000'),
    });
    setupRememberedFolder(handle, { liveSyncEnabled: true, lastLiveEventAt: checkpoint });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    await store.syncNow();
    expect(store.reviewReason).toBe('unknown_mode');
    store.acknowledgeManualImport(['event:evt-manual']);
    await store.syncNow();
    expect(store.status).toBe('watching');
    expect(store.reviewReason).toBeNull();
    expect(folderState.prefs.value.lastLiveEventAt).toBe(checkpoint);
    expect(hoisted.tarkovStore.setTaskComplete).not.toHaveBeenCalled();
  });
  it('displays the newer timestamp when a manual sync follows a live event', () => {
    const handle = makeDirHandle('log_2026.03.01_10-00-00_1.2.0.0.47888', {});
    setupRememberedFolder(handle, { lastSyncedAt: 100, lastLiveEventAt: 200 });
    const store = useEftLogLiveSyncStore();
    expect(store.lastSyncedAt).toBe(200);
    store.recordLastSynced(300);
    expect(store.lastSyncedAt).toBe(300);
  });
  it('retries a failed progress save before checkpointing the already applied event', async () => {
    const handle = makeDirHandle('log_2026.03.01_10-00-00_1.2.0.0.47888', {
      'application_000.log':
        '2026-03-01 10:00:00.000|1.2.0.0.47888|Info|application|Session mode: Regular\n',
      'push-notifications_000.log': questLine('evt-retry', QUEST_1, 12, '2026-03-01 10:05:00.000'),
    });
    hoisted.tarkovStore.saveProgressNow.mockResolvedValueOnce(false);
    setupRememberedFolder(handle, { liveSyncEnabled: true });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    await vi.waitFor(() => expect(store.status).toBe('error'));
    expect(folderState.prefs.value.recentLiveEventKeys).toEqual([]);
    expect(await store.syncNow()).toBe(true);
    expect(hoisted.tarkovStore.saveProgressNow).toHaveBeenCalledTimes(2);
    expect(hoisted.tarkovStore.setTaskComplete).toHaveBeenCalledTimes(1);
    expect(folderState.prefs.value.recentLiveEventKeys).toContain('event:evt-retry');
    expect(store.recentUpdates).toHaveLength(1);
    expect(hoisted.toastAdd).toHaveBeenCalledTimes(1);
    expect(hoisted.tarkovStore.addManualActivityEntries).toHaveBeenCalledTimes(1);
  });
  it('discards old-session events when the owner changes while loading the catalog', async () => {
    const handle = makeDirHandle('log_2026.03.01_10-00-00_1.2.0.0.47888', {
      'application_000.log':
        '2026-03-01 10:00:00.000|1.2.0.0.47888|Info|application|Session mode: Regular\n',
      'push-notifications_000.log': questLine(
        'evt-old-session',
        QUEST_1,
        12,
        '2026-03-01 10:05:00.000'
      ),
    });
    const catalog = Promise.withResolvers<Task[]>();
    const started = Promise.withResolvers<undefined>();
    vi.mocked(loadEftImportTaskCatalog).mockImplementationOnce(() => {
      started.resolve(undefined);
      return catalog.promise;
    });
    setupRememberedFolder(handle, { liveSyncEnabled: true });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    const tick = store.syncNow();
    await started.promise;
    store.suspendForSessionChange();
    catalog.resolve(hoisted.tasks);
    await tick;
    expect(hoisted.tarkovStore.setTaskComplete).not.toHaveBeenCalled();
    expect(hoisted.tarkovStore.saveProgressNow).not.toHaveBeenCalled();
    expect(folderState.prefs.value.recentLiveEventKeys).toEqual([]);
  });
  it('clears on Streamer Mode without broadcasting the endpoint', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-07T10:00:20Z'));
    const post = vi.fn();
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        postMessage = post;
        close = vi.fn();
      }
    );
    const files = {
      'application_000.log':
        '2026-12-07 10:00:10.000 +00:00|1.3.5.1.48982|Debug|application|TRACE-NetworkGameCreate profileStatus: Status: Busy, Ip: 198.51.100.42, Port: 31337, Location: bigmap, RaidMode: Online, shortId: ABC123\n' +
        '2026-12-07 10:00:12.000 +00:00|1.3.5.1.48982|Info|application|GameStarted: real: 12\n',
    };
    setupRememberedFolder(makeDirHandle('log_2026.12.07_10-00-00_1.3.5.1.48982', files), {
      liveSyncEnabled: true,
    });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    await store.syncNow();
    expect(privateServer.value).toEqual({ ip: '198.51.100.42', port: 31337, recent: false });
    expect(post).toHaveBeenCalled();
    expect(JSON.stringify(post.mock.calls)).not.toContain('198.51.100.42');
    expect(JSON.stringify(store.$state)).not.toContain('198.51.100.42');
    streamerMode.value = true;
    expect(privateServer.value).toBeNull();
    await store.syncNow();
    expect(privateServer.value).toBeNull();
    streamerMode.value = false;
    await store.syncNow();
    expect(privateServer.value).toBeNull();
  });
  it('hides an old endpoint immediately on profile reset while a progress save is pending', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-07T10:00:20Z'));
    const files = {
      'application_000.log':
        '2026-12-07 10:00:00.000 +00:00|1.3.5.1.48982|Info|application|Session mode: Regular\n' +
        '2026-12-07 10:00:10.000 +00:00|1.3.5.1.48982|Debug|application|TRACE-NetworkGameCreate profileStatus: Status: Busy, Ip: 198.51.100.42, Port: 31337, Location: bigmap, RaidMode: Online, shortId: ABC123\n' +
        '2026-12-07 10:00:12.000 +00:00|1.3.5.1.48982|Info|application|GameStarted: real: 12\n',
      'push-notifications_000.log': '',
    };
    setupRememberedFolder(makeDirHandle('log_2026.12.07_10-00-00_1.3.5.1.48982', files), {
      liveSyncEnabled: true,
    });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    await store.syncNow();
    expect(store.currentRaid).toBeNull();
    expect(privateServer.value).not.toBeNull();
    const started = Promise.withResolvers<undefined>();
    const completed = Promise.withResolvers<boolean>();
    hoisted.tarkovStore.saveProgressNow.mockImplementationOnce(() => {
      started.resolve(undefined);
      return completed.promise;
    });
    files['application_000.log'] +=
      '2026-12-07 10:00:21.000 +00:00|1.3.5.1.48982|Info|application|SelectProfile\n' +
      '2026-12-07 10:00:22.000 +00:00|1.3.5.1.48982|Info|application|Session mode: Regular\n';
    files['push-notifications_000.log'] = questLine(
      'profile-reset',
      QUEST_1,
      12,
      '2026-12-07 10:00:23.000'
    );
    const tick = store.syncNow();
    try {
      await started.promise;
      expect(privateServer.value).toBeNull();
    } finally {
      completed.resolve(true);
      await tick;
    }
  });
  it('does not publish raid server details if the tick loses ownership while importing progress', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-07T10:00:05Z'));
    const files = {
      'application_000.log':
        '2026-12-07 10:00:00.000 +00:00|1.3.5.1.48982|Info|application|Session mode: Regular\n',
      'push-notifications_000.log': '',
    };
    setupRememberedFolder(makeDirHandle('log_2026.12.07_10-00-00_1.3.5.1.48982', files), {
      liveSyncEnabled: true,
    });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    await store.syncNow();
    const startedSave = Promise.withResolvers<undefined>();
    const completedSave = Promise.withResolvers<boolean>();
    hoisted.tarkovStore.saveProgressNow.mockImplementationOnce(() => {
      startedSave.resolve(undefined);
      return completedSave.promise;
    });
    files['application_000.log'] +=
      '2026-12-07 10:00:10.000 +00:00|1.3.5.1.48982|Debug|application|TRACE-NetworkGameCreate profileStatus: Status: Busy, Ip: 198.51.100.42, Port: 31337, Location: bigmap, RaidMode: Online, shortId: ABC123\n' +
      '2026-12-07 10:00:12.000 +00:00|1.3.5.1.48982|Info|application|GameStarted: real: 12\n';
    files['push-notifications_000.log'] = questLine(
      'owner-change',
      QUEST_1,
      12,
      '2026-12-07 10:00:13.000'
    );
    const tick = store.syncNow();
    await startedSave.promise;
    invalidateStartupOwnership();
    completedSave.resolve(true);
    await tick;
    expect(privateServer.value).toBeNull();
  });
  it('restores the displayed mode when a PvE import is paused during the switch', async () => {
    const switchStarted = Promise.withResolvers<undefined>();
    const finishSwitch = Promise.withResolvers<undefined>();
    hoisted.tarkovStore.switchGameMode
      .mockImplementationOnce(async () => {
        switchStarted.resolve(undefined);
        await finishSwitch.promise;
        hoisted.currentMode = 'pve';
      })
      .mockImplementationOnce(async () => {
        hoisted.currentMode = 'pvp';
      });
    const handle = makeDirHandle('log_2026.03.01_10-00-00_1.2.0.0.47888', {
      'application_000.log':
        '2026-03-01 10:00:00.000|1.2.0.0.47888|Info|application|Session mode: PVE\n',
      'push-notifications_000.log': questLine('evt-paused', QUEST_1, 12, '2026-03-01 10:05:00.000'),
    });
    setupRememberedFolder(handle, { liveSyncEnabled: true });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    const running = store.syncNow();
    await switchStarted.promise;
    store.disableLiveSync();
    finishSwitch.resolve(undefined);
    await running;
    expect(hoisted.tarkovStore.switchGameMode).toHaveBeenNthCalledWith(2, 'pvp');
    expect(hoisted.tarkovStore.setTaskComplete).not.toHaveBeenCalled();
    expect(hoisted.tarkovStore.saveProgressNow).not.toHaveBeenCalled();
  });
  it('writes imported activity in the destination mode and broadcasts cloneable updates', async () => {
    const post = vi.fn((event: { type: string; recentUpdates?: { mode: GameMode }[] }) =>
      structuredClone(event)
    );
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        postMessage = post;
        close() {}
      }
    );
    hoisted.tarkovStore.switchGameMode.mockImplementation(async (mode?: GameMode) => {
      if (mode) hoisted.currentMode = mode;
    });
    const handle = makeDirHandle('log_2026.03.01_10-00-00_1.2.0.0.47888', {
      'application_000.log':
        '2026-03-01 10:00:00.000|1.2.0.0.47888|Info|application|Session mode: PVE\n',
      'push-notifications_000.log': questLine(
        'evt-history',
        QUEST_1,
        12,
        '2026-03-01 10:05:00.000'
      ),
    });
    setupRememberedFolder(handle, { liveSyncEnabled: true });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    await store.syncNow();
    expect(hoisted.currentMode).toBe('pvp');
    expect(hoisted.tarkovStore.addManualActivityEntries).toHaveBeenCalledWith(
      [expect.objectContaining({ title: hoisted.tasks[0]?.name })],
      'pve'
    );
    expect(
      post.mock.results.some(
        ({ type, value }) =>
          type === 'return' &&
          value?.type === 'state_sync' &&
          value.recentUpdates?.some((entry) => entry.mode === 'pve')
      )
    ).toBe(true);
  });
  it('stops an active watcher when a different tab forgets the folder', async () => {
    let receive: ((event: MessageEvent) => void) | undefined;
    const post = vi.fn();
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        onmessage?: (event: MessageEvent) => void;
        constructor() {
          receive = (event) => this.onmessage?.(event);
        }
        postMessage = post;
        close() {}
      }
    );
    const handle = makeDirHandle('log_2026.03.01_10-00-00_1.2.0.0.47888', {});
    setupRememberedFolder(handle, { liveSyncEnabled: true });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    expect(store.isLeaderTab).toBe(true);
    persistedPreferences = { ...DEFAULT_PREFS };
    receive?.(
      new MessageEvent('message', {
        data: { type: 'folder_forgotten', tabId: 'follower', owner: null },
      })
    );
    expect(store.isLeaderTab).toBe(false);
    expect(store.status).toBe('unlinked');
    await store.forgetFolder();
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ type: 'folder_forgotten' }));
  });
  it('does not start a queued watcher when mirrored state already shows sync paused', async () => {
    let receive: ((event: MessageEvent) => void) | undefined;
    let grant: ((lock: object) => Promise<void>) | undefined;
    const request = vi.fn((_name: string, _options: unknown, onLock: typeof grant) => {
      grant = onLock;
      return Promise.resolve();
    });
    vi.stubGlobal('navigator', { locks: { request } });
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        onmessage?: (event: MessageEvent) => void;
        constructor() {
          receive = (event) => this.onmessage?.(event);
        }
        postMessage() {}
        close() {}
      }
    );
    const handle = makeDirHandle('log_2026.03.01_10-00-00_1.2.0.0.47888', {});
    setupRememberedFolder(handle, { liveSyncEnabled: true });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    expect(request).toHaveBeenCalledOnce();
    expect(store.isLeaderTab).toBe(false);
    const currentRaid = { location: 'bigmap', raidId: 'ABC123', startedAt: 123 };
    const mirrored = {
      type: 'state_sync',
      tabId: 'leader',
      status: 'watching',
      reviewReason: null,
      detectedAccountIds: [],
      lastCheckedAt: 123,
      recentUpdates: [],
      currentRaid,
    };
    await store.syncNow();
    expect(store.remoteSyncPending).toBe(true);
    receive?.(new MessageEvent('message', { data: { ...mirrored, owner: 'different-user' } }));
    expect(store.remoteSyncPending).toBe(true);
    expect(store.currentRaid).toBeNull();
    receive?.(new MessageEvent('message', { data: { ...mirrored, owner: null } }));
    expect(store.currentRaid).toEqual(currentRaid);
    expect(store.remoteSyncPending).toBe(false);
    persistedPreferences = { ...DEFAULT_PREFS };
    receive?.(
      new MessageEvent('message', {
        data: {
          type: 'state_sync',
          tabId: 'leader',
          owner: null,
          status: 'paused',
          reviewReason: null,
          detectedAccountIds: [],
          lastCheckedAt: null,
          recentUpdates: [],
        },
      })
    );
    receive?.(
      new MessageEvent('message', {
        data: { type: 'controls_changed', tabId: 'leader', owner: null },
      })
    );
    expect(store.currentRaid).toBeNull();
    void grant?.({});
    expect(store.isLeaderTab).toBe(false);
    expect(handle.values).not.toHaveBeenCalled();
  });
  it('rereads the matching endpoint only after a waiting tab obtains the lock', async () => {
    let receive: ((event: MessageEvent) => void) | undefined;
    let grant: ((lock: object) => Promise<void>) | undefined;
    vi.stubGlobal('navigator', {
      locks: {
        request: vi.fn((_name: string, _options: unknown, onLock: typeof grant) => {
          grant = onLock;
          return Promise.resolve();
        }),
      },
    });
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        onmessage?: (event: MessageEvent) => void;
        constructor() {
          receive = (event) => this.onmessage?.(event);
        }
        postMessage() {}
        close() {}
      }
    );
    const sessionName = 'log_2026.12.07_10-00-00_1.3.5.1.48982';
    const currentRaid = {
      location: 'bigmap',
      raidId: 'ABC123',
      startedAt: Date.parse('2026-12-07T10:00:12Z'),
    };
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-07T10:23:00Z'));
    const handle = makeDirHandle(sessionName, {
      'application_000.log':
        '2026-12-07 10:00:10.000 +00:00|1.3.5.1.48982|Debug|application|TRACE-NetworkGameCreate profileStatus: Status: Busy, Ip: 198.51.100.42, Port: 31337, Location: bigmap, RaidMode: Online, shortId: ABC123\n' +
        '2026-12-07 10:00:12.000 +00:00|1.3.5.1.48982|Info|application|GameStarted: real: 12\n',
    });
    setupRememberedFolder(handle, { liveSyncEnabled: true });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    receive?.(
      new MessageEvent('message', {
        data: {
          type: 'state_sync',
          tabId: 'leader',
          owner: null,
          status: 'watching',
          reviewReason: null,
          detectedAccountIds: [],
          lastCheckedAt: null,
          recentUpdates: [],
          currentRaid,
          raidSessionName: sessionName,
        },
      })
    );
    expect(store.currentRaid).toEqual(currentRaid);
    expect(store.isLeaderTab).toBe(false);
    await store.syncNow();
    expect(handle.values).not.toHaveBeenCalled();
    expect(privateServer.value).toBeNull();
    void grant?.({});
    await vi.waitFor(() => expect(store.lastCheckedAt).not.toBeNull());
    expect(store.isLeaderTab).toBe(true);
    expect(store.currentRaid).toEqual(currentRaid);
    expect(privateServer.value).toEqual({ ip: '198.51.100.42', port: 31337, recent: false });
  });
  it('stops the active watcher after a follower pauses live sync', async () => {
    let receive: ((event: MessageEvent) => void) | undefined;
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        onmessage?: (event: MessageEvent) => void;
        constructor() {
          receive = (event) => this.onmessage?.(event);
        }
        postMessage() {}
        close() {}
      }
    );
    const handle = makeDirHandle('log_2026.03.01_10-00-00_1.2.0.0.47888', {});
    setupRememberedFolder(handle, { liveSyncEnabled: true });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    expect(store.isLeaderTab).toBe(true);
    persistedPreferences = { ...folderState.prefs.value, liveSyncEnabled: false };
    receive?.(
      new MessageEvent('message', {
        data: { type: 'controls_changed', tabId: 'follower', owner: null },
      })
    );
    expect(store.isLeaderTab).toBe(false);
    expect(store.status).toBe('paused');
  });
  it('suppresses no-op updates when tasks already match tracker progress', async () => {
    hoisted.pvpCompletions[QUEST_1] = { complete: true };
    const handle = makeDirHandle('log_2026.03.01_10-00-00_1.2.0.0.47888', {
      'application_000.log':
        '2026-03-01 10:00:00.000|1.2.0.0.47888|Info|application|Session mode: Regular\n',
      'push-notifications_000.log': questLine('evt-noop', QUEST_1, 12, '2026-03-01 10:05:00.000'),
    });
    setupRememberedFolder(handle, { liveSyncEnabled: true });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    await vi.waitFor(() => expect(store.lastCheckedAt).not.toBeNull());
    expect(hoisted.tarkovStore.setTaskComplete).not.toHaveBeenCalled();
    expect(hoisted.tarkovStore.saveProgressNow).not.toHaveBeenCalled();
    expect(hoisted.toastAdd).not.toHaveBeenCalled();
  });
  it.each(['missing', 'stale', 'current'] as const)(
    'imports a trusted start for an active Jaeger task when EFT evidence is %s',
    async (evidence) => {
      const id = TASK_ID_REGISTRY.CUT_DOWN_TO_THE_ROOT;
      const signature = importedAcceptanceSignature(id)!;
      hoisted.pvpCompletions[id] = { active: true, timestamp: 1000 };
      if (evidence !== 'missing') {
        hoisted.tarkovStore.$state.pvp.taskAvailability[id] = {
          requirements: signature,
          timestamp: evidence === 'stale' ? 999 : 1001,
        };
      }
      const catalog = vi.mocked(loadEftImportTaskCatalog);
      catalog.mockResolvedValueOnce([...hoisted.tasks, { id, name: 'Cut Down to the Root' }]);
      const handle = makeDirHandle('log_2026.03.01_10-00-00_1.2.0.0.47888', {
        'application_000.log':
          '2026-03-01 10:00:00.000|1.2.0.0.47888|Info|application|Session mode: Regular\n',
        'push-notifications_000.log': questLine('evt-jaeger', id, 10, '2026-03-01 10:05:00.000'),
      });
      setupRememberedFolder(handle, { liveSyncEnabled: true });
      const store = useEftLogLiveSyncStore();
      await store.hydrateOnStartup();
      await vi.waitFor(() => expect(store.lastCheckedAt).not.toBeNull());
      if (evidence === 'current') {
        expect(hoisted.tarkovStore.confirmTaskAvailability).not.toHaveBeenCalled();
        expect(hoisted.tarkovStore.saveProgressNow).not.toHaveBeenCalled();
      } else {
        expect(hoisted.tarkovStore.confirmTaskAvailability).toHaveBeenCalledWith(id, signature);
        expect(hoisted.tarkovStore.saveProgressNow).toHaveBeenCalledOnce();
      }
      expect(hoisted.tarkovStore.setTaskActive).not.toHaveBeenCalled();
    }
  );
  it('defers applying updates when progress imports are blocked', async () => {
    blockedRef.value = true;
    const handle = makeDirHandle('log_2026.03.01_10-00-00_1.2.0.0.47888', {
      'application_000.log':
        '2026-03-01 10:00:00.000|1.2.0.0.47888|Info|application|Session mode: Regular\n',
      'push-notifications_000.log': questLine('evt-blk', QUEST_1, 12, '2026-03-01 10:05:00.000'),
    });
    setupRememberedFolder(handle, { liveSyncEnabled: true });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    await vi.waitFor(() => expect(store.lastCheckedAt).not.toBeNull());
    expect(hoisted.tarkovStore.setTaskComplete).not.toHaveBeenCalled();
    blockedRef.value = false;
    await store.syncNow();
    await vi.waitFor(() =>
      expect(hoisted.tarkovStore.setTaskComplete).toHaveBeenCalledWith(QUEST_1)
    );
  });
  it('re-reads new events when a pending batch survives pausing an in-flight disk read', async () => {
    blockedRef.value = true;
    const files = {
      'application_000.log':
        '2026-03-01 10:00:00.000|1.2.0.0.47888|Info|application|Session mode: Regular\n',
      'push-notifications_000.log': questLine(
        'evt-pending',
        QUEST_1,
        12,
        '2026-03-01 10:05:00.000'
      ),
    };
    const handle = makeDirHandle('log_2026.03.01_10-00-00_1.2.0.0.47888', files);
    const values = vi.mocked(handle.values);
    const readFiles = values.getMockImplementation()!;
    const reading = Promise.withResolvers<undefined>();
    const releaseRead = Promise.withResolvers<undefined>();
    setupRememberedFolder(handle, { liveSyncEnabled: true });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    await store.syncNow();
    expect(hoisted.tarkovStore.setTaskComplete).not.toHaveBeenCalled();
    files['push-notifications_000.log'] += questLine(
      'evt-overlap',
      QUEST_2,
      12,
      '2026-03-01 10:06:00.000'
    );
    values.mockImplementationOnce(async function* () {
      reading.resolve(undefined);
      await releaseRead.promise;
      yield* readFiles();
    });
    const tick = store.syncNow();
    await reading.promise;
    store.disableLiveSync();
    releaseRead.resolve(undefined);
    await tick;
    blockedRef.value = false;
    await store.enableLiveSync();
    await store.syncNow();
    expect(hoisted.tarkovStore.setTaskComplete).toHaveBeenCalledWith(QUEST_1);
    expect(hoisted.tarkovStore.setTaskComplete).toHaveBeenCalledWith(QUEST_2);
  });
  it('skips disk polling on non-leader tabs when another tab holds the Web Lock', async () => {
    const request = vi.fn(
      async (_name: string, _opts: unknown, cb: (lock: Lock | null) => Promise<unknown>) => cb(null)
    );
    vi.stubGlobal('navigator', { ...navigator, locks: { request } });
    const handle = makeDirHandle('log_2026.03.01_10-00-00_1.2.0.0.47888', {
      'push-notifications_000.log': questLine('evt-tab', QUEST_1, 12, '2026-03-01 10:05:00.000'),
    });
    setupRememberedFolder(handle, { liveSyncEnabled: true });
    const store = useEftLogLiveSyncStore();
    await store.hydrateOnStartup();
    expect(store.status).toBe('watching');
    expect(store.isLeaderTab).toBe(false);
    vi.useFakeTimers();
    try {
      await store.syncNow();
      expect(store.remoteSyncPending).toBe(true);
      await vi.advanceTimersByTimeAsync(8_000);
      expect(store.remoteSyncPending).toBe(false);
      expect(store.status).toBe('watching');
      expect(handle.values).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
  describe('foreground catch-up', () => {
    const focus = () => window.dispatchEvent(new Event('focus'));
    const show = () => document.dispatchEvent(new Event('visibilitychange'));
    async function leadingStore() {
      vi.useFakeTimers();
      vi.stubGlobal('FileSystemObserver', undefined);
      const handle = makeDirHandle('log_2026.03.01_10-00-00_1.2.0.0.47888', {});
      setupRememberedFolder(handle, { liveSyncEnabled: true });
      const store = useEftLogLiveSyncStore();
      await store.hydrateOnStartup();
      await store.syncNow();
      expect(store.isLeaderTab).toBe(true);
      vi.mocked(handle.values).mockClear();
      return { store, values: vi.mocked(handle.values) };
    }
    afterEach(() => {
      vi.useRealTimers();
    });
    it('reads the folder when the leading tab regains focus or becomes visible', async () => {
      const { store, values } = await leadingStore();
      focus();
      await vi.advanceTimersByTimeAsync(50);
      expect(values).toHaveBeenCalledOnce();
      await store.syncNow();
      values.mockClear();
      show();
      await vi.advanceTimersByTimeAsync(50);
      expect(values).toHaveBeenCalledOnce();
    });
    it.each<[name: string, change: () => void]>([
      [
        'the document is hidden',
        () => vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden'),
      ],
      [
        'live sync was turned off elsewhere',
        () => (folderState.prefs.value = { ...folderState.prefs.value, liveSyncEnabled: false }),
      ],
      ['the folder is no longer linked', () => (folderState.directory.value = null)],
    ])('does not read the folder in the foreground when %s', async (_name, change) => {
      const { values } = await leadingStore();
      change();
      focus();
      show();
      await vi.advanceTimersByTimeAsync(50);
      expect(values).not.toHaveBeenCalled();
    });
    it('does not read the folder in the foreground on a tab that is not leading', async () => {
      const request = vi.fn(
        async (_name: string, _opts: unknown, cb: (lock: Lock | null) => Promise<unknown>) =>
          cb(null)
      );
      vi.stubGlobal('navigator', { ...navigator, locks: { request } });
      vi.useFakeTimers();
      const handle = makeDirHandle('log_2026.03.01_10-00-00_1.2.0.0.47888', {});
      setupRememberedFolder(handle, { liveSyncEnabled: true });
      const store = useEftLogLiveSyncStore();
      await store.hydrateOnStartup();
      expect(store.isLeaderTab).toBe(false);
      focus();
      show();
      await vi.advanceTimersByTimeAsync(50);
      expect(handle.values).not.toHaveBeenCalled();
    });
  });
  describe('permission prompts', () => {
    const folderName = 'log_2026.03.01_10-00-00_1.2.0.0.47888';
    type LiveSyncStore = ReturnType<typeof useEftLogLiveSyncStore>;
    const entryPoints: [name: string, run: (store: LiveSyncStore) => Promise<boolean>][] = [
      ['resuming', (store) => store.resumeWithPermission()],
      ['enabling live sync', (store) => store.enableLiveSync()],
    ];
    it('does not resume while live sync is off or without a linked folder', async () => {
      const handle = makeDirHandle(folderName, {});
      setupRememberedFolder(handle, { liveSyncEnabled: false });
      const store = useEftLogLiveSyncStore();
      await expect(store.resumeWithPermission()).resolves.toBe(false);
      expect(handle.queryPermission).not.toHaveBeenCalled();
      folderState.directory.value = null;
      folderState.prefs.value = { ...DEFAULT_PREFS, liveSyncEnabled: true };
      await expect(store.resumeWithPermission()).resolves.toBe(false);
      expect(store.status).toBe('unlinked');
      expect(store.isLeaderTab).toBe(false);
    });
    it.each(entryPoints)(
      'asks for permission again when %s is still denied',
      async (_name, run) => {
        const handle = makeDirHandle(folderName, {}, { query: 'prompt', request: 'denied' });
        setupRememberedFolder(handle, { liveSyncEnabled: true });
        const store = useEftLogLiveSyncStore();
        await expect(run(store)).resolves.toBe(false);
        expect(handle.requestPermission).toHaveBeenCalledOnce();
        expect(store.status).toBe('needs_permission');
        expect(store.isLeaderTab).toBe(false);
      }
    );
    it.each(entryPoints)('starts watching once %s is granted', async (_name, run) => {
      const handle = makeDirHandle(folderName, {}, { query: 'prompt', request: 'granted' });
      setupRememberedFolder(handle, { liveSyncEnabled: true });
      const store = useEftLogLiveSyncStore();
      await expect(run(store)).resolves.toBe(true);
      expect(store.status).toBe('watching');
      await vi.waitFor(() => expect(store.isLeaderTab).toBe(true));
    });
    it.each(entryPoints)(
      'ignores a grant that arrives after live sync was paused while %s',
      async (_name, run) => {
        const handle = makeDirHandle(folderName, {});
        setupRememberedFolder(handle, { liveSyncEnabled: true });
        const store = useEftLogLiveSyncStore();
        vi.mocked(handle.queryPermission!).mockImplementationOnce(async () => {
          store.disableLiveSync();
          return 'granted';
        });
        await expect(run(store)).resolves.toBe(false);
        expect(store.status).toBe('paused');
        expect(store.isLeaderTab).toBe(false);
      }
    );
  });
});
