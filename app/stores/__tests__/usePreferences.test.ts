import taskIdAliasesFixture from '@tarkovtracker/progress-contracts/fixtures/task-id-aliases.json';
import { parseTaskIdAliases } from '@tarkovtracker/progress-contracts/taskIdAliases';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sanitizePersistedPreferencesState } from '@/stores/preferences/sanitizers';
import { useMetadataStore } from '@/stores/useMetadata';
import {
  clearPendingResetPreferencesSnapshot,
  getPersistedPreferencesState,
  preferencesDefaultState,
  readPendingResetPreferencesSnapshot,
  resetPreferencesStoreForSessionTransition,
  usePreferencesStore,
  type PreferencesState,
} from '@/stores/usePreferences';
import { DEFAULT_KEYBINDS } from '@/utils/keybinds';
import { logger } from '@/utils/logger';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import { LEGACY_MAP_MARKER_COLORS, MAP_MARKER_COLORS } from '@/utils/theme-colors';
import { serializeUserScopedStorage } from '@/utils/userScopedStorage';
import type { Task } from '@/types/tarkov';
import type { NeededItemsFilterType } from '@/utils/neededItems/neededitems-constants';
const { currentUserId } = vi.hoisted(() => ({
  currentUserId: {
    value: null as string | null,
  },
}));
vi.mock('@/utils/userScopedStorage', async () => {
  const actual = await vi.importActual<typeof import('@/utils/userScopedStorage')>(
    '@/utils/userScopedStorage'
  );
  return {
    ...actual,
    getCurrentSupabaseUserId: () => currentUserId.value,
  };
});
describe('retired hideout preferences', () => {
  it('discards saved sort and collapse values and preserves other hideout preferences', () => {
    const store = usePreferencesStore();
    store.replacePersistedState({
      hideoutSortReadyFirst: true,
      hideoutCollapseCompleted: true,
      hideoutRequireSkillLevels: false,
    } as Parameters<typeof store.replacePersistedState>[0]);
    expect(store.$state).not.toHaveProperty('hideoutSortReadyFirst');
    expect(store.$state).not.toHaveProperty('hideoutCollapseCompleted');
    expect(store.getHideoutRequireSkillLevels).toBe(false);
  });
});
describe('retired task card density', () => {
  it.each(['comfortable', 'compact'])(
    'discards legacy %s density and preserves other preferences',
    (density) => {
      const store = usePreferencesStore();
      store.replacePersistedState({
        taskCardDensity: density,
        taskCollapseDefault: true,
        hideTaskRewards: true,
      } as Parameters<typeof store.replacePersistedState>[0]);
      expect(store.$state).not.toHaveProperty('taskCardDensity');
      expect(store.getTaskCollapseDefault).toBe(true);
      expect(store.getHideTaskRewards).toBe(true);
    }
  );
});
describe('usePreferencesStore', () => {
  let pinia: ReturnType<typeof createPinia>;
  const createLocalStorageMock = () => {
    let store: Record<string, string> = {};
    return {
      getItem: vi.fn((key: string) => store[key] ?? null),
      setItem: vi.fn((key: string, value: string) => {
        store[key] = value;
      }),
      removeItem: vi.fn((key: string) => {
        Reflect.deleteProperty(store, key);
      }),
      clear: vi.fn(() => {
        store = {};
      }),
    };
  };
  let localStorageMock: ReturnType<typeof createLocalStorageMock>;
  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
    currentUserId.value = null;
    localStorageMock = createLocalStorageMock();
    clearPendingResetPreferencesSnapshot();
    vi.clearAllMocks();
    vi.stubGlobal('localStorage', localStorageMock);
    vi.stubGlobal('import.meta', { client: true });
  });
  it.each([true, false])(
    'removes the retired automatic preference %s from saved storage',
    (flag) => {
      currentUserId.value = 'user-1';
      localStorageMock.setItem(
        STORAGE_KEYS.preferences,
        serializeUserScopedStorage(
          { useAutomaticLevelCalculation: flag, showNextQuests: false },
          'user-1',
          1234
        )
      );
      const store = usePreferencesStore();
      expect(store.$state).not.toHaveProperty('useAutomaticLevelCalculation');
      expect(store.showNextQuests).toBe(false);
      const saved = JSON.parse(localStorageMock.getItem(STORAGE_KEYS.preferences) || '{}');
      expect(saved.data).not.toHaveProperty('useAutomaticLevelCalculation');
      expect(saved._timestamp).toBe(1234);
      expect(saved._userId).toBe('user-1');
    }
  );
  describe('Default State Initialization', () => {
    it('should initialize with default state values', () => {
      const store = usePreferencesStore();
      expect(store.streamerMode).toBe(false);
      expect(store.taskTeamHideAll).toBe(false);
      expect(store.itemsTeamHideAll).toBe(false);
      expect(store.itemsTeamHideNonFIR).toBe(false);
      expect(store.itemsTeamHideHideout).toBe(false);
      expect(store.mapTeamHideAll).toBe(false);
      expect(store.teamHide).toEqual({});
    });
    it('should initialize task view defaults correctly', () => {
      const store = usePreferencesStore();
      expect(store.taskPrimaryView).toBeNull();
      expect(store.taskMapView).toBeNull();
      expect(store.taskTraderView).toBeNull();
      expect(store.taskSecondaryView).toBeNull();
      expect(store.taskUserView).toBeNull();
      expect(store.taskSortMode).toBeNull();
      expect(store.taskSortDirection).toBeNull();
      expect(store.taskSharedByAllOnly).toBe(false);
    });
    it('should initialize needed items defaults correctly', () => {
      const store = usePreferencesStore();
      expect(store.neededTypeView).toBeNull();
      expect(store.neededItemsViewMode).toBeNull();
      expect(store.neededItemsFirFilter).toBeNull();
      expect(store.neededItemsGroupByItem).toBe(true);
      expect(store.neededItemsHideNonFirSpecialEquipment).toBe(false);
      expect(store.neededItemsKappaOnly).toBe(false);
      expect(store.neededItemsSortBy).toBe('priority');
      expect(store.neededItemsSortDirection).toBe('desc');
      expect(store.neededItemsHideOwned).toBe(false);
      expect(store.neededItemsCardStyle).toBe('expanded');
    });
    it('should initialize hideout defaults correctly', () => {
      const store = usePreferencesStore();
      expect(store.hideoutPrimaryView).toBeNull();
      expect(store.hideoutRequireStationLevels).toBe(true);
      expect(store.hideoutRequireSkillLevels).toBe(true);
      expect(store.hideoutRequireTraderLoyalty).toBe(true);
      expect(store.tasksRequireTraderLevels).toBe(true);
    });
    it('should initialize task filter settings with correct defaults', () => {
      const store = usePreferencesStore();
      expect(store.showNonSpecialTasks).toBe(true);
      expect(store.showLightkeeperTasks).toBe(true);
      expect(store.onlyTasksWithRequiredKeys).toBe(false);
      expect(store.respectTaskFiltersForImpact).toBe(true);
    });
    it('should initialize task appearance settings with correct defaults', () => {
      const store = usePreferencesStore();
      expect(store.showRequiredLabels).toBe(true);
      expect(store.showExperienceRewards).toBe(true);
      expect(store.showNextQuests).toBe(true);
      expect(store.showPreviousQuests).toBe(true);
      expect(store.taskCollapseDefault).toBe(false);
      expect(store.hideTaskRewards).toBe(false);
      expect(store.enableManualTaskFail).toBe(false);
      expect(store.hideCompletedTaskObjectives).toBe(true);
    });
    it('should initialize task status filters with correct defaults', () => {
      const store = usePreferencesStore();
      expect(store.showAllFilter).toBe(true);
      expect(store.showAvailableFilter).toBe(true);
      expect(store.showLockedFilter).toBe(true);
      expect(store.showCompletedFilter).toBe(true);
      expect(store.showFailedFilter).toBe(true);
    });
    it('should initialize map settings with correct defaults', () => {
      const store = usePreferencesStore();
      expect(store.showMapExtracts).toBe(true);
      expect(store.mapMarkerColors).toEqual({ ...MAP_MARKER_COLORS });
      expect(store.mapZoomSpeed).toBe(1);
      expect(store.mapPanSpeed).toBe(1);
      expect(store.pinnedTaskIds).toEqual([]);
      expect(store.mapShowSelfObjectives).toBe(true);
      expect(store.mapShowPinnedObjectives).toBe(true);
      expect(store.mapShowTeamObjectives).toBe(true);
    });
    it('sanitizes keybinds assigned through store actions', () => {
      const store = usePreferencesStore();
      store.setKeybindOmnibar('CTRL+SHIFT+K');
      store.setKeybindUndo('ctrl+');
      expect(store.keybindOmnibar).toBe('ctrl+shift+k');
      expect(store.keybindUndo).toBe(DEFAULT_KEYBINDS.undo);
    });
    it('should initialize other settings with correct defaults', () => {
      const store = usePreferencesStore();
      expect(store.localeOverride).toBeNull();
      expect(store.dashboardNoticeDismissed).toBe(false);
      expect(store.skillSortMode).toBeNull();
      expect(store.taskFilterPresets).toEqual([]);
      expect(store.hideGlobalTasks).toBe(false);
      expect(store.hideNonKappaTasks).toBe(false);
      expect(store.hideCompletedMapObjectives).toBe(false);
      expect(store.itemsHideNonFIR).toBe(false);
    });
    it('should initialize saving state with all false values', () => {
      const store = usePreferencesStore();
      expect(store.saving).toEqual({
        streamerMode: false,
        hideGlobalTasks: false,
        hideNonKappaTasks: false,
        hideCompletedMapObjectives: false,
      });
    });
    it('builds the default state with the same keys, values, and key order', () => {
      const store = usePreferencesStore();
      expect(Object.keys(store.$state)).toEqual(Object.keys(preferencesDefaultState));
      expect(JSON.stringify(store.$state)).toBe(JSON.stringify(preferencesDefaultState));
    });
    it('keeps the default key order when restoring and migrating saved preferences', () => {
      localStorageMock.setItem(
        STORAGE_KEYS.preferences,
        serializeUserScopedStorage(
          { keybindOmnibar: 'ctrl+q', localeOverride: 'de', streamerMode: true },
          'user-1',
          1234
        )
      );
      currentUserId.value = 'user-1';
      const store = usePreferencesStore();
      expect(Object.keys(store.$state)).toEqual(Object.keys(preferencesDefaultState));
      expect(store.$state).toEqual({
        ...preferencesDefaultState,
        keybindOmnibar: DEFAULT_KEYBINDS.omnibar,
        localeOverride: 'de',
        streamerMode: true,
      });
    });
  });
  describe('Migration Logic', () => {
    it('serializes reactive store state without throwing', () => {
      const store = usePreferencesStore();
      store.localeOverride = 'de';
      expect(store.saving).toBeDefined();
      store.saving!.streamerMode = true;
      let persistedState: ReturnType<typeof getPersistedPreferencesState> | null = null;
      expect(() => {
        persistedState = getPersistedPreferencesState(store.$state);
      }).not.toThrow();
      expect(persistedState).toEqual(
        expect.objectContaining({
          localeOverride: 'de',
        })
      );
      expect(persistedState).not.toHaveProperty('saving');
    });
    it('drops non-serializable route state during persistence snapshots', () => {
      let persistedState: ReturnType<typeof getPersistedPreferencesState> | null = null;
      expect(() => {
        persistedState = getPersistedPreferencesState({
          neededItemsSortBy: globalThis.window as unknown as PreferencesState['neededItemsSortBy'],
          neededItemsViewMode: {
            value: 'list',
          } as unknown as PreferencesState['neededItemsViewMode'],
          taskPrimaryView: 'invalid' as unknown as PreferencesState['taskPrimaryView'],
          taskUserView: globalThis.window as unknown as PreferencesState['taskUserView'],
        });
      }).not.toThrow();
      expect(persistedState).toMatchObject({
        neededItemsViewMode: 'list',
        taskPrimaryView: null,
      });
      expect(persistedState).not.toHaveProperty('neededItemsSortBy');
      expect(persistedState).not.toHaveProperty('taskUserView');
    });
    it('should migrate onlyTasksWithSuggestedKeys to onlyTasksWithRequiredKeys', () => {
      const persistedState = {
        onlyTasksWithSuggestedKeys: true,
      };
      localStorageMock.getItem.mockReturnValue(JSON.stringify(persistedState));
      const newPinia = createPinia();
      setActivePinia(newPinia);
      const store = usePreferencesStore();
      const migratedValue = localStorageMock.setItem.mock.calls
        .filter(([key]) => key === STORAGE_KEYS.preferences)
        .map(([, value]) => JSON.parse(value))
        .at(-1);
      expect(store.onlyTasksWithRequiredKeys).toBe(true);
      expect(migratedValue?.data?.onlyTasksWithRequiredKeys).toBe(true);
      expect(migratedValue?.data?.onlyTasksWithSuggestedKeys).toBeUndefined();
    });
    it('should not override onlyTasksWithRequiredKeys if both exist', () => {
      const persistedState = {
        onlyTasksWithRequiredKeys: false,
        onlyTasksWithSuggestedKeys: true,
      };
      localStorageMock.getItem.mockReturnValue(JSON.stringify(persistedState));
      const newPinia = createPinia();
      setActivePinia(newPinia);
      const store = usePreferencesStore();
      expect(store.onlyTasksWithRequiredKeys).toBe(false);
    });
    it('should migrate neededItemsHideCollected to neededItemsHideOwned', () => {
      const persistedState = {
        neededItemsHideCollected: true,
      };
      localStorageMock.getItem.mockReturnValue(JSON.stringify(persistedState));
      const newPinia = createPinia();
      setActivePinia(newPinia);
      const store = usePreferencesStore();
      const migratedValue = localStorageMock.setItem.mock.calls
        .filter(([key]) => key === STORAGE_KEYS.preferences)
        .map(([, value]) => JSON.parse(value))
        .at(-1);
      expect(store.neededItemsHideOwned).toBe(true);
      expect(migratedValue?.data?.neededItemsHideOwned).toBe(true);
      expect(migratedValue?.data?.neededItemsHideCollected).toBeUndefined();
    });
    it.each([
      [false, false, false],
      [false, true, true],
      [true, false, true],
      [true, true, true],
    ])('preserves the combined legacy ownership filter (%s, %s)', (owned, collected, expected) => {
      const persistedState = {
        neededItemsHideCollected: collected,
        neededItemsHideOwned: owned,
      };
      localStorageMock.getItem.mockReturnValue(JSON.stringify(persistedState));
      const newPinia = createPinia();
      setActivePinia(newPinia);
      const store = usePreferencesStore();
      const migratedValue = localStorageMock.setItem.mock.calls
        .filter(([key]) => key === STORAGE_KEYS.preferences)
        .map(([, value]) => JSON.parse(value))
        .at(-1);
      expect(store.neededItemsHideOwned).toBe(expected);
      expect(migratedValue?.data?.neededItemsHideOwned).toBe(expected);
      expect(migratedValue?.data?.neededItemsHideCollected).toBeUndefined();
    });
    it('persists removal of retired hideout preferences on hydration', () => {
      localStorageMock.setItem(
        STORAGE_KEYS.preferences,
        serializeUserScopedStorage(
          { hideoutSortReadyFirst: true, hideoutCollapseCompleted: true, showNextQuests: false },
          'user-1',
          1234
        )
      );
      currentUserId.value = 'user-1';
      usePreferencesStore();
      expect(JSON.parse(localStorageMock.getItem(STORAGE_KEYS.preferences) || '{}')).toEqual({
        _timestamp: 1234,
        _userId: 'user-1',
        data: { showNextQuests: false },
      });
    });
    it.each(['compact', 'comfortable'])(
      'persists removal of legacy %s density on hydration',
      (density) => {
        localStorageMock.setItem(
          STORAGE_KEYS.preferences,
          serializeUserScopedStorage(
            { taskCardDensity: density, showNextQuests: false },
            'user-1',
            1234
          )
        );
        currentUserId.value = 'user-1';
        const store = usePreferencesStore();
        const migratedValue = JSON.parse(
          localStorageMock.getItem(STORAGE_KEYS.preferences) || '{}'
        );
        expect(store.$state).not.toHaveProperty('taskCardDensity');
        expect(migratedValue).toEqual({
          _timestamp: 1234,
          _userId: 'user-1',
          data: { showNextQuests: false },
        });
      }
    );
    it('persists scoped migration for neededItemsHideCollected', () => {
      localStorageMock.setItem(
        STORAGE_KEYS.preferences,
        serializeUserScopedStorage(
          {
            neededItemsHideCollected: true,
          },
          'user-1',
          1234
        )
      );
      currentUserId.value = 'user-1';
      const store = usePreferencesStore();
      const migratedValue = JSON.parse(localStorageMock.getItem(STORAGE_KEYS.preferences) || '{}');
      expect(store.neededItemsHideOwned).toBe(true);
      expect(migratedValue).toMatchObject({
        _timestamp: 1234,
        _userId: 'user-1',
        data: {
          neededItemsHideOwned: true,
        },
      });
      expect(migratedValue.data.neededItemsHideCollected).toBeUndefined();
    });
    it('should migrate untouched legacy map marker defaults', () => {
      const legacyMapMarkerColors: Record<string, string> = {
        ...MAP_MARKER_COLORS,
        SELF_OBJECTIVE: '#ef4444',
      };
      delete legacyMapMarkerColors.PINNED_OBJECTIVE;
      const persistedState = {
        mapMarkerColors: legacyMapMarkerColors,
      };
      localStorageMock.getItem.mockReturnValue(JSON.stringify(persistedState));
      const newPinia = createPinia();
      setActivePinia(newPinia);
      const store = usePreferencesStore();
      expect(store.mapMarkerColors.SELF_OBJECTIVE).toBe(MAP_MARKER_COLORS.SELF_OBJECTIVE);
      expect(store.mapMarkerColors.SELF_OBJECTIVE).not.toBe(legacyMapMarkerColors.SELF_OBJECTIVE);
      expect(localStorageMock.setItem).toHaveBeenCalled();
    });
    it('should not migrate map marker colors when user has customized them', () => {
      const persistedState = {
        mapMarkerColors: {
          ...MAP_MARKER_COLORS,
          SELF_OBJECTIVE: '#ef4444',
          TEAM_OBJECTIVE: '#123456',
        },
      };
      localStorageMock.getItem.mockReturnValue(JSON.stringify(persistedState));
      const newPinia = createPinia();
      setActivePinia(newPinia);
      const store = usePreferencesStore();
      expect(store.mapMarkerColors.SELF_OBJECTIVE).toBe('#ef4444');
      expect(store.mapMarkerColors.TEAM_OBJECTIVE).toBe('#123456');
    });
    it('should handle corrupted localStorage gracefully', () => {
      localStorageMock.getItem.mockReturnValue('invalid json {{{');
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const newPinia = createPinia();
      setActivePinia(newPinia);
      const store = usePreferencesStore();
      expect(store.onlyTasksWithRequiredKeys).toBe(false);
      expect(consoleWarnSpy).toHaveBeenCalled();
      consoleWarnSpy.mockRestore();
    });
    it('should handle localStorage access failures gracefully', () => {
      localStorageMock.getItem.mockImplementation(() => {
        throw new Error('Storage disabled');
      });
      const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const newPinia = createPinia();
      setActivePinia(newPinia);
      let store: ReturnType<typeof usePreferencesStore> | undefined;
      expect(() => {
        store = usePreferencesStore();
      }).not.toThrow();
      expect(store?.onlyTasksWithRequiredKeys).toBe(false);
      expect(consoleWarnSpy).toHaveBeenCalled();
      consoleWarnSpy.mockRestore();
    });
    it('should handle missing localStorage key gracefully', () => {
      localStorageMock.getItem.mockReturnValue(null);
      const newPinia = createPinia();
      setActivePinia(newPinia);
      const store = usePreferencesStore();
      expect(store.onlyTasksWithRequiredKeys).toBe(false);
    });
    it('ignores user-scoped preferences until the matching user is hydrated', () => {
      localStorageMock.getItem.mockReturnValue(
        serializeUserScopedStorage({ localeOverride: 'de' }, 'user-1')
      );
      const newPinia = createPinia();
      setActivePinia(newPinia);
      const store = usePreferencesStore();
      expect(store.localeOverride).toBeNull();
    });
    it('hydrates legacy preferences for authenticated users and re-scopes them', () => {
      currentUserId.value = 'user-1';
      localStorageMock.getItem.mockReturnValue(JSON.stringify({ localeOverride: 'de' }));
      const newPinia = createPinia();
      setActivePinia(newPinia);
      const store = usePreferencesStore();
      const persistedValue = localStorageMock.setItem.mock.calls
        .filter(([key]) => key === STORAGE_KEYS.preferences)
        .map(([, value]) => JSON.parse(value))
        .find((value) => value?._userId === 'user-1');
      expect(store.localeOverride).toBe('de');
      expect(persistedValue).toBeTruthy();
      expect(persistedValue).toMatchObject({
        _userId: 'user-1',
        data: {
          localeOverride: 'de',
        },
      });
    });
    it('migrates legacy ctrl+q omnibar keybind to ctrl+k', () => {
      localStorageMock.setItem(
        STORAGE_KEYS.preferences,
        serializeUserScopedStorage({ keybindOmnibar: 'ctrl+q' }, 'user-1', 1234)
      );
      currentUserId.value = 'user-1';
      const store = usePreferencesStore();
      expect(store.keybindOmnibar).toBe(DEFAULT_KEYBINDS.omnibar);
      expect(store.keybindOmnibar).toBe('ctrl+k');
      const migratedValue = JSON.parse(localStorageMock.getItem(STORAGE_KEYS.preferences) || '{}');
      expect(migratedValue).toMatchObject({
        _userId: 'user-1',
        data: {
          keybindOmnibar: 'ctrl+k',
        },
      });
    });
    it('preserves a customized omnibar keybind during migration', () => {
      localStorageMock.setItem(
        STORAGE_KEYS.preferences,
        serializeUserScopedStorage({ keybindOmnibar: 'ctrl+shift+p' }, 'user-1', 1234)
      );
      currentUserId.value = 'user-1';
      const store = usePreferencesStore();
      expect(store.keybindOmnibar).toBe('ctrl+shift+p');
    });
    const seedLegacyColorsAndKeybind = () => {
      const { PINNED_OBJECTIVE: _pinnedObjective, ...legacyMapMarkerColors } =
        LEGACY_MAP_MARKER_COLORS;
      localStorageMock.setItem(
        STORAGE_KEYS.preferences,
        serializeUserScopedStorage(
          { keybindOmnibar: 'ctrl+q', mapMarkerColors: legacyMapMarkerColors },
          'user-1',
          1234
        )
      );
      currentUserId.value = 'user-1';
      localStorageMock.setItem.mockClear();
    };
    const preferenceWrites = () =>
      localStorageMock.setItem.mock.calls
        .filter(([key]) => key === STORAGE_KEYS.preferences)
        .map(([, value]) => JSON.parse(value));
    it('writes migrated map colors before the migrated omnibar keybind', () => {
      seedLegacyColorsAndKeybind();
      const store = usePreferencesStore();
      const writes = preferenceWrites();
      expect(writes).toHaveLength(2);
      expect(writes[0]).toMatchObject({
        _timestamp: 1234,
        _userId: 'user-1',
        data: { keybindOmnibar: 'ctrl+q', mapMarkerColors: MAP_MARKER_COLORS },
      });
      expect(writes[1]).toMatchObject({
        _timestamp: 1234,
        _userId: 'user-1',
        data: { keybindOmnibar: 'ctrl+k', mapMarkerColors: MAP_MARKER_COLORS },
      });
      expect(store.mapMarkerColors).toEqual(MAP_MARKER_COLORS);
      expect(store.keybindOmnibar).toBe('ctrl+k');
    });
    it('keeps the legacy omnibar keybind when saving migrated map colors fails', () => {
      seedLegacyColorsAndKeybind();
      const failure = new Error('quota exceeded');
      localStorageMock.setItem.mockImplementation(() => {
        throw failure;
      });
      const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
      const store = usePreferencesStore();
      expect(localStorageMock.setItem).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(
        '[PreferencesStore] Failed to migrate local preferences:',
        failure
      );
      expect(store.mapMarkerColors).toEqual(MAP_MARKER_COLORS);
      expect(store.keybindOmnibar).toBe('ctrl+q');
      expect(store.saving).toEqual({
        streamerMode: false,
        hideGlobalTasks: false,
        hideNonKappaTasks: false,
        hideCompletedMapObjectives: false,
      });
    });
    it.each([
      [
        'a current scoped snapshot',
        serializeUserScopedStorage({ localeOverride: 'de' }, 'user-1', 5),
        0,
      ],
      ['a legacy unscoped snapshot', JSON.stringify({ localeOverride: 'de' }), 1],
      [
        'a snapshot owned by another account',
        serializeUserScopedStorage({ keybindOmnibar: 'ctrl+q' }, 'user-2', 5),
        0,
      ],
    ])('writes %s back to storage %i times', (_name, storedValue, expectedWrites) => {
      localStorageMock.setItem(STORAGE_KEYS.preferences, storedValue);
      currentUserId.value = 'user-1';
      localStorageMock.setItem.mockClear();
      usePreferencesStore();
      expect(preferenceWrites()).toHaveLength(expectedWrites);
    });
  });
  describe('Auth Transition Preservation', () => {
    it('preserves the prior scoped snapshot in memory after logout', () => {
      const persistedState = {
        localeOverride: 'de',
        teamHide: { teammate: true },
        mapMarkerColors: {
          ...MAP_MARKER_COLORS,
          SELF_OBJECTIVE: '#fff',
        },
      };
      localStorageMock.setItem(
        STORAGE_KEYS.preferences,
        serializeUserScopedStorage(persistedState, 'user-1')
      );
      currentUserId.value = 'user-1';
      const store = usePreferencesStore();
      expect(store.teamHide).toEqual({ teammate: true });
      expect(store.mapMarkerColors.SELF_OBJECTIVE).toBe('#fff');
      resetPreferencesStoreForSessionTransition('user-1');
      localStorageMock.setItem(STORAGE_KEYS.preferences, JSON.stringify({ localeOverride: 'fr' }));
      expect(store.teamHide).toEqual({});
      expect(store.mapMarkerColors).toEqual({ ...MAP_MARKER_COLORS });
      expect(readPendingResetPreferencesSnapshot('user-1')).toEqual(
        expect.objectContaining({
          ownerUserId: 'user-1',
          persistedAt: expect.any(Number),
          state: persistedState,
        })
      );
      clearPendingResetPreferencesSnapshot('user-1');
      expect(readPendingResetPreferencesSnapshot('user-1')).toBeNull();
    });
    it('keeps no preferences copy when device data removal is pending', async () => {
      const deviceData = await import('@/stores/tarkov/deviceData');
      localStorageMock.setItem(
        STORAGE_KEYS.preferences,
        serializeUserScopedStorage({ localeOverride: 'de' }, 'user-1', 1234)
      );
      currentUserId.value = 'user-1';
      usePreferencesStore();
      currentUserId.value = null;
      deviceData.requestDeviceDataRemoval('user-1');
      resetPreferencesStoreForSessionTransition('user-1');
      expect(readPendingResetPreferencesSnapshot('user-1')).toBeNull();
      deviceData.clearDeviceDataRemoval();
      expect(localStorageMock.getItem(STORAGE_KEYS.preferences)).toBeNull();
    });
    it('rewrites preserved logout storage without the legacy task key', () => {
      localStorageMock.setItem(
        STORAGE_KEYS.preferences,
        serializeUserScopedStorage(
          {
            localeOverride: 'de',
            onlyTasksWithSuggestedKeys: true,
          },
          'user-1',
          1234
        )
      );
      currentUserId.value = 'user-1';
      usePreferencesStore();
      currentUserId.value = null;
      resetPreferencesStoreForSessionTransition('user-1');
      const restoredSnapshot = JSON.parse(
        localStorageMock.getItem(STORAGE_KEYS.preferences) || '{}'
      );
      expect(restoredSnapshot._timestamp).toBe(1234);
      expect(restoredSnapshot).toMatchObject({
        _userId: 'user-1',
        data: {
          localeOverride: 'de',
          onlyTasksWithRequiredKeys: true,
        },
      });
      expect(restoredSnapshot.data.onlyTasksWithSuggestedKeys).toBeUndefined();
    });
    it('rewrites preserved logout storage without the legacy needed items key', () => {
      localStorageMock.setItem(
        STORAGE_KEYS.preferences,
        serializeUserScopedStorage(
          {
            localeOverride: 'de',
            neededItemsHideCollected: true,
          },
          'user-1',
          1234
        )
      );
      currentUserId.value = 'user-1';
      usePreferencesStore();
      currentUserId.value = null;
      resetPreferencesStoreForSessionTransition('user-1');
      const restoredSnapshot = JSON.parse(
        localStorageMock.getItem(STORAGE_KEYS.preferences) || '{}'
      );
      expect(restoredSnapshot._timestamp).toBe(1234);
      expect(restoredSnapshot).toMatchObject({
        _userId: 'user-1',
        data: {
          localeOverride: 'de',
          neededItemsHideOwned: true,
        },
      });
      expect(restoredSnapshot.data.neededItemsHideCollected).toBeUndefined();
    });
    it('clears prior scoped storage during an account switch', () => {
      const persistedState = {
        localeOverride: 'de',
        teamHide: { teammate: true },
      };
      localStorageMock.setItem(
        STORAGE_KEYS.preferences,
        serializeUserScopedStorage(persistedState, 'user-1')
      );
      currentUserId.value = 'user-1';
      const store = usePreferencesStore();
      expect(store.localeOverride).toBe('de');
      currentUserId.value = 'user-2';
      resetPreferencesStoreForSessionTransition('user-1');
      expect(store.localeOverride).toBeNull();
      expect(store.teamHide).toEqual({});
      expect(localStorageMock.getItem(STORAGE_KEYS.preferences)).toBeNull();
      expect(readPendingResetPreferencesSnapshot('user-1')).toEqual(
        expect.objectContaining({
          ownerUserId: 'user-1',
          persistedAt: expect.any(Number),
          state: persistedState,
        })
      );
    });
  });
  describe('State Replacement Actions', () => {
    it('resetToDefaults fully replaces nested plain objects', () => {
      const store = usePreferencesStore();
      store.teamHide = { 'user-1': true };
      store.mapMarkerColors.SELF_OBJECTIVE = '#123456';
      (store.mapMarkerColors as Record<string, string>).LEGACY = '#000000';
      store.resetToDefaults();
      expect(store.teamHide).toEqual({});
      expect(store.mapMarkerColors).toEqual({ ...MAP_MARKER_COLORS });
      expect('LEGACY' in (store.mapMarkerColors as Record<string, string>)).toBe(false);
    });
    it('replacePersistedState fully replaces nested plain objects', () => {
      const store = usePreferencesStore();
      store.teamHide = { 'user-1': true };
      (store.mapMarkerColors as Record<string, string>).LEGACY = '#000000';
      store.replacePersistedState({
        localeOverride: 'de',
        mapMarkerColors: {
          ...MAP_MARKER_COLORS,
          SELF_OBJECTIVE: '#123456',
        },
      });
      expect(store.localeOverride).toBe('de');
      expect(store.teamHide).toEqual({});
      expect(store.mapMarkerColors).toEqual({
        ...MAP_MARKER_COLORS,
        SELF_OBJECTIVE: '#123456',
      });
      expect('LEGACY' in (store.mapMarkerColors as Record<string, string>)).toBe(false);
    });
  });
  describe('Getters - Streamer Mode', () => {
    it('should return streamer mode value', () => {
      const store = usePreferencesStore();
      expect(store.getStreamerMode).toBe(false);
      store.streamerMode = true;
      expect(store.getStreamerMode).toBe(true);
    });
    it('should handle nullish streamer mode with default false', () => {
      const store = usePreferencesStore();
      store.$patch({ streamerMode: undefined } as Partial<PreferencesState>);
      expect(store.getStreamerMode).toBe(false);
    });
  });
  describe('Getters - Team Visibility', () => {
    it('should return false for self team member visibility', () => {
      const store = usePreferencesStore();
      expect(store.teamIsHidden('self')).toBe(false);
    });
    it('should respect individual team hide setting for self', () => {
      const store = usePreferencesStore();
      store.teamHide = { self: true };
      expect(store.teamIsHidden('self')).toBe(true);
    });
    it('should return true when hide all is enabled', () => {
      const store = usePreferencesStore();
      store.taskTeamHideAll = true;
      expect(store.teamIsHidden('teammate-1')).toBe(true);
    });
    it('should return true when teammate is individually hidden', () => {
      const store = usePreferencesStore();
      store.teamHide = { 'teammate-1': true };
      expect(store.teamIsHidden('teammate-1')).toBe(true);
    });
    it('should return false when neither hide all nor individual hide is set', () => {
      const store = usePreferencesStore();
      expect(store.teamIsHidden('teammate-1')).toBe(false);
    });
    it('should prioritize hide all over individual setting', () => {
      const store = usePreferencesStore();
      store.taskTeamHideAll = true;
      store.teamHide = { 'teammate-1': false };
      expect(store.teamIsHidden('teammate-1')).toBe(true);
    });
    it('should return taskTeamHideAll state for taskTeamAllHidden', () => {
      const store = usePreferencesStore();
      expect(store.taskTeamAllHidden).toBe(false);
      store.taskTeamHideAll = true;
      expect(store.taskTeamAllHidden).toBe(true);
    });
    it('should return itemsTeamHideAll state for itemsTeamAllHidden', () => {
      const store = usePreferencesStore();
      expect(store.itemsTeamAllHidden).toBe(false);
      store.itemsTeamHideAll = true;
      expect(store.itemsTeamAllHidden).toBe(true);
    });
    it('should return combined itemsTeamNonFIRHidden when hide all is enabled', () => {
      const store = usePreferencesStore();
      store.itemsTeamHideAll = true;
      expect(store.itemsTeamNonFIRHidden).toBe(true);
    });
    it('should return combined itemsTeamNonFIRHidden when hide non-FIR is enabled', () => {
      const store = usePreferencesStore();
      store.itemsTeamHideNonFIR = true;
      expect(store.itemsTeamNonFIRHidden).toBe(true);
    });
    it('should return combined itemsTeamHideoutHidden when hide all is enabled', () => {
      const store = usePreferencesStore();
      store.itemsTeamHideAll = true;
      expect(store.itemsTeamHideoutHidden).toBe(true);
    });
    it('should return combined itemsTeamHideoutHidden when hide hideout is enabled', () => {
      const store = usePreferencesStore();
      store.itemsTeamHideHideout = true;
      expect(store.itemsTeamHideoutHidden).toBe(true);
    });
    it('should return mapTeamHideAll state for mapTeamAllHidden', () => {
      const store = usePreferencesStore();
      expect(store.mapTeamAllHidden).toBe(false);
      store.mapTeamHideAll = true;
      expect(store.mapTeamAllHidden).toBe(true);
    });
  });
  describe('Getters - Task Views', () => {
    it('should return default "all" for null taskPrimaryView', () => {
      const store = usePreferencesStore();
      expect(store.getTaskPrimaryView).toBe('all');
    });
    it('should return set taskPrimaryView value', () => {
      const store = usePreferencesStore();
      store.taskPrimaryView = 'maps';
      expect(store.getTaskPrimaryView).toBe('maps');
    });
    it('should return default "all" for null taskMapView', () => {
      const store = usePreferencesStore();
      expect(store.getTaskMapView).toBe('all');
    });
    it('should return set taskMapView value', () => {
      const store = usePreferencesStore();
      store.taskMapView = 'customs';
      expect(store.getTaskMapView).toBe('customs');
    });
    it('should return default "all" for null taskTraderView', () => {
      const store = usePreferencesStore();
      expect(store.getTaskTraderView).toBe('all');
    });
    it('should return set taskTraderView value', () => {
      const store = usePreferencesStore();
      store.taskTraderView = 'prapor';
      expect(store.getTaskTraderView).toBe('prapor');
    });
    it('should return normalized secondary view for null value', () => {
      const store = usePreferencesStore();
      expect(store.getTaskSecondaryView).toBe('available');
    });
    it('should return normalized secondary view value', () => {
      const store = usePreferencesStore();
      store.taskSecondaryView = 'available';
      expect(store.getTaskSecondaryView).toBe('available');
    });
    it('should force graph secondary view to all without mutating the stored filter', () => {
      const store = usePreferencesStore();
      store.taskPrimaryView = 'graph';
      store.taskSecondaryView = 'available';
      expect(store.getTaskSecondaryView).toBe('all');
      expect(store.taskSecondaryView).toBe('available');
    });
    it('restores horizontal graphs only from a valid saved opt-in', () => {
      const store = usePreferencesStore();
      expect(store.taskGraphHorizontal).toBe(false);
      store.taskGraphHorizontal = true;
      const snapshot = getPersistedPreferencesState(store.$state);
      store.replacePersistedState({});
      expect(store.taskGraphHorizontal).toBe(false);
      store.replacePersistedState(snapshot);
      expect(store.taskGraphHorizontal).toBe(true);
      for (const invalid of ['true', 'LR', 1, null, {}]) {
        store.replacePersistedState({ taskGraphHorizontal: invalid as never });
        expect(store.taskGraphHorizontal).toBe(false);
      }
    });
    it('should return default "self" for null taskUserView', () => {
      const store = usePreferencesStore();
      expect(store.getTaskUserView).toBe('self');
    });
    it('should return set taskUserView value', () => {
      const store = usePreferencesStore();
      store.taskUserView = 'all';
      expect(store.getTaskUserView).toBe('all');
    });
    it('should return normalized sort mode for null value', () => {
      const store = usePreferencesStore();
      expect(store.getTaskSortMode).toBe('impact');
    });
    it('should return normalized sort mode value', () => {
      const store = usePreferencesStore();
      store.taskSortMode = 'impact';
      expect(store.getTaskSortMode).toBe('impact');
    });
    it('should return default desc sort direction for impact mode', () => {
      const store = usePreferencesStore();
      store.taskSortMode = 'impact';
      expect(store.getTaskSortDirection).toBe('desc');
    });
    it('should return default asc sort direction for non-impact mode', () => {
      const store = usePreferencesStore();
      store.taskSortMode = 'alphabetical';
      expect(store.getTaskSortDirection).toBe('asc');
    });
    it('should return set sort direction value', () => {
      const store = usePreferencesStore();
      store.taskSortMode = 'impact';
      store.taskSortDirection = 'asc';
      expect(store.getTaskSortDirection).toBe('asc');
    });
    it('should return taskSharedByAllOnly state', () => {
      const store = usePreferencesStore();
      expect(store.getTaskSharedByAllOnly).toBe(false);
      store.taskSharedByAllOnly = true;
      expect(store.getTaskSharedByAllOnly).toBe(true);
    });
  });
  describe('Getters - Needed Items', () => {
    it('should return default "all" for null neededTypeView', () => {
      const store = usePreferencesStore();
      expect(store.getNeededTypeView).toBe('all');
    });
    it('should return set neededTypeView value', () => {
      const store = usePreferencesStore();
      store.neededTypeView = 'tasks';
      expect(store.getNeededTypeView).toBe('tasks');
    });
    it('should return default "grid" for null neededItemsViewMode', () => {
      const store = usePreferencesStore();
      expect(store.getNeededItemsViewMode).toBe('grid');
    });
    it('should return set neededItemsViewMode value', () => {
      const store = usePreferencesStore();
      store.neededItemsViewMode = 'list';
      expect(store.getNeededItemsViewMode).toBe('list');
    });
    it('should return default "all" for null neededItemsFirFilter', () => {
      const store = usePreferencesStore();
      expect(store.getNeededItemsFirFilter).toBe('all');
    });
    it('should return set neededItemsFirFilter value', () => {
      const store = usePreferencesStore();
      store.neededItemsFirFilter = 'fir';
      expect(store.getNeededItemsFirFilter).toBe('fir');
    });
    it('should return default true for neededItemsGroupByItem', () => {
      const store = usePreferencesStore();
      expect(store.getNeededItemsGroupByItem).toBe(true);
    });
    it('should return set neededItemsGroupByItem value', () => {
      const store = usePreferencesStore();
      store.neededItemsGroupByItem = true;
      expect(store.getNeededItemsGroupByItem).toBe(true);
    });
    it('should return default false for neededItemsHideNonFirSpecialEquipment', () => {
      const store = usePreferencesStore();
      expect(store.getNeededItemsHideNonFirSpecialEquipment).toBe(false);
    });
    it('should return default false for neededItemsKappaOnly', () => {
      const store = usePreferencesStore();
      expect(store.getNeededItemsKappaOnly).toBe(false);
    });
    it('should return default "priority" for neededItemsSortBy', () => {
      const store = usePreferencesStore();
      expect(store.getNeededItemsSortBy).toBe('priority');
    });
    it('should return set neededItemsSortBy value', () => {
      const store = usePreferencesStore();
      store.neededItemsSortBy = 'name';
      expect(store.getNeededItemsSortBy).toBe('name');
    });
    it('should return default "desc" for neededItemsSortDirection', () => {
      const store = usePreferencesStore();
      expect(store.getNeededItemsSortDirection).toBe('desc');
    });
    it('should return default false for neededItemsHideOwned', () => {
      const store = usePreferencesStore();
      expect(store.getNeededItemsHideOwned).toBe(false);
    });
  });
  describe('Getters - Hide Settings', () => {
    it('should return hideGlobalTasks state', () => {
      const store = usePreferencesStore();
      expect(store.getHideGlobalTasks).toBe(false);
      store.hideGlobalTasks = true;
      expect(store.getHideGlobalTasks).toBe(true);
    });
    it('should return hideNonKappaTasks state', () => {
      const store = usePreferencesStore();
      expect(store.getHideNonKappaTasks).toBe(false);
      store.hideNonKappaTasks = true;
      expect(store.getHideNonKappaTasks).toBe(true);
    });
    it('should return hideCompletedMapObjectives state', () => {
      const store = usePreferencesStore();
      expect(store.getHideCompletedMapObjectives).toBe(false);
      store.hideCompletedMapObjectives = true;
      expect(store.getHideCompletedMapObjectives).toBe(true);
    });
  });
  describe('Getters - Hideout', () => {
    it('should return default "available" for null hideoutPrimaryView', () => {
      const store = usePreferencesStore();
      expect(store.getHideoutPrimaryView).toBe('available');
    });
    it('should return set hideoutPrimaryView value', () => {
      const store = usePreferencesStore();
      store.hideoutPrimaryView = 'all';
      expect(store.getHideoutPrimaryView).toBe('all');
    });
    it('should return hideoutRequireStationLevels state with default true', () => {
      const store = usePreferencesStore();
      expect(store.getHideoutRequireStationLevels).toBe(true);
    });
    it('should return hideoutRequireSkillLevels state with default true', () => {
      const store = usePreferencesStore();
      expect(store.getHideoutRequireSkillLevels).toBe(true);
    });
    it('should return hideoutRequireTraderLoyalty state with default true', () => {
      const store = usePreferencesStore();
      expect(store.getHideoutRequireTraderLoyalty).toBe(true);
    });
  });
  describe('Getters - Map Settings', () => {
    it('should return mapZoomSpeed state', () => {
      const store = usePreferencesStore();
      expect(store.getMapZoomSpeed).toBe(1);
      store.mapZoomSpeed = 2;
      expect(store.getMapZoomSpeed).toBe(2);
    });
    it('should return mapPanSpeed state', () => {
      const store = usePreferencesStore();
      expect(store.getMapPanSpeed).toBe(1);
      store.mapPanSpeed = 2;
      expect(store.getMapPanSpeed).toBe(2);
    });
    it('should return normalized map marker colors', () => {
      const store = usePreferencesStore();
      const colors = store.getMapMarkerColors;
      expect(colors.SELF_OBJECTIVE).toBe(MAP_MARKER_COLORS.SELF_OBJECTIVE);
    });
    it('should return custom map marker colors when set', () => {
      const store = usePreferencesStore();
      store.mapMarkerColors = { ...MAP_MARKER_COLORS, SELF_OBJECTIVE: '#custom' };
      expect(store.getMapMarkerColors.SELF_OBJECTIVE).toBe('#custom');
    });
    it('should return showMapExtracts state', () => {
      const store = usePreferencesStore();
      expect(store.getShowMapExtracts).toBe(true);
      store.showMapExtracts = false;
      expect(store.getShowMapExtracts).toBe(false);
    });
  });
  describe('Getters - Task Filters', () => {
    it('should return showNonSpecialTasks state with default true', () => {
      const store = usePreferencesStore();
      expect(store.getShowNonSpecialTasks).toBe(true);
    });
    it('should return showLightkeeperTasks state with default true', () => {
      const store = usePreferencesStore();
      expect(store.getShowLightkeeperTasks).toBe(true);
    });
    it('should return onlyTasksWithRequiredKeys state', () => {
      const store = usePreferencesStore();
      expect(store.getOnlyTasksWithRequiredKeys).toBe(false);
      store.onlyTasksWithRequiredKeys = true;
      expect(store.getOnlyTasksWithRequiredKeys).toBe(true);
    });
    it('should return respectTaskFiltersForImpact state with default true', () => {
      const store = usePreferencesStore();
      expect(store.getRespectTaskFiltersForImpact).toBe(true);
    });
  });
  describe('Getters - Task Appearance', () => {
    it('should return showRequiredLabels state with default true', () => {
      const store = usePreferencesStore();
      expect(store.getShowRequiredLabels).toBe(true);
    });
    it('should return showExperienceRewards state with default true', () => {
      const store = usePreferencesStore();
      expect(store.getShowExperienceRewards).toBe(true);
    });
    it('should return showNextQuests state with default true', () => {
      const store = usePreferencesStore();
      expect(store.getShowNextQuests).toBe(true);
    });
    it('should return showPreviousQuests state with default true', () => {
      const store = usePreferencesStore();
      expect(store.getShowPreviousQuests).toBe(true);
    });
    it('should return taskCollapseDefault state with default false', () => {
      const store = usePreferencesStore();
      expect(store.getTaskCollapseDefault).toBe(false);
    });
    it('should return hideTaskRewards state with default false', () => {
      const store = usePreferencesStore();
      expect(store.getHideTaskRewards).toBe(false);
    });
    it('should return enableManualTaskFail state', () => {
      const store = usePreferencesStore();
      expect(store.getEnableManualTaskFail).toBe(false);
    });
    it('should return hideCompletedTaskObjectives state with default true', () => {
      const store = usePreferencesStore();
      expect(store.getHideCompletedTaskObjectives).toBe(true);
    });
  });
  describe('Getters - Task Status Filters', () => {
    it('should return showAllFilter state with default true', () => {
      const store = usePreferencesStore();
      expect(store.getShowAllFilter).toBe(true);
    });
    it('should return showAvailableFilter state with default true', () => {
      const store = usePreferencesStore();
      expect(store.getShowAvailableFilter).toBe(true);
    });
    it('should return showLockedFilter state with default true', () => {
      const store = usePreferencesStore();
      expect(store.getShowLockedFilter).toBe(true);
    });
    it('should return showCompletedFilter state with default true', () => {
      const store = usePreferencesStore();
      expect(store.getShowCompletedFilter).toBe(true);
    });
    it('should return showFailedFilter state with default true', () => {
      const store = usePreferencesStore();
      expect(store.getShowFailedFilter).toBe(true);
    });
  });
  describe('Getters - Other Settings', () => {
    it('should return localeOverride state', () => {
      const store = usePreferencesStore();
      expect(store.getLocaleOverride).toBeNull();
      store.localeOverride = 'de';
      expect(store.getLocaleOverride).toBe('de');
    });
    it('should return pinnedTaskIds state', () => {
      const store = usePreferencesStore();
      expect(store.getPinnedTaskIds).toEqual([]);
      store.pinnedTaskIds = ['task-1', 'task-2'];
      expect(store.getPinnedTaskIds).toEqual(['task-1', 'task-2']);
    });
    it('should return map objective visibility state with default true', () => {
      const store = usePreferencesStore();
      expect(store.getMapShowSelfObjectives).toBe(true);
      expect(store.getMapShowPinnedObjectives).toBe(true);
      expect(store.getMapShowTeamObjectives).toBe(true);
      store.mapShowSelfObjectives = false;
      store.mapShowPinnedObjectives = false;
      store.mapShowTeamObjectives = false;
      expect(store.getMapShowSelfObjectives).toBe(false);
      expect(store.getMapShowPinnedObjectives).toBe(false);
      expect(store.getMapShowTeamObjectives).toBe(false);
    });
    it('should return skillSortMode state with default priority', () => {
      const store = usePreferencesStore();
      expect(store.getSkillSortMode).toBe('priority');
    });
    it('should return traderSortMode and traderSortDirection defaults', () => {
      const store = usePreferencesStore();
      expect(store.getTraderSortMode).toBe('default');
      expect(store.getTraderSortDirection).toBe('desc');
    });
    it('should fall back to defaults when persisted trader sort values are invalid', () => {
      const store = usePreferencesStore();
      (store.traderSortMode as unknown) = 'foo';
      (store.traderSortDirection as unknown) = 'up';
      expect(store.getTraderSortMode).toBe('default');
      expect(store.getTraderSortDirection).toBe('desc');
    });
    it('should return persisted trader sort values when valid', () => {
      const store = usePreferencesStore();
      store.setTraderSortMode('progress');
      store.setTraderSortDirection('asc');
      expect(store.getTraderSortMode).toBe('progress');
      expect(store.getTraderSortDirection).toBe('asc');
    });
  });
  describe('Actions - Streamer Mode', () => {
    it('should set streamer mode', () => {
      const store = usePreferencesStore();
      store.setStreamerMode(true);
      expect(store.streamerMode).toBe(true);
      store.setStreamerMode(false);
      expect(store.streamerMode).toBe(false);
    });
  });
  describe('Actions - Team Visibility', () => {
    it('should toggle team member hidden state', () => {
      const store = usePreferencesStore();
      store.toggleHidden('teammate-1');
      expect(store.teamHide['teammate-1']).toBe(true);
      store.toggleHidden('teammate-1');
      expect(store.teamHide['teammate-1']).toBe(false);
    });
    it('should initialize teamHide if undefined', () => {
      const store = usePreferencesStore();
      store.$patch({ teamHide: undefined } as Partial<PreferencesState>);
      store.toggleHidden('teammate-1');
      expect(store.teamHide).toEqual({ 'teammate-1': true });
    });
    it('should set quest team hide all', () => {
      const store = usePreferencesStore();
      store.setQuestTeamHideAll(true);
      expect(store.taskTeamHideAll).toBe(true);
    });
    it('should set items team hide all', () => {
      const store = usePreferencesStore();
      store.setItemsTeamHideAll(true);
      expect(store.itemsTeamHideAll).toBe(true);
    });
    it('should set items team hide non-FIR', () => {
      const store = usePreferencesStore();
      store.setItemsTeamHideNonFIR(true);
      expect(store.itemsTeamHideNonFIR).toBe(true);
    });
    it('should set items team hide hideout', () => {
      const store = usePreferencesStore();
      store.setItemsTeamHideHideout(true);
      expect(store.itemsTeamHideHideout).toBe(true);
    });
    it('should set map team hide all', () => {
      const store = usePreferencesStore();
      store.setMapTeamHideAll(true);
      expect(store.mapTeamHideAll).toBe(true);
    });
  });
  describe('Actions - Task Views', () => {
    it('should set task primary view', () => {
      const store = usePreferencesStore();
      store.setTaskPrimaryView('maps');
      expect(store.taskPrimaryView).toBe('maps');
    });
    it('should preserve the stored task status when switching to graph', () => {
      const store = usePreferencesStore();
      store.taskSecondaryView = 'locked';
      store.setTaskPrimaryView('graph');
      expect(store.taskPrimaryView).toBe('graph');
      expect(store.taskSecondaryView).toBe('locked');
      expect(store.getTaskSecondaryView).toBe('all');
    });
    it('should set task map view', () => {
      const store = usePreferencesStore();
      store.setTaskMapView('customs');
      expect(store.taskMapView).toBe('customs');
    });
    it('should set task trader view', () => {
      const store = usePreferencesStore();
      store.setTaskTraderView('prapor');
      expect(store.taskTraderView).toBe('prapor');
    });
    it('should set task secondary view with normalization', () => {
      const store = usePreferencesStore();
      store.setTaskSecondaryView('available');
      expect(store.taskSecondaryView).toBe('available');
    });
    it('should restore the saved task status after leaving graph', () => {
      const store = usePreferencesStore();
      store.taskSecondaryView = 'locked';
      store.setTaskPrimaryView('graph');
      store.setTaskPrimaryView('all');
      expect(store.getTaskSecondaryView).toBe('locked');
    });
    it('should set task user view', () => {
      const store = usePreferencesStore();
      store.setTaskUserView('all');
      expect(store.taskUserView).toBe('all');
    });
    it('normalizes invalid task route values before storing them', () => {
      const store = usePreferencesStore();
      store.setTaskPrimaryView('invalid');
      store.setTaskMapView(globalThis.window as unknown as string);
      store.setTaskUserView(globalThis.window as unknown as string);
      expect(store.taskPrimaryView).toBe('all');
      expect(store.taskMapView).toBe('all');
      expect(store.taskUserView).toBe('self');
    });
    it('should set task sort mode with normalization', () => {
      const store = usePreferencesStore();
      store.setTaskSortMode('impact');
      expect(store.taskSortMode).toBe('impact');
    });
    it('should set task sort direction', () => {
      const store = usePreferencesStore();
      store.setTaskSortDirection('asc');
      expect(store.taskSortDirection).toBe('asc');
    });
    it('should set task shared by all only', () => {
      const store = usePreferencesStore();
      store.setTaskSharedByAllOnly(true);
      expect(store.taskSharedByAllOnly).toBe(true);
    });
  });
  describe('Actions - Needed Items', () => {
    it('should set needed type view', () => {
      const store = usePreferencesStore();
      store.setNeededTypeView('tasks');
      expect(store.neededTypeView).toBe('tasks');
    });
    it('should set needed items view mode', () => {
      const store = usePreferencesStore();
      store.setNeededItemsViewMode('list');
      expect(store.neededItemsViewMode).toBe('list');
    });
    it('should set needed items FIR filter', () => {
      const store = usePreferencesStore();
      store.setNeededItemsFirFilter('fir');
      expect(store.neededItemsFirFilter).toBe('fir');
    });
    it('should set needed items group by item', () => {
      const store = usePreferencesStore();
      store.setNeededItemsGroupByItem(true);
      expect(store.neededItemsGroupByItem).toBe(true);
    });
    it('should set needed items hide non-FIR special equipment', () => {
      const store = usePreferencesStore();
      store.setNeededItemsHideNonFirSpecialEquipment(true);
      expect(store.neededItemsHideNonFirSpecialEquipment).toBe(true);
    });
    it('should set needed items kappa only', () => {
      const store = usePreferencesStore();
      store.setNeededItemsKappaOnly(true);
      expect(store.neededItemsKappaOnly).toBe(true);
    });
    it('should set needed items sort by', () => {
      const store = usePreferencesStore();
      store.setNeededItemsSortBy('name');
      expect(store.neededItemsSortBy).toBe('name');
    });
    it('normalizes needed-items route values before storing them', () => {
      const store = usePreferencesStore();
      store.setNeededTypeView({ value: 'hideout' } as unknown as NeededItemsFilterType);
      store.setNeededItemsSortBy({ value: 'count' } as unknown as 'priority');
      store.setNeededItemsSortDirection('invalid' as unknown as 'asc');
      expect(store.neededTypeView).toBe('hideout');
      expect(store.neededItemsSortBy).toBe('count');
      expect(store.neededItemsSortDirection).toBe('desc');
    });
    it('should set needed items sort direction', () => {
      const store = usePreferencesStore();
      store.setNeededItemsSortDirection('asc');
      expect(store.neededItemsSortDirection).toBe('asc');
    });
    it('should set needed items hide owned', () => {
      const store = usePreferencesStore();
      store.setNeededItemsHideOwned(true);
      expect(store.neededItemsHideOwned).toBe(true);
    });
  });
  describe('Actions - Hide Settings', () => {
    it('should set hide global tasks with saving state', () => {
      const store = usePreferencesStore();
      store.setHideGlobalTasks(true);
      expect(store.hideGlobalTasks).toBe(true);
      expect(store.saving?.hideGlobalTasks).toBe(true);
    });
    it('should set hide non-kappa tasks with saving state', () => {
      const store = usePreferencesStore();
      store.setHideNonKappaTasks(true);
      expect(store.hideNonKappaTasks).toBe(true);
      expect(store.saving?.hideNonKappaTasks).toBe(true);
    });
    it('should set hide completed map objectives with saving state', () => {
      const store = usePreferencesStore();
      store.setHideCompletedMapObjectives(true);
      expect(store.hideCompletedMapObjectives).toBe(true);
      expect(store.saving?.hideCompletedMapObjectives).toBe(true);
    });
  });
  describe('Actions - Hideout', () => {
    it('should set hideout primary view', () => {
      const store = usePreferencesStore();
      store.setHideoutPrimaryView('all');
      expect(store.hideoutPrimaryView).toBe('all');
    });
    it('should set hideout require station levels', () => {
      const store = usePreferencesStore();
      store.setHideoutRequireStationLevels(false);
      expect(store.hideoutRequireStationLevels).toBe(false);
    });
    it('should set hideout require skill levels', () => {
      const store = usePreferencesStore();
      store.setHideoutRequireSkillLevels(false);
      expect(store.hideoutRequireSkillLevels).toBe(false);
    });
    it('should set hideout require trader loyalty', () => {
      const store = usePreferencesStore();
      store.setHideoutRequireTraderLoyalty(false);
      expect(store.hideoutRequireTraderLoyalty).toBe(false);
    });
    it('should set tasks require trader levels', () => {
      const store = usePreferencesStore();
      store.setTasksRequireTraderLevels(false);
      expect(store.tasksRequireTraderLevels).toBe(false);
    });
  });
  describe('Actions - Locale', () => {
    it('should set locale override', () => {
      const store = usePreferencesStore();
      store.setLocaleOverride('de');
      expect(store.localeOverride).toBe('de');
    });
    it('should clear locale override with null', () => {
      const store = usePreferencesStore();
      store.localeOverride = 'de';
      store.setLocaleOverride(null);
      expect(store.localeOverride).toBeNull();
    });
  });
  describe('Actions - Task Filters', () => {
    it('should set show non-special tasks', () => {
      const store = usePreferencesStore();
      store.setShowNonSpecialTasks(false);
      expect(store.showNonSpecialTasks).toBe(false);
    });
    it('should set show lightkeeper tasks', () => {
      const store = usePreferencesStore();
      store.setShowLightkeeperTasks(false);
      expect(store.showLightkeeperTasks).toBe(false);
    });
    it('should set only tasks with required keys', () => {
      const store = usePreferencesStore();
      store.setOnlyTasksWithRequiredKeys(true);
      expect(store.onlyTasksWithRequiredKeys).toBe(true);
    });
    it('should set respect task filters for impact', () => {
      const store = usePreferencesStore();
      store.setRespectTaskFiltersForImpact(false);
      expect(store.respectTaskFiltersForImpact).toBe(false);
    });
  });
  describe('Actions - Task Appearance', () => {
    it('should set show required labels', () => {
      const store = usePreferencesStore();
      store.setShowRequiredLabels(false);
      expect(store.showRequiredLabels).toBe(false);
    });
    it('should set show experience rewards', () => {
      const store = usePreferencesStore();
      store.setShowExperienceRewards(false);
      expect(store.showExperienceRewards).toBe(false);
    });
    it('should set show next quests', () => {
      const store = usePreferencesStore();
      store.setShowNextQuests(false);
      expect(store.showNextQuests).toBe(false);
    });
    it('should set show previous quests', () => {
      const store = usePreferencesStore();
      store.setShowPreviousQuests(false);
      expect(store.showPreviousQuests).toBe(false);
    });
    it('should set task collapse default', () => {
      const store = usePreferencesStore();
      store.setTaskCollapseDefault(true);
      expect(store.taskCollapseDefault).toBe(true);
    });
    it('should set hide task rewards', () => {
      const store = usePreferencesStore();
      store.setHideTaskRewards(true);
      expect(store.hideTaskRewards).toBe(true);
    });
    it('should set enable manual task fail', () => {
      const store = usePreferencesStore();
      store.setEnableManualTaskFail(true);
      expect(store.enableManualTaskFail).toBe(true);
    });
    it('should set hide completed task objectives', () => {
      const store = usePreferencesStore();
      store.setHideCompletedTaskObjectives(false);
      expect(store.hideCompletedTaskObjectives).toBe(false);
    });
  });
  describe('Actions - Task Status Filters', () => {
    it('should set show all filter', () => {
      const store = usePreferencesStore();
      store.setShowAllFilter(false);
      expect(store.showAllFilter).toBe(false);
    });
    it('should set show available filter', () => {
      const store = usePreferencesStore();
      store.setShowAvailableFilter(false);
      expect(store.showAvailableFilter).toBe(false);
    });
    it('should set show locked filter', () => {
      const store = usePreferencesStore();
      store.setShowLockedFilter(false);
      expect(store.showLockedFilter).toBe(false);
    });
    it('should set show completed filter', () => {
      const store = usePreferencesStore();
      store.setShowCompletedFilter(false);
      expect(store.showCompletedFilter).toBe(false);
    });
    it('should set show failed filter', () => {
      const store = usePreferencesStore();
      store.setShowFailedFilter(false);
      expect(store.showFailedFilter).toBe(false);
    });
    it('should set map objective visibility filters', () => {
      const store = usePreferencesStore();
      store.setMapShowSelfObjectives(false);
      expect(store.mapShowSelfObjectives).toBe(false);
      store.setMapShowPinnedObjectives(false);
      expect(store.mapShowPinnedObjectives).toBe(false);
      store.setMapShowTeamObjectives(false);
      expect(store.mapShowTeamObjectives).toBe(false);
    });
  });
  describe('Actions - Map Settings', () => {
    it('should set show map extracts', () => {
      const store = usePreferencesStore();
      store.setShowMapExtracts(false);
      expect(store.showMapExtracts).toBe(false);
    });
    it('remembers Layers rows and lets the extracts default replace only extract rows', () => {
      const store = usePreferencesStore();
      expect(store.getMapLayerVisibility).toEqual({});
      store.setMapLayerVisible('scav', false);
      store.setMapLayerVisible('transit', false);
      store.setMapLayerVisible('spawns', true);
      expect(store.getMapLayerVisibility).toEqual({ scav: false, transit: false, spawns: true });
      // Changing Show Extracts by Default is an explicit choice, so extract rows follow it again.
      store.setShowMapExtracts(false);
      expect(store.getMapLayerVisibility).toEqual({ transit: false, spawns: true });
    });
    it('keeps only known boolean Layers rows from saved storage', () => {
      const sanitized = sanitizePersistedPreferencesState({
        mapLayerVisibility: { pmc: false, transit: 'no', self: false, constructor: true },
      } as never);
      expect(sanitized.mapLayerVisibility).toEqual({ pmc: false });
      expect(
        sanitizePersistedPreferencesState({ mapLayerVisibility: [] } as never).mapLayerVisibility
      ).toEqual({});
    });
    it('sets objective color mode and palette, rejecting unknown values', () => {
      const store = usePreferencesStore();
      expect(store.getMapObjectiveColorMode).toBe('category');
      expect(store.getMapObjectivePalette).toBe('okabe_ito');
      store.setMapObjectiveColorMode('task');
      store.setMapObjectivePalette('tol_muted');
      expect(store.getMapObjectiveColorMode).toBe('task');
      expect(store.getMapObjectivePalette).toBe('tol_muted');
      store.setMapObjectiveColorMode('rainbow' as never);
      store.setMapObjectivePalette('neon' as never);
      expect(store.getMapObjectiveColorMode).toBe('category');
      expect(store.getMapObjectivePalette).toBe('okabe_ito');
    });
    it('pins quest colors and resets one quest or all of them', () => {
      const store = usePreferencesStore();
      store.setMapTaskColor('task-a', '#AABBCC');
      store.setMapTaskColor('task-b', '#010203');
      store.setMapTaskColor('task-c', 'red');
      store.setMapTaskColor('', '#010203');
      expect(store.getMapTaskColors).toEqual({ 'task-a': '#aabbcc', 'task-b': '#010203' });
      store.clearMapTaskColors(['task-a']);
      expect(store.getMapTaskColors).toEqual({ 'task-b': '#010203' });
      store.clearMapTaskColors();
      expect(store.getMapTaskColors).toEqual({});
    });
    it('keeps only valid objective color preferences from saved storage', () => {
      const sanitized = sanitizePersistedPreferencesState({
        mapObjectiveColorMode: 'rainbow',
        mapObjectivePalette: 'tol_bright',
        mapTaskColors: { 'task-a': '#00FF00', 'task-b': 'blue' },
      } as never);
      expect(sanitized).toMatchObject({
        mapObjectiveColorMode: 'category',
        mapObjectivePalette: 'tol_bright',
        mapTaskColors: { 'task-a': '#00ff00' },
      });
    });
    it('should set map zoom speed with valid value', () => {
      const store = usePreferencesStore();
      store.setMapZoomSpeed(2);
      expect(store.mapZoomSpeed).toBe(2);
    });
    it('should clamp map zoom speed to minimum 0.5', () => {
      const store = usePreferencesStore();
      store.setMapZoomSpeed(0.1);
      expect(store.mapZoomSpeed).toBe(0.5);
    });
    it('should clamp map zoom speed to maximum 3', () => {
      const store = usePreferencesStore();
      store.setMapZoomSpeed(5);
      expect(store.mapZoomSpeed).toBe(3);
    });
    it('should reset map zoom speed to 1 for invalid values', () => {
      const store = usePreferencesStore();
      store.setMapZoomSpeed(NaN);
      expect(store.mapZoomSpeed).toBe(1);
      store.setMapZoomSpeed(Infinity);
      expect(store.mapZoomSpeed).toBe(1);
    });
    it('should set map pan speed with valid value', () => {
      const store = usePreferencesStore();
      store.setMapPanSpeed(2);
      expect(store.mapPanSpeed).toBe(2);
    });
    it('should clamp map pan speed to minimum 0.5', () => {
      const store = usePreferencesStore();
      store.setMapPanSpeed(0.1);
      expect(store.mapPanSpeed).toBe(0.5);
    });
    it('should clamp map pan speed to maximum 3', () => {
      const store = usePreferencesStore();
      store.setMapPanSpeed(5);
      expect(store.mapPanSpeed).toBe(3);
    });
    it('should reset map pan speed to 1 for invalid values', () => {
      const store = usePreferencesStore();
      store.setMapPanSpeed(NaN);
      expect(store.mapPanSpeed).toBe(1);
      store.setMapPanSpeed(Infinity);
      expect(store.mapPanSpeed).toBe(1);
    });
    it('should set map marker color', () => {
      const store = usePreferencesStore();
      store.setMapMarkerColor('SELF_OBJECTIVE', '#ff0000');
      expect(store.mapMarkerColors.SELF_OBJECTIVE).toBe('#ff0000');
    });
    it('should not set map marker color for empty string', () => {
      const store = usePreferencesStore();
      const originalColor = store.mapMarkerColors.SELF_OBJECTIVE;
      store.setMapMarkerColor('SELF_OBJECTIVE', '');
      expect(store.mapMarkerColors.SELF_OBJECTIVE).toBe(originalColor);
    });
    it('should not set map marker color for non-string value', () => {
      const store = usePreferencesStore();
      const originalColor = store.mapMarkerColors.SELF_OBJECTIVE;
      store.setMapMarkerColor('SELF_OBJECTIVE', null as unknown as string);
      expect(store.mapMarkerColors.SELF_OBJECTIVE).toBe(originalColor);
    });
    it('should trim whitespace from map marker color', () => {
      const store = usePreferencesStore();
      store.setMapMarkerColor('SELF_OBJECTIVE', '  #ff0000  ');
      expect(store.mapMarkerColors.SELF_OBJECTIVE).toBe('#ff0000');
    });
    it('should reset map marker colors to defaults', () => {
      const store = usePreferencesStore();
      store.mapMarkerColors.SELF_OBJECTIVE = '#custom';
      store.resetMapMarkerColors();
      expect(store.mapMarkerColors.SELF_OBJECTIVE).toBe(MAP_MARKER_COLORS.SELF_OBJECTIVE);
    });
  });
  describe('quest preferences across task ID changes', () => {
    const aliases = parseTaskIdAliases(taskIdAliasesFixture);
    const retired = 'placeholder_honest_review';
    const canonical = aliases.modes.regular.tasks[retired]!;
    const seasonalRetired = 'placeholder_uninvited_guests_part_1';
    const seasonalCanonical = aliases.modes['pvp-season'].tasks[seasonalRetired]!;
    const loadPvpCatalog = () =>
      useMetadataStore().$patch({
        currentGameMode: 'pvp',
        tasksCoreGameMode: 'pvp',
        taskIdAliases: aliases,
      });
    it('projects saved preferences in the loaded mode without rewriting storage', () => {
      const store = usePreferencesStore();
      const saved = [retired, seasonalRetired, canonical, 'unmapped'];
      store.$patch({ pinnedTaskIds: saved, hiddenTaskIds: saved, mapHiddenTaskIds: saved });
      expect(store.getPinnedTaskIds).toEqual(saved);
      loadPvpCatalog();
      const regular = [canonical, seasonalRetired, 'unmapped'];
      expect(store.getPinnedTaskIds).toEqual(regular);
      expect(store.getHiddenTaskIds).toEqual(regular);
      expect(store.getMapHiddenTaskIds).toEqual(regular);
      const metadata = useMetadataStore();
      metadata.$patch({ currentGameMode: 'pve' });
      expect(store.getPinnedTaskIds).toEqual(saved);
      metadata.$patch({ tasksCoreGameMode: 'pve' });
      expect(store.getHiddenTaskIds).toEqual(saved);
      expect(store.getMapHiddenTaskIds).toEqual(saved);
      metadata.$patch({ currentGameMode: 'seasonal', tasksCoreGameMode: 'seasonal' });
      expect(store.getPinnedTaskIds).toEqual([canonical, seasonalCanonical, 'unmapped']);
      expect(store.getHiddenTaskIds).toEqual([canonical, seasonalCanonical, 'unmapped']);
      expect(store.getMapHiddenTaskIds).toEqual([canonical, seasonalCanonical, 'unmapped']);
      expect(getPersistedPreferencesState(store.$state)).toMatchObject({
        pinnedTaskIds: saved,
        hiddenTaskIds: saved,
        mapHiddenTaskIds: saved,
      });
    });
    it('lets the canonical quest toggle off matching saved entries', () => {
      const store = usePreferencesStore();
      const unrelated = [seasonalRetired, 'unmapped'];
      const saved = [retired, canonical, ...unrelated];
      store.$patch({ pinnedTaskIds: saved, hiddenTaskIds: saved, mapHiddenTaskIds: saved });
      loadPvpCatalog();
      store.togglePinnedTask(canonical);
      store.toggleHiddenTask(canonical);
      store.toggleMapHiddenTask(canonical);
      expect(store.pinnedTaskIds).toEqual(unrelated);
      expect(store.hiddenTaskIds).toEqual(unrelated);
      expect(store.mapHiddenTaskIds).toEqual(unrelated);
      store.togglePinnedTask(canonical);
      expect(store.pinnedTaskIds).toEqual([...unrelated, canonical]);
    });
    it('applies bulk visibility to the same quest IDs used by the view', () => {
      const store = usePreferencesStore();
      store.$patch({
        hiddenTaskIds: [retired, 'unmapped'],
        mapHiddenTaskIds: [retired, 'unmapped'],
      });
      loadPvpCatalog();
      store.showOnlyMapTask(canonical, [canonical, 'other-on-map']);
      expect(store.getMapHiddenTaskIds).toEqual(['unmapped', 'other-on-map']);
      store.$patch({ mapHiddenTaskIds: [retired, 'unmapped'] });
      store.clearMapTaskVisibility([canonical]);
      store.unhideTasks([canonical]);
      expect(store.hiddenTaskIds).toEqual(['unmapped']);
      expect(store.mapHiddenTaskIds).toEqual(['unmapped']);
    });
    it('keeps preferences visible when another mode restores a pre-cutover catalog from cache', () => {
      const store = usePreferencesStore();
      const metadata = useMetadataStore();
      const catalog = (id: string) => ({
        tasks: [{ id, name: 'Quest', objectives: [] } as Task],
        maps: [],
        traders: [],
      });
      metadata.processTasksCoreData({ ...catalog(canonical), taskIdAliases: aliases }, true);
      const saved = [seasonalCanonical, seasonalRetired, 'unmapped'];
      store.$patch({ pinnedTaskIds: saved, hiddenTaskIds: saved, mapHiddenTaskIds: saved });
      metadata.currentGameMode = 'seasonal';
      metadata.processTasksCoreData(catalog(seasonalRetired));
      expect(metadata.taskById.has(seasonalRetired)).toBe(true);
      expect(store.getPinnedTaskIds).toEqual([seasonalRetired, 'unmapped']);
      expect(store.getHiddenTaskIds).toEqual([seasonalRetired, 'unmapped']);
      expect(store.getMapHiddenTaskIds).toEqual([seasonalRetired, 'unmapped']);
      expect(store.pinnedTaskIds).toEqual(saved);
      store.togglePinnedTask(seasonalRetired);
      expect(store.pinnedTaskIds).toEqual(['unmapped']);
    });
  });
  describe('Actions - Pinned Tasks', () => {
    it('should add task to pinned list', () => {
      const store = usePreferencesStore();
      store.togglePinnedTask('task-1');
      expect(store.pinnedTaskIds).toContain('task-1');
    });
    it('should remove task from pinned list', () => {
      const store = usePreferencesStore();
      store.pinnedTaskIds = ['task-1'];
      store.togglePinnedTask('task-1');
      expect(store.pinnedTaskIds).not.toContain('task-1');
    });
    it('should handle multiple pinned tasks', () => {
      const store = usePreferencesStore();
      store.togglePinnedTask('task-1');
      store.togglePinnedTask('task-2');
      expect(store.pinnedTaskIds).toEqual(['task-1', 'task-2']);
    });
    it('should initialize pinnedTaskIds if null', () => {
      const store = usePreferencesStore();
      store.$patch({ pinnedTaskIds: undefined });
      store.togglePinnedTask('task-1');
      expect(store.pinnedTaskIds).toContain('task-1');
    });
  });
  describe('Actions - Map hidden quests', () => {
    it('defaults to no hidden map tasks', () => {
      const store = usePreferencesStore();
      expect(store.getMapHiddenTaskIds).toEqual([]);
    });
    it('toggles a task in and out of the hidden list', () => {
      const store = usePreferencesStore();
      store.toggleMapHiddenTask('task-1');
      expect(store.mapHiddenTaskIds).toEqual(['task-1']);
      store.toggleMapHiddenTask('task-1');
      expect(store.mapHiddenTaskIds).toEqual([]);
    });
    it('shows only one quest by hiding the rest of the map', () => {
      const store = usePreferencesStore();
      store.toggleMapHiddenTask('other-map');
      store.toggleMapHiddenTask('task-2');
      store.showOnlyMapTask('task-2', ['task-1', 'task-2', 'task-3']);
      expect([...store.mapHiddenTaskIds].sort()).toEqual(['other-map', 'task-1', 'task-3']);
    });
    it('clears hidden state for selected tasks or everything', () => {
      const store = usePreferencesStore();
      store.toggleMapHiddenTask('task-1');
      store.toggleMapHiddenTask('task-2');
      store.toggleMapHiddenTask('task-3');
      store.clearMapTaskVisibility(['task-1', 'task-2']);
      expect(store.mapHiddenTaskIds).toEqual(['task-3']);
      store.clearMapTaskVisibility();
      expect(store.mapHiddenTaskIds).toEqual([]);
    });
    it('handles a nullish persisted list', () => {
      const store = usePreferencesStore();
      store.$patch({ mapHiddenTaskIds: undefined });
      expect(store.getMapHiddenTaskIds).toEqual([]);
      store.clearMapTaskVisibility(['task-1']);
      expect(store.mapHiddenTaskIds).toEqual([]);
      store.$patch({ mapHiddenTaskIds: undefined });
      store.showOnlyMapTask('task-1', ['task-1', 'task-2']);
      expect(store.mapHiddenTaskIds).toEqual(['task-2']);
      store.$patch({ mapHiddenTaskIds: undefined });
      store.toggleMapHiddenTask('task-1');
      expect(store.mapHiddenTaskIds).toEqual(['task-1']);
    });
  });
  describe('Actions - Hidden tasks', () => {
    it('defaults to no hidden tasks', () => {
      const store = usePreferencesStore();
      expect(store.getHiddenTaskIds).toEqual([]);
    });
    it('toggles a task in and out of the hidden list without touching map visibility', () => {
      const store = usePreferencesStore();
      store.toggleHiddenTask('task-1');
      expect(store.hiddenTaskIds).toEqual(['task-1']);
      expect(store.mapHiddenTaskIds).toEqual([]);
      store.toggleHiddenTask('task-1');
      expect(store.hiddenTaskIds).toEqual([]);
    });
    it('unhides selected tasks or everything', () => {
      const store = usePreferencesStore();
      store.toggleHiddenTask('task-1');
      store.toggleHiddenTask('task-2');
      store.toggleHiddenTask('task-3');
      store.unhideTasks(['task-1', 'task-2']);
      expect(store.hiddenTaskIds).toEqual(['task-3']);
      store.unhideTasks();
      expect(store.hiddenTaskIds).toEqual([]);
    });
    it('handles a nullish or malformed persisted list', () => {
      const store = usePreferencesStore();
      store.$patch({ hiddenTaskIds: undefined });
      expect(store.getHiddenTaskIds).toEqual([]);
      store.toggleHiddenTask('task-1');
      expect(store.hiddenTaskIds).toEqual(['task-1']);
      store.$patch({ hiddenTaskIds: ['task-1', 'task-1', '', 7] as unknown as string[] });
      expect(store.getHiddenTaskIds).toEqual(['task-1']);
    });
    it('sanitizes persisted hidden task ids', () => {
      const sanitized = sanitizePersistedPreferencesState({
        hiddenTaskIds: ['task-1', 'task-1', '', null] as unknown as string[],
      });
      expect(sanitized.hiddenTaskIds).toEqual(['task-1']);
      expect(
        sanitizePersistedPreferencesState({ hiddenTaskIds: 'x' as never }).hiddenTaskIds
      ).toEqual([]);
    });
    it('sanitizes hidden task ids restored through replacePersistedState', () => {
      const store = usePreferencesStore();
      store.replacePersistedState({
        hiddenTaskIds: ['task-1', 'task-1', '', null],
      } as unknown as Parameters<typeof store.replacePersistedState>[0]);
      expect(store.hiddenTaskIds).toEqual(['task-1']);
      store.replacePersistedState({
        hiddenTaskIds: 'x',
      } as unknown as Parameters<typeof store.replacePersistedState>[0]);
      expect(store.hiddenTaskIds).toEqual([]);
    });
  });
  describe('Actions - Skills', () => {
    it('should set skill sort mode', () => {
      const store = usePreferencesStore();
      store.setSkillSortMode('ingame');
      expect(store.skillSortMode).toBe('ingame');
    });
  });
  describe('Edge Cases - Nullish State Values', () => {
    it('should handle nullish streamerMode in getter', () => {
      const store = usePreferencesStore();
      store.$patch({ streamerMode: undefined } as Partial<PreferencesState>);
      expect(store.getStreamerMode).toBe(false);
    });
    it('should handle nullish taskTeamHideAll in getter', () => {
      const store = usePreferencesStore();
      store.$patch({ taskTeamHideAll: undefined } as Partial<PreferencesState>);
      expect(store.taskTeamAllHidden).toBe(false);
    });
    it('should handle nullish itemsTeamHideAll in getter', () => {
      const store = usePreferencesStore();
      store.$patch({ itemsTeamHideAll: undefined } as Partial<PreferencesState>);
      expect(store.itemsTeamAllHidden).toBe(false);
    });
    it('should handle nullish mapTeamHideAll in getter', () => {
      const store = usePreferencesStore();
      store.$patch({ mapTeamHideAll: undefined } as Partial<PreferencesState>);
      expect(store.mapTeamAllHidden).toBe(false);
    });
    it('should handle nullish teamHide in teamIsHidden getter', () => {
      const store = usePreferencesStore();
      store.$patch({ teamHide: undefined } as Partial<PreferencesState>);
      expect(store.teamIsHidden('teammate-1')).toBe(false);
    });
    it('should handle nullish pinnedTaskIds in getter', () => {
      const store = usePreferencesStore();
      store.$patch({ pinnedTaskIds: undefined });
      expect(store.getPinnedTaskIds).toEqual([]);
    });
    it('should handle nullish map objective visibility state in getters', () => {
      const store = usePreferencesStore();
      store.$patch({
        mapShowSelfObjectives: undefined,
        mapShowPinnedObjectives: undefined,
        mapShowTeamObjectives: undefined,
      });
      expect(store.getMapShowSelfObjectives).toBe(true);
      expect(store.getMapShowPinnedObjectives).toBe(true);
      expect(store.getMapShowTeamObjectives).toBe(true);
    });
    it('should handle nullish mapMarkerColors in getter', () => {
      const store = usePreferencesStore();
      store.$patch({ mapMarkerColors: undefined });
      const colors = store.getMapMarkerColors;
      expect(colors).toEqual(MAP_MARKER_COLORS);
    });
    it('should handle invalid mapMarkerColors type in getter', () => {
      const store = usePreferencesStore();
      store.$patch({ mapMarkerColors: 'invalid' as unknown as undefined });
      const colors = store.getMapMarkerColors;
      expect(colors).toEqual(MAP_MARKER_COLORS);
    });
  });
  describe('Reactive Updates', () => {
    it('should update getter when state changes', () => {
      const store = usePreferencesStore();
      expect(store.getStreamerMode).toBe(false);
      store.streamerMode = true;
      expect(store.getStreamerMode).toBe(true);
    });
    it('should reflect team visibility changes immediately', () => {
      const store = usePreferencesStore();
      expect(store.teamIsHidden('teammate-1')).toBe(false);
      store.taskTeamHideAll = true;
      expect(store.teamIsHidden('teammate-1')).toBe(true);
    });
    it('should reflect sort direction changes based on sort mode', () => {
      const store = usePreferencesStore();
      store.taskSortMode = 'impact';
      expect(store.getTaskSortDirection).toBe('desc');
      store.taskSortMode = 'alphabetical';
      store.taskSortDirection = null;
      expect(store.getTaskSortDirection).toBe('asc');
    });
  });
  describe('preferencesDefaultState Export', () => {
    it('should export correct default state structure', () => {
      expect(preferencesDefaultState).toBeDefined();
      expect(preferencesDefaultState.streamerMode).toBe(false);
      expect(preferencesDefaultState.taskTeamHideAll).toBe(false);
      expect(preferencesDefaultState.showNonSpecialTasks).toBe(true);
      expect(preferencesDefaultState.taskCollapseDefault).toBe(false);
      expect(preferencesDefaultState.hideTaskRewards).toBe(false);
    });
    it('should have saving state in default state', () => {
      expect(preferencesDefaultState.saving).toBeDefined();
      expect(preferencesDefaultState.saving?.streamerMode).toBe(false);
    });
  });
});
