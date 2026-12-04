import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  useRememberedEftLogsFolder,
  type EftLogsDirectoryHandle,
} from '@/composables/useRememberedEftLogsFolder';
import { accessIndexedDbSetting } from '@/utils/storage/accessIndexedDbSetting';
import { eftLogsSyncPrefsStorageKey } from '@/utils/storageKeys';
const userIdMock = vi.hoisted(() => ({ current: null as string | null }));
vi.mock('@/utils/userScopedStorage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/userScopedStorage')>()),
  getCurrentSupabaseUserId: () => userIdMock.current,
}));
// The real browser clones the directory handle. The IndexedDB test double can clone its data.
const folder = { kind: 'directory', name: 'Logs' } as EftLogsDirectoryHandle;
function handle(
  query: PermissionState | undefined,
  request: PermissionState = 'granted'
): EftLogsDirectoryHandle {
  return {
    kind: 'directory',
    name: 'Logs',
    queryPermission: query ? vi.fn().mockResolvedValue(query) : undefined,
    requestPermission: vi.fn().mockResolvedValue(request),
    isSameEntry: vi.fn().mockResolvedValue(true),
    values: vi.fn(),
  } as unknown as EftLogsDirectoryHandle;
}
describe('remembered EFT logs folder', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    localStorage.clear();
    userIdMock.current = null;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  it('restores the remembered folder in a new scope and forgets it', async () => {
    const picker = useRememberedEftLogsFolder();
    await picker.remember(folder);
    const reopened = useRememberedEftLogsFolder();
    expect(await reopened.load()).toEqual(folder);
    expect(reopened.directory.value).toEqual(folder);
    await reopened.forget();
    expect(await picker.load()).toBeNull();
    expect(reopened.directory.value).toBeNull();
  });
  it('keeps a scan watermark only while the shared directory is the same', async () => {
    userIdMock.current = 'owner-a';
    const picker = useRememberedEftLogsFolder();
    await picker.remember(folder);
    picker.recordLastSynced(123);
    const reopened = useRememberedEftLogsFolder();
    await reopened.load();
    expect(reopened.prefs.value.lastSyncedAt).toBe(123);
    userIdMock.current = 'owner-b';
    const replacement = { kind: 'directory', name: 'Other logs' } as EftLogsDirectoryHandle;
    await useRememberedEftLogsFolder().remember(replacement);
    userIdMock.current = 'owner-a';
    const restored = useRememberedEftLogsFolder();
    expect(await restored.load()).toEqual(replacement);
    expect(restored.prefs.value.lastSyncedAt).toBeNull();
  });
  it('upgrades a previously saved bare directory handle and can then persist a new watermark', async () => {
    await accessIndexedDbSetting('tarkovtracker-eft-logs', 'settings', 'readwrite', (store) =>
      store.put(folder, 'logs-directory')
    );
    const picker = useRememberedEftLogsFolder();
    picker.recordLastSynced(1);
    expect(await picker.load()).toEqual(folder);
    expect(picker.prefs.value.lastSyncedAt).toBeNull();
    picker.recordLastSynced(2);
    const reopened = useRememberedEftLogsFolder();
    expect(await reopened.load()).toEqual(folder);
    expect(reopened.prefs.value.lastSyncedAt).toBe(2);
  });
  it('detects browser support from the directory picker', () => {
    expect(useRememberedEftLogsFolder().supported.value).toBe(false);
    vi.stubGlobal('showDirectoryPicker', vi.fn());
    expect(useRememberedEftLogsFolder().supported.value).toBe(true);
  });
  it('treats a cancelled picker as a normal outcome', async () => {
    vi.stubGlobal(
      'showDirectoryPicker',
      vi.fn().mockRejectedValue(new DOMException('cancelled', 'AbortError'))
    );
    const picker = useRememberedEftLogsFolder();
    expect(await picker.pickFolder()).toBeNull();
    expect(picker.error.value).toBeNull();
  });
  it('remembers a picked folder unless asked not to', async () => {
    const picked = { kind: 'directory', name: 'Logs' } as EftLogsDirectoryHandle;
    vi.stubGlobal('showDirectoryPicker', vi.fn().mockResolvedValue(picked));
    const picker = useRememberedEftLogsFolder();
    expect(await picker.pickFolder({ remember: false })).toEqual(picked);
    expect(await useRememberedEftLogsFolder().load()).toBeNull();
    expect(await picker.pickFolder()).toEqual(picked);
    expect(await useRememberedEftLogsFolder().load()).toEqual(picked);
  });
  it('queries permission without prompting and reports a granted state', async () => {
    const granted = handle('granted');
    const picker = useRememberedEftLogsFolder();
    expect(await picker.ensureReadPermission(granted)).toBe(true);
    expect(granted.requestPermission).not.toHaveBeenCalled();
    expect(picker.permissionState.value).toBe('granted');
  });
  it('requests permission only when it is not already granted', async () => {
    const prompt = handle('prompt');
    const picker = useRememberedEftLogsFolder();
    expect(await picker.ensureReadPermission(prompt)).toBe(true);
    expect(prompt.requestPermission).toHaveBeenCalledWith({ mode: 'read' });
    const denied = handle('prompt', 'denied');
    expect(await picker.ensureReadPermission(denied)).toBe(false);
    expect(picker.permissionState.value).toBe('denied');
    const failing = handle('prompt');
    vi.mocked(failing.requestPermission).mockRejectedValue(new Error('no activation'));
    expect(await picker.ensureReadPermission(failing)).toBe(false);
  });
  it.each([
    ['guest', null],
    ['account', 'user-1'],
  ])('keeps %s sync preferences scoped to their owner', (_label, userId) => {
    userIdMock.current = userId;
    const picker = useRememberedEftLogsFolder();
    picker.setPinnedAccount('1111111');
    picker.recordLastSynced(123);
    picker.setAccountAlias('1111111', '  Main  ');
    expect(localStorage.getItem(eftLogsSyncPrefsStorageKey(userId))).toContain('Main');
    expect(useRememberedEftLogsFolder().prefs.value).toEqual({
      lastSyncedAt: 123,
      pinnedAccountId: '1111111',
      accountAliases: { '1111111': 'Main' },
      liveSyncEnabled: false,
      lastLiveEventAt: null,
      recentLiveEventKeys: [],
    });
    picker.setLiveSyncEnabled(true);
    picker.recordLiveSyncCheckpoint(['evt-1', 'evt-2', 'evt-1'], 456);
    expect(useRememberedEftLogsFolder().prefs.value).toEqual({
      lastSyncedAt: 123,
      pinnedAccountId: '1111111',
      accountAliases: { '1111111': 'Main' },
      liveSyncEnabled: true,
      lastLiveEventAt: 456,
      recentLiveEventKeys: ['evt-1', 'evt-2'],
    });
    picker.setAccountAlias('1111111', null);
    expect(picker.prefs.value.accountAliases).toEqual({});
    userIdMock.current = userId === null ? 'other' : null;
    picker.reloadPrefs();
    expect(picker.prefs.value.lastSyncedAt).toBeNull();
    expect(picker.prefs.value.liveSyncEnabled).toBe(false);
  });
  it('clears the scan watermark only when the pinned account changes', () => {
    const picker = useRememberedEftLogsFolder();
    picker.setPinnedAccount('1111111');
    picker.recordLastSynced(123);
    picker.setPinnedAccount('1111111');
    expect(picker.prefs.value.lastSyncedAt).toBe(123);
    picker.setPinnedAccount('2222222');
    expect(picker.prefs.value.lastSyncedAt).toBeNull();
  });
  it('ignores corrupt stored preferences', () => {
    localStorage.setItem(eftLogsSyncPrefsStorageKey(null), '{not json');
    expect(useRememberedEftLogsFolder().prefs.value.pinnedAccountId).toBeNull();
  });
  it('clears the last sync time and live state when the folder is forgotten', async () => {
    const picker = useRememberedEftLogsFolder();
    await picker.remember(folder);
    picker.recordLastSynced(5);
    picker.setLiveSyncEnabled(true);
    picker.recordLiveSyncCheckpoint(['evt-1'], 9);
    await picker.forget();
    expect(picker.prefs.value.lastSyncedAt).toBeNull();
    expect(picker.prefs.value.liveSyncEnabled).toBe(false);
    expect(picker.prefs.value.lastLiveEventAt).toBeNull();
    expect(picker.prefs.value.recentLiveEventKeys).toEqual([]);
  });
});
