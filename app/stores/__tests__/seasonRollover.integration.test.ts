// @vitest-environment happy-dom
import { IDBFactory } from 'fake-indexeddb';
import { createPinia, setActivePinia } from 'pinia';
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import type { UserState } from '@/stores/progressState';
const session = vi.hoisted(() => ({ season: 2, owner: null as string | null }));
vi.unmock('@/stores/tarkov/progressAuthority');
vi.mock('@/utils/constants', async (importOriginal) => {
  const constants = await importOriginal<typeof import('@/utils/constants')>();
  return {
    ...constants,
    get ACTIVE_SEASON() {
      return { ...constants.ACTIVE_SEASON, number: session.season };
    },
    get ACTIVE_SEASON_NUMBER() {
      return session.season;
    },
    TRACKING_GAME_MODES: constants.GAME_MODE_VALUES,
    getGameModeSeasonNumber: (mode: string) => (mode === 'seasonal' ? session.season : 0),
    getTrackingGameMode: (mode: string) => mode,
  };
});
vi.mock('@/utils/userScopedStorage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/userScopedStorage')>()),
  getCurrentSupabaseUserId: () => session.owner,
}));
const complete = (timestamp: number) => ({ complete: true, failed: false, timestamp });
/** A page load: fresh modules over the same browser storage, running the given season's build. */
const openTab = async (season: number) => {
  session.season = season;
  vi.resetModules();
  const authority = await import('@/stores/tarkov/progressAuthority');
  await authority.initializeProgressAuthority(session.owner);
  const storage = await import('@/stores/tarkov/localStorage');
  const { useTarkovStore } = await import('@/stores/useTarkov');
  const { listSupersededProgressCopies } = await import('@/stores/tarkov/supersededProgress');
  const pinia = createPinia().use(piniaPluginPersistedstate);
  createApp({}).use(pinia);
  setActivePinia(pinia);
  const store = useTarkovStore();
  return {
    store,
    storage,
    copies: (owner = 'guest') => listSupersededProgressCopies(owner),
    save: async (edit: (state: UserState) => void) => {
      store.$patch(edit);
      await storage.flushActiveProgressWrites();
    },
    stored: async () =>
      JSON.parse((await authority.readCommittedProgressAuthority(false)).raw!).data as UserState,
    /** Writes the way a build without other-season retention does. */
    writeUnguarded: (data: unknown, owner: string | null = null) =>
      authority.commitProgressMutation(
        () => {
          authority.writeAuthoritativeProgress(envelope(data, owner));
          return { ok: true };
        },
        () => true,
        owner
      ),
  };
};
const envelope = (data: unknown, owner: string | null = null) =>
  JSON.stringify({ _userId: owner, _timestamp: 1_000, data });
const seasonOneState = async (stamp?: unknown) => {
  const { defaultState } = await import('@/stores/progressState');
  const { seasonalSeasonNumber: _stamp, ...state } = structuredClone(defaultState);
  state.pvp.level = 40;
  state.pvp.taskCompletions = { pvpTask: complete(10) };
  state.pve.level = 30;
  state.seasonal.level = 60;
  state.seasonal.taskCompletions = { seasonOneTask: complete(20) };
  return stamp === undefined ? state : { ...state, seasonalSeasonNumber: stamp };
};
const refuseCopies = () => {
  const nativeSet = Storage.prototype.setItem;
  return vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
    if (key.startsWith(STORAGE_KEYS.progressSupersededPrefix))
      throw new DOMException('full', 'QuotaExceededError');
    return nativeSet.call(localStorage, key, value);
  });
};
describe('Season 1 progress when Season 2 starts', () => {
  let seasonOne: Awaited<ReturnType<typeof seasonOneState>>;
  beforeEach(async () => {
    seasonOne = await seasonOneState(1);
    const factory = new IDBFactory();
    vi.stubGlobal('indexedDB', factory);
    Object.defineProperty(window, 'indexedDB', { configurable: true, value: factory });
    localStorage.clear();
    session.owner = null;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  it('keeps signed-out Season 1 progress as a copy across the reload into Season 2', async () => {
    const before = await openTab(1);
    await before.save((state) => Object.assign(state, structuredClone(seasonOne)));
    expect(before.copies()).toEqual([]);
    const after = await openTab(2);
    expect(after.store.$state).toMatchObject({
      pvp: { level: 40, taskCompletions: { pvpTask: { complete: true } } },
      pve: { level: 30 },
      seasonal: { level: 1, taskCompletions: {} },
      seasonalSeasonNumber: 2,
    });
    expect(after.copies()).toMatchObject([
      {
        mode: 'seasonal',
        seasonNumber: 1,
        progress: { level: 60, taskCompletions: { seasonOneTask: { complete: true } } },
      },
    ]);
    await after.save((state) => {
      state.seasonal.level = 5;
    });
    const reloaded = await openTab(2);
    expect(reloaded.store.$state).toMatchObject({ pvp: { level: 40 }, seasonal: { level: 5 } });
    expect(reloaded.copies()).toHaveLength(1);
  });
  it('keeps what an older tab saves after Season 2 is open', async () => {
    const current = await openTab(2);
    await current.save((state) => {
      state.pvp.level = 40;
      state.seasonal.level = 5;
    });
    await current.writeUnguarded(seasonOne);
    await current.save((state) => {
      state.seasonal.level = 6;
    });
    expect(current.copies()).toMatchObject([{ seasonNumber: 1, progress: { level: 60 } }]);
    expect(await current.stored()).toMatchObject({
      pvp: { level: 40 },
      seasonal: { level: 6 },
      seasonalSeasonNumber: 2,
    });
  });
  it('keeps Season 2 progress that a tab still on Season 1 replaces', async () => {
    const older = await openTab(1);
    await older.writeUnguarded({ ...seasonOne, seasonalSeasonNumber: 2 });
    await older.save((state) => {
      state.pvp.level = 41;
    });
    expect(older.copies()).toMatchObject([{ seasonNumber: 2, progress: { level: 60 } }]);
  });
  it('never replaces stored Season 1 progress while its copy cannot be saved', async () => {
    const before = await openTab(1);
    await before.save((state) => Object.assign(state, structuredClone(seasonOne)));
    const full = refuseCopies();
    const after = await openTab(2);
    expect(after.store.$state).toMatchObject({ pvp: { level: 40 }, pve: { level: 30 } });
    await after.save((state) => {
      state.pvp.level = 41;
    });
    expect(await after.stored()).toMatchObject({
      pvp: { level: 40 },
      seasonal: { level: 60 },
      seasonalSeasonNumber: 1,
    });
    full.mockRestore();
    await after.save((state) => {
      state.pvp.level = 42;
    });
    expect(after.copies()).toMatchObject([{ seasonNumber: 1, progress: { level: 60 } }]);
    expect(await after.stored()).toMatchObject({ pvp: { level: 42 }, seasonal: { level: 1 } });
  });
  it.each([
    ['missing', undefined],
    ['null', null],
    ['zero', 0],
    ['fractional', 1.5],
    ['text', '2'],
  ])('keeps progress with a %s season stamp out of Season 2', async (_label, stamp) => {
    localStorage.setItem(STORAGE_KEYS.progress, envelope(await seasonOneState(stamp)));
    const tab = await openTab(2);
    expect(tab.store.$state).toMatchObject({
      pvp: { level: 40 },
      pve: { level: 30 },
      seasonal: { level: 1, taskCompletions: {} },
    });
    expect(tab.copies()).toMatchObject([{ seasonNumber: null, progress: { level: 60 } }]);
  });
  it('keeps unstamped progress saved before user scoping out of Season 2', async () => {
    localStorage.setItem(STORAGE_KEYS.progress, JSON.stringify(await seasonOneState()));
    const tab = await openTab(2);
    expect(tab.store.$state).toMatchObject({ pvp: { level: 40 }, seasonal: { level: 1 } });
    expect(tab.copies()).toMatchObject([{ seasonNumber: null, progress: { level: 60 } }]);
  });
  it('still loads unstamped progress as Season 1 while Season 1 is active', async () => {
    localStorage.setItem(STORAGE_KEYS.progress, envelope(await seasonOneState()));
    const tab = await openTab(1);
    expect(tab.store.$state).toMatchObject({ pvp: { level: 40 }, seasonal: { level: 60 } });
    expect(tab.copies()).toEqual([]);
  });
  it('keeps no copy when signed-out progress never used Seasonal', async () => {
    const state = await seasonOneState(1);
    const { defaultState } = await import('@/stores/progressState');
    state.seasonal = structuredClone(defaultState.seasonal);
    localStorage.setItem(STORAGE_KEYS.progress, envelope(state));
    const tab = await openTab(2);
    expect(tab.store.$state).toMatchObject({ pvp: { level: 40 }, pve: { level: 30 } });
    expect(tab.copies()).toEqual([]);
  });
  it('keeps the current-season cloud progress of a signed-in account', async () => {
    session.owner = 'account-1';
    const tab = await openTab(2);
    const { loadInitialProgress } = await import('@/stores/tarkov/startupLoad');
    const row = (game_mode: string, season_number: number, level: number) => ({
      game_mode,
      season_number,
      progress_data: { level, taskCompletions: { cloudTask: complete(30) } },
      progress_updated_at: '2026-12-01T00:00:00.000Z',
    });
    const modes = [row('pvp', 0, 41), row('seasonal', 2, 7)];
    const modeQuery = { in: () => modeQuery, then: undefined as unknown };
    modeQuery.then = (resolve: (value: unknown) => unknown) =>
      resolve({ data: modes, error: null });
    const account = {
      current_game_mode: 'pvp',
      game_edition: 1,
      tarkov_uid: null,
      updated_at: '2026-12-01T00:00:00.000Z',
    };
    const accountQuery = { single: async () => ({ data: account, error: null }) };
    const result = await loadInitialProgress({
      store: tab.store,
      client: {
        from: (table: string) => ({
          select: () => ({
            eq: () => (table === 'user_game_mode_progress' ? modeQuery : accountQuery),
          }),
        }),
        rpc: async () => ({ data: null, error: null }),
      } as never,
      userId: 'account-1',
      account: { createdAt: null, providers: [] } as never,
      isCurrent: () => true,
      preservedSnapshots: [],
      selectPreservedSnapshot: () => null,
      notifyLocalIgnored: vi.fn(),
      notifyRemoteResetRecovery: vi.fn(),
      showLoadFailed: vi.fn(),
      readTaskIdAliases: () => null,
    });
    expect(result.ok).toBe(true);
    expect(tab.store.$state).toMatchObject({ pvp: { level: 41 }, seasonal: { level: 7 } });
  });
  it('files a signed-in Season 1 copy under its account only', async () => {
    session.owner = 'account-1';
    localStorage.setItem(STORAGE_KEYS.progress, envelope(await seasonOneState(1), 'account-1'));
    const tab = await openTab(2);
    expect(tab.store.$state).toMatchObject({ pvp: { level: 40 }, seasonal: { level: 1 } });
    expect(tab.copies('account-1')).toMatchObject([{ seasonNumber: 1, progress: { level: 60 } }]);
    expect(tab.copies()).toEqual([]);
  });
});
