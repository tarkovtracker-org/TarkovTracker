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
  captureSince: number;
  seen: Set<string>;
  currentNames: Set<string>;
  pollInterval: number;
  cancelled: boolean;
}
const POLL_INTERVAL_MS = 500;
const LARGE_FOLDER_INTERVAL_MS = 1500;
const LARGE_FOLDER_SIZE = 1000;
function getScreenshotPicker() {
  return (globalThis as typeof globalThis & { showDirectoryPicker?: DirectoryPicker })
    .showDirectoryPicker;
}
function isScreenshot(entry: FileSystemHandle): entry is FileSystemFileHandle {
  return entry.kind === 'file' && /\.png$/i.test(entry.name);
}
async function readNewScreenshot(
  session: ScreenshotSession,
  file: FileSystemFileHandle,
  position: RaidScreenshotPosition
): Promise<RaidPosition | null> {
  try {
    const { lastModified: capturedAt } = await file.getFile();
    session.currentNames.add(file.name);
    return { ...position, capturedAt };
  } catch {
    // A file can still be writing. Leave it unprocessed so the next scan can retry it.
    return null;
  }
}
function latestPosition(candidate: RaidPosition | null, previous: RaidPosition | null) {
  return candidate && candidate.capturedAt >= (previous?.capturedAt ?? 0) ? candidate : previous;
}
function positionSince(position: RaidPosition | null, captureSince: number) {
  return position && position.capturedAt >= captureSince ? position : null;
}
async function considerEntry(
  session: ScreenshotSession,
  entry: FileSystemHandle,
  latest: RaidPosition | null
) {
  if (!isScreenshot(entry)) return latest;
  const parsed = session.seen.has(entry.name) ? null : parseRaidScreenshotPosition(entry.name);
  if (!parsed) {
    session.currentNames.add(entry.name);
    return latest;
  }
  return latestPosition(await readNewScreenshot(session, entry, parsed), latest);
}
async function scanScreenshots(session: ScreenshotSession, latest: RaidPosition | null) {
  let count = 0;
  for await (const entry of session.directory.values()) {
    if (session.cancelled) return latest;
    count += 1;
    latest = await considerEntry(session, entry, latest);
  }
  session.seen.clear();
  [session.seen, session.currentNames] = [session.currentNames, session.seen];
  session.pollInterval = count >= LARGE_FOLDER_SIZE ? LARGE_FOLDER_INTERVAL_MS : POLL_INTERVAL_MS;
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
  function resetPosition() {
    if (session) session.captureSince = Date.now() + 1;
    position.value = null;
  }
  function stop() {
    generation += 1;
    clearTimer();
    if (session) session.cancelled = true;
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
      if (session === current) position.value = positionSince(latest, current.captureSince);
    } catch {
      if (session === current) setError();
    } finally {
      if (scanning === current) scanning = null;
      if (session === current) schedule(current, current.pollInterval);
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
      beginWatch(directory, request);
    } catch (error) {
      handlePickerError(request, error);
    }
  }
  function beginWatch(directory: ScreenshotDirectory, request: number) {
    if (request !== generation) return;
    session = {
      directory,
      captureSince: Date.now(),
      seen: new Set(),
      currentNames: new Set(),
      pollInterval: POLL_INTERVAL_MS,
      cancelled: false,
    };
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
  return { supported, status, position, follow, setFollow, resetPosition, start, stop };
}
export type RaidPositionSession = ReturnType<typeof useRaidPosition>;
