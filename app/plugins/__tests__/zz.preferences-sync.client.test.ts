import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSupabaseSync } from '@/composables/supabase/useSupabaseSync';
import {
  clearPendingResetPreferencesSnapshot,
  getPersistedPreferencesState,
  readPersistedPreferencesSnapshot,
  readPendingResetPreferencesSnapshot,
  resetPreferencesStoreForSessionTransition,
  usePreferencesStore,
} from '@/stores/usePreferences';
import { logger } from '@/utils/logger';
import {
  LEGACY_MAP_MARKER_COLORS,
  MAP_MARKER_COLORS,
  migrateLegacyMapMarkerColors,
  normalizeMapMarkerColors,
} from '@/utils/theme-colors';
vi.mock('@/composables/supabase/useSupabaseSync', () => ({
  useSupabaseSync: vi.fn(),
}));
vi.mock('@/stores/usePreferences', () => ({
  clearPendingResetPreferencesSnapshot: vi.fn(),
  getPersistedPreferencesState: vi.fn((state) => state),
  readPersistedPreferencesSnapshot: vi.fn(),
  readPendingResetPreferencesSnapshot: vi.fn(),
  resetPreferencesStoreForSessionTransition: vi.fn(),
  usePreferencesStore: vi.fn(),
}));
vi.mock('@/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
}));
// Two awaits intentionally flush microtasks so Vue watch callbacks and queued tasks can run.
const waitForWatchCallback = async () => {
  await Promise.resolve();
  await Promise.resolve();
};
const idleSaveStatus = () => ({
  state: 'idle' as const,
  failure: null,
  retryAttempt: 0,
  nextRetryAt: null,
});
const createSyncController = () => ({
  isSyncing: ref(false),
  isPaused: ref(false),
  saveStatus: ref(idleSaveStatus()),
  retryNow: vi.fn().mockResolvedValue(true),
  cleanup: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  syncToSupabase: vi.fn().mockResolvedValue(null),
});
const createPreferencesStore = (state: Record<string, unknown> = {}) => {
  const preferencesStore = {
    $state: { ...state },
    localeOverride: typeof state.localeOverride === 'string' ? state.localeOverride : null,
    replacePersistedState: vi.fn((nextState: Record<string, unknown>) => {
      Object.assign(preferencesStore.$state, nextState);
      if ('localeOverride' in nextState) {
        preferencesStore.localeOverride =
          typeof nextState.localeOverride === 'string' ? nextState.localeOverride : null;
      }
    }),
    resetToDefaults: vi.fn(() => {
      preferencesStore.$state = {};
      preferencesStore.localeOverride = null;
    }),
    setLocaleOverride: vi.fn((locale: string | null) => {
      preferencesStore.localeOverride = locale;
      preferencesStore.$state.localeOverride = locale;
    }),
    setProfileSharePvePublic: vi.fn((value: boolean) => {
      preferencesStore.$state.profileSharePvePublic = value;
    }),
    setProfileSharePvpPublic: vi.fn((value: boolean) => {
      preferencesStore.$state.profileSharePvpPublic = value;
    }),
  };
  return preferencesStore;
};
// Mirrors the real store, where the localeOverride getter reads the reactive state.
const createLocaleAwarePreferencesStore = (state: Record<string, unknown> = {}) => {
  const preferencesStore = createPreferencesStore(state);
  Object.defineProperty(preferencesStore, 'localeOverride', {
    configurable: true,
    get: () => preferencesStore.$state.localeOverride ?? null,
    set: (locale: unknown) => {
      preferencesStore.$state.localeOverride = locale;
    },
  });
  return preferencesStore;
};
const createPreferencesQuery = (maybeSingle: ReturnType<typeof vi.fn>) =>
  vi.fn(() => ({ select: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle })) })) }));
const flushPendingWork = () => new Promise((resolve) => setTimeout(resolve, 0));
const startPlugin = async (
  user: { id: string | null; loggedIn: boolean },
  from: ReturnType<typeof vi.fn>
) => {
  const plugin = (await import('@/plugins/zz.preferences-sync.client')).default as (
    nuxtApp: unknown
  ) => unknown;
  plugin({ $pinia: {}, $supabase: { client: { from }, user } });
  await flushPendingWork();
};
const ownerSnapshot = (
  ownerUserId: string,
  state: Record<string, unknown>,
  persistedAt?: number
) => ({
  ownerUserId,
  persistedAt,
  state,
});
// Stored palettes from before PINNED_OBJECTIVE existed lack that key.
const { PINNED_OBJECTIVE: _pinnedObjective, ...LEGACY_STORED_MAP_MARKER_COLORS } =
  LEGACY_MAP_MARKER_COLORS;
describe('preferences sync plugin', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubEnv('MODE', 'development');
    vi.mocked(readPendingResetPreferencesSnapshot).mockReturnValue(null);
    vi.mocked(readPersistedPreferencesSnapshot).mockReturnValue(null);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it('does not start sync after non-PGRST116 bootstrap errors', async () => {
    vi.mocked(useSupabaseSync).mockReturnValue({
      isSyncing: ref(false),
      isPaused: ref(false),
      saveStatus: ref(idleSaveStatus()),
      retryNow: vi.fn().mockResolvedValue(true),
      cleanup: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      syncToSupabase: vi.fn().mockResolvedValue(null),
    });
    const preferencesStore = {
      $state: {},
      localeOverride: 'en',
      replacePersistedState: vi.fn(),
      resetToDefaults: vi.fn(),
      setLocaleOverride: vi.fn(),
      setProfileSharePvePublic: vi.fn(),
      setProfileSharePvpPublic: vi.fn(),
    };
    vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
    vi.mocked(readPersistedPreferencesSnapshot).mockReturnValue(null);
    const maybeSingle = vi.fn().mockResolvedValue({
      data: null,
      error: { code: 'PGRST999' },
    });
    const eq = vi.fn().mockReturnValue({ maybeSingle });
    const select = vi.fn().mockReturnValue({ eq });
    const from = vi.fn().mockReturnValue({ select });
    const plugin = (await import('@/plugins/zz.preferences-sync.client')).default as (
      nuxtApp: unknown
    ) => unknown;
    plugin({
      $pinia: {},
      $supabase: {
        client: { from },
        user: { id: 'new-user-id', loggedIn: true },
      },
    });
    await waitForWatchCallback();
    expect(maybeSingle).toHaveBeenCalledTimes(1);
    expect(useSupabaseSync).not.toHaveBeenCalled();
    expect(resetPreferencesStoreForSessionTransition).not.toHaveBeenCalled();
    expect(preferencesStore.setProfileSharePvePublic).not.toHaveBeenCalled();
    expect(preferencesStore.setProfileSharePvpPublic).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith(
      '[PreferencesSyncPlugin] Error loading preferences from Supabase:',
      { code: 'PGRST999' }
    );
  });
  it('does not clear preferences while a stored Supabase session is still hydrating', async () => {
    vi.mocked(useSupabaseSync).mockReturnValue({
      isSyncing: ref(false),
      isPaused: ref(false),
      saveStatus: ref(idleSaveStatus()),
      retryNow: vi.fn().mockResolvedValue(true),
      cleanup: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      syncToSupabase: vi.fn().mockResolvedValue(null),
    });
    vi.stubGlobal('localStorage', { 'sb-test-auth-token': 'token' });
    const preferencesStore = {
      $state: {},
      localeOverride: 'en',
      replacePersistedState: vi.fn(),
      resetToDefaults: vi.fn(),
      setLocaleOverride: vi.fn(),
      setProfileSharePvePublic: vi.fn(),
      setProfileSharePvpPublic: vi.fn(),
    };
    const from = vi.fn();
    vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
    vi.mocked(readPersistedPreferencesSnapshot).mockReturnValue(null);
    const plugin = (await import('@/plugins/zz.preferences-sync.client')).default as (
      nuxtApp: unknown
    ) => unknown;
    plugin({
      $pinia: {},
      $supabase: {
        client: { from },
        user: { id: null, loggedIn: false },
      },
    });
    await waitForWatchCallback();
    expect(resetPreferencesStoreForSessionTransition).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
    expect(useSupabaseSync).not.toHaveBeenCalled();
  });
  it('preserves guest preferences on the initial logged-out bootstrap', async () => {
    const preferencesStore = {
      $state: {
        localeOverride: 'de',
      },
      localeOverride: 'de',
      replacePersistedState: vi.fn(),
      resetToDefaults: vi.fn(),
      setLocaleOverride: vi.fn(),
      setProfileSharePvePublic: vi.fn(),
      setProfileSharePvpPublic: vi.fn(),
    };
    const from = vi.fn();
    vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
    vi.mocked(readPersistedPreferencesSnapshot).mockReturnValue({
      ownerUserId: null,
      state: {
        localeOverride: 'de',
      },
    });
    const plugin = (await import('@/plugins/zz.preferences-sync.client')).default as (
      nuxtApp: unknown
    ) => unknown;
    plugin({
      $pinia: {},
      $supabase: {
        client: { from },
        user: { id: null, loggedIn: false },
      },
    });
    await waitForWatchCallback();
    expect(resetPreferencesStoreForSessionTransition).not.toHaveBeenCalled();
    expect(preferencesStore.resetToDefaults).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
    expect(useSupabaseSync).not.toHaveBeenCalled();
  });
  it('preserves legacy in-memory preferences when auth hydration scopes the session', async () => {
    const cleanup = vi.fn();
    vi.mocked(useSupabaseSync).mockReturnValue({
      isSyncing: ref(false),
      isPaused: ref(false),
      saveStatus: ref(idleSaveStatus()),
      retryNow: vi.fn().mockResolvedValue(true),
      cleanup,
      pause: vi.fn(),
      resume: vi.fn(),
      syncToSupabase: vi.fn().mockResolvedValue(null),
    });
    const maybeSingle = vi.fn().mockResolvedValue({
      data: null,
      error: { code: 'PGRST116' },
    });
    const preferencesStore = {
      $state: {
        localeOverride: 'de',
        profileSharePvePublic: true,
        useAutomaticLevelCalculation: true,
        profileSharePvpPublic: true,
      },
      localeOverride: 'de',
      replacePersistedState: vi.fn(),
      resetToDefaults: vi.fn(),
      setLocaleOverride: vi.fn(),
      setProfileSharePvePublic: vi.fn(),
      setProfileSharePvpPublic: vi.fn(),
    };
    vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
    vi.mocked(readPersistedPreferencesSnapshot).mockReturnValue(null);
    const from = vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle,
        })),
      })),
    }));
    const plugin = (await import('@/plugins/zz.preferences-sync.client')).default as (
      nuxtApp: unknown
    ) => unknown;
    plugin({
      $pinia: {},
      $supabase: {
        client: { from },
        user: { id: 'user-1', loggedIn: true },
      },
    });
    await waitForWatchCallback();
    expect(getPersistedPreferencesState).toHaveBeenCalledWith(preferencesStore.$state);
    expect(preferencesStore.replacePersistedState).toHaveBeenCalledWith(preferencesStore.$state);
    expect(preferencesStore.resetToDefaults).not.toHaveBeenCalled();
    expect(preferencesStore.setProfileSharePvePublic).not.toHaveBeenCalled();
    expect(preferencesStore.setProfileSharePvpPublic).not.toHaveBeenCalled();
    expect(useSupabaseSync).toHaveBeenCalledTimes(1);
    expect(cleanup).not.toHaveBeenCalled();
  });
  it('omits retired automatic-level and legacy profile sharing columns from the preferences sync payload', async () => {
    vi.mocked(useSupabaseSync).mockReturnValue({
      isSyncing: ref(false),
      isPaused: ref(false),
      saveStatus: ref(idleSaveStatus()),
      retryNow: vi.fn().mockResolvedValue(true),
      cleanup: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      syncToSupabase: vi.fn().mockResolvedValue(null),
    });
    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST116' } });
    const preferencesStore = createPreferencesStore({
      useAutomaticLevelCalculation: true,
      hideoutSortReadyFirst: true,
      hideoutCollapseCompleted: true,
      taskCardDensity: 'comfortable',
      showTaskIds: true,
      showNotRequiredLabels: true,
      enableHolidayEffects: true,
      neededitemsStyle: 'legacy',
      profileSharePvpPublic: true,
      profileSharePvePublic: true,
      hiddenTaskIds: ['task-1', 'task-1', ''],
    });
    vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
    const from = vi.fn(() => ({
      select: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle })) })),
    }));
    const plugin = (await import('@/plugins/zz.preferences-sync.client')).default as (
      nuxtApp: unknown
    ) => unknown;
    plugin({
      $pinia: {},
      $supabase: { client: { from }, user: { id: 'user-1', loggedIn: true } },
    });
    await waitForWatchCallback();
    const syncOptions = vi.mocked(useSupabaseSync).mock.calls.at(-1)?.[0] as {
      transform: (state: Record<string, unknown>) => Record<string, unknown>;
    };
    const payload = syncOptions.transform(preferencesStore.$state);
    expect(payload).not.toHaveProperty('use_automatic_level_calculation');
    for (const column of [
      'hideout_sort_ready_first',
      'hideout_collapse_completed',
      'task_card_density',
      'show_task_ids',
      'show_not_required_labels',
      'enable_holiday_effects',
      'neededitems_style',
    ])
      expect(payload).not.toHaveProperty(column);
    expect(payload).not.toHaveProperty('profile_share_pvp_public');
    expect(payload).not.toHaveProperty('profile_share_pve_public');
    expect(payload.hidden_task_ids).toEqual(['task-1']);
    expect(payload.user_id).toBe('user-1');
  });
  it('hydrates a select-star row that omits retired preference columns', async () => {
    vi.mocked(useSupabaseSync).mockReturnValue(createSyncController());
    const preferencesStore = createPreferencesStore({ streamerMode: false, localeOverride: 'en' });
    preferencesStore.resetToDefaults.mockImplementation(() => {});
    vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
    const maybeSingle = vi.fn().mockResolvedValue({
      data: { user_id: 'user-1', streamer_mode: true, locale_override: 'de' },
      error: null,
    });
    const select = vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle })) }));
    const from = vi.fn(() => ({ select }));
    const plugin = (await import('@/plugins/zz.preferences-sync.client')).default as (
      app: unknown
    ) => unknown;
    plugin({ $pinia: {}, $supabase: { client: { from }, user: { id: 'user-1', loggedIn: true } } });
    await waitForWatchCallback();
    expect(select).toHaveBeenCalledWith('*');
    expect(preferencesStore.$state).toEqual({ streamerMode: true, localeOverride: 'de' });
    expect(useSupabaseSync).toHaveBeenCalledTimes(1);
  });
  it('prefers the preserved scoped snapshot over guest preferences after logout', async () => {
    const cleanup = vi.fn();
    vi.mocked(useSupabaseSync).mockReturnValue({
      isSyncing: ref(false),
      isPaused: ref(false),
      saveStatus: ref(idleSaveStatus()),
      retryNow: vi.fn().mockResolvedValue(true),
      cleanup,
      pause: vi.fn(),
      resume: vi.fn(),
      syncToSupabase: vi.fn().mockResolvedValue(null),
    });
    const maybeSingle = vi.fn().mockResolvedValue({
      data: null,
      error: { code: 'PGRST116' },
    });
    const preferencesStore = {
      $state: {
        localeOverride: 'fr',
      },
      localeOverride: 'de',
      replacePersistedState: vi.fn(),
      resetToDefaults: vi.fn(),
      setLocaleOverride: vi.fn(),
      setProfileSharePvePublic: vi.fn(),
      setProfileSharePvpPublic: vi.fn(),
    };
    vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
    vi.mocked(readPendingResetPreferencesSnapshot).mockReturnValue({
      ownerUserId: 'user-1',
      state: {
        localeOverride: 'de',
      },
    });
    vi.mocked(readPersistedPreferencesSnapshot).mockReturnValue(null);
    const from = vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle,
        })),
      })),
    }));
    const plugin = (await import('@/plugins/zz.preferences-sync.client')).default as (
      nuxtApp: unknown
    ) => unknown;
    plugin({
      $pinia: {},
      $supabase: {
        client: { from },
        user: { id: 'user-1', loggedIn: true },
      },
    });
    await waitForWatchCallback();
    expect(preferencesStore.replacePersistedState).toHaveBeenCalledWith({
      localeOverride: 'de',
    });
    expect(getPersistedPreferencesState).not.toHaveBeenCalled();
    expect(clearPendingResetPreferencesSnapshot).toHaveBeenCalledWith('user-1');
    expect(useSupabaseSync).toHaveBeenCalledTimes(1);
    expect(cleanup).not.toHaveBeenCalled();
  });
  it('keeps newer local preferences when the remote row is older and syncs them back', async () => {
    const syncController = createSyncController();
    vi.mocked(useSupabaseSync).mockReturnValue(syncController);
    const preferencesStore = createPreferencesStore({
      localeOverride: 'fr',
      neededItemsHideOwned: false,
    });
    vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
    vi.mocked(readPersistedPreferencesSnapshot).mockReturnValue({
      ownerUserId: 'user-1',
      persistedAt: Date.parse('2026-03-19T15:52:10.000Z'),
      state: {
        localeOverride: 'de',
        neededItemsHideOwned: true,
      },
    });
    const maybeSingle = vi.fn().mockResolvedValue({
      data: {
        locale_override: 'fr',
        needed_items_hide_owned: false,
        updated_at: '2026-03-19T15:52:00.000Z',
      },
      error: null,
    });
    const from = vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle,
        })),
      })),
    }));
    const plugin = (await import('@/plugins/zz.preferences-sync.client')).default as (
      nuxtApp: unknown
    ) => unknown;
    plugin({
      $pinia: {},
      $supabase: {
        client: { from },
        user: { id: 'user-1', loggedIn: true },
      },
    });
    await waitForWatchCallback();
    expect(preferencesStore.$state.neededItemsHideOwned).toBe(true);
    expect(preferencesStore.$state.localeOverride).toBe('de');
    expect(syncController.syncToSupabase).toHaveBeenCalledWith(preferencesStore.$state);
  });
  it('keeps newer guest preferences when the remote row is older on first login', async () => {
    const syncController = createSyncController();
    vi.mocked(useSupabaseSync).mockReturnValue(syncController);
    const preferencesStore = createPreferencesStore({
      localeOverride: 'fr',
      neededItemsHideOwned: false,
    });
    vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
    vi.mocked(readPersistedPreferencesSnapshot).mockImplementation((userId?: string | null) => {
      if (userId === null) {
        return {
          ownerUserId: null,
          persistedAt: Date.parse('2026-03-19T15:52:10.000Z'),
          state: {
            localeOverride: 'de',
            neededItemsHideOwned: true,
          },
        };
      }
      return null;
    });
    const maybeSingle = vi.fn().mockResolvedValue({
      data: {
        locale_override: 'fr',
        needed_items_hide_owned: false,
        updated_at: '2026-03-19T15:52:00.000Z',
      },
      error: null,
    });
    const from = vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle,
        })),
      })),
    }));
    const plugin = (await import('@/plugins/zz.preferences-sync.client')).default as (
      nuxtApp: unknown
    ) => unknown;
    plugin({
      $pinia: {},
      $supabase: {
        client: { from },
        user: { id: 'user-1', loggedIn: true },
      },
    });
    await waitForWatchCallback();
    expect(preferencesStore.$state.neededItemsHideOwned).toBe(true);
    expect(preferencesStore.$state.localeOverride).toBe('de');
    expect(syncController.syncToSupabase).toHaveBeenCalledWith(preferencesStore.$state);
  });
  it('applies newer remote preferences when the local snapshot is older', async () => {
    const syncController = createSyncController();
    vi.mocked(useSupabaseSync).mockReturnValue(syncController);
    const preferencesStore = createPreferencesStore({
      localeOverride: 'de',
      neededItemsHideOwned: true,
    });
    vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
    vi.mocked(readPersistedPreferencesSnapshot).mockReturnValue({
      ownerUserId: 'user-1',
      persistedAt: Date.parse('2026-03-19T15:52:00.000Z'),
      state: {
        localeOverride: 'de',
        neededItemsHideOwned: true,
      },
    });
    const maybeSingle = vi.fn().mockResolvedValue({
      data: {
        locale_override: 'fr',
        needed_items_hide_owned: false,
        updated_at: '2026-03-19T15:52:10.000Z',
      },
      error: null,
    });
    const from = vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle,
        })),
      })),
    }));
    const plugin = (await import('@/plugins/zz.preferences-sync.client')).default as (
      nuxtApp: unknown
    ) => unknown;
    plugin({
      $pinia: {},
      $supabase: {
        client: { from },
        user: { id: 'user-1', loggedIn: true },
      },
    });
    await waitForWatchCallback();
    expect(preferencesStore.$state.neededItemsHideOwned).toBe(false);
    expect(preferencesStore.$state.localeOverride).toBe('fr');
    expect(syncController.syncToSupabase).not.toHaveBeenCalled();
  });
  it('resets the previous account when a signed-in session signs out', async () => {
    const syncController = createSyncController();
    vi.mocked(useSupabaseSync).mockReturnValue(syncController);
    const preferencesStore = createPreferencesStore({ streamerMode: true });
    vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST116' } });
    const from = createPreferencesQuery(maybeSingle);
    const user = reactive({ id: 'user-1' as string | null, loggedIn: true });
    await startPlugin(user, from);
    expect(useSupabaseSync).toHaveBeenCalledTimes(1);
    user.loggedIn = false;
    user.id = null;
    await flushPendingWork();
    expect(syncController.cleanup).toHaveBeenCalledTimes(1);
    expect(resetPreferencesStoreForSessionTransition).toHaveBeenCalledTimes(1);
    expect(resetPreferencesStoreForSessionTransition).toHaveBeenCalledWith('user-1');
    expect(maybeSingle).toHaveBeenCalledTimes(1);
    expect(useSupabaseSync).toHaveBeenCalledTimes(1);
  });
  it('resets the previous account and restores the next owner snapshot on account switch', async () => {
    vi.mocked(useSupabaseSync).mockReturnValue(createSyncController());
    const preferencesStore = createPreferencesStore({ streamerMode: false });
    vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
    vi.mocked(readPersistedPreferencesSnapshot).mockImplementation((userId?: string | null) =>
      userId === 'user-2' ? ownerSnapshot('user-2', { streamerMode: true }) : null
    );
    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST116' } });
    const user = reactive({ id: 'user-1' as string | null, loggedIn: true });
    await startPlugin(user, createPreferencesQuery(maybeSingle));
    vi.mocked(readPersistedPreferencesSnapshot).mockClear();
    vi.mocked(getPersistedPreferencesState).mockClear();
    preferencesStore.replacePersistedState.mockClear();
    user.id = 'user-2';
    await flushPendingWork();
    expect(resetPreferencesStoreForSessionTransition).toHaveBeenCalledWith('user-1');
    expect(preferencesStore.resetToDefaults).not.toHaveBeenCalled();
    expect(readPersistedPreferencesSnapshot).toHaveBeenCalledTimes(1);
    expect(readPersistedPreferencesSnapshot).toHaveBeenCalledWith('user-2');
    expect(getPersistedPreferencesState).not.toHaveBeenCalled();
    expect(preferencesStore.replacePersistedState).toHaveBeenCalledWith({ streamerMode: true });
    expect(preferencesStore.setProfileSharePvePublic).not.toHaveBeenCalled();
    expect(useSupabaseSync).toHaveBeenCalledTimes(2);
    const latestController = vi.mocked(useSupabaseSync).mock.results.at(-1)?.value as ReturnType<
      typeof createSyncController
    >;
    expect(latestController.syncToSupabase).toHaveBeenCalledWith(preferencesStore.$state);
  });
  it('applies private share defaults when a switched-to account has no local or remote preferences', async () => {
    const syncController = createSyncController();
    vi.mocked(useSupabaseSync).mockReturnValue(syncController);
    const preferencesStore = createPreferencesStore({ streamerMode: true });
    vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST116' } });
    const user = reactive({ id: 'user-1' as string | null, loggedIn: true });
    await startPlugin(user, createPreferencesQuery(maybeSingle));
    syncController.syncToSupabase.mockClear();
    preferencesStore.replacePersistedState.mockClear();
    user.id = 'user-2';
    await flushPendingWork();
    expect(resetPreferencesStoreForSessionTransition).toHaveBeenCalledWith('user-1');
    expect(preferencesStore.replacePersistedState).not.toHaveBeenCalled();
    expect(preferencesStore.setProfileSharePvePublic).toHaveBeenCalledWith(false);
    expect(preferencesStore.setProfileSharePvePublic.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(useSupabaseSync).mock.invocationCallOrder.at(-1)!
    );
    expect(preferencesStore.setProfileSharePvpPublic).toHaveBeenCalledWith(false);
    expect(syncController.syncToSupabase).not.toHaveBeenCalled();
    expect(clearPendingResetPreferencesSnapshot).not.toHaveBeenCalled();
  });
  it('resets to defaults when the same account re-authenticates without local preferences', async () => {
    vi.mocked(useSupabaseSync).mockReturnValue(createSyncController());
    const preferencesStore = createPreferencesStore({ streamerMode: true });
    vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST116' } });
    const user = reactive({ id: 'user-1' as string | null, loggedIn: false });
    await startPlugin(user, createPreferencesQuery(maybeSingle));
    user.loggedIn = true;
    await flushPendingWork();
    expect(resetPreferencesStoreForSessionTransition).not.toHaveBeenCalled();
    expect(getPersistedPreferencesState).not.toHaveBeenCalled();
    expect(preferencesStore.resetToDefaults).toHaveBeenCalledTimes(1);
    expect(preferencesStore.replacePersistedState).not.toHaveBeenCalled();
    expect(preferencesStore.setProfileSharePvePublic).toHaveBeenCalledWith(false);
  });
  it('keeps an explicit remote locale_override clear instead of restoring the local locale', async () => {
    vi.mocked(useSupabaseSync).mockReturnValue(createSyncController());
    const preferencesStore = createLocaleAwarePreferencesStore({ localeOverride: 'fr' });
    vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
    vi.mocked(readPersistedPreferencesSnapshot).mockReturnValue(
      ownerSnapshot('user-1', { localeOverride: 'de' }, Date.parse('2026-03-19T15:52:00.000Z'))
    );
    const maybeSingle = vi.fn().mockResolvedValue({
      data: { locale_override: null, updated_at: '2026-03-19T15:52:10.000Z' },
      error: null,
    });
    await startPlugin({ id: 'user-1', loggedIn: true }, createPreferencesQuery(maybeSingle));
    expect(preferencesStore.$state.localeOverride).toBeNull();
    expect(preferencesStore.setLocaleOverride).not.toHaveBeenCalled();
  });
  it('restores the local locale when the newer remote row has a blank locale_override', async () => {
    vi.mocked(useSupabaseSync).mockReturnValue(createSyncController());
    const preferencesStore = createLocaleAwarePreferencesStore({ localeOverride: 'fr' });
    vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
    vi.mocked(readPersistedPreferencesSnapshot).mockReturnValue(
      ownerSnapshot('user-1', { localeOverride: ' de ' }, Date.parse('2026-03-19T15:52:00.000Z'))
    );
    const maybeSingle = vi.fn().mockResolvedValue({
      data: { locale_override: '  ', updated_at: '2026-03-19T15:52:10.000Z' },
      error: null,
    });
    await startPlugin({ id: 'user-1', loggedIn: true }, createPreferencesQuery(maybeSingle));
    expect(preferencesStore.setLocaleOverride).toHaveBeenCalledTimes(1);
    expect(preferencesStore.setLocaleOverride).toHaveBeenCalledWith('de');
  });
  it('applies a remote row over a local snapshot without a persisted timestamp', async () => {
    const syncController = createSyncController();
    vi.mocked(useSupabaseSync).mockReturnValue(syncController);
    const preferencesStore = createPreferencesStore({ streamerMode: false });
    vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
    vi.mocked(readPersistedPreferencesSnapshot).mockReturnValue(
      ownerSnapshot('user-1', { streamerMode: false })
    );
    const maybeSingle = vi.fn().mockResolvedValue({
      data: { streamer_mode: true, updated_at: '2026-03-19T15:52:10.000Z' },
      error: null,
    });
    await startPlugin({ id: 'user-1', loggedIn: true }, createPreferencesQuery(maybeSingle));
    expect(preferencesStore.$state.streamerMode).toBe(true);
    expect(syncController.syncToSupabase).not.toHaveBeenCalled();
  });
  it('keeps timestamped local preferences when the remote row has no usable updated_at', async () => {
    const syncController = createSyncController();
    vi.mocked(useSupabaseSync).mockReturnValue(syncController);
    const preferencesStore = createPreferencesStore({ streamerMode: false });
    vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
    vi.mocked(readPersistedPreferencesSnapshot).mockReturnValue(
      ownerSnapshot('user-1', { streamerMode: false }, Date.parse('2026-03-19T15:52:00.000Z'))
    );
    const maybeSingle = vi.fn().mockResolvedValue({
      data: { streamer_mode: true, updated_at: 'not a date' },
      error: null,
    });
    await startPlugin({ id: 'user-1', loggedIn: true }, createPreferencesQuery(maybeSingle));
    expect(preferencesStore.$state.streamerMode).toBe(false);
    expect(syncController.syncToSupabase).toHaveBeenCalledWith(preferencesStore.$state);
  });
  it('pre-applies the pending reset snapshot and clears it only after sync starts', async () => {
    const syncController = createSyncController();
    vi.mocked(useSupabaseSync).mockReturnValue(syncController);
    const preferencesStore = createPreferencesStore({ streamerMode: false });
    vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
    vi.mocked(readPendingResetPreferencesSnapshot).mockReturnValue(
      ownerSnapshot('user-1', { streamerMode: true })
    );
    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST116' } });
    await startPlugin({ id: 'user-1', loggedIn: true }, createPreferencesQuery(maybeSingle));
    expect(readPersistedPreferencesSnapshot).not.toHaveBeenCalled();
    const callOrder = [
      preferencesStore.replacePersistedState.mock.invocationCallOrder[0],
      maybeSingle.mock.invocationCallOrder[0],
      vi.mocked(useSupabaseSync).mock.invocationCallOrder[0],
      syncController.syncToSupabase.mock.invocationCallOrder[0],
      vi.mocked(clearPendingResetPreferencesSnapshot).mock.invocationCallOrder[0],
    ];
    expect(callOrder.every((order) => typeof order === 'number')).toBe(true);
    expect([...callOrder].sort((a, b) => a! - b!)).toEqual(callOrder);
    expect(clearPendingResetPreferencesSnapshot).toHaveBeenCalledWith('user-1');
  });
  it.each([
    [
      'the account changes',
      (user: { id: string | null; loggedIn: boolean }) => (user.id = 'user-2'),
      2,
    ],
    [
      'the account signs out',
      (user: { id: string | null; loggedIn: boolean }) => (user.loggedIn = false),
      1,
    ],
  ])(
    'does not start sync when %s while preferences are loading',
    async (_, changeSession, expectedLoads) => {
      vi.mocked(useSupabaseSync).mockReturnValue(createSyncController());
      const preferencesStore = createLocaleAwarePreferencesStore({ localeOverride: 'fr' });
      vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
      vi.mocked(readPendingResetPreferencesSnapshot).mockReturnValue(
        ownerSnapshot('user-1', { localeOverride: 'de' })
      );
      const rowResolvers: Array<(value: unknown) => void> = [];
      const maybeSingle = vi.fn(
        () =>
          new Promise((resolve) => {
            rowResolvers.push(resolve);
          })
      );
      const user = reactive({ id: 'user-1' as string | null, loggedIn: true });
      await startPlugin(user, createPreferencesQuery(maybeSingle));
      changeSession(user);
      await flushPendingWork();
      // Resolve only the first account's load; a switched-to account's load stays pending.
      rowResolvers[0]!({ data: null, error: { code: 'PGRST116' } });
      await flushPendingWork();
      expect(maybeSingle).toHaveBeenCalledTimes(expectedLoads);
      expect(resetPreferencesStoreForSessionTransition).toHaveBeenCalledWith('user-1');
      expect(useSupabaseSync).not.toHaveBeenCalled();
      expect(preferencesStore.setProfileSharePvePublic).not.toHaveBeenCalled();
      expect(clearPendingResetPreferencesSnapshot).not.toHaveBeenCalled();
    }
  );
  describe('preference loads that finish after the session changes', () => {
    const USER_A_ROW = {
      user_id: 'user-a',
      streamer_mode: true,
      locale_override: 'de',
      updated_at: '2026-03-19T15:52:10.000Z',
    };
    const MISSING_ROW = { data: null, error: { code: 'PGRST116' } };
    const createDeferredPreferencesQuery = () => {
      const pendingLoads: Array<{ userId: string; resolve: (value: unknown) => void }> = [];
      const from = vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn((_column: string, userId: string) => ({
            maybeSingle: vi.fn(
              () => new Promise((resolve) => pendingLoads.push({ userId, resolve }))
            ),
          })),
        })),
      }));
      return { from, pendingLoads };
    };
    const latestTransform = () => {
      const options = vi.mocked(useSupabaseSync).mock.calls.at(-1)?.[0] as {
        transform: (state: Record<string, unknown>) => Record<string, unknown>;
      };
      return options.transform;
    };
    it("does not apply or sync account A's row after switching to account B", async () => {
      const syncController = createSyncController();
      vi.mocked(useSupabaseSync).mockReturnValue(syncController);
      const preferencesStore = createPreferencesStore({
        streamerMode: false,
        localeOverride: 'en',
      });
      vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
      const { from, pendingLoads } = createDeferredPreferencesQuery();
      const user = reactive({ id: 'user-a' as string | null, loggedIn: true });
      await startPlugin(user, from);
      user.id = 'user-b';
      await flushPendingWork();
      expect(pendingLoads.map((load) => load.userId)).toEqual(['user-a', 'user-b']);
      pendingLoads[1]!.resolve(MISSING_ROW);
      await flushPendingWork();
      expect(useSupabaseSync).toHaveBeenCalledTimes(1);
      pendingLoads[0]!.resolve({ data: USER_A_ROW, error: null });
      await flushPendingWork();
      expect(preferencesStore.$state.streamerMode).toBe(false);
      expect(preferencesStore.$state.localeOverride).toBe('en');
      expect(useSupabaseSync).toHaveBeenCalledTimes(1);
      const payload = latestTransform()(preferencesStore.$state);
      expect(payload.user_id).toBe('user-b');
      expect(payload.streamer_mode).toBe(false);
      expect(payload.locale_override).toBe('en');
      for (const [state] of syncController.syncToSupabase.mock.calls) {
        expect(state).not.toMatchObject({ streamerMode: true });
      }
    });
    it("leaves the guest store unchanged when account A's row arrives after sign-out", async () => {
      vi.mocked(useSupabaseSync).mockReturnValue(createSyncController());
      const preferencesStore = createPreferencesStore({
        streamerMode: false,
        localeOverride: 'en',
      });
      vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
      const { from, pendingLoads } = createDeferredPreferencesQuery();
      const user = reactive({ id: 'user-a' as string | null, loggedIn: true });
      await startPlugin(user, from);
      user.loggedIn = false;
      user.id = null;
      await flushPendingWork();
      const guestState = { ...preferencesStore.$state };
      pendingLoads[0]!.resolve({ data: USER_A_ROW, error: null });
      await flushPendingWork();
      expect(pendingLoads).toHaveLength(1);
      expect(preferencesStore.$state).toEqual(guestState);
      expect(useSupabaseSync).not.toHaveBeenCalled();
    });
    it('discards the first account A load when it resolves last after an A, B, A switch', async () => {
      vi.mocked(useSupabaseSync).mockReturnValue(createSyncController());
      const preferencesStore = createPreferencesStore({
        streamerMode: false,
        localeOverride: 'en',
        showMapExtracts: false,
      });
      vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
      const { from, pendingLoads } = createDeferredPreferencesQuery();
      const user = reactive({ id: 'user-a' as string | null, loggedIn: true });
      await startPlugin(user, from);
      user.id = 'user-b';
      await flushPendingWork();
      user.id = 'user-a';
      await flushPendingWork();
      expect(pendingLoads.map((load) => load.userId)).toEqual(['user-a', 'user-b', 'user-a']);
      pendingLoads[2]!.resolve({
        data: {
          user_id: 'user-a',
          streamer_mode: false,
          locale_override: 'fr',
          updated_at: '2026-03-19T15:53:00.000Z',
        },
        error: null,
      });
      await flushPendingWork();
      expect(useSupabaseSync).toHaveBeenCalledTimes(1);
      pendingLoads[1]!.resolve({
        data: { user_id: 'user-b', show_map_extracts: true },
        error: null,
      });
      pendingLoads[0]!.resolve({ data: USER_A_ROW, error: null });
      await flushPendingWork();
      expect(preferencesStore.$state).toMatchObject({
        streamerMode: false,
        localeOverride: 'fr',
        showMapExtracts: false,
      });
      expect(useSupabaseSync).toHaveBeenCalledTimes(1);
      expect(latestTransform()(preferencesStore.$state).user_id).toBe('user-a');
    });
  });
  it('logs and stops when loading preferences throws', async () => {
    vi.mocked(useSupabaseSync).mockReturnValue(createSyncController());
    vi.mocked(usePreferencesStore).mockReturnValue(createPreferencesStore() as never);
    const failure = new Error('network down');
    const maybeSingle = vi.fn().mockRejectedValue(failure);
    await startPlugin({ id: 'user-1', loggedIn: true }, createPreferencesQuery(maybeSingle));
    expect(useSupabaseSync).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith(
      '[PreferencesSyncPlugin] Failed to initialize preferences sync:',
      failure
    );
  });
  describe('remote preferences row hydration', () => {
    const hydrateRow = async (state: Record<string, unknown>, row: Record<string, unknown>) => {
      vi.mocked(useSupabaseSync).mockReturnValue(createSyncController());
      const preferencesStore = createPreferencesStore(state);
      preferencesStore.resetToDefaults.mockImplementation(() => {});
      vi.mocked(usePreferencesStore).mockReturnValue(preferencesStore as never);
      const maybeSingle = vi.fn().mockResolvedValue({ data: row, error: null });
      await startPlugin({ id: 'user-1', loggedIn: true }, createPreferencesQuery(maybeSingle));
      expect(useSupabaseSync).toHaveBeenCalledTimes(1);
      return preferencesStore.$state;
    };
    it('writes camelCase store keys and skips row metadata and unknown columns', async () => {
      // Current behavior: an acronym store key such as itemsHideNonFIR does not match the
      // camelCase form of its column (itemsHideNonFir), so that column is not hydrated.
      const state = await hydrateRow(
        {
          createdAt: 'local',
          hideGlobalTasks: false,
          itemsHideNonFIR: false,
          updatedAt: 'local',
          userId: 'local',
        },
        {
          user_id: 'user-1',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-02T00:00:00Z',
          hide_global_tasks: true,
          items_hide_non_fir: true,
          unknown_column: 1,
        }
      );
      expect(state).toEqual({
        createdAt: 'local',
        hideGlobalTasks: true,
        itemsHideNonFIR: false,
        updatedAt: 'local',
        userId: 'local',
      });
    });
    it.each<[string, Record<string, unknown>, unknown]>([
      [
        'a boolean required-keys column over the legacy column',
        { only_tasks_with_required_keys: true, only_tasks_with_suggested_keys: false },
        true,
      ],
      [
        'a boolean legacy column over a non-boolean required-keys column',
        { only_tasks_with_required_keys: null, only_tasks_with_suggested_keys: true },
        true,
      ],
      [
        'a boolean legacy column listed before a non-boolean required-keys column',
        { only_tasks_with_suggested_keys: false, only_tasks_with_required_keys: 'yes' },
        false,
      ],
      ['the legacy column alone', { only_tasks_with_suggested_keys: true }, true],
      [
        'the last of two non-boolean columns',
        { only_tasks_with_required_keys: null, only_tasks_with_suggested_keys: 'yes' },
        'yes',
      ],
      [
        'the last of two non-boolean columns in reverse order',
        { only_tasks_with_suggested_keys: 'yes', only_tasks_with_required_keys: null },
        null,
      ],
    ])('hydrates required keys from %s', async (_name, row, expected) => {
      const state = await hydrateRow({ onlyTasksWithRequiredKeys: 'local' }, row);
      expect(state).toEqual({ onlyTasksWithRequiredKeys: expected });
    });
    it.each<[string, unknown, unknown]>([
      [
        'migrates untouched legacy map marker defaults',
        LEGACY_STORED_MAP_MARKER_COLORS,
        migrateLegacyMapMarkerColors(LEGACY_STORED_MAP_MARKER_COLORS),
      ],
      [
        'normalizes customized map marker colors',
        { ...MAP_MARKER_COLORS, TEAM_OBJECTIVE: '#123456' },
        normalizeMapMarkerColors({ ...MAP_MARKER_COLORS, TEAM_OBJECTIVE: '#123456' }),
      ],
      ['normalizes invalid map marker colors', 'oops', normalizeMapMarkerColors('oops')],
    ])('%s', async (_name, mapMarkerColors, expected) => {
      const state = await hydrateRow(
        { mapMarkerColors: { local: true } },
        { map_marker_colors: mapMarkerColors }
      );
      expect(expected).not.toBeNull();
      expect(state).toEqual({ mapMarkerColors: expected });
    });
  });
});
