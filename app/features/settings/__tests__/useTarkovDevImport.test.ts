// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { ref, type Ref } from 'vue';
import { invalidateStartupOwnership } from '@/stores/tarkov/startupOwnership';
import { ACTIVE_SEASON, type GameMode } from '@/utils/constants';
import type { TarkovDevImportResult } from '@/utils/tarkovDevProfileParser';
const tracking = vi.hoisted(() => ({ seasonalOpen: false }));
vi.mock('@/utils/constants', async (importOriginal) => {
  const constants = await importOriginal<typeof import('@/utils/constants')>();
  return {
    ...constants,
    ACTIVE_SEASON: {
      ...constants.ACTIVE_SEASON,
      startsAt: '2026-08-03T00:00:00.000Z',
      endsAt: '2026-12-07T12:00:00.000Z',
    },
    get TRACKING_GAME_MODES() {
      return tracking.seasonalOpen
        ? constants.GAME_MODE_VALUES
        : [constants.GAME_MODES.PVP, constants.GAME_MODES.PVE];
    },
  };
});
const { importSession } = vi.hoisted(() => ({
  importSession: { userId: 'user-1', loggedIn: true },
}));
mockNuxtImport('useNuxtApp', () => () => ({ $supabase: { user: importSession } }));
const appState = new Map<string, Ref<boolean>>();
mockNuxtImport('useState', () => (key: string, init: () => boolean) => {
  const state = appState.get(key) ?? ref(init());
  appState.set(key, state);
  return state;
});
vi.mock('@/utils/userScopedStorage', () => ({
  getCurrentSupabaseUserId: () => importSession.userId,
}));
const mockFetch = vi.fn();
const mockParseTarkovDevProfile = vi.fn();
const mockSetTotalSkillLevel = vi.fn();
const { mockGetImportCooldownRemainingMs, mockRecordImportCompletion, mockUseRuntimeConfig } =
  vi.hoisted(() => ({
    mockGetImportCooldownRemainingMs: vi.fn(),
    mockRecordImportCompletion: vi.fn(),
    mockUseRuntimeConfig: vi.fn(),
  }));
mockNuxtImport('useRuntimeConfig', () => mockUseRuntimeConfig);
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }));
const mockLogger = {
  debug: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
};
const tarkovStore = {
  getCurrentGameMode: vi.fn<() => GameMode>(() => 'pvp'),
  getTarkovUid: vi.fn<() => number | null>(),
  saveProgressNow: vi.fn<() => Promise<boolean>>(),
  mergeImportedAchievements: vi.fn(),
  setDisplayName: vi.fn(),
  setGameEdition: vi.fn(),
  setLevel: vi.fn(),
  setPMCFaction: vi.fn(),
  setPrestigeLevel: vi.fn(),
  syncPvpPrestigeLevel: vi.fn(),
  setTarkovUid: vi.fn(),
  switchGameMode: vi.fn(),
  prestigeMode: vi.fn<(mode: GameMode, targetPrestige?: number) => Promise<void>>(),
  $state: {
    pvp: { prestigeLevel: 2 },
    pve: { prestigeLevel: 2 },
    seasonal: { prestigeLevel: 0 },
  },
};
const metadataStore = {
  fetchBootstrapData: vi.fn(),
  playerLevels: [
    { exp: 0, level: 1 },
    { exp: 1000, level: 5 },
    { exp: 2500, level: 12 },
  ],
};
vi.mock('@/composables/useSkillCalculation', () => ({
  useSkillCalculation: () => ({
    setTotalSkillLevel: mockSetTotalSkillLevel,
  }),
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => metadataStore,
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => tarkovStore,
}));
vi.mock('@/utils/logger', () => ({
  logger: mockLogger,
}));
vi.mock('@/utils/tarkovDevProfileParser', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/tarkovDevProfileParser')>()),
  getImportCooldownRemainingMs: mockGetImportCooldownRemainingMs,
  recordImportCompletion: mockRecordImportCompletion,
  parseTarkovDevProfile: mockParseTarkovDevProfile,
}));
const importPicks = vi.fn();
vi.mock('@/features/seasonal-modifiers/useSeasonPicksImport', () => ({
  useSeasonPicksImport: () => ({
    outcome: ref(null),
    replacing: ref(false),
    importPicks,
    replaceBuild: vi.fn(),
    fail: vi.fn(),
    reset: vi.fn(),
  }),
}));
const modifierPick = 'a'.repeat(24);
const createImportData = (
  overrides: Partial<TarkovDevImportResult> = {}
): TarkovDevImportResult => ({
  displayName: 'TestPlayer',
  gameEditionGuess: 4,
  pmcFaction: 'USEC',
  prestigeLevel: 2,
  skills: {
    Endurance: 10,
    Strength: 15,
  },
  tarkovUid: 1234567,
  totalXP: 3000,
  updatedAt: null,
  ...overrides,
});
const SEASON_START = Date.parse(ACTIVE_SEASON.startsAt!);
const IN_SEASON = SEASON_START + 86_400_000;
const createFile = (text: string): File =>
  ({
    text: vi.fn().mockResolvedValue(text),
  }) as unknown as File;
const loadComposable = async () => {
  const module = await import('@/features/settings/useTarkovDevImport');
  return module.useTarkovDevImport();
};
describe('useTarkovDevImport', () => {
  it.each(['account-switch', 'same-account-reset', 'logout-before-auth-watcher'])(
    'does not finish or restore modes after %s',
    async (transition) => {
      mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
      let resolve!: (saved: boolean) => void;
      tarkovStore.saveProgressNow.mockImplementation(
        () =>
          new Promise<boolean>((done) => {
            resolve = done;
          })
      );
      const composable = await loadComposable();
      await composable.parseFile(createFile('{}'));
      const pending = composable.confirmImport('pve');
      await Promise.resolve();
      if (transition === 'account-switch') importSession.userId = 'user-2';
      else if (transition === 'same-account-reset') invalidateStartupOwnership();
      else importSession.loggedIn = false;
      resolve(true);
      await pending;
      expect(composable.importState.value).toBe('idle');
      expect(tarkovStore.switchGameMode).toHaveBeenCalledTimes(1);
      expect(mockRecordImportCompletion).not.toHaveBeenCalled();
    }
  );
  it.each(['cancel', 'new-preview'])(
    'ignores a pending save completion after %s',
    async (action) => {
      mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
      let resolve!: (saved: boolean) => void;
      tarkovStore.saveProgressNow.mockImplementation(
        () =>
          new Promise<boolean>((done) => {
            resolve = done;
          })
      );
      const composable = await loadComposable();
      await composable.parseFile(createFile('{}'));
      const pending = composable.confirmImport('pvp');
      if (action === 'cancel') composable.reset();
      else await composable.parseFile(createFile('{}'));
      resolve(true);
      await pending;
      expect(composable.importState.value).toBe(action === 'cancel' ? 'idle' : 'preview');
    }
  );
  it('only confirms a preview once while its save is pending', async () => {
    mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
    let resolve!: (saved: boolean) => void;
    tarkovStore.saveProgressNow.mockImplementation(
      () =>
        new Promise<boolean>((done) => {
          resolve = done;
        })
    );
    const composable = await loadComposable();
    await composable.parseFile(createFile('{}'));
    const pending = composable.confirmImport('pvp');
    const duplicate = composable.confirmImport('pvp');
    expect(tarkovStore.saveProgressNow).toHaveBeenCalledTimes(1);
    resolve(true);
    await Promise.all([pending, duplicate]);
  });
  beforeEach(() => {
    appState.clear();
    importSession.userId = 'user-1';
    importSession.loggedIn = true;
    vi.resetAllMocks();
    vi.stubGlobal('$fetch', mockFetch);
    tarkovStore.getCurrentGameMode.mockReturnValue('pvp');
    tarkovStore.switchGameMode.mockImplementation(async (mode: GameMode) => {
      tarkovStore.getCurrentGameMode.mockReturnValue(mode);
    });
    let linkedUid: number | null = null;
    tarkovStore.setTarkovUid.mockImplementation((uid: number | null) => {
      linkedUid = uid;
    });
    tarkovStore.getTarkovUid.mockImplementation(() => linkedUid);
    tarkovStore.saveProgressNow.mockResolvedValue(true);
    mockGetImportCooldownRemainingMs.mockReturnValue(0);
    mockUseRuntimeConfig.mockReturnValue({
      public: { tarkovDevImportCooldownMinutes: 60 },
    });
    metadataStore.playerLevels = [
      { exp: 0, level: 1 },
      { exp: 1000, level: 5 },
      { exp: 2500, level: 12 },
    ];
    // Matches createImportData's prestige so ordinary imports carry no prestige mismatch.
    tarkovStore.$state.pvp.prestigeLevel = 2;
    tarkovStore.$state.pve.prestigeLevel = 2;
    // Like the real store, a committed archive moves the tracker to the target level.
    tarkovStore.prestigeMode.mockImplementation(async (mode: GameMode, target?: number) => {
      if (target !== undefined) tarkovStore.$state[mode].prestigeLevel = target;
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it.each(['1e309', '-1e309', '-1', 'null', '2.5', '"3"', '2'])(
    'writes nothing for a profile file unless its prestige %s is usable',
    async (prestigeLevel) => {
      const actual = await vi.importActual<typeof import('@/utils/tarkovDevProfileParser')>(
        '@/utils/tarkovDevProfileParser'
      );
      mockParseTarkovDevProfile.mockImplementation(actual.parseTarkovDevProfile);
      const composable = await loadComposable();
      await composable.parseFile(
        createFile(
          `{"aid":1234567,"info":{"nickname":"TestPlayer","side":"Usec","experience":3000,` +
            `"prestigeLevel":${prestigeLevel}},"skills":{"Common":[]}}`
        )
      );
      await composable.confirmImport('pvp');
      const usable = prestigeLevel === '2';
      expect(composable.importState.value).toBe(usable ? 'success' : 'error');
      const calls = usable ? 1 : 0;
      expect(tarkovStore.setTarkovUid).toHaveBeenCalledTimes(calls);
      expect(tarkovStore.setPrestigeLevel).toHaveBeenCalledTimes(calls);
      expect(tarkovStore.mergeImportedAchievements).toHaveBeenCalledTimes(calls);
      expect(tarkovStore.saveProgressNow).toHaveBeenCalledTimes(calls);
      expect(tarkovStore.prestigeMode).not.toHaveBeenCalled();
    }
  );
  describe('prestige mismatch', () => {
    it('refuses to import a higher in-game prestige until the user chooses', async () => {
      tarkovStore.$state.pvp.prestigeLevel = 0;
      mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
      const composable = await loadComposable();
      await composable.parseFile(createFile('{}'));
      expect(composable.prestigeMismatchFor('pvp', createImportData())).toEqual({
        importedLevel: 2,
        trackerLevel: 0,
      });
      await composable.confirmImport('pvp');
      expect(tarkovStore.setPrestigeLevel).not.toHaveBeenCalled();
      expect(tarkovStore.prestigeMode).not.toHaveBeenCalled();
      expect(composable.importState.value).toBe('preview');
    });
    it('archives the previous run before applying the profile when chosen', async () => {
      tarkovStore.$state.pvp.prestigeLevel = 0;
      mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
      const composable = await loadComposable();
      await composable.parseFile(createFile('{}'));
      composable.setPrestigeChoice('pvp', 'archive');
      await composable.confirmImport('pvp');
      expect(tarkovStore.prestigeMode).toHaveBeenCalledExactlyOnceWith('pvp', 2);
      expect(tarkovStore.prestigeMode.mock.invocationCallOrder[0]).toBeLessThan(
        tarkovStore.setPrestigeLevel.mock.invocationCallOrder[0]!
      );
      expect(composable.importState.value).toBe('success');
    });
    it('only updates the number when the user says the tracker is already reset', async () => {
      tarkovStore.$state.pvp.prestigeLevel = 0;
      mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
      const composable = await loadComposable();
      await composable.parseFile(createFile('{}'));
      composable.setPrestigeChoice('pvp', 'level_only');
      await composable.confirmImport('pvp');
      expect(tarkovStore.prestigeMode).not.toHaveBeenCalled();
      expect(tarkovStore.setPrestigeLevel).toHaveBeenCalledWith(2);
    });
    it('does not accept an archive choice from a signed-out session', async () => {
      importSession.loggedIn = false;
      importSession.userId = null as unknown as string;
      tarkovStore.$state.pvp.prestigeLevel = 0;
      mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
      const composable = await loadComposable();
      await composable.parseFile(createFile('{}'));
      composable.setPrestigeChoice('pvp', 'archive');
      await composable.confirmImport('pvp');
      expect(tarkovStore.prestigeMode).not.toHaveBeenCalled();
      expect(tarkovStore.setPrestigeLevel).not.toHaveBeenCalled();
    });
    it('blocks a multi-mode batch until every mismatched mode is answered', async () => {
      tarkovStore.$state.pve.prestigeLevel = 1;
      mockFetch.mockResolvedValue({
        tarkovUid: 1234567,
        profiles: {
          pvp: { status: 'ok', profile: { mode: 'pvp' } },
          pve: { status: 'ok', profile: { mode: 'pve' } },
        },
      });
      mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
      const composable = await loadComposable();
      await composable.parseProfileModes('https://tarkov.dev/players/regular/1234567', [
        'pvp',
        'pve',
      ]);
      await expect(composable.confirmMultiImport(['pvp', 'pve'])).resolves.toEqual([]);
      expect(tarkovStore.setPrestigeLevel).not.toHaveBeenCalled();
      composable.setPrestigeChoice('pve', 'archive');
      await expect(composable.confirmMultiImport(['pvp', 'pve'])).resolves.toEqual(['pvp', 'pve']);
      expect(tarkovStore.prestigeMode).toHaveBeenCalledExactlyOnceWith('pve', 2);
    });
    it('says the run is already archived when the import fails afterwards', async () => {
      tarkovStore.$state.pvp.prestigeLevel = 0;
      tarkovStore.prestigeMode.mockImplementation(async () => {
        tarkovStore.$state.pvp.prestigeLevel = 2;
      });
      tarkovStore.setTarkovUid.mockImplementationOnce(() => {
        throw new Error('apply failed');
      });
      mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
      const composable = await loadComposable();
      await composable.parseFile(createFile('{}'));
      composable.setPrestigeChoice('pvp', 'archive');
      await composable.confirmImport('pvp');
      expect(composable.importState.value).toBe('error');
      expect(composable.importErrorCode.value).toBe('archived_import_failed');
      expect(composable.prestigeMismatchFor('pvp', createImportData())).toBeNull();
    });
    it('says the run is already archived when the save fails afterwards', async () => {
      tarkovStore.$state.pvp.prestigeLevel = 0;
      tarkovStore.prestigeMode.mockImplementation(async () => {
        tarkovStore.$state.pvp.prestigeLevel = 2;
      });
      tarkovStore.saveProgressNow.mockResolvedValueOnce(false);
      mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
      const composable = await loadComposable();
      await composable.parseFile(createFile('{}'));
      composable.setPrestigeChoice('pvp', 'archive');
      await composable.confirmImport('pvp');
      expect(composable.importErrorCode.value).toBe('archived_import_failed');
    });
    it('does not blame a later mode failure on an earlier committed archive', async () => {
      tarkovStore.$state.pvp.prestigeLevel = 0;
      tarkovStore.prestigeMode.mockImplementation(async (mode: GameMode) => {
        tarkovStore.$state[mode].prestigeLevel = 2;
      });
      // PvP archives and saves; PvE, which needs no archive, then fails to save.
      tarkovStore.saveProgressNow.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      mockFetch.mockResolvedValue({
        tarkovUid: 1234567,
        profiles: {
          pvp: { status: 'ok', profile: { mode: 'pvp' } },
          pve: { status: 'ok', profile: { mode: 'pve' } },
        },
      });
      mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
      const composable = await loadComposable();
      await composable.parseProfileModes('https://tarkov.dev/players/regular/1234567', [
        'pvp',
        'pve',
      ]);
      composable.setPrestigeChoice('pvp', 'archive');
      await expect(composable.confirmMultiImport(['pvp', 'pve'])).resolves.toEqual(['pvp']);
      expect(tarkovStore.prestigeMode).toHaveBeenCalledExactlyOnceWith('pvp', 2);
      expect(composable.importErrorCode.value).toBe('save_failed');
    });
    it('still reports the archive when the archived mode fails later in a batch', async () => {
      tarkovStore.$state.pve.prestigeLevel = 0;
      tarkovStore.prestigeMode.mockImplementation(async (mode: GameMode) => {
        tarkovStore.$state[mode].prestigeLevel = 2;
      });
      // PvP saves first; PvE archives, then fails to save.
      tarkovStore.saveProgressNow.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      mockFetch.mockResolvedValue({
        tarkovUid: 1234567,
        profiles: {
          pvp: { status: 'ok', profile: { mode: 'pvp' } },
          pve: { status: 'ok', profile: { mode: 'pve' } },
        },
      });
      mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
      const composable = await loadComposable();
      await composable.parseProfileModes('https://tarkov.dev/players/regular/1234567', [
        'pvp',
        'pve',
      ]);
      composable.setPrestigeChoice('pve', 'archive');
      await expect(composable.confirmMultiImport(['pvp', 'pve'])).resolves.toEqual(['pvp']);
      expect(composable.importErrorCode.value).toBe('archived_import_failed');
    });
    it('stops after the archive when another device changes the level during it', async () => {
      tarkovStore.$state.pvp.prestigeLevel = 0;
      tarkovStore.prestigeMode.mockImplementation(async () => {
        tarkovStore.$state.pvp.prestigeLevel = 3;
      });
      mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
      const composable = await loadComposable();
      await composable.parseFile(createFile('{}'));
      composable.setPrestigeChoice('pvp', 'archive');
      await composable.confirmImport('pvp');
      expect(tarkovStore.prestigeMode).toHaveBeenCalledExactlyOnceWith('pvp', 2);
      expect(tarkovStore.setPrestigeLevel).not.toHaveBeenCalled();
      expect(composable.importState.value).toBe('error');
      expect(composable.importErrorCode.value).toBe('archived_import_failed');
    });
    it('keeps the generic failure when nothing was archived', async () => {
      tarkovStore.setTarkovUid.mockImplementationOnce(() => {
        throw new Error('apply failed');
      });
      mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
      const composable = await loadComposable();
      await composable.parseFile(createFile('{}'));
      await composable.confirmImport('pvp');
      expect(composable.importState.value).toBe('error');
      expect(composable.importErrorCode.value).toBeNull();
    });
    it('stops before applying when the tracker level drops during the mode switch', async () => {
      mockFetch.mockResolvedValue({
        tarkovUid: 1234567,
        profiles: { pve: { status: 'ok', profile: { mode: 'pve' } } },
      });
      mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
      tarkovStore.switchGameMode.mockImplementation(async (mode: GameMode) => {
        tarkovStore.getCurrentGameMode.mockReturnValue(mode);
        tarkovStore.$state.pve.prestigeLevel = 1;
      });
      const composable = await loadComposable();
      await composable.parseProfileModes('https://tarkov.dev/players/pve/1234567', ['pve']);
      await expect(composable.confirmMultiImport(['pve'])).resolves.toEqual([]);
      expect(tarkovStore.setPrestigeLevel).not.toHaveBeenCalled();
      expect(composable.importState.value).toBe('error');
      expect(composable.importErrorCode.value).toBe('prestige_changed');
      expect(composable.isImporting.value).toBe(false);
    });
    it.each([
      { change: 'drops below', level: 1 },
      { change: 'rises above', level: 3 },
    ])(
      'stops a single import when the tracker level $change the profile during the switch',
      async ({ level }) => {
        mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
        tarkovStore.switchGameMode.mockImplementation(async (mode: GameMode) => {
          tarkovStore.getCurrentGameMode.mockReturnValue(mode);
          tarkovStore.$state.pve.prestigeLevel = level;
        });
        const composable = await loadComposable();
        await composable.parseFile(createFile('{}'));
        await composable.confirmImport('pve');
        expect(tarkovStore.setPrestigeLevel).not.toHaveBeenCalled();
        expect(tarkovStore.prestigeMode).not.toHaveBeenCalled();
        expect(composable.importState.value).toBe('error');
        expect(composable.importErrorCode.value).toBe('prestige_changed');
        expect(composable.isImporting.value).toBe(false);
      }
    );
    it('does not ask about Seasonal or a lower in-game prestige', async () => {
      const composable = await loadComposable();
      expect(composable.prestigeMismatchFor('seasonal', createImportData())).toBeNull();
      tarkovStore.$state.pvp.prestigeLevel = 4;
      expect(composable.prestigeMismatchFor('pvp', createImportData())).toBeNull();
    });
  });
  it('sets preview state when file parses successfully', async () => {
    const parsedData = createImportData();
    mockParseTarkovDevProfile.mockReturnValue({
      data: parsedData,
      ok: true,
    });
    const composable = await loadComposable();
    await composable.parseFile(createFile('{"aid":123}'));
    expect(mockParseTarkovDevProfile).toHaveBeenCalledWith({ aid: 123 });
    expect(composable.importState.value).toBe('preview');
    expect(composable.previewData.value).toEqual(parsedData);
    expect(composable.importError.value).toBeNull();
  });
  it('sets error state when parser returns validation error', async () => {
    mockParseTarkovDevProfile.mockReturnValue({
      error: 'Invalid tarkov.dev profile format',
      ok: false,
    });
    const composable = await loadComposable();
    await composable.parseFile(createFile('{"foo":"bar"}'));
    expect(composable.importState.value).toBe('error');
    expect(composable.previewData.value).toBeNull();
    expect(composable.importError.value).toBe('Invalid tarkov.dev profile format');
  });
  it('sets error state when JSON parsing throws', async () => {
    const composable = await loadComposable();
    await composable.parseFile(createFile('{invalid-json'));
    expect(composable.importState.value).toBe('error');
    expect(composable.importError.value).toBe('Failed to read or parse JSON file');
    expect(mockLogger.error).toHaveBeenCalledWith(
      '[TarkovDevImport] Parse error:',
      expect.any(Error)
    );
  });
  it('fetches and previews a tarkov.dev profile url', async () => {
    const parsedData = createImportData({ tarkovUid: 8560316 });
    mockFetch.mockResolvedValue({ aid: 8560316 });
    mockParseTarkovDevProfile.mockReturnValue({
      data: parsedData,
      ok: true,
    });
    const composable = await loadComposable();
    const source = await composable.parseProfileUrl('https://tarkov.dev/players/regular/8560316');
    expect(mockFetch).toHaveBeenCalledWith('/api/tarkov-dev/profile', {
      query: { url: 'https://players.tarkov.dev/profile/8560316.json' },
      retry: 0,
    });
    expect(mockParseTarkovDevProfile).toHaveBeenCalledWith({ aid: 8560316 });
    expect(source).toEqual({
      mode: 'pvp',
      profileJsonUrl: 'https://players.tarkov.dev/profile/8560316.json',
      tarkovUid: 8560316,
    });
    expect(composable.importState.value).toBe('preview');
    expect(composable.previewData.value).toEqual(parsedData);
    expect(composable.importError.value).toBeNull();
  });
  it('returns the pve public json source for a tarkov.dev pve profile url', async () => {
    mockFetch.mockResolvedValue({ aid: 8560316 });
    mockParseTarkovDevProfile.mockReturnValue({
      data: createImportData({ tarkovUid: 8560316 }),
      ok: true,
    });
    const composable = await loadComposable();
    const source = await composable.parseProfileUrl('https://tarkov.dev/players/pve/8560316');
    expect(mockFetch).toHaveBeenCalledWith('/api/tarkov-dev/profile', {
      query: { url: 'https://players.tarkov.dev/pve/8560316.json' },
      retry: 0,
    });
    expect(source).toEqual({
      mode: 'pve',
      profileJsonUrl: 'https://players.tarkov.dev/pve/8560316.json',
      tarkovUid: 8560316,
    });
  });
  it('rejects invalid tarkov.dev profile urls before fetching', async () => {
    const composable = await loadComposable();
    const source = await composable.parseProfileUrl('https://example.com/players/regular/8560316');
    expect(source).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
    expect(composable.importState.value).toBe('error');
    expect(composable.previewData.value).toBeNull();
    expect(composable.importError.value).toBe(
      'Paste a Tarkov.dev player profile URL like https://tarkov.dev/players/regular/8560316.'
    );
  });
  it('sets error state when profile url fetching fails', async () => {
    mockFetch.mockRejectedValue(new Error('not found'));
    const composable = await loadComposable();
    const source = await composable.parseProfileUrl('https://tarkov.dev/players/regular/8560316');
    expect(source).toBeNull();
    expect(composable.importState.value).toBe('error');
    expect(composable.importError.value).toBe(
      'Unable to fetch Tarkov.dev profile. Open the profile on Tarkov.dev, then try again.'
    );
    expect(composable.importErrorCode.value).toBe('fetch_failed');
    expect(mockLogger.error).toHaveBeenCalledWith(
      '[TarkovDevImport] Profile URL fetch error:',
      expect.any(Error)
    );
  });
  it('sends the Turnstile token header when a token is provided', async () => {
    mockFetch.mockResolvedValue({ aid: 8560316 });
    mockParseTarkovDevProfile.mockReturnValue({
      data: createImportData({ tarkovUid: 8560316 }),
      ok: true,
    });
    const composable = await loadComposable();
    await composable.parseProfileUrl('https://tarkov.dev/players/regular/8560316', {
      turnstileToken: 'turnstile-token',
    });
    expect(mockFetch).toHaveBeenCalledWith('/api/tarkov-dev/profile', {
      headers: { 'x-turnstile-token': 'turnstile-token' },
      query: { url: 'https://players.tarkov.dev/profile/8560316.json' },
      retry: 0,
    });
  });
  it('blocks re-imports while the client cooldown is active', async () => {
    mockGetImportCooldownRemainingMs.mockReturnValue(30 * 60_000);
    const composable = await loadComposable();
    const source = await composable.parseProfileUrl('https://tarkov.dev/players/regular/8560316');
    expect(source).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
    expect(composable.importErrorCode.value).toBe('cooldown_active');
    expect(composable.importErrorMeta.value).toEqual({ minutes: 30 });
  });
  it('maps upstream 404 responses to the profile_not_generated code', async () => {
    mockFetch.mockRejectedValue(
      Object.assign(new Error('not found'), {
        data: { data: { code: 'profile_not_generated' } },
        statusCode: 404,
      })
    );
    const composable = await loadComposable();
    await composable.parseProfileUrl('https://tarkov.dev/players/regular/8560316');
    expect(composable.importErrorCode.value).toBe('profile_not_generated');
  });
  it('maps rate limit responses to a minutes hint', async () => {
    mockFetch.mockRejectedValue(
      Object.assign(new Error('too many requests'), {
        data: { data: { code: 'rate_limited', retryAfterSeconds: 3600 } },
        statusCode: 429,
      })
    );
    const composable = await loadComposable();
    await composable.parseProfileUrl('https://tarkov.dev/players/regular/8560316');
    expect(composable.importErrorCode.value).toBe('rate_limited');
    expect(composable.importErrorMeta.value).toEqual({ minutes: 60 });
  });
  it('requests a fresh copy after a stale-profile rejection', async () => {
    mockFetch.mockRejectedValueOnce(
      Object.assign(new Error('stale'), {
        data: { data: { ageDays: 12, code: 'profile_stale' } },
        statusCode: 422,
      })
    );
    const composable = await loadComposable();
    await composable.parseProfileUrl('https://tarkov.dev/players/regular/8560316');
    expect(composable.importErrorCode.value).toBe('profile_stale');
    expect(composable.importErrorMeta.value).toEqual({ days: 12 });
    mockFetch.mockResolvedValueOnce({ aid: 8560316 });
    mockParseTarkovDevProfile.mockReturnValue({
      data: createImportData({ tarkovUid: 8560316 }),
      ok: true,
    });
    await composable.parseProfileUrl('https://tarkov.dev/players/regular/8560316');
    expect(mockFetch).toHaveBeenLastCalledWith('/api/tarkov-dev/profile', {
      query: { fresh: '1', url: 'https://players.tarkov.dev/profile/8560316.json' },
      retry: 0,
    });
  });
  it('clears a pending stale retry when the import flow is reset', async () => {
    mockFetch.mockRejectedValueOnce(
      Object.assign(new Error('stale'), {
        data: { data: { ageDays: 12, code: 'profile_stale' } },
        statusCode: 422,
      })
    );
    const composable = await loadComposable();
    await composable.parseProfileUrl('https://tarkov.dev/players/regular/8560316');
    composable.reset();
    mockFetch.mockResolvedValueOnce({ aid: 8560316 });
    mockParseTarkovDevProfile.mockReturnValue({
      data: createImportData({ tarkovUid: 8560316 }),
      ok: true,
    });
    await composable.parseProfileUrl('https://tarkov.dev/players/regular/8560316');
    expect(mockFetch).toHaveBeenLastCalledWith('/api/tarkov-dev/profile', {
      query: { url: 'https://players.tarkov.dev/profile/8560316.json' },
      retry: 0,
    });
  });
  it('records the client cooldown after confirming a url import', async () => {
    mockFetch.mockResolvedValue({ aid: 8560316 });
    mockParseTarkovDevProfile.mockReturnValue({
      data: createImportData({ tarkovUid: 8560316 }),
      ok: true,
    });
    const composable = await loadComposable();
    await composable.parseProfileUrl('https://tarkov.dev/players/pve/8560316');
    await composable.confirmImport('pve');
    expect(mockRecordImportCompletion).toHaveBeenCalledWith(8560316, 'pve', 60 * 60_000);
  });
  it.each([true, false])('handles Seasonal profiles when tracking is open: %s', async (open) => {
    tracking.seasonalOpen = open;
    onTestFinished(() => {
      tracking.seasonalOpen = false;
    });
    mockFetch.mockResolvedValue({ aid: 8560316 });
    mockParseTarkovDevProfile.mockReturnValue({
      data: createImportData({ tarkovUid: 8560316, updatedAt: IN_SEASON }),
      ok: true,
    });
    const composable = await loadComposable();
    await composable.parseProfileUrl('https://tarkov.dev/players/pvp-season/8560316');
    await composable.confirmImport('seasonal');
    if (!open) {
      expect(tarkovStore.switchGameMode).not.toHaveBeenCalled();
      expect(tarkovStore.setTarkovUid).not.toHaveBeenCalled();
      expect(mockRecordImportCompletion).not.toHaveBeenCalled();
      return;
    }
    expect(mockFetch).toHaveBeenCalledWith('/api/tarkov-dev/profile', {
      query: { url: 'https://players.tarkov.dev/pvp-season/8560316.json' },
      retry: 0,
    });
    expect(tarkovStore.switchGameMode).toHaveBeenNthCalledWith(1, 'seasonal');
    expect(tarkovStore.setTarkovUid).toHaveBeenCalledWith(8560316);
    expect(mockRecordImportCompletion).toHaveBeenCalledWith(8560316, 'seasonal', 60 * 60_000);
    expect(tarkovStore.switchGameMode).toHaveBeenNthCalledWith(2, 'pvp');
    expect(composable.importState.value).toBe('success');
  });
  describe('Seasonal profiles without proof they are from the active season', () => {
    const url = 'https://tarkov.dev/players/pvp-season/8560316';
    const expectNothingApplied = () => {
      expect(tarkovStore.switchGameMode).not.toHaveBeenCalled();
      expect(tarkovStore.setTarkovUid).not.toHaveBeenCalled();
      expect(tarkovStore.setPMCFaction).not.toHaveBeenCalled();
      expect(tarkovStore.mergeImportedAchievements).not.toHaveBeenCalled();
      expect(tarkovStore.saveProgressNow).not.toHaveBeenCalled();
      expect(mockRecordImportCompletion).not.toHaveBeenCalled();
    };
    const parsedAt = (updatedAt: number | null) =>
      mockParseTarkovDevProfile.mockReturnValue({
        data: createImportData({ tarkovUid: 8560316, updatedAt }),
        ok: true,
      });
    beforeEach(() => {
      tracking.seasonalOpen = true;
      mockFetch.mockResolvedValue({ aid: 8560316 });
    });
    afterEach(() => {
      tracking.seasonalOpen = false;
    });
    it('imports modifiers only after the Seasonal progress is saved', async () => {
      mockParseTarkovDevProfile.mockReturnValue({
        data: createImportData({ seasonalModifierIds: [modifierPick], updatedAt: IN_SEASON }),
        ok: true,
      });
      const composable = await loadComposable();
      await composable.parseProfileUrl(url);
      tarkovStore.saveProgressNow.mockResolvedValueOnce(false);
      await composable.confirmImport('seasonal');
      expect(importPicks).not.toHaveBeenCalled();
      await composable.parseProfileUrl(url);
      await composable.confirmImport('seasonal');
      expect(composable.importState.value).toBe('success');
      expect(importPicks).toHaveBeenCalledWith(
        { season: ACTIVE_SEASON.number, ids: [modifierPick] },
        expect.any(Function)
      );
    });
    it('imports only the modifiers from a profile of another season', async () => {
      mockParseTarkovDevProfile.mockReturnValue({
        data: createImportData({ tarkovUid: 8560316, updatedAt: SEASON_START - 1 }),
        ok: true,
      });
      const composable = await loadComposable();
      const { seasonModifiers } = composable;
      expect(seasonModifiers.otherSeasonSource.value).toBeNull();
      await composable.parseProfileUrl(url);
      expect(composable.importErrorCode.value).toBe('profile_other_season');
      expect(seasonModifiers.otherSeasonSource.value?.tarkovUid).toBe(8560316);
      const seasonOneRule = '69c41a86383fc5c9ad03f3d5';
      mockParseTarkovDevProfile.mockReturnValue({
        data: createImportData({
          seasonalModifierIds: [seasonOneRule, modifierPick],
          updatedAt: SEASON_START - 1,
        }),
        ok: true,
      });
      await seasonModifiers.importOtherSeason('token');
      expect(mockFetch.mock.lastCall?.[1]).toMatchObject({
        query: { allowStale: '1' },
        headers: { 'x-turnstile-token': 'token' },
      });
      expect(importPicks).toHaveBeenCalledWith(
        { season: 1, ids: [modifierPick] },
        expect.any(Function)
      );
      expectNothingApplied();
      composable.reset();
      expect(seasonModifiers.otherSeasonSource.value).toBeNull();
    });
    const outside: [string, number | null][] = [
      ['captured before the season', SEASON_START - 1],
      ['without a capture time', null],
      ['captured after the season', Date.parse(ACTIVE_SEASON.endsAt!)],
    ];
    it.each(outside)('refuses a file %s', async (_label, updatedAt) => {
      parsedAt(updatedAt);
      const composable = await loadComposable();
      await composable.parseFile(createFile('{}'));
      expect(composable.importState.value).toBe('preview');
      await composable.confirmImport('seasonal');
      expect(composable.importErrorCode.value).toBe('profile_other_season');
      expectNothingApplied();
    });
    it.each(outside)('refuses a URL profile %s even with allowStale', async (_label, updatedAt) => {
      parsedAt(updatedAt);
      const composable = await loadComposable();
      expect(await composable.parseProfileUrl(url, { allowStale: true })).toBeNull();
      expect(composable.importErrorCode.value).toBe('profile_other_season');
      await composable.confirmImport('seasonal');
      expectNothingApplied();
    });
    it.each(outside)(
      'leaves a profile %s out of a multi-mode import',
      async (_label, updatedAt) => {
        parsedAt(updatedAt);
        mockFetch.mockResolvedValue({
          tarkovUid: 8560316,
          profiles: { pvp: { status: 'ok', profile: {} }, seasonal: { status: 'ok', profile: {} } },
        });
        const composable = await loadComposable();
        const preview = await composable.parseProfileModes(url, ['pvp', 'seasonal'], {
          allowStale: true,
        });
        expect(preview?.modes).toMatchObject({
          pvp: { status: 'ok' },
          seasonal: { status: 'other_season' },
        });
        mockFetch.mockResolvedValue({ aid: 8560316 });
        expect(await composable.refetchPreviewMode('seasonal', { allowStale: true })).toBe(false);
        expect(composable.multiPreview.value?.modes.seasonal?.status).toBe('other_season');
        expect(await composable.confirmMultiImport(['pvp', 'seasonal'])).toEqual(['pvp']);
        expect(tarkovStore.switchGameMode).not.toHaveBeenCalledWith('seasonal');
      }
    );
    describe('when the server reports the snapshot as stale', () => {
      const pvpUrl = 'https://tarkov.dev/players/regular/8560316';
      const staleError = (updatedAt?: number) =>
        Object.assign(new Error('stale'), {
          data: { data: { ageDays: 140, code: 'profile_stale', updatedAt } },
          statusCode: 422,
        });
      const staleEntry = (updatedAt: number) => ({
        status: 'stale',
        ageDays: 140,
        maxUpdatedAgeDays: 7,
        updatedAt,
      });
      it.each([
        ['from another season', SEASON_START - 1],
        ['without a capture time', undefined],
      ])('offers a fresh retry but no override for a URL %s', async (_label, updatedAt) => {
        mockFetch.mockRejectedValue(staleError(updatedAt));
        const composable = await loadComposable();
        expect(await composable.parseProfileUrl(url)).toBeNull();
        expect(composable.importErrorCode.value).toBe('profile_other_season');
        expect(composable.importErrorMeta.value).toBeNull();
        expect(mockFetch).toHaveBeenCalledTimes(1);
        await composable.parseProfileUrl(url);
        expect(mockFetch).toHaveBeenCalledTimes(2);
        expect(mockFetch.mock.lastCall?.[1].query).toEqual({
          fresh: '1',
          url: 'https://players.tarkov.dev/pvp-season/8560316.json',
        });
      });
      it('keeps asking for a fresh copy after a retry fails for another reason', async () => {
        mockFetch.mockRejectedValueOnce(staleError(SEASON_START - 1));
        mockFetch.mockRejectedValue(Object.assign(new Error('busy'), { statusCode: 503 }));
        const composable = await loadComposable();
        for (let attempt = 0; attempt < 3; attempt += 1) await composable.parseProfileUrl(url);
        expect(composable.importErrorCode.value).toBe('fetch_failed');
        expect(mockFetch.mock.calls.map(([, options]) => options.query.fresh)).toEqual([
          undefined,
          '1',
          '1',
        ]);
      });
      it('asks for a fresh copy after a current response from another season', async () => {
        parsedAt(SEASON_START - 1);
        const composable = await loadComposable();
        await composable.parseProfileUrl(url);
        await composable.parseProfileUrl(url);
        expect(mockFetch.mock.calls.map(([, options]) => options.query.fresh)).toEqual([
          undefined,
          '1',
        ]);
      });
      it.each([
        ['Seasonal from the active season', url, IN_SEASON],
        ['PvP from any time', pvpUrl, SEASON_START - 1],
        ['PvE from any time', 'https://tarkov.dev/players/pve/8560316', SEASON_START - 1],
      ])('keeps the stale override for %s', async (_label, staleUrl, updatedAt) => {
        mockFetch.mockRejectedValueOnce(staleError(updatedAt));
        const composable = await loadComposable();
        await composable.parseProfileUrl(staleUrl);
        expect(composable.importErrorCode.value).toBe('profile_stale');
        expect(composable.importErrorMeta.value).toEqual({ days: 140 });
        parsedAt(updatedAt);
        expect(await composable.parseProfileUrl(staleUrl, { allowStale: true })).not.toBeNull();
        expect(composable.importState.value).toBe('preview');
      });
      it.each([
        ['ready', { status: 'ok', profile: {} }, 'ok'],
        ['stale', staleEntry(SEASON_START - 1), 'stale'],
        ['missing', { status: 'not_found' }, 'not_found'],
      ])(
        'separates seasons in one request beside a %s PvP profile',
        async (_label, pvp, status) => {
          parsedAt(IN_SEASON);
          mockFetch.mockResolvedValue({
            tarkovUid: 8560316,
            profiles: { pvp, seasonal: staleEntry(SEASON_START - 1) },
          });
          const composable = await loadComposable();
          const preview = await composable.parseProfileModes(pvpUrl, ['pvp', 'seasonal']);
          expect(composable.importState.value).toBe('preview');
          expect(preview?.modes).toMatchObject({
            pvp: { status },
            seasonal: { status: 'other_season' },
          });
          expect(mockFetch).toHaveBeenCalledTimes(1);
        }
      );
      it('keeps the override for a stale Seasonal profile from the active season', async () => {
        mockFetch.mockResolvedValue({
          tarkovUid: 8560316,
          profiles: { pvp: { status: 'not_found' }, seasonal: staleEntry(IN_SEASON) },
        });
        const composable = await loadComposable();
        const preview = await composable.parseProfileModes(pvpUrl, ['pvp', 'seasonal']);
        expect(preview?.modes.seasonal?.status).toBe('stale');
      });
      it.each([
        ['seasonal', SEASON_START - 1, 'other_season'],
        ['seasonal', IN_SEASON, 'stale'],
        ['pve', SEASON_START - 1, 'stale'],
      ] as const)('classifies a stale %s recheck captured at %i', async (mode, at, status) => {
        parsedAt(IN_SEASON);
        mockFetch.mockResolvedValueOnce({
          tarkovUid: 8560316,
          profiles: { pvp: { status: 'ok', profile: {} }, [mode]: { status: 'not_found' } },
        });
        const composable = await loadComposable();
        await composable.parseProfileModes(pvpUrl, ['pvp', mode]);
        mockFetch.mockRejectedValueOnce(staleError(at));
        expect(await composable.refetchPreviewMode(mode, { fresh: true })).toBe(false);
        expect(composable.multiPreview.value?.modes[mode]?.status).toBe(status);
      });
    });
    it('explains the refusal when Seasonal is the only requested mode', async () => {
      parsedAt(SEASON_START - 1);
      mockFetch.mockResolvedValue({
        tarkovUid: 8560316,
        profiles: { seasonal: { status: 'ok', profile: {} } },
      });
      const composable = await loadComposable();
      expect(await composable.parseProfileModes(url, ['seasonal'])).toBeNull();
      expect(composable.importErrorCode.value).toBe('profile_other_season');
    });
    it.each(['pvp', 'pve'] as const)('still imports the same file into %s', async (mode) => {
      parsedAt(null);
      const composable = await loadComposable();
      await composable.parseFile(createFile('{}'));
      await composable.confirmImport(mode);
      expect(composable.importState.value).toBe('success');
    });
  });
  it('reports a UID owned by another account instead of success', async () => {
    mockFetch.mockResolvedValue({ aid: 8560316 });
    mockParseTarkovDevProfile.mockReturnValue({
      data: createImportData({ tarkovUid: 8560316 }),
      ok: true,
    });
    tarkovStore.saveProgressNow.mockImplementation(async () => {
      tarkovStore.setTarkovUid(null);
      return true;
    });
    const composable = await loadComposable();
    await composable.parseProfileUrl('https://tarkov.dev/players/pve/8560316');
    await composable.confirmImport('pve');
    expect(composable.importState.value).toBe('error');
    expect(composable.importErrorCode.value).toBe('tarkov_uid_conflict');
    expect(mockRecordImportCompletion).not.toHaveBeenCalled();
  });
  it('does not report success before the import is saved', async () => {
    mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
    tarkovStore.saveProgressNow.mockResolvedValue(false);
    const composable = await loadComposable();
    await composable.parseFile(createFile('{"aid":123}'));
    await composable.confirmImport('pvp');
    expect(composable.importState.value).toBe('error');
    expect(composable.importErrorCode.value).toBe('save_failed');
  });
  it('does not record a cooldown for file imports', async () => {
    mockParseTarkovDevProfile.mockReturnValue({
      data: createImportData(),
      ok: true,
    });
    const composable = await loadComposable();
    await composable.parseFile(createFile('{"aid":123}'));
    await composable.confirmImport('pvp');
    expect(mockRecordImportCompletion).not.toHaveBeenCalled();
  });
  it('applies achievements only after confirmation, before saving the target mode', async () => {
    const id = '6554da7c63b2db07ca7fae64';
    mockParseTarkovDevProfile.mockReturnValue({
      data: { ...createImportData(), achievementIds: [id] },
      ok: true,
    });
    const composable = await loadComposable();
    await composable.parseFile(createFile('{}'));
    expect(tarkovStore.mergeImportedAchievements).not.toHaveBeenCalled();
    await composable.confirmImport('pve');
    expect(tarkovStore.mergeImportedAchievements).toHaveBeenCalledExactlyOnceWith('pve', [id]);
    expect(tarkovStore.mergeImportedAchievements).toHaveBeenCalledBefore(
      tarkovStore.saveProgressNow
    );
    expect(tarkovStore.getCurrentGameMode()).toBe('pvp');
  });
  it('keeps the chosen name when the imported nickname breaks the name rule', async () => {
    mockParseTarkovDevProfile.mockReturnValue({
      data: createImportData({ displayName: 'Jane Doe' }),
      ok: true,
    });
    const composable = await loadComposable();
    await composable.parseFile(createFile('{"aid":123}'));
    await composable.confirmImport('pve');
    expect(tarkovStore.setPMCFaction).toHaveBeenCalled();
    expect(tarkovStore.setDisplayName).not.toHaveBeenCalled();
  });
  it('applies imported profile data and restores the original mode', async () => {
    const parsedData = createImportData({
      gameEditionGuess: 5,
      totalXP: 2600,
    });
    mockParseTarkovDevProfile.mockReturnValue({
      data: parsedData,
      ok: true,
    });
    tarkovStore.getCurrentGameMode.mockReturnValue('pvp');
    const composable = await loadComposable();
    await composable.parseFile(createFile('{"aid":123}'));
    await composable.confirmImport('pve', 6);
    expect(tarkovStore.setTarkovUid).toHaveBeenCalledWith(parsedData.tarkovUid);
    expect(tarkovStore.switchGameMode).toHaveBeenNthCalledWith(1, 'pve');
    expect(tarkovStore.setPMCFaction).toHaveBeenCalledWith(parsedData.pmcFaction);
    expect(tarkovStore.setDisplayName).toHaveBeenCalledWith(parsedData.displayName);
    expect(tarkovStore.setPrestigeLevel).toHaveBeenCalledWith(parsedData.prestigeLevel);
    expect(tarkovStore.syncPvpPrestigeLevel).not.toHaveBeenCalled();
    const switchModeOrder = tarkovStore.switchGameMode.mock.invocationCallOrder[0];
    const setPrestigeOrder = tarkovStore.setPrestigeLevel.mock.invocationCallOrder[0];
    expect(switchModeOrder).toBeDefined();
    expect(setPrestigeOrder).toBeDefined();
    expect(switchModeOrder!).toBeLessThan(setPrestigeOrder!);
    expect(tarkovStore.setLevel).toHaveBeenCalledExactlyOnceWith(12);
    expect(mockSetTotalSkillLevel).toHaveBeenCalledWith('Endurance', 10);
    expect(mockSetTotalSkillLevel).toHaveBeenCalledWith('Strength', 15);
    expect(tarkovStore.setGameEdition).toHaveBeenCalledWith(6);
    expect(tarkovStore.switchGameMode).toHaveBeenNthCalledWith(2, 'pvp');
    expect(composable.importState.value).toBe('success');
    expect(composable.importError.value).toBeNull();
  });
  it('uses guessed edition when no override is provided', async () => {
    const parsedData = createImportData({ gameEditionGuess: 4 });
    mockParseTarkovDevProfile.mockReturnValue({
      data: parsedData,
      ok: true,
    });
    const composable = await loadComposable();
    await composable.parseFile(createFile('{"aid":123}'));
    await composable.confirmImport('pvp');
    expect(tarkovStore.setGameEdition).toHaveBeenCalledWith(4);
  });
  it('loads XP thresholds before saving the imported level once', async () => {
    metadataStore.playerLevels = [];
    metadataStore.fetchBootstrapData.mockImplementation(async () => {
      metadataStore.playerLevels = [
        { exp: 0, level: 1 },
        { exp: 2500, level: 12 },
      ];
    });
    mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
    const composable = await loadComposable();
    await composable.parseFile(createFile('{}'));
    await composable.confirmImport('pvp');
    expect(metadataStore.fetchBootstrapData).toHaveBeenCalledExactlyOnceWith();
    expect(tarkovStore.setLevel).toHaveBeenCalledExactlyOnceWith(12);
    expect(tarkovStore.saveProgressNow).toHaveBeenCalledExactlyOnceWith();
  });
  it('does not mutate progress when XP thresholds remain unavailable', async () => {
    metadataStore.playerLevels = [];
    mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
    const composable = await loadComposable();
    await composable.parseFile(createFile('{}'));
    await composable.confirmImport('pvp');
    expect(composable.importState.value).toBe('error');
    expect(composable.importErrorCode.value).toBe('level_thresholds_unavailable');
    expect(composable.importError.value).toBe('Player level thresholds are unavailable');
    expect(composable.importErrorMeta.value).toBeNull();
    expect(tarkovStore.setTarkovUid).not.toHaveBeenCalled();
    expect(tarkovStore.setLevel).not.toHaveBeenCalled();
    expect(tarkovStore.saveProgressNow).not.toHaveBeenCalled();
  });
  it('does not write to a mode selected while bootstrap is pending', async () => {
    metadataStore.playerLevels = [];
    let resolveBootstrap!: () => void;
    metadataStore.fetchBootstrapData.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveBootstrap = resolve;
        })
    );
    mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
    const composable = await loadComposable();
    await composable.parseFile(createFile('{}'));
    const pending = composable.confirmImport('pvp');
    expect(metadataStore.fetchBootstrapData).toHaveBeenCalledOnce();
    await tarkovStore.switchGameMode('pve');
    metadataStore.playerLevels = [
      { exp: 0, level: 1 },
      { exp: 2500, level: 12 },
    ];
    resolveBootstrap();
    await pending;
    expect(tarkovStore.getCurrentGameMode()).toBe('pve');
    expect(tarkovStore.setTarkovUid).not.toHaveBeenCalled();
    expect(tarkovStore.setLevel).not.toHaveBeenCalled();
    expect(mockSetTotalSkillLevel).not.toHaveBeenCalled();
    expect(tarkovStore.saveProgressNow).not.toHaveBeenCalled();
    expect(composable.importState.value).toBe('preview');
    expect(composable.isImporting.value).toBe(false);
  });
  it('reports unavailable thresholds when bootstrap rejects', async () => {
    metadataStore.playerLevels = [];
    metadataStore.fetchBootstrapData.mockRejectedValue(new Error('metadata fetch failed'));
    mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
    const composable = await loadComposable();
    await composable.parseFile(createFile('{}'));
    await composable.confirmImport('pvp');
    expect(composable.importErrorCode.value).toBe('level_thresholds_unavailable');
    expect(composable.importError.value).toBe('Player level thresholds are unavailable');
    expect(composable.importState.value).toBe('error');
    expect(tarkovStore.setTarkovUid).not.toHaveBeenCalled();
    expect(tarkovStore.saveProgressNow).not.toHaveBeenCalled();
  });
  it('defaults to level 1 when totalXP is zero', async () => {
    const parsedData = createImportData({ totalXP: 0 });
    mockParseTarkovDevProfile.mockReturnValue({
      data: parsedData,
      ok: true,
    });
    const composable = await loadComposable();
    await composable.parseFile(createFile('{"aid":123}'));
    await composable.confirmImport('pvp');
    expect(tarkovStore.setLevel).toHaveBeenCalledWith(1);
  });
  it('sets error state when applying import data throws', async () => {
    const parsedData = createImportData();
    mockParseTarkovDevProfile.mockReturnValue({
      data: parsedData,
      ok: true,
    });
    tarkovStore.setDisplayName.mockImplementationOnce(() => {
      throw new Error('write failure');
    });
    const composable = await loadComposable();
    await composable.parseFile(createFile('{"aid":123}'));
    await composable.confirmImport('pvp');
    expect(composable.importState.value).toBe('error');
    expect(composable.importError.value).toBe('Failed to apply import data');
    expect(mockLogger.error).toHaveBeenCalledWith(
      '[TarkovDevImport] Import error:',
      expect.any(Error)
    );
  });
  it('restores original mode when import fails after switching mode', async () => {
    const parsedData = createImportData();
    mockParseTarkovDevProfile.mockReturnValue({
      data: parsedData,
      ok: true,
    });
    tarkovStore.getCurrentGameMode.mockReturnValue('pvp');
    tarkovStore.setDisplayName.mockImplementationOnce(() => {
      throw new Error('write failure');
    });
    const composable = await loadComposable();
    await composable.parseFile(createFile('{"aid":123}'));
    await composable.confirmImport('pve');
    expect(tarkovStore.switchGameMode).toHaveBeenNthCalledWith(1, 'pve');
    expect(tarkovStore.switchGameMode).toHaveBeenNthCalledWith(2, 'pvp');
    expect(composable.importState.value).toBe('error');
    expect(composable.importError.value).toBe('Failed to apply import data');
  });
  it('keeps success state when mode restoration fails', async () => {
    const parsedData = createImportData();
    mockParseTarkovDevProfile.mockReturnValue({
      data: parsedData,
      ok: true,
    });
    tarkovStore.getCurrentGameMode.mockReturnValue('pvp');
    tarkovStore.switchGameMode
      .mockImplementationOnce(async (mode: GameMode) => {
        tarkovStore.getCurrentGameMode.mockReturnValue(mode);
      })
      .mockRejectedValueOnce(new Error('restore failure'));
    const composable = await loadComposable();
    await composable.parseFile(createFile('{"aid":123}'));
    await composable.confirmImport('pve');
    expect(composable.importState.value).toBe('success');
    expect(composable.importError.value).toBeNull();
    expect(mockLogger.error).toHaveBeenCalledWith(
      '[TarkovDevImport] Failed to restore original game mode:',
      expect.any(Error)
    );
  });
  it('sends allowStale=1 when explicitly opting in to stale profile data', async () => {
    mockFetch.mockResolvedValue({ aid: 8560316 });
    mockParseTarkovDevProfile.mockReturnValue({
      data: createImportData({ tarkovUid: 8560316 }),
      ok: true,
    });
    const composable = await loadComposable();
    await composable.parseProfileUrl('https://tarkov.dev/players/regular/8560316', {
      allowStale: true,
    });
    expect(mockFetch).toHaveBeenCalledWith('/api/tarkov-dev/profile', {
      query: { allowStale: '1', url: 'https://players.tarkov.dev/profile/8560316.json' },
      retry: 0,
    });
  });
  it('fetches multiple modes in one request and applies only selected ready modes', async () => {
    const pvpData = createImportData({
      displayName: 'PvpGuy',
      tarkovUid: 8560316,
      totalXP: 2500,
      achievementIds: ['6512ea46f7a078264a4376e4'],
    });
    const pveData = createImportData({
      displayName: 'PveGuy',
      tarkovUid: 8560316,
      totalXP: 1000,
      achievementIds: ['6512eb3ddfb0ae1ee75a0376'],
    });
    mockFetch.mockResolvedValue({
      tarkovUid: 8560316,
      profiles: {
        pvp: { status: 'ok', profile: { aid: 8560316, mode: 'pvp' } },
        pve: { status: 'ok', profile: { aid: 8560316, mode: 'pve' } },
        seasonal: { status: 'not_found' },
      },
    });
    mockParseTarkovDevProfile.mockImplementation((raw: { mode?: string }) => ({
      data: raw.mode === 'pve' ? pveData : pvpData,
      ok: true,
    }));
    const composable = await loadComposable();
    const preview = await composable.parseProfileModes(
      'https://tarkov.dev/players/regular/8560316',
      ['pvp', 'pve', 'seasonal']
    );
    expect(mockFetch).toHaveBeenCalledWith('/api/tarkov-dev/profile', {
      query: {
        modes: 'pvp,pve,seasonal',
        url: 'https://players.tarkov.dev/profile/8560316.json',
      },
      retry: 0,
    });
    expect(composable.importState.value).toBe('preview');
    expect(preview?.modes.pvp?.status).toBe('ok');
    expect(preview?.modes.pve?.status).toBe('ok');
    expect(preview?.modes.seasonal?.status).toBe('not_found');
    expect(tarkovStore.mergeImportedAchievements).not.toHaveBeenCalled();
    const imported = await composable.confirmMultiImport(['pvp', 'pve']);
    expect(imported).toEqual(['pvp', 'pve']);
    expect(tarkovStore.mergeImportedAchievements.mock.calls).toEqual([
      ['pvp', pvpData.achievementIds],
      ['pve', pveData.achievementIds],
    ]);
    expect(composable.importState.value).toBe('success');
    expect(tarkovStore.setDisplayName).toHaveBeenNthCalledWith(1, 'PvpGuy');
    expect(tarkovStore.setDisplayName).toHaveBeenNthCalledWith(2, 'PveGuy');
    expect(mockRecordImportCompletion).toHaveBeenCalledWith(8560316, 'pvp', 60 * 60_000);
    expect(mockRecordImportCompletion).toHaveBeenCalledWith(8560316, 'pve', 60 * 60_000);
    expect(tarkovStore.switchGameMode).toHaveBeenLastCalledWith('pvp');
  });
  it('updates a single mode inside an active multi-mode preview via refetchPreviewMode', async () => {
    const pvpData = createImportData({ displayName: 'PvpGuy', tarkovUid: 8560316 });
    const pveData = createImportData({ displayName: 'PveStaleGuy', tarkovUid: 8560316 });
    mockFetch
      .mockResolvedValueOnce({
        tarkovUid: 8560316,
        profiles: {
          pvp: { status: 'ok', profile: { aid: 8560316, mode: 'pvp' } },
          pve: { status: 'stale', ageDays: 12, maxUpdatedAgeDays: 7, updatedAt: 1000 },
        },
      })
      .mockResolvedValueOnce({ aid: 8560316, mode: 'pve' });
    mockParseTarkovDevProfile.mockImplementation((raw: { mode?: string }) => ({
      data: raw.mode === 'pve' ? pveData : pvpData,
      ok: true,
    }));
    const composable = await loadComposable();
    await composable.parseProfileModes('https://tarkov.dev/players/regular/8560316', [
      'pvp',
      'pve',
    ]);
    expect(composable.multiPreview.value?.modes.pve?.status).toBe('stale');
    const ok = await composable.refetchPreviewMode('pve', { allowStale: true });
    expect(ok).toBe(true);
    expect(composable.multiPreview.value?.modes.pve).toMatchObject({
      status: 'ok',
      staleAccepted: true,
      data: pveData,
    });
  });
  it('resets preview and errors back to idle', async () => {
    mockParseTarkovDevProfile.mockReturnValue({
      error: 'Invalid tarkov.dev profile format',
      ok: false,
    });
    const composable = await loadComposable();
    await composable.parseFile(createFile('{"foo":"bar"}'));
    expect(composable.importState.value).toBe('error');
    composable.reset();
    expect(composable.importState.value).toBe('idle');
    expect(composable.previewData.value).toBeNull();
    expect(composable.multiPreview.value).toBeNull();
    expect(composable.importError.value).toBeNull();
  });
  const batchUrl = 'https://tarkov.dev/players/regular/8560316';
  const batchResponse = {
    tarkovUid: 8560316,
    profiles: {
      pvp: { status: 'ok', profile: { aid: 8560316 } },
      pve: { status: 'ok', profile: { aid: 8560316 } },
    },
  };
  it.each(['url', 'file'])('discards a batch when a new %s preview starts', async (source) => {
    mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
    mockFetch.mockResolvedValueOnce(batchResponse).mockResolvedValueOnce({ aid: 8560316 });
    const importer = await loadComposable();
    await importer.parseProfileModes(batchUrl, ['pvp', 'pve']);
    if (source === 'url') await importer.parseProfileUrl(batchUrl);
    else await importer.parseFile(createFile('{}'));
    expect(importer.importState.value).toBe('preview');
    expect(importer.multiPreview.value).toBeNull();
  });
  it.each(['success', 'failure'])(
    'ignores a refetch %s after a new preview for the same UID',
    async (outcome) => {
      mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
      const retry = Promise.withResolvers<unknown>();
      mockFetch
        .mockResolvedValueOnce(batchResponse)
        .mockReturnValueOnce(retry.promise)
        .mockResolvedValueOnce(batchResponse);
      const importer = await loadComposable();
      await importer.parseProfileModes(batchUrl, ['pvp', 'pve']);
      const pending = importer.refetchPreviewMode('pve', { allowStale: true });
      await importer.parseProfileModes(batchUrl, ['pvp', 'pve']);
      const newPreview = importer.multiPreview.value;
      if (outcome === 'success') retry.resolve({ aid: 8560316 });
      else retry.reject(new Error('stale request'));
      await expect(pending).resolves.toBe(false);
      expect(importer.multiPreview.value).toBe(newPreview);
    }
  );
  it.each(['single', 'batch'])(
    'rejects a %s preview after session ownership changes',
    async (kind) => {
      mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
      mockFetch.mockResolvedValue(batchResponse);
      const importer = await loadComposable();
      if (kind === 'single') await importer.parseFile(createFile('{}'));
      else await importer.parseProfileModes(batchUrl, ['pvp', 'pve']);
      invalidateStartupOwnership();
      if (kind === 'single') await importer.confirmImport('pvp');
      else await expect(importer.confirmMultiImport(['pvp', 'pve'])).resolves.toEqual([]);
      expect(tarkovStore.saveProgressNow).not.toHaveBeenCalled();
      expect(importer.importState.value).toBe('idle');
    }
  );
  it('reports modes already saved when a later batch entry throws', async () => {
    mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
    mockFetch.mockResolvedValue(batchResponse);
    tarkovStore.saveProgressNow.mockResolvedValueOnce(true).mockRejectedValueOnce(new Error());
    const importer = await loadComposable();
    await importer.parseProfileModes(batchUrl, ['pvp', 'pve']);
    await expect(importer.confirmMultiImport(['pvp', 'pve'])).resolves.toEqual(['pvp']);
    expect(importer.importState.value).toBe('error');
    expect(tarkovStore.getCurrentGameMode()).toBe('pvp');
  });
  it('keeps the preview while restoring the original mode after a complete batch', async () => {
    mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
    mockFetch.mockResolvedValue(batchResponse);
    const restore = Promise.withResolvers<undefined>();
    tarkovStore.switchGameMode.mockImplementation(async (mode: GameMode) => {
      if (mode === 'pvp') await restore.promise;
      tarkovStore.getCurrentGameMode.mockReturnValue(mode);
    });
    const importer = await loadComposable();
    await importer.parseProfileModes(batchUrl, ['pvp', 'pve']);
    const confirmation = importer.confirmMultiImport(['pvp', 'pve']);
    await vi.waitFor(() => expect(tarkovStore.switchGameMode).toHaveBeenLastCalledWith('pvp'));
    expect(importer.importState.value).toBe('preview');
    restore.resolve(undefined);
    await expect(confirmation).resolves.toEqual(['pvp', 'pve']);
    expect(importer.importState.value).toBe('success');
  });
  it('allows retrying a preview after the active mode finishes switching', async () => {
    mockParseTarkovDevProfile.mockReturnValue({ data: createImportData(), ok: true });
    const importer = await loadComposable();
    await importer.parseFile(createFile('{}'));
    const { useGameModeSwitch } = await import('@/composables/useGameModeSwitch');
    useGameModeSwitch();
    const switching = appState.get('game-mode-switching')!;
    switching.value = true;
    await importer.confirmImport('pvp');
    expect(tarkovStore.saveProgressNow).not.toHaveBeenCalled();
    expect(importer.importState.value).toBe('preview');
    switching.value = false;
    await importer.confirmImport('pvp');
    expect(tarkovStore.saveProgressNow).toHaveBeenCalledOnce();
    expect(importer.importState.value).toBe('success');
  });
});
