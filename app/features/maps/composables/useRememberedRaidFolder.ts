import { accessIndexedDbSetting } from '@/utils/storage/accessIndexedDbSetting';
// Retain only the browser's directory handle. Watchers can enumerate entries, read file
// metadata, and request read permission after an explicit reconnect.
export interface ScreenshotDirectory {
  readonly name: string;
  readonly kind: 'directory';
  values(): AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle>;
  requestPermission(options: { mode: 'read' }): Promise<PermissionState>;
  isSameEntry(other: ScreenshotDirectory): Promise<boolean>;
}
const DATABASE = 'tarkovtracker-raid-position';
const STORE = 'settings';
const KEY = 'screenshots';
export function useRememberedRaidFolder() {
  const directory = shallowRef<ScreenshotDirectory | null>(null);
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
  const load = () =>
    updateDirectory(async () => {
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
  const forget = () =>
    updateDirectory(async () => {
      await accessIndexedDbSetting(DATABASE, STORE, 'readwrite', (store) => store.delete(KEY));
      return null;
    }, 'forget');
  return { directory, busy, error, load, remember, forget };
}
