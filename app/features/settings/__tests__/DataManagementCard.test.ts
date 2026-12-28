import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { IDBFactory } from 'fake-indexeddb';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { ref, type Ref } from 'vue';
import { clearEftLogAccountNameCache } from '@/composables/useEftLogAccountNames';
import { useRememberedEftLogsFolder } from '@/composables/useRememberedEftLogsFolder';
import BackupRestoreCard from '@/features/settings/BackupRestoreCard.vue';
import DataManagementCard from '@/features/settings/DataManagementCard.vue';
import EftLogImportCard from '@/features/settings/EftLogImportCard.vue';
import TarkovDevImportCard from '@/features/settings/TarkovDevImportCard.vue';
import TarkovDevModeReadyBody from '@/features/settings/TarkovDevModeReadyBody.vue';
import TarkovDevModeStatusBody from '@/features/settings/TarkovDevModeStatusBody.vue';
import { useEftLogLiveSyncStore } from '@/stores/useEftLogLiveSyncStore';
import { ACTIVE_SEASON } from '@/utils/constants';
import {
  createEftLogImportSelection,
  type EftLogImportSelection,
} from '@/utils/eft-logs/importPreview';
import { parseEftLogsForQuestImport } from '@/utils/eft-logs/questParser';
import {
  isTarkovDevPrestigeChoiceResolved,
  type TarkovDevPrestigeChoice,
} from '@/utils/tarkovDevProfileParser';
/** Paused by default: most cases below cover the break between seasons. */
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
const {
  backupFns,
  backupState,
  eftLogsFns,
  eftLogsState,
  tarkovDevFns,
  tarkovDevState,
  toastAddMock,
  tarkovStoreState,
  mockLogger,
  turnstileState,
} = vi.hoisted(() => ({
  turnstileState: {
    enabled: false,
    getToken: vi.fn(async (): Promise<string | null> => null),
    reset: vi.fn(),
    solved: { __v_isRef: true as const, value: true as boolean },
  },
  backupFns: {
    confirmBackupImport: vi.fn(async () => undefined),
    exportDebugSnapshot: vi.fn(async () => undefined),
    serializeDebugSnapshot: vi.fn(async () => '{"_format":"tarkovtracker-debug-export"}'),
    copyToClipboard: vi.fn(async (text: string | Promise<string>, _options?: unknown) => {
      await text;
      return true;
    }),
    exportProgress: vi.fn(async () => undefined),
    exportDeviceProgressRecovery: vi.fn(async () => {
      backupState.recoveryExportPending.value = true;
    }),
    confirmRecoveryArchiveSaved: vi.fn(async () => undefined),
    reviewRecoveryArchiveEntry: vi.fn(),
    reviewOlderTabProgress: vi.fn(async () => undefined),
    parseBackupFile: vi.fn(async () => undefined),
    resetImport: vi.fn(),
  },
  backupState: {
    restoringSupersededProgress: {} as Ref<boolean>,
    recoveryExportPending: {} as Ref<boolean>,
    recoveryArchiveEntries: {} as Ref<Array<{ kind: string; index: number }>>,
    selectedRecoveryArchiveEntry: {} as Ref<number | null>,
    legacyProgressRecoveryCount: { __v_isRef: true as const, value: 0 },
    legacyProgressRecoveryOverflow: { __v_isRef: true as const, value: false },
    recoveryCopiesImport: {
      __v_isRef: true as const,
      value: null as { added: number; alreadyPresent: number } | null,
    },
    debugExportError: { __v_isRef: true as const, value: null as string | null },
    exportError: { __v_isRef: true as const, value: null as string | null },
    importError: { __v_isRef: true as const, value: null as string | null },
    importPreview: { __v_isRef: true as const, value: null as Record<string, unknown> | null },
    importState: {} as Ref<'idle' | 'parsing' | 'preview' | 'success' | 'error'>,
  },
  tarkovDevFns: {
    confirmImport: vi.fn(async () => undefined),
    confirmMultiImport: vi.fn<
      (modes: Array<'pvp' | 'pve' | 'seasonal'>) => Promise<Array<'pvp' | 'pve' | 'seasonal'>>
    >(async (modes) => modes),
    parseFile: vi.fn(async () => undefined),
    parseProfileUrl: vi.fn<
      (
        profileUrl: string,
        options?: { fresh?: boolean; turnstileToken?: string | null }
      ) => Promise<{
        mode: 'pvp' | 'pve' | 'seasonal' | null;
        profileJsonUrl: string;
        tarkovUid: number;
      } | null>
    >(async () => null),
    parseProfileModes: vi.fn<
      (
        profileUrl: string,
        modes: Array<'pvp' | 'pve' | 'seasonal'>,
        options?: { allowStale?: boolean; fresh?: boolean; turnstileToken?: string | null }
      ) => Promise<Record<string, unknown> | null>
    >(async () => null),
    refetchPreviewMode: vi.fn<
      (
        mode: 'pvp' | 'pve' | 'seasonal',
        options?: { allowStale?: boolean; fresh?: boolean; turnstileToken?: string | null }
      ) => Promise<boolean>
    >(async () => true),
    reset: vi.fn(),
    setError: vi.fn<(message: string) => void>(),
    setPrestigeChoice: vi.fn((mode: string, choice: string | null) => {
      const { [mode]: _previous, ...rest } = tarkovDevState.prestigeChoices.value;
      tarkovDevState.prestigeChoices.value = choice ? { ...rest, [mode]: choice } : rest;
    }),
    prestigeMismatchFor: vi.fn<
      (
        mode: string,
        data: { prestigeLevel?: number }
      ) => { importedLevel: number; trackerLevel: number } | null
    >(() => null),
  },
  tarkovDevState: {
    importError: { __v_isRef: true as const, value: null as string | null },
    importErrorCode: { __v_isRef: true as const, value: null as string | null },
    importErrorMeta: {
      __v_isRef: true as const,
      value: null as Record<string, number> | null,
    },
    isImporting: { __v_isRef: true as const, value: false },
    prestigeChoices: {} as Ref<Record<string, string>>,
    loggedIn: true,
    previewData: { __v_isRef: true as const, value: null as Record<string, unknown> | null },
    multiPreview: { __v_isRef: true as const, value: null as Record<string, unknown> | null },
    importState: {
      __v_isRef: true as const,
      value: 'idle' as 'idle' | 'loading' | 'preview' | 'success' | 'error',
    },
  },
  eftLogsFns: {
    confirmImport: vi.fn(async () => undefined),
    getCatalogTasks: vi.fn<() => Array<{ id: string; name?: string }>>(() => []),
    parseDirectoryHandle: vi.fn(async () => undefined),
    parseFile: vi.fn(async () => undefined),
    parseFiles: vi.fn(async () => undefined),
    reset: vi.fn(),
    setIncludedVersions: vi.fn(),
    setAccount: vi.fn(),
    setSelection: vi.fn(),
    savePrestigeStart: vi.fn(async (_mode: string) => true),
  },
  eftLogsState: {
    selection: {} as Ref<EftLogImportSelection>,
    isParsing: {} as Ref<boolean>,
    parseProgress: {} as Ref<{ bytesRead: number; totalBytes: number }>,
    lastScanMeta: {
      __v_isRef: true as const,
      value: { isIncremental: false, skippedOlderSessions: 0, totalSessionFolders: 0 },
    },
    isImporting: {} as Ref<boolean>,
    needsSaveRetry: { __v_isRef: true as const, value: false },
    importError: { __v_isRef: true as const, value: null as string | null },
    previewData: {} as Ref<Record<string, unknown> | null>,
    previewLevels: null as Partial<Record<'pvp' | 'pve' | 'seasonal', number>> | null,
    prestigeCutoffs: {
      __v_isRef: true as const,
      value: {} as Partial<Record<'pvp' | 'pve' | 'seasonal', number>>,
    },
    importState: {
      __v_isRef: true as const,
      value: 'idle' as 'idle' | 'preview' | 'success' | 'error',
    },
  },
  toastAddMock: vi.fn(),
  mockLogger: {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
  tarkovStoreState: {
    currentMode: 'pvp' as 'pvp' | 'pve' | 'seasonal',
    pvpCompletions: {} as Record<
      string,
      { active?: boolean; complete?: boolean; failed?: boolean }
    >,
    setTarkovUid: vi.fn<(uid: number | null) => void>(),
    tarkovUid: null as number | null,
    prestigeLevels: { pvp: 0, pve: 0, seasonal: 0 },
  },
}));
mockNuxtImport('useToast', () => () => ({
  add: toastAddMock,
}));
vi.mock('@/utils/logger', () => ({
  logger: mockLogger,
}));
vi.mock('@/composables/useTurnstile', () => ({
  useTurnstileWidget: () => ({
    enabled: turnstileState.enabled,
    getToken: turnstileState.getToken,
    ready: ref(true),
    reset: turnstileState.reset,
    solved: turnstileState.solved,
  }),
}));
vi.mock('@/composables/useDataBackup', () => ({
  useDataBackup: () => ({
    exportDebugSnapshot: backupFns.exportDebugSnapshot,
    serializeDebugSnapshot: backupFns.serializeDebugSnapshot,
    debugExportError: backupState.debugExportError,
    restoringSupersededProgress: backupState.restoringSupersededProgress,
    exportProgress: backupFns.exportProgress,
    exportDeviceProgressRecovery: backupFns.exportDeviceProgressRecovery,
    confirmRecoveryArchiveSaved: backupFns.confirmRecoveryArchiveSaved,
    recoveryExportPending: backupState.recoveryExportPending,
    recoveryArchiveEntries: backupState.recoveryArchiveEntries,
    selectedRecoveryArchiveEntry: backupState.selectedRecoveryArchiveEntry,
    reviewRecoveryArchiveEntry: backupFns.reviewRecoveryArchiveEntry,
    reviewOlderTabProgress: backupFns.reviewOlderTabProgress,
    legacyProgressRecoveryCount: backupState.legacyProgressRecoveryCount,
    legacyProgressRecoveryOverflow: backupState.legacyProgressRecoveryOverflow,
    recoveryCopiesImport: backupState.recoveryCopiesImport,
    exportError: backupState.exportError,
    importState: backupState.importState,
    importPreview: backupState.importPreview,
    importError: backupState.importError,
    parseBackupFile: backupFns.parseBackupFile,
    confirmBackupImport: backupFns.confirmBackupImport,
    resetImport: backupFns.resetImport,
  }),
}));
vi.mock('@/composables/useCopyToClipboard', () => ({
  useCopyToClipboard: () => ({ copyToClipboard: backupFns.copyToClipboard }),
}));
vi.mock('@/features/settings/useTarkovDevImport', () => ({
  useTarkovDevImport: () => ({
    importState: tarkovDevState.importState,
    isImporting: tarkovDevState.isImporting,
    previewData: tarkovDevState.previewData,
    multiPreview: tarkovDevState.multiPreview,
    importError: tarkovDevState.importError,
    importErrorCode: tarkovDevState.importErrorCode,
    importErrorMeta: tarkovDevState.importErrorMeta,
    parseFile: tarkovDevFns.parseFile,
    parseProfileUrl: tarkovDevFns.parseProfileUrl,
    parseProfileModes: tarkovDevFns.parseProfileModes,
    refetchPreviewMode: tarkovDevFns.refetchPreviewMode,
    confirmImport: tarkovDevFns.confirmImport,
    confirmMultiImport: tarkovDevFns.confirmMultiImport,
    setError: tarkovDevFns.setError,
    prestigeChoices: tarkovDevState.prestigeChoices,
    setPrestigeChoice: tarkovDevFns.setPrestigeChoice,
    hasUnresolvedPrestige: (entries: Array<{ mode: string; data: { prestigeLevel?: number } }>) =>
      entries.some(
        ({ mode, data }) =>
          tarkovDevFns.prestigeMismatchFor(mode, data) !== null &&
          !isTarkovDevPrestigeChoiceResolved(
            tarkovDevState.prestigeChoices.value[mode] as TarkovDevPrestigeChoice | undefined,
            tarkovDevState.loggedIn
          )
      ),
    seasonModifiers: {
      outcome: ref(null),
      importing: ref(false),
      replacing: ref(false),
      otherSeasonSource: ref(null),
      importOtherSeason: vi.fn(),
      replacePlannerBuild: vi.fn(),
      fail: vi.fn(),
    },
    reset: tarkovDevFns.reset,
  }),
}));
vi.mock('@/features/settings/useEftLogsImport', () => ({
  useEftLogsImport: () => ({
    isParsing: eftLogsState.isParsing,
    parseProgress: eftLogsState.parseProgress,
    importState: eftLogsState.importState,
    lastScanMeta: eftLogsState.lastScanMeta,
    isImporting: eftLogsState.isImporting,
    needsSaveRetry: eftLogsState.needsSaveRetry,
    previewData: eftLogsState.previewData,
    importError: eftLogsState.importError,
    parseFile: eftLogsFns.parseFile,
    parseFiles: eftLogsFns.parseFiles,
    parseDirectoryHandle: eftLogsFns.parseDirectoryHandle,
    setIncludedVersions: eftLogsFns.setIncludedVersions,
    setAccount: eftLogsFns.setAccount,
    selection: eftLogsState.selection,
    setSelection: eftLogsFns.setSelection,
    prestigeCutoffs: eftLogsState.prestigeCutoffs,
    previewPrestigeLevels: {
      __v_isRef: true as const,
      get value() {
        return eftLogsState.previewLevels ?? { ...tarkovStoreState.prestigeLevels };
      },
    },
    savePrestigeStart: eftLogsFns.savePrestigeStart,
    getCatalogTasks: eftLogsFns.getCatalogTasks,
    confirmImport: eftLogsFns.confirmImport,
    reset: eftLogsFns.reset,
  }),
}));
vi.mock('@/stores/useMetadata', () => {
  const taskNamesById: Record<string, string> = {
    '5ac2426c86f774138762edfe': 'Shortage',
    '61604635c725987e815b1a46': 'An Apple a Day Keeps the Doctor Away',
  };
  return {
    useMetadataStore: () => ({
      editions: [
        { value: 1, title: 'Standard' },
        { value: 2, title: 'Left Behind' },
      ],
      getTaskById: (taskId: string) => {
        const name = taskNamesById[taskId];
        if (!name) return undefined;
        return { id: taskId, name };
      },
      playerLevels: [{ exp: 0, level: 1 }],
      tasks: Object.entries(taskNamesById).map(([id, name]) => ({ id, name })),
    }),
  };
});
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    getCurrentGameMode: () => tarkovStoreState.currentMode,
    getModeProgressData: (mode: string) =>
      mode === 'pvp' ? { taskCompletions: tarkovStoreState.pvpCompletions } : {},
    getTarkovUid: () => tarkovStoreState.tarkovUid,
    setTarkovUid: tarkovStoreState.setTarkovUid,
    get $state() {
      const { pvp, pve, seasonal } = tarkovStoreState.prestigeLevels;
      return {
        pvp: { prestigeLevel: pvp },
        pve: { prestigeLevel: pve },
        seasonal: { prestigeLevel: seasonal },
      };
    },
  }),
}));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    locale: ref('en'),
    t: (key: string, params?: Record<string, unknown>) => {
      if (params && typeof params === 'object') {
        return `${key}:${JSON.stringify(params)}`;
      }
      return key;
    },
  }),
}));
const UButton = {
  template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  props: ['disabled', 'href', 'loading', 'target', 'rel'],
  emits: ['click'],
};
const findButtonByText = (wrapper: ReturnType<typeof mount>, text: string) => {
  return wrapper.findAll('button').find((button) => button.text().includes(text));
};
const asVm = <T>(vm: unknown) => vm as T;
describe('DataManagementCard', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    backupFns.confirmBackupImport.mockReset();
    backupFns.exportDebugSnapshot.mockReset();
    backupFns.serializeDebugSnapshot
      .mockReset()
      .mockResolvedValue('{"_format":"tarkovtracker-debug-export"}');
    backupFns.copyToClipboard.mockClear();
    backupFns.exportProgress.mockReset();
    backupState.restoringSupersededProgress = ref(false);
    backupState.recoveryExportPending = ref(false);
    backupState.recoveryArchiveEntries = ref([]);
    backupState.selectedRecoveryArchiveEntry = ref(null);
    backupFns.confirmRecoveryArchiveSaved.mockReset();
    backupFns.exportDeviceProgressRecovery.mockReset().mockImplementation(async () => {
      backupState.recoveryExportPending.value = true;
    });
    backupState.legacyProgressRecoveryCount.value = 0;
    backupState.legacyProgressRecoveryOverflow.value = false;
    backupState.recoveryCopiesImport.value = null;
    backupFns.parseBackupFile.mockReset();
    backupFns.resetImport.mockReset();
    tarkovDevFns.confirmImport.mockReset();
    tarkovDevFns.confirmMultiImport.mockReset().mockImplementation(async (modes) => modes);
    tarkovDevFns.parseFile.mockReset();
    tarkovDevFns.parseProfileUrl.mockReset();
    tarkovDevFns.parseProfileModes.mockReset();
    tarkovDevFns.refetchPreviewMode.mockReset().mockResolvedValue(true);
    tarkovDevFns.reset.mockReset();
    tarkovDevFns.setError.mockReset();
    clearEftLogAccountNameCache();
    localStorage.clear();
    eftLogsFns.confirmImport.mockReset();
    eftLogsFns.getCatalogTasks.mockReset().mockReturnValue([
      { id: '5ac2426c86f774138762edfe', name: 'Shortage' },
      { id: '61604635c725987e815b1a46', name: 'An Apple a Day Keeps the Doctor Away' },
    ]);
    eftLogsFns.parseDirectoryHandle.mockReset();
    eftLogsFns.parseFile.mockReset();
    eftLogsFns.parseFiles.mockReset();
    eftLogsFns.reset.mockReset();
    eftLogsFns.setIncludedVersions.mockReset();
    eftLogsFns.setAccount.mockReset();
    eftLogsState.selection = ref(createEftLogImportSelection());
    eftLogsFns.setSelection.mockReset().mockImplementation((selection: EftLogImportSelection) => {
      eftLogsState.selection.value = selection;
    });
    tarkovStoreState.setTarkovUid.mockClear();
    tarkovStoreState.setTarkovUid.mockImplementation((uid: number | null) => {
      tarkovStoreState.tarkovUid = uid;
    });
    toastAddMock.mockReset();
    turnstileState.enabled = false;
    turnstileState.getToken.mockReset();
    turnstileState.getToken.mockResolvedValue(null);
    turnstileState.reset.mockReset();
    turnstileState.solved.value = true;
    mockLogger.error.mockReset();
    backupState.debugExportError.value = null;
    backupState.exportError.value = null;
    backupState.importError.value = null;
    backupState.importPreview.value = null;
    backupState.importState = ref('idle');
    tarkovDevState.importError.value = null;
    tarkovDevState.importErrorCode.value = null;
    tarkovDevState.importErrorMeta.value = null;
    tarkovDevState.importState.value = 'idle';
    tarkovDevState.previewData.value = null;
    tarkovDevState.multiPreview.value = null;
    eftLogsState.importError.value = null;
    eftLogsState.importState.value = 'idle';
    eftLogsState.isImporting = ref(false);
    eftLogsState.isParsing = ref(false);
    eftLogsState.parseProgress = ref({ bytesRead: 0, totalBytes: 0 });
    eftLogsState.previewData = ref(null);
    eftLogsState.lastScanMeta.value = {
      isIncremental: false,
      skippedOlderSessions: 0,
      totalSessionFolders: 0,
    };
    tarkovStoreState.currentMode = 'pvp';
    tarkovStoreState.pvpCompletions = {};
    tarkovStoreState.tarkovUid = null;
    tarkovStoreState.prestigeLevels = { pvp: 0, pve: 0, seasonal: 0 };
    tarkovDevState.prestigeChoices = ref({});
    tarkovDevState.loggedIn = true;
    tarkovDevFns.prestigeMismatchFor.mockReset().mockReturnValue(null);
    eftLogsState.prestigeCutoffs.value = {};
    eftLogsState.previewLevels = null;
    eftLogsFns.savePrestigeStart.mockReset().mockResolvedValue(true);
    tarkovDevFns.setError.mockImplementation((message: string) => {
      tarkovDevState.importError.value = message;
      tarkovDevState.importState.value = 'error';
      tarkovDevState.previewData.value = null;
    });
  });
  afterEach(() => {
    useEftLogLiveSyncStore().disableLiveSync();
    vi.unstubAllGlobals();
  });
  const createWrapper = (
    props: { view?: 'all' | 'imports' | 'backup' } = {},
    options: { attachTo?: HTMLElement } = {}
  ) =>
    mount(DataManagementCard, {
      props,
      attachTo: options.attachTo,
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs: {
          GameModeBadge: true,
          GameModeToggle: true,
          GenericCard: {
            template: '<div><slot name="content" /></div>',
          },
          'i18n-t': {
            template: '<p><slot name="link" /></p>',
          },
          ResetProgressSection: true,
          UAlert: {
            props: ['description', 'title'],
            template:
              '<div><span>{{ title }}</span><span>{{ description }}</span><slot name="description" /></div>',
          },
          UButton,
          UIcon: true,
          UInput: {
            template:
              '<input ref="el" :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)" />',
            props: ['disabled', 'modelValue'],
            emits: ['update:modelValue'],
            expose: ['inputRef'],
            data: () => ({ inputRef: null }),
            mounted(this: { $refs: { el: HTMLInputElement }; inputRef: unknown }) {
              this.inputRef = this.$refs.el;
            },
          },
          UTooltip: {
            props: ['text'],
            template: '<div :data-tooltip="text"><slot /></div>',
          },
          UCheckbox: {
            template:
              '<input type="checkbox" :aria-label="label" :disabled="disabled" :checked="modelValue" @change="$emit(\'update:model-value\', $event.target.checked)" />',
            props: ['disabled', 'label', 'modelValue'],
            emits: ['update:model-value'],
          },
          USwitch: {
            props: ['modelValue', 'disabled'],
            emits: ['update:modelValue'],
            template:
              '<input type="checkbox" role="switch" :disabled="disabled" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)" />',
          },
          URadioGroup: {
            template:
              '<div role="radiogroup" :aria-label="legend"><button v-for="item in items" :key="item.value" type="button" class="account-option" :data-selected="item.value === modelValue" @click="$emit(\'update:modelValue\', item.value)">{{ item.label }}</button></div>',
            props: ['disabled', 'items', 'legend', 'modelValue'],
            emits: ['update:modelValue'],
          },
          USeparator: true,
        },
      },
    });
  it('updates preview totals and confirmation when modes, states, and reset history are excluded', async () => {
    const timestamp = new Date(Date.parse(ACTIVE_SEASON.startsAt!) + 86400000)
      .toISOString()
      .replace('T', ' ')
      .replace('Z', '');
    const events = (['pvp', 'pve', 'seasonal', 'unknown'] as const).map((mode) => ({
      mode,
      status: 'completed' as const,
      questId: '61604635c725987e815b1a46',
      eventKey: mode,
      timestamp,
    }));
    eftLogsState.importState.value = 'preview';
    eftLogsState.previewData.value = { events };
    eftLogsState.selection.value = createEftLogImportSelection(events);
    const wrapper = createWrapper({ view: 'imports' });
    const vm = asVm<{ eftLogsCompletedCount: number }>(wrapper.findComponent(EftLogImportCard).vm);
    expect(vm.eftLogsCompletedCount).toBe(2);
    const controls = wrapper.findComponent({ name: 'EftLogImportControls' });
    await controls.find('input[aria-label="common.pvp (1)"]').setValue(false);
    expect(controls.find('input[aria-label="common.seasonal_pvp (1)"]').exists()).toBe(false);
    expect(vm.eftLogsCompletedCount).toBe(1);
    expect(eftLogsState.selection.value.modes).not.toContain('unknown');
    expect(wrapper.find('game-mode-toggle-stub').exists()).toBe(false);
    await controls.find('input[type="datetime-local"]').setValue('2099-01-01T00:00:00');
    expect(vm.eftLogsCompletedCount).toBe(0);
    const confirm = findButtonByText(wrapper, 'common.confirm_import')!;
    expect(confirm.attributes('disabled')).toBeDefined();
    await controls.find('input[type="datetime-local"]').setValue('');
    expect(vm.eftLogsCompletedCount).toBe(1);
    await controls.find('input[aria-label="settings.log_import.states.completed"]').setValue(false);
    expect(vm.eftLogsCompletedCount).toBe(0);
    expect(confirm.attributes('disabled')).toBeDefined();
    expect(eftLogsFns.confirmImport).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('does not let a hidden invalid cutoff disable an otherwise valid mode selection', () => {
    const events = [
      {
        mode: 'pve' as const,
        status: 'completed' as const,
        questId: '61604635c725987e815b1a46',
        eventKey: 'pve',
        timestamp: null,
      },
    ];
    eftLogsState.importState.value = 'preview';
    eftLogsState.previewData.value = { events };
    eftLogsState.selection.value = {
      ...createEftLogImportSelection(events),
      modes: ['pve'],
      since: { pvp: NaN },
    };
    const wrapper = createWrapper({ view: 'imports' });
    expect(
      findButtonByText(wrapper, 'common.confirm_import')!.attributes('disabled')
    ).toBeUndefined();
    wrapper.unmount();
  });
  it('requires an explicit unidentified destination instead of inheriting the active mode', async () => {
    const questId = '61604635c725987e815b1a46';
    const events = [
      {
        mode: 'unknown' as const,
        status: 'completed' as const,
        questId,
        eventKey: 'unknown',
        timestamp: null,
      },
    ];
    eftLogsState.importState.value = 'preview';
    eftLogsState.previewData = ref({
      events,
      matchedTaskIdsByMode: { unknown: [questId] },
      matchedStartedTaskIdsByMode: { unknown: [] },
    });
    eftLogsState.selection.value = createEftLogImportSelection(events);
    const wrapper = createWrapper({ view: 'imports' });
    const confirm = findButtonByText(wrapper, 'common.confirm_import')!;
    expect(confirm.attributes('disabled')).toBeDefined();
    expect(wrapper.text()).toContain('settings.log_import.errors.choose_unknown_mode');
    await wrapper.findComponent({ name: 'GameModeToggle' }).vm.$emit('update:modelValue', 'pvp');
    await wrapper.vm.$nextTick();
    expect(confirm.attributes('disabled')).toBeUndefined();
    eftLogsState.selection.value = { ...eftLogsState.selection.value, modes: ['pve', 'unknown'] };
    await wrapper.vm.$nextTick();
    expect(confirm.attributes('disabled')).toBeDefined();
    expect(wrapper.findComponent({ name: 'GameModeToggle' }).props('disabledModes')).toContain(
      'pvp'
    );
    eftLogsState.selection.value = createEftLogImportSelection(events);
    eftLogsState.previewData.value = {
      ...eftLogsState.previewData.value,
      selectedAccount: 'other-account',
    };
    await wrapper.vm.$nextTick();
    expect(confirm.attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });
  it('keeps a selected invalid cutoff editable after a version removes that mode history', async () => {
    const questId = '61604635c725987e815b1a46';
    const events = (['pvp', 'pve'] as const).map((mode) => ({
      mode,
      status: 'completed' as const,
      questId,
      eventKey: mode,
      timestamp: null,
    }));
    eftLogsState.importState.value = 'preview';
    eftLogsState.previewData = ref({ events });
    eftLogsState.selection.value = { ...createEftLogImportSelection(events), since: { pvp: NaN } };
    const wrapper = createWrapper({ view: 'imports' });
    eftLogsState.previewData.value = { events: [events[1]] };
    await wrapper.vm.$nextTick();
    const cutoff = wrapper.find('input[id$="-pvp"]');
    expect(cutoff.exists()).toBe(true);
    await cutoff.setValue('');
    expect(
      findButtonByText(wrapper, 'common.confirm_import')!.attributes('disabled')
    ).toBeUndefined();
    wrapper.unmount();
  });
  it('locks every data-selection control while progress is being applied', async () => {
    const events = [
      {
        mode: 'pve' as const,
        status: 'started' as const,
        questId: '61604635c725987e815b1a46',
        eventKey: 'start',
        timestamp: null,
      },
    ];
    eftLogsState.importState.value = 'preview';
    eftLogsState.previewData.value = { events };
    eftLogsState.selection.value = createEftLogImportSelection(events);
    eftLogsState.isImporting.value = true;
    const wrapper = createWrapper({ view: 'imports' });
    const inputs = wrapper.findComponent({ name: 'EftLogImportControls' }).findAll('input');
    expect(inputs.length).toBeGreaterThan(0);
    expect(inputs.every((input) => input.attributes('disabled') !== undefined)).toBe(true);
    wrapper.unmount();
  });
  it('keeps a live region mounted and shows cancellable folder-read progress', async () => {
    const wrapper = createWrapper({ view: 'imports' });
    const liveRegion = wrapper.find('output');
    expect(liveRegion.exists()).toBe(true);
    eftLogsState.isParsing.value = true;
    eftLogsState.parseProgress.value = { bytesRead: 0, totalBytes: 0 };
    await wrapper.vm.$nextTick();
    expect(wrapper.find('progress').attributes()).toMatchObject({ value: '0', max: '1' });
    eftLogsState.parseProgress.value = { bytesRead: 50, totalBytes: 100 };
    await wrapper.vm.$nextTick();
    expect(wrapper.find('output').element).toBe(liveRegion.element);
    expect(liveRegion.text()).toContain('settings.log_import.reading_logs');
    expect(wrapper.find('progress').attributes()).toMatchObject({ value: '50', max: '100' });
    expect(
      findButtonByText(wrapper, 'settings.data_management.import_eft_logs_folder_button')
    ).toBeUndefined();
    await findButtonByText(wrapper, 'common.cancel')!.trigger('click');
    expect(eftLogsFns.reset).toHaveBeenCalledOnce();
    wrapper.unmount();
  });
  it('announces reading status without putting progress or controls in the live region', async () => {
    const wrapper = createWrapper({ view: 'imports' });
    eftLogsState.isParsing.value = true;
    eftLogsState.parseProgress.value = { bytesRead: 25, totalBytes: 100 };
    await wrapper.vm.$nextTick();
    // <output> is an implicit polite status region, so no explicit role/aria-live is needed.
    const liveRegion = wrapper.find('output');
    expect(liveRegion.text()).toContain('settings.log_import.reading_logs');
    // Progress updates and the Cancel control must not be re-announced on every slice.
    expect(liveRegion.find('progress').exists()).toBe(false);
    expect(liveRegion.find('button').exists()).toBe(false);
    expect(wrapper.find('progress').exists()).toBe(true);
    expect(findButtonByText(wrapper, 'common.cancel')).toBeTruthy();
    wrapper.unmount();
  });
  it('keeps the backup reading announcement mounted and separates it from cancellation controls', async () => {
    const wrapper = createWrapper({ view: 'backup' });
    const live = wrapper.find('[data-testid="backup-reading-status"]');
    expect(live.exists()).toBe(true);
    backupState.importState.value = 'parsing';
    await wrapper.vm.$nextTick();
    expect(wrapper.find('[data-testid="backup-reading-status"]').element).toBe(live.element);
    expect(live.text()).toContain('settings.data_management.reading_backup');
    expect(live.find('button').exists()).toBe(false);
    expect(findButtonByText(wrapper, 'common.cancel')).toBeTruthy();
    wrapper.unmount();
  });
  it('returns focus to the backup picker after cancelling background parsing', async () => {
    backupState.importState.value = 'parsing';
    const wrapper = createWrapper({ view: 'backup' }, { attachTo: document.body });
    const cancel = findButtonByText(wrapper, 'common.cancel')!;
    (cancel.element as HTMLButtonElement).focus();
    expect(document.activeElement).toBe(cancel.element);
    backupFns.resetImport.mockImplementation(() => {
      backupState.importState.value = 'idle';
    });
    await cancel.trigger('click');
    await wrapper.vm.$nextTick();
    const picker = findButtonByText(wrapper, 'settings.data_management.import_backup_button')!;
    expect(document.activeElement).toBe(picker.element);
    wrapper.unmount();
  });
  it('returns focus to the folder picker after cancelling a folder read', async () => {
    const wrapper = createWrapper({ view: 'imports' }, { attachTo: document.body });
    eftLogsState.isParsing.value = true;
    await wrapper.vm.$nextTick();
    const cancelButton = findButtonByText(wrapper, 'common.cancel')!;
    (cancelButton.element as HTMLButtonElement).focus();
    expect(document.activeElement).toBe(cancelButton.element);
    eftLogsFns.reset.mockImplementation(() => {
      eftLogsState.isParsing.value = false;
    });
    await cancelButton.trigger('click');
    await wrapper.vm.$nextTick();
    const picker = findButtonByText(
      wrapper,
      'settings.data_management.import_eft_logs_folder_button'
    );
    expect(picker).toBeTruthy();
    expect(document.activeElement).toBe(picker!.element);
    wrapper.unmount();
  });
  it('limits the imports view to profile and log import actions', () => {
    const wrapper = createWrapper({ view: 'imports' });
    expect(
      findButtonByText(wrapper, 'settings.tarkov_dev_import.fetch_profiles_count')
    ).toBeTruthy();
    expect(
      findButtonByText(wrapper, 'settings.data_management.import_eft_logs_folder_button')
    ).toBeTruthy();
    expect(findButtonByText(wrapper, 'settings.data_management.export_button')).toBeUndefined();
    expect(
      findButtonByText(wrapper, 'settings.data_management.bug_report_download')
    ).toBeUndefined();
  });
  it('limits the backup view to backup and debug actions', () => {
    const wrapper = createWrapper({ view: 'backup' });
    expect(findButtonByText(wrapper, 'settings.data_management.export_button')).toBeTruthy();
    expect(findButtonByText(wrapper, 'settings.data_management.bug_report_download')).toBeTruthy();
    expect(findButtonByText(wrapper, 'settings.data_management.bug_report_copy')).toBeTruthy();
    expect(
      findButtonByText(wrapper, 'settings.tarkov_dev_import.fetch_profiles_count')
    ).toBeUndefined();
    expect(
      findButtonByText(wrapper, 'settings.data_management.import_eft_logs_folder_button')
    ).toBeUndefined();
  });
  it('shows toast when export fails', async () => {
    backupState.exportError.value = 'Export failed';
    backupFns.exportProgress.mockImplementation(async () => {
      throw new Error('export failed');
    });
    const wrapper = createWrapper();
    const exportButton = findButtonByText(wrapper, 'settings.data_management.export_button');
    expect(exportButton).toBeTruthy();
    await exportButton!.trigger('click');
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        color: 'error',
        description: 'Export failed',
        title: 'settings.data_management.export_error_title',
      })
    );
  });
  it('shows toast when debug export fails', async () => {
    backupState.debugExportError.value = 'Debug export failed';
    backupFns.exportDebugSnapshot.mockImplementation(async () => {
      throw new Error('debug export failed');
    });
    const wrapper = createWrapper();
    const exportButton = findButtonByText(wrapper, 'settings.data_management.bug_report_download');
    expect(exportButton).toBeTruthy();
    await exportButton!.trigger('click');
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        color: 'error',
        description: 'Debug export failed',
        title: 'settings.data_management.bug_report_error_title',
      })
    );
  });
  it('copies the sanitized bug report without revealing it in a toast', async () => {
    const wrapper = createWrapper({ view: 'backup' });
    await findButtonByText(wrapper, 'settings.data_management.bug_report_copy')!.trigger('click');
    await vi.waitFor(() => expect(backupFns.copyToClipboard).toHaveBeenCalledOnce());
    const [text, options] = backupFns.copyToClipboard.mock.calls[0]!;
    // Passed unresolved so Safari keeps the clipboard write inside the click.
    expect(text).toBeInstanceOf(Promise);
    await expect(text).resolves.toBe('{"_format":"tarkovtracker-debug-export"}');
    expect(options).toEqual({ revealValue: false });
    expect(backupFns.exportDebugSnapshot).not.toHaveBeenCalled();
  });
  it('shows toast when copying the bug report fails', async () => {
    backupState.debugExportError.value = 'Debug export failed';
    backupFns.serializeDebugSnapshot.mockRejectedValue(new Error('debug export failed'));
    const wrapper = createWrapper({ view: 'backup' });
    await findButtonByText(wrapper, 'settings.data_management.bug_report_copy')!.trigger('click');
    await vi.waitFor(() =>
      expect(toastAddMock).toHaveBeenCalledWith(
        expect.objectContaining({
          color: 'error',
          description: 'Debug export failed',
          title: 'settings.data_management.bug_report_error_title',
        })
      )
    );
  });
  it('disables both bug report actions during an import', () => {
    backupState.importState.value = 'parsing';
    const wrapper = createWrapper({ view: 'backup' });
    for (const label of ['bug_report_download', 'bug_report_copy']) {
      const button = findButtonByText(wrapper, `settings.data_management.${label}`);
      expect(button?.attributes('disabled')).toBeDefined();
    }
  });
  it('runs one bug report action at a time', async () => {
    let finish!: () => void;
    backupFns.exportDebugSnapshot.mockImplementation(
      () => new Promise<undefined>((resolve) => (finish = () => resolve(undefined)))
    );
    const wrapper = createWrapper({ view: 'backup' });
    await findButtonByText(wrapper, 'settings.data_management.bug_report_download')!.trigger(
      'click'
    );
    const copy = findButtonByText(wrapper, 'settings.data_management.bug_report_copy')!;
    expect(copy.attributes('disabled')).toBeDefined();
    // Exercise the in-flight guard itself, not only the disabled attribute.
    copy.element.removeAttribute('disabled');
    await copy.trigger('click');
    expect(backupFns.serializeDebugSnapshot).not.toHaveBeenCalled();
    finish();
    await vi.waitFor(() => expect(copy.attributes('disabled')).toBeUndefined());
  });
  it('updates an existing live region when backup import succeeds', async () => {
    const wrapper = createWrapper();
    const regions = wrapper.findAll('[role="status"]').map((node) => node.element);
    backupState.importState.value = 'success';
    await flushPromises();
    const success = wrapper
      .findAll('[role="status"]')
      .find((node) => node.text().includes('settings.data_management.import_success_title'));
    expect(success).toBeDefined();
    expect(regions).toContain(success!.element);
  });
  it('routes backup preview selections through the rendered controls', async () => {
    backupState.importState.value = 'preview';
    backupState.importPreview.value = {
      exportedAt: '2026-01-01T00:00:00Z',
      gameEdition: 1,
      pvp: { level: 33, faction: 'BEAR', taskCount: 124 },
      pve: { level: 17, faction: 'USEC', taskCount: 28 },
      seasonal: null,
    };
    const wrapper = createWrapper({ view: 'backup' });
    const button = (label: string) => findButtonByText(wrapper, label)!;
    expect(wrapper.text()).toContain('33 (BEAR)');
    expect(wrapper.text()).toContain('17 (USEC)');
    expect(wrapper.text()).toContain('124');
    expect(wrapper.text()).not.toContain('import_preview_seasonal_level');
    const pve = button('settings.data_management.import_target_pve');
    const all = button('settings.data_management.import_target_all');
    await pve.trigger('click');
    expect(pve.attributes('aria-pressed')).toBe('true');
    expect(all.attributes('aria-pressed')).toBe('false');
    await all.trigger('click');
    expect(all.attributes('aria-pressed')).toBe('true');
    await pve.trigger('click');
    expect(backupFns.confirmBackupImport).not.toHaveBeenCalled();
    await button('common.confirm_import').trigger('click');
    await flushPromises();
    expect(backupFns.confirmBackupImport).toHaveBeenCalledWith({
      pve: true,
      pvp: false,
      seasonal: false,
    });
    await button('common.cancel').trigger('click');
    expect(backupFns.resetImport).toHaveBeenCalledOnce();
  });
  it.each([true, false])('confirms backup import when Seasonal is open: %s', async (open) => {
    tracking.seasonalOpen = open;
    onTestFinished(() => {
      tracking.seasonalOpen = false;
    });
    backupState.importState.value = 'preview';
    backupFns.confirmBackupImport.mockImplementation(async () => {
      backupState.importState.value = 'success';
    });
    const wrapper = createWrapper();
    await asVm<{ handleBackupConfirm: () => Promise<void> }>(
      wrapper.findComponent(BackupRestoreCard).vm
    ).handleBackupConfirm();
    expect(backupFns.confirmBackupImport).toHaveBeenCalledWith({
      pve: true,
      pvp: true,
      seasonal: open,
    });
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        color: 'success',
        title: 'settings.data_management.import_success_title',
      })
    );
  });
  it.each([
    [false, ['pvp', 'pve']],
    [true, ['pvp', 'pve', 'seasonal']],
  ])('checks every tracked mode by default when Seasonal is open: %s', async (open, modes) => {
    tracking.seasonalOpen = open;
    onTestFinished(() => {
      tracking.seasonalOpen = false;
    });
    tarkovDevFns.parseProfileModes.mockResolvedValue({
      tarkovUid: 8560316,
      requestedModes: ['pvp', 'pve', 'seasonal'],
      modes: {
        pvp: { status: 'not_found' },
        pve: { status: 'ok', data: { tarkovUid: 8560316 } },
        seasonal: { status: 'not_found' },
      },
    });
    const wrapper = createWrapper();
    const vm = asVm<{
      handleTarkovDevProfileUrlSubmit: () => Promise<void>;
      tarkovDevProfileUrlInput: string;
      tarkovDevTargetMode: 'pvp' | 'pve' | 'seasonal';
    }>(wrapper.findComponent(TarkovDevImportCard).vm);
    vm.tarkovDevProfileUrlInput = 'https://tarkov.dev/players/pve/8560316';
    await vm.handleTarkovDevProfileUrlSubmit();
    expect(tarkovDevFns.parseProfileModes).toHaveBeenCalledWith(
      'https://tarkov.dev/players/pve/8560316',
      modes,
      { fresh: false, turnstileToken: null }
    );
    expect(vm.tarkovDevTargetMode).toBe('pve');
  });
  it('rejects a stale Seasonal URL import selection during the break', async () => {
    const wrapper = createWrapper();
    const vm = asVm<{
      handleTarkovDevProfileUrlSubmit: () => Promise<void>;
      tarkovDevFixedTargetMode: 'pvp' | 'pve' | 'seasonal' | null;
      tarkovDevProfileUrlInput: string;
      tarkovDevTargetMode: 'pvp' | 'pve' | 'seasonal';
      tarkovDevUrlModes: Array<'pvp' | 'pve' | 'seasonal'>;
    }>(wrapper.findComponent(TarkovDevImportCard).vm);
    vm.tarkovDevUrlModes = ['seasonal'];
    vm.tarkovDevProfileUrlInput = 'https://tarkov.dev/players/pvp-season/8560316';
    await vm.handleTarkovDevProfileUrlSubmit();
    expect(tarkovDevFns.parseProfileUrl).not.toHaveBeenCalled();
    expect(vm.tarkovDevFixedTargetMode).toBeNull();
    expect(vm.tarkovDevTargetMode).toBe('pvp');
  });
  it('passes the Turnstile token to the fetch and resets the widget afterwards', async () => {
    turnstileState.enabled = true;
    turnstileState.getToken.mockResolvedValue('turnstile-token');
    tarkovDevFns.parseProfileModes.mockResolvedValue({
      tarkovUid: 8560316,
      requestedModes: ['pvp', 'pve', 'seasonal'],
      modes: { pvp: { status: 'ok', data: { tarkovUid: 8560316 } } },
    });
    const wrapper = createWrapper();
    const vm = asVm<{
      handleTarkovDevProfileUrlSubmit: () => Promise<void>;
      tarkovDevProfileUrlInput: string;
    }>(wrapper.findComponent(TarkovDevImportCard).vm);
    vm.tarkovDevProfileUrlInput = 'https://tarkov.dev/players/pvp/8560316';
    await vm.handleTarkovDevProfileUrlSubmit();
    expect(tarkovDevFns.parseProfileModes).toHaveBeenCalledWith(
      'https://tarkov.dev/players/pvp/8560316',
      ['pvp', 'pve'],
      { fresh: false, turnstileToken: 'turnstile-token' }
    );
    expect(turnstileState.reset).toHaveBeenCalled();
  });
  it('disables the fetch profile button until the Turnstile challenge is solved', async () => {
    turnstileState.enabled = true;
    turnstileState.solved.value = false;
    const wrapper = createWrapper();
    const vm = asVm<{ tarkovDevProfileUrlInput: string }>(
      wrapper.findComponent(TarkovDevImportCard).vm
    );
    vm.tarkovDevProfileUrlInput = 'https://tarkov.dev/players/pvp/8560316';
    await wrapper.vm.$nextTick();
    expect(
      findButtonByText(wrapper, 'settings.tarkov_dev_import.fetch_profiles_count')?.attributes(
        'disabled'
      )
    ).toBeDefined();
    wrapper.unmount();
    turnstileState.solved.value = true;
    const solvedWrapper = createWrapper();
    const solvedVm = asVm<{ tarkovDevProfileUrlInput: string }>(
      solvedWrapper.findComponent(TarkovDevImportCard).vm
    );
    solvedVm.tarkovDevProfileUrlInput = 'https://tarkov.dev/players/pvp/8560316';
    await solvedWrapper.vm.$nextTick();
    expect(
      findButtonByText(
        solvedWrapper,
        'settings.tarkov_dev_import.fetch_profiles_count'
      )?.attributes('disabled')
    ).toBeUndefined();
  });
  it('surfaces a verification error and resets the widget when no token is issued', async () => {
    turnstileState.enabled = true;
    turnstileState.getToken.mockResolvedValue(null);
    const wrapper = createWrapper();
    const vm = asVm<{
      handleTarkovDevProfileUrlSubmit: () => Promise<void>;
      tarkovDevProfileUrlInput: string;
    }>(wrapper.findComponent(TarkovDevImportCard).vm);
    vm.tarkovDevProfileUrlInput = 'https://tarkov.dev/players/pvp/8560316';
    await vm.handleTarkovDevProfileUrlSubmit();
    expect(tarkovDevFns.parseProfileModes).not.toHaveBeenCalled();
    expect(tarkovDevFns.setError).toHaveBeenCalled();
    expect(turnstileState.reset).toHaveBeenCalled();
  });
  it('resets the Turnstile widget when a request is superseded mid-flight', async () => {
    turnstileState.enabled = true;
    turnstileState.getToken.mockResolvedValue('stale-token');
    const wrapper = createWrapper();
    const vm = asVm<{
      handleTarkovDevProfileUrlSubmit: () => Promise<void>;
      resetTarkovDevImport: () => void;
      tarkovDevProfileUrlInput: string;
    }>(wrapper.findComponent(TarkovDevImportCard).vm);
    vm.tarkovDevProfileUrlInput = 'https://tarkov.dev/players/pvp/8560316';
    const pending = vm.handleTarkovDevProfileUrlSubmit();
    vm.resetTarkovDevImport();
    await pending;
    expect(tarkovDevFns.parseProfileModes).not.toHaveBeenCalled();
    expect(turnstileState.reset).toHaveBeenCalled();
  });
  it('keeps the current tarkov.dev target mode when the fetched source has no mode', async () => {
    tarkovDevFns.parseProfileUrl.mockResolvedValue({
      mode: null,
      profileJsonUrl: 'https://players.tarkov.dev/profile/8560316.json',
      tarkovUid: 8560316,
    });
    const wrapper = createWrapper();
    const vm = asVm<{
      handleTarkovDevProfileUrlSubmit: () => Promise<void>;
      tarkovDevProfileUrlInput: string;
      tarkovDevTargetMode: 'pvp' | 'pve';
      tarkovDevUrlModes: Array<'pvp' | 'pve' | 'seasonal'>;
    }>(wrapper.findComponent(TarkovDevImportCard).vm);
    vm.tarkovDevUrlModes = ['pvp'];
    vm.tarkovDevTargetMode = 'pve';
    vm.tarkovDevProfileUrlInput = 'https://players.tarkov.dev/profile/8560316.json';
    await vm.handleTarkovDevProfileUrlSubmit();
    expect(tarkovDevFns.parseProfileUrl).toHaveBeenCalledWith(
      'https://players.tarkov.dev/profile/8560316.json',
      { fresh: false, turnstileToken: null }
    );
    expect(vm.tarkovDevTargetMode).toBe('pve');
  });
  it('disables import actions while tarkov.dev profile fetch is loading', () => {
    tarkovDevState.importState.value = 'loading';
    const wrapper = createWrapper();
    expect(
      findButtonByText(wrapper, 'settings.data_management.import_backup_button')?.attributes(
        'disabled'
      )
    ).toBeDefined();
    expect(
      findButtonByText(
        wrapper,
        'settings.data_management.import_eft_logs_folder_button'
      )?.attributes('disabled')
    ).toBeDefined();
    expect(
      findButtonByText(wrapper, 'settings.tarkov_dev_import.fetch_profiles_count')?.attributes(
        'disabled'
      )
    ).toBeDefined();
    expect(wrapper.find('input:not([type="file"])').attributes('disabled')).toBeDefined();
    const eftLogsCard = asVm<{ isAnyImportActive: boolean; isAnyImportPreviewActive: boolean }>(
      wrapper.findComponent(EftLogImportCard).vm
    );
    expect(eftLogsCard.isAnyImportActive).toBe(true);
    expect(eftLogsCard.isAnyImportPreviewActive).toBe(false);
  });
  it('blocks backup controls while a shared imports flow is loading', () => {
    tarkovDevState.importState.value = 'loading';
    const wrapper = createWrapper({ view: 'backup' });
    expect(wrapper.text()).toContain('settings.data_management.active_flow_blocked_title');
    expect(wrapper.text()).toContain(
      'settings.data_management.active_flow_blocked_description:{"flow":"settings.data_management.flow_tarkov_dev"}'
    );
    expect(findButtonByText(wrapper, 'settings.data_management.import_backup_button')).toBe(
      undefined
    );
  });
  it('blocks imports controls while a shared backup restore is active', () => {
    backupState.importState.value = 'preview';
    const wrapper = createWrapper({ view: 'imports' });
    expect(wrapper.text()).toContain('settings.data_management.active_flow_blocked_title');
    expect(wrapper.text()).toContain(
      'settings.data_management.active_flow_blocked_description:{"flow":"settings.data_management.flow_backup"}'
    );
    expect(
      findButtonByText(wrapper, 'settings.tarkov_dev_import.fetch_profiles_count')
    ).toBeUndefined();
    expect(
      findButtonByText(wrapper, 'settings.data_management.import_eft_logs_folder_button')
    ).toBeUndefined();
  });
  it('puts tarkov.dev submit failures into a safe error state', async () => {
    tarkovDevFns.parseProfileModes.mockRejectedValue(new Error('submit failed'));
    const wrapper = createWrapper();
    const vm = asVm<{
      handleTarkovDevProfileUrlSubmit: () => Promise<void>;
      tarkovDevProfileUrlInput: string;
    }>(wrapper.findComponent(TarkovDevImportCard).vm);
    vm.tarkovDevProfileUrlInput = 'https://tarkov.dev/players/regular/8560316';
    await vm.handleTarkovDevProfileUrlSubmit();
    expect(tarkovDevFns.setError).toHaveBeenCalledWith(
      'settings.tarkov_dev_import.errors.unexpected_profile_flow'
    );
    expect(mockLogger.error).toHaveBeenCalledWith(
      'DataManagementCard: Tarkov.dev profile flow failed',
      expect.objectContaining({
        action: 'profile_url_submit',
        feature: 'settings.data_management',
      })
    );
  });
  it('puts tarkov.dev refetch failures into a safe error state', async () => {
    tarkovDevFns.parseProfileUrl.mockRejectedValue(new Error('refetch failed'));
    tarkovStoreState.tarkovUid = 123456;
    const wrapper = createWrapper();
    await asVm<{ handleTarkovDevRefetch: () => Promise<void> }>(
      wrapper.findComponent(TarkovDevImportCard).vm
    ).handleTarkovDevRefetch();
    expect(tarkovDevFns.setError).toHaveBeenCalledWith(
      'settings.tarkov_dev_import.errors.unexpected_profile_flow'
    );
    expect(mockLogger.error).toHaveBeenCalledWith(
      'DataManagementCard: Tarkov.dev profile flow failed',
      expect.objectContaining({
        action: 'profile_refetch',
        feature: 'settings.data_management',
      })
    );
  });
  it('refetches multiple linked tarkov.dev modes when toggled together', async () => {
    tarkovDevFns.parseProfileModes.mockResolvedValueOnce(null);
    tarkovDevFns.parseProfileModes.mockResolvedValue({
      tarkovUid: 123456,
      requestedModes: ['pvp', 'pve'],
      modes: {
        pvp: { status: 'ok', data: { tarkovUid: 123456 } },
        pve: { status: 'ok', data: { tarkovUid: 123456 } },
      },
    });
    tarkovStoreState.currentMode = 'pvp';
    tarkovStoreState.tarkovUid = 123456;
    const wrapper = createWrapper();
    expect(
      findButtonByText(wrapper, 'settings.tarkov_dev_import.fetch_profiles_count')
    ).toBeUndefined();
    await findButtonByText(wrapper, 'common.pve')!.trigger('click');
    const vm = asVm<{ handleTarkovDevRefetch: () => Promise<void> }>(
      wrapper.findComponent(TarkovDevImportCard).vm
    );
    await vm.handleTarkovDevRefetch();
    await vm.handleTarkovDevRefetch();
    const request = [
      'https://tarkov.dev/players/regular/123456',
      ['pvp', 'pve'],
      { fresh: true, turnstileToken: null },
    ];
    expect(tarkovDevFns.parseProfileModes.mock.calls).toEqual([request, request]);
    wrapper.unmount();
  });
  it('shows the locked tarkov.dev target mode after refetching a mode-specific profile', async () => {
    tarkovDevState.importState.value = 'preview';
    tarkovDevState.previewData.value = {
      displayName: 'Tester',
      gameEditionGuess: null,
      pmcFaction: 'USEC',
      prestigeLevel: 0,
      skills: {},
      tarkovUid: 123456,
      totalXP: 0,
    };
    tarkovDevFns.parseProfileUrl.mockImplementation(async () => {
      return {
        mode: 'pve',
        profileJsonUrl: 'https://players.tarkov.dev/pve/123456.json',
        tarkovUid: 123456,
      };
    });
    tarkovStoreState.tarkovUid = 123456;
    const wrapper = createWrapper();
    asVm<{ selectTarkovDevRefetchMode: (mode: 'pve') => void }>(
      wrapper.findComponent(TarkovDevImportCard).vm
    ).selectTarkovDevRefetchMode('pve');
    await asVm<{ handleTarkovDevRefetch: () => Promise<void> }>(
      wrapper.findComponent(TarkovDevImportCard).vm
    ).handleTarkovDevRefetch();
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain(
      'settings.tarkov_dev_import.import_target_notice:{"mode":"common.pve"}'
    );
    expect(wrapper.text()).not.toContain('settings.tarkov_dev_import.import_to_mode');
  });
  it.each([true, false])('offers linked refetches when Seasonal is open: %s', (open) => {
    tracking.seasonalOpen = open;
    onTestFinished(() => {
      tracking.seasonalOpen = false;
    });
    tarkovStoreState.tarkovUid = 123456;
    const wrapper = createWrapper();
    expect(findButtonByText(wrapper, 'common.seasonal_pvp') !== undefined).toBe(open);
    const arenaButton = findButtonByText(wrapper, 'settings.tarkov_dev_import.refetch_mode_arena');
    expect(arenaButton?.attributes('disabled')).toBeDefined();
  });
  it('disables the age-warning preview refetch button during an active cooldown', async () => {
    const { getImportCooldownRemainingMs, recordImportCompletion } =
      await import('@/utils/tarkovDevProfileParser');
    window.localStorage.clear();
    tarkovStoreState.tarkovUid = 123456;
    recordImportCompletion(123456, 'pvp', 60 * 60_000);
    expect(getImportCooldownRemainingMs(123456, 'pvp', 60 * 60_000)).toBeGreaterThan(0);
    tarkovDevState.importState.value = 'preview';
    tarkovDevState.previewData.value = {
      displayName: 'Tester',
      gameEditionGuess: null,
      pmcFaction: 'USEC',
      prestigeLevel: 0,
      skills: {},
      tarkovUid: 123456,
      totalXP: 0,
      updatedAt: Date.now() - 3 * 86_400_000,
    };
    const wrapper = createWrapper();
    const refetchButton = findButtonByText(wrapper, 'settings.tarkov_dev_import.refetch_profile');
    expect(refetchButton).toBeTruthy();
    expect(refetchButton!.attributes('disabled')).toBeDefined();
    window.localStorage.clear();
  });
  it('keeps the age-warning preview refetch button enabled outside a cooldown', () => {
    window.localStorage.clear();
    tarkovStoreState.tarkovUid = 123456;
    tarkovDevState.importState.value = 'preview';
    tarkovDevState.previewData.value = {
      displayName: 'Tester',
      gameEditionGuess: null,
      pmcFaction: 'USEC',
      prestigeLevel: 0,
      skills: {},
      tarkovUid: 123456,
      totalXP: 0,
      updatedAt: Date.now() - 3 * 86_400_000,
    };
    const wrapper = createWrapper();
    const refetchButton = findButtonByText(wrapper, 'settings.tarkov_dev_import.refetch_profile');
    expect(refetchButton).toBeTruthy();
    expect(refetchButton!.attributes('disabled')).toBeUndefined();
  });
  it('blocks the single-profile preview refetch while that import is saving', async () => {
    window.localStorage.clear();
    tarkovStoreState.tarkovUid = 123456;
    tarkovDevState.importState.value = 'preview';
    tarkovDevState.isImporting.value = true;
    tarkovDevState.previewData.value = {
      displayName: 'Tester',
      gameEditionGuess: null,
      pmcFaction: 'USEC',
      prestigeLevel: 0,
      skills: {},
      tarkovUid: 123456,
      totalXP: 0,
      updatedAt: Date.now() - 3 * 86_400_000,
    };
    try {
      const wrapper = createWrapper();
      const refetchButton = findButtonByText(wrapper, 'settings.tarkov_dev_import.refetch_profile');
      expect(refetchButton!.attributes('disabled')).toBeDefined();
      await asVm<{ handleTarkovDevPreviewRefetch: () => Promise<void> }>(
        wrapper.findComponent(TarkovDevImportCard).vm
      ).handleTarkovDevPreviewRefetch();
      expect(tarkovDevFns.parseProfileUrl).not.toHaveBeenCalled();
    } finally {
      tarkovDevState.isImporting.value = false;
    }
  });
  it('keeps confirm locked while a preview refetch waits for Turnstile', async () => {
    window.localStorage.clear();
    tarkovStoreState.tarkovUid = 123456;
    turnstileState.enabled = true;
    const token = Promise.withResolvers<string | null>();
    turnstileState.getToken.mockReturnValueOnce(token.promise);
    tarkovDevState.importState.value = 'preview';
    tarkovDevState.previewData.value = {
      displayName: 'Tester',
      gameEditionGuess: null,
      pmcFaction: 'USEC',
      prestigeLevel: 0,
      skills: {},
      tarkovUid: 123456,
      totalXP: 0,
      updatedAt: Date.now() - 3 * 86_400_000,
    };
    const wrapper = createWrapper();
    const vm = asVm<{
      handleTarkovDevPreviewRefetch: () => Promise<void>;
      handleTarkovDevConfirm: () => Promise<void>;
      tarkovDevSingleConfirmDisabled: boolean;
    }>(wrapper.findComponent(TarkovDevImportCard).vm);
    const refetch = vm.handleTarkovDevPreviewRefetch();
    await flushPromises();
    expect(vm.tarkovDevSingleConfirmDisabled).toBe(true);
    await vm.handleTarkovDevConfirm();
    expect(tarkovDevFns.confirmImport).not.toHaveBeenCalled();
    token.resolve('turnstile-token');
    await refetch;
    expect(tarkovDevFns.parseProfileUrl).toHaveBeenCalledTimes(1);
    expect(vm.tarkovDevSingleConfirmDisabled).toBe(false);
  });
  it('forwards tarkovDevImported from the tarkov.dev card', () => {
    const wrapper = createWrapper();
    const payload = { mode: 'pve' as const, modes: ['pve' as const], editionResolved: true };
    wrapper.findComponent(TarkovDevImportCard).vm.$emit('tarkovDevImported', payload);
    expect(wrapper.emitted('tarkovDevImported')).toEqual([[payload]]);
  });
  it('focuses the profile URL input after the tarkov.dev lookup opens', async () => {
    tarkovStoreState.tarkovUid = null;
    const wrapper = createWrapper({}, { attachTo: document.body });
    try {
      wrapper.findComponent({ name: 'TarkovDevLookupHelper' }).vm.$emit('openedLookup');
      await flushPromises();
      expect(document.activeElement).toBe(wrapper.get('#tarkov-dev-profile-url').element);
    } finally {
      wrapper.unmount();
    }
  });
  it('unlinks a tarkov.dev profile without resetting imported tracker data', () => {
    tarkovStoreState.tarkovUid = 123456;
    const wrapper = createWrapper();
    asVm<{ handleTarkovDevUnlink: () => void }>(
      wrapper.findComponent(TarkovDevImportCard).vm
    ).handleTarkovDevUnlink();
    expect(tarkovStoreState.setTarkovUid).toHaveBeenCalledWith(null);
    expect(tarkovStoreState.tarkovUid).toBeNull();
    expect(backupFns.resetImport).not.toHaveBeenCalled();
    expect(tarkovDevFns.reset).not.toHaveBeenCalled();
  });
  it('unlink resets refetch mode back to the current game mode', () => {
    tarkovStoreState.tarkovUid = 123456;
    const wrapper = createWrapper();
    asVm<{ selectTarkovDevRefetchMode: (mode: 'pve') => void }>(
      wrapper.findComponent(TarkovDevImportCard).vm
    ).selectTarkovDevRefetchMode('pve');
    expect(tarkovStoreState.currentMode).toBe('pvp');
    asVm<{ handleTarkovDevUnlink: () => void }>(
      wrapper.findComponent(TarkovDevImportCard).vm
    ).handleTarkovDevUnlink();
    // The unlink handler resets refetchMode to currentGameMode (pvp).
    expect(tarkovStoreState.setTarkovUid).toHaveBeenCalledWith(null);
  });
  it('resetTarkovDevImport clears fixed target mode and resets import state', () => {
    tarkovDevState.importState.value = 'preview';
    const wrapper = createWrapper();
    const vm = asVm<{
      tarkovDevFixedTargetMode: 'pvp' | 'pve' | null;
      resetTarkovDevImport: () => void;
    }>(wrapper.findComponent(TarkovDevImportCard).vm);
    vm.tarkovDevFixedTargetMode = 'pve';
    vm.resetTarkovDevImport();
    expect(vm.tarkovDevFixedTargetMode).toBeNull();
    expect(tarkovDevFns.reset).toHaveBeenCalled();
  });
  it('keeps parsed tarkov.dev skill values collapsed behind preview details', () => {
    tarkovDevState.importState.value = 'preview';
    tarkovDevState.previewData.value = {
      displayName: 'Tester',
      gameEditionGuess: null,
      pmcFaction: 'USEC',
      prestigeLevel: 0,
      skills: {
        Strength: 12,
        Endurance: 5,
        MyUnknownSkill: 2,
      },
      tarkovUid: 123456,
      totalXP: 0,
    };
    const wrapper = createWrapper();
    const skillDetails = wrapper.find('details');
    expect(skillDetails.exists()).toBe(true);
    expect(skillDetails.attributes('open')).toBeUndefined();
    expect(wrapper.text()).toContain('settings.tarkov_dev_import.skills_details_toggle');
    expect(wrapper.text()).toContain('Endurance');
    expect(wrapper.text()).toContain('Strength');
    expect(wrapper.text()).toContain('My Unknown Skill');
    expect(wrapper.text()).toContain('12');
  });
  it('asks how to handle a higher in-game prestige before a tarkov.dev import', async () => {
    tarkovDevState.importState.value = 'preview';
    tarkovDevState.previewData.value = {
      displayName: 'Tester',
      gameEditionGuess: null,
      pmcFaction: 'USEC',
      prestigeLevel: 1,
      skills: {},
      tarkovUid: 123456,
      totalXP: 0,
    };
    tarkovDevFns.prestigeMismatchFor.mockReturnValue({ importedLevel: 1, trackerLevel: 0 });
    const wrapper = createWrapper();
    const choice = wrapper.find('[data-testid="tarkov-dev-prestige-choice-pvp"]');
    expect(choice.exists()).toBe(true);
    expect(choice.text()).toContain('settings.tarkov_dev_import.prestige_choice_required');
    const confirm = () => findButtonByText(wrapper, 'common.confirm_import')!;
    expect(confirm().attributes('disabled')).toBeDefined();
    await choice.findAll('button.account-option')[1]!.trigger('click');
    expect(tarkovDevFns.setPrestigeChoice).toHaveBeenLastCalledWith('pvp', 'level_only');
    expect(confirm().attributes('disabled')).toBeUndefined();
    wrapper.unmount();
  });
  it('keeps confirm disabled for a signed-out archive choice', async () => {
    tarkovDevState.loggedIn = false;
    tarkovDevState.importState.value = 'preview';
    tarkovDevState.previewData.value = {
      displayName: 'Tester',
      gameEditionGuess: null,
      pmcFaction: 'USEC',
      prestigeLevel: 1,
      skills: {},
      tarkovUid: 123456,
      totalXP: 0,
    };
    tarkovDevFns.prestigeMismatchFor.mockReturnValue({ importedLevel: 1, trackerLevel: 0 });
    tarkovDevState.prestigeChoices.value = { pvp: 'archive' };
    const wrapper = createWrapper();
    await flushPromises();
    expect(
      findButtonByText(wrapper, 'common.confirm_import')!.attributes('disabled')
    ).toBeDefined();
    wrapper.unmount();
  });
  it('only reports an archive choice once the confirmation word is typed', async () => {
    tarkovDevState.importState.value = 'preview';
    tarkovDevState.previewData.value = {
      displayName: 'Tester',
      gameEditionGuess: null,
      pmcFaction: 'USEC',
      prestigeLevel: 2,
      skills: {},
      tarkovUid: 123456,
      totalXP: 0,
    };
    tarkovDevFns.prestigeMismatchFor.mockReturnValue({ importedLevel: 2, trackerLevel: 0 });
    const wrapper = createWrapper();
    const choice = wrapper.find('[data-testid="tarkov-dev-prestige-choice-pvp"]');
    await choice.findAll('button.account-option')[0]!.trigger('click');
    expect(tarkovDevFns.setPrestigeChoice).not.toHaveBeenCalled();
    await choice.find('input').setValue('settings.prestige.confirm_word');
    expect(tarkovDevFns.setPrestigeChoice).toHaveBeenLastCalledWith('pvp', 'archive');
    wrapper.unmount();
  });
  it('replaces the save button with a reason once the prestige level changed', async () => {
    const prestigeStart = Date.parse('2026-11-01T00:00:00Z');
    const events = [
      {
        mode: 'pvp' as const,
        status: 'completed' as const,
        questId: '5ac2426c86f774138762edfe',
        eventKey: 'old',
        occurredAt: prestigeStart - 86_400_000,
        timestamp: '2026-10-31 00:00:00.000',
      },
    ];
    eftLogsState.previewLevels = { pvp: 1, pve: 0 };
    tarkovStoreState.prestigeLevels.pvp = 2;
    eftLogsState.importState.value = 'preview';
    eftLogsState.previewData.value = { events };
    eftLogsState.prestigeCutoffs.value = { pvp: prestigeStart };
    eftLogsState.selection.value = createEftLogImportSelection(events, { pvp: prestigeStart + 1 });
    const wrapper = createWrapper({ view: 'imports' });
    expect(findButtonByText(wrapper, 'prestige_cutoff.save_as_start')).toBeUndefined();
    expect(wrapper.find('[data-testid="eft-log-cutoff-pvp"]').text()).toContain(
      'settings.log_import.prestige_cutoff.level_changed'
    );
    wrapper.unmount();
  });
  it('warns when a prestiged mode has no start time to cut old logs at', async () => {
    const events = [
      {
        mode: 'pvp' as const,
        status: 'completed' as const,
        questId: '5ac2426c86f774138762edfe',
        eventKey: 'any',
        occurredAt: Date.parse('2026-10-31T00:00:00Z'),
        timestamp: '2026-10-31 00:00:00.000',
      },
    ];
    tarkovStoreState.prestigeLevels.pvp = 2;
    eftLogsState.importState.value = 'preview';
    eftLogsState.previewData.value = { events };
    eftLogsState.selection.value = createEftLogImportSelection(events);
    const wrapper = createWrapper({ view: 'imports' });
    expect(wrapper.find('[data-testid="eft-log-cutoff-pvp"]').text()).toContain(
      'settings.log_import.prestige_cutoff.missing_start'
    );
    expect(wrapper.find('[data-testid="eft-log-cutoff-pve"]').exists()).toBe(false);
    tarkovStoreState.prestigeLevels.pvp = 0;
    wrapper.unmount();
    expect(
      createWrapper({ view: 'imports' }).find('[data-testid="eft-log-prestige-cutoff"]').exists()
    ).toBe(false);
  });
  it('lists quests skipped by the prestige cutoff and saves an adjusted cutoff', async () => {
    const prestigeStart = Date.parse('2026-11-01T00:00:00Z');
    const events = [
      {
        mode: 'pvp' as const,
        status: 'completed' as const,
        questId: '5ac2426c86f774138762edfe',
        eventKey: 'old',
        occurredAt: prestigeStart - 86_400_000,
        timestamp: '2026-10-31 00:00:00.000',
      },
    ];
    tarkovStoreState.prestigeLevels.pvp = 1;
    eftLogsState.importState.value = 'preview';
    eftLogsState.previewData.value = { events };
    eftLogsState.prestigeCutoffs.value = { pvp: prestigeStart };
    eftLogsState.selection.value = createEftLogImportSelection(events, { pvp: prestigeStart });
    const wrapper = createWrapper({ view: 'imports' });
    const notice = wrapper.find('[data-testid="eft-log-cutoff-pvp"]');
    expect(notice.text()).toContain('settings.log_import.prestige_cutoff.skipping_prestige');
    expect(notice.text()).toContain('"count":1');
    expect(notice.text()).toContain('Shortage');
    expect(findButtonByText(wrapper, 'prestige_cutoff.save_as_start')).toBeUndefined();
    eftLogsState.selection.value = {
      ...eftLogsState.selection.value,
      since: { pvp: prestigeStart + 1000 },
    };
    await flushPromises();
    await findButtonByText(wrapper, 'prestige_cutoff.save_as_start')!.trigger('click');
    await flushPromises();
    expect(eftLogsFns.savePrestigeStart).toHaveBeenCalledWith('pvp');
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'settings.log_import.prestige_cutoff.saved' })
    );
    wrapper.unmount();
  });
  it('forwards tarkov.dev confirmation using current target mode', async () => {
    tarkovStoreState.currentMode = 'pve';
    const wrapper = createWrapper();
    await asVm<{ handleTarkovDevConfirm: () => Promise<void> }>(
      wrapper.findComponent(TarkovDevImportCard).vm
    ).handleTarkovDevConfirm();
    expect(tarkovDevFns.confirmImport).toHaveBeenCalledWith('pve');
    asVm<{ resetTarkovDevImport: () => void }>(
      wrapper.findComponent(TarkovDevImportCard).vm
    ).resetTarkovDevImport();
    expect(tarkovDevFns.reset).toHaveBeenCalledTimes(1);
  });
  it.each([
    { expected: 'https://tarkov.dev/players/regular/123456', mode: 'pvp' as const },
    { expected: 'https://tarkov.dev/players/pve/123456', mode: 'pve' as const },
  ])('builds linked tarkov.dev url from the current mode ($mode)', ({ mode, expected }) => {
    tarkovStoreState.currentMode = mode;
    tarkovStoreState.tarkovUid = 123456;
    const wrapper = createWrapper();
    expect(
      asVm<{ tarkovDevProfileUrl: string }>(wrapper.findComponent(TarkovDevImportCard).vm)
        .tarkovDevProfileUrl
    ).toBe(expected);
  });
  it('forwards EFT logs confirmation using current target mode', async () => {
    tarkovStoreState.currentMode = 'pve';
    const wrapper = createWrapper();
    await asVm<{ handleEftLogsConfirm: () => Promise<void> }>(
      wrapper.findComponent(EftLogImportCard).vm
    ).handleEftLogsConfirm();
    expect(eftLogsFns.confirmImport).toHaveBeenCalledWith('pve');
    asVm<{ resetEftLogsImport: () => void }>(
      wrapper.findComponent(EftLogImportCard).vm
    ).resetEftLogsImport();
    expect(eftLogsFns.reset).toHaveBeenCalledTimes(1);
  });
  it('shows info toast when EFT logs import has no quest events', async () => {
    eftLogsFns.parseFiles.mockImplementation(async () => {
      eftLogsState.importState.value = 'error';
      eftLogsState.importError.value = 'settings.log_import.errors.no_quest_events_found';
    });
    const wrapper = createWrapper();
    wrapper
      .findComponent({ name: 'EftLogDropzone' })
      .vm.$emit('selectFiles', [
        new File(['mock-log'], 'push-notifications_000.log', { type: 'text/plain' }),
      ]);
    await flushPromises();
    expect(eftLogsFns.parseFiles).toHaveBeenCalledTimes(1);
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        color: 'info',
        title: 'settings.log_import.cleared_logs_toast_title',
        description: 'settings.log_import.cleared_logs_toast_description',
      })
    );
  });
  it('shows info toast when EFT logs import has no notification logs', async () => {
    eftLogsFns.parseFiles.mockImplementation(async () => {
      eftLogsState.importState.value = 'error';
      eftLogsState.importError.value = 'settings.log_import.errors.no_notification_logs_found';
    });
    const wrapper = createWrapper();
    wrapper
      .findComponent({ name: 'EftLogDropzone' })
      .vm.$emit('selectFiles', [new File(['mock-log'], 'backend_000.log', { type: 'text/plain' })]);
    await flushPromises();
    expect(eftLogsFns.parseFiles).toHaveBeenCalledTimes(1);
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        color: 'info',
        title: 'settings.log_import.cleared_logs_toast_title',
        description: 'settings.log_import.cleared_logs_toast_description',
      })
    );
  });
  it('shows the multi-account notice and switches the previewed account', async () => {
    eftLogsState.importState.value = 'preview';
    eftLogsState.previewData.value = {
      availableAccounts: [
        { id: '2222222222', sessionCount: 3, lastSeen: Date.parse('2026-02-21T10:00:00Z') },
        { id: '1111111111', sessionCount: 2, lastSeen: Date.parse('2026-02-20T10:00:00Z') },
      ],
      availableVersions: ['1.2.0.0.47888'],
      chatMessageCount: 2,
      completionEventCount: 1,
      dedupedCompletionEventCount: 1,
      dedupedStartedEventCount: 0,
      filesParsed: 1,
      hasMultipleAccounts: true,
      includedVersions: ['1.2.0.0.47888'],
      matchedStartedTaskIds: [],
      matchedStartedTaskIdsByMode: { pve: [], pvp: [], unknown: [] },
      matchedTaskIds: ['61604635c725987e815b1a46'],
      matchedTaskIdsByMode: { pve: [], pvp: ['61604635c725987e815b1a46'], unknown: [] },
      questIds: ['61604635c725987e815b1a46'],
      scannedEntries: 20,
      selectedAccount: '2222222222',
      sourceFileName: 'Logs.zip',
      startedEventCount: 0,
      startedQuestIds: [],
      unmatchedQuestIds: [],
      unmatchedStartedQuestIds: [],
      versionSessionCounts: { '1.2.0.0.47888': 5 },
    };
    const wrapper = createWrapper();
    expect(wrapper.text()).toContain('settings.log_import.multiple_accounts_title');
    expect(wrapper.find('[role="radiogroup"]').attributes('aria-label')).toBe(
      'settings.log_import.account_filter_label'
    );
    const options = wrapper.findAll('.account-option');
    expect(options).toHaveLength(2);
    expect(options.map((o) => o.attributes('data-selected'))).toEqual(['true', 'false']);
    expect(wrapper.text()).not.toContain('2222222222');
    expect(wrapper.text()).not.toContain('1111111111');
    await options[1]!.trigger('click');
    expect(eftLogsFns.setAccount).toHaveBeenCalledWith('1111111111');
    wrapper.unmount();
  });
  it('hides the account selector when at most one account is available', () => {
    eftLogsState.importState.value = 'preview';
    eftLogsState.previewData.value = {
      availableAccounts: [{ id: '1111111111', sessionCount: 1, lastSeen: null }],
      hasMultipleAccounts: false,
      matchedStartedTaskIdsByMode: { pve: [], pvp: [], unknown: [] },
      matchedTaskIds: [],
      matchedTaskIdsByMode: { pve: [], pvp: [], unknown: [] },
      questIds: [],
      selectedAccount: '1111111111',
      sourceFileName: 'Logs.zip',
      startedQuestIds: [],
      unmatchedQuestIds: [],
      unmatchedStartedQuestIds: [],
    };
    const wrapper = createWrapper();
    expect(wrapper.find('.account-option').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('settings.log_import.multiple_accounts_title');
    wrapper.unmount();
  });
  it('hides EFT mode toggle when all matched events are auto-detected', () => {
    eftLogsState.importState.value = 'preview';
    eftLogsState.previewData.value = {
      chatMessageCount: 2,
      completionEventCount: 1,
      dedupedCompletionEventCount: 1,
      dedupedStartedEventCount: 0,
      filesParsed: 1,
      matchedStartedTaskIds: [],
      matchedStartedTaskIdsByMode: { pve: [], pvp: [], unknown: [] },
      matchedTaskIds: ['61604635c725987e815b1a46'],
      matchedTaskIdsByMode: { pve: [], pvp: ['61604635c725987e815b1a46'], unknown: [] },
      questIds: ['61604635c725987e815b1a46'],
      scannedEntries: 20,
      sourceFileName: 'Logs.zip',
      startedEventCount: 0,
      startedQuestIds: [],
      unmatchedQuestIds: [],
      unmatchedStartedQuestIds: [],
    };
    const wrapper = createWrapper();
    expect(wrapper.find('game-mode-toggle-stub').exists()).toBe(false);
    expect(wrapper.text()).toContain('common.pvp');
  });
  it('shows EFT mode toggle and disables every mode while import is applying', async () => {
    eftLogsState.importState.value = 'preview';
    eftLogsState.previewData.value = {
      chatMessageCount: 2,
      completionEventCount: 1,
      dedupedCompletionEventCount: 1,
      dedupedStartedEventCount: 0,
      filesParsed: 1,
      matchedStartedTaskIds: [],
      matchedStartedTaskIdsByMode: { pve: [], pvp: [], unknown: ['5ac2426c86f774138762edfe'] },
      matchedTaskIds: ['61604635c725987e815b1a46'],
      matchedTaskIdsByMode: { pve: [], pvp: [], unknown: ['61604635c725987e815b1a46'] },
      questIds: ['61604635c725987e815b1a46'],
      scannedEntries: 20,
      sourceFileName: 'Logs.zip',
      startedEventCount: 0,
      startedQuestIds: [],
      unmatchedQuestIds: [],
      unmatchedStartedQuestIds: [],
    };
    const wrapper = createWrapper();
    expect(wrapper.find('game-mode-toggle-stub').exists()).toBe(true);
    const toggle = wrapper.findComponent({ name: 'GameModeToggle' });
    expect(toggle.props('disabledModes')).toEqual([]);
    eftLogsState.isImporting.value = true;
    await wrapper.vm.$nextTick();
    expect(toggle.props('disabledModes')).toEqual(['pvp', 'pve']);
    expect(wrapper.text()).toContain(
      'An Apple a Day Keeps the Doctor Away (61604635c725987e815b1a46)'
    );
    expect(wrapper.text()).toContain('Shortage (5ac2426c86f774138762edfe)');
  });
  it.each(['before-season', 'missing-date'])(
    'keeps Seasonal log imports disabled during the break (%s)',
    async (dateCase) => {
      const questId = '61604635c725987e815b1a46';
      const oldDate = new Date(Date.parse(ACTIVE_SEASON.startsAt!) - 86400000)
        .toISOString()
        .replace('T', ' ')
        .replace('Z', '');
      const parsed = parseEftLogsForQuestImport(
        [
          {
            name: 'notifications.log',
            text: `${oldDate}|Info|notifications|Got notification | ChatMessageReceived\n${JSON.stringify({ eventId: 'old', message: { type: 12, templateId: questId } })}\n`,
          },
        ],
        [questId],
        { taskIdsByMode: { pvp: [questId], pve: [questId], seasonal: [questId] } }
      );
      if (dateCase === 'missing-date') parsed.events[0]!.timestamp = null;
      eftLogsState.importState.value = 'preview';
      eftLogsState.previewData.value = {
        ...parsed,
        scannedEntries: 1,
        sourceFileName: 'notifications.log',
      };
      tarkovStoreState.currentMode = 'seasonal';
      const wrapper = createWrapper();
      await wrapper
        .findComponent({ name: 'GameModeToggle' })
        .vm.$emit('update:modelValue', 'seasonal');
      await wrapper.vm.$nextTick();
      const vm = asVm<{ eftLogsCompletedCount: number }>(
        wrapper.findComponent(EftLogImportCard).vm
      );
      expect(vm.eftLogsCompletedCount).toBe(0);
      const confirm = wrapper
        .findAll('button')
        .find((button) => button.text().includes('common.confirm_import'))!;
      expect(confirm.attributes('disabled')).toBeDefined();
      await wrapper.findComponent({ name: 'GameModeToggle' }).vm.$emit('update:modelValue', 'pvp');
      await wrapper.vm.$nextTick();
      expect(vm.eftLogsCompletedCount).toBe(1);
      expect(wrapper.text()).not.toContain('settings.log_import.errors.outside_active_season');
      expect(confirm.attributes('disabled')).toBeUndefined();
    }
  );
  it('excludes completed tasks from EFT active task count', () => {
    eftLogsState.importState.value = 'preview';
    eftLogsState.previewData.value = {
      chatMessageCount: 3,
      completionEventCount: 2,
      dedupedCompletionEventCount: 2,
      dedupedStartedEventCount: 2,
      filesParsed: 1,
      matchedStartedTaskIds: ['61604635c725987e815b1a46', '5ac2426c86f774138762edfe'],
      matchedStartedTaskIdsByMode: {
        pve: [],
        pvp: ['61604635c725987e815b1a46', '5ac2426c86f774138762edfe'],
        unknown: [],
      },
      matchedTaskIds: ['61604635c725987e815b1a46'],
      matchedTaskIdsByMode: { pve: [], pvp: ['61604635c725987e815b1a46'], unknown: [] },
      questIds: ['61604635c725987e815b1a46'],
      scannedEntries: 30,
      sourceFileName: 'Logs.zip',
      startedEventCount: 2,
      startedQuestIds: ['61604635c725987e815b1a46', '5ac2426c86f774138762edfe'],
      unmatchedQuestIds: [],
      unmatchedStartedQuestIds: [],
    };
    eftLogsState.previewData.value.events = [
      {
        eventKey: 'complete',
        questId: '61604635c725987e815b1a46',
        mode: 'pvp',
        status: 'completed',
        timestamp: '2026-08-29 10:00:00.000',
      },
      {
        eventKey: 'start',
        questId: '61604635c725987e815b1a46',
        mode: 'pvp',
        status: 'started',
        timestamp: '2026-08-29 09:00:00.000',
      },
      {
        eventKey: 'active',
        questId: '5ac2426c86f774138762edfe',
        mode: 'pvp',
        status: 'started',
        timestamp: '2026-08-29 09:00:00.000',
      },
    ];
    const wrapper = createWrapper();
    expect(
      asVm<{ eftLogsCompletedCount: number }>(wrapper.findComponent(EftLogImportCard).vm)
        .eftLogsCompletedCount
    ).toBe(1);
    expect(
      asVm<{ eftLogsActiveCount: number }>(wrapper.findComponent(EftLogImportCard).vm)
        .eftLogsActiveCount
    ).toBe(1);
  });
  it('routes archive copy selection into the existing preview', async () => {
    backupState.recoveryArchiveEntries.value = [
      { kind: 'original', index: 0 },
      { kind: 'older', index: 1 },
    ];
    const wrapper = createWrapper({ view: 'backup' });
    await wrapper.get('[data-testid="recovery-archive-entry-1"]').trigger('click');
    expect(backupFns.reviewRecoveryArchiveEntry).toHaveBeenCalledWith(1);
  });
  it.each(['older-tab-review-1', 'recovery-archive-entry-0'])(
    'prevents %s from interrupting a retained copy restore',
    async (testId) => {
      backupState.legacyProgressRecoveryCount.value = 1;
      backupState.recoveryArchiveEntries.value = [{ kind: 'original', index: 0 }];
      backupState.restoringSupersededProgress.value = true;
      const wrapper = createWrapper({ view: 'backup' });
      const button = wrapper.get('[data-testid="' + testId + '"]');
      expect(button.attributes('disabled')).toBeDefined();
      backupState.restoringSupersededProgress.value = false;
      await wrapper.vm.$nextTick();
      expect(button.attributes('disabled')).toBeUndefined();
    }
  );
  it('keeps the device archive behind a quiet link until older edits need recovery', async () => {
    const wrapper = createWrapper({ view: 'backup' });
    expect(wrapper.find('[data-testid="recovery-copies"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="device-progress-recovery-export"]').exists()).toBe(false);
    await wrapper.get('[data-testid="device-recovery-archive-download"]').trigger('click');
    expect(backupFns.exportDeviceProgressRecovery).toHaveBeenCalledOnce();
    expect(wrapper.find('[data-testid="older-tab-cleanup-confirm"]').exists()).toBe(false);
  });
  it('announces recovery copies added from a superseded-progress file', async () => {
    backupFns.parseBackupFile.mockImplementation(async () => {
      backupState.recoveryCopiesImport.value = { added: 2, alreadyPresent: 0 };
    });
    const wrapper = createWrapper({ view: 'backup' });
    await asVm<{ handleBackupFileChange: (event: Event) => Promise<void> }>(
      wrapper.findComponent(BackupRestoreCard).vm
    ).handleBackupFileChange({
      target: { files: [new File(['{}'], 'copies.json')], value: 'selected' },
    } as unknown as Event);
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        color: 'success',
        title: 'settings.data_management.recovery_copies_added:{"count":2}',
      })
    );
  });
  it('says so when a superseded-progress file adds nothing new', async () => {
    backupFns.parseBackupFile.mockImplementation(async () => {
      backupState.recoveryCopiesImport.value = { added: 0, alreadyPresent: 3 };
    });
    const wrapper = createWrapper({ view: 'backup' });
    await asVm<{ handleBackupFileChange: (event: Event) => Promise<void> }>(
      wrapper.findComponent(BackupRestoreCard).vm
    ).handleBackupFileChange({
      target: { files: [new File(['{}'], 'copies.json')], value: 'selected' },
    } as unknown as Event);
    expect(toastAddMock).toHaveBeenCalledWith({
      color: 'info',
      title: 'settings.data_management.recovery_copies_already_present',
    });
  });
  it('offers export and cleanup when uncaptured older edits fill recovery', async () => {
    backupState.legacyProgressRecoveryOverflow.value = true;
    const wrapper = createWrapper({ view: 'backup' });
    expect(wrapper.text()).toContain('settings.data_management.older_tab_recovery_full');
    await wrapper.get('[data-testid="older-tab-cleanup"]').trigger('click');
    await wrapper.get('[data-testid="older-tab-cleanup-confirm"]').trigger('click');
    expect(backupFns.exportDeviceProgressRecovery).toHaveBeenCalledWith();
    expect(backupFns.confirmRecoveryArchiveSaved).not.toHaveBeenCalled();
    await wrapper.get('[data-testid="older-tab-cleanup-saved-confirm"]').trigger('click');
    expect(backupFns.confirmRecoveryArchiveSaved).toHaveBeenCalledOnce();
  });
  it('requires confirmation before exporting and clearing older copies', async () => {
    backupState.legacyProgressRecoveryCount.value = 2;
    const wrapper = createWrapper({ view: 'backup' });
    await wrapper.get('[data-testid="older-tab-cleanup"]').trigger('click');
    expect(backupFns.exportDeviceProgressRecovery).not.toHaveBeenCalled();
    await wrapper.get('[data-testid="older-tab-cleanup-confirm"]').trigger('click');
    expect(backupFns.exportDeviceProgressRecovery).toHaveBeenCalledWith();
    expect(backupFns.confirmRecoveryArchiveSaved).not.toHaveBeenCalled();
    await wrapper.get('[data-testid="older-tab-cleanup-saved-confirm"]').trigger('click');
    expect(backupFns.confirmRecoveryArchiveSaved).toHaveBeenCalledOnce();
  });
  it('asks for a new recovery archive after the account changes', async () => {
    backupState.legacyProgressRecoveryOverflow.value = true;
    backupFns.confirmRecoveryArchiveSaved.mockRejectedValueOnce(
      new Error('settings.data_management.recovery_owner_changed')
    );
    const wrapper = createWrapper({ view: 'backup' });
    await wrapper.get('[data-testid="older-tab-cleanup"]').trigger('click');
    await wrapper.get('[data-testid="older-tab-cleanup-confirm"]').trigger('click');
    await wrapper.get('[data-testid="older-tab-cleanup-saved-confirm"]').trigger('click');
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'settings.data_management.recovery_owner_changed' })
    );
  });
  it('keeps saved-file confirmation and reports a failed native cleanup', async () => {
    backupState.legacyProgressRecoveryCount.value = 1;
    backupFns.confirmRecoveryArchiveSaved.mockRejectedValueOnce(new Error('cleanup failed'));
    const wrapper = createWrapper({ view: 'backup' });
    await wrapper.get('[data-testid="older-tab-cleanup"]').trigger('click');
    await wrapper.get('[data-testid="older-tab-cleanup-confirm"]').trigger('click');
    await wrapper.get('[data-testid="older-tab-cleanup-saved-confirm"]').trigger('click');
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        color: 'error',
        description: 'settings.data_management.recovery_cleanup_failed',
      })
    );
    expect(wrapper.find('[data-testid="older-tab-cleanup-saved-confirm"]').exists()).toBe(true);
  });
  it('lazy-loads Turnstile only after engaging with Tarkov.dev profile import', async () => {
    turnstileState.enabled = true;
    const wrapper = createWrapper({ view: 'imports' });
    expect(wrapper.text()).not.toContain('settings.tarkov_dev_import.turnstile_hint');
    asVm<{ tarkovDevProfileUrlInput: string }>(
      wrapper.findComponent(TarkovDevImportCard).vm
    ).tarkovDevProfileUrlInput = 'https://tarkov.dev/players/regular/8560316';
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain('settings.tarkov_dev_import.turnstile_hint');
  });
  it('guides linked users through opening their profile before showing refetch and Turnstile', async () => {
    turnstileState.enabled = true;
    tarkovStoreState.tarkovUid = 123456;
    const wrapper = createWrapper({ view: 'imports' });
    expect(wrapper.text()).not.toContain('settings.tarkov_dev_import.turnstile_hint');
    expect(
      findButtonByText(wrapper, 'settings.tarkov_dev_import.open_profile_and_continue')
    ).toBeDefined();
    expect(findButtonByText(wrapper, 'settings.tarkov_dev_import.refetch_profile')).toBeUndefined();
    await findButtonByText(wrapper, 'settings.tarkov_dev_import.already_viewed_continue')!.trigger(
      'click'
    );
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain('settings.tarkov_dev_import.turnstile_hint');
    expect(findButtonByText(wrapper, 'settings.tarkov_dev_import.refetch_profile')).toBeDefined();
  });
  it('guides stale recovery through refreshing first before revealing stale opt-in', async () => {
    tarkovDevState.importState.value = 'error';
    tarkovDevState.importErrorCode.value = 'profile_stale';
    tarkovDevState.importErrorMeta.value = { days: 12 };
    tarkovDevFns.parseProfileUrl.mockResolvedValue({
      mode: 'pvp',
      profileJsonUrl: 'https://players.tarkov.dev/profile/8560316.json',
      tarkovUid: 8560316,
    });
    const wrapper = createWrapper({ view: 'imports' });
    asVm<{ tarkovDevProfileUrlInput: string }>(
      wrapper.findComponent(TarkovDevImportCard).vm
    ).tarkovDevProfileUrlInput = 'https://tarkov.dev/players/regular/8560316';
    await wrapper.vm.$nextTick();
    expect(
      findButtonByText(wrapper, 'settings.tarkov_dev_import.refresh_on_tarkov_dev')
    ).toBeDefined();
    expect(
      findButtonByText(wrapper, 'settings.tarkov_dev_import.continue_stale_anyway')
    ).toBeUndefined();
    await findButtonByText(wrapper, 'settings.tarkov_dev_import.stale_skip_refresh_link')!.trigger(
      'click'
    );
    await findButtonByText(wrapper, 'settings.tarkov_dev_import.continue_stale_anyway')!.trigger(
      'click'
    );
    expect(tarkovDevFns.parseProfileUrl).toHaveBeenCalledWith(
      'https://tarkov.dev/players/regular/8560316',
      { allowStale: true, fresh: false, turnstileToken: null }
    );
  });
  it('retries and accepts the last requested mode when the pasted profile has a different mode', async () => {
    const wrapper = createWrapper({ view: 'imports' });
    const vm = asVm<{
      tarkovDevProfileUrlInput: string;
      tarkovDevUrlModes: string[];
      handleTarkovDevProfileUrlSubmit: () => Promise<void>;
      handleTarkovDevStaleRetry: () => Promise<void>;
      handleTarkovDevAllowStale: () => Promise<void>;
    }>(wrapper.findComponent(TarkovDevImportCard).vm);
    vm.tarkovDevProfileUrlInput = 'https://tarkov.dev/players/regular/8560316';
    await wrapper.vm.$nextTick();
    vm.tarkovDevUrlModes = ['pve'];
    tarkovDevFns.parseProfileUrl.mockResolvedValue(null);
    await vm.handleTarkovDevProfileUrlSubmit();
    tarkovDevState.importState.value = 'error';
    tarkovDevState.importErrorCode.value = 'profile_stale';
    await vm.handleTarkovDevStaleRetry();
    await vm.handleTarkovDevAllowStale();
    const target = 'https://tarkov.dev/players/pve/8560316';
    expect(tarkovDevFns.parseProfileUrl.mock.calls).toEqual([
      [target, { fresh: false, turnstileToken: null }],
      [target, { fresh: true, turnstileToken: null }],
      [target, { fresh: false, allowStale: true, turnstileToken: null }],
    ]);
  });
  it.each([
    [5 * 60_000, '5 minutes ago'],
    [362 * 86_400_000, '12 months ago'],
  ])('shows relative updated time for %i ms with a timestamp tooltip', (age, label) => {
    const updatedAt = Date.now() - age;
    tarkovDevState.importState.value = 'preview';
    tarkovDevState.previewData.value = {
      displayName: 'TarkovTrackrORG',
      pmcFaction: 'USEC',
      experience: 125000,
      prestigeLevel: 0,
      skills: {},
      gameEditionGuess: null,
      tarkovUid: 8560316,
      updatedAt,
    };
    const wrapper = createWrapper({ view: 'imports' });
    const timeEl = wrapper.get('time');
    expect(timeEl.text()).toBe(label);
    expect(timeEl.element.parentElement?.getAttribute('data-tooltip')).toContain(
      String(new Date(updatedAt).getFullYear())
    );
    wrapper.unmount();
  });
  it('renders multi-mode tarkov.dev preview and imports selected ready modes together', async () => {
    const now = Date.now();
    tarkovDevState.importState.value = 'preview';
    tarkovDevState.multiPreview.value = {
      tarkovUid: 8560316,
      requestedModes: ['pvp', 'pve', 'seasonal'],
      modes: {
        pvp: {
          status: 'ok',
          source: {
            mode: 'pvp',
            profileJsonUrl: 'https://players.tarkov.dev/profile/8560316.json',
            tarkovUid: 8560316,
          },
          data: {
            displayName: 'PvpPlayer',
            pmcFaction: 'USEC',
            totalXP: 0,
            prestigeLevel: 1,
            skills: { Endurance: 10 },
            gameEditionGuess: 1,
            tarkovUid: 8560316,
            updatedAt: now - 5 * 60_000,
          },
        },
        pve: {
          status: 'stale',
          ageDays: 10,
          maxUpdatedAgeDays: 7,
          updatedAt: now - 10 * 86_400_000,
          source: {
            mode: 'pve',
            profileJsonUrl: 'https://players.tarkov.dev/pve/8560316.json',
            tarkovUid: 8560316,
          },
        },
        seasonal: {
          status: 'not_found',
          source: {
            mode: 'seasonal',
            profileJsonUrl: 'https://players.tarkov.dev/pvp-season/8560316.json',
            tarkovUid: 8560316,
          },
        },
      },
    };
    tarkovDevFns.confirmMultiImport.mockImplementation(async (modes) => {
      tarkovDevState.importState.value = 'success';
      return modes;
    });
    tarkovDevState.isImporting.value = true;
    const applying = createWrapper({ view: 'imports' });
    expect(applying.getComponent(TarkovDevModeReadyBody).props('refreshDisabled')).toBe(true);
    expect(applying.getComponent(TarkovDevModeStatusBody).props('refreshDisabled')).toBe(true);
    applying.unmount();
    tarkovDevState.isImporting.value = false;
    const wrapper = createWrapper({ view: 'imports' });
    expect(wrapper.find('[data-testid="tarkov-dev-mode-card-pvp"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="tarkov-dev-mode-card-pve"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="tarkov-dev-mode-card-seasonal"]').exists()).toBe(true);
    expect(
      findButtonByText(wrapper, 'settings.tarkov_dev_import.include_stale_mode')
    ).toBeUndefined();
    await findButtonByText(wrapper, 'settings.tarkov_dev_import.stale_skip_refresh_link')!.trigger(
      'click'
    );
    await findButtonByText(wrapper, 'settings.tarkov_dev_import.include_stale_mode')!.trigger(
      'click'
    );
    await vi.waitFor(() =>
      expect(tarkovDevFns.refetchPreviewMode).toHaveBeenCalledWith('pve', {
        allowStale: true,
        fresh: false,
        turnstileToken: null,
      })
    );
    await vi.waitFor(() =>
      expect(
        findButtonByText(wrapper, 'common.confirm_import')!.attributes('disabled')
      ).toBeUndefined()
    );
    await findButtonByText(wrapper, 'common.confirm_import')!.trigger('click');
    expect(tarkovDevFns.confirmMultiImport).toHaveBeenCalledWith(['pvp']);
  });
  it('unlocks a cooldown row once its import cooldown expires', async () => {
    vi.useFakeTimers();
    tarkovDevState.importState.value = 'preview';
    tarkovDevState.multiPreview.value = {
      tarkovUid: 8560316,
      requestedModes: ['pve'],
      modes: { pve: { status: 'cooldown', expiresAt: Date.now() + 20_000 } },
    };
    const wrapper = createWrapper({ view: 'imports' });
    try {
      const row = wrapper.get('[data-testid="tarkov-dev-mode-card-pve"]');
      expect(row.text()).toContain('settings.tarkov_dev_import.mode_status_cooldown');
      await vi.advanceTimersByTimeAsync(30_000);
      expect(row.text()).toContain('settings.tarkov_dev_import.mode_status_fetchable');
      expect(row.find('input[type="checkbox"]').exists()).toBe(false);
    } finally {
      wrapper.unmount();
      vi.useRealTimers();
    }
  });
  it('keeps cleanup confirmation and shows failure when export or clearing fails', async () => {
    backupState.legacyProgressRecoveryCount.value = 1;
    backupFns.exportDeviceProgressRecovery.mockRejectedValueOnce(new Error('export failed'));
    const wrapper = createWrapper({ view: 'backup' });
    await wrapper.get('[data-testid="older-tab-cleanup"]').trigger('click');
    await wrapper.get('[data-testid="older-tab-cleanup-confirm"]').trigger('click');
    expect(toastAddMock).toHaveBeenCalledWith(expect.objectContaining({ color: 'error' }));
    expect(wrapper.find('[data-testid="older-tab-cleanup-confirm"]').exists()).toBe(true);
  });
  it('links a Logs folder, persists it, and runs 1-click Sync Logs and Full Re-scan', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    const queryPermission = vi.fn().mockResolvedValue('granted');
    const requestPermission = vi.fn().mockResolvedValue('granted');
    const isSameEntry = vi.fn().mockResolvedValue(true);
    class CloneableDirectoryHandle {
      kind = 'directory' as const;
      name = 'Logs';
      queryPermission = undefined as unknown;
    }
    Object.assign(CloneableDirectoryHandle.prototype, {
      queryPermission,
      requestPermission,
      isSameEntry,
      values: vi.fn(),
    });
    const handle = Object.assign(new CloneableDirectoryHandle(), {});
    delete (handle as { queryPermission?: unknown }).queryPermission;
    const pickerMock = vi.fn().mockResolvedValue(handle);
    vi.stubGlobal('showDirectoryPicker', pickerMock);
    const wrapper = createWrapper({ view: 'imports' });
    await flushPromises();
    await vi.waitFor(() => {
      const dropzone = wrapper.findComponent({ name: 'EftLogDropzone' });
      expect(dropzone.props('folderBusy')).toBe(false);
      const btn = findButtonByText(wrapper, 'settings.log_import.link_folder_button');
      expect(btn).toBeDefined();
      expect(btn!.attributes('disabled')).toBeUndefined();
    });
    await findButtonByText(wrapper, 'settings.log_import.link_folder_button')!.trigger('click');
    await vi.waitFor(() => expect(pickerMock).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(eftLogsFns.parseDirectoryHandle).toHaveBeenCalledTimes(1));
    expect(eftLogsFns.parseDirectoryHandle).toHaveBeenCalledWith(
      handle,
      expect.objectContaining({ since: undefined, isIncremental: false })
    );
    const reopened = useRememberedEftLogsFolder(() => null);
    expect(await reopened.load()).toMatchObject({ kind: 'directory', name: 'Logs' });
    const vm = asVm<{
      handleEftLogsFiles: (files: File[]) => Promise<void>;
      handleEftLogsConfirm: () => Promise<void>;
    }>(wrapper.findComponent(EftLogImportCard).vm);
    eftLogsFns.confirmImport.mockImplementation(async () => {
      eftLogsState.importState.value = 'success';
    });
    await vm.handleEftLogsFiles([new File(['log'], 'one-off.log')]);
    await vm.handleEftLogsConfirm();
    eftLogsFns.parseDirectoryHandle.mockClear();
    await vi.waitFor(() => {
      const btn = findButtonByText(wrapper, 'settings.log_import.sync_logs_button');
      expect(btn).toBeDefined();
      expect(btn!.attributes('disabled')).toBeUndefined();
    });
    await findButtonByText(wrapper, 'settings.log_import.sync_logs_button')!.trigger('click');
    await vi.waitFor(() => expect(eftLogsFns.parseDirectoryHandle).toHaveBeenCalledTimes(1));
    expect(eftLogsFns.parseDirectoryHandle).toHaveBeenCalledWith(
      handle,
      expect.objectContaining({ since: undefined, isIncremental: false })
    );
    const events = [
      {
        mode: 'pvp' as const,
        status: 'started' as const,
        questId: '61604635c725987e815b1a46',
        eventKey: 'earlier-event',
        timestamp: '2026-03-01 10:04:00.000',
      },
      {
        mode: 'pvp' as const,
        status: 'completed' as const,
        questId: '61604635c725987e815b1a46',
        eventKey: 'remembered-event',
        timestamp: '2026-03-01 10:05:00.000',
      },
    ];
    eftLogsState.previewData.value = {
      availableAccounts: [
        { id: '1111111111', sessionCount: 1, lastSeen: null, modes: ['pvp'] },
        { id: 'unidentified', sessionCount: 1, lastSeen: null, modes: [] },
      ],
      hasMultipleAccounts: false,
      selectedAccount: '1111111111',
      availableVersions: ['1.2.0.0.47888'],
      includedVersions: ['1.2.0.0.47888'],
      events,
    };
    eftLogsState.selection.value = createEftLogImportSelection(events);
    await vm.handleEftLogsConfirm();
    await reopened.load();
    const since = reopened.prefs.value.lastSyncedAt;
    expect(since).toEqual(expect.any(Number));
    eftLogsState.previewData.value = null;
    await findButtonByText(wrapper, 'settings.log_import.sync_logs_button')!.trigger('click');
    await vi.waitFor(() => expect(eftLogsFns.parseDirectoryHandle).toHaveBeenCalledTimes(2));
    expect(eftLogsFns.parseDirectoryHandle).toHaveBeenLastCalledWith(
      handle,
      expect.objectContaining({ since, isIncremental: true })
    );
    await vi.waitFor(() =>
      expect(
        findButtonByText(wrapper, 'settings.log_import.full_rescan_button')!.attributes('disabled')
      ).toBeUndefined()
    );
    await findButtonByText(wrapper, 'settings.log_import.full_rescan_button')!.trigger('click');
    await vi.waitFor(() => expect(eftLogsFns.parseDirectoryHandle).toHaveBeenCalledTimes(3));
    expect(eftLogsFns.parseDirectoryHandle).toHaveBeenLastCalledWith(
      handle,
      expect.objectContaining({ since: undefined, isIncremental: false })
    );
    wrapper.unmount();
  });
  it('starts a Full Re-scan from an open logs preview after discarding the preview', async () => {
    const originalImportState = eftLogsState.importState;
    const importState = ref<'idle' | 'preview' | 'success' | 'error'>('idle');
    eftLogsState.importState = importState as unknown as typeof originalImportState;
    try {
      vi.stubGlobal('indexedDB', new IDBFactory());
      class CloneableDirectoryHandle {
        kind = 'directory' as const;
        name = 'Logs';
      }
      Object.assign(CloneableDirectoryHandle.prototype, {
        queryPermission: vi.fn().mockResolvedValue('granted'),
        requestPermission: vi.fn().mockResolvedValue('granted'),
        isSameEntry: vi.fn().mockResolvedValue(true),
        values: vi.fn(),
      });
      const handle = new CloneableDirectoryHandle();
      vi.stubGlobal('showDirectoryPicker', vi.fn().mockResolvedValue(handle));
      const wrapper = createWrapper({ view: 'imports' });
      await flushPromises();
      await vi.waitFor(() => {
        const btn = findButtonByText(wrapper, 'settings.log_import.link_folder_button');
        expect(btn?.attributes('disabled')).toBeUndefined();
      });
      await findButtonByText(wrapper, 'settings.log_import.link_folder_button')!.trigger('click');
      await vi.waitFor(() => expect(eftLogsFns.parseDirectoryHandle).toHaveBeenCalledTimes(1));
      importState.value = 'preview';
      eftLogsFns.reset.mockImplementation(() => {
        importState.value = 'idle';
      });
      await flushPromises();
      const vm = asVm<{ handleFullEftLogsRescan: () => Promise<void> }>(
        wrapper.findComponent(EftLogImportCard).vm
      );
      await vm.handleFullEftLogsRescan();
      await vi.waitFor(() => expect(eftLogsFns.parseDirectoryHandle).toHaveBeenCalledTimes(2));
      expect(eftLogsFns.parseDirectoryHandle).toHaveBeenLastCalledWith(
        handle,
        expect.objectContaining({ since: undefined, isIncremental: false })
      );
      wrapper.unmount();
    } finally {
      eftLogsState.importState = originalImportState;
      eftLogsFns.reset.mockReset();
    }
  });
  it('resolves detected account nicknames without exposing full UIDs and supports local aliases', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      names: { '2222222222': 'MainPMC', '1111111111': null },
    });
    vi.stubGlobal('$fetch', fetchMock);
    eftLogsState.importState.value = 'preview';
    eftLogsState.previewData.value = {
      availableAccounts: [
        {
          id: '2222222222',
          sessionCount: 3,
          lastSeen: Date.parse('2026-02-21T10:00:00Z'),
          modes: ['pvp'],
        },
        {
          id: '1111111111',
          sessionCount: 2,
          lastSeen: Date.parse('2026-02-20T10:00:00Z'),
          modes: ['pve'],
        },
      ],
      hasMultipleAccounts: true,
      selectedAccount: '2222222222',
      events: [],
      matchedStartedTaskIdsByMode: { pve: [], pvp: [], unknown: [] },
      matchedTaskIds: [],
      matchedTaskIdsByMode: { pve: [], pvp: [], unknown: [] },
      questIds: [],
      startedQuestIds: [],
      unmatchedQuestIds: [],
      unmatchedStartedQuestIds: [],
      sourceFileName: 'Logs',
    };
    const wrapper = createWrapper({ view: 'imports' });
    await flushPromises();
    expect(wrapper.text()).toContain('MainPMC');
    expect(wrapper.text()).toContain('2222');
    expect(wrapper.text()).not.toContain('2222222222');
    expect(wrapper.text()).not.toContain('1111111111');
    await findButtonByText(wrapper, 'settings.log_import.account_alias_edit')!.trigger('click');
    await wrapper.get('input').setValue('Hardcore');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(wrapper.text()).toContain('Hardcore');
    wrapper.unmount();
  });
  it('shows delta summary with quest titles and all-caught-up state', async () => {
    tarkovStoreState.pvpCompletions = {
      '61604635c725987e815b1a46': { complete: true },
    };
    const timestamp = new Date(Date.parse(ACTIVE_SEASON.startsAt!) + 86400000)
      .toISOString()
      .replace('T', ' ')
      .replace('Z', '');
    const events = [
      {
        eventKey: 'already',
        questId: '61604635c725987e815b1a46',
        mode: 'pvp' as const,
        status: 'completed' as const,
        timestamp,
      },
      {
        eventKey: 'new-started',
        questId: '5ac2426c86f774138762edfe',
        mode: 'pvp' as const,
        status: 'started' as const,
        timestamp,
      },
    ];
    eftLogsState.importState.value = 'preview';
    eftLogsState.selection.value = createEftLogImportSelection(events);
    eftLogsState.previewData.value = {
      events,
      matchedStartedTaskIds: ['5ac2426c86f774138762edfe'],
      matchedStartedTaskIdsByMode: { pve: [], pvp: ['5ac2426c86f774138762edfe'], unknown: [] },
      matchedTaskIds: ['61604635c725987e815b1a46'],
      matchedTaskIdsByMode: { pve: [], pvp: ['61604635c725987e815b1a46'], unknown: [] },
      questIds: ['61604635c725987e815b1a46'],
      startedQuestIds: ['5ac2426c86f774138762edfe'],
      unmatchedQuestIds: [],
      unmatchedStartedQuestIds: [],
      sourceFileName: 'Logs',
    };
    const wrapper = createWrapper({ view: 'imports' });
    const summary = wrapper.get('[data-testid="eft-logs-delta-summary"]');
    expect(summary.text()).toContain('Shortage');
    expect(summary.text()).toContain('settings.log_import.already_up_to_date');
    tarkovStoreState.pvpCompletions = {
      '61604635c725987e815b1a46': { complete: true },
      '5ac2426c86f774138762edfe': { complete: false, active: true },
    };
    const caughtUpWrapper = createWrapper({ view: 'imports' });
    expect(caughtUpWrapper.get('[data-testid="eft-logs-delta-summary"]').text()).toContain(
      'settings.log_import.all_caught_up_title'
    );
    wrapper.unmount();
    caughtUpWrapper.unmount();
  });
  it('toggles Live Auto-Sync on and off from Settings', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    const queryPermission = vi.fn().mockResolvedValue('granted');
    const requestPermission = vi.fn().mockResolvedValue('granted');
    const isSameEntry = vi.fn().mockResolvedValue(true);
    const values = async function* () {
      yield {
        kind: 'file',
        name: 'application_000.log',
        getFile: async () =>
          new File(
            ['2026-03-01 10:00:00.000|1.2.0.0.47888|Info|application|Session mode: Regular\n'],
            'application_000.log'
          ),
      };
    };
    class CloneableDirectoryHandle {
      kind = 'directory' as const;
      name = 'log_2026.03.01_10-00-00_1.2.0.0.47888';
      queryPermission = undefined as unknown;
    }
    Object.assign(CloneableDirectoryHandle.prototype, {
      queryPermission,
      requestPermission,
      isSameEntry,
      values,
    });
    const handle = Object.assign(new CloneableDirectoryHandle(), {});
    delete (handle as { queryPermission?: unknown }).queryPermission;
    vi.stubGlobal('showDirectoryPicker', vi.fn().mockResolvedValue(handle));
    const wrapper = createWrapper({ view: 'imports' });
    await flushPromises();
    await vi.waitFor(() => {
      const btn = findButtonByText(wrapper, 'settings.log_import.link_folder_button');
      expect(btn).toBeDefined();
      expect(btn!.attributes('disabled')).toBeUndefined();
    });
    await findButtonByText(wrapper, 'settings.log_import.link_folder_button')!.trigger('click');
    await vi.waitFor(() => expect(wrapper.find('input[role="switch"]').exists()).toBe(true));
    const liveStore = useEftLogLiveSyncStore();
    expect(liveStore.liveSyncEnabled).toBe(false);
    const switchEl = wrapper.get('input[role="switch"]');
    (switchEl.element as HTMLInputElement).checked = true;
    await switchEl.trigger('change');
    await vi.waitFor(() => {
      expect(liveStore.liveSyncEnabled).toBe(true);
      expect(liveStore.status).toBe('watching');
    });
    (switchEl.element as HTMLInputElement).checked = false;
    await switchEl.trigger('change');
    await flushPromises();
    expect(liveStore.liveSyncEnabled).toBe(false);
    expect(liveStore.status).toBe('paused');
    wrapper.unmount();
  });
  describe('multi-mode preview Turnstile', () => {
    const DAY_MS = 86_400_000;
    const source = (mode: string) => ({
      mode,
      profileJsonUrl: `https://players.tarkov.dev/${mode}/8560316.json`,
      tarkovUid: 8560316,
    });
    const okEntry = (mode: string, updatedAt: number | null) => ({
      status: 'ok',
      source: source(mode),
      data: {
        displayName: 'Player',
        pmcFaction: 'USEC',
        totalXP: 0,
        prestigeLevel: 0,
        skills: {},
        gameEditionGuess: 1,
        tarkovUid: 8560316,
        updatedAt,
      },
    });
    const entries: Record<string, (mode: string, now: number) => Record<string, unknown>> = {
      fresh: (mode, now) => okEntry(mode, now - 5 * 60_000),
      almostAging: (mode, now) => okEntry(mode, now - 2 * DAY_MS + 60_000),
      aging: (mode, now) => okEntry(mode, now - 2 * DAY_MS - 60_000),
      undated: (mode) => okEntry(mode, null),
      stale: (mode, now) => ({
        status: 'stale',
        ageDays: 10,
        maxUpdatedAgeDays: 7,
        updatedAt: now - 10 * DAY_MS,
        source: source(mode),
      }),
      notFound: (mode) => ({ status: 'not_found', source: source(mode) }),
      error: (mode) => ({ status: 'error', source: source(mode) }),
      cooldown: (mode, now) => ({
        status: 'cooldown',
        expiresAt: now + DAY_MS,
        source: source(mode),
      }),
    };
    it.each([
      [['fresh'], false],
      [['almostAging'], false],
      [['aging'], true],
      [['undated'], false],
      [['stale'], true],
      [['notFound'], true],
      [['error'], true],
      [['cooldown'], false],
      [[], false],
      [['fresh', 'cooldown'], false],
      [['cooldown', 'error'], true],
      [['fresh', 'aging'], true],
    ] as const)('shows the widget for %j: %s', (kinds, shown) => {
      const now = Date.now();
      const modes = ['pvp', 'pve'] as const;
      turnstileState.enabled = true;
      tarkovDevState.importState.value = 'preview';
      tarkovDevState.multiPreview.value = {
        tarkovUid: 8560316,
        requestedModes: kinds.length === 0 ? ['pvp'] : modes.slice(0, kinds.length),
        modes: Object.fromEntries(
          kinds.map((kind, index) => [modes[index], entries[kind]!(modes[index]!, now)])
        ),
      };
      const wrapper = createWrapper({ view: 'imports' });
      expect(wrapper.text().includes('settings.tarkov_dev_import.turnstile_hint')).toBe(shown);
      wrapper.unmount();
    });
  });
});
