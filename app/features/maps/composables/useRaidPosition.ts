import { useEventListener, useSupported } from '@vueuse/core';
import {
  parseRaidScreenshotPosition,
  type RaidScreenshotPosition,
} from '@/features/maps/utils/raidScreenshotPosition';
// Limit the watcher to enumeration and opening existing files for their metadata.
interface ScreenshotDirectory {
  values(): AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle>;
}
type DirectoryPicker = (options: {
  mode: 'read';
  startIn: 'documents';
  id: string;
}) => Promise<ScreenshotDirectory>;
interface RaidPosition extends RaidScreenshotPosition {
  capturedAt: number;
}
interface ScreenshotSession {
  directory: ScreenshotDirectory;
  startedAt: number;
  seen: Set<string>;
}
const POLL_INTERVAL_MS = 500;
function getScreenshotPicker() {
  return (globalThis as typeof globalThis & { showDirectoryPicker?: DirectoryPicker })
    .showDirectoryPicker;
}
function isFile(entry: FileSystemHandle): entry is FileSystemFileHandle {
  return entry.kind === 'file';
}
async function listScreenshots(directory: ScreenshotDirectory) {
  const files = new Map<string, FileSystemFileHandle>();
  for await (const entry of directory.values()) {
    if (isFile(entry) && /\.png$/i.test(entry.name)) files.set(entry.name, entry);
  }
  return files;
}
async function readNewScreenshot(
  session: ScreenshotSession,
  name: string,
  file: FileSystemFileHandle
): Promise<RaidPosition | null> {
  if (session.seen.has(name)) return null;
  const position = parseRaidScreenshotPosition(name);
  if (!position) return null;
  try {
    const { lastModified: capturedAt } = await file.getFile();
    return capturedAt >= session.startedAt ? { ...position, capturedAt } : null;
  } catch (error) {
    // The file can disappear between enumeration and reading its metadata.
    if (error instanceof DOMException && error.name === 'NotFoundError') return null;
    throw error;
  }
}
async function scanScreenshots(session: ScreenshotSession, latest: RaidPosition | null) {
  const files = await listScreenshots(session.directory);
  for (const [name, file] of files) {
    const position = await readNewScreenshot(session, name, file);
    if (position && position.capturedAt >= (latest?.capturedAt ?? 0)) latest = position;
  }
  session.seen = new Set(files.keys());
  return latest;
}
export function useRaidPosition() {
  const supported = useSupported(() => typeof getScreenshotPicker() === 'function');
  const status = ref<'idle' | 'connecting' | 'watching' | 'error'>('idle');
  const position = shallowRef<RaidPosition | null>(null);
  const follow = ref(false);
  let session: ScreenshotSession | null = null;
  let scanning: ScreenshotSession | null = null;
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function clearTimer() {
    clearTimeout(timer);
    timer = undefined;
  }
  function setFollow(enabled: boolean) {
    follow.value = enabled;
  }
  function stop() {
    generation += 1;
    clearTimer();
    session = null;
    status.value = 'idle';
    position.value = null;
    follow.value = false;
  }
  function setError() {
    stop();
    status.value = 'error';
  }
  function schedule(current: ScreenshotSession, delay: number) {
    if (document.hidden) return;
    timer = setTimeout(() => {
      timer = undefined;
      void scan(current);
    }, delay);
  }
  async function scan(current: ScreenshotSession) {
    scanning = current;
    try {
      const latest = await scanScreenshots(current, position.value);
      if (session === current) position.value = latest;
    } catch {
      if (session === current) setError();
    } finally {
      if (scanning === current) scanning = null;
      if (session === current) schedule(current, POLL_INTERVAL_MS);
    }
  }
  async function start() {
    const pickDirectory = getScreenshotPicker();
    if (!pickDirectory || status.value === 'connecting' || session) return;
    const request = ++generation;
    status.value = 'connecting';
    try {
      const directory = await pickDirectory.call(window, {
        id: 'tarkov-screenshots',
        mode: 'read',
        startIn: 'documents',
      });
      await beginWatch(directory, request);
    } catch (error) {
      handlePickerError(request, error);
    }
  }
  async function beginWatch(directory: ScreenshotDirectory, request: number) {
    if (request !== generation) return;
    const startedAt = Date.now();
    const files = await listScreenshots(directory);
    if (request !== generation) return;
    session = { directory, startedAt, seen: new Set(files.keys()) };
    status.value = 'watching';
    schedule(session, 0);
  }
  function handlePickerError(request: number, error: unknown) {
    if (request !== generation) return;
    if (error instanceof DOMException && error.name === 'AbortError') stop();
    else setError();
  }
  useEventListener(
    () => globalThis.document,
    'visibilitychange',
    () => {
      if (!session || scanning === session) return;
      clearTimer();
      schedule(session, 0);
    }
  );
  onScopeDispose(stop);
  return { supported, status, position, follow, setFollow, start, stop };
}
export type RaidPositionSession = ReturnType<typeof useRaidPosition>;
