import { accessIndexedDbSetting } from '@/utils/storage/accessIndexedDbSetting';
import { STORAGE_KEYS } from '@/utils/storageKeys';
// Retain only the browser's directory handle. Tracking requests read-only access;
// optional screenshot cleanup requests write access separately.
export interface ScreenshotDirectory {
  readonly name: string;
  readonly kind: 'directory';
  values(): AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle>;
  queryPermission?: (options: { mode: 'read' }) => Promise<PermissionState>;
  requestPermission(options: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
  getFileHandle?: FileSystemDirectoryHandle['getFileHandle'];
  removeEntry?: FileSystemDirectoryHandle['removeEntry'];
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
  const watchEnabled = ref(readWatchEnabled());
  const busy = ref(false);
  const error = ref<'remember' | 'forget' | null>(null);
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
  return {
    directory,
    watchEnabled,
    busy,
    error,
    load,
    remember,
    forget,
    setWatchEnabled,
  };
}
