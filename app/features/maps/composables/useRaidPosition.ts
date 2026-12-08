import { useEventListener, useStorage, useSupported } from '@vueuse/core';
import {
  useRememberedRaidFolder,
  type ScreenshotDirectory,
} from '@/features/maps/composables/useRememberedRaidFolder';
import {
  parseRaidScreenshotPosition,
  type RaidScreenshotPosition,
} from '@/features/maps/utils/raidScreenshotPosition';
import type { RaidMapFollowMode } from '@/features/maps/utils/raidMapFollow';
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
export type RaidPositionWatcherStatus =
  'unlinked' | 'paused' | 'needs_permission' | 'connecting' | 'watching' | 'error';
interface WatcherInputs {
  status: 'idle' | 'connecting' | 'watching' | 'error';
  linked: boolean;
  enabled: boolean;
  permission: PermissionState | null;
  pendingClick: boolean;
}
function resolveWatcherStatus(inputs: WatcherInputs): RaidPositionWatcherStatus {
  if (inputs.status !== 'idle') return inputs.status;
  if (!inputs.linked) return 'unlinked';
  const blocked = inputs.pendingClick || (inputs.enabled && inputs.permission !== 'granted');
  return blocked ? 'needs_permission' : 'paused';
}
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
  const remembered = useRememberedRaidFolder();
  const rememberedFolder = computed(() => remembered.directory.value?.name ?? null);
  const pendingReadPermission = shallowRef<ScreenshotDirectory | null>(null);
  const needsPermissionClick = computed(() => pendingReadPermission.value !== null);
  const status = ref<'idle' | 'connecting' | 'watching' | 'error'>('idle');
  const watcherStatus = computed(() =>
    resolveWatcherStatus({
      status: status.value,
      linked: rememberedFolder.value !== null,
      enabled: remembered.watchEnabled.value,
      permission: remembered.permissionState.value,
      pendingClick: needsPermissionClick.value,
    })
  );
  const position = shallowRef<RaidPosition | null>(null);
  const follow = ref(false);
  const autoSwitchMode = useStorage<RaidMapFollowMode>('tt:raid-map-follow', 'off', undefined, {
    initOnMounted: true,
  });
  let session: ScreenshotSession | null = null;
  let scanning: ScreenshotSession | null = null;
  let generation = 0;
  let scopedMapId: string | null = null;
  let lastMapTrigger: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function clearTimer() {
    clearTimeout(timer);
    timer = undefined;
  }
  function setAutoSwitchMode(mode: RaidMapFollowMode) {
    autoSwitchMode.value = mode;
  }
  function setFollow(enabled: boolean) {
    follow.value = enabled;
  }
  function resetPosition() {
    if (session) session.captureSince = Date.now() + 1;
    position.value = null;
  }
  function startRaidAt(startedAt: number) {
    if (session) session.captureSince = Math.max(session.captureSince, startedAt);
    position.value = positionSince(position.value, startedAt);
  }
  function scopeToMap(mapId: string, keepCapture = false) {
    if (scopedMapId === mapId) return;
    scopedMapId = mapId;
    if (!keepCapture) resetPosition();
  }
  function consumeMapTrigger(trigger: string) {
    if (lastMapTrigger === trigger) return false;
    lastMapTrigger = trigger;
    return true;
  }
  function stop() {
    generation += 1;
    clearTimer();
    if (session) session.cancelled = true;
    session = null;
    status.value = 'idle';
    pendingReadPermission.value = null;
    position.value = null;
    follow.value = false;
  }
  function setError() {
    stop();
    status.value = 'error';
  }
  function handleScanFailure(error: unknown) {
    const folder = remembered.directory.value;
    if (error instanceof DOMException && error.name === 'NotAllowedError' && folder) {
      stop();
      pendingReadPermission.value = folder;
      return;
    }
    setError();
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
    } catch (error) {
      if (session === current) handleScanFailure(error);
    } finally {
      if (scanning === current) scanning = null;
      if (session === current) schedule(current, current.pollInterval);
    }
  }
  async function connect(
    open: (request: number) => Promise<ScreenshotDirectory | undefined>,
    remember = false
  ) {
    if (status.value === 'connecting' || session) return;
    const request = ++generation;
    status.value = 'connecting';
    try {
      finishConnection(await open(request), request, remember);
    } catch (error) {
      handlePickerError(request, error);
    }
  }
  function start(remember = false) {
    const pickDirectory = getScreenshotPicker();
    if (!pickDirectory) return;
    pendingReadPermission.value = null;
    return connect(
      () =>
        pickDirectory.call(window, {
          id: 'tarkov-screenshots',
          mode: 'read',
          startIn: 'documents',
        }),
      remember
    );
  }
  async function requireReadPermission(directory: ScreenshotDirectory) {
    const permission = await directory.requestPermission({ mode: 'read' });
    if (permission !== 'granted') {
      throw new DOMException('Read permission denied', 'NotAllowedError');
    }
  }
  async function readRememberedFolder(request: number) {
    const directory = await remembered.load();
    if (request !== generation) return;
    if (!directory) throw new Error('No remembered screenshots folder');
    if (navigator.userActivation?.isActive === false) {
      pendingReadPermission.value = directory;
      status.value = 'idle';
      return;
    }
    return allowReadAccess(directory, request);
  }
  async function allowReadAccess(directory: ScreenshotDirectory, request: number) {
    await requireReadPermission(directory);
    if (request !== generation) return;
    const current = await remembered.load();
    if (!current || !(await directory.isSameEntry(current))) {
      throw new Error('Remembered screenshots folder changed');
    }
    return current;
  }
  function reconnect() {
    const directory = pendingReadPermission.value;
    if (!directory) return connect(readRememberedFolder);
    pendingReadPermission.value = null;
    return connect((request) => allowReadAccess(directory, request));
  }
  function forgetFolder() {
    if (session) stop();
    pendingReadPermission.value = null;
    return remembered.forget();
  }
  function enableWatching() {
    if (status.value === 'watching' || status.value === 'connecting') return;
    if (!remembered.directory.value) return start(true);
    remembered.setWatchEnabled(true);
    return reconnect();
  }
  function disableWatching() {
    remembered.setWatchEnabled(false);
    stop();
  }
  function resumeWithPermission() {
    remembered.setWatchEnabled(true);
    return reconnect();
  }
  function finishConnection(
    directory: ScreenshotDirectory | undefined,
    request: number,
    remember: boolean
  ) {
    if (!directory || request !== generation) return;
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
    if (!remember) return;
    remembered.setWatchEnabled(true);
    void remembered.remember(directory);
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
  const isSessionActive = () => Boolean(session) || status.value === 'connecting';
  async function hydrateRememberedFolder() {
    const directory = await remembered.load();
    if (!directory || !remembered.watchEnabled.value || isSessionActive()) return;
    const permission = await directory.queryPermission?.({ mode: 'read' }).catch(() => 'prompt');
    if (isSessionActive()) return;
    if (permission === 'granted') finishConnection(directory, ++generation, false);
    else pendingReadPermission.value = directory;
  }
  onMounted(() => {
    if (getScreenshotPicker()) void hydrateRememberedFolder();
  });
  onScopeDispose(stop);
  return {
    supported,
    status,
    watcherStatus,
    watchEnabled: remembered.watchEnabled,
    permissionState: remembered.permissionState,
    position,
    follow,
    setFollow,
    autoSwitchMode,
    setAutoSwitchMode,
    resetPosition,
    startRaidAt,
    scopeToMap,
    consumeMapTrigger,
    start,
    stop,
    reconnect,
    enableWatching,
    disableWatching,
    resumeWithPermission,
    needsPermissionClick,
    rememberedFolder,
    folderStorageBusy: remembered.busy,
    folderStorageError: remembered.error,
    forgetFolder,
  };
}
export type RaidPositionSession = ReturnType<typeof useRaidPosition> & {
  confirmedMapId?: Ref<string | undefined>;
  confirmedMapName?: Ref<string | null>;
};
