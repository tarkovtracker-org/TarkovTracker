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
function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function accessFolder<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>
) {
  const db = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = operation(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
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
function readPreferences(): EftLogsSyncPreferences {
  try {
    const userId = getCurrentSupabaseUserId();
    const raw = globalThis.localStorage?.getItem(eftLogsSyncPrefsStorageKey(userId));
    if (!raw) return emptyPreferences();
    const wrapped = parseUserScopedStorage<Partial<EftLogsSyncPreferences>>(raw);
    if (!wrapped || wrapped._userId !== userId) return emptyPreferences();
    const data = wrapped.data ?? {};
    return {
      lastSyncedAt:
        typeof data.lastSyncedAt === 'number' && Number.isFinite(data.lastSyncedAt)
          ? data.lastSyncedAt
          : null,
      pinnedAccountId:
        typeof data.pinnedAccountId === 'string' && data.pinnedAccountId
          ? data.pinnedAccountId
          : null,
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
function writePreferences(prefs: EftLogsSyncPreferences): void {
  try {
    const userId = getCurrentSupabaseUserId();
    globalThis.localStorage?.setItem(
      eftLogsSyncPrefsStorageKey(userId),
      serializeUserScopedStorage(prefs, userId)
    );
  } catch {
    // Preferences are a convenience; storage failures must never block importing.
  }
}
export function useRememberedEftLogsFolder() {
  const supported = computed(() => typeof getDirectoryPicker() === 'function');
  const directory = shallowRef<EftLogsDirectoryHandle | null>(null);
  const permissionState = ref<PermissionState | null>(null);
  const busy = ref(false);
  const error = ref<'remember' | 'forget' | null>(null);
  const prefs = ref<EftLogsSyncPreferences>(readPreferences());
  function reloadPrefs() {
    prefs.value = readPreferences();
  }
  function updatePrefs(patch: Partial<EftLogsSyncPreferences>) {
    prefs.value = { ...readPreferences(), ...patch };
    writePreferences(prefs.value);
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
      const saved = await accessFolder<EftLogsDirectoryHandle | undefined>('readonly', (store) =>
        store.get(KEY)
      );
      return saved ?? null;
    }, null);
  const remember = (folder: EftLogsDirectoryHandle) =>
    updateDirectory(async () => {
      await accessFolder('readwrite', (store) => store.put(folder, KEY));
      return folder;
    }, 'remember');
  const forget = async () => {
    const result = await updateDirectory(async () => {
      await accessFolder('readwrite', (store) => store.delete(KEY));
      return null;
    }, 'forget');
    if (error.value === null) {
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
      directory.value = null;
      permissionState.value = 'granted';
      return handle;
    }
    const previous = directory.value;
    const sameFolder = previous ? await previous.isSameEntry(handle).catch(() => false) : false;
    const stored = await remember(handle);
    if (stored && !sameFolder) updatePrefs({ lastSyncedAt: null });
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
  const setPinnedAccount = (accountId: string | null) =>
    updatePrefs({ pinnedAccountId: accountId });
  const setLiveSyncEnabled = (enabled: boolean) => updatePrefs({ liveSyncEnabled: enabled });
  function recordLiveSyncCheckpoint(eventKeys: string[], timestamp: number = Date.now()) {
    const current = readPreferences();
    const merged = sanitizeRecentLiveKeys([...current.recentLiveEventKeys, ...eventKeys]);
    updatePrefs({
      lastSyncedAt: timestamp,
      lastLiveEventAt: timestamp,
      recentLiveEventKeys: merged,
    });
  }
  function setAccountAlias(accountId: string, alias: string | null) {
    const aliases = new Map(Object.entries(readPreferences().accountAliases));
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
