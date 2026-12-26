// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import aliasFixture from '@tarkovtracker/progress-contracts/fixtures/task-id-aliases.json';
import {
  parseTaskIdAliases,
  type TaskIdAliases,
} from '@tarkovtracker/progress-contracts/taskIdAliases';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { effectScope, reactive } from 'vue';
import * as progressAuthority from '@/stores/tarkov/progressAuthority';
import { createBackupImportSession } from '@/utils/backup/importSession';
import { backupWorkerError } from '@/utils/backup/transfer';
import { ACTIVE_SEASON_NUMBER } from '@/utils/constants';
import { LEGACY_STORAGE_KEYS, STORAGE_KEYS } from '@/utils/storageKeys';
import type { UserState } from '@/stores/progressState';
import type { UserProgressData } from '@/types/progress';
import type { BackupCommand } from '@/utils/backup/importSession';
const tracking = vi.hoisted(() => ({ seasonalOpen: true }));
vi.mock('@/utils/constants', async (importOriginal) => {
  const constants = await importOriginal<typeof import('@/utils/constants')>();
  return {
    ...constants,
    get TRACKING_GAME_MODES() {
      return tracking.seasonalOpen
        ? constants.GAME_MODE_VALUES
        : [constants.GAME_MODES.PVP, constants.GAME_MODES.PVE];
    },
  };
});
const { mockLogger, preferencesStore, supabaseUser } = vi.hoisted(() => ({
  mockLogger: {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
  preferencesStore: {
    $state: {
      taskFilterPresets: [
        {
          id: 'preset-1',
          name: 'Sensitive Preset',
          settings: {
            taskUserView: 'teammate-3',
          },
        },
      ],
      taskUserView: 'teammate-2',
      teamHide: {
        'teammate-1': true,
      },
    } as Record<string, unknown>,
  },
  supabaseUser: {
    createdAt: '2025-01-01T00:00:00.000Z',
    email: 'player@example.com',
    id: 'user-123' as string | null,
    lastLoginAt: '2025-02-01T00:00:00.000Z',
    loggedIn: true,
    provider: 'discord',
    providers: ['discord'],
  },
}));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
mockNuxtImport('useNuxtApp', () => () => ({ $supabase: { user: reactive(supabaseUser) } }));
const tarkovStore = {
  $state: {
    currentGameMode: 'pvp',
    gameEdition: 1,
    pvp: {
      displayName: 'CurrentUser',
      hideoutModules: {},
      hideoutParts: {},
      pmcFaction: 'USEC',
      prestigeLevel: 1,
      progressEpoch: 4,
      skillOffsets: {},
      skills: { Endurance: 10 },
      storyChapters: {},
      taskCompletions: { task1: { complete: true, timestamp: 1000 } },
      taskObjectives: {},
      traders: {},
      level: 5,
    },
    pve: {
      displayName: null,
      hideoutModules: {},
      hideoutParts: {},
      pmcFaction: 'BEAR',
      prestigeLevel: 0,
      progressEpoch: 0,
      skillOffsets: {},
      skills: {},
      storyChapters: {},
      taskCompletions: {},
      taskObjectives: {},
      traders: {},
      level: 1,
    },
    seasonal: {
      displayName: null,
      hideoutModules: {},
      hideoutParts: {},
      pmcFaction: 'USEC',
      prestigeLevel: 0,
      progressEpoch: 0,
      skillOffsets: {},
      skills: {},
      storyChapters: {},
      taskCompletions: {},
      taskObjectives: {},
      traders: {},
      level: 1,
    },
    tarkovUid: 987654,
  } as UserState,
  getCurrentGameMode: vi.fn(() => 'pvp'),
  getGameEdition: vi.fn(() => 1),
  getTarkovUid: vi.fn(() => null),
  getPvPProgressData: vi.fn<() => UserProgressData>(() => ({
    level: 5,
    pmcFaction: 'USEC',
    displayName: 'TestPlayer',
    taskCompletions: { task1: { complete: true, timestamp: 1000 } },
    taskObjectives: {},
    hideoutParts: {},
    hideoutModules: {},
    traders: {},
    skills: { Endurance: 10 },
    prestigeLevel: 1,
    progressEpoch: 4,
    skillOffsets: {},
    storyChapters: {},
  })),
  getPvEProgressData: vi.fn<() => UserProgressData>(() => ({
    level: 1,
    pmcFaction: 'BEAR',
    displayName: null,
    taskCompletions: {},
    taskObjectives: {},
    hideoutParts: {},
    hideoutModules: {},
    traders: {},
    skills: {},
    prestigeLevel: 0,
    progressEpoch: 0,
    skillOffsets: {},
    storyChapters: {},
  })),
  getSeasonalProgressData: vi.fn<() => UserProgressData>(() => ({
    level: 1,
    pmcFaction: 'USEC',
    displayName: null,
    taskCompletions: {},
    taskObjectives: {},
    hideoutParts: {},
    hideoutModules: {},
    traders: {},
    skills: {},
    prestigeLevel: 0,
    progressEpoch: 0,
    skillOffsets: {},
    storyChapters: {},
  })),
  $patch: vi.fn(),
};
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => tarkovStore,
}));
const loadTaskIdAliases = vi.fn<() => Promise<TaskIdAliases | null>>();
const ledger = parseTaskIdAliases(aliasFixture);
const retiredTask = 'placeholder_honest_review';
const retiredObjective = 'placeholder_honest_review_obj01';
const canonicalTask = ledger.modes.regular.tasks[retiredTask]!;
const canonicalObjective = ledger.modes.regular.objectives[retiredObjective]!.id;
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({
    currentGameMode: 'pvp',
    loadTaskIdAliases,
    loading: false,
    tasks: [
      { id: 'task1', name: 'Debut', taskRequirements: [{ task: { id: 'task0' } }] },
      { id: 'task0', name: 'Prologue' },
    ],
  }),
}));
vi.mock('@/stores/usePreferences', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/stores/usePreferences')>();
  return {
    ...actual,
    usePreferencesStore: () => preferencesStore,
  };
});
vi.mock('@/composables/useAnalyticsConsent', () => ({
  useAnalyticsConsent: () => ({
    state: {
      __v_isRef: true as const,
      value: {
        status: 'accepted',
        updatedAt: '2025-03-01T00:00:00.000Z',
      },
    },
  }),
}));
vi.mock('@/utils/logger', () => ({
  logger: mockLogger,
}));
mockNuxtImport('useRuntimeConfig', () => () => ({
  public: { appVersion: '1.8.2' },
}));
class TestBackupWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessageerror: (() => void) | null = null;
  terminated = false;
  run = createBackupImportSession();
  async postMessage({ id, command }: { id: number; command: BackupCommand }) {
    try {
      const reply = await this.run(command);
      if (!this.terminated) this.onmessage?.({ data: { id, reply } } as MessageEvent);
    } catch (error) {
      if (!this.terminated)
        this.onmessage?.({ data: { id, error: backupWorkerError(error) } } as MessageEvent);
    }
  }
  terminate() {
    this.terminated = true;
  }
}
beforeEach(() => vi.stubGlobal('Worker', TestBackupWorker));
const createFile = (text: string): File =>
  ({
    text: vi.fn().mockResolvedValue(text),
  }) as unknown as File;
type DebugExportTestJson = {
  _format: string;
  _version: number;
  summary: unknown;
  auth: {
    hasAuthSessionHint: boolean;
  };
  runtime: {
    hash: string;
    path: string;
    query: string;
  };
  state: {
    preferences: {
      taskFilterPresets: Array<{
        name: string;
        settings: {
          taskUserView: string | null;
        };
      }>;
      taskUserView: string | null;
      teamHide: Record<string, boolean>;
    };
    tarkov: {
      pvp: {
        displayName: string | null;
      };
      tarkovUid: number | null;
    };
  };
  storage: {
    authStorageKeyCount: number;
    localStorageKeys: string[];
    preferences: {
      data: unknown | null;
      format: string;
      ownerMatchesCurrentUser: boolean | null;
      ownerUserFingerprint: string | null;
    } | null;
    progress: {
      data: unknown | null;
      format: string;
      ownerMatchesCurrentUser: boolean | null;
      ownerUserFingerprint: string | null;
    } | null;
    progressBackups: Array<{
      storageKey: string;
    }>;
  };
};
const loadComposable = async () => {
  const mod = await import('@/composables/useDataBackup');
  return mod.useDataBackup();
};
describe('useDataBackup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadTaskIdAliases.mockReset().mockResolvedValue(null);
    vi.resetModules();
    const useNuxtAppStub = () => ({
      $supabase: {
        user: supabaseUser,
      },
    });
    vi.stubGlobal('useNuxtApp', useNuxtAppStub);
    Object.assign(globalThis, { useNuxtApp: useNuxtAppStub });
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState({}, '', '/');
    tarkovStore.$state = {
      currentGameMode: 'pvp',
      gameEdition: 1,
      pvp: {
        displayName: 'CurrentUser',
        hideoutModules: {},
        hideoutParts: {},
        pmcFaction: 'USEC',
        prestigeLevel: 1,
        progressEpoch: 4,
        skillOffsets: {},
        skills: { Endurance: 10 },
        storyChapters: {},
        taskCompletions: { task1: { complete: true, timestamp: 1000 } },
        taskObjectives: {},
        traders: {},
        level: 5,
      },
      pve: {
        displayName: null,
        hideoutModules: {},
        hideoutParts: {},
        pmcFaction: 'BEAR',
        prestigeLevel: 0,
        progressEpoch: 0,
        skillOffsets: {},
        skills: {},
        storyChapters: {},
        taskCompletions: {},
        taskObjectives: {},
        traders: {},
        level: 1,
      },
      seasonal: {
        displayName: null,
        hideoutModules: {},
        hideoutParts: {},
        pmcFaction: 'USEC',
        prestigeLevel: 0,
        progressEpoch: 0,
        skillOffsets: {},
        skills: {},
        storyChapters: {},
        taskCompletions: {},
        taskObjectives: {},
        traders: {},
        level: 1,
      },
      tarkovUid: 987654,
    };
    preferencesStore.$state = {
      taskFilterPresets: [
        {
          id: 'preset-1',
          name: 'Sensitive Preset',
          settings: {
            taskUserView: 'teammate-3',
          },
        },
      ],
      taskUserView: 'teammate-2',
      teamHide: {
        'teammate-1': true,
      },
    };
    supabaseUser.createdAt = '2025-01-01T00:00:00.000Z';
    supabaseUser.email = 'player@example.com';
    supabaseUser.id = 'user-123';
    supabaseUser.lastLoginAt = '2025-02-01T00:00:00.000Z';
    supabaseUser.loggedIn = true;
    supabaseUser.provider = 'discord';
    supabaseUser.providers = ['discord'];
  });
  describe('exportProgress', () => {
    it('creates backup JSON with expected app and progress data', async () => {
      let backupBlob: Blob | null = null;
      const hadCreateObjectURL = typeof URL.createObjectURL === 'function';
      const hadRevokeObjectURL = typeof URL.revokeObjectURL === 'function';
      if (!hadCreateObjectURL) {
        Object.defineProperty(URL, 'createObjectURL', {
          configurable: true,
          value: () => '',
          writable: true,
        });
      }
      if (!hadRevokeObjectURL) {
        Object.defineProperty(URL, 'revokeObjectURL', {
          configurable: true,
          value: () => undefined,
          writable: true,
        });
      }
      const createObjectURLSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation((object) => {
        if (object instanceof Blob) {
          backupBlob = object;
        }
        return 'blob:test-backup-url';
      });
      const revokeObjectURLSpy = vi
        .spyOn(URL, 'revokeObjectURL')
        .mockImplementation(() => undefined);
      const clickSpy = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);
      try {
        const recorded = {
          tour: { objectives: { '6895bc04162304804bdc056e': { complete: false, timestamp: 17 } } },
        };
        tarkovStore.getPvPProgressData.mockReturnValueOnce({
          ...tarkovStore.getPvPProgressData(),
          storyChapters: recorded,
        });
        tarkovStore.getPvPProgressData.mockClear();
        const { exportProgress, exportError } = await loadComposable();
        await exportProgress();
        expect(exportError.value).toBeNull();
        expect(tarkovStore.getPvPProgressData).toHaveBeenCalledOnce();
        expect(tarkovStore.getPvEProgressData).toHaveBeenCalledOnce();
        expect(createObjectURLSpy).toHaveBeenCalledOnce();
        expect(createObjectURLSpy).toHaveBeenCalledWith(expect.any(Blob));
        expect(backupBlob).toBeInstanceOf(Blob);
        const backupText = await backupBlob!.text();
        const backupJson = JSON.parse(backupText) as Record<string, unknown>;
        expect(backupJson).toEqual(
          expect.objectContaining({
            _format: 'tarkovtracker-backup',
            _version: 2,
            currentGameMode: 'pvp',
            gameEdition: 1,
            tarkovUid: null,
            pvp: expect.objectContaining({
              displayName: 'TestPlayer',
              level: 5,
              pmcFaction: 'USEC',
              skills: { Endurance: 10 },
              storyChapters: recorded,
            }),
            pve: expect.objectContaining({
              displayName: null,
              level: 1,
              pmcFaction: 'BEAR',
            }),
            seasonNumber: ACTIVE_SEASON_NUMBER,
            seasonal: expect.objectContaining({
              displayName: null,
              level: 1,
              pmcFaction: 'USEC',
            }),
          })
        );
        expect(backupJson.appVersion).toEqual(expect.any(String));
        expect(backupJson.exportedAt).toEqual(expect.any(Number));
        expect(revokeObjectURLSpy).toHaveBeenCalledOnce();
        expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:test-backup-url');
        expect(clickSpy).toHaveBeenCalledOnce();
      } finally {
        createObjectURLSpy.mockRestore();
        revokeObjectURLSpy.mockRestore();
        clickSpy.mockRestore();
        if (!hadCreateObjectURL) {
          delete (URL as unknown as Record<string, unknown>).createObjectURL;
        }
        if (!hadRevokeObjectURL) {
          delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
        }
      }
    });
    it('exports safely when progress data contains proxy-backed nested objects', async () => {
      const proxySkills = new Proxy({ Endurance: 10 }, {});
      tarkovStore.getPvPProgressData.mockReturnValueOnce(
        reactive({
          level: 5,
          pmcFaction: 'USEC',
          displayName: 'ProxyPlayer',
          taskCompletions: { task1: { complete: true, timestamp: 1000 } },
          taskObjectives: {},
          hideoutParts: {},
          hideoutModules: {},
          traders: {},
          skills: proxySkills,
          prestigeLevel: 1,
          progressEpoch: 4,
          skillOffsets: {},
          storyChapters: {},
        })
      );
      const hadCreateObjectURL = typeof URL.createObjectURL === 'function';
      const hadRevokeObjectURL = typeof URL.revokeObjectURL === 'function';
      if (!hadCreateObjectURL) {
        Object.defineProperty(URL, 'createObjectURL', {
          configurable: true,
          value: () => '',
          writable: true,
        });
      }
      if (!hadRevokeObjectURL) {
        Object.defineProperty(URL, 'revokeObjectURL', {
          configurable: true,
          value: () => undefined,
          writable: true,
        });
      }
      let backupBlob: Blob | null = null;
      const createObjectURLSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation((object) => {
        if (object instanceof Blob) {
          backupBlob = object;
        }
        return 'blob:test-backup-url';
      });
      const revokeObjectURLSpy = vi
        .spyOn(URL, 'revokeObjectURL')
        .mockImplementation(() => undefined);
      const clickSpy = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);
      try {
        const { exportProgress, exportError } = await loadComposable();
        await expect(exportProgress()).resolves.toBeUndefined();
        expect(exportError.value).toBeNull();
        expect(backupBlob).toBeInstanceOf(Blob);
        const backupJson = JSON.parse(await backupBlob!.text()) as Record<string, unknown>;
        expect(backupJson.pvp).toEqual(
          expect.objectContaining({
            displayName: 'ProxyPlayer',
            skills: { Endurance: 10 },
          })
        );
      } finally {
        createObjectURLSpy.mockRestore();
        revokeObjectURLSpy.mockRestore();
        clickSpy.mockRestore();
        if (!hadCreateObjectURL) {
          delete (URL as unknown as Record<string, unknown>).createObjectURL;
        }
        if (!hadRevokeObjectURL) {
          delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
        }
      }
    });
  });
  describe('exportSupersededProgress', () => {
    it('requires a copy that belongs to the current session', async () => {
      const { saveSupersededProgressCopy } = await import('@/stores/tarkov/supersededProgress');
      const guest = saveSupersededProgressCopy('guest', 'pvp', null, tarkovStore.$state.pvp, 1)!;
      const { discardSupersededProgress, exportSupersededProgress } = await loadComposable();
      await expect(exportSupersededProgress(guest.id)).rejects.toThrow('No superseded progress');
      expect(() => discardSupersededProgress(guest.id)).toThrow('superseded_copy_unavailable');
      supabaseUser.id = '';
      discardSupersededProgress(guest.id);
      await expect(exportSupersededProgress(guest.id)).rejects.toThrow('No superseded progress');
    });
    it('downloads only the current owner copies without owner identifiers', async () => {
      const { saveSupersededProgressCopy } = await import('@/stores/tarkov/supersededProgress');
      saveSupersededProgressCopy('user-123', 'pvp', null, tarkovStore.$state.pvp, 100);
      saveSupersededProgressCopy('foreign-owner', 'pve', null, tarkovStore.$state.pve, 200);
      const originalCreate = URL.createObjectURL;
      const originalRevoke = URL.revokeObjectURL;
      const captured: Blob[] = [];
      URL.createObjectURL = vi.fn((blob: Blob) => {
        captured.push(blob);
        return 'blob:retained-progress';
      });
      URL.revokeObjectURL = vi.fn();
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      try {
        const { exportSupersededProgress } = await loadComposable();
        await exportSupersededProgress();
        const payload = JSON.parse(await captured[0]!.text());
        expect(payload._format).toBe('tarkovtracker-superseded-progress');
        expect(payload.copies).toHaveLength(1);
        expect(payload.copies[0]).toMatchObject({ mode: 'pvp', supersededAt: 100 });
        expect(payload.copies[0]).not.toHaveProperty('ownerId');
        expect(JSON.stringify(payload)).not.toContain('foreign-owner');
      } finally {
        URL.createObjectURL = originalCreate;
        URL.revokeObjectURL = originalRevoke;
        click.mockRestore();
      }
    });
  });
  describe('superseded copy restore', () => {
    const applyPatches = () =>
      tarkovStore.$patch.mockImplementationOnce((mutator: unknown) =>
        (mutator as (state: typeof tarkovStore.$state) => void)(tarkovStore.$state)
      );
    const saveCopy = async (
      mode: 'pvp' | 'pve' | 'seasonal',
      progress: UserProgressData,
      seasonNumber: number | null = null,
      at = 100
    ) => {
      const { saveSupersededProgressCopy } = await import('@/stores/tarkov/supersededProgress');
      return saveSupersededProgressCopy('user-123', mode, seasonNumber, progress, at)!;
    };
    it('downloads only the requested copy', async () => {
      const first = await saveCopy('pvp', tarkovStore.$state.pvp, null, 100);
      await saveCopy('pve', { ...tarkovStore.$state.pve, level: 40 }, null, 200);
      let blob: Blob | undefined;
      const create = vi.spyOn(URL, 'createObjectURL').mockImplementation((value) => {
        blob = value as Blob;
        return 'blob:one-copy';
      });
      const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      try {
        const { exportSupersededProgress } = await loadComposable();
        await exportSupersededProgress(first.id);
        const payload = JSON.parse(await blob!.text());
        expect(payload.copies).toHaveLength(1);
        expect(payload.copies[0]).toMatchObject({ id: first.id, mode: 'pvp' });
        await expect(exportSupersededProgress('missing')).rejects.toThrow('No superseded');
      } finally {
        create.mockRestore();
        revoke.mockRestore();
        click.mockRestore();
      }
    });
    it('restores a signed-out copy only while signed out', async () => {
      const { listSupersededProgressCopies, saveSupersededProgressCopy } =
        await import('@/stores/tarkov/supersededProgress');
      const progress = { ...tarkovStore.$state.pvp, level: 33 };
      const guest = saveSupersededProgressCopy('guest', 'pvp', null, progress, 1)!;
      applyPatches();
      const { restoreSupersededProgress } = await loadComposable();
      await expect(restoreSupersededProgress(guest.id)).rejects.toThrow('unavailable');
      supabaseUser.id = '';
      await restoreSupersededProgress(guest.id);
      expect(tarkovStore.$state.pvp.level).toBe(33);
      expect(listSupersededProgressCopies('user-123')).toEqual([]);
    });
    it('restores a retained copy under the new quest IDs and keeps the archived IDs', async () => {
      applyPatches();
      loadTaskIdAliases.mockResolvedValue(ledger);
      const original = { [retiredTask]: { complete: true, timestamp: 123 } };
      const copy = await saveCopy('pvp', { ...tarkovStore.$state.pvp, taskCompletions: original });
      const backup = await loadComposable();
      await backup.restoreSupersededProgress(copy.id);
      expect(tarkovStore.$state.pvp.taskCompletions).toEqual({
        [canonicalTask]: { complete: true, timestamp: 123 },
      });
      const { listSupersededProgressCopies } = await import('@/stores/tarkov/supersededProgress');
      expect(
        listSupersededProgressCopies('user-123').find((item) => item.id === copy.id)?.progress
          .taskCompletions
      ).toEqual(original);
    });
    it('keeps all eligible quest confirmations across a retained copy file round trip', async () => {
      applyPatches();
      loadTaskIdAliases.mockResolvedValue(ledger);
      const taskAvailability = {
        [canonicalTask]: { requirements: 'confirmed', timestamp: 3000 },
        [retiredTask]: { requirements: 'superseded', timestamp: 2000 },
        ...Object.fromEntries(
          Array.from({ length: 999 }, (_, index) => [
            'other-' + index,
            { requirements: 'confirmed', timestamp: index },
          ])
        ),
      };
      const copy = await saveCopy('pvp', { ...tarkovStore.$state.pvp, taskAvailability });
      let blob: Blob | undefined;
      const create = vi.spyOn(URL, 'createObjectURL').mockImplementation((value) => {
        blob = value as Blob;
        return 'blob:retained-quest-backup';
      });
      const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      onTestFinished(() => {
        create.mockRestore();
        revoke.mockRestore();
        click.mockRestore();
      });
      const backup = await loadComposable();
      await backup.exportSupersededProgress(copy.id);
      const contents = await blob!.text();
      expect(JSON.parse(contents).copies[0].progress.taskAvailability).toEqual(taskAvailability);
      backup.discardSupersededProgress(copy.id);
      await backup.parseBackupFile(createFile(contents));
      expect(backup.recoveryCopiesImport.value).toEqual({ added: 1, alreadyPresent: 0 });
      await backup.restoreSupersededProgress(copy.id);
      const restored = tarkovStore.$state.pvp.taskAvailability!;
      expect(Object.keys(restored)).toHaveLength(1000);
      expect(restored['other-0']).toEqual(taskAvailability['other-0']);
      expect(restored).not.toHaveProperty(retiredTask);
    });
    it('abandons a retained copy restore when settings closes during the catalog lookup', async () => {
      const copy = await saveCopy('pvp', {
        ...tarkovStore.$state.pvp,
        taskCompletions: { [retiredTask]: { complete: true } },
      });
      let resolve!: (value: TaskIdAliases) => void;
      loadTaskIdAliases.mockReturnValueOnce(
        new Promise((done) => {
          resolve = done;
        })
      );
      const { useDataBackup } = await import('@/composables/useDataBackup');
      const scope = effectScope();
      const backup = scope.run(() => useDataBackup())!;
      const pending = backup.restoreSupersededProgress(copy.id);
      scope.stop();
      resolve(ledger);
      await expect(pending).rejects.toThrow(
        'settings.data_management.superseded_restore_unavailable'
      );
      expect(tarkovStore.$patch).not.toHaveBeenCalled();
    });
    it('abandons a retained restore when the same account returns during lookup', async () => {
      const copy = await saveCopy('pvp', {
        ...tarkovStore.$state.pvp,
        taskCompletions: { [retiredTask]: { complete: true } },
      });
      let resolve!: (value: TaskIdAliases) => void;
      loadTaskIdAliases.mockReturnValueOnce(
        new Promise((done) => {
          resolve = done;
        })
      );
      const { useDataBackup } = await import('@/composables/useDataBackup');
      const scope = effectScope();
      const backup = scope.run(() => useDataBackup())!;
      onTestFinished(() => scope.stop());
      const user = reactive(supabaseUser);
      const pending = backup.restoreSupersededProgress(copy.id);
      user.id = 'different';
      user.id = 'user-123';
      resolve(ledger);
      await expect(pending).rejects.toThrow(
        'settings.data_management.superseded_restore_unavailable'
      );
      expect(tarkovStore.$patch).not.toHaveBeenCalled();
    });
    it('keeps the current mode as a copy, then replaces only that mode', async () => {
      applyPatches();
      const restoredProgress = {
        ...tarkovStore.$state.pve,
        level: 33,
        progressEpoch: 2,
        taskCompletions: { restored: { complete: true } },
        apiUpdateHistory: [{ id: 'internal' }],
      } as unknown as UserProgressData;
      const copy = await saveCopy('pve', restoredProgress);
      tarkovStore.$state.pve = {
        ...tarkovStore.$state.pve,
        level: 7,
        progressEpoch: 5,
        taskCompletions: { replaced: { complete: true } },
      };
      const pvpBefore = structuredClone(tarkovStore.$state.pvp);
      const { restoreSupersededProgress } = await loadComposable();
      await restoreSupersededProgress(copy.id);
      expect(tarkovStore.$state.pve.level).toBe(33);
      expect(tarkovStore.$state.pve.taskCompletions).toEqual({ restored: { complete: true } });
      expect(tarkovStore.$state.pve.progressEpoch).toBe(6);
      expect(tarkovStore.$state.pve.apiUpdateHistory ?? []).toEqual([]);
      expect(tarkovStore.$state.pvp).toEqual(pvpBefore);
      const { listSupersededProgressCopies } = await import('@/stores/tarkov/supersededProgress');
      const copies = listSupersededProgressCopies('user-123');
      expect(copies).toHaveLength(2);
      expect(copies.some((kept) => kept.progress.level === 7 && kept.mode === 'pve')).toBe(true);
      expect(copies.some((kept) => kept.id === copy.id)).toBe(true);
    });
    it('changes nothing when the current progress cannot be kept first', async () => {
      const copy = await saveCopy('pve', { ...tarkovStore.$state.pve, level: 33 });
      tarkovStore.$state.pve = { ...tarkovStore.$state.pve, level: 7 };
      const retained = await import('@/stores/tarkov/supersededProgress');
      const save = vi.spyOn(retained, 'saveSupersededProgressCopy').mockReturnValue(null);
      try {
        const { restoreSupersededProgress } = await loadComposable();
        await expect(restoreSupersededProgress(copy.id)).rejects.toThrow(
          'settings.data_management.superseded_restore_keep_failed'
        );
        expect(tarkovStore.$patch).not.toHaveBeenCalled();
        expect(tarkovStore.$state.pve.level).toBe(7);
        expect(save).toHaveBeenCalledWith(
          'user-123',
          'pve',
          null,
          expect.objectContaining({ level: 7 })
        );
      } finally {
        save.mockRestore();
      }
    });
    it('refuses to restore while this browser cannot save progress', async () => {
      const copy = await saveCopy('pve', { ...tarkovStore.$state.pve, level: 33 });
      const storage = await import('@/stores/tarkov/localStorage');
      const blocked = vi.spyOn(storage, 'areActiveProgressWritesBlocked').mockReturnValue(true);
      try {
        const { restoreSupersededProgress } = await loadComposable();
        await expect(restoreSupersededProgress(copy.id)).rejects.toThrow(
          'settings.data_management.superseded_restore_unavailable'
        );
        expect(tarkovStore.$patch).not.toHaveBeenCalled();
        const { listSupersededProgressCopies } = await import('@/stores/tarkov/supersededProgress');
        expect(listSupersededProgressCopies('user-123')).toHaveLength(1);
      } finally {
        blocked.mockRestore();
      }
    });
    it.each([true, false])('handles Seasonal recovery when tracking is open: %s', async (open) => {
      tracking.seasonalOpen = open;
      onTestFinished(() => {
        tracking.seasonalOpen = true;
      });
      const { ACTIVE_SEASON_NUMBER } = await import('@/utils/constants');
      Object.assign(tarkovStore.$state, { seasonalSeasonNumber: ACTIVE_SEASON_NUMBER });
      const copy = await saveCopy(
        'seasonal',
        { ...tarkovStore.$state.pve, level: 19 },
        ACTIVE_SEASON_NUMBER
      );
      const { restoreSupersededProgress } = await loadComposable();
      if (!open) {
        await expect(restoreSupersededProgress(copy.id)).rejects.toThrow(
          'settings.data_management.superseded_seasonal_paused'
        );
        expect(tarkovStore.$patch).not.toHaveBeenCalled();
        return;
      }
      applyPatches();
      await restoreSupersededProgress(copy.id);
      expect(tarkovStore.$state.seasonal.level).toBe(19);
      expect(tarkovStore.$state.pve.level).not.toBe(19);
    });
    it('refuses copies from another season or account', async () => {
      const { ACTIVE_SEASON_NUMBER } = await import('@/utils/constants');
      const stale = await saveCopy('seasonal', tarkovStore.$state.pve, ACTIVE_SEASON_NUMBER - 1);
      const { restoreSupersededProgress, discardSupersededProgress } = await loadComposable();
      await expect(restoreSupersededProgress(stale.id)).rejects.toThrow(
        'settings.data_management.superseded_other_season'
      );
      expect(tarkovStore.$patch).not.toHaveBeenCalled();
      supabaseUser.id = 'user-other';
      await expect(restoreSupersededProgress(stale.id)).rejects.toThrow(
        'settings.data_management.superseded_copy_unavailable'
      );
      expect(() => discardSupersededProgress(stale.id)).toThrow(
        'settings.data_management.superseded_copy_unavailable'
      );
      supabaseUser.id = 'user-123';
      discardSupersededProgress(stale.id);
      const { listSupersededProgressCopies } = await import('@/stores/tarkov/supersededProgress');
      expect(listSupersededProgressCopies('user-123')).toEqual([]);
    });
  });
  describe('restoring a superseded-progress file', () => {
    const supersededFile = (copies: unknown[]) =>
      createFile(
        JSON.stringify({
          _format: 'tarkovtracker-superseded-progress',
          _version: 1,
          exportedAt: 1,
          copies,
        })
      );
    const fileCopy = (overrides: Record<string, unknown> = {}) => ({
      id: `exported-${String(overrides.mode ?? 'pvp')}-${String(overrides.supersededAt ?? 500)}`,
      mode: 'pvp',
      seasonNumber: null,
      supersededAt: 500,
      progress: { ...tarkovStore.$state.pvp, level: 21 },
      ...overrides,
    });
    it('adds a Seasonal copy of unknown season without making it restorable', async () => {
      const backup = await loadComposable();
      await backup.parseBackupFile(supersededFile([fileCopy({ mode: 'seasonal' })]));
      const { isRestorableSupersededCopy, listSupersededProgressCopies } =
        await import('@/stores/tarkov/supersededProgress');
      const copies = listSupersededProgressCopies('user-123');
      expect(copies).toMatchObject([{ mode: 'seasonal', seasonNumber: null }]);
      expect(copies.some(isRestorableSupersededCopy)).toBe(false);
    });
    it('adds every copy to this browser for review instead of applying it', async () => {
      const gtag = vi.fn();
      vi.stubGlobal('gtag', gtag);
      vi.stubGlobal('__ttGoogleAnalyticsReady', true);
      onTestFinished(() => {
        vi.unstubAllGlobals();
      });
      const backup = await loadComposable();
      const file = supersededFile([fileCopy(), fileCopy({ mode: 'pve' })]);
      await backup.parseBackupFile(file);
      expect(backup.importState.value).toBe('idle');
      expect(backup.recoveryCopiesImport.value).toEqual({ added: 2, alreadyPresent: 0 });
      await backup.parseBackupFile(file);
      expect(backup.recoveryCopiesImport.value).toEqual({ added: 0, alreadyPresent: 2 });
      expect(gtag.mock.calls.filter(([, name]) => name === 'progress_import_finished')).toEqual(
        Array.from({ length: 2 }, () => [
          'event',
          'progress_import_finished',
          {
            import_source: 'backup',
            import_surface: 'settings',
            save_result: 'recovery_copies_available',
          },
        ])
      );
      expect(tarkovStore.$patch).not.toHaveBeenCalled();
      const { listSupersededProgressCopies } = await import('@/stores/tarkov/supersededProgress');
      const copies = listSupersededProgressCopies('user-123');
      expect(copies.map((copy) => [copy.mode, copy.supersededAt, copy.progress.level])).toEqual([
        ['pvp', 500, 21],
        ['pve', 500, 21],
      ]);
    });
    it('skips copies already in this browser when the same file is restored again', async () => {
      const first = await loadComposable();
      await first.parseBackupFile(supersededFile([fileCopy(), fileCopy({ mode: 'pve' })]));
      const second = await loadComposable();
      await second.parseBackupFile(
        supersededFile([
          fileCopy(),
          fileCopy({ mode: 'pve' }),
          fileCopy({ supersededAt: 900, progress: { ...tarkovStore.$state.pvp, level: 55 } }),
        ])
      );
      expect(second.recoveryCopiesImport.value).toEqual({ added: 1, alreadyPresent: 2 });
      const { listSupersededProgressCopies } = await import('@/stores/tarkov/supersededProgress');
      expect(listSupersededProgressCopies('user-123')).toHaveLength(3);
    });
    it('keeps the exported id and skips repeated ids in one file', async () => {
      const backup = await loadComposable();
      await backup.parseBackupFile(
        supersededFile([
          fileCopy(),
          fileCopy({ progress: { ...tarkovStore.$state.pvp, level: 60 } }),
          fileCopy({ id: '../bad id', mode: 'pve' }),
        ])
      );
      expect(backup.recoveryCopiesImport.value).toEqual({ added: 2, alreadyPresent: 1 });
      const { listSupersededProgressCopies } = await import('@/stores/tarkov/supersededProgress');
      const ids = listSupersededProgressCopies('user-123').map((copy) => copy.id);
      expect(ids).toContain('exported-pvp-500');
      expect(ids).not.toContain('../bad id');
    });
    it('accepts a genuine export with more copies than the older-tab limit', async () => {
      const copies = Array.from({ length: 80 }, (_, index) =>
        fileCopy({
          supersededAt: 1000 + index,
          progress: { ...tarkovStore.$state.pvp, level: 1 + index },
        })
      );
      const backup = await loadComposable();
      await backup.parseBackupFile(supersededFile(copies));
      expect(backup.recoveryCopiesImport.value).toEqual({ added: 80, alreadyPresent: 0 });
    });
    it('reports how many copies fit when browser storage fills up', async () => {
      const retained = await import('@/stores/tarkov/supersededProgress');
      const saveAll = retained.saveSupersededProgressCopies;
      // Storage accepts the first copy and refuses the rest.
      const spy = vi
        .spyOn(retained, 'saveSupersededProgressCopies')
        .mockImplementationOnce(
          (owner, inputs) => saveAll(owner, inputs.slice(0, 1)) + inputs.length - 1
        );
      try {
        const backup = await loadComposable();
        await backup.parseBackupFile(supersededFile([fileCopy(), fileCopy({ mode: 'pve' })]));
        expect(backup.importState.value).toBe('error');
        expect(backup.importError.value).toBe(
          'settings.data_management.recovery_copies_add_failed'
        );
        expect(backup.recoveryCopiesImport.value).toBeNull();
        expect(retained.listSupersededProgressCopies('user-123')).toHaveLength(1);
      } finally {
        spy.mockRestore();
      }
    });
    it('refuses superseded files larger than a browser could have exported', async () => {
      const backup = await loadComposable();
      const file = supersededFile([fileCopy()]);
      Object.defineProperty(file, 'size', { value: 17 * 1024 * 1024 });
      await backup.parseBackupFile(file);
      expect(backup.importState.value).toBe('error');
      expect(backup.importError.value).toBe(
        'settings.data_management.superseded_archive_too_large'
      );
    });
    it('adds a file to the signed-out copies only, without applying it', async () => {
      supabaseUser.id = '';
      const backup = await loadComposable();
      await backup.parseBackupFile(supersededFile([fileCopy(), fileCopy({ mode: 'pve' })]));
      expect(backup.importError.value).toBeNull();
      expect(backup.recoveryCopiesImport.value).toEqual({ added: 2, alreadyPresent: 0 });
      expect(tarkovStore.$patch).not.toHaveBeenCalled();
      const { listSupersededProgressCopies } = await import('@/stores/tarkov/supersededProgress');
      expect(listSupersededProgressCopies('guest').map(({ mode }) => mode)).toEqual(['pvp', 'pve']);
      expect(listSupersededProgressCopies('user-123')).toEqual([]);
      await backup.parseBackupFile(supersededFile([fileCopy()]));
      expect(backup.recoveryCopiesImport.value).toEqual({ added: 0, alreadyPresent: 1 });
      supabaseUser.id = 'user-123';
      await expect(backup.restoreSupersededProgress('exported-pvp-500')).rejects.toThrow(
        'unavailable'
      );
    });
    it.each([
      ['another season', ACTIVE_SEASON_NUMBER + 1],
      ['an unknown season', null],
    ])('never restores a signed-out Seasonal copy from %s', async (_label, seasonNumber) => {
      supabaseUser.id = '';
      const before = JSON.stringify(tarkovStore.$state);
      const backup = await loadComposable();
      await backup.parseBackupFile(supersededFile([fileCopy({ mode: 'seasonal', seasonNumber })]));
      expect(backup.recoveryCopiesImport.value).toEqual({ added: 1, alreadyPresent: 0 });
      await expect(backup.restoreSupersededProgress('exported-seasonal-500')).rejects.toThrow(
        'superseded_other_season'
      );
      expect(tarkovStore.$patch).not.toHaveBeenCalled();
      expect(JSON.stringify(tarkovStore.$state)).toBe(before);
    });
    it('ignores an owner named inside a file and never writes to that account', async () => {
      supabaseUser.id = '';
      const { listSupersededProgressCopies } = await import('@/stores/tarkov/supersededProgress');
      const backup = await loadComposable();
      await backup.parseBackupFile(supersededFile([fileCopy({ ownerId: 'user-123' })]));
      expect(listSupersededProgressCopies('user-123')).toEqual([]);
      expect(listSupersededProgressCopies('guest')).toMatchObject([{ ownerId: 'guest' }]);
    });
    it('adds nothing when an account signs in while a signed-out file is read', async () => {
      supabaseUser.id = '';
      const { listSupersededProgressCopies } = await import('@/stores/tarkov/supersededProgress');
      const backup = await loadComposable();
      const pending = backup.parseBackupFile(supersededFile([fileCopy()]));
      supabaseUser.id = 'user-123';
      await pending;
      expect(backup.importError.value).toBe('settings.data_management.import_owner_changed');
      expect(listSupersededProgressCopies('user-123')).toEqual([]);
      expect(listSupersededProgressCopies('guest')).toEqual([]);
    });
    it.each([
      ['an empty copy list', []],
      ['an unknown mode', [fileCopy({ mode: 'arena' })]],
      ['a Seasonal copy with an invalid season', [fileCopy({ mode: 'seasonal', seasonNumber: 0 })]],
      ['invalid progress', [fileCopy({ progress: { pmcFaction: 'SCAV' } })]],
      ['a capture time past the Date range', [fileCopy({ supersededAt: 8_640_000_000_000_001 })]],
      ['a fractional capture time', [fileCopy({ supersededAt: 1.5 })]],
    ])('rejects a file with %s', async (_label, copies) => {
      const backup = await loadComposable();
      await backup.parseBackupFile(supersededFile(copies));
      expect(backup.importState.value).toBe('error');
      expect(backup.importError.value).toBe('settings.data_management.invalid_superseded_archive');
      const { listSupersededProgressCopies } = await import('@/stores/tarkov/supersededProgress');
      expect(listSupersededProgressCopies('user-123')).toEqual([]);
    });
  });
  it('redacts malformed and anonymous retained-copy storage keys in debug exports', async () => {
    const keys = [
      STORAGE_KEYS.progressBackupPrefix + 'anonymous',
      LEGACY_STORAGE_KEYS.progressBackupPrefix + 'legacy-owner_123',
      STORAGE_KEYS.progressBackupPrefix,
      STORAGE_KEYS.progressRecoveryPrefix,
      STORAGE_KEYS.progressSupersededPrefix,
      STORAGE_KEYS.progressSupersededPrefix + 'private-owner',
    ];
    for (const key of keys) localStorage.setItem(key, '{}');
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    const captured: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => {
      captured.push(blob);
      return 'blob:debug';
    });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      const { exportDebugSnapshot } = await loadComposable();
      await exportDebugSnapshot();
      const payload = JSON.parse(await captured[0]!.text());
      const exportedKeys = payload.storage.localStorageKeys as string[];
      expect(exportedKeys.some((key) => key.includes('owner:anonymous,createdAt:unknown'))).toBe(
        true
      );
      expect(exportedKeys.some((key) => key.includes('owner:unknown'))).toBe(true);
      expect(exportedKeys.some((key) => key.includes('copy:unknown'))).toBe(true);
      expect(exportedKeys.join(' ')).not.toContain('private-owner');
      expect(exportedKeys.join(' ')).not.toContain('legacy-owner');
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      click.mockRestore();
    }
  });
  describe('exportDebugSnapshot', () => {
    it.each([false, true])(
      'exports debug data without native writes (authority available: %s)',
      async (available) => {
        const authority = await import('@/stores/tarkov/progressAuthority');
        const read = vi
          .spyOn(authority, 'readCommittedProgressAuthority')
          .mockImplementation(async (observe) => {
            if (observe !== false || !available)
              throw new DOMException('unavailable', 'InvalidStateError');
            return { version: 1, revision: 0, raw: null, legacyRaw: null };
          });
        let artifact: Blob | undefined;
        const NativeURL = URL;
        vi.stubGlobal(
          'URL',
          class extends NativeURL {
            static override createObjectURL(value: Blob | MediaSource): string {
              if (value instanceof Blob) artifact = value;
              return 'blob:debug-unavailable';
            }
            static override revokeObjectURL(): void {}
          }
        );
        const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
        try {
          const backup = await loadComposable();
          await expect(backup.exportDebugSnapshot()).resolves.toBeUndefined();
          expect(read).toHaveBeenCalledWith(false);
          expect(click).toHaveBeenCalledOnce();
          expect(artifact).toBeDefined();
          expect(JSON.parse(await artifact!.text()).storage.progress).toBeNull();
          expect(backup.debugExportError.value).toBeNull();
        } finally {
          read.mockRestore();
          click.mockRestore();
          vi.unstubAllGlobals();
        }
      }
    );
    it('copies the same sanitized snapshot without downloading a file', async () => {
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      try {
        const { serializeDebugSnapshot, debugExportError } = await loadComposable();
        const text = await serializeDebugSnapshot();
        const json = JSON.parse(text) as DebugExportTestJson;
        expect(json._format).toBe('tarkovtracker-debug-export');
        expect(json.state.tarkov.pvp.displayName).toBeNull();
        expect(text).not.toContain('CurrentUser');
        expect(text).not.toContain('user-123');
        expect(click).not.toHaveBeenCalled();
        expect(debugExportError.value).toBeNull();
      } finally {
        click.mockRestore();
      }
    });
    it('records a debug export error when the snapshot cannot be built', async () => {
      const { serializeDebugSnapshot, debugExportError } = await loadComposable();
      const getCurrentGameMode = tarkovStore.getCurrentGameMode;
      tarkovStore.getCurrentGameMode = vi.fn(() => {
        throw new Error('store unavailable');
      });
      try {
        await expect(serializeDebugSnapshot()).rejects.toThrow('store unavailable');
        expect(debugExportError.value).toBe('Failed to export debug snapshot: store unavailable');
      } finally {
        tarkovStore.getCurrentGameMode = getCurrentGameMode;
      }
    });
    it('exports a sanitized debug snapshot without auth secrets or player identifiers', async () => {
      localStorage.setItem(
        STORAGE_KEYS.progress,
        JSON.stringify({
          _timestamp: 1700000000000,
          _userId: 'user-123',
          data: tarkovStore.$state,
        })
      );
      localStorage.setItem(
        STORAGE_KEYS.preferences,
        JSON.stringify({
          _timestamp: 1700000005000,
          _userId: 'user-123',
          data: preferencesStore.$state,
        })
      );
      localStorage.setItem('sb-localhost-auth-token', 'token-secret');
      localStorage.setItem(`${STORAGE_KEYS.progressBackupPrefix}user-123_1700000009999`, 'backup');
      localStorage.setItem(`${STORAGE_KEYS.progressRecoveryPrefix}user-123`, 'recovery');
      localStorage.setItem(`${STORAGE_KEYS.deviceDataRemovalIncompletePrefix}user-123`, 'user-123');
      localStorage.setItem(
        `${STORAGE_KEYS.progressQuarantinePrefix}opaque-copy_0`,
        '{opaque malformed bytes}'
      );
      localStorage.setItem(
        `${STORAGE_KEYS.progressSupersededPrefix}user-123_1700000009999_abcd`,
        'superseded'
      );
      sessionStorage.setItem(STORAGE_KEYS.sessionDataMigrated, 'true');
      window.history.replaceState(
        {},
        '',
        '/settings?tab=data&authorization_id=query-private&%43ODE=code-private&token=token-private&token=repeat-private#access_token=fragment-private'
      );
      let backupBlob: Blob | null = null;
      const hadCreateObjectURL = typeof URL.createObjectURL === 'function';
      const hadRevokeObjectURL = typeof URL.revokeObjectURL === 'function';
      if (!hadCreateObjectURL) {
        Object.defineProperty(URL, 'createObjectURL', {
          configurable: true,
          value: () => '',
          writable: true,
        });
      }
      if (!hadRevokeObjectURL) {
        Object.defineProperty(URL, 'revokeObjectURL', {
          configurable: true,
          value: () => undefined,
          writable: true,
        });
      }
      const createObjectURLSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation((object) => {
        if (object instanceof Blob) {
          backupBlob = object;
        }
        return 'blob:test-debug-url';
      });
      const revokeObjectURLSpy = vi
        .spyOn(URL, 'revokeObjectURL')
        .mockImplementation(() => undefined);
      const clickSpy = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);
      try {
        const { exportDebugSnapshot, debugExportError } = await loadComposable();
        await expect(exportDebugSnapshot()).resolves.toBeUndefined();
        expect(debugExportError.value).toBeNull();
        expect(backupBlob).toBeInstanceOf(Blob);
        const debugText = await backupBlob!.text();
        const debugJson = JSON.parse(debugText) as DebugExportTestJson;
        expect(debugJson._format).toBe('tarkovtracker-debug-export');
        expect(debugJson._version).toBe(2);
        expect(debugJson.summary).toEqual({
          gameMode: 'pvp',
          catalog: { gameMode: 'pvp', loading: false, taskCount: 2 },
          taskCount: 1,
          completedTaskCount: 1,
          failedTaskCount: 0,
          manualTaskCount: 0,
          automaticTaskCount: 0,
          tasks: [
            {
              id: 'task1',
              name: 'Debut',
              complete: true,
              failed: false,
              manual: undefined,
              prerequisiteIds: ['task0'],
              prerequisiteStates: { task0: { complete: false, failed: false } },
            },
          ],
        });
        expect(debugJson.auth).toEqual(
          expect.objectContaining({
            hasAuthSessionHint: true,
          })
        );
        expect(debugJson.runtime).toEqual(
          expect.objectContaining({
            path: '/settings',
            query: '',
            hash: '',
          })
        );
        for (const secret of [
          'query-private',
          'code-private',
          'token-private',
          'repeat-private',
          'fragment-private',
        ]) {
          expect(debugText).not.toContain(secret);
        }
        expect(debugJson.state.tarkov.tarkovUid).toBeNull();
        expect(debugJson.state.tarkov.pvp.displayName).toBeNull();
        expect(debugJson.state.preferences.taskUserView).toMatch(/^user:(sha256|fnv1a):/);
        const [teamHideKey] = Object.keys(debugJson.state.preferences.teamHide);
        expect(teamHideKey).toBeDefined();
        expect(debugJson.state.preferences.teamHide).toEqual({
          [teamHideKey!]: true,
        });
        expect(teamHideKey).toMatch(/^user:(sha256|fnv1a):/);
        expect(debugJson.state.preferences.taskFilterPresets[0]).toEqual(
          expect.objectContaining({
            name: 'Preset 1',
            settings: expect.objectContaining({
              taskUserView: expect.stringMatching(/^user:(sha256|fnv1a):/),
            }),
          })
        );
        expect(debugJson.storage.authStorageKeyCount).toBe(1);
        expect(debugJson.storage.localStorageKeys).not.toContain('sb-localhost-auth-token');
        expect(debugJson.storage.localStorageKeys.join('\n')).not.toContain('user-123');
        expect(debugJson.storage.localStorageKeys.join('\n')).not.toContain('progress_quarantine');
        const progressSnapshot = debugJson.storage.progress;
        expect(progressSnapshot).not.toBeNull();
        if (!progressSnapshot) {
          throw new Error('Expected progress snapshot to be present');
        }
        expect(typeof progressSnapshot.ownerMatchesCurrentUser).toBe('boolean');
        expect(progressSnapshot.ownerUserFingerprint).toMatch(/^(sha256|fnv1a):/);
        expect(debugJson.storage.progressBackups).toHaveLength(1);
        expect(debugJson.storage.progressBackups[0]).toBeDefined();
        expect(debugJson.storage.progressBackups[0]!.storageKey).toContain('{owner:');
        expect(debugText).not.toContain('player@example.com');
        expect(debugText).not.toContain('token-secret');
        expect(debugText).not.toContain('{opaque malformed bytes}');
        expect(debugText).not.toContain('user-123');
        expect(debugText).not.toContain('teammate-1');
        expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:test-debug-url');
        expect(clickSpy).toHaveBeenCalledOnce();
      } finally {
        createObjectURLSpy.mockRestore();
        revokeObjectURLSpy.mockRestore();
        clickSpy.mockRestore();
        if (!hadCreateObjectURL) {
          delete (URL as unknown as Record<string, unknown>).createObjectURL;
        }
        if (!hadRevokeObjectURL) {
          delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
        }
      }
    });
    it('exports debug snapshots even when persisted presets are malformed', async () => {
      preferencesStore.$state = {
        taskFilterPresets: [
          {
            id: 'preset-1',
            name: 'Broken Preset',
            settings: null,
          },
          'invalid-preset-entry',
        ],
        taskUserView: 'teammate-2',
        teamHide: {
          'teammate-1': true,
        },
      };
      localStorage.setItem(
        STORAGE_KEYS.preferences,
        JSON.stringify({
          _timestamp: 1700000005000,
          _userId: 'user-123',
          data: preferencesStore.$state,
        })
      );
      let backupBlob: Blob | null = null;
      const hadCreateObjectURL = typeof URL.createObjectURL === 'function';
      const hadRevokeObjectURL = typeof URL.revokeObjectURL === 'function';
      if (!hadCreateObjectURL) {
        Object.defineProperty(URL, 'createObjectURL', {
          configurable: true,
          value: () => '',
          writable: true,
        });
      }
      if (!hadRevokeObjectURL) {
        Object.defineProperty(URL, 'revokeObjectURL', {
          configurable: true,
          value: () => undefined,
          writable: true,
        });
      }
      const createObjectURLSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation((object) => {
        if (object instanceof Blob) {
          backupBlob = object;
        }
        return 'blob:test-malformed-preset-url';
      });
      const revokeObjectURLSpy = vi
        .spyOn(URL, 'revokeObjectURL')
        .mockImplementation(() => undefined);
      const clickSpy = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);
      try {
        const { exportDebugSnapshot, debugExportError } = await loadComposable();
        await expect(exportDebugSnapshot()).resolves.toBeUndefined();
        expect(debugExportError.value).toBeNull();
        expect(backupBlob).toBeInstanceOf(Blob);
        const debugJson = JSON.parse(await backupBlob!.text()) as DebugExportTestJson;
        expect(debugJson.state.preferences.taskFilterPresets).toEqual([
          expect.objectContaining({
            id: 'preset-1',
            name: 'Preset 1',
            settings: expect.objectContaining({
              taskUserView: null,
            }),
          }),
          expect.objectContaining({
            id: 'preset-2',
            name: 'Preset 2',
            settings: expect.objectContaining({
              taskUserView: null,
            }),
          }),
        ]);
        expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:test-malformed-preset-url');
        expect(clickSpy).toHaveBeenCalledOnce();
      } finally {
        createObjectURLSpy.mockRestore();
        revokeObjectURLSpy.mockRestore();
        clickSpy.mockRestore();
        if (!hadCreateObjectURL) {
          delete (URL as unknown as Record<string, unknown>).createObjectURL;
        }
        if (!hadRevokeObjectURL) {
          delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
        }
      }
    });
    it('exports debug snapshots with an empty preset list when persisted presets are not an array', async () => {
      preferencesStore.$state = {
        taskFilterPresets: 'invalid-preset-container',
        taskUserView: 'teammate-2',
        teamHide: {
          'teammate-1': true,
        },
      };
      localStorage.setItem(
        STORAGE_KEYS.preferences,
        JSON.stringify({
          _timestamp: 1700000005000,
          _userId: 'user-123',
          data: preferencesStore.$state,
        })
      );
      let backupBlob: Blob | null = null;
      const hadCreateObjectURL = typeof URL.createObjectURL === 'function';
      const hadRevokeObjectURL = typeof URL.revokeObjectURL === 'function';
      if (!hadCreateObjectURL) {
        Object.defineProperty(URL, 'createObjectURL', {
          configurable: true,
          value: () => '',
          writable: true,
        });
      }
      if (!hadRevokeObjectURL) {
        Object.defineProperty(URL, 'revokeObjectURL', {
          configurable: true,
          value: () => undefined,
          writable: true,
        });
      }
      const createObjectURLSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation((object) => {
        if (object instanceof Blob) {
          backupBlob = object;
        }
        return 'blob:test-invalid-preset-container-url';
      });
      const revokeObjectURLSpy = vi
        .spyOn(URL, 'revokeObjectURL')
        .mockImplementation(() => undefined);
      const clickSpy = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);
      try {
        const { exportDebugSnapshot, debugExportError } = await loadComposable();
        await expect(exportDebugSnapshot()).resolves.toBeUndefined();
        expect(debugExportError.value).toBeNull();
        expect(backupBlob).toBeInstanceOf(Blob);
        const debugJson = JSON.parse(await backupBlob!.text()) as DebugExportTestJson;
        expect(debugJson.state.preferences.taskFilterPresets).toEqual([]);
        expect(debugJson.storage.preferences).toEqual(
          expect.objectContaining({
            data: expect.objectContaining({
              taskFilterPresets: [],
            }),
          })
        );
        expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:test-invalid-preset-container-url');
        expect(clickSpy).toHaveBeenCalledOnce();
      } finally {
        createObjectURLSpy.mockRestore();
        revokeObjectURLSpy.mockRestore();
        clickSpy.mockRestore();
        if (!hadCreateObjectURL) {
          delete (URL as unknown as Record<string, unknown>).createObjectURL;
        }
        if (!hadRevokeObjectURL) {
          delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
        }
      }
    });
    it('exports legacy progress storage without crashing on pre-gamemode data', async () => {
      localStorage.setItem(
        STORAGE_KEYS.progress,
        JSON.stringify({
          displayName: 'Legacy Raider',
          gameEdition: 3,
          hideoutModules: {},
          hideoutParts: {},
          level: 14,
          pmcFaction: 'USEC',
          prestigeLevel: 2,
          progressEpoch: 7,
          skillOffsets: {},
          skills: { Endurance: 12 },
          storyChapters: {},
          taskCompletions: { task1: { complete: true, timestamp: 1000 } },
          taskObjectives: {},
          tarkovUid: 998877,
          traders: {},
        })
      );
      let backupBlob: Blob | null = null;
      const hadCreateObjectURL = typeof URL.createObjectURL === 'function';
      const hadRevokeObjectURL = typeof URL.revokeObjectURL === 'function';
      if (!hadCreateObjectURL) {
        Object.defineProperty(URL, 'createObjectURL', {
          configurable: true,
          value: () => '',
          writable: true,
        });
      }
      if (!hadRevokeObjectURL) {
        Object.defineProperty(URL, 'revokeObjectURL', {
          configurable: true,
          value: () => undefined,
          writable: true,
        });
      }
      const createObjectURLSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation((object) => {
        if (object instanceof Blob) {
          backupBlob = object;
        }
        return 'blob:test-legacy-debug-url';
      });
      const revokeObjectURLSpy = vi
        .spyOn(URL, 'revokeObjectURL')
        .mockImplementation(() => undefined);
      const clickSpy = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);
      try {
        const { exportDebugSnapshot, debugExportError } = await loadComposable();
        await expect(exportDebugSnapshot()).resolves.toBeUndefined();
        expect(debugExportError.value).toBeNull();
        expect(backupBlob).toBeInstanceOf(Blob);
        const debugText = await backupBlob!.text();
        const debugJson = JSON.parse(debugText) as DebugExportTestJson & {
          storage: DebugExportTestJson['storage'] & {
            progress: {
              data: {
                currentGameMode: string;
                gameEdition: number;
                pvp: {
                  displayName: string | null;
                  level: number;
                  prestigeLevel: number;
                };
              };
              format: string;
            };
          };
        };
        expect(debugJson.storage.progress.format).toBe('legacy');
        expect(debugJson.storage.progress.data.currentGameMode).toBe('pvp');
        expect(debugJson.storage.progress.data.gameEdition).toBe(3);
        expect(debugJson.storage.progress.data.pvp.level).toBe(14);
        expect(debugJson.storage.progress.data.pvp.prestigeLevel).toBe(2);
        expect(debugJson.storage.progress.data.pvp.displayName).toBeNull();
        expect(debugText).not.toContain('Legacy Raider');
        expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:test-legacy-debug-url');
        expect(clickSpy).toHaveBeenCalledOnce();
      } finally {
        createObjectURLSpy.mockRestore();
        revokeObjectURLSpy.mockRestore();
        clickSpy.mockRestore();
        if (!hadCreateObjectURL) {
          delete (URL as unknown as Record<string, unknown>).createObjectURL;
        }
        if (!hadRevokeObjectURL) {
          delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
        }
      }
    });
    it('marks JSON-valid but invalid persisted storage payloads as unparseable', async () => {
      localStorage.setItem(STORAGE_KEYS.progress, '123');
      localStorage.setItem(STORAGE_KEYS.preferences, '[]');
      let backupBlob: Blob | null = null;
      const hadCreateObjectURL = typeof URL.createObjectURL === 'function';
      const hadRevokeObjectURL = typeof URL.revokeObjectURL === 'function';
      if (!hadCreateObjectURL) {
        Object.defineProperty(URL, 'createObjectURL', {
          configurable: true,
          value: () => '',
          writable: true,
        });
      }
      if (!hadRevokeObjectURL) {
        Object.defineProperty(URL, 'revokeObjectURL', {
          configurable: true,
          value: () => undefined,
          writable: true,
        });
      }
      const createObjectURLSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation((object) => {
        if (object instanceof Blob) {
          backupBlob = object;
        }
        return 'blob:test-invalid-storage-url';
      });
      const revokeObjectURLSpy = vi
        .spyOn(URL, 'revokeObjectURL')
        .mockImplementation(() => undefined);
      const clickSpy = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);
      try {
        const { exportDebugSnapshot, debugExportError } = await loadComposable();
        await expect(exportDebugSnapshot()).resolves.toBeUndefined();
        expect(debugExportError.value).toBeNull();
        expect(backupBlob).toBeInstanceOf(Blob);
        const debugJson = JSON.parse(await backupBlob!.text()) as DebugExportTestJson;
        expect(debugJson.storage.progress).toEqual(
          expect.objectContaining({
            data: null,
            format: 'unparseable',
            ownerMatchesCurrentUser: null,
            ownerUserFingerprint: null,
          })
        );
        expect(debugJson.storage.preferences).toEqual(
          expect.objectContaining({
            data: null,
            format: 'unparseable',
            ownerMatchesCurrentUser: null,
            ownerUserFingerprint: null,
          })
        );
        expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:test-invalid-storage-url');
        expect(clickSpy).toHaveBeenCalledOnce();
      } finally {
        createObjectURLSpy.mockRestore();
        revokeObjectURLSpy.mockRestore();
        clickSpy.mockRestore();
        if (!hadCreateObjectURL) {
          delete (URL as unknown as Record<string, unknown>).createObjectURL;
        }
        if (!hadRevokeObjectURL) {
          delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
        }
      }
    });
  });
  describe('parseBackupFile', () => {
    it('rejects non-JSON files', async () => {
      const { parseBackupFile, importState, importError } = await loadComposable();
      await parseBackupFile(createFile('not json'));
      expect(importState.value).toBe('error');
      expect(importError.value).toBeTruthy();
    });
    it('rejects JSON without _format field', async () => {
      const { parseBackupFile, importState, importError } = await loadComposable();
      await parseBackupFile(createFile(JSON.stringify({ foo: 'bar' })));
      expect(importState.value).toBe('error');
      expect(importError.value).toContain('format');
    });
    it('rejects wrong _format value', async () => {
      const { parseBackupFile, importState, importError } = await loadComposable();
      await parseBackupFile(createFile(JSON.stringify({ _format: 'wrong', _version: 1 })));
      expect(importState.value).toBe('error');
      expect(importError.value).toContain('format');
    });
    it('rejects unsupported _version', async () => {
      const { parseBackupFile, importState, importError } = await loadComposable();
      await parseBackupFile(
        createFile(JSON.stringify({ _format: 'tarkovtracker-backup', _version: 999 }))
      );
      expect(importState.value).toBe('error');
      expect(importError.value).toContain('version');
    });
    it('rejects missing pvp/pve data', async () => {
      const { parseBackupFile, importState, importError } = await loadComposable();
      await parseBackupFile(
        createFile(
          JSON.stringify({
            _format: 'tarkovtracker-backup',
            _version: 1,
            currentGameMode: 'pvp',
            gameEdition: 1,
            tarkovUid: null,
          })
        )
      );
      expect(importState.value).toBe('error');
      expect(importError.value).toBeTruthy();
    });
    it('rejects invalid faction', async () => {
      const { parseBackupFile, importState, importError } = await loadComposable();
      await parseBackupFile(
        createFile(
          JSON.stringify({
            _format: 'tarkovtracker-backup',
            _version: 1,
            currentGameMode: 'pvp',
            gameEdition: 1,
            tarkovUid: null,
            pvp: {
              level: 1,
              pmcFaction: 'INVALID',
              displayName: null,
              taskCompletions: {},
              taskObjectives: {},
              hideoutParts: {},
              hideoutModules: {},
              traders: {},
              skills: {},
              prestigeLevel: 0,
              skillOffsets: {},
              storyChapters: {},
            },
            pve: {
              level: 1,
              pmcFaction: 'USEC',
              displayName: null,
              taskCompletions: {},
              taskObjectives: {},
              hideoutParts: {},
              hideoutModules: {},
              traders: {},
              skills: {},
              prestigeLevel: 0,
              skillOffsets: {},
              storyChapters: {},
            },
          })
        )
      );
      expect(importState.value).toBe('error');
      expect(importError.value).toContain('faction');
    });
    it('accepts valid backup and enters preview state', async () => {
      const validBackup = {
        _format: 'tarkovtracker-backup',
        _version: 1,
        exportedAt: Date.now(),
        appVersion: '1.8.2',
        currentGameMode: 'pvp',
        gameEdition: 3,
        tarkovUid: null,
        pvp: {
          level: 10,
          pmcFaction: 'USEC',
          displayName: 'Player',
          taskCompletions: { task1: { complete: true, timestamp: 1000 } },
          taskObjectives: {},
          hideoutParts: {},
          hideoutModules: {},
          traders: {},
          skills: { Endurance: 15 },
          prestigeLevel: 2,
          skillOffsets: {},
          storyChapters: {},
        },
        pve: {
          level: 1,
          pmcFaction: 'BEAR',
          displayName: null,
          taskCompletions: {},
          taskObjectives: {},
          hideoutParts: {},
          hideoutModules: {},
          traders: {},
          skills: {},
          prestigeLevel: 0,
          skillOffsets: {},
          storyChapters: {},
        },
      };
      const { parseBackupFile, importState, importPreview } = await loadComposable();
      await parseBackupFile(createFile(JSON.stringify(validBackup)));
      expect(importState.value).toBe('preview');
      expect(importPreview.value).not.toBeNull();
      expect(importPreview.value!.pvp.level).toBe(10);
      expect(importPreview.value!.pvp.faction).toBe('USEC');
      expect(importPreview.value!.pvp.taskCount).toBe(1);
      expect(importPreview.value!.pve.level).toBe(1);
      expect(importPreview.value!.gameEdition).toBe(3);
    });
    it('only exposes Seasonal backup data for the active season', async () => {
      const progress = {
        displayName: 'SeasonalPlayer',
        hideoutModules: {},
        hideoutParts: {},
        level: 12,
        pmcFaction: 'USEC',
        prestigeLevel: 0,
        skillOffsets: {},
        skills: {},
        storyChapters: {},
        taskCompletions: {},
        taskObjectives: {},
        traders: {},
      };
      const backup = {
        _format: 'tarkovtracker-backup',
        _version: 2,
        appVersion: '1.8.2',
        currentGameMode: 'seasonal',
        exportedAt: Date.now(),
        gameEdition: 3,
        pve: progress,
        pvp: progress,
        seasonNumber: ACTIVE_SEASON_NUMBER - 1,
        seasonal: progress,
        tarkovUid: null,
      };
      const { importPreview, importState, parseBackupFile } = await loadComposable();
      await parseBackupFile(createFile(JSON.stringify(backup)));
      expect(importState.value).toBe('preview');
      expect(importPreview.value?.seasonal).toBeNull();
    });
    it('clamps out-of-range values during sanitization', async () => {
      const backup = {
        _format: 'tarkovtracker-backup',
        _version: 1,
        exportedAt: Date.now(),
        appVersion: '1.8.2',
        currentGameMode: 'pvp',
        gameEdition: 3,
        tarkovUid: null,
        pvp: {
          level: -5,
          pmcFaction: 'USEC',
          displayName: null,
          taskCompletions: {},
          taskObjectives: {},
          hideoutParts: {},
          hideoutModules: {},
          traders: {},
          skills: { Endurance: 999 },
          prestigeLevel: 99,
          skillOffsets: {},
          storyChapters: {},
        },
        pve: {
          level: 1,
          pmcFaction: 'BEAR',
          displayName: null,
          taskCompletions: {},
          taskObjectives: {},
          hideoutParts: {},
          hideoutModules: {},
          traders: {},
          skills: {},
          prestigeLevel: 0,
          skillOffsets: {},
          storyChapters: {},
        },
      };
      const { parseBackupFile, confirmBackupImport, importPreview } = await loadComposable();
      await parseBackupFile(createFile(JSON.stringify(backup)));
      expect(importPreview.value!.pvp.level).toBe(1);
      expect(importPreview.value!.pvp.prestigeLevel).toBe(6);
      await confirmBackupImport({ pvp: true, pve: false });
      const patchFn = tarkovStore.$patch.mock.calls[0]![0] as (
        state: Record<string, unknown>
      ) => void;
      const mockState = {
        currentGameMode: 'pve',
        pvp: { level: 1, skills: {} },
        pve: { level: 1 },
        gameEdition: 1,
        tarkovUid: null,
      };
      patchFn(mockState);
      expect((mockState.pvp as Record<string, unknown>).skills).toEqual({ Endurance: 51 });
    });
    it('strips unknown keys from progress data', async () => {
      const backup = {
        _format: 'tarkovtracker-backup',
        _version: 1,
        exportedAt: Date.now(),
        appVersion: '1.8.2',
        currentGameMode: 'pvp',
        gameEdition: 1,
        tarkovUid: null,
        pvp: {
          level: 1,
          pmcFaction: 'USEC',
          displayName: null,
          taskCompletions: {},
          taskObjectives: {},
          hideoutParts: {},
          hideoutModules: {},
          traders: {},
          skills: {},
          prestigeLevel: 0,
          skillOffsets: {},
          storyChapters: {},
          _maliciousField: 'should be stripped',
          lastApiUpdate: { id: 'x', at: 1, source: 'api' },
        },
        pve: {
          level: 1,
          pmcFaction: 'BEAR',
          displayName: null,
          taskCompletions: {},
          taskObjectives: {},
          hideoutParts: {},
          hideoutModules: {},
          traders: {},
          skills: {},
          prestigeLevel: 0,
          skillOffsets: {},
          storyChapters: {},
        },
      };
      const { parseBackupFile, importState } = await loadComposable();
      await parseBackupFile(createFile(JSON.stringify(backup)));
      expect(importState.value).toBe('preview');
    });
  });
  describe('confirmBackupImport', () => {
    const validBackup = {
      _format: 'tarkovtracker-backup',
      _version: 1,
      exportedAt: Date.now(),
      appVersion: '1.8.2',
      currentGameMode: 'pve',
      gameEdition: 3,
      tarkovUid: 12345,
      pvp: {
        level: 10,
        pmcFaction: 'USEC',
        displayName: 'Player',
        taskCompletions: { task1: { complete: true, timestamp: 1000 } },
        taskObjectives: {},
        hideoutParts: {},
        hideoutModules: {},
        traders: {},
        skills: {},
        prestigeLevel: 2,
        progressEpoch: 2,
        skillOffsets: {},
        storyChapters: {},
      },
      pve: {
        level: 5,
        pmcFaction: 'BEAR',
        displayName: 'PvePlayer',
        taskCompletions: { task2: { complete: true, timestamp: 2000 } },
        taskObjectives: {},
        hideoutParts: {},
        hideoutModules: {},
        traders: {},
        skills: {},
        prestigeLevel: 0,
        progressEpoch: 1,
        skillOffsets: {},
        storyChapters: {},
      },
    };
    const oldQuestProgress = () =>
      ({
        ...validBackup.pvp,
        pmcFaction: 'USEC',
        taskCompletions: {
          [retiredTask]: { complete: false, timestamp: 90 },
          [canonicalTask]: { complete: true, timestamp: 30 },
          placeholder_unknown: { complete: true },
        },
        taskObjectives: {
          [retiredObjective]: { count: 4, timestamp: 90 },
          [canonicalObjective]: { count: 8, timestamp: 30 },
        },
        taskAvailability: {
          [retiredTask]: { requirements: '', timestamp: 3000 },
          [canonicalTask]: { requirements: 'old-confirmation', timestamp: 2000 },
          ...Object.fromEntries(
            Array.from({ length: 999 }, (_, index) => [
              'other-' + index,
              { requirements: 'confirmed', timestamp: index },
            ])
          ),
        },
      }) satisfies UserProgressData;
    const questFields = ({
      taskCompletions,
      taskObjectives,
      taskAvailability,
    }: UserProgressData) => ({ taskCompletions, taskObjectives, taskAvailability });
    it.each(['backup', 'device archive', 'flat recovery'] as const)(
      'preserves placeholder quest progress from %s through export and re-import',
      async (source) => {
        loadTaskIdAliases.mockResolvedValue(ledger);
        const pvp = oldQuestProgress();
        const ordinary = {
          ...validBackup,
          pvp,
          pve: { ...validBackup.pve, taskCompletions: { [retiredTask]: { complete: true } } },
          seasonal: { ...validBackup.pve, taskCompletions: { [retiredTask]: { complete: true } } },
          seasonNumber: ACTIVE_SEASON_NUMBER,
          seasonalSeasonNumber: ACTIVE_SEASON_NUMBER,
          _version: 2,
        };
        const archiveData = source === 'flat recovery' ? pvp : ordinary;
        const input =
          source === 'backup'
            ? ordinary
            : {
                _format: 'tarkovtracker-device-progress',
                _version: 1,
                current: JSON.stringify({ _userId: 'user-123', data: archiveData }),
              };
        tarkovStore.$patch
          .mockImplementationOnce((apply: (state: UserState) => void) => apply(tarkovStore.$state))
          .mockImplementationOnce((apply: (state: UserState) => void) => apply(tarkovStore.$state));
        const backup = await loadComposable();
        const file = createFile(JSON.stringify(input));
        await backup.parseBackupFile(file);
        expect(backup.importState.value).toBe('preview');
        await backup.confirmBackupImport({ pvp: true, pve: true, seasonal: true });
        expect(backup.importState.value).toBe('success');
        const restored = questFields(tarkovStore.$state.pvp);
        expect(restored.taskCompletions).toEqual({
          [canonicalTask]: { complete: false, timestamp: 90 },
          placeholder_unknown: { complete: true },
        });
        expect(restored.taskObjectives).toEqual({
          [canonicalObjective]: { count: 4, timestamp: 90 },
        });
        expect(Object.keys(restored.taskAvailability!)).toHaveLength(1000);
        expect(restored.taskAvailability).toMatchObject({
          [canonicalTask]: { requirements: '', timestamp: 3000 },
          'other-0': { requirements: 'confirmed', timestamp: 0 },
        });
        expect(restored.taskAvailability).not.toHaveProperty(retiredTask);
        if (source !== 'flat recovery') {
          expect(tarkovStore.$state.pve.taskCompletions).toEqual({
            [retiredTask]: { complete: true },
          });
          expect(tarkovStore.$state.seasonal.taskCompletions).toEqual({
            [ledger.modes['pvp-season'].tasks[retiredTask]!]: { complete: true },
          });
        }
        let blob: Blob | undefined;
        const create = vi.spyOn(URL, 'createObjectURL').mockImplementation((value) => {
          blob = value as Blob;
          return 'blob:quest-backup';
        });
        const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
        const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
        try {
          tarkovStore.getPvPProgressData.mockReturnValueOnce(tarkovStore.$state.pvp);
          tarkovStore.getPvEProgressData.mockReturnValueOnce(tarkovStore.$state.pve);
          tarkovStore.getSeasonalProgressData.mockReturnValueOnce(tarkovStore.$state.seasonal);
          await backup.exportProgress();
          const exported = await blob!.text();
          expect(questFields(JSON.parse(exported).pvp)).toEqual(restored);
          tarkovStore.$state.pvp = {
            ...tarkovStore.$state.pvp,
            taskCompletions: {},
            taskObjectives: {},
            taskAvailability: {},
          };
          await backup.parseBackupFile(createFile(exported));
          await backup.confirmBackupImport({ pvp: true, pve: false });
          expect(backup.importState.value).toBe('success');
          expect(questFields(tarkovStore.$state.pvp)).toEqual(restored);
        } finally {
          create.mockRestore();
          revoke.mockRestore();
          click.mockRestore();
        }
      }
    );
    it.each([true, false])(
      'exports existing quest data with catalog available: %s',
      async (online) => {
        if (online) loadTaskIdAliases.mockResolvedValue(ledger);
        else loadTaskIdAliases.mockRejectedValue(new Error('Catalog offline'));
        const original = oldQuestProgress();
        tarkovStore.getPvPProgressData.mockReturnValueOnce(original);
        let blob: Blob | undefined;
        const create = vi.spyOn(URL, 'createObjectURL').mockImplementation((value) => {
          blob = value as Blob;
          return 'blob:quest-backup';
        });
        const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
        const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
        try {
          const backup = await loadComposable();
          await backup.exportProgress();
          expect(loadTaskIdAliases).toHaveBeenCalledOnce();
          const exported = JSON.parse(await blob!.text());
          expect(exported.pvp.taskCompletions).toMatchObject({
            [online ? canonicalTask : retiredTask]: { complete: false, timestamp: 90 },
          });
          expect(exported.pvp.taskObjectives).toMatchObject({
            [online ? canonicalObjective : retiredObjective]: { count: 4, timestamp: 90 },
          });
          expect(exported.pvp.taskAvailability['other-0']).toEqual(
            online ? original.taskAvailability['other-0'] : undefined
          );
          expect(original.taskCompletions).toHaveProperty(retiredTask);
        } finally {
          create.mockRestore();
          revoke.mockRestore();
          click.mockRestore();
        }
      }
    );
    it('leaves active progress intact if the catalog cannot be loaded', async () => {
      loadTaskIdAliases.mockRejectedValue(new Error('Catalog offline'));
      const backup = await loadComposable();
      await backup.parseBackupFile(
        createFile(JSON.stringify({ ...validBackup, pvp: oldQuestProgress() }))
      );
      await backup.confirmBackupImport({ pvp: true, pve: true });
      expect(backup.importError.value).toBe(
        'settings.data_management.backup_alias_catalog_unavailable'
      );
      expect(tarkovStore.$patch).not.toHaveBeenCalled();
    });
    it('abandons a pending restore when the account changes during the alias lookup', async () => {
      let resolve!: (value: TaskIdAliases) => void;
      loadTaskIdAliases.mockReturnValueOnce(
        new Promise((done) => {
          resolve = done;
        })
      );
      const backup = await loadComposable();
      await backup.parseBackupFile(
        createFile(JSON.stringify({ ...validBackup, pvp: oldQuestProgress() }))
      );
      const pending = backup.confirmBackupImport({ pvp: true, pve: true });
      try {
        await vi.waitFor(() => expect(loadTaskIdAliases).toHaveBeenCalledOnce());
        supabaseUser.id = 'different';
        resolve(ledger);
        await pending;
        expect(backup.importError.value).toBe('settings.data_management.import_owner_changed');
        expect(tarkovStore.$patch).not.toHaveBeenCalled();
      } finally {
        resolve(ledger);
        supabaseUser.id = 'user-123';
      }
    });
    it('fails the backup restore if progress storage becomes blocked during the lookup', async () => {
      let resolve!: (value: TaskIdAliases) => void;
      loadTaskIdAliases.mockReturnValueOnce(
        new Promise((done) => {
          resolve = done;
        })
      );
      const storage = await import('@/stores/tarkov/localStorage');
      const blocked = vi.spyOn(storage, 'areActiveProgressWritesBlocked').mockReturnValue(false);
      const backup = await loadComposable();
      await backup.parseBackupFile(
        createFile(JSON.stringify({ ...validBackup, pvp: oldQuestProgress() }))
      );
      const pending = backup.confirmBackupImport({ pvp: true, pve: false });
      try {
        await vi.waitFor(() => expect(loadTaskIdAliases).toHaveBeenCalledOnce());
        blocked.mockReturnValue(true);
        resolve(ledger);
        await pending;
        expect(backup.importState.value).toBe('error');
        expect(backup.importError.value).toBe(
          'settings.data_management.superseded_restore_unavailable'
        );
        expect(tarkovStore.$patch).not.toHaveBeenCalled();
      } finally {
        resolve(ledger);
        blocked.mockRestore();
      }
    });
    it('reports the localized export error when the account changes during lookup', async () => {
      let resolve!: (value: TaskIdAliases) => void;
      loadTaskIdAliases.mockReturnValueOnce(
        new Promise((done) => {
          resolve = done;
        })
      );
      tarkovStore.getPvPProgressData.mockReturnValueOnce(oldQuestProgress());
      const backup = await loadComposable();
      const pending = backup.exportProgress();
      try {
        expect(loadTaskIdAliases).toHaveBeenCalledOnce();
        supabaseUser.id = 'different';
        resolve(ledger);
        await expect(pending).rejects.toThrow();
        expect(backup.exportError.value).toBe(
          'settings.data_management.backup_export_owner_changed'
        );
      } finally {
        resolve(ledger);
        supabaseUser.id = 'user-123';
      }
    });
    it('restores availability confirmations from a backup', async () => {
      const backup = structuredClone(validBackup) as typeof validBackup & {
        pvp: { taskAvailability?: unknown };
      };
      backup.pvp.taskAvailability = { task1: { requirements: 'sig', timestamp: 3000 } };
      const { parseBackupFile, confirmBackupImport } = await loadComposable();
      await parseBackupFile(createFile(JSON.stringify(backup)));
      await confirmBackupImport({ pvp: true, pve: false });
      const patchFn = tarkovStore.$patch.mock.calls[0]![0] as (
        state: Record<string, unknown>
      ) => void;
      const mockState = {
        currentGameMode: 'pve',
        pvp: { level: 1, progressEpoch: 5 } as Record<string, unknown>,
        pve: { level: 1, progressEpoch: 3 },
        gameEdition: 1,
        tarkovUid: null,
      };
      patchFn(mockState);
      expect(mockState.pvp.taskAvailability).toEqual({
        task1: { requirements: 'sig', timestamp: 3000 },
      });
    });
    it('imports saved mode levels and prestige while dropping stale XP offsets', async () => {
      const backup = structuredClone(validBackup);
      Object.assign(backup.pvp, { xpOffset: 999999, prestigeLevel: 3 });
      Object.assign(backup.pve, { xpOffset: 999999, prestigeLevel: 2 });
      const { parseBackupFile, confirmBackupImport } = await loadComposable();
      await parseBackupFile(createFile(JSON.stringify(backup)));
      await confirmBackupImport({ pvp: true, pve: true });
      const patchFn = tarkovStore.$patch.mock.calls[0]![0] as (
        state: Record<string, unknown>
      ) => void;
      const state = {
        currentGameMode: 'pvp',
        pvp: { level: 1 },
        pve: { level: 1 },
        gameEdition: 1,
        tarkovUid: null,
      };
      patchFn(state);
      expect(state.pvp).toMatchObject({ level: 10, prestigeLevel: 3 });
      expect(state.pve).toMatchObject({ level: 5, prestigeLevel: 2 });
      expect(state.pvp).not.toHaveProperty('xpOffset');
      expect(state.pve).not.toHaveProperty('xpOffset');
    });
    it('patches pvp data only when pvp selected', async () => {
      const { parseBackupFile, confirmBackupImport, importState } = await loadComposable();
      await parseBackupFile(createFile(JSON.stringify(validBackup)));
      await confirmBackupImport({ pvp: true, pve: false });
      expect(tarkovStore.$patch).toHaveBeenCalledOnce();
      expect(importState.value).toBe('success');
      const patchFn = tarkovStore.$patch.mock.calls[0]![0] as (
        state: Record<string, unknown>
      ) => void;
      const mockState = {
        currentGameMode: 'pve',
        pvp: { level: 1, progressEpoch: 5 },
        pve: { level: 1, progressEpoch: 3 },
        gameEdition: 1,
        tarkovUid: null,
      };
      patchFn(mockState);
      expect(mockState.pvp.level).toBe(10);
      expect(mockState.pvp.progressEpoch).toBe(6);
      expect(mockState.pve.level).toBe(1);
      expect(mockState.gameEdition).toBe(1);
      expect(mockState.tarkovUid).toBeNull();
      expect(mockState.currentGameMode).toBe('pvp');
    });
    it('patches pve data only when pve selected', async () => {
      const { parseBackupFile, confirmBackupImport } = await loadComposable();
      await parseBackupFile(createFile(JSON.stringify(validBackup)));
      await confirmBackupImport({ pvp: false, pve: true });
      const patchFn = tarkovStore.$patch.mock.calls[0]![0] as (
        state: Record<string, unknown>
      ) => void;
      const mockState = {
        currentGameMode: 'pvp',
        pvp: { level: 1, progressEpoch: 5 },
        pve: { level: 1, progressEpoch: 3 },
        gameEdition: 1,
        tarkovUid: null,
      };
      patchFn(mockState);
      expect(mockState.pvp.level).toBe(1);
      expect(mockState.pve.level).toBe(5);
      expect(mockState.pve.progressEpoch).toBe(4);
      expect(mockState.gameEdition).toBe(1);
      expect(mockState.tarkovUid).toBeNull();
      expect(mockState.currentGameMode).toBe('pve');
    });
    it('patches both modes when both selected', async () => {
      const { parseBackupFile, confirmBackupImport } = await loadComposable();
      await parseBackupFile(createFile(JSON.stringify(validBackup)));
      await confirmBackupImport({ pvp: true, pve: true });
      const patchFn = tarkovStore.$patch.mock.calls[0]![0] as (
        state: Record<string, unknown>
      ) => void;
      const mockState = {
        currentGameMode: 'pvp',
        pvp: { level: 1, progressEpoch: 5 },
        pve: { level: 1, progressEpoch: 7 },
        gameEdition: 1,
        tarkovUid: null,
      };
      patchFn(mockState);
      expect(mockState.pvp.level).toBe(10);
      expect(mockState.pve.level).toBe(5);
      expect(mockState.pvp.progressEpoch).toBe(6);
      expect(mockState.pve.progressEpoch).toBe(8);
      expect(mockState.gameEdition).toBe(3);
      expect(mockState.tarkovUid).toBe(12345);
      expect(mockState.currentGameMode).toBe('pve');
    });
    it('does not activate Seasonal when its historical progress was not imported', async () => {
      const historicalSeasonBackup = {
        ...validBackup,
        _version: 2,
        currentGameMode: 'seasonal',
        seasonNumber: ACTIVE_SEASON_NUMBER - 1,
        seasonal: validBackup.pvp,
      };
      const { parseBackupFile, confirmBackupImport } = await loadComposable();
      await parseBackupFile(createFile(JSON.stringify(historicalSeasonBackup)));
      await confirmBackupImport({ pvp: true, pve: true, seasonal: true });
      const patchFn = tarkovStore.$patch.mock.calls[0]![0] as (
        state: Record<string, unknown>
      ) => void;
      const mockState = {
        currentGameMode: 'pve',
        gameEdition: 1,
        pvp: { level: 1, progressEpoch: 5 },
        pve: { level: 1, progressEpoch: 7 },
        seasonal: { level: 30, progressEpoch: 2 },
        tarkovUid: null,
      };
      patchFn(mockState);
      expect(mockState.currentGameMode).toBe('pvp');
      expect(mockState.seasonal).toEqual({ level: 30, progressEpoch: 2 });
    });
    it('falls back to PvP when a stale Seasonal backup is selected without PvE', async () => {
      const historicalSeasonBackup = {
        ...validBackup,
        _version: 2,
        currentGameMode: 'seasonal',
        seasonNumber: ACTIVE_SEASON_NUMBER - 1,
        seasonal: validBackup.pvp,
      };
      const { parseBackupFile, confirmBackupImport } = await loadComposable();
      await parseBackupFile(createFile(JSON.stringify(historicalSeasonBackup)));
      await confirmBackupImport({ pvp: true, pve: false, seasonal: true });
      const patchFn = tarkovStore.$patch.mock.calls[0]![0] as (
        state: Record<string, unknown>
      ) => void;
      const mockState = {
        currentGameMode: 'pve',
        gameEdition: 1,
        pvp: { level: 1, progressEpoch: 5 },
        pve: { level: 7 },
        seasonal: { level: 30 },
        tarkovUid: 67890,
      };
      patchFn(mockState);
      expect(mockState.currentGameMode).toBe('pvp');
      expect(mockState.gameEdition).toBe(1);
      expect(mockState.tarkovUid).toBe(67890);
      expect(mockState.seasonal).toEqual({ level: 30 });
    });
    it.each(['pvp', 'pve'] as const)(
      'ignores legacy tarkovUidMode=%s metadata in backup payloads',
      async (legacyMode) => {
        const legacyBackup = {
          ...validBackup,
          tarkovUidMode: legacyMode,
        };
        const { parseBackupFile, confirmBackupImport } = await loadComposable();
        await parseBackupFile(createFile(JSON.stringify(legacyBackup)));
        await confirmBackupImport({ pvp: true, pve: true });
        const patchFn = tarkovStore.$patch.mock.calls[0]![0] as (
          state: Record<string, unknown>
        ) => void;
        const mockState = {
          currentGameMode: 'pvp',
          gameEdition: 1,
          pvp: { level: 1, progressEpoch: 5 },
          pve: { level: 1, progressEpoch: 7 },
          tarkovUid: null,
        };
        patchFn(mockState);
        expect(mockState.tarkovUid).toBe(12345);
        expect(mockState.currentGameMode).toBe('pve');
        expect(mockState).not.toHaveProperty('tarkovUidMode');
      }
    );
    it('does nothing when not in preview state', async () => {
      const { confirmBackupImport } = await loadComposable();
      await confirmBackupImport({ pvp: true, pve: true });
      expect(tarkovStore.$patch).not.toHaveBeenCalled();
    });
  });
  describe('resetImport', () => {
    it('resets state back to idle', async () => {
      const { parseBackupFile, resetImport, importState, importPreview, importError } =
        await loadComposable();
      const validBackup = {
        _format: 'tarkovtracker-backup',
        _version: 1,
        exportedAt: Date.now(),
        appVersion: '1.8.2',
        currentGameMode: 'pvp',
        gameEdition: 1,
        tarkovUid: null,
        pvp: {
          level: 1,
          pmcFaction: 'USEC',
          displayName: null,
          taskCompletions: {},
          taskObjectives: {},
          hideoutParts: {},
          hideoutModules: {},
          traders: {},
          skills: {},
          prestigeLevel: 0,
          skillOffsets: {},
          storyChapters: {},
        },
        pve: {
          level: 1,
          pmcFaction: 'BEAR',
          displayName: null,
          taskCompletions: {},
          taskObjectives: {},
          hideoutParts: {},
          hideoutModules: {},
          traders: {},
          skills: {},
          prestigeLevel: 0,
          skillOffsets: {},
          storyChapters: {},
        },
      };
      await parseBackupFile(createFile(JSON.stringify(validBackup)));
      expect(importState.value).toBe('preview');
      resetImport();
      expect(importState.value).toBe('idle');
      expect(importPreview.value).toBeNull();
      expect(importError.value).toBeNull();
    });
  });
});
describe('older-tab recovery review', () => {
  it('does not report a new import failure when accounts change after success', async () => {
    const scope = effectScope();
    const backup = scope.run(() => useDataBackup())!;
    try {
      const raw = JSON.stringify({ _userId: 'user-123', data: tarkovStore.$state });
      await backup.parseBackupFile(
        createFile(
          JSON.stringify({
            _format: 'tarkovtracker-device-progress',
            _version: 1,
            current: raw,
          })
        )
      );
      await backup.confirmBackupImport({ pvp: true, pve: true });
      expect(backup.importState.value).toBe('success');
      reactive(supabaseUser).id = 'different';
      expect(backup.importState.value).toBe('idle');
      expect(backup.importError.value).toBeNull();
    } finally {
      scope.stop();
      supabaseUser.id = 'user-123';
    }
  });
  it.each(['onerror', 'onmessageerror'] as const)(
    'does not strand archive selection after worker %s',
    async (event) => {
      let worker!: TestBackupWorker;
      vi.stubGlobal(
        'Worker',
        vi.fn(function () {
          worker = new TestBackupWorker();
          return worker;
        })
      );
      const backup = useDataBackup();
      const raw = JSON.stringify({ _userId: 'user-123', data: tarkovStore.$state });
      await backup.parseBackupFile(
        createFile(
          JSON.stringify({ _format: 'tarkovtracker-device-progress', _version: 1, current: raw })
        )
      );
      worker[event]?.();
      await backup.reviewRecoveryArchiveEntry(0);
      expect(backup.importState.value).toBe('error');
      expect(backup.importError.value).toBeTruthy();
      expect(backup.recoveryArchiveEntries.value).toEqual([]);
    }
  );
  it.each(['success', 'failure'] as const)(
    'ignores an obsolete retained-copy read %s after a newer file preview',
    async (outcome) => {
      const backup = useDataBackup();
      const raw = (level: number) =>
        JSON.stringify({
          _userId: 'user-123',
          data: { ...tarkovStore.$state, pvp: { ...tarkovStore.$state.pvp, level } },
        });
      const record = {
        version: 1 as const,
        revision: 0,
        raw: null,
        legacyRaw: null,
        legacyUpdates: [raw(10)],
      };
      let settle!: () => void;
      const read = vi.spyOn(progressAuthority, 'readCommittedProgressAuthority').mockReturnValue(
        new Promise((resolve, reject) => {
          settle = () =>
            outcome === 'success' ? resolve(record) : reject(new Error('Delayed read failure'));
        })
      );
      const owned = vi
        .spyOn(progressAuthority, 'ownedLegacyUpdates')
        .mockReturnValue(record.legacyUpdates);
      try {
        const pending = backup.reviewOlderTabProgress(0);
        await backup.parseBackupFile(
          createFile(
            JSON.stringify({
              _format: 'tarkovtracker-device-progress',
              _version: 1,
              current: raw(42),
            })
          )
        );
        settle();
        await pending;
        expect(backup.importState.value).toBe('preview');
        expect(backup.importPreview.value?.pvp.level).toBe(42);
        expect(backup.importError.value).toBeNull();
        tarkovStore.$patch.mockClear();
        await backup.confirmBackupImport({ pvp: true, pve: false });
        const patch = tarkovStore.$patch.mock.calls[0]![0] as (state: UserState) => void;
        const target = structuredClone(tarkovStore.$state);
        patch(target);
        expect(target.pvp.level).toBe(42);
      } finally {
        read.mockRestore();
        owned.mockRestore();
      }
    }
  );
  it('does not restore a retained-copy preview after cancellation', async () => {
    const backup = useDataBackup();
    const raw = JSON.stringify({ _userId: 'user-123', data: tarkovStore.$state });
    const record = {
      version: 1 as const,
      revision: 0,
      raw: null,
      legacyRaw: null,
      legacyUpdates: [raw],
    };
    let finish!: (value: typeof record) => void;
    const read = vi.spyOn(progressAuthority, 'readCommittedProgressAuthority').mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const owned = vi.spyOn(progressAuthority, 'ownedLegacyUpdates').mockReturnValue([raw]);
    try {
      const pending = backup.reviewOlderTabProgress(0);
      backup.resetImport();
      finish(record);
      await pending;
      expect(backup.importState.value).toBe('idle');
      expect(backup.importPreview.value).toBeNull();
    } finally {
      read.mockRestore();
      owned.mockRestore();
    }
  });
  it('removes archive entry controls after a successful confirmed import releases its worker', async () => {
    const backup = useDataBackup();
    const raw = JSON.stringify({ _userId: 'user-123', data: tarkovStore.$state });
    await backup.parseBackupFile(
      createFile(
        JSON.stringify({ _format: 'tarkovtracker-device-progress', _version: 1, current: raw })
      )
    );
    expect(backup.recoveryArchiveEntries.value).toHaveLength(1);
    await backup.confirmBackupImport({ pvp: true, pve: true });
    expect(backup.importState.value).toBe('success');
    expect(backup.recoveryArchiveEntries.value).toEqual([]);
    expect(backup.selectedRecoveryArchiveEntry.value).toBeNull();
  });
  it.each(['cancel', 'owner'] as const)(
    'never applies a selected snapshot after %s during transfer',
    async (action) => {
      const backup = useDataBackup();
      const raw = JSON.stringify({ _userId: 'user-123', data: tarkovStore.$state });
      await backup.parseBackupFile(
        createFile(
          JSON.stringify({ _format: 'tarkovtracker-device-progress', _version: 1, current: raw })
        )
      );
      const original = TestBackupWorker.prototype.postMessage;
      let resume!: () => Promise<void>;
      const delivery = vi
        .spyOn(TestBackupWorker.prototype, 'postMessage')
        .mockImplementation(function (this: TestBackupWorker, message) {
          if (message.command.op !== 'read') return original.call(this, message);
          resume = () => original.call(this, message);
          return Promise.resolve();
        });
      tarkovStore.$patch.mockClear();
      const pending = backup.confirmBackupImport({ pvp: true, pve: true });
      expect(backup.importState.value).toBe('parsing');
      if (action === 'cancel') backup.resetImport();
      else supabaseUser.id = 'different';
      delivery.mockRestore();
      try {
        await resume();
        await pending;
        expect(tarkovStore.$patch).not.toHaveBeenCalled();
        expect(backup.importState.value).toBe(action === 'cancel' ? 'idle' : 'error');
      } finally {
        supabaseUser.id = 'user-123';
      }
    }
  );
  it('terminates pending parsing when its Vue scope is disposed', async () => {
    const scope = effectScope();
    const backup = scope.run(() => useDataBackup())!;
    const file = { size: 100, text: () => new Promise<string>(() => {}) } as File;
    const pending = backup.parseBackupFile(file);
    expect(backup.importState.value).toBe('parsing');
    scope.stop();
    await pending;
    expect(backup.importState.value).toBe('idle');
  });
  it('rejects worker startup failure without falling back to a main-thread file read', async () => {
    vi.stubGlobal(
      'Worker',
      vi.fn(function () {
        throw new Error('Worker unavailable');
      })
    );
    const text = vi.fn();
    const backup = useDataBackup();
    await backup.parseBackupFile({ size: 100, text } as unknown as File);
    expect(backup.importState.value).toBe('error');
    expect(text).not.toHaveBeenCalled();
  });
  it('ignores a replaced file read even when the old read finishes last', async () => {
    const backup = useDataBackup();
    const raw = (level: number) =>
      JSON.stringify({
        _format: 'tarkovtracker-device-progress',
        _version: 1,
        current: JSON.stringify({
          _userId: 'user-123',
          data: { ...tarkovStore.$state, pvp: { ...tarkovStore.$state.pvp, level } },
        }),
      });
    let finish!: (text: string) => void;
    const first = backup.parseBackupFile({
      size: 100,
      text: () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    } as File);
    await backup.parseBackupFile(createFile(raw(9)));
    finish(raw(42));
    await first;
    expect(backup.importPreview.value?.pvp.level).toBe(9);
  });
  it('does not resurrect a cancelled file read', async () => {
    const backup = useDataBackup();
    const raw = JSON.stringify({ _userId: 'user-123', data: tarkovStore.$state });
    let finish!: (text: string) => void;
    const file = {
      size: 100,
      text: () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    } as File;
    const pending = backup.parseBackupFile(file);
    backup.resetImport();
    finish(JSON.stringify({ _format: 'tarkovtracker-device-progress', _version: 1, current: raw }));
    await pending;
    expect(backup.importState.value).toBe('idle');
    expect(backup.importPreview.value).toBeNull();
  });
  it('imports an owned exported archive larger than the ordinary backup limit', async () => {
    const raw =
      JSON.stringify({ _userId: 'user-123', data: tarkovStore.$state }) +
      ' '.repeat(6 * 1024 * 1024);
    const file = new File(
      [
        JSON.stringify({
          _format: 'tarkovtracker-device-progress',
          _version: 1,
          current: raw,
          original: raw,
          older_tab_edits: [],
        }),
      ],
      'recovery.json'
    );
    expect(file.size).toBeGreaterThan(5 * 1024 * 1024);
    const backup = useDataBackup();
    await backup.parseBackupFile(file);
    expect(backup.importState.value).toBe('preview');
    expect(backup.recoveryArchiveEntries.value).toHaveLength(2);
  });
  it('previews an owned partial mode archive with a default for the missing mode', async () => {
    const { pve: _pve, ...partial } = tarkovStore.$state;
    const backup = useDataBackup();
    await backup.parseBackupFile(
      createFile(
        JSON.stringify({
          _format: 'tarkovtracker-device-progress',
          _version: 1,
          current: JSON.stringify({ _userId: 'user-123', data: partial }),
          original: null,
          older_tab_edits: [],
        })
      )
    );
    expect(backup.importState.value).toBe('preview');
    expect(backup.importPreview.value?.pve).toBeDefined();
  });
  it('rejects malformed present mode data instead of silently replacing it with defaults', async () => {
    const backup = useDataBackup();
    await backup.parseBackupFile(
      createFile(
        JSON.stringify({
          _format: 'tarkovtracker-device-progress',
          _version: 1,
          current: JSON.stringify({
            _userId: 'user-123',
            data: { ...tarkovStore.$state, pvp: null },
          }),
          original: null,
          older_tab_edits: [],
        })
      )
    );
    expect(backup.importState.value).toBe('error');
  });
  it('rejects oversized archive input before reading any bytes', async () => {
    const file = { size: 128 * 1024 * 1024 + 1, text: vi.fn() } as unknown as File;
    const backup = useDataBackup();
    await backup.parseBackupFile(file);
    expect(backup.importState.value).toBe('error');
    expect(file.text).not.toHaveBeenCalled();
  });
  it('keeps the ordinary backup size limit when large device archives are supported', async () => {
    const file = new File(
      [
        JSON.stringify({
          ...tarkovStore.$state,
          _format: 'tarkovtracker-backup',
          _version: 1,
          exportedAt: Date.now(),
          appVersion: 'test',
          padding: ' '.repeat(5 * 1024 * 1024),
        }),
      ],
      'backup.json'
    );
    const backup = useDataBackup();
    await backup.parseBackupFile(file);
    expect(backup.importState.value).toBe('error');
    expect(backup.importError.value).toBe('Backup file is too large (max 5 MB)');
  });
  it('previews every owned archive entry, defaults to the latest older edit without current, and never applies automatically', async () => {
    const raw = (level: number, owner = 'user-123') =>
      JSON.stringify({
        _userId: owner,
        data: { ...tarkovStore.$state, pvp: { ...tarkovStore.$state.pvp, level } },
      });
    const older = [raw(20), raw(25), raw(99, 'foreign')];
    const backup = useDataBackup();
    tarkovStore.$patch.mockClear();
    await backup.parseBackupFile(
      createFile(
        JSON.stringify({
          _format: 'tarkovtracker-device-progress',
          _version: 1,
          current: null,
          original: raw(10),
          older_tab_edits: older,
        })
      )
    );
    expect(backup.importState.value).toBe('preview');
    expect(backup.importPreview.value?.pvp.level).toBe(25);
    expect(backup.recoveryArchiveEntries.value).toEqual([
      { kind: 'original', index: 0 },
      { kind: 'older', index: 0 },
      { kind: 'older', index: 1 },
    ]);
    await backup.reviewRecoveryArchiveEntry(0);
    expect(backup.importPreview.value?.pvp.level).toBe(10);
    await backup.reviewRecoveryArchiveEntry(1);
    expect(backup.importPreview.value?.pvp.level).toBe(20);
    expect(tarkovStore.$patch).not.toHaveBeenCalled();
    expect(older).toHaveLength(3);
    await backup.reviewRecoveryArchiveEntry(99);
    expect(backup.importError.value).toBe('settings.data_management.older_edit_unavailable');
    expect(backup.importState.value).toBe('error');
    expect(backup.importPreview.value).toBeNull();
  });
  it.each([null, '', JSON.stringify({ _userId: 'foreign' })])(
    'rejects excessive recovery slots before processing any entry (%s)',
    async (slot) => {
      const good = JSON.stringify({ _userId: 'user-123', data: tarkovStore.$state });
      const backup = useDataBackup();
      const parse = vi.spyOn(JSON, 'parse');
      try {
        await backup.parseBackupFile(
          createFile(
            JSON.stringify({
              _format: 'tarkovtracker-device-progress',
              _version: 1,
              current: good,
              original: null,
              older_tab_edits: Array(65).fill(slot),
            })
          )
        );
        expect(backup.importState.value).toBe('error');
        expect(backup.importError.value).toBe('settings.data_management.invalid_device_archive');
        expect(parse).not.toHaveBeenCalledWith(good);
        expect(tarkovStore.$patch).not.toHaveBeenCalled();
      } finally {
        parse.mockRestore();
      }
    }
  );
  it('previews archives at the recovery slot limit', async () => {
    const good = JSON.stringify({ _userId: 'user-123', data: tarkovStore.$state });
    const backup = useDataBackup();
    await backup.parseBackupFile(
      createFile(
        JSON.stringify({
          _format: 'tarkovtracker-device-progress',
          _version: 1,
          current: good,
          original: null,
          older_tab_edits: Array(64).fill(good),
        })
      )
    );
    expect(backup.importState.value).toBe('preview');
    expect(backup.recoveryArchiveEntries.value).toHaveLength(65);
    expect(tarkovStore.$patch).not.toHaveBeenCalled();
  });
  it('rejects malformed selected recovery and owner changes without discarding other archive entries', async () => {
    const good = JSON.stringify({ _userId: 'user-123', data: tarkovStore.$state });
    const malformed = JSON.stringify({ _userId: 'user-123', data: { gameEdition: 99 } });
    const backup = useDataBackup();
    await backup.parseBackupFile(
      createFile(
        JSON.stringify({
          _format: 'tarkovtracker-device-progress',
          _version: 1,
          current: good,
          original: malformed,
          older_tab_edits: [good],
        })
      )
    );
    await backup.reviewRecoveryArchiveEntry(1);
    expect(backup.importState.value).toBe('error');
    expect(backup.recoveryArchiveEntries.value).toHaveLength(3);
    await backup.reviewRecoveryArchiveEntry(2);
    expect(backup.importState.value).toBe('preview');
    supabaseUser.id = 'different';
    try {
      await backup.reviewRecoveryArchiveEntry(0);
      expect(backup.importError.value).toBe('settings.data_management.import_owner_changed');
      expect(backup.importState.value).toBe('error');
    } finally {
      supabaseUser.id = 'user-123';
    }
  });
  it('rejects an oversized recovery export before download or cleanup confirmation', async () => {
    const raw = JSON.stringify({ _userId: 'user-123', data: tarkovStore.$state });
    const read = vi.spyOn(progressAuthority, 'readCommittedProgressAuthority').mockResolvedValue({
      version: 1,
      revision: 1,
      raw,
      legacyRaw: raw,
    });
    const blob = vi.spyOn(Blob.prototype, 'size', 'get').mockReturnValue(128 * 1024 * 1024 + 1);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:recovery'),
      revokeObjectURL: vi.fn(),
    });
    try {
      const backup = useDataBackup();
      await expect(backup.exportDeviceProgressRecovery()).rejects.toThrow(
        'recovery_archive_too_large'
      );
      expect(click).not.toHaveBeenCalled();
      expect(backup.recoveryExportPending.value).toBe(false);
      await expect(backup.confirmRecoveryArchiveSaved()).rejects.toThrow(
        'settings.data_management.recovery_archive_download_required'
      );
    } finally {
      read.mockRestore();
      blob.mockRestore();
      click.mockRestore();
      vi.unstubAllGlobals();
    }
  });
  it('aborts archive export when the account changes during the authority read', async () => {
    const read = vi
      .spyOn(progressAuthority, 'readCommittedProgressAuthority')
      .mockImplementation(async () => {
        supabaseUser.id = 'different';
        return { version: 1, revision: 1, raw: null, legacyRaw: null };
      });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const createObjectURL = vi.fn(() => 'blob:recovery');
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL: vi.fn() });
    try {
      const backup = useDataBackup();
      await expect(backup.exportDeviceProgressRecovery()).rejects.toThrow(
        'settings.data_management.recovery_owner_changed'
      );
      expect(createObjectURL).not.toHaveBeenCalled();
      expect(click).not.toHaveBeenCalled();
      expect(backup.recoveryExportPending.value).toBe(false);
    } finally {
      supabaseUser.id = 'user-123';
      read.mockRestore();
      click.mockRestore();
      vi.unstubAllGlobals();
    }
  });
  it('binds saved-file confirmation to the exported owner and copies rather than newer recovery', async () => {
    const raw = JSON.stringify({ _userId: 'user-123', data: tarkovStore.$state });
    const read = vi
      .spyOn(progressAuthority, 'readCommittedProgressAuthority')
      .mockResolvedValue({ version: 1, revision: 1, raw, legacyRaw: raw });
    const copies = [raw];
    const owned = vi.spyOn(progressAuthority, 'exportableLegacyUpdates').mockReturnValue(copies);
    const clear = vi.spyOn(progressAuthority, 'discardExportedLegacyProgress').mockResolvedValue();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:recovery'),
      revokeObjectURL: vi.fn(),
    });
    try {
      const backup = useDataBackup();
      await expect(backup.confirmRecoveryArchiveSaved()).rejects.toThrow(
        'settings.data_management.recovery_archive_download_required'
      );
      await backup.exportDeviceProgressRecovery();
      expect(clear).not.toHaveBeenCalled();
      copies.push('newer-copy');
      supabaseUser.id = 'different';
      await expect(backup.confirmRecoveryArchiveSaved()).rejects.toThrow(
        'settings.data_management.recovery_owner_changed'
      );
      expect(clear).not.toHaveBeenCalled();
      supabaseUser.id = 'user-123';
      await backup.confirmRecoveryArchiveSaved();
      expect(clear).toHaveBeenCalledWith('user-123', [raw]);
      expect(backup.recoveryExportPending.value).toBe(false);
    } finally {
      supabaseUser.id = 'user-123';
      read.mockRestore();
      owned.mockRestore();
      clear.mockRestore();
      click.mockRestore();
      vi.unstubAllGlobals();
    }
  });
  it('rejects excessive recovery export without creating a discard receipt', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const read = vi
      .spyOn(progressAuthority, 'readCommittedProgressAuthority')
      .mockResolvedValue({ version: 1, revision: 1, raw: null, legacyRaw: null });
    const copies = Array(65).fill('copy');
    const owned = vi.spyOn(progressAuthority, 'exportableLegacyUpdates').mockReturnValue(copies);
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:recovery'),
      revokeObjectURL: vi.fn(),
    });
    try {
      const backup = useDataBackup();
      await expect(backup.exportDeviceProgressRecovery()).rejects.toThrow(
        'settings.data_management.invalid_device_archive'
      );
      expect(URL.createObjectURL).not.toHaveBeenCalled();
      expect(backup.recoveryExportPending.value).toBe(false);
      await expect(backup.confirmRecoveryArchiveSaved()).rejects.toThrow(
        'settings.data_management.recovery_archive_download_required'
      );
      expect(copies).toHaveLength(65);
    } finally {
      click.mockRestore();
      read.mockRestore();
      owned.mockRestore();
      vi.unstubAllGlobals();
    }
  });
  it.each([
    [1, null, 'empty_device_archive'],
    [2, null, 'invalid_device_archive'],
    [1, 42, 'invalid_device_archive'],
    [1, 'not-json', 'invalid_device_archive'],
  ])('explains an unpreviewable device archive (%s, %s)', async (version, current, error) => {
    const backup = useDataBackup();
    const before = JSON.stringify(tarkovStore.$state);
    await backup.parseBackupFile(
      createFile(
        JSON.stringify({ _format: 'tarkovtracker-device-progress', _version: version, current })
      )
    );
    expect(backup.importState.value).toBe('error');
    expect(backup.importError.value).toBe(`settings.data_management.${error}`);
    expect(JSON.stringify(tarkovStore.$state)).toBe(before);
  });
  it('migrates a pre-mode flat recovery archive into preview without applying it', async () => {
    const flat = { ...tarkovStore.$state.pvp, gameEdition: 2, level: 36 };
    const backup = useDataBackup();
    const before = JSON.stringify(tarkovStore.$state);
    await backup.parseBackupFile(
      createFile(
        JSON.stringify({
          _format: 'tarkovtracker-device-progress',
          _version: 1,
          current: JSON.stringify({ _userId: 'user-123', data: flat }),
        })
      )
    );
    expect(backup.importState.value).toBe('preview');
    expect(backup.importPreview.value?.pvp.level).toBe(36);
    expect(JSON.stringify(tarkovStore.$state)).toBe(before);
  });
  it('migrates an owned flat older-tab snapshot without applying it', async () => {
    const raw = JSON.stringify({
      _userId: 'user-123',
      data: { ...tarkovStore.$state.pvp, level: 37 },
    });
    const read = vi.spyOn(progressAuthority, 'readCommittedProgressAuthority').mockResolvedValue({
      version: 1,
      revision: 1,
      raw: null,
      legacyRaw: null,
      legacyUpdates: [raw],
    });
    const owned = vi.spyOn(progressAuthority, 'ownedLegacyUpdates').mockReturnValue([raw]);
    try {
      const backup = useDataBackup();
      await backup.reviewOlderTabProgress(0);
      expect(backup.importState.value).toBe('preview');
      expect(backup.importPreview.value?.pvp.level).toBe(37);
    } finally {
      read.mockRestore();
      owned.mockRestore();
    }
  });
  it.each([false, true])(
    'requires saved-file confirmation after export (download failure: %s)',
    async (fails) => {
      const raw = JSON.stringify({ _userId: 'user-123', data: tarkovStore.$state });
      const read = vi.spyOn(progressAuthority, 'readCommittedProgressAuthority').mockResolvedValue({
        version: 1,
        revision: 1,
        raw,
        legacyRaw: raw,
        legacyUpdates: [raw],
      });
      const owned = vi.spyOn(progressAuthority, 'exportableLegacyUpdates').mockReturnValue([raw]);
      const clear = vi
        .spyOn(progressAuthority, 'discardExportedLegacyProgress')
        .mockResolvedValue();
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      vi.stubGlobal('URL', {
        createObjectURL: vi.fn(() => {
          if (fails) throw new Error('download unavailable');
          return 'blob:recovery';
        }),
        revokeObjectURL: vi.fn(),
      });
      try {
        const backup = useDataBackup();
        const exportResult = backup.exportDeviceProgressRecovery();
        if (fails) {
          await expect(exportResult).rejects.toThrow('download unavailable');
          expect(clear).not.toHaveBeenCalled();
        } else {
          await exportResult;
          expect(read).toHaveBeenCalledWith(false);
          expect(owned).toHaveBeenCalledWith(expect.any(Object), 'user-123');
          expect(click).toHaveBeenCalledOnce();
          expect(clear).not.toHaveBeenCalled();
          expect(backup.recoveryExportPending.value).toBe(true);
          await backup.confirmRecoveryArchiveSaved();
          expect(clear).toHaveBeenCalledWith('user-123', [raw]);
          expect(click.mock.invocationCallOrder[0]).toBeLessThan(
            clear.mock.invocationCallOrder[0]!
          );
        }
      } finally {
        vi.unstubAllGlobals();
        read.mockRestore();
        owned.mockRestore();
        clear.mockRestore();
        click.mockRestore();
      }
    }
  );
  const ownedRaw = () => JSON.stringify({ _userId: 'user-123', data: tarkovStore.$state });
  it('keeps explicitly selected ordinary backups portable across a delayed file read', async () => {
    const content = JSON.stringify({
      ...tarkovStore.$state,
      _format: 'tarkovtracker-backup',
      _version: 1,
      exportedAt: Date.now(),
      appVersion: 'test',
    });
    const file = createFile(content);
    let resume!: (value: string) => void;
    const text = vi.spyOn(file, 'text').mockReturnValue(
      new Promise((resolve) => {
        resume = resolve;
      })
    );
    const backup = useDataBackup();
    tarkovStore.$patch.mockClear();
    const parsing = backup.parseBackupFile(file);
    supabaseUser.id = 'different';
    try {
      resume(content);
      await parsing;
      expect(backup.importState.value).toBe('preview');
      await backup.confirmBackupImport({ pvp: true, pve: true });
      expect(tarkovStore.$patch).toHaveBeenCalledOnce();
      expect(backup.importState.value).toBe('success');
    } finally {
      resume(content);
      supabaseUser.id = 'user-123';
      text.mockRestore();
    }
  });
  it.each(['different', null])(
    'abandons an older-tab native read after auth changes to %s',
    async (nextOwner) => {
      const raw = ownedRaw();
      const record = {
        version: 1 as const,
        revision: 0,
        raw: null,
        legacyRaw: null,
        legacyUpdates: [raw],
      };
      let resume!: (value: typeof record) => void;
      const held = new Promise<typeof record>((resolve) => {
        resume = resolve;
      });
      const read = vi
        .spyOn(progressAuthority, 'readCommittedProgressAuthority')
        .mockReturnValue(held);
      const owned = vi.spyOn(progressAuthority, 'ownedLegacyUpdates');
      const backup = useDataBackup();
      const before = JSON.stringify(tarkovStore.$state);
      tarkovStore.$patch.mockClear();
      const previewing = backup.reviewOlderTabProgress(0);
      supabaseUser.id = nextOwner;
      try {
        resume(record);
        await previewing;
        await backup.confirmBackupImport({ pvp: true, pve: true });
        expect(owned).not.toHaveBeenCalled();
        expect(tarkovStore.$patch).not.toHaveBeenCalled();
        expect(JSON.stringify(tarkovStore.$state)).toBe(before);
        expect(record.legacyUpdates).toEqual([raw]);
        expect(backup.importState.value).toBe('error');
        expect(backup.importError.value).toBe('settings.data_management.import_owner_changed');
      } finally {
        resume(record);
        supabaseUser.id = 'user-123';
        read.mockRestore();
        owned.mockRestore();
      }
    }
  );
  it('does not relabel an older-tab preview when File.text crosses an account switch', async () => {
    const raw = ownedRaw();
    const record = {
      version: 1 as const,
      revision: 0,
      raw: null,
      legacyRaw: null,
      legacyUpdates: [raw],
    };
    const read = vi
      .spyOn(progressAuthority, 'readCommittedProgressAuthority')
      .mockResolvedValue(record);
    const owned = vi.spyOn(progressAuthority, 'ownedLegacyUpdates').mockReturnValue([raw]);
    let resume!: () => void;
    const held = new Promise<void>((resolve) => {
      resume = resolve;
    });
    const originalText = File.prototype.text;
    const text = vi.spyOn(File.prototype, 'text').mockImplementation(async function (this: File) {
      const content = await originalText.call(this);
      await held;
      return content;
    });
    const backup = useDataBackup();
    const before = JSON.stringify(tarkovStore.$state);
    tarkovStore.$patch.mockClear();
    const previewing = backup.reviewOlderTabProgress(0);
    try {
      await vi.waitFor(() => expect(owned).toHaveBeenCalled());
      supabaseUser.id = 'different';
      resume();
      await previewing;
      await backup.confirmBackupImport({ pvp: true, pve: true });
      expect(tarkovStore.$patch).not.toHaveBeenCalled();
      expect(JSON.stringify(tarkovStore.$state)).toBe(before);
      expect(record.legacyUpdates).toEqual([raw]);
      expect(backup.importState.value).toBe('error');
    } finally {
      resume();
      supabaseUser.id = 'user-123';
      text.mockRestore();
      read.mockRestore();
      owned.mockRestore();
    }
  });
  it.each([
    ['archive', 'different'],
    ['archive', null],
    ['older-tab', 'different'],
    ['older-tab', null],
  ])(
    'rejects a recovery preview after the signed-in account changes (%s, %s)',
    async (source, nextOwner) => {
      const backup = useDataBackup();
      const raw = ownedRaw();
      const record = {
        version: 1 as const,
        revision: 0,
        raw: null,
        legacyRaw: null,
        legacyUpdates: [raw],
      };
      const read = vi
        .spyOn(progressAuthority, 'readCommittedProgressAuthority')
        .mockResolvedValue(record);
      const owned = vi.spyOn(progressAuthority, 'ownedLegacyUpdates').mockReturnValue([raw]);
      const clear = vi.spyOn(progressAuthority, 'discardExportedLegacyProgress');
      const archive = JSON.stringify({
        _format: 'tarkovtracker-device-progress',
        _version: 1,
        current: raw,
        original: null,
        older_tab_edits: [],
      });
      const file = createFile(archive);
      if (source === 'archive') await backup.parseBackupFile(file);
      else await backup.reviewOlderTabProgress(0);
      expect(backup.importState.value).toBe('preview');
      const before = JSON.stringify(tarkovStore.$state);
      tarkovStore.$patch.mockClear();
      supabaseUser.id = nextOwner;
      try {
        await backup.confirmBackupImport({ pvp: true, pve: true });
        expect(tarkovStore.$patch).not.toHaveBeenCalled();
        expect(JSON.stringify(tarkovStore.$state)).toBe(before);
        expect(backup.importState.value).toBe('error');
        expect(backup.importPreview.value).toBeNull();
        expect(backup.importError.value).toBe('settings.data_management.import_owner_changed');
        expect(record.legacyUpdates).toEqual([raw]);
        expect(await file.text()).toBe(archive);
        expect(clear).not.toHaveBeenCalled();
      } finally {
        supabaseUser.id = 'user-123';
        read.mockRestore();
        owned.mockRestore();
        clear.mockRestore();
      }
    }
  );
  it('previews an owned edit without applying it', async () => {
    tarkovStore.$patch.mockClear();
    const raw = ownedRaw();
    const read = vi.spyOn(progressAuthority, 'readCommittedProgressAuthority').mockResolvedValue({
      version: 1,
      revision: 0,
      raw: null,
      legacyRaw: null,
      legacyUpdates: [raw],
    });
    const owned = vi.spyOn(progressAuthority, 'ownedLegacyUpdates').mockReturnValue([raw]);
    const before = JSON.stringify(tarkovStore.$state);
    const backup = useDataBackup();
    await backup.reviewOlderTabProgress(0);
    expect(owned).toHaveBeenCalledWith(expect.anything(), 'user-123');
    expect(backup.importState.value).toBe('preview');
    expect(backup.importPreview.value).not.toBeNull();
    expect(JSON.stringify(tarkovStore.$state)).toBe(before);
    expect(tarkovStore.$patch).not.toHaveBeenCalled();
    expect(read.mock.results).toHaveLength(1);
    read.mockRestore();
    owned.mockRestore();
  });
  it('imports the committed snapshot from a device recovery archive into preview', async () => {
    const backup = useDataBackup();
    await backup.parseBackupFile(
      createFile(
        JSON.stringify({
          _format: 'tarkovtracker-device-progress',
          _version: 1,
          current: ownedRaw(),
          original: null,
          older_tab_edits: [],
        })
      )
    );
    expect(backup.importState.value).toBe('preview');
    expect(backup.importPreview.value?.pvp.level).toBe(tarkovStore.$state.pvp.level);
  });
  it.each([-1, 0, 1, 0.5])('rejects unavailable owned index %s', async (index) => {
    const owned = vi.spyOn(progressAuthority, 'ownedLegacyUpdates').mockReturnValue([]);
    const backup = useDataBackup();
    await backup.reviewOlderTabProgress(index);
    expect(backup.importState.value).toBe('error');
    expect(backup.importPreview.value).toBeNull();
    expect(backup.importError.value).toBe('settings.data_management.older_edit_unavailable');
    owned.mockRestore();
  });
  it.each([
    new Error('raw database error'),
    new DOMException('native read failed', 'UnknownError'),
    'unavailable',
  ])('translates older-copy read failure %s', async (error) => {
    const read = vi
      .spyOn(progressAuthority, 'readCommittedProgressAuthority')
      .mockRejectedValue(error);
    const backup = useDataBackup();
    await backup.reviewOlderTabProgress(0);
    expect(backup.importError.value).toBe('settings.data_management.older_edit_read_failed');
    read.mockRestore();
  });
  it.each(['{broken', '{}', JSON.stringify({ ...tarkovStore.$state, gameEdition: 99 })])(
    'rejects malformed or unsupported recovery without changing archived bytes',
    async (raw) => {
      const copies = [raw];
      const owned = vi.spyOn(progressAuthority, 'ownedLegacyUpdates').mockReturnValue(copies);
      const before = JSON.stringify(tarkovStore.$state);
      const backup = useDataBackup();
      await backup.reviewOlderTabProgress(0);
      expect(backup.importState.value).toBe('error');
      expect(backup.importPreview.value).toBeNull();
      expect(copies).toEqual([raw]);
      expect(JSON.stringify(tarkovStore.$state)).toBe(before);
      owned.mockRestore();
    }
  );
});
vi.mock('@/stores/tarkov/progressAuthority', async () => {
  const { createProgressPolicyAuthority } = await import('#tests/test-helpers/progressAuthority');
  return createProgressPolicyAuthority();
});
