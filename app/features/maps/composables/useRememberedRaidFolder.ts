import { accessIndexedDbSetting } from '@/utils/storage/accessIndexedDbSetting';
import { STORAGE_KEYS } from '@/utils/storageKeys';
// Retain only the browser's directory handle. Watchers can enumerate entries, read file
// metadata, and request read permission after an explicit reconnect.
export interface ScreenshotDirectory {
  readonly name: string;
  readonly kind: 'directory';
  values(): AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle>;
  queryPermission?: (options: { mode: 'read' }) => Promise<PermissionState>;
  requestPermission(options: { mode: 'read' }): Promise<PermissionState>;
  isSameEntry(other: ScreenshotDirectory): Promise<boolean>;
}
const DATABASE = 'tarkovtracker-raid-position';
const STORE = 'settings';
const KEY = 'screenshots';
function readWatchEnabled(): boolean {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEYS.raidPositionWatchEnabled) === 'true';
  } catch {
    return false;
  }
}
function writeWatchEnabled(enabled: boolean): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEYS.raidPositionWatchEnabled, String(enabled));
  } catch {
    // The preference is a convenience; storage failures must never block tracking.
  }
}
export function useRememberedRaidFolder() {
  const directory = shallowRef<ScreenshotDirectory | null>(null);
  const permissionState = ref<PermissionState | null>(null);
  const watchEnabled = ref(readWatchEnabled());
  const busy = ref(false);
  const error = ref<'remember' | 'forget' | null>(null);
  async function refreshPermission(handle: ScreenshotDirectory | null) {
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
    update: () => Promise<ScreenshotDirectory | null>,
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
  function setWatchEnabled(enabled: boolean) {
    watchEnabled.value = enabled;
    writeWatchEnabled(enabled);
  }
  const load = () =>
    updateDirectory(async () => {
      watchEnabled.value = readWatchEnabled();
      const saved = await accessIndexedDbSetting<ScreenshotDirectory | undefined>(
        DATABASE,
        STORE,
        'readonly',
        (store) => store.get(KEY)
      );
      return saved ?? null;
    }, null);
  const remember = (folder: ScreenshotDirectory) =>
    updateDirectory(async () => {
      await accessIndexedDbSetting(DATABASE, STORE, 'readwrite', (store) => store.put(folder, KEY));
      return folder;
    }, 'remember');
  const forget = async () => {
    const result = await updateDirectory(async () => {
      await accessIndexedDbSetting(DATABASE, STORE, 'readwrite', (store) => store.delete(KEY));
      return null;
    }, 'forget');
    if (result === null) setWatchEnabled(false);
    return result;
  };
  /** Reuses an already granted permission and only prompts (needs a click) when it is not. */
  async function ensureReadPermission(handle: ScreenshotDirectory): Promise<boolean> {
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
  return {
    directory,
    permissionState,
    watchEnabled,
    busy,
    error,
    load,
    remember,
    forget,
    setWatchEnabled,
    ensureReadPermission,
  };
}
