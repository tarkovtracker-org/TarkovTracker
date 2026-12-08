// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultState, type UserState } from '@/stores/progressState';
import { mergeProgressData } from '@/stores/tarkov/progressMerge';
import { performReset, resolveInitialSyncState } from '@/stores/tarkov/resetEngine';
import { invalidateStartupOwnership } from '@/stores/tarkov/startupOwnership';
import { ACTIVE_SEASON_NUMBER, type GameMode } from '@/utils/constants';
const trackingModes = vi.hoisted((): GameMode[] => []);
vi.mock('@/utils/constants', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/constants')>()),
  TRACKING_GAME_MODES: trackingModes,
}));
const {
  clearProgressStorageMock,
  pendingCloudChanges,
  registeredController,
  unsavedProgressChanges,
  saveSupersededProgressCopyMock,
  supabaseContext,
  syncProgressStateMock,
} = vi.hoisted(() => ({
  clearProgressStorageMock: vi.fn(async (_owner?: string | null, _cloudHeld?: boolean) => true),
  pendingCloudChanges: { value: false },
  registeredController: {
    value: null as { acknowledgeExternalSave: (saved: unknown) => void } | null,
  },
  unsavedProgressChanges: { value: false },
  saveSupersededProgressCopyMock: vi.fn((): { id: string } | null => ({ id: 'copy-1' })),
  supabaseContext: {
    client: {},
    user: { id: 'user-1' as string | null, loggedIn: true },
  },
  syncProgressStateMock: vi.fn(async () => ({ error: null as { message: string } | null })),
}));
mockNuxtImport('useNuxtApp', () => () => ({ $supabase: supabaseContext }));
vi.mock('@/stores/tarkov/progressPersistence', () => ({
  syncProgressState: syncProgressStateMock,
}));
vi.mock('@/stores/tarkov/localStorage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/stores/tarkov/localStorage')>()),
  clearActiveProgressStorage: clearProgressStorageMock,
}));
vi.mock('@/stores/tarkov/realtimeListener', () => ({
  getRegisteredSyncController: () => registeredController.value,
}));
vi.mock('@/stores/tarkov/progressSaveStatus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/stores/tarkov/progressSaveStatus')>()),
  hasPendingCloudChanges: () => pendingCloudChanges.value,
  hasUnsavedProgressChanges: () => unsavedProgressChanges.value,
}));
vi.mock('@/stores/tarkov/supersededProgress', () => ({
  saveSupersededProgressCopy: saveSupersededProgressCopyMock,
}));
const createStore = () => {
  const state: UserState = structuredClone(defaultState);
  state.pvp = { ...state.pvp, level: 42, progressEpoch: 3, taskCompletions: { pvpTask: {} } };
  state.pve = { ...state.pve, level: 21, taskCompletions: { pveTask: {} } };
  state.seasonal = {
    ...state.seasonal,
    level: 17,
    progressEpoch: 4,
    taskCompletions: { seasonalTask: {} },
  };
  return {
    $state: state,
    $patch: (fn: (draft: UserState) => void) => fn(state),
  };
};
describe('performReset seasonal', () => {
  beforeEach(() => {
    trackingModes.splice(0, trackingModes.length, 'pvp', 'pve', 'seasonal');
    vi.clearAllMocks();
    localStorage.clear();
    clearProgressStorageMock.mockReset().mockResolvedValue(true);
    supabaseContext.user.loggedIn = true;
    supabaseContext.user.id = 'user-1';
    syncProgressStateMock.mockResolvedValue({ error: null });
    pendingCloudChanges.value = false;
    unsavedProgressChanges.value = false;
    registeredController.value = null;
    saveSupersededProgressCopyMock.mockClear();
  });
  it('rejects a dedicated Seasonal reset during the pause', async () => {
    trackingModes.pop();
    const store = createStore();
    await expect(performReset('seasonal', store)).rejects.toThrow('Seasonal tracking is paused');
    expect(store.$state.seasonal.level).toBe(17);
    expect(syncProgressStateMock).not.toHaveBeenCalled();
  });
  it('preserves Seasonal data when resetting both available modes during the pause', async () => {
    trackingModes.pop();
    const store = createStore();
    const seasonal = structuredClone(store.$state.seasonal);
    await performReset('all', store);
    expect(store.$state.pvp.level).toBe(defaultState.pvp.level);
    expect(store.$state.pve.level).toBe(defaultState.pve.level);
    expect(store.$state.seasonal).toEqual(seasonal);
    expect(saveSupersededProgressCopyMock).toHaveBeenCalledWith(
      'user-1',
      'seasonal',
      ACTIVE_SEASON_NUMBER,
      seasonal
    );
    expect(syncProgressStateMock).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      expect.objectContaining({ seasonal })
    );
  });
  it('keeps the active local copy if a paused Seasonal snapshot cannot be retained', async () => {
    trackingModes.pop();
    registeredController.value = { acknowledgeExternalSave: vi.fn() };
    saveSupersededProgressCopyMock.mockReturnValueOnce(null);
    const store = createStore();
    await expect(performReset('pvp', store)).rejects.toThrow(
      'Could not retain pending progress before reset'
    );
    expect(store.$state.pvp.level).toBe(42);
    expect(syncProgressStateMock).not.toHaveBeenCalled();
    expect(clearProgressStorageMock).not.toHaveBeenCalled();
  });
  it.each(['different-owner', 'A-B-A'] as const)(
    'does not apply or clear a delayed cloud reset after %s session replacement',
    async (transition) => {
      const store = createStore();
      const before = structuredClone(store.$state);
      const gate = Promise.withResolvers<{ error: null }>();
      syncProgressStateMock.mockReturnValueOnce(gate.promise);
      const reset = performReset('seasonal', store);
      supabaseContext.user.id = 'user-2';
      invalidateStartupOwnership();
      if (transition === 'A-B-A') supabaseContext.user.id = 'user-1';
      gate.resolve({ error: null });
      await reset;
      expect(store.$state).toEqual(before);
      expect(clearProgressStorageMock).not.toHaveBeenCalled();
    }
  );
  it.each(['pvp', 'pve', 'seasonal'] as const)(
    'keeps a preferred lower %s level when startup merges timestamped progress',
    (mode) => {
      for (const localPreferred of [false, true]) {
        const local = structuredClone(defaultState);
        const remote = structuredClone(defaultState);
        const preferred = localPreferred ? local : remote;
        const older = localPreferred ? remote : local;
        preferred[mode].level = 2;
        older[mode].level = 7;
        preferred[mode].progressEpoch = older[mode].progressEpoch = 1;
        older[mode].taskCompletions.task = { complete: true, timestamp: 10 };
        const result = resolveInitialSyncState(local, remote, 10, 20, 1, 1, {
          mergeModeSnapshots: true,
          localModeTimestamps: { [mode]: localPreferred ? 30 : 10 },
          modeUpdatedAt: { [mode]: 20 },
        });
        expect(result[mode]).toMatchObject({ level: 2, progressEpoch: 1 });
        expect(result[mode].taskCompletions.task?.complete).toBe(true);
      }
    }
  );
  it('merges timestamped progress when a visibility-only mode timestamp is newer', () => {
    const local = structuredClone(defaultState);
    const remote = structuredClone(defaultState);
    local.pvp.taskCompletions.localTask = { complete: true, timestamp: 20 };
    local.pvp.hideoutModules.module = { complete: true, timestamp: 20 };
    remote.pvp.taskCompletions.remoteTask = { complete: true, timestamp: 10 };
    const result = resolveInitialSyncState(local, remote, 20, 30, 2, 1, {
      mergeModeSnapshots: true,
    });
    expect(result.pvp.taskCompletions.localTask?.complete).toBe(true);
    expect(result.pvp.taskCompletions.remoteTask?.complete).toBe(true);
    expect(result.pvp.hideoutModules.module?.complete).toBe(true);
    remote.pvp.progressEpoch = 1;
    expect(
      resolveInitialSyncState(local, remote, 20, 30, 2, 1, { mergeModeSnapshots: true }).pvp
        .taskCompletions.localTask
    ).toBeUndefined();
  });
  it('does not use unrelated mode scores when both mode clocks are unknown', () => {
    const local = structuredClone(defaultState);
    const remote = structuredClone(defaultState);
    local.pve.displayName = 'stale local name';
    local.pve.taskObjectives.objective = { count: 4, timestamp: 20 };
    remote.pve.displayName = 'remote name';
    remote.pve.taskObjectives.objective = { count: 1, timestamp: 10 };
    const result = resolveInitialSyncState(local, remote, 0, 30, 99, 1, {
      localModeTimestamps: { pve: 0 },
      modeUpdatedAt: {},
    });
    expect(result.pve.displayName).toBe('remote name');
    expect(result.pve.taskObjectives.objective?.count).toBe(4);
  });
  it.each(['pvp', 'pve', 'seasonal'] as const)(
    'does not lend account metadata freshness to unknown %s progress',
    (mode) => {
      const local = structuredClone(defaultState);
      const remote = structuredClone(defaultState);
      local[mode].displayName = null;
      local[mode].skillOffsets = {};
      local[mode].taskObjectives.objective = { count: 0, timestamp: 20 };
      remote[mode].displayName = 'older name';
      remote[mode].skillOffsets = { Endurance: 4 };
      remote[mode].taskObjectives.objective = { count: 5, timestamp: 10 };
      remote[mode].taskCompletions.remoteTask = { complete: true, timestamp: 10 };
      remote.gameEdition = 4;
      const result = resolveInitialSyncState(local, remote, 10, 30, 1, 99, {
        localModeTimestamps: { [mode]: 20 },
        modeUpdatedAt: {},
      });
      expect(result.gameEdition).toBe(4);
      expect(result[mode]).toMatchObject({ displayName: null, skillOffsets: {} });
      expect(result[mode].skillOffsets).toEqual({});
      expect(result[mode].taskObjectives.objective?.count).toBe(0);
      expect(result[mode].taskCompletions.remoteTask?.complete).toBe(true);
      remote[mode].progressEpoch = 1;
      const reset = resolveInitialSyncState(local, remote, 10, 30, 1, 99, {
        localModeTimestamps: { [mode]: 20 },
        modeUpdatedAt: {},
      });
      expect(reset[mode].progressEpoch).toBe(1);
      expect(reset[mode].displayName).toBe('older name');
    }
  );
  it.each([true, false])(
    'preserves newer count decrements and explicit clears (local preferred: %s)',
    (preferLocal) => {
      const local = structuredClone(defaultState);
      const remote = structuredClone(defaultState);
      const preferred = preferLocal ? local : remote;
      const older = preferLocal ? remote : local;
      preferred.pvp.taskObjectives.objective = { count: 0, complete: false };
      older.pvp.taskObjectives.objective = { count: 5, complete: true };
      // Per-entry timestamps override the overall snapshot preference.
      preferred.pvp.hideoutParts.part = { count: 8, timestamp: 10 };
      older.pvp.hideoutParts.part = { count: 2, timestamp: 20 };
      const result = resolveInitialSyncState(local, remote, preferLocal ? 30 : 10, 20, 1, 1, {
        mergeModeSnapshots: true,
      });
      expect(result.pvp.taskObjectives.objective?.count).toBe(0);
      expect(result.pvp.taskObjectives.objective?.complete).toBe(false);
      expect(result.pvp.hideoutParts.part?.count).toBe(2);
    }
  );
  it.each([false, true])(
    'handles count entries without numeric counts (timestamp preference: %s)',
    (preferNewerCount) => {
      const local = structuredClone(defaultState.pvp);
      const remote = structuredClone(defaultState.pvp);
      local.taskObjectives.noCounts = { complete: false, timestamp: 1 };
      remote.taskObjectives.noCounts = { complete: true, timestamp: 2 };
      local.hideoutParts.olderCount = { count: 4, timestamp: 1 };
      remote.hideoutParts.olderCount = { complete: true, timestamp: 2 };
      local.taskObjectives.decreased = { count: 4, timestamp: 1 };
      remote.taskObjectives.decreased = { count: 2, timestamp: 2 };
      const result = mergeProgressData(local, remote, preferNewerCount);
      expect(result.taskObjectives.decreased?.count).toBe(preferNewerCount ? 2 : 4);
      expect(result.taskObjectives.noCounts?.count).toBe(0);
      expect(result.hideoutParts.olderCount?.count).toBe(4);
    }
  );
  it.each([true, false])(
    'preserves preferred profile clears at startup (local: %s)',
    (localWins) => {
      const local = structuredClone(defaultState);
      const remote = structuredClone(defaultState);
      const preferred = localWins ? local : remote;
      const older = localWins ? remote : local;
      preferred.pvp.displayName = null;
      preferred.pvp.skillOffsets = {};
      older.pvp.displayName = 'old name';
      older.pvp.skillOffsets = { Endurance: 4 };
      older.pvp.taskCompletions.remoteTask = { complete: true, timestamp: 10 };
      const result = resolveInitialSyncState(local, remote, localWins ? 30 : 10, 20, 1, 1, {
        mergeModeSnapshots: true,
      });
      expect(result.pvp).toMatchObject({ displayName: null, skillOffsets: {} });
      expect(result.pvp.skillOffsets).toEqual({});
      expect(result.pvp.taskCompletions.remoteTask?.complete).toBe(true);
    }
  );
  it('resets only the seasonal mode and leaves persistent progress untouched', async () => {
    const store = createStore();
    await performReset('seasonal', store);
    expect(store.$state.seasonal.level).toBe(defaultState.seasonal.level);
    expect(store.$state.seasonal.taskCompletions).toEqual({});
    expect(store.$state.pvp.level).toBe(42);
    expect(store.$state.pvp.taskCompletions).toEqual({ pvpTask: {} });
    expect(store.$state.pve.level).toBe(21);
    expect(store.$state.pve.taskCompletions).toEqual({ pveTask: {} });
  });
  it('bumps only the seasonal progress epoch so the wipe wins over older progress', async () => {
    const store = createStore();
    await performReset('seasonal', store);
    expect(store.$state.seasonal.progressEpoch).toBeGreaterThan(4);
    expect(store.$state.pvp.progressEpoch).toBe(3);
  });
  it('sends the reset seasonal payload and the active season to the sync RPC', async () => {
    const store = createStore();
    await performReset('seasonal', store);
    expect(syncProgressStateMock).toHaveBeenCalledTimes(1);
    const [, userId, syncedState] = syncProgressStateMock.mock.calls[0] as unknown as [
      unknown,
      string,
      UserState,
    ];
    expect(userId).toBe('user-1');
    expect(syncedState.seasonal.taskCompletions).toEqual({});
    expect(syncedState.seasonal.progressEpoch).toBeGreaterThan(4);
    expect(syncedState.seasonalSeasonNumber).toBe(ACTIVE_SEASON_NUMBER);
    expect(syncedState.pvp.level).toBe(42);
    expect(syncedState.pve.level).toBe(21);
    expect(syncedState.currentGameMode).toBe(store.$state.currentGameMode);
    expect(syncedState.gameEdition).toBe(store.$state.gameEdition);
  });
  it('retains affected owner progress before a reset with pending cloud changes', async () => {
    pendingCloudChanges.value = true;
    const store = createStore();
    const displacedProgress = structuredClone(store.$state.seasonal);
    await performReset('seasonal', store);
    expect(saveSupersededProgressCopyMock).toHaveBeenCalledWith(
      'user-1',
      'seasonal',
      ACTIVE_SEASON_NUMBER,
      displacedProgress
    );
  });
  it('archives controllerless unsaved changes before resetting a mode', async () => {
    unsavedProgressChanges.value = true;
    const store = createStore();
    const displacedProgress = structuredClone(store.$state.pvp);
    await performReset('pvp', store);
    expect(saveSupersededProgressCopyMock).toHaveBeenCalledWith(
      'user-1',
      'pvp',
      null,
      displacedProgress
    );
  });
  it('archives authenticated local changes when no sync controller can confirm acknowledgement', async () => {
    const store = createStore();
    const displacedProgress = structuredClone(store.$state.pvp);
    await performReset('pvp', store);
    expect(pendingCloudChanges.value).toBe(false);
    expect(unsavedProgressChanges.value).toBe(false);
    expect(saveSupersededProgressCopyMock).toHaveBeenCalledWith(
      'user-1',
      'pvp',
      null,
      displacedProgress
    );
    expect(saveSupersededProgressCopyMock.mock.invocationCallOrder[0]).toBeLessThan(
      syncProgressStateMock.mock.invocationCallOrder[0]!
    );
  });
  it('clears only the owner active copy as a deliberate reset, not an owner change', async () => {
    const store = createStore();
    await performReset('pvp', store);
    expect(clearProgressStorageMock).toHaveBeenCalledWith('user-1', true);
  });
  it('does not complete a signed-in reset whose active copy could not be cleared', async () => {
    clearProgressStorageMock.mockResolvedValueOnce(false);
    await expect(performReset('seasonal', createStore())).rejects.toThrow(
      'Local progress could not be cleared after reset'
    );
  });
  it('keeps no superseded copy for modes that are still at their defaults', async () => {
    pendingCloudChanges.value = true;
    const store = createStore();
    store.$state.pve = structuredClone(defaultState.pve);
    await performReset('all', store);
    const retainedModes = saveSupersededProgressCopyMock.mock.calls.map(
      (call) => (call as unknown[])[1]
    );
    expect(retainedModes).toContain('pvp');
    expect(retainedModes).not.toContain('pve');
  });
  it('does not archive or require storage for a mode holding only an earlier reset clock', async () => {
    saveSupersededProgressCopyMock.mockReturnValue(null);
    try {
      const store = createStore();
      store.$state.pve = { ...structuredClone(defaultState.pve), progressEpoch: 2 };
      await expect(performReset('pve', store)).resolves.toBeUndefined();
      expect(saveSupersededProgressCopyMock).not.toHaveBeenCalled();
      expect(store.$state.pve.progressEpoch).toBe(3);
    } finally {
      saveSupersededProgressCopyMock.mockReturnValue({ id: 'copy-1' });
    }
  });
  it('aborts a controllerless idle-status reset when local progress cannot be archived', async () => {
    saveSupersededProgressCopyMock.mockReturnValueOnce(null);
    const store = createStore();
    await expect(performReset('pvp', store)).rejects.toThrow(
      'Could not retain pending progress before reset'
    );
    expect(store.$state.pvp.level).toBe(42);
    expect(syncProgressStateMock).not.toHaveBeenCalled();
    expect(clearProgressStorageMock).not.toHaveBeenCalled();
  });
  it('aborts a controllerless reset when its unsaved copy cannot be retained', async () => {
    unsavedProgressChanges.value = true;
    saveSupersededProgressCopyMock.mockReturnValueOnce(null);
    const store = createStore();
    await expect(performReset('pvp', store)).rejects.toThrow(
      'Could not retain pending progress before reset'
    );
    expect(store.$state.pvp.level).toBe(42);
    expect(syncProgressStateMock).not.toHaveBeenCalled();
    expect(clearProgressStorageMock).not.toHaveBeenCalled();
  });
  it('acknowledges the reset state the RPC saved so it is not reported or uploaded again', async () => {
    const acknowledgeExternalSave = vi.fn();
    registeredController.value = { acknowledgeExternalSave };
    const store = createStore();
    await performReset('seasonal', store);
    expect(acknowledgeExternalSave).toHaveBeenCalledOnce();
    const saved = acknowledgeExternalSave.mock.calls[0]![0] as UserState;
    expect(saved).toEqual(store.$state);
    expect(saved).toBe((syncProgressStateMock.mock.calls[0] as unknown[])[2]);
  });
  it('keeps local state intact when the remote reset fails', async () => {
    syncProgressStateMock.mockResolvedValue({ error: { message: 'network down' } });
    const store = createStore();
    await expect(performReset('seasonal', store)).rejects.toThrow('network down');
    expect(store.$state.seasonal.level).toBe(17);
    expect(clearProgressStorageMock).not.toHaveBeenCalled();
  });
  it('resets seasonal locally without a sync when signed out', async () => {
    supabaseContext.user.loggedIn = false;
    supabaseContext.user.id = null;
    const store = createStore();
    await performReset('seasonal', store);
    expect(syncProgressStateMock).not.toHaveBeenCalled();
    expect(store.$state.seasonal.level).toBe(defaultState.seasonal.level);
    expect(store.$state.pvp.level).toBe(42);
  });
});
describe('startup manual activity history', () => {
  it.each(['pvp', 'pve', 'seasonal'] as const)(
    'unions %s history when selecting one progress snapshot',
    (mode) => {
      const local = structuredClone(defaultState);
      const remote = structuredClone(defaultState);
      const entry = {
        timestamp: 100,
        type: 'task' as const,
        action: 'complete' as const,
        title: 'Task',
      };
      local[mode].manualActivityHistory = [{ ...entry, id: 'local' }];
      remote[mode].manualActivityHistory = [{ ...entry, id: 'remote' }];
      for (const localTime of [10, 30]) {
        const result = resolveInitialSyncState(local, remote, localTime, 20, 1, 1);
        expect(result[mode].manualActivityHistory?.map((row) => row.id)).toEqual([
          'local',
          'remote',
        ]);
      }
      remote[mode].manualActivityEpoch = 1;
      remote[mode].manualActivityHistory = [];
      expect(
        resolveInitialSyncState(local, remote, 30, 20, 1, 1)[mode].manualActivityHistory
      ).toEqual([]);
      // Drop back to an equal history generation so the assertion below can only
      // pass through the full-reset epoch branch.
      remote[mode].manualActivityEpoch = 0;
      remote[mode].progressEpoch = 1;
      expect(
        resolveInitialSyncState(local, remote, 30, 20, 1, 1)[mode].manualActivityHistory
      ).toEqual([]);
    }
  );
});
vi.mock('@/stores/tarkov/progressAuthority', async () => {
  const { createProgressPolicyAuthority } = await import('#tests/test-helpers/progressAuthority');
  return createProgressPolicyAuthority();
});
