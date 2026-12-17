// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import {
  emptyTaskIdAliases,
  type TaskIdAliases,
} from '@tarkovtracker/progress-contracts/taskIdAliases';
import { flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, shallowRef } from 'vue';
import {
  applyTeammateProgressEvent,
  useTeamStoreWithSupabase,
  useTeammateStores,
} from '@/stores/useTeamStore';
import { ACTIVE_SEASON_NUMBER } from '@/utils/constants';
import { logger } from '@/utils/logger';
const mocks = vi.hoisted(() => ({
  eq: vi.fn(),
  rpc: vi.fn(),
  replay: vi.fn(),
  cleanup: vi.fn(),
  toastAdd: vi.fn(),
  user: { id: 'self', loggedIn: false },
}));
const taskIdAliases = shallowRef<TaskIdAliases>();
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({
    get taskIdAliases() {
      return taskIdAliases.value;
    },
  }),
}));
vi.mock('@/stores/useSystemStore', () => ({
  getTeamIdFromState: () => null,
  useSystemStoreWithSupabase: () => ({ systemStore: { $state: {} } }),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    getCurrentGameMode: () => 'pvp',
    $state: { currentGameMode: 'pvp', pvp: {} },
  }),
}));
vi.mock('@/composables/supabase/useSupabaseListener', () => ({
  useSupabaseListener: () => ({ cleanup: mocks.cleanup, isSubscribed: { value: false } }),
}));
vi.mock('@/composables/useSafeToast', () => ({ useSafeToast: () => ({ add: mocks.toastAdd }) }));
vi.mock('@/stores/tarkov/metadataStoreBridge', () => ({
  replayProgressMetadataMigration: mocks.replay,
}));
mockNuxtImport('useNuxtApp', () => () => ({
  $supabase: {
    user: mocks.user,
    client: { from: () => ({ select: () => ({ eq: mocks.eq }) }), rpc: mocks.rpc },
  },
}));
const row = (level: number, mode = 'pvp', season = 0) => ({
  game_mode: mode,
  season_number: season,
  progress_data: { level },
});
const emitProgress = (data: Record<string, unknown>) =>
  window.dispatchEvent(
    new CustomEvent('teammate-mode-progress', { detail: { user_id: 'other', ...data } })
  );
let scope: ReturnType<typeof effectScope>;
let instance: ReturnType<typeof useTeamStoreWithSupabase>;
let flow: ReturnType<typeof useTeammateStores>;
const addMember = async (mode: 'pvp' | 'pve' | 'seasonal' = 'pvp') => {
  instance.teamStore.members = ['self', 'other'];
  instance.teamStore.memberProfiles = {
    other: {
      gameMode: mode,
      gameEdition: 4,
      displayName: 'Teammate',
      level: 10,
      tasksCompleted: 0,
    },
  };
  await flushPromises();
};
describe('teammate store hydration and lifetime', () => {
  beforeEach(async () => {
    taskIdAliases.value = undefined;
    setActivePinia(createPinia());
    mocks.eq.mockReset().mockResolvedValue({ data: [], error: null });
    mocks.rpc.mockReset().mockResolvedValue({ data: null, error: null });
    instance = useTeamStoreWithSupabase();
    await flushPromises();
    scope = effectScope();
    flow = scope.run(() => useTeammateStores())!;
    await flushPromises();
  });
  afterEach(() => {
    scope.stop();
    instance.cleanup();
  });
  it('hydrates actual teammate stores, excludes self and preserves mode identity', async () => {
    mocks.eq.mockResolvedValue({
      data: [row(21), row(32, 'pve'), row(43, 'seasonal', ACTIVE_SEASON_NUMBER)],
      error: null,
    });
    await addMember('pve');
    expect(Object.keys(flow.teammateStores.value)).toEqual(['other']);
    expect(flow.teammateStores.value.other?.$state).toMatchObject({
      currentGameMode: 'pve',
      gameEdition: 4,
      pvp: { level: 21 },
      pve: { level: 32 },
      seasonal: { level: 43 },
    });
    expect(mocks.replay).toHaveBeenCalled();
  });
  it('reprojects hydrated and live teammate progress when its mode ledger arrives', async () => {
    const task = '111111111111111111111111';
    const objective = '222222222222222222222222';
    const recorded = {
      taskCompletions: { placeholder_quest: { complete: true, timestamp: 20 } },
      taskObjectives: { placeholder_quest_obj1: { count: 3, timestamp: 21 } },
    };
    mocks.eq.mockResolvedValue({
      data: ['pvp', 'pve'].map((mode) => ({
        ...row(20, mode),
        progress_data: { level: 20, ...recorded },
      })),
      error: null,
    });
    await addMember('pvp');
    const teammate = flow.teammateStores.value.other!;
    expect(teammate.pvp.taskCompletions).toHaveProperty('placeholder_quest');
    const ledger = emptyTaskIdAliases();
    ledger.modes.regular = {
      tasks: { placeholder_quest: task },
      objectives: { placeholder_quest_obj1: { id: objective, taskId: task } },
    };
    taskIdAliases.value = ledger;
    await flushPromises();
    expect(teammate.pvp.taskObjectives).toEqual({ [objective]: { count: 3, timestamp: 21 } });
    expect(teammate.pve.taskObjectives).toEqual(recorded.taskObjectives);
    emitProgress({
      ...row(22),
      progress_data: {
        level: 22,
        taskCompletions: {
          ...recorded.taskCompletions,
          [task]: { complete: false, timestamp: 23 },
        },
      },
    });
    expect(teammate.pvp.taskCompletions).toEqual({ [task]: { complete: false, timestamp: 23 } });
    expect(recorded.taskCompletions).toHaveProperty('placeholder_quest');
  });
  it('retains an authorized PvE event while the teammate card shows PvP', async () => {
    mocks.eq.mockResolvedValue({ data: [row(20), row(30, 'pve')], error: null });
    await addMember('pvp');
    const initialSummary = instance.teamStore.memberProfiles?.other;
    expect(initialSummary?.gameMode).toBe('pvp');
    applyTeammateProgressEvent(instance.teamStore, 'self', {
      ...row(31, 'pve'),
      user_id: 'other',
    });
    expect(flow.teammateStores.value.other?.pve.level).toBe(31);
    expect(instance.teamStore.memberProfiles?.other).toEqual(initialSummary);
  });
  it('keeps defaults and does not request legacy progress when normalized rows are missing', async () => {
    mocks.rpc.mockResolvedValue({ data: { level: 37 }, error: null });
    await addMember('pve');
    expect(flow.teammateStores.value.other?.$state.pve.level).toBe(1);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('hydrates only valid normalized mode and season rows', async () => {
    mocks.eq.mockResolvedValue({
      data: [
        row(50, 'arena'),
        row(50, 'pvp', 1),
        row(50, 'seasonal', ACTIVE_SEASON_NUMBER - 1),
        row(25, 'pve'),
      ],
      error: null,
    });
    mocks.rpc.mockResolvedValue({ data: { level: 50 }, error: null });
    await addMember();
    expect(flow.teammateStores.value.other?.$state).toMatchObject({
      pvp: { level: 1 },
      pve: { level: 25 },
      seasonal: { level: 1 },
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('retains hydrated progress when reconnect returns a placeholder or no rows', async () => {
    mocks.eq.mockResolvedValue({
      data: [
        {
          ...row(25),
          progress_data: { level: 25, pmcFaction: 'BEAR', skillOffsets: { Endurance: 450 } },
        },
      ],
      error: null,
    });
    await addMember();
    const teammate = flow.teammateStores.value.other!;
    const previous = JSON.parse(JSON.stringify(teammate.$state.pvp));
    const placeholder = { ...row(1), progress_data: {} };
    mocks.rpc.mockResolvedValue({ data: { level: 50 }, error: null });
    mocks.eq.mockResolvedValue({ data: [placeholder], error: null });
    window.dispatchEvent(new Event('teammate-progress-reconnected'));
    await flushPromises();
    expect(teammate.$state.pvp).toEqual(previous);
    emitProgress(placeholder);
    expect(teammate.$state.pvp).toEqual(previous);
    mocks.eq.mockResolvedValue({ data: [], error: null });
    window.dispatchEvent(new Event('teammate-progress-reconnected'));
    await flushPromises();
    expect(teammate.$state.pvp).toEqual(previous);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it.each(['error', 'rejection'])(
    'retains existing progress when a reconnect read fails with %s',
    async (failure) => {
      mocks.eq.mockResolvedValue({ data: [row(25)], error: null });
      await addMember();
      const teammate = flow.teammateStores.value.other!;
      const previous = JSON.parse(JSON.stringify(teammate.$state.pvp));
      const error = new Error('temporarily unavailable');
      if (failure === 'error') mocks.eq.mockResolvedValue({ data: [row(50)], error });
      else mocks.eq.mockRejectedValue(error);
      const replayCount = mocks.replay.mock.calls.length;
      window.dispatchEvent(new Event('teammate-progress-reconnected'));
      await flushPromises();
      expect(teammate.$state.pvp).toEqual(previous);
      expect(mocks.replay).toHaveBeenCalledTimes(replayCount);
      expect(mocks.rpc).not.toHaveBeenCalled();
    }
  );
  it('does not let a live placeholder suppress an outstanding normalized read', async () => {
    const pending = Promise.withResolvers<{ data: ReturnType<typeof row>[]; error: null }>();
    mocks.eq.mockReturnValue(pending.promise);
    await addMember();
    emitProgress({ ...row(1), progress_data: {} });
    pending.resolve({ data: [row(37)], error: null });
    await flushPromises();
    expect(flow.teammateStores.value.other?.$state.pvp.level).toBe(37);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('ignores events for a different user, invalid mode, or wrong season', async () => {
    await addMember();
    emitProgress({ ...row(50), user_id: 'outsider' });
    emitProgress(row(50, 'arena'));
    emitProgress(row(50, 'seasonal', ACTIVE_SEASON_NUMBER - 1));
    emitProgress(row(50, 'pvp', 1));
    expect(flow.teammateStores.value.other?.$state.pvp.level).toBe(1);
    expect(flow.teammateStores.value.other?.$state.seasonal.level).toBe(1);
    emitProgress(row(24, 'seasonal', ACTIVE_SEASON_NUMBER));
    expect(flow.teammateStores.value.other?.$state.seasonal.level).toBe(24);
  });
  it('keeps authoritative realtime progress when an older hydration request completes', async () => {
    const pending = Promise.withResolvers<{ data: ReturnType<typeof row>[]; error: null }>();
    mocks.eq.mockReturnValue(pending.promise);
    await addMember();
    emitProgress(row(40));
    pending.resolve({ data: [row(10)], error: null });
    await flushPromises();
    expect(flow.teammateStores.value.other?.$state.pvp.level).toBe(40);
  });
  it('removes departed teammates and ignores their delayed hydration', async () => {
    const pending = Promise.withResolvers<{ data: ReturnType<typeof row>[]; error: null }>();
    mocks.eq.mockReturnValue(pending.promise);
    await addMember();
    const departed = flow.teammateStores.value.other!;
    instance.teamStore.members = ['self'];
    await flushPromises();
    pending.resolve({ data: [row(50)], error: null });
    emitProgress(row(60));
    await flushPromises();
    expect(flow.teammateStores.value).toEqual({});
    expect(departed.$state.pvp.level).toBe(1);
  });
  it('updates identity from refreshed profiles without re-fetching progress', async () => {
    await addMember();
    instance.teamStore.memberProfiles = {
      other: {
        displayName: 'Teammate',
        level: 1,
        tasksCompleted: 0,
        gameMode: 'pve',
        gameEdition: 2,
      },
    };
    await flushPromises();
    expect(flow.teammateStores.value.other?.$state).toMatchObject({
      currentGameMode: 'pve',
      gameEdition: 2,
    });
    expect(mocks.eq).toHaveBeenCalledTimes(1);
  });
  it('detaches event listeners when the owning scope is disposed', async () => {
    await addMember();
    const previous = flow.teammateStores.value.other!;
    scope.stop();
    emitProgress(row(50));
    expect(flow.teammateStores.value).toEqual({});
    expect(flow.teammateUnsubscribes.value).toEqual({});
    expect(previous.$state.pvp.level).toBe(1);
  });
  it.each(['response', 'rejection'])(
    'handles hydration %s errors without applying legacy state',
    async (kind) => {
      if (kind === 'response')
        mocks.eq.mockResolvedValue({ data: null, error: { message: 'offline' } });
      else mocks.eq.mockRejectedValue(new Error('offline'));
      mocks.rpc.mockResolvedValue({ data: { level: 50 }, error: null });
      await addMember();
      expect(flow.teammateStores.value.other?.$state.pvp.level).toBe(1);
      expect(mocks.replay).not.toHaveBeenCalled();
    }
  );
  it('removes every teammate store when the roster is cleared', async () => {
    await addMember();
    instance.teamStore.members = null as unknown as string[];
    await flushPromises();
    expect(flow.teammateStores.value).toEqual({});
    expect(flow.teammateUnsubscribes.value).toEqual({});
  });
  it('detaches a departed teammate before dropping its store', async () => {
    await addMember();
    const detach = flow.teammateUnsubscribes.value.other!;
    const storeAtDetach = vi.fn();
    flow.teammateUnsubscribes.value.other = () => {
      storeAtDetach(flow.teammateStores.value.other);
      detach();
    };
    const departed = flow.teammateStores.value.other;
    instance.teamStore.members = ['self'];
    await flushPromises();
    expect(storeAtDetach).toHaveBeenCalledExactlyOnceWith(departed);
    expect(flow.teammateStores.value).toEqual({});
    expect(flow.teammateUnsubscribes.value).toEqual({});
  });
  it('drops a departed teammate store that has no listener teardown', async () => {
    await addMember();
    flow.teammateUnsubscribes.value = {};
    instance.teamStore.members = ['self'];
    await flushPromises();
    expect(flow.teammateStores.value).toEqual({});
  });
  describe('failed teammate store updates', () => {
    const retryToast = { color: 'warning', title: 'Failed to load teammate data. Retrying…' };
    const loadedToast = { color: 'primary', title: 'Teammate data loaded on retry' };
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    });
    afterEach(() => {
      vi.useRealTimers();
      mocks.toastAdd.mockReset();
    });
    const failNextIdentityPatch = (times = 1) => {
      const existing = flow.teammateStores.value.other!;
      const failure = new Error('patch failed');
      const patchSpy = vi.spyOn(existing, '$patch');
      for (let attempt = 0; attempt < times; attempt += 1) {
        patchSpy.mockImplementationOnce(() => {
          throw failure;
        });
      }
      return failure;
    };
    const addThirdTeammate = async () => {
      instance.teamStore.members = ['self', 'other', 'third'];
      await flushPromises();
    };
    it('creates the missing teammate stores once after a short delay', async () => {
      const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
      await addMember();
      mocks.toastAdd.mockClear();
      const failure = failNextIdentityPatch();
      await addThirdTeammate();
      expect(errorSpy).toHaveBeenCalledExactlyOnceWith('Error managing teammate stores:', failure);
      expect(mocks.toastAdd).toHaveBeenCalledExactlyOnceWith(retryToast);
      expect(flow.teammateStores.value.third).toBeUndefined();
      vi.advanceTimersByTime(1499);
      expect(flow.teammateStores.value.third).toBeUndefined();
      vi.advanceTimersByTime(1);
      expect(flow.teammateStores.value.third).toBeDefined();
      expect(mocks.toastAdd).toHaveBeenLastCalledWith(loadedToast);
      expect(mocks.toastAdd).toHaveBeenCalledTimes(2);
    });
    it('replaces a pending retry when another update fails', async () => {
      vi.spyOn(logger, 'error').mockImplementation(() => {});
      await addMember();
      mocks.toastAdd.mockClear();
      failNextIdentityPatch(2);
      await addThirdTeammate();
      vi.advanceTimersByTime(1000);
      instance.teamStore.memberProfiles = { ...instance.teamStore.memberProfiles };
      await flushPromises();
      vi.advanceTimersByTime(1499);
      expect(flow.teammateStores.value.third).toBeUndefined();
      vi.advanceTimersByTime(1);
      expect(flow.teammateStores.value.third).toBeDefined();
      expect(mocks.toastAdd.mock.calls).toEqual([[retryToast], [retryToast], [loadedToast]]);
    });
    it('cancels a pending retry when the owning scope is disposed', async () => {
      vi.spyOn(logger, 'error').mockImplementation(() => {});
      await addMember();
      mocks.toastAdd.mockClear();
      failNextIdentityPatch();
      await addThirdTeammate();
      scope.stop();
      vi.advanceTimersByTime(1500);
      expect(flow.teammateStores.value).toEqual({});
      expect(mocks.toastAdd).toHaveBeenCalledExactlyOnceWith(retryToast);
    });
    it('reports a retry that fails to finish', async () => {
      const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
      await addMember();
      mocks.toastAdd.mockClear();
      const toastFailure = new Error('toast unavailable');
      mocks.toastAdd.mockImplementation((toast: { title: string }) => {
        if (toast.title === loadedToast.title) throw toastFailure;
      });
      failNextIdentityPatch();
      await addThirdTeammate();
      vi.advanceTimersByTime(1500);
      expect(errorSpy).toHaveBeenLastCalledWith('Retry failed for teammate stores:', toastFailure);
      expect(mocks.toastAdd).toHaveBeenLastCalledWith({
        color: 'error',
        title: 'Could not load teammate data',
      });
    });
  });
});
