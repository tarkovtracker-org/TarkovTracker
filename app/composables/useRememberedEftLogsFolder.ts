import { accessIndexedDbSetting } from '@/utils/storage/accessIndexedDbSetting';
import { eftLogsSyncPrefsStorageKey } from '@/utils/storageKeys';
import {
  getCurrentSupabaseUserId,
  parseUserScopedStorage,
  serializeUserScopedStorage,
} from '@/utils/userScopedStorage';
// Retain only the browser's directory handle. Reads need explicit read permission, which Chromium
// can keep across visits when the player chooses "Allow on every visit".
export interface EftLogsDirectoryHandle {
  readonly name: string;
  readonly kind: 'directory';
  values(): AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle>;
  queryPermission?: (options: { mode: 'read' }) => Promise<PermissionState>;
  requestPermission: (options: { mode: 'read' }) => Promise<PermissionState>;
  isSameEntry: (other: EftLogsDirectoryHandle) => Promise<boolean>;
}
export interface EftLogsSyncPreferences {
  lastSyncedAt: number | null;
  pinnedAccountId: string | null;
  accountAliases: Record<string, string>;
  liveSyncEnabled: boolean;
  lastLiveEventAt: number | null;
  recentLiveEventKeys: string[];
}
type StoredPreferences = EftLogsSyncPreferences & { directoryId?: string | null };
type RememberedDirectory = { handle: EftLogsDirectoryHandle; id: string };
type DirectoryPicker = (options: {
  id: string;
  mode: 'read';
  startIn?: 'documents';
}) => Promise<EftLogsDirectoryHandle>;
const DATABASE = 'tarkovtracker-eft-logs';
const STORE = 'settings';
const KEY = 'logs-directory';
const MAX_ALIAS_LENGTH = 40;
const MAX_RECENT_LIVE_KEYS = 200;
function getDirectoryPicker(): DirectoryPicker | undefined {
  return (globalThis as typeof globalThis & { showDirectoryPicker?: DirectoryPicker })
    .showDirectoryPicker;
}
function emptyPreferences(): EftLogsSyncPreferences {
  return {
    lastSyncedAt: null,
    pinnedAccountId: null,
    accountAliases: {},
    liveSyncEnabled: false,
    lastLiveEventAt: null,
    recentLiveEventKeys: [],
  };
}
function sanitizeRecentLiveKeys(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const unique = new Set<string>();
  for (const item of value) {
    if (typeof item === 'string' && item.length > 0) unique.add(item);
  }
  return Array.from(unique).slice(-MAX_RECENT_LIVE_KEYS);
}
function sanitizeAliases(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const aliases: Record<string, string> = {};
  for (const [id, alias] of Object.entries(value)) {
    if (typeof alias !== 'string') continue;
    const trimmed = alias.trim().slice(0, MAX_ALIAS_LENGTH);
    if (trimmed) aliases[id] = trimmed;
  }
  return aliases;
}
const sanitizeSyncTime = (time: unknown): number | null =>
  typeof time === 'number' && Number.isFinite(time) ? time : null;
const sanitizePinnedAccount = (id: unknown): string | null =>
  typeof id === 'string' && id ? id : null;
function readStoredPreferences(userId: string | null): StoredPreferences {
  try {
    const raw = globalThis.localStorage?.getItem(eftLogsSyncPrefsStorageKey(userId));
    if (!raw) return emptyPreferences();
    const wrapped = parseUserScopedStorage<Partial<StoredPreferences>>(raw);
    if (!wrapped || wrapped._userId !== userId) return emptyPreferences();
    const data = wrapped.data ?? {};
    return {
      directoryId: data.directoryId,
      lastSyncedAt: sanitizeSyncTime(data.lastSyncedAt),
      pinnedAccountId: sanitizePinnedAccount(data.pinnedAccountId),
      accountAliases: sanitizeAliases(data.accountAliases),
      liveSyncEnabled: data.liveSyncEnabled === true,
      lastLiveEventAt:
        typeof data.lastLiveEventAt === 'number' && Number.isFinite(data.lastLiveEventAt)
          ? data.lastLiveEventAt
          : null,
      recentLiveEventKeys: sanitizeRecentLiveKeys(data.recentLiveEventKeys),
    };
  } catch {
    return emptyPreferences();
  }
}
function writePreferences(userId: string | null, prefs: StoredPreferences): void {
  try {
    globalThis.localStorage?.setItem(
      eftLogsSyncPrefsStorageKey(userId),
      serializeUserScopedStorage(prefs, userId)
    );
  } catch {
    // Preferences are a convenience; storage failures must never block importing.
  }
}
async function readRememberedDirectory(): Promise<RememberedDirectory | null> {
  let migrated: RememberedDirectory | null = null;
  const saved = await accessIndexedDbSetting<
    RememberedDirectory | EftLogsDirectoryHandle | undefined
  >(DATABASE, STORE, 'readwrite', (store) => {
    const request = store.get(KEY) as IDBRequest<
      RememberedDirectory | EftLogsDirectoryHandle | undefined
    >;
    request.onsuccess = () => {
      const raw = request.result;
      if (!raw || 'handle' in raw) return;
      migrated = { handle: raw, id: crypto.randomUUID() };
      store.put(migrated, KEY);
    };
    return request;
  });
  return saved && 'handle' in saved ? saved : migrated;
}
export function useRememberedEftLogsFolder(readOwner = getCurrentSupabaseUserId) {
  let directoryId: string | null | undefined;
  function preferencesForDirectory(stored: StoredPreferences): EftLogsSyncPreferences {
    const { directoryId: storedDirectoryId, ...preferences } = stored;
    if (directoryId !== undefined && (!directoryId || storedDirectoryId !== directoryId))
      return {
        ...preferences,
        lastSyncedAt: null,
        lastLiveEventAt: null,
        recentLiveEventKeys: [],
        liveSyncEnabled: false,
      };
    return preferences;
  }
  const readPreferences = (owner: string | null) =>
    preferencesForDirectory(readStoredPreferences(owner));
  const supported = computed(() => typeof getDirectoryPicker() === 'function');
  const directory = shallowRef<EftLogsDirectoryHandle | null>(null);
  const permissionState = ref<PermissionState | null>(null);
  const busy = ref(false);
  const error = ref<'load' | 'remember' | 'forget' | null>(null);
  const prefs = ref<EftLogsSyncPreferences>(readPreferences(readOwner()));
  function reloadPrefs() {
    prefs.value = readPreferences(readOwner());
  }
  function updatePrefs(patch: Partial<EftLogsSyncPreferences>) {
    const owner = readOwner();
    const stored = readStoredPreferences(owner);
    prefs.value = { ...preferencesForDirectory(stored), ...patch };
    writePreferences(owner, {
      ...prefs.value,
      directoryId: directoryId === undefined ? stored.directoryId : directoryId,
    });
  }
  async function refreshPermission(handle: EftLogsDirectoryHandle | null) {
    if (!handle?.queryPermission) {
      permissionState.value = null;
      return;
    }
    try {
      permissionState.value = await handle.queryPermission({ mode: 'read' });
    } catch {
      permissionState.value = null;
    }
  }
  async function updateDirectory(
    update: () => Promise<EftLogsDirectoryHandle | null>,
    errorMessage: typeof error.value
  ) {
    if (busy.value) return;
    busy.value = true;
    error.value = null;
    try {
      const folder = await update();
      directory.value = folder;
      await refreshPermission(folder);
      return folder;
    } catch {
      error.value = errorMessage;
    } finally {
      busy.value = false;
    }
  }
  const load = () =>
    updateDirectory(async () => {
      const saved = await readRememberedDirectory();
      directoryId = saved?.id ?? null;
      reloadPrefs();
      return saved?.handle ?? null;
    }, 'load');
  const remember = (folder: EftLogsDirectoryHandle) =>
    updateDirectory(async () => {
      const saved = await readRememberedDirectory();
      const sameFolder = saved && (await folder.isSameEntry?.(saved.handle).catch(() => false));
      const id = (sameFolder && saved?.id) || crypto.randomUUID();
      const next = { handle: folder, id } satisfies RememberedDirectory;
      await accessIndexedDbSetting(DATABASE, STORE, 'readwrite', (store) => store.put(next, KEY));
      directoryId = id;
      reloadPrefs();
      return folder;
    }, 'remember');
  const forget = async () => {
    const result = await updateDirectory(async () => {
      await accessIndexedDbSetting(DATABASE, STORE, 'readwrite', (store) => store.delete(KEY));
      directoryId = null;
      return null;
    }, 'forget');
    if (result === null) {
      updatePrefs({
        lastSyncedAt: null,
        liveSyncEnabled: false,
        lastLiveEventAt: null,
        recentLiveEventKeys: [],
      });
    }
    return result;
  };
  /** Opens the folder picker; aborting it is a normal outcome and returns null. */
  async function pickFolder(options: { remember?: boolean } = {}) {
    const picker = getDirectoryPicker();
    if (!picker) return null;
    let handle: EftLogsDirectoryHandle;
    try {
      handle = await picker.call(globalThis, { id: 'tarkov-logs', mode: 'read' });
    } catch (pickerError) {
      if (pickerError instanceof DOMException && pickerError.name === 'AbortError') return null;
      throw pickerError;
    }
    if (options.remember === false) {
      return handle;
    }
    await remember(handle);
    return handle;
  }
  /** Reuses an already granted permission and only prompts (needs a click) when it is not. */
  async function ensureReadPermission(handle: EftLogsDirectoryHandle): Promise<boolean> {
    try {
      if ((await handle.queryPermission?.({ mode: 'read' })) === 'granted') {
        permissionState.value = 'granted';
        return true;
      }
      const result = await handle.requestPermission({ mode: 'read' });
      permissionState.value = result;
      return result === 'granted';
    } catch {
      return false;
    }
  }
  const recordLastSynced = (timestamp: number = Date.now()) =>
    updatePrefs({ lastSyncedAt: timestamp });
  function setPinnedAccount(accountId: string | null) {
    const current = readPreferences(readOwner());
    if (current.pinnedAccountId === accountId) return;
    updatePrefs({
      pinnedAccountId: accountId,
      lastSyncedAt: null,
      lastLiveEventAt: null,
      recentLiveEventKeys: [],
    });
  }
  const setLiveSyncEnabled = (enabled: boolean) => updatePrefs({ liveSyncEnabled: enabled });
  function recordLiveSyncCheckpoint(eventKeys: string[], timestamp: number) {
    const current = readPreferences(readOwner());
    const merged = sanitizeRecentLiveKeys([...current.recentLiveEventKeys, ...eventKeys]);
    updatePrefs({
      lastLiveEventAt: timestamp || current.lastLiveEventAt,
      recentLiveEventKeys: merged,
    });
  }
  function setAccountAlias(accountId: string, alias: string | null) {
    const aliases = new Map(Object.entries(readPreferences(readOwner()).accountAliases));
    const trimmed = alias?.trim().slice(0, MAX_ALIAS_LENGTH);
    if (trimmed) aliases.set(accountId, trimmed);
    else aliases.delete(accountId);
    updatePrefs({ accountAliases: Object.fromEntries(aliases) });
  }
  return {
    supported,
    directory,
    permissionState,
    busy,
    error,
    prefs,
    reloadPrefs,
    load,
    remember,
    forget,
    pickFolder,
    ensureReadPermission,
    recordLastSynced,
    setPinnedAccount,
    setLiveSyncEnabled,
    recordLiveSyncCheckpoint,
    setAccountAlias,
  };
}
export type RememberedEftLogsFolder = ReturnType<typeof useRememberedEftLogsFolder>;
