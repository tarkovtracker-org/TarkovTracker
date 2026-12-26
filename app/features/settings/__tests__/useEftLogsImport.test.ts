import { strToU8, zipSync } from 'fflate';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { invalidateStartupOwnership } from '@/stores/tarkov/startupOwnership';
import { ACTIVE_SEASON, TASK_ID_REGISTRY } from '@/utils/constants';
import * as logFileReader from '@/utils/eft-logs/sources';
import { EftLogImportBudgetError } from '@/utils/eft-logs/sources';
import type { Task } from '@/types/tarkov';
import type { GameMode } from '@/utils/constants';
const tracking = vi.hoisted(() => ({ seasonalOpen: true }));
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
const metadataStore: { tasks: Task[] } = {
  tasks: [{ id: '61604635c725987e815b1a46' }],
};
const tarkovStore = {
  playerLevel: vi.fn(() => 1),
  setLevel: vi.fn(),
  getTraderLevel: vi.fn(() => 1),
  getTraderReputation: vi.fn(() => 0),
  setTraderLevel: vi.fn(),
  correctTraderReputation: vi.fn(),
  getObjectiveCount: vi.fn(() => 0),
  getCurrentGameMode: vi.fn<() => GameMode>(() => 'pvp'),
  getCurrentProgressData: vi.fn(() => ({ taskCompletions: {} })),
  isTaskComplete: vi.fn(() => false),
  setObjectiveCount: vi.fn(),
  setTaskActive: vi.fn(),
  setTaskComplete: vi.fn(),
  recordEftQuestCompletionTime: vi.fn(),
  setTaskFailed: vi.fn(),
  setTaskObjectiveComplete: vi.fn(),
  setTaskObjectiveUncomplete: vi.fn(),
  setTaskUncompleted: vi.fn(),
  confirmTaskAvailability: vi.fn(),
  isStoryObjectiveComplete: vi.fn(() => false),
  setStoryObjectiveComplete: vi.fn(),
  saveProgressNow: vi.fn<() => Promise<boolean>>().mockResolvedValue(true),
  switchGameMode: vi.fn(async (_mode: GameMode) => undefined),
  setPrestigeStartedAt: vi.fn(async (_mode: GameMode, _startedAt: number) => undefined),
  $state: {
    pvp: { prestigeLevel: 0, prestigeStartedAt: 0 },
    pve: { prestigeLevel: 0, prestigeStartedAt: 0 },
  },
};
const mockLogger = {
  debug: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
};
const i18nMessages: Record<string, string> = {
  'settings.log_import.errors.outside_active_season': 'Select logs from the active season.',
  'settings.log_import.selected_files': 'Selected files',
  'settings.log_import.selected_files_count': '{count} selected files',
  'settings.log_import.errors.apply_import_failed':
    'Import could not finish. Some progress may already have been imported. Select the same logs again to retry; completed progress is preserved.',
  'settings.log_import.errors.no_files_selected': 'No files were selected.',
  'settings.log_import.errors.no_matching_tasks_found':
    'Quest events were found, but none match current TarkovTracker tasks.',
  'settings.log_import.errors.no_notification_logs_found':
    'No notification logs were found in the selected files.',
  'settings.log_import.errors.no_quest_events_found':
    'No quest start/completion events were found in the selected logs.',
  'settings.log_import.errors.parse_failed': 'Failed to parse EFT logs.',
  'settings.log_import.errors.task_metadata_not_loaded':
    'Task metadata is not loaded yet. Please refresh and try again.',
};
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => metadataStore,
}));
vi.mock('@/utils/eft-logs/importPreview', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/eft-logs/importPreview')>()),
  loadEftImportTaskCatalog: vi.fn(async () => metadataStore.tasks),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => tarkovStore,
}));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) => {
      let value = i18nMessages[key] ?? key;
      if (!params) return value;
      for (const [paramKey, paramValue] of Object.entries(params)) {
        value = value.replaceAll(`{${paramKey}}`, String(paramValue));
      }
      return value;
    },
  }),
}));
vi.mock('@/utils/logger', () => ({
  logger: mockLogger,
}));
const seasonDay = new Date(Date.parse(ACTIVE_SEASON.startsAt!) + 86400000)
  .toISOString()
  .slice(0, 10);
const completionLog = (questId = '61604635c725987e815b1a46', day = '2026-02-21') => `
${day} 10:14:24.222|Info|push-notifications|Got notification | ChatMessageReceived
{
  "type": "new_message",
  "eventId": "event-123",
  "dialogId": "54cb57776803fa99248b456e",
  "message": {
    "_id": "msg-1",
    "uid": "54cb57776803fa99248b456e",
    "type": 12,
    "dt": ${Date.parse(`${day}T10:14:24.222Z`) / 1000},
    "text": "quest started",
    "templateId": "${questId} successMessageText 54cb57776803fa99248b456e 0"
  }
}
`;
const startedLog = (
  questId = '61604635c725987e815b1a46',
  day = '2026-02-21',
  time = '10:14:20.000'
) => `
${day} ${time}|Info|push-notifications|Got notification | ChatMessageReceived
{
  "type": "new_message",
  "eventId": "event-started",
  "dialogId": "54cb57776803fa99248b456e",
  "message": {
    "_id": "msg-started",
    "uid": "54cb57776803fa99248b456e",
    "type": 10,
    "dt": ${Date.parse(`${day}T${time}Z`) / 1000},
    "text": "quest started",
    "templateId": "${questId} description"
  }
}
`;
const backendLog = (host = 'prod-01.escapefromtarkov.com', path = '/client/quest/list') =>
  `2026-02-21 10:14:18.000|Info|backend|---> Request HTTPS, id [1]: URL: https://${host}${path}, crc: .`;
const loadComposable = async () => {
  const module = await import('@/features/settings/useEftLogsImport');
  return module.useEftLogsImport();
};
describe('useEftLogsImport', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    metadataStore.tasks = [{ id: '61604635c725987e815b1a46' }];
    tarkovStore.getCurrentGameMode.mockReturnValue('pvp');
    tarkovStore.getCurrentProgressData.mockReturnValue({ taskCompletions: {} });
    tarkovStore.switchGameMode.mockImplementation(async () => undefined);
    tarkovStore.$state.pvp = { prestigeLevel: 0, prestigeStartedAt: 0 };
    tarkovStore.$state.pve = { prestigeLevel: 0, prestigeStartedAt: 0 };
  });
  it('skips quest events from before the current prestige run by default', async () => {
    const prestigeStart = Date.parse('2026-02-22T00:00:00Z');
    tarkovStore.$state.pvp = { prestigeLevel: 1, prestigeStartedAt: prestigeStart };
    const importer = await loadComposable();
    await importer.parseFile(new File([completionLog()], 'notifications.log'));
    expect(importer.selection.value.since).toEqual({ pvp: prestigeStart });
    expect(importer.prestigeCutoffs.value).toEqual({ pvp: prestigeStart });
    await importer.confirmImport('pvp');
    expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
    expect(importer.importError.value).toBe('settings.log_import.errors.empty_selection');
  });
  it('imports pre-prestige events once the user clears the cutoff', async () => {
    tarkovStore.$state.pvp = { prestigeLevel: 1, prestigeStartedAt: Date.parse('2026-02-22') };
    const importer = await loadComposable();
    await importer.parseFile(new File([completionLog()], 'notifications.log'));
    importer.setSelection({ ...importer.selection.value, since: {} });
    await importer.confirmImport('pvp');
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledOnce();
  });
  it('leaves history uncut when no prestige start time is stored', async () => {
    tarkovStore.$state.pvp = { prestigeLevel: 2, prestigeStartedAt: 0 };
    const importer = await loadComposable();
    await importer.parseFile(new File([completionLog()], 'notifications.log'));
    expect(importer.selection.value.since).toEqual({});
  });
  it('saves an adjusted cutoff as the prestige start time', async () => {
    tarkovStore.$state.pvp = { prestigeLevel: 1, prestigeStartedAt: Date.parse('2026-02-22') };
    const earlier = Date.parse('2026-02-20T12:00:00Z');
    const importer = await loadComposable();
    await importer.parseFile(new File([completionLog()], 'notifications.log'));
    importer.setSelection({ ...importer.selection.value, since: { pvp: earlier } });
    await expect(importer.savePrestigeStart('pvp')).resolves.toBe(true);
    expect(tarkovStore.setPrestigeStartedAt).toHaveBeenCalledExactlyOnceWith('pvp', earlier);
    expect(importer.prestigeCutoffs.value).toEqual({ pvp: earlier });
    await expect(importer.savePrestigeStart('pve')).resolves.toBe(false);
    importer.setSelection({
      ...importer.selection.value,
      since: { pvp: Date.now() + 86_400_000 },
    });
    await expect(importer.savePrestigeStart('pvp')).resolves.toBe(false);
    expect(tarkovStore.setPrestigeStartedAt).toHaveBeenCalledOnce();
    importer.setSelection({ ...importer.selection.value, since: { pvp: earlier } });
    tarkovStore.setPrestigeStartedAt.mockRejectedValueOnce(new Error('offline'));
    await expect(importer.savePrestigeStart('pvp')).resolves.toBe(false);
    expect(importer.prestigeCutoffs.value).toEqual({ pvp: earlier });
  });
  it('refuses to save a cutoff after the prestige level changed under the preview', async () => {
    tarkovStore.$state.pvp = { prestigeLevel: 1, prestigeStartedAt: Date.parse('2026-02-22') };
    const importer = await loadComposable();
    await importer.parseFile(new File([completionLog()], 'notifications.log'));
    importer.setSelection({
      ...importer.selection.value,
      since: { pvp: Date.parse('2026-02-20T12:00:00Z') },
    });
    tarkovStore.$state.pvp = { prestigeLevel: 2, prestigeStartedAt: Date.now() - 1000 };
    await expect(importer.savePrestigeStart('pvp')).resolves.toBe(false);
    expect(tarkovStore.setPrestigeStartedAt).not.toHaveBeenCalled();
  });
  it('preserves the reviewed logs and retries only the rejected save', async () => {
    const gtag = vi.fn();
    vi.stubGlobal('gtag', gtag);
    vi.stubGlobal('__ttGoogleAnalyticsReady', true);
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const save = Promise.withResolvers<boolean>();
    tarkovStore.saveProgressNow.mockReturnValueOnce(save.promise);
    const importer = await loadComposable();
    await importer.parseFile(new File([completionLog()], 'notifications.log'));
    const pending = importer.confirmImport('pvp');
    await vi.waitFor(() => expect(tarkovStore.saveProgressNow).toHaveBeenCalledOnce());
    expect(importer.isImporting.value).toBe(true);
    expect(importer.importState.value).toBe('preview');
    expect(gtag).not.toHaveBeenCalledWith('event', 'progress_import_finished', expect.anything());
    save.resolve(false);
    await pending;
    expect(importer.importState.value).toBe('preview');
    expect(importer.needsSaveRetry.value).toBe(true);
    expect(importer.importError.value).toBe('settings.log_import.errors.save_not_confirmed');
    await importer.confirmImport('pvp');
    expect(importer.importState.value).toBe('success');
    expect(tarkovStore.saveProgressNow).toHaveBeenCalledTimes(2);
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledOnce();
    const results = gtag.mock.calls.filter(([, name]) => name === 'progress_import_finished');
    expect(results).toEqual([
      [
        'event',
        'progress_import_finished',
        {
          import_source: 'eft_logs',
          import_surface: 'settings',
          save_result: 'failed',
          failure_reason: 'save_unconfirmed',
        },
      ],
      [
        'event',
        'progress_import_finished',
        {
          import_source: 'eft_logs',
          import_surface: 'settings',
          save_result: 'applied',
        },
      ],
    ]);
  });
  it('records the historical completion time even without a standing correction on this device', async () => {
    const importer = await loadComposable();
    await importer.parseFile(new File([completionLog()], 'notifications.log'));
    await importer.confirmImport('pvp');
    expect(tarkovStore.recordEftQuestCompletionTime).toHaveBeenCalledExactlyOnceWith(
      '61604635c725987e815b1a46',
      expect.any(Number)
    );
  });
  it('discards results from a log read that outlives its progress owner', async () => {
    const importer = await loadComposable();
    const reading = importer.parseFile(new File([completionLog()], 'notifications.log'));
    invalidateStartupOwnership();
    await reading;
    expect(importer.importState.value).toBe('idle');
    expect(importer.isParsing.value).toBe(false);
    expect(importer.previewData.value).toBeNull();
  });
  it('rejects a previously parsed preview after a change in progress ownership', async () => {
    const importer = await loadComposable();
    await importer.parseFile(new File([completionLog()], 'notifications.log'));
    expect(importer.importState.value).toBe('preview');
    invalidateStartupOwnership();
    const confirmation = importer.confirmImport('pvp');
    expect(importer.isImporting.value).toBe(false);
    await confirmation;
    expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
    expect(importer.importState.value).toBe('idle');
    expect(importer.previewData.value).toBeNull();
  });
  it('stops applying a log when progress ownership changes during a mode switch', async () => {
    const importer = await loadComposable();
    const log =
      '2026-02-21 10:00:00.000|Info|output|application|Session mode: Pve\n' +
      completionLog().replace('|push-notifications|', '|output|push-notifications|');
    await importer.parseFile(new File([log], 'output_000.log'));
    expect(importer.importState.value).toBe('preview');
    tarkovStore.switchGameMode.mockImplementationOnce(async () => {
      invalidateStartupOwnership();
    });
    await importer.confirmImport('pve');
    expect(tarkovStore.switchGameMode).toHaveBeenCalledExactlyOnceWith('pve');
    expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
    expect(importer.isImporting.value).toBe(false);
    expect(importer.importState.value).toBe('idle');
    expect(importer.previewData.value).toBeNull();
  });
  it('imports output-only notification mirrors through the public file API', async () => {
    const importer = await loadComposable();
    const text =
      '2026-02-21 10:00:00.000|Info|output|application|Session mode: Pve\n' +
      completionLog().replace('|push-notifications|', '|output|push-notifications|');
    await importer.parseFile(new File([text], 'output_000.log'));
    expect(importer.importState.value).toBe('preview');
    await importer.confirmImport('pvp');
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledWith('61604635c725987e815b1a46');
    expect(tarkovStore.switchGameMode.mock.calls).toEqual([['pve'], ['pvp']]);
  });
  it('keeps excluded modes untouched and rejects an empty selection before switching', async () => {
    const importer = await loadComposable();
    await importer.parseFiles([
      new File(
        [
          backendLog('gw-pvp-01.escapefromtarkov.com') +
            '\n' +
            completionLog().replace('event-123', 'pvp-event'),
        ],
        'log_pvp/output.log'
      ),
      new File(
        [backendLog('gw-pve-01.escapefromtarkov.com') + '\n' + completionLog()],
        'log_pve/output.log'
      ),
    ]);
    importer.setSelection({ ...importer.selection.value, modes: [], since: { pvp: NaN } });
    await importer.confirmImport('pvp');
    expect(importer.importState.value).toBe('preview');
    expect(tarkovStore.switchGameMode).not.toHaveBeenCalled();
    expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
    importer.setSelection({ ...importer.selection.value, modes: ['pve'] });
    await importer.confirmImport('pvp');
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledTimes(1);
    expect(tarkovStore.switchGameMode.mock.calls).toEqual([['pve'], ['pvp']]);
  });
  it('never applies unidentified evidence into an excluded destination', async () => {
    const importer = await loadComposable();
    await importer.parseFiles([
      new File([completionLog()], 'log_unknown/notifications.log'),
      new File(
        [
          backendLog('gw-pve-01.escapefromtarkov.com') +
            '\n' +
            completionLog().replace('event-123', 'pve-event'),
        ],
        'log_pve/output.log'
      ),
    ]);
    importer.setSelection({ ...importer.selection.value, modes: ['pve', 'unknown'] });
    await importer.confirmImport('pvp');
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledTimes(1);
    expect(tarkovStore.switchGameMode.mock.calls).toEqual([['pve'], ['pvp']]);
  });
  it('does not let an excluded unidentified event block a Seasonal destination', async () => {
    const importer = await loadComposable();
    await importer.parseFiles([
      new File([completionLog()], 'log_unknown/notifications.log'),
      new File(
        [
          backendLog('gw-pve-01.escapefromtarkov.com') +
            '\n' +
            completionLog().replace('event-123', 'pve-event'),
        ],
        'log_pve/output.log'
      ),
    ]);
    importer.setSelection({ ...importer.selection.value, modes: ['pve'] });
    await importer.confirmImport('seasonal');
    expect(importer.importState.value).toBe('success');
    expect(tarkovStore.switchGameMode.mock.calls).toEqual([['pve'], ['pvp']]);
  });
  it.each([NaN, Infinity, -1, 1e30])(
    'rejects invalid cutoff %s without applying any progress',
    async (time) => {
      const importer = await loadComposable();
      await importer.parseFile(new File([completionLog()], 'notifications.log'));
      importer.setSelection({ ...importer.selection.value, since: { pve: time } });
      await importer.confirmImport('pve');
      expect(importer.importState.value).toBe('preview');
      expect(importer.importError.value).toBe('settings.log_import.errors.invalid_date');
      expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
      expect(tarkovStore.switchGameMode).not.toHaveBeenCalled();
    }
  );
  it('reports an oversized individual record without retaining or applying a partial preview', async () => {
    const importer = await loadComposable();
    await importer.parseFile(new File(['x'.repeat(9 * 1024 * 1024)], 'notifications.log'));
    expect(importer.importError.value).toBe('settings.log_import.errors.record_too_large');
    expect(importer.importState.value).toBe('error');
    expect(importer.isParsing.value).toBe(false);
    expect(importer.previewData.value).toBeNull();
    expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
  });
  it('translates a budget failure without retaining or applying partial evidence', async () => {
    vi.spyOn(logFileReader, 'readEftLogSources').mockRejectedValueOnce(
      new EftLogImportBudgetError('evidenceCount')
    );
    const importer = await loadComposable();
    await importer.parseFile(new File([completionLog()], 'notifications.log'));
    expect(importer.importError.value).toBe('settings.log_import.errors.budget_exceeded');
    expect(importer.importState.value).toBe('error');
    expect(importer.isParsing.value).toBe(false);
    expect(importer.previewData.value).toBeNull();
    expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
  });
  it('translates invalid archive sizes without applying progress', async () => {
    const importer = await loadComposable();
    const archive = zipSync({ 'notifications.log': strToU8(completionLog()) });
    const header = new DataView(archive.buffer);
    header.setUint32(22, header.getUint32(22, true) + 1, true);
    await importer.parseFile(new File([new Uint8Array(archive)], 'Logs.zip'));
    expect(importer.importError.value).toBe('settings.log_import.errors.invalid_archive');
    expect(importer.previewData.value).toBeNull();
    expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
  });
  it('reports file access failures and clears the reading state', async () => {
    const importer = await loadComposable();
    const file = new File([completionLog()], 'notifications.log');
    vi.spyOn(file, 'slice').mockImplementation(() => {
      throw new Error('The selected file is no longer readable.');
    });
    await importer.parseFile(file);
    expect(importer.importError.value).toBe('The selected file is no longer readable.');
    expect(importer.isParsing.value).toBe(false);
    expect(importer.previewData.value).toBeNull();
  });
  it.each([new Error('   '), null])(
    'uses the localized fallback for unreadable errors: %s',
    async (error) => {
      const importer = await loadComposable();
      const file = new File([completionLog()], 'notifications.log');
      vi.spyOn(file, 'slice').mockImplementation(() => {
        throw error;
      });
      await importer.parseFile(file);
      expect(importer.importError.value).toBe('Failed to parse EFT logs.');
      expect(importer.isParsing.value).toBe(false);
      expect(importer.previewData.value).toBeNull();
      expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
    }
  );
  it('ignores queued progress from a replaced reader', async () => {
    const importer = await loadComposable();
    let reportProgress!: Parameters<typeof logFileReader.readEftLogSources>[1]['onProgress'];
    let finishRead!: (result: Awaited<ReturnType<typeof logFileReader.readEftLogSources>>) => void;
    vi.spyOn(logFileReader, 'readEftLogSources').mockImplementationOnce((_files, options) => {
      reportProgress = options.onProgress;
      return new Promise((resolve) => {
        finishRead = resolve;
      });
    });
    const pending = importer.parseFile(new File([completionLog()], 'notifications.log'));
    await importer.parseFile(new File([startedLog()], 'notifications.log'));
    const progress = { ...importer.parseProgress.value };
    const preview = importer.previewData.value;
    reportProgress({ bytesRead: 999, totalBytes: 1000 });
    finishRead({ sources: [], scanned: 0 });
    await pending;
    expect(importer.parseProgress.value).toEqual(progress);
    expect(importer.previewData.value).toBe(preview);
    expect(importer.importState.value).toBe('preview');
    expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
  });
  it('cancels an in-flight folder read without previewing or applying progress', async () => {
    const importer = await loadComposable();
    const file = new File([completionLog()], 'notifications.log');
    let finishRead!: (bytes: ArrayBuffer) => void;
    vi.spyOn(file, 'slice').mockImplementation(
      () =>
        ({
          arrayBuffer: () =>
            new Promise<ArrayBuffer>((resolve) => {
              finishRead = resolve;
            }),
        }) as Blob
    );
    const pending = importer.parseFile(file);
    expect(importer.isParsing.value).toBe(true);
    importer.reset();
    finishRead(new TextEncoder().encode(completionLog()).buffer);
    await pending;
    expect(importer.isParsing.value).toBe(false);
    expect(importer.importState.value).toBe('idle');
    expect(importer.previewData.value).toBeNull();
    expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
  });
  it('keeps a newer selection when an earlier folder read completes late', async () => {
    const importer = await loadComposable();
    const delayed = new File([completionLog()], 'notifications.log');
    let finishRead!: (bytes: ArrayBuffer) => void;
    vi.spyOn(delayed, 'slice').mockImplementation(
      () =>
        ({
          arrayBuffer: () =>
            new Promise<ArrayBuffer>((resolve) => {
              finishRead = resolve;
            }),
        }) as Blob
    );
    const pending = importer.parseFile(delayed);
    await importer.parseFile(new File([startedLog()], 'new notifications.log'));
    const preview = importer.previewData.value;
    finishRead(new TextEncoder().encode(completionLog()).buffer);
    await pending;
    expect(importer.previewData.value).toBe(preview);
    expect(importer.previewData.value?.matchedStartedTaskIds).toEqual(['61604635c725987e815b1a46']);
    expect(importer.isParsing.value).toBe(false);
  });
  it('finishes reading all selected bytes and reuses parsed evidence for version changes', async () => {
    const importer = await loadComposable();
    const file = new File([completionLog()], 'notifications.log');
    const read = vi.spyOn(file, 'slice');
    const text = vi.spyOn(file, 'text');
    await importer.parseFile(file);
    expect(importer.parseProgress.value).toEqual({ bytesRead: file.size, totalBytes: file.size });
    const reads = read.mock.calls.length;
    importer.setIncludedVersions(importer.previewData.value!.availableVersions);
    expect(read).toHaveBeenCalledTimes(reads);
    expect(text).not.toHaveBeenCalled();
    expect(importer.importState.value).toBe('preview');
  });
  it('parses a single log file and exposes preview data', async () => {
    const composable = await loadComposable();
    const file = new File([completionLog()], '2026.02.21 notifications.log', {
      type: 'text/plain',
    });
    await composable.parseFile(file);
    expect(composable.importState.value).toBe('preview');
    expect(composable.previewData.value?.filesParsed).toBe(1);
    expect(composable.previewData.value?.matchedTaskIds).toEqual(['61604635c725987e815b1a46']);
  });
  it('parses notification logs from zip archives and ignores non-notification entries', async () => {
    const archiveBytes = zipSync({
      'session/backend_000.log': strToU8('not relevant'),
      'session/push-notifications_000.log': strToU8(completionLog()),
    });
    const composable = await loadComposable();
    const file = new File([new Uint8Array(archiveBytes)], 'Logs.zip', {
      type: 'application/zip',
    });
    await composable.parseFile(file);
    expect(composable.importState.value).toBe('preview');
    expect(composable.previewData.value?.filesParsed).toBe(1);
    expect(composable.previewData.value?.matchedTaskIds).toEqual(['61604635c725987e815b1a46']);
  });
  it('parses selected folder files and filters to notification logs only', async () => {
    const composable = await loadComposable();
    const notificationsFile = new File([completionLog()], 'push-notifications_000.log', {
      type: 'text/plain',
    });
    Object.defineProperty(notificationsFile, 'webkitRelativePath', {
      configurable: true,
      value: 'Logs/log_2026.02.21/push-notifications_000.log',
    });
    const backendFile = new File(['ignored'], 'backend_000.log', {
      type: 'text/plain',
    });
    Object.defineProperty(backendFile, 'webkitRelativePath', {
      configurable: true,
      value: 'Logs/log_2026.02.21/backend_000.log',
    });
    await composable.parseFiles([notificationsFile, backendFile]);
    expect(composable.importState.value).toBe('preview');
    expect(composable.previewData.value?.filesParsed).toBe(1);
    expect(composable.previewData.value?.matchedTaskIds).toEqual(['61604635c725987e815b1a46']);
  });
  it('sets error state when completion events do not match known tasks', async () => {
    const composable = await loadComposable();
    const file = new File([completionLog('5ac2426c86f774138762edfe')], 'notifications.log', {
      type: 'text/plain',
    });
    await composable.parseFile(file);
    expect(composable.importState.value).toBe('error');
    expect(composable.importError.value).toBe(
      'Quest events were found, but none match current TarkovTracker tasks.'
    );
  });
  it('marks matched tasks as completed in target mode and restores original mode', async () => {
    const composable = await loadComposable();
    const file = new File([completionLog()], 'notifications.log', {
      type: 'text/plain',
    });
    await composable.parseFile(file);
    await composable.confirmImport('pve');
    expect(tarkovStore.switchGameMode).toHaveBeenNthCalledWith(1, 'pve');
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledWith('61604635c725987e815b1a46');
    expect(tarkovStore.switchGameMode).toHaveBeenNthCalledWith(2, 'pvp');
    expect(composable.importState.value).toBe('success');
  });
  it('restores the original mode when switching into an import mode throws after mutation', async () => {
    let currentMode: GameMode = 'pvp';
    tarkovStore.getCurrentGameMode.mockImplementation(() => currentMode);
    tarkovStore.switchGameMode.mockImplementation(async (mode: GameMode) => {
      currentMode = mode;
      if (mode === 'pve') throw new Error('switch persistence failed');
    });
    const composable = await loadComposable();
    const file = new File([completionLog()], 'notifications.log', {
      type: 'text/plain',
    });
    await composable.parseFile(file);
    await composable.confirmImport('pve');
    expect(tarkovStore.switchGameMode).toHaveBeenNthCalledWith(1, 'pve');
    expect(tarkovStore.switchGameMode).toHaveBeenNthCalledWith(2, 'pvp');
    expect(currentMode).toBe('pvp');
    expect(composable.importState.value).toBe('error');
  });
  it('reports partial progress when the second mode fails and permits reimporting the same logs', async () => {
    let currentMode: GameMode = 'pvp';
    const completed = new Set<GameMode>();
    tarkovStore.getCurrentGameMode.mockImplementation(() => currentMode);
    tarkovStore.setTaskComplete.mockImplementation(() => {
      completed.add(currentMode);
    });
    tarkovStore.switchGameMode.mockImplementation(async (mode: GameMode) => {
      currentMode = mode;
      if (mode === 'pve') throw new Error('second mode failed');
    });
    const files = [
      new File(
        [backendLog('prod-01.escapefromtarkov.com'), '\n', completionLog()],
        'pvp/notifications.log'
      ),
      new File(
        [
          backendLog('gw-pve-01.escapefromtarkov.com'),
          '\n',
          completionLog().replace('event-1', 'event-2').replace('msg-1', 'msg-2'),
        ],
        'pve/notifications.log'
      ),
    ];
    const importer = await loadComposable();
    await importer.parseFiles(files);
    await importer.confirmImport('pvp');
    expect(importer.importState.value).toBe('error');
    expect(importer.importError.value).toContain('Some progress may already have been imported');
    expect([...completed]).toEqual(['pvp']);
    expect(currentMode).toBe('pvp');
    tarkovStore.switchGameMode.mockImplementation(async (mode: GameMode) => {
      currentMode = mode;
    });
    await importer.parseFiles(files);
    await importer.confirmImport('pvp');
    expect(importer.importState.value).toBe('success');
    expect([...completed]).toEqual(['pvp', 'pve']);
    expect(currentMode).toBe('pvp');
    tarkovStore.setTaskComplete.mockReset();
  });
  it('rejects out-of-season unknown events before mutating Seasonal progress', async () => {
    const composable = await loadComposable();
    const file = new File([completionLog()], 'notifications.log', {
      type: 'text/plain',
    });
    await composable.parseFile(file);
    await (composable.confirmImport as (mode: string) => Promise<void>)('seasonal');
    expect(composable.importState.value).toBe('preview');
    expect(composable.importError.value).toBe('Select logs from the active season.');
    expect(tarkovStore.switchGameMode).not.toHaveBeenCalled();
    expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
  });
  it('imports completions when predecessor metadata is missing', async () => {
    const taskId = '61604635c725987e815b1a46';
    metadataStore.tasks = [{ id: taskId, predecessors: ['missing-prerequisite'] }];
    const composable = await loadComposable();
    await composable.parseFile(
      new File([completionLog(taskId)], 'notifications.log', { type: 'text/plain' })
    );
    await composable.confirmImport('pvp');
    expect(composable.importState.value).toBe('success');
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledExactlyOnceWith(taskId);
    expect(tarkovStore.setTaskComplete).not.toHaveBeenCalledWith('missing-prerequisite');
    expect(tarkovStore.setTraderLevel).not.toHaveBeenCalled();
  });
  it('backfills required prerequisite tasks when importing a later completed task', async () => {
    const prerequisiteTaskId = '5ac2426c86f774138762edfe';
    const completedTaskId = '61604635c725987e815b1a46';
    metadataStore.tasks = [
      {
        id: prerequisiteTaskId,
        objectives: [{ id: 'obj-prerequisite', count: 2 }],
      },
      {
        id: completedTaskId,
        predecessors: [prerequisiteTaskId],
        taskRequirements: [{ task: { id: prerequisiteTaskId }, status: ['Complete'] }],
      },
    ];
    const composable = await loadComposable();
    const file = new File([completionLog(completedTaskId)], 'notifications.log', {
      type: 'text/plain',
    });
    await composable.parseFile(file);
    await composable.confirmImport('pvp');
    expect(tarkovStore.setTaskComplete).toHaveBeenNthCalledWith(1, prerequisiteTaskId);
    expect(tarkovStore.setTaskComplete).toHaveBeenNthCalledWith(2, completedTaskId);
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledTimes(2);
    expect(tarkovStore.setTaskObjectiveComplete).toHaveBeenCalledWith('obj-prerequisite');
    const completionTime = Date.parse('2026-02-21T10:14:24.222Z');
    expect(tarkovStore.recordEftQuestCompletionTime).toHaveBeenCalledWith(
      prerequisiteTaskId,
      completionTime
    );
    expect(tarkovStore.recordEftQuestCompletionTime).toHaveBeenCalledWith(
      completedTaskId,
      completionTime
    );
    expect(tarkovStore.setObjectiveCount).toHaveBeenCalledWith('obj-prerequisite', 2);
    expect(composable.importState.value).toBe('success');
  });
  it('dates an already completed direct prerequisite without rewriting its progress', async () => {
    const prerequisiteTaskId = '5ac2426c86f774138762edfe';
    const completedTaskId = '61604635c725987e815b1a46';
    metadataStore.tasks = [
      { id: prerequisiteTaskId, objectives: [{ id: 'obj-prerequisite' }] },
      {
        id: completedTaskId,
        taskRequirements: [{ task: { id: prerequisiteTaskId }, status: ['Complete'] }],
      },
    ];
    tarkovStore.getCurrentProgressData.mockReturnValue({
      taskCompletions: { [prerequisiteTaskId]: { complete: true, failed: false } },
    });
    const composable = await loadComposable();
    await composable.parseFile(
      new File([completionLog(completedTaskId)], 'notifications.log', { type: 'text/plain' })
    );
    await composable.confirmImport('pvp');
    expect(composable.importState.value).toBe('success');
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledExactlyOnceWith(completedTaskId);
    expect(tarkovStore.setTaskObjectiveComplete).not.toHaveBeenCalledWith('obj-prerequisite');
    expect(tarkovStore.recordEftQuestCompletionTime).toHaveBeenCalledWith(
      prerequisiteTaskId,
      Date.parse('2026-02-21T10:14:24.222Z')
    );
  });
  it('does not infer a quest route from missing story progress', async () => {
    const prerequisiteTaskId = '5ac2426c86f774138762edfe';
    const completedTaskId = '61604635c725987e815b1a46';
    metadataStore.tasks = [
      { id: prerequisiteTaskId },
      {
        id: completedTaskId,
        storyUnlocks: [{ id: 'chapter', name: 'Story route' }],
        taskRequirements: [{ task: { id: prerequisiteTaskId }, status: ['Complete'] }],
      },
    ];
    const composable = await loadComposable();
    await composable.parseFile(
      new File([completionLog(completedTaskId)], 'notifications.log', { type: 'text/plain' })
    );
    await composable.confirmImport('pvp');
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledExactlyOnceWith(completedTaskId);
  });
  it('applies failed-only prerequisite requirements when importing completed tasks', async () => {
    const failedPrerequisiteTaskId = '593aa4be86f77457f56379f8';
    const completedTaskId = '61604635c725987e815b1a46';
    metadataStore.tasks = [
      {
        id: failedPrerequisiteTaskId,
        objectives: [{ id: 'obj-failed-prerequisite', count: 1 }],
      },
      {
        id: completedTaskId,
        taskRequirements: [{ task: { id: failedPrerequisiteTaskId }, status: ['Failed'] }],
      },
    ];
    const composable = await loadComposable();
    const file = new File([completionLog(completedTaskId)], 'notifications.log', {
      type: 'text/plain',
    });
    await composable.parseFile(file);
    await composable.confirmImport('pvp');
    expect(tarkovStore.setTaskFailed).toHaveBeenCalledWith(failedPrerequisiteTaskId);
    expect(tarkovStore.setTaskObjectiveUncomplete).toHaveBeenCalledWith('obj-failed-prerequisite');
    expect(tarkovStore.setObjectiveCount).toHaveBeenCalledWith('obj-failed-prerequisite', 0);
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledWith(completedTaskId);
    expect(composable.importState.value).toBe('success');
  });
  it('marks started tasks as active when they are not completed or failed', async () => {
    const composable = await loadComposable();
    const file = new File([startedLog()], 'notifications.log', {
      type: 'text/plain',
    });
    await composable.parseFile(file);
    await composable.confirmImport('pvp');
    expect(tarkovStore.setTaskActive).toHaveBeenCalledWith('61604635c725987e815b1a46');
    expect(composable.importState.value).toBe('success');
  });
  it('confirms the server gates of an imported start, after its status write', async () => {
    const gates: Task['otherRequirements'] = [{ type: 'dialogue', id: 'talk', traders: ['t'] }];
    metadataStore.tasks = [{ id: '61604635c725987e815b1a46', otherRequirements: gates }];
    const composable = await loadComposable();
    await composable.parseFile(new File([startedLog()], 'notifications.log'));
    await composable.confirmImport('pvp');
    expect(tarkovStore.confirmTaskAvailability).toHaveBeenCalledWith(
      '61604635c725987e815b1a46',
      JSON.stringify(gates)
    );
    expect(tarkovStore.setTaskActive.mock.invocationCallOrder[0]!).toBeLessThan(
      tarkovStore.confirmTaskAvailability.mock.invocationCallOrder[0]!
    );
  });
  it('records separate acceptance evidence when an EFT log starts the Jaeger branch', async () => {
    const taskId = TASK_ID_REGISTRY.CUT_DOWN_TO_THE_ROOT;
    metadataStore.tasks = [
      {
        id: taskId,
        otherRequirements: [{ type: 'dialogue', id: 'talk', traders: ['jaeger'] }],
      },
    ];
    const composable = await loadComposable();
    await composable.parseFile(new File([startedLog(taskId)], 'notifications.log'));
    await composable.confirmImport('pvp');
    expect(tarkovStore.confirmTaskAvailability).toHaveBeenCalledWith(
      taskId,
      JSON.stringify(['eft-start', taskId])
    );
    expect(tarkovStore.setTaskActive.mock.invocationCallOrder[0]!).toBeLessThan(
      tarkovStore.confirmTaskAvailability.mock.invocationCallOrder[0]!
    );
  });
  it('records the story objective an imported start implies', async () => {
    metadataStore.tasks = [
      {
        id: '61604635c725987e815b1a46',
        otherRequirements: [
          {
            type: 'storyObjective',
            id: 'story',
            storyChapter: { id: 'boreas' },
            objective: { id: 'drives' },
          },
        ],
      },
    ];
    const composable = await loadComposable();
    await composable.parseFile(new File([startedLog()], 'notifications.log'));
    await composable.confirmImport('pvp');
    expect(tarkovStore.setStoryObjectiveComplete).toHaveBeenCalledWith('boreas', 'drives');
    expect(tarkovStore.confirmTaskAvailability).not.toHaveBeenCalled();
  });
  it('records the story objective a completed import implies', async () => {
    metadataStore.tasks = [
      {
        id: '61604635c725987e815b1a46',
        otherRequirements: [
          {
            type: 'storyObjective',
            id: 'story',
            storyChapter: { id: 'boreas' },
            objective: { id: 'drives' },
          },
        ],
      },
    ];
    const composable = await loadComposable();
    await composable.parseFile(new File([completionLog()], 'notifications.log'));
    await composable.confirmImport('pvp');
    expect(tarkovStore.setStoryObjectiveComplete).toHaveBeenCalledWith('boreas', 'drives');
  });
  it('records the story objective a failed import implies', async () => {
    metadataStore.tasks = [
      {
        id: '61604635c725987e815b1a46',
        otherRequirements: [
          {
            type: 'storyObjective',
            id: 'story',
            storyChapter: { id: 'boreas' },
            objective: { id: 'drives' },
          },
        ],
      },
    ];
    const failedLog = startedLog().replace('"type": 10', '"type": 11');
    const composable = await loadComposable();
    await composable.parseFile(new File([failedLog], 'notifications.log'));
    await composable.confirmImport('pvp');
    expect(tarkovStore.setStoryObjectiveComplete).toHaveBeenCalledWith('boreas', 'drives');
  });
  it('does not record a confirmation for an imported start without server gates', async () => {
    const composable = await loadComposable();
    await composable.parseFile(new File([startedLog()], 'notifications.log'));
    await composable.confirmImport('pvp');
    expect(tarkovStore.confirmTaskAvailability).not.toHaveBeenCalled();
  });
  it('restarts a previously failed task as active when a started event is imported', async () => {
    tarkovStore.getCurrentProgressData.mockReturnValue({
      taskCompletions: {
        '61604635c725987e815b1a46': { complete: true, failed: true, active: false },
      },
    });
    const composable = await loadComposable();
    const file = new File([startedLog()], 'notifications.log', {
      type: 'text/plain',
    });
    await composable.parseFile(file);
    await composable.confirmImport('pvp');
    expect(tarkovStore.setTaskActive).toHaveBeenCalledWith('61604635c725987e815b1a46');
  });
  it('preserves a successfully completed task when a started event is imported', async () => {
    tarkovStore.getCurrentProgressData.mockReturnValue({
      taskCompletions: {
        '61604635c725987e815b1a46': { complete: true, failed: false, active: false },
      },
    });
    const composable = await loadComposable();
    const file = new File([startedLog()], 'notifications.log', {
      type: 'text/plain',
    });
    await composable.parseFile(file);
    await composable.confirmImport('pvp');
    expect(tarkovStore.setTaskActive).not.toHaveBeenCalled();
  });
  it.each([
    ['started before completed', startedLog() + completionLog()],
    ['completed before started', completionLog() + startedLog()],
  ])('keeps completion authoritative when %s events are imported', async (_case, log) => {
    const composable = await loadComposable();
    const file = new File([log], 'notifications.log', {
      type: 'text/plain',
    });
    await composable.parseFile(file);
    await composable.confirmImport('pvp');
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledWith('61604635c725987e815b1a46');
    expect(tarkovStore.setTaskActive).not.toHaveBeenCalled();
  });
  it('auto-routes import mode from backend logs when session mode is detectable', async () => {
    const composable = await loadComposable();
    const notificationsFile = new File([completionLog()], 'push-notifications_000.log', {
      type: 'text/plain',
    });
    Object.defineProperty(notificationsFile, 'webkitRelativePath', {
      configurable: true,
      value: 'Logs/log_2026.02.21_10-00-00/push-notifications_000.log',
    });
    const backendFile = new File(
      [backendLog('gw-pve-01.escapefromtarkov.com', '/client/quest/list')],
      'backend_000.log',
      {
        type: 'text/plain',
      }
    );
    Object.defineProperty(backendFile, 'webkitRelativePath', {
      configurable: true,
      value: 'Logs/log_2026.02.21_10-00-00/backend_000.log',
    });
    await composable.parseFiles([notificationsFile, backendFile]);
    expect(composable.previewData.value?.matchedTaskIdsByMode.pve).toEqual([
      '61604635c725987e815b1a46',
    ]);
    await composable.confirmImport('pvp');
    expect(tarkovStore.switchGameMode).toHaveBeenNthCalledWith(1, 'pve');
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledWith('61604635c725987e815b1a46');
    expect(tarkovStore.switchGameMode).toHaveBeenNthCalledWith(2, 'pvp');
  });
  it('defaults preview to latest major version and allows switching included versions', async () => {
    metadataStore.tasks = [{ id: '61604635c725987e815b1a46' }, { id: '5ac2426c86f774138762edfe' }];
    const composable = await loadComposable();
    const oldVersionFile = new File(
      [completionLog('61604635c725987e815b1a46')],
      '2025.07.17_20-43-24_0.16.8.1.38114 notifications.log',
      {
        type: 'text/plain',
      }
    );
    Object.defineProperty(oldVersionFile, 'webkitRelativePath', {
      configurable: true,
      value:
        'Logs/log_2025.07.17_20-43-24_0.16.8.1.38114/2025.07.17_20-43-24_0.16.8.1.38114 notifications.log',
    });
    const newVersionFile = new File(
      [completionLog('5ac2426c86f774138762edfe')],
      '2026.01.12_20-00-15_1.0.1.0.42625 push-notifications_000.log',
      {
        type: 'text/plain',
      }
    );
    Object.defineProperty(newVersionFile, 'webkitRelativePath', {
      configurable: true,
      value:
        'Logs/log_2026.01.12_20-00-15_1.0.1.0.42625/2026.01.12_20-00-15_1.0.1.0.42625 push-notifications_000.log',
    });
    await composable.parseFiles([oldVersionFile, newVersionFile]);
    expect(composable.previewData.value?.availableVersions).toEqual([
      '1.0.1.0.42625',
      '0.16.8.1.38114',
    ]);
    expect(composable.previewData.value?.includedVersions).toEqual(['1.0.1.0.42625']);
    expect(composable.previewData.value?.matchedTaskIds).toEqual(['5ac2426c86f774138762edfe']);
    composable.setIncludedVersions(['0.16.8.1.38114']);
    expect(composable.previewData.value?.includedVersions).toEqual(['0.16.8.1.38114']);
    expect(composable.previewData.value?.matchedTaskIds).toEqual(['61604635c725987e815b1a46']);
  });
  it('previews and imports pre-login events only after selecting unidentified', async () => {
    const earlyQuest = '657315ddab5a49b71f098853';
    const questA = '61604635c725987e815b1a46';
    const questB = '5ac2426c86f774138762edfe';
    metadataStore.tasks = [earlyQuest, questA, questB].map((id) => ({ id }));
    const composable = await loadComposable();
    const withPath = (text: string, path: string) => {
      const file = new File([text], path.split('/').at(-1)!);
      Object.defineProperty(file, 'webkitRelativePath', { value: path });
      return file;
    };
    const first = 'Logs/log_2026.02.20_09-00-00_1.2.0.0.47888';
    const second = 'Logs/log_2026.02.21_09-00-00_1.2.0.0.47888';
    const login = (date: string, time: string, account: string) =>
      `${date} ${time}|1.2.0.0.47888|Info|application|PrepareSelectedProfileLocally ProfileId:5c0d2e5f1a2b3c4d5e6f7a8b AccountId:${account}`;
    await composable.parseFiles([
      withPath(login('2026-02-20', '09:00:00.000', '1111111'), `${first}/application_000.log`),
      withPath(completionLog(questA, '2026-02-20'), `${first}/push-notifications_000.log`),
      withPath(login('2026-02-21', '11:00:00.000', '2222222'), `${second}/application_001.log`),
      withPath(completionLog(earlyQuest), `${second}/push-notifications_000.log`),
      withPath(
        completionLog(questB)
          .replaceAll('10:14:24.222', '12:14:24.222')
          .replace(
            String(Date.parse('2026-02-21T10:14:24.222Z') / 1000),
            String(Date.parse('2026-02-21T12:14:24.222Z') / 1000)
          ),
        `${second}/push-notifications_001.log`
      ),
    ]);
    expect(composable.previewData.value?.selectedAccount).toBe('2222222');
    expect(composable.previewData.value?.matchedTaskIds).toEqual([questB]);
    composable.setAccount('1111111');
    expect(composable.previewData.value?.matchedTaskIds).toEqual([questA]);
    composable.setAccount('unidentified');
    expect(composable.previewData.value?.selectedAccount).toBe('unidentified');
    expect(composable.previewData.value?.includedVersions).toEqual(['1.2.0.0.47888']);
    expect(composable.previewData.value?.matchedTaskIds).toEqual([earlyQuest]);
    expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
    await composable.confirmImport('pvp');
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledTimes(1);
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledWith(earlyQuest);
  });
  it('separates accounts, defaults to the latest, and imports only the chosen account', async () => {
    metadataStore.tasks = [{ id: '61604635c725987e815b1a46' }, { id: '5ac2426c86f774138762edfe' }];
    const composable = await loadComposable();
    const login = (date: string, account: string) =>
      `${date} 09:00:00.000|1.2.0.0.47888|Info|application|PrepareSelectedProfileLocally ProfileId:5c0d2e5f1a2b3c4d5e6f7a8b AccountId:${account}`;
    const withPath = (file: File, path: string) => {
      Object.defineProperty(file, 'webkitRelativePath', { configurable: true, value: path });
      return file;
    };
    const first = 'Logs/log_2026.02.20_09-00-00_1.2.0.0.47888';
    const second = 'Logs/log_2026.02.21_09-00-00_1.2.0.0.47888';
    await composable.parseFiles([
      withPath(
        new File([login('2026-02-20', '1111111')], 'application_000.log'),
        `${first}/application_000.log`
      ),
      withPath(
        new File([completionLog('61604635c725987e815b1a46')], 'push-notifications_000.log'),
        `${first}/push-notifications_000.log`
      ),
      withPath(
        new File([login('2026-02-21', '2222222')], 'application_000.log'),
        `${second}/application_000.log`
      ),
      withPath(
        new File([completionLog('5ac2426c86f774138762edfe')], 'push-notifications_000.log'),
        `${second}/push-notifications_000.log`
      ),
    ]);
    expect(composable.previewData.value?.hasMultipleAccounts).toBe(true);
    expect(composable.previewData.value?.selectedAccount).toBe('2222222');
    expect(composable.previewData.value?.matchedTaskIds).toEqual(['5ac2426c86f774138762edfe']);
    composable.setAccount('1111111');
    expect(composable.previewData.value?.selectedAccount).toBe('1111111');
    expect(composable.previewData.value?.matchedTaskIds).toEqual(['61604635c725987e815b1a46']);
    composable.setAccount('unknown-account');
    expect(composable.previewData.value?.selectedAccount).toBe('1111111');
    await composable.confirmImport('pvp');
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledTimes(1);
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledWith('61604635c725987e815b1a46');
  });
});
describe('expanded log import', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    metadataStore.tasks = [{ id: '61604635c725987e815b1a46' }];
    tarkovStore.getCurrentGameMode.mockReturnValue('pvp');
    tarkovStore.getCurrentProgressData.mockReturnValue({ taskCompletions: {} });
    tarkovStore.switchGameMode.mockImplementation(async () => undefined);
    tarkovStore.isTaskComplete.mockReturnValue(false);
  });
  it('does not write a notification replay into the mode active at replay time', async () => {
    const importer = await loadComposable();
    const original = completionLog(undefined, seasonDay);
    const replay = original.replace(`${seasonDay} 10:14:24.222`, `${seasonDay} 12:00:00.000`);
    await importer.parseFiles([
      new File(
        [
          `${seasonDay} 09:00:00.000|Info|application|Session mode: Regular\n${seasonDay} 11:00:00.000|Info|application|Session mode: Pve`,
        ],
        'application.log'
      ),
      new File([replay], 'late notifications.log'),
      new File([original], 'early notifications.log'),
    ]);
    await importer.confirmImport('pvp');
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledTimes(1);
    expect(tarkovStore.switchGameMode).not.toHaveBeenCalled();
  });
  it.each([true, false])('handles Seasonal log events when tracking is open: %s', async (open) => {
    tracking.seasonalOpen = open;
    onTestFinished(() => {
      tracking.seasonalOpen = true;
    });
    const importer = await loadComposable();
    const session = `${seasonDay.replaceAll('-', '.')}_10-00-00_1.1.0.1.46911`;
    const archive = zipSync({
      [`Logs/log_${session}/application.log`]: strToU8(
        `${seasonDay} 10:00:00.000|1.1.0.1.46911|Info|application|Session mode: PvpSeason`
      ),
      [`Logs/log_${session}/${session} push-notifications.log`]: strToU8(
        completionLog(undefined, seasonDay)
      ),
    });
    await importer.parseFile(new File([new Uint8Array(archive)], 'Logs.zip'));
    if (!open) {
      await importer.confirmImport('seasonal');
      expect(tarkovStore.switchGameMode).not.toHaveBeenCalled();
      expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
      return;
    }
    expect(importer.previewData.value?.matchedTaskIdsByMode.seasonal).toEqual([
      '61604635c725987e815b1a46',
    ]);
    await importer.confirmImport('pvp');
    expect(tarkovStore.switchGameMode.mock.calls).toEqual([['seasonal'], ['pvp']]);
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledWith('61604635c725987e815b1a46');
    expect(importer.importState.value).toBe('success');
  });
  it('allows current unresolved events to be assigned to Seasonal', async () => {
    const importer = await loadComposable();
    await importer.parseFile(new File([completionLog(undefined, seasonDay)], 'notifications.log'));
    await importer.confirmImport('seasonal');
    expect(importer.importState.value).toBe('success');
    expect(tarkovStore.switchGameMode.mock.calls).toEqual([['seasonal'], ['pvp']]);
  });
  it('imports failure-only logs', async () => {
    const importer = await loadComposable();
    const failure = completionLog()
      .replace('"type": 12', '"type": 11')
      .replace('successMessageText', 'failMessageText');
    await importer.parseFile(new File([failure], 'notifications.log'));
    expect(importer.previewData.value?.matchedFailedTaskIds).toEqual(['61604635c725987e815b1a46']);
    await importer.confirmImport('pvp');
    expect(tarkovStore.setTaskFailed).toHaveBeenCalledWith('61604635c725987e815b1a46', {
      manual: true,
    });
    expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
  });
  it('preserves existing completions when old logs show a failure', async () => {
    tarkovStore.isTaskComplete.mockReturnValue(true);
    const importer = await loadComposable();
    await importer.parseFile(
      new File([completionLog().replace('"type": 12', '"type": 11')], 'notifications.log')
    );
    await importer.confirmImport('pvp');
    expect(tarkovStore.setTaskFailed).not.toHaveBeenCalled();
  });
  it('reconciles unknown completions with known restarts after choosing a destination', async () => {
    const importer = await loadComposable();
    await importer.parseFiles([
      new File([completionLog()], 'notifications.log'),
      new File([backendLog()], 'backend.log'),
      new File([startedLog(undefined, '2026-02-21', '10:14:30.000')], 'push-notifications_001.log'),
    ]);
    await importer.confirmImport('pvp');
    expect(tarkovStore.setTaskActive).toHaveBeenCalledWith('61604635c725987e815b1a46');
    expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
  });
  it('keeps a single folder-selected file version instead of dropping its relative path', async () => {
    const importer = await loadComposable();
    const file = new File([completionLog()], 'notifications.log');
    Object.defineProperty(file, 'webkitRelativePath', {
      value: 'Logs/log_2026.08.29_10-00-00_1.1.0.1.46911/notifications.log',
    });
    await importer.parseFiles([file]);
    expect(importer.previewData.value?.availableVersions).toEqual(['1.1.0.1.46911']);
  });
});
describe('destination catalog eligibility', () => {
  const taskId = '61604635c725987e815b1a46';
  beforeEach(() => {
    vi.clearAllMocks();
    metadataStore.tasks = [{ id: taskId }];
    tarkovStore.getCurrentGameMode.mockReturnValue('seasonal');
    tarkovStore.getCurrentProgressData.mockReturnValue({ taskCompletions: {} });
    tarkovStore.switchGameMode.mockImplementation(async () => undefined);
    tarkovStore.isTaskComplete.mockReturnValue(false);
  });
  it('does not let old unmatched daily quests block valid Seasonal imports', async () => {
    const importer = await loadComposable();
    await importer.parseFiles([
      new File([completionLog('aaaaaaaaaaaaaaaaaaaaaaaa')], 'notifications.log'),
      new File([completionLog(undefined, seasonDay)], 'push-notifications_001.log'),
    ]);
    await importer.confirmImport('seasonal');
    expect(importer.importState.value).toBe('success');
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledWith(taskId);
  });
  it('checks season eligibility after reconciling older states of the same task', async () => {
    const importer = await loadComposable();
    await importer.parseFiles([
      new File([startedLog()], 'notifications.log'),
      new File([completionLog(undefined, seasonDay)], 'push-notifications_001.log'),
    ]);
    await importer.confirmImport('seasonal');
    expect(importer.importState.value).toBe('success');
  });
  it('uses destination objectives rather than the currently selected mode metadata', async () => {
    const { loadEftImportTaskCatalog } = await import('@/utils/eft-logs/importPreview');
    vi.mocked(loadEftImportTaskCatalog).mockImplementationOnce(
      async () =>
        [
          { id: taskId, objectives: [{ id: 'destination-objective', type: 'giveItem', count: 5 }] },
        ] as Task[]
    );
    const importer = await loadComposable();
    await importer.parseFiles([
      new File([backendLog('gw-pve-01.escapefromtarkov.com')], 'backend.log'),
      new File([completionLog()], 'notifications.log'),
    ]);
    await importer.confirmImport('seasonal');
    expect(tarkovStore.setTaskObjectiveComplete).toHaveBeenCalledWith('destination-objective');
    expect(tarkovStore.setObjectiveCount).toHaveBeenCalledWith('destination-objective', 5);
  });
  it('does not mutate progress when a required destination catalog fails', async () => {
    const { loadEftImportTaskCatalog } = await import('@/utils/eft-logs/importPreview');
    vi.mocked(loadEftImportTaskCatalog).mockRejectedValueOnce(new Error('metadata unavailable'));
    const importer = await loadComposable();
    await importer.parseFiles([
      new File([backendLog('gw-pve-01.escapefromtarkov.com')], 'backend.log'),
      new File([completionLog()], 'notifications.log'),
    ]);
    expect(importer.importState.value).toBe('error');
    expect(tarkovStore.switchGameMode).not.toHaveBeenCalled();
    expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
  });
});
describe('missing configured trader-unlock recovery', () => {
  const knownId = '61604635c725987e815b1a46';
  const gatesFor = (mode: GameMode) => [
    TASK_ID_REGISTRY.GETTING_ACQUAINTED,
    TASK_ID_REGISTRY.A_HELPING_HAND,
    mode === 'pve'
      ? TASK_ID_REGISTRY.EASY_MONEY_PART_1_PVE
      : TASK_ID_REGISTRY.EASY_MONEY_PART_1_PVP,
  ];
  beforeEach(async () => {
    vi.clearAllMocks();
    metadataStore.tasks = [{ id: knownId }];
    const { loadEftImportTaskCatalog } = await import('@/utils/eft-logs/importPreview');
    vi.mocked(loadEftImportTaskCatalog).mockImplementation(async () => metadataStore.tasks);
    tarkovStore.getCurrentGameMode.mockReturnValue('pvp');
    tarkovStore.getCurrentProgressData.mockReturnValue({ taskCompletions: {} });
    tarkovStore.isTaskComplete.mockReturnValue(false);
    tarkovStore.switchGameMode.mockImplementation(async () => undefined);
    tarkovStore.setTaskComplete.mockImplementation(() => undefined);
  });
  it.each(['pvp', 'pve', 'seasonal'] as const)(
    'records only explicit configured completions in %s without inferring metadata',
    async (mode) => {
      let current: GameMode = 'pvp';
      const written: { id: string; mode: GameMode }[] = [];
      tarkovStore.getCurrentGameMode.mockImplementation(() => current);
      tarkovStore.switchGameMode.mockImplementation(async (next) => {
        current = next;
      });
      tarkovStore.setTaskComplete.mockImplementation((id: string) => {
        written.push({ id, mode: current });
      });
      const importer = await loadComposable();
      const session = { pvp: 'Regular', pve: 'Pve', seasonal: 'PvpSeason' }[mode];
      await importer.parseFile(
        new File(
          [
            `${seasonDay} 10:00:00.000|Info|application|Session mode: ${session}\n` +
              gatesFor(mode)
                .map((id) => completionLog(id, seasonDay))
                .join('\n'),
          ],
          'notifications.log'
        )
      );
      expect(importer.importState.value).toBe('preview');
      expect(importer.previewData.value?.matchedTaskIds).toEqual([...gatesFor(mode)].sort());
      expect(importer.previewData.value?.unmatchedQuestIds).toEqual([]);
      expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
      importer.setSelection({
        ...importer.selection.value,
        since: { [mode]: Date.parse(`${seasonDay}T11:00:00Z`) },
      });
      await importer.confirmImport('pvp');
      expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
      expect(tarkovStore.switchGameMode).not.toHaveBeenCalled();
      importer.setSelection({ ...importer.selection.value, since: {} });
      await importer.confirmImport('pvp');
      expect(importer.importState.value).toBe('success');
      expect(written).toEqual(gatesFor(mode).map((id) => ({ id, mode })));
      expect(current).toBe('pvp');
      for (const method of [
        tarkovStore.setObjectiveCount,
        tarkovStore.setTaskObjectiveComplete,
        tarkovStore.setTaskObjectiveUncomplete,
        tarkovStore.confirmTaskAvailability,
        tarkovStore.setTaskFailed,
        tarkovStore.setTaskUncompleted,
        tarkovStore.setLevel,
        tarkovStore.setTraderLevel,
        tarkovStore.correctTraderReputation,
        tarkovStore.setStoryObjectiveComplete,
      ])
        expect(method).not.toHaveBeenCalled();
      expect(metadataStore.tasks).toEqual([{ id: knownId }]);
    }
  );
  it.each(['pvp', 'pve', 'seasonal'] as const)(
    'rejects arbitrary IDs, wrong-mode Ref, starts and failures in %s',
    async (mode) => {
      const wrongRef =
        mode === 'pve'
          ? TASK_ID_REGISTRY.EASY_MONEY_PART_1_PVP
          : TASK_ID_REGISTRY.EASY_MONEY_PART_1_PVE;
      const session = { pvp: 'Regular', pve: 'Pve', seasonal: 'PvpSeason' }[mode];
      const importer = await loadComposable();
      await importer.parseFile(
        new File(
          [
            `${seasonDay} 10:00:00.000|Info|application|Session mode: ${session}\n` +
              [
                completionLog(knownId, seasonDay),
                completionLog('aaaaaaaaaaaaaaaaaaaaaaaa', seasonDay),
                completionLog(wrongRef, seasonDay),
                startedLog(TASK_ID_REGISTRY.GETTING_ACQUAINTED, seasonDay),
                startedLog(TASK_ID_REGISTRY.A_HELPING_HAND, seasonDay).replace(
                  '"type": 10',
                  '"type": 11'
                ),
              ].join('\n'),
          ],
          'notifications.log'
        )
      );
      expect(importer.previewData.value?.matchedTaskIds).toEqual([knownId]);
      expect(importer.previewData.value?.matchedStartedTaskIds).toEqual([]);
      expect(importer.previewData.value?.matchedFailedTaskIds).toEqual([]);
      // Application rechecks the allowlist independently of preview classification.
      for (const event of importer.previewData.value!.events) event.matchedModes = [mode];
      await importer.confirmImport('pvp');
      expect(tarkovStore.setTaskComplete).toHaveBeenCalledExactlyOnceWith(knownId);
      expect(tarkovStore.setTaskFailed).not.toHaveBeenCalled();
      expect(tarkovStore.setTaskUncompleted).not.toHaveBeenCalled();
    }
  );
  it('does not resurrect an older recovery completion after a newer restart excluded by the state selection', async () => {
    const importer = await loadComposable();
    const gate = TASK_ID_REGISTRY.GETTING_ACQUAINTED;
    await importer.parseFile(
      new File(
        [
          `${seasonDay} 10:00:00.000|Info|application|Session mode: Regular\n` +
            [
              completionLog(knownId, seasonDay),
              completionLog(gate, seasonDay),
              startedLog(gate, seasonDay, '10:14:30.000'),
            ].join('\n'),
        ],
        'notifications.log'
      )
    );
    importer.setSelection({ ...importer.selection.value, statuses: ['completed'] });
    await importer.confirmImport('pvp');
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledExactlyOnceWith(knownId);
  });
  it('keeps destination checks for unresolved-mode recovery and Seasonal history', async () => {
    const importer = await loadComposable();
    const gate = TASK_ID_REGISTRY.EASY_MONEY_PART_1_PVP;
    await importer.parseFile(new File([completionLog(gate, seasonDay)], 'notifications.log'));
    expect(importer.importState.value).toBe('preview');
    await importer.confirmImport('pve');
    expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
    await importer.confirmImport('pvp');
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledExactlyOnceWith(gate);
    importer.reset();
    vi.clearAllMocks();
    await importer.parseFile(new File([completionLog(gate)], 'notifications.log'));
    await importer.confirmImport('seasonal');
    expect(importer.importError.value).toContain('active season');
    expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
    expect(tarkovStore.switchGameMode).not.toHaveBeenCalled();
  });
});
describe('missing unlock recovery with unavailable catalogs', () => {
  it('requires a validated destination catalog even for an allowlisted completion', async () => {
    vi.clearAllMocks();
    metadataStore.tasks = [{ id: '61604635c725987e815b1a46' }];
    const { loadEftImportTaskCatalog } = await import('@/utils/eft-logs/importPreview');
    vi.mocked(loadEftImportTaskCatalog).mockRejectedValueOnce(new Error('unavailable'));
    const importer = await loadComposable();
    await importer.parseFile(
      new File(
        [
          `${seasonDay} 10:00:00.000|Info|application|Session mode: Pve\n` +
            completionLog(TASK_ID_REGISTRY.GETTING_ACQUAINTED, seasonDay),
        ],
        'notifications.log'
      )
    );
    expect(importer.importState.value).toBe('error');
    expect(tarkovStore.setTaskComplete).not.toHaveBeenCalled();
    expect(tarkovStore.switchGameMode).not.toHaveBeenCalled();
  });
});
describe('restart semantics', () => {
  it('restarts the actual stored failed shape with both complete and failed flags set', async () => {
    vi.clearAllMocks();
    const id = '61604635c725987e815b1a46';
    metadataStore.tasks = [{ id }];
    tarkovStore.getCurrentGameMode.mockReturnValue('pvp');
    tarkovStore.getCurrentProgressData.mockReturnValue({
      taskCompletions: { [id]: { complete: true, failed: true } },
    });
    const importer = await loadComposable();
    await importer.parseFile(new File([startedLog(id)], 'notifications.log'));
    await importer.confirmImport('pvp');
    expect(tarkovStore.setTaskActive).toHaveBeenCalledWith(id);
  });
});
describe('standing during import', () => {
  it('recovers a gated quest in the destination without writing inferred standing', async () => {
    vi.clearAllMocks();
    const id = '61604635c725987e815b1a46';
    metadataStore.tasks = [
      {
        id,
        minPlayerLevel: 5,
        traderRequirements: [
          {
            id: 'll',
            requirementType: 'level',
            trader: { id: 'prapor' },
            compareMethod: '>=',
            value: 2,
          },
          {
            id: 'rep',
            requirementType: 'reputation',
            trader: { id: 'prapor' },
            compareMethod: '>=',
            value: 0.2,
          },
        ],
      },
    ] as Task[];
    let current: GameMode = 'pvp';
    tarkovStore.getCurrentGameMode.mockImplementation(() => current);
    tarkovStore.switchGameMode.mockImplementation(async (mode) => {
      current = mode;
    });
    tarkovStore.getCurrentProgressData.mockReturnValue({ taskCompletions: {} });
    const importer = await loadComposable();
    await importer.parseFiles([
      new File([backendLog('gw-pve-01.escapefromtarkov.com')], 'backend.log'),
      new File([completionLog(id)], 'notifications.log'),
    ]);
    await importer.confirmImport('pvp');
    expect(tarkovStore.setTaskComplete).toHaveBeenCalledWith(id);
    expect(tarkovStore.switchGameMode.mock.calls).toEqual([['pve'], ['pvp']]);
    expect(tarkovStore.setLevel).not.toHaveBeenCalled();
    expect(tarkovStore.setTraderLevel).not.toHaveBeenCalled();
    expect(tarkovStore.correctTraderReputation).not.toHaveBeenCalled();
    expect(current).toBe('pvp');
  });
});
describe('directory handle parsing', () => {
  type DirTree = { [name: string]: DirTree | string };
  function mockDirectory(name: string, tree: DirTree) {
    const entries = Object.entries(tree).map(([entryName, value]) =>
      typeof value === 'string'
        ? { kind: 'file', name: entryName, getFile: async () => new File([value], entryName) }
        : mockDirectory(entryName, value)
    );
    return {
      kind: 'directory' as const,
      name,
      values: async function* () {
        for (const entry of entries) yield entry as never;
      },
    };
  }
  it('selects preferredAccountId when present and records scan metadata', async () => {
    vi.clearAllMocks();
    const questA = '61604635c725987e815b1a46';
    const questB = '5ac2426c86f774138762edfe';
    metadataStore.tasks = [{ id: questA }, { id: questB }];
    const root = mockDirectory('Logs', {
      'log_2026.02.20_10-00-00_1.2.0.0.47888': {
        'application_000.log':
          '2026-02-20 10:00:01.000|1.2.0.0.47888|Info|application|SelectProfile ProfileId:5c0d2e5f1a2b3c4d5e6f7a8b AccountId:1111111',
        'push-notifications_000.log': completionLog(questA, '2026-02-20'),
      },
      'log_2026.02.21_10-00-00_1.2.0.0.47888': {
        'application_000.log':
          '2026-02-21 10:00:01.000|1.2.0.0.47888|Info|application|SelectProfile ProfileId:5c0d2e5f1a2b3c4d5e6f7a8c AccountId:2222222',
        'push-notifications_000.log': completionLog(questB, '2026-02-21'),
      },
    });
    const importer = await loadComposable();
    await importer.parseDirectoryHandle(root, { preferredAccountId: '1111111' });
    expect(importer.importState.value).toBe('preview');
    expect(importer.previewData.value?.sourceFileName).toBe('Logs');
    expect(importer.previewData.value?.selectedAccount).toBe('1111111');
    expect(importer.previewData.value?.matchedTaskIds).toEqual([questA]);
    expect(importer.lastScanMeta.value).toEqual({
      isIncremental: false,
      skippedOlderSessions: 0,
      totalSessionFolders: 2,
    });
  });
  it('enters a caught-up empty preview when an incremental scan skips older sessions and finds no new events', async () => {
    vi.clearAllMocks();
    metadataStore.tasks = [{ id: '61604635c725987e815b1a46' }];
    const root = mockDirectory('Logs', {
      'log_2026.02.01_10-00-00_1.2.0.0.47888': {
        'push-notifications_000.log': completionLog('61604635c725987e815b1a46', '2026-02-01'),
      },
      'log_2026.03.01_10-00-00_1.2.0.0.47888': {
        'application_000.log':
          '2026-03-01 10:00:01.000|1.2.0.0.47888|Info|application|Session mode: Regular',
      },
    });
    const importer = await loadComposable();
    await importer.parseDirectoryHandle(root, {
      since: new Date(2026, 2, 1, 0, 0, 0).getTime(),
      isIncremental: true,
    });
    expect(importer.importState.value).toBe('preview');
    expect(importer.importError.value).toBeNull();
    expect(importer.previewData.value?.events).toEqual([]);
    expect(importer.lastScanMeta.value).toEqual({
      isIncremental: true,
      skippedOlderSessions: 1,
      totalSessionFolders: 2,
    });
  });
});
