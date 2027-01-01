import { useEventListener, useStorage, useSupported } from '@vueuse/core';
import {
  useRaidScreenshotCleanup,
  type RaidPosition,
  type RaidScreenshotCapture,
} from '@/features/maps/composables/useRaidScreenshotCleanup';
import {
  useRememberedRaidFolder,
  type ScreenshotDirectory,
} from '@/features/maps/composables/useRememberedRaidFolder';
import { observeFolder } from '@/features/maps/utils/folderObserver';
import {
  createRaidScreenshotProof,
  matchesRaidScreenshotProof,
  type RaidScreenshotHandoff,
  type RaidScreenshotIdentity,
} from '@/features/maps/utils/raidScreenshotHandoff';
import {
  parseRaidScreenshotPosition,
  type RaidScreenshotPosition,
} from '@/features/maps/utils/raidScreenshotPosition';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import type { RaidMapFollowMode } from '@/features/maps/utils/raidMapFollow';
type DirectoryPicker = (options: {
  mode: 'read';
  startIn: 'documents';
  id: string;
}) => Promise<ScreenshotDirectory>;
interface ScreenshotSession {
  directory: ScreenshotDirectory;
  captureSince: number;
  seen: Set<string>;
  currentNames: Set<string>;
  pollInterval: number;
  cancelled: boolean;
}
type ScreenshotReceipt = Pick<RaidScreenshotHandoff, 'capturedAt' | 'proof'>;
// Private capture identity is bound to the point only for this document's lifetime.
const screenshotIdentities = new WeakMap<RaidPosition, RaidScreenshotIdentity>();
const POLL_INTERVAL_MS = 500;
const LARGE_FOLDER_INTERVAL_MS = 1500;
/** Fallback behind the game, where folder notifications normally arrive first. */
const HIDDEN_INTERVAL_MS = 4000;
const LARGE_FOLDER_SIZE = 1000;
export type RaidPositionWatcherStatus =
  'unlinked' | 'paused' | 'needs_permission' | 'connecting' | 'watching' | 'error';
function isDirectoryError(error: unknown, name: string) {
  return error instanceof DOMException && error.name === name;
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
): Promise<RaidScreenshotCapture | null> {
  try {
    const { lastModified: capturedAt, size } = await file.getFile();
    session.currentNames.add(file.name);
    return { point: { ...position, capturedAt }, file, size };
  } catch {
    // A file can still be writing. Leave it unprocessed so the next scan can retry it.
    return null;
  }
}
function latestCapture(
  candidate: RaidScreenshotCapture | null,
  previous: RaidScreenshotCapture | null
) {
  return candidate && candidate.point.capturedAt >= (previous?.point.capturedAt ?? 0)
    ? candidate
    : previous;
}
function positionSince(position: RaidPosition | null, captureSince: number) {
  return position && position.capturedAt >= captureSince ? position : null;
}
async function considerEntry(
  session: ScreenshotSession,
  entry: FileSystemHandle,
  latest: RaidScreenshotCapture | null
) {
  if (!isScreenshot(entry)) return latest;
  const parsed = session.seen.has(entry.name) ? null : parseRaidScreenshotPosition(entry.name);
  if (!parsed) {
    session.currentNames.add(entry.name);
    return latest;
  }
  return latestCapture(await readNewScreenshot(session, entry, parsed), latest);
}
async function scanScreenshots(session: ScreenshotSession) {
  let latest: RaidScreenshotCapture | null = null;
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
async function findScreenshotAt(directory: ScreenshotDirectory, receipt: ScreenshotReceipt) {
  let result: RaidPosition | null = null;
  for await (const entry of directory.values()) {
    const position = await readScreenshotAt(entry, receipt);
    if (!position) continue;
    if (result) return null;
    result = position;
  }
  return result;
}
async function readScreenshotAt(entry: FileSystemHandle, receipt: ScreenshotReceipt) {
  if (!isScreenshot(entry)) return null;
  const position = parseRaidScreenshotPosition(entry.name);
  if (!position) return null;
  const { lastModified: capturedAt, size } = await entry.getFile();
  if (!(await matchesScreenshot(entry.name, size, capturedAt, receipt))) return null;
  return { ...position, capturedAt };
}
async function matchesScreenshot(
  name: string,
  size: number,
  capturedAt: number,
  receipt: ScreenshotReceipt
) {
  return (
    capturedAt === receipt.capturedAt &&
    matchesRaidScreenshotProof({ name, size, capturedAt }, receipt.proof)
  );
}
async function captureScreenshotProof(point: RaidPosition) {
  const identity = screenshotIdentities.get(point);
  if (!identity) return;
  try {
    return await createRaidScreenshotProof(identity);
  } catch {
    // If Web Crypto is unavailable, leave the map open without restoring the marker.
  }
}
/** A trigger ends in its event time; what comes before names the kind of event and the raid. */
function splitMapTrigger(trigger: string) {
  const end = trigger.lastIndexOf(':');
  return { scope: trigger.slice(0, end), time: Number(trigger.slice(end + 1)) };
}
/** True for the last answered event and for earlier ones of the same raid. */
function isAnsweredMapTrigger(trigger: string, last: string | null) {
  if (!last) return false;
  const event = splitMapTrigger(trigger);
  const answered = splitMapTrigger(last);
  return event.scope === answered.scope && event.time <= answered.time;
}
/** One raid event opens the map in one tab: the first visible tab to see it claims it. */
function claimSharedMapTrigger(trigger: string) {
  try {
    const last = localStorage.getItem(STORAGE_KEYS.raidMapLastTrigger);
    if (isAnsweredMapTrigger(trigger, last)) return false;
    localStorage.setItem(STORAGE_KEYS.raidMapLastTrigger, trigger);
  } catch {
    // Without storage each tab still answers an event at most once.
  }
  return true;
}
export function useRaidPosition() {
  const supported = useSupported(() => typeof getScreenshotPicker() === 'function');
  const remembered = useRememberedRaidFolder();
  const cleanup = useRaidScreenshotCleanup();
  const rememberedFolder = computed(() => remembered.directory.value?.name ?? null);
  const pendingReadPermission = shallowRef<ScreenshotDirectory | null>(null);
  const needsPermissionClick = computed(() => pendingReadPermission.value !== null);
  const status = ref<'idle' | 'connecting' | 'watching' | 'error'>('idle');
  const watcherStatus = computed<RaidPositionWatcherStatus>(() => {
    if (status.value !== 'idle') return status.value;
    if (!rememberedFolder.value) return 'unlinked';
    return needsPermissionClick.value ? 'needs_permission' : 'paused';
  });
  const pickingFolder = ref(false);
  const folderPickerError = ref(false);
  const position = shallowRef<RaidPosition | null>(null);
  const follow = useStorage(STORAGE_KEYS.raidPositionFollow, false, undefined, {
    initOnMounted: true,
    writeDefaults: false,
  });
  const autoSwitchMode = useStorage<RaidMapFollowMode>('tt:raid-map-follow', 'off', undefined, {
    initOnMounted: true,
  });
  let session: ScreenshotSession | null = null;
  let scanning: ScreenshotSession | null = null;
  let generation = 0;
  const scopedMapId = ref<string | null>(null);
  let lastMapTrigger: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let hiddenReaders = 0;
  let changedDuringScan = false;
  let stopObserving: (() => void) | undefined;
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
    cleanup.invalidate();
    if (session) session.captureSince = Date.now() + 1;
    position.value = null;
  }
  function startRaidAt(startedAt: number) {
    cleanup.invalidate();
    if (session) session.captureSince = Math.max(session.captureSince, startedAt);
    position.value = positionSince(position.value, startedAt);
  }
  function scopeToMap(mapId: string, keepCapture = false) {
    if (scopedMapId.value === mapId) return;
    scopedMapId.value = mapId;
    if (!keepCapture) resetPosition();
  }
  function consumeMapTrigger(trigger: string) {
    if (lastMapTrigger === trigger) return false;
    lastMapTrigger = trigger;
    return claimSharedMapTrigger(trigger);
  }
  function stop() {
    cleanup.disable();
    generation += 1;
    clearTimer();
    endObserving();
    if (session) session.cancelled = true;
    session = null;
    status.value = 'idle';
    pickingFolder.value = false;
    folderPickerError.value = false;
    pendingReadPermission.value = null;
    position.value = null;
  }
  function setError() {
    stop();
    status.value = 'error';
  }
  function handleScanFailure(error: unknown, directory: ScreenshotDirectory) {
    if (directory === remembered.directory.value && isDirectoryError(error, 'NotAllowedError')) {
      stop();
      pendingReadPermission.value = directory;
      return;
    }
    setError();
  }
  function schedule(current: ScreenshotSession, delay: number) {
    if (document.hidden && !hiddenReaders) return;
    clearTimer();
    timer = setTimeout(() => {
      timer = undefined;
      void scan(current);
    }, delay);
  }
  function scheduleNext(current: ScreenshotSession) {
    const interval = document.hidden ? HIDDEN_INTERVAL_MS : current.pollInterval;
    schedule(current, changedDuringScan ? 0 : interval);
    changedDuringScan = false;
  }
  function endObserving() {
    stopObserving?.();
    stopObserving = undefined;
    changedDuringScan = false;
  }
  /** Scans now, or straight after the scan that is already running. */
  function scanSoon() {
    if (!session) return;
    if (scanning === session) changedDuringScan = true;
    else schedule(session, 0);
  }
  /** Applies a visibility change, a new folder or a new hidden reader. */
  function refreshWatch() {
    endObserving();
    clearTimer();
    if (!session) return;
    if (document.hidden && hiddenReaders) {
      stopObserving = observeFolder(session.directory, scanSoon);
    }
    scanSoon();
  }
  /**
   * Keeps reading new screenshots while the game covers this tab.
   *
   * @returns Goes back to pausing in a hidden tab. Call it once.
   */
  function readWhileHidden() {
    const change = (readers: number) => {
      hiddenReaders += readers;
      if (document.hidden) refreshWatch();
    };
    change(1);
    return () => change(-1);
  }
  async function restoreScreenshotAt(receipt: ScreenshotReceipt, ownsHandoff: () => boolean) {
    const current = session;
    if (!current || position.value) return;
    try {
      const point = await findScreenshotAt(current.directory, receipt);
      const canRestore = () => session === current && !position.value && ownsHandoff();
      // Never publish via the new-capture path: restored files are not eligible for cleanup.
      if (point && canRestore()) position.value = point;
    } catch {
      // A missing or unreadable file is not safe to restore.
    }
  }
  async function scan(current: ScreenshotSession) {
    scanning = current;
    try {
      publishCapture(current, await scanScreenshots(current));
    } catch (error) {
      if (session === current) handleScanFailure(error, current.directory);
    } finally {
      if (scanning === current) scanning = null;
      if (session === current) scheduleNext(current);
    }
  }
  function publishCapture(current: ScreenshotSession, capture: RaidScreenshotCapture | null) {
    if (session !== current || !capture || !positionSince(capture.point, current.captureSince)) {
      return;
    }
    if (capture.point.capturedAt < (position.value?.capturedAt ?? 0)) return;
    screenshotIdentities.set(capture.point, {
      name: capture.file.name,
      size: capture.size,
      capturedAt: capture.point.capturedAt,
    });
    cleanup.remember(current.directory, capture);
    position.value = capture.point;
  }
  function enableScreenshotCleanup() {
    if (session && !pickingFolder.value) return cleanup.enable(session.directory);
  }
  async function connect(
    open: (request: number) => Promise<ScreenshotDirectory | undefined>,
    remember = false
  ) {
    if (status.value === 'connecting' || session || pickingFolder.value) return;
    const request = ++generation;
    status.value = 'connecting';
    try {
      finishConnection(await open(request), request, remember);
    } catch (error) {
      handlePickerError(request, error);
    }
  }
  async function pickFolder(remember: boolean) {
    const pickDirectory = getScreenshotPicker();
    if (!pickDirectory || pickingFolder.value || status.value === 'connecting') return;
    const request = ++generation;
    pickingFolder.value = true;
    cleanup.disable();
    folderPickerError.value = false;
    if (!session) status.value = 'connecting';
    try {
      const directory = await pickDirectory.call(window, {
        id: 'tarkov-screenshots',
        mode: 'read',
        startIn: 'documents',
      });
      if (request !== generation) return;
      stop();
      finishConnection(directory, generation, remember);
    } catch (error) {
      if (request === generation) restoreAfterPicker(error);
    }
  }
  function restoreAfterPicker(error: unknown) {
    pickingFolder.value = false;
    const canceled = isDirectoryError(error, 'AbortError');
    if (session) folderPickerError.value = !canceled;
    else status.value = canceled ? 'idle' : 'error';
  }
  function start(remember = false) {
    if (!session) return pickFolder(remember);
  }
  function changeFolder() {
    return pickFolder(true);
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
    stop();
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
    refreshWatch();
    if (!remember) return;
    remembered.setWatchEnabled(true);
    void remembered.remember(directory);
  }
  function handlePickerError(request: number, error: unknown) {
    if (request !== generation) return;
    if (isDirectoryError(error, 'AbortError')) stop();
    else setError();
  }
  useEventListener(() => globalThis.document, 'visibilitychange', refreshWatch);
  async function hydrateRememberedFolder() {
    const request = generation;
    const directory = await remembered.load();
    if (!directory || !remembered.watchEnabled.value || request !== generation) return;
    await restoreIfGranted(directory, request);
  }
  async function restoreIfGranted(directory: ScreenshotDirectory, request: number) {
    const permission = await directory.queryPermission?.({ mode: 'read' }).catch(() => 'prompt');
    if (request !== generation) return;
    if (permission === 'granted') finishConnection(directory, request, false);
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
    pickingFolder,
    folderPickerError,
    position,
    restoreScreenshotAt,
    captureScreenshotProof,
    follow,
    setFollow,
    autoSwitchMode,
    setAutoSwitchMode,
    screenshotCleanupStatus: readonly(cleanup.status),
    enableScreenshotCleanup,
    disableScreenshotCleanup: cleanup.disable,
    onScreenshotPlotted: cleanup.afterPlot,
    setScreenshotCleanupMapVisible: cleanup.setMapVisible,
    resetPosition,
    startRaidAt,
    readWhileHidden,
    scopedMapId: readonly(scopedMapId),
    scopeToMap,
    consumeMapTrigger,
    start,
    changeFolder,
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
export type RaidPositionSession = Omit<
  ReturnType<typeof useRaidPosition>,
  'restoreScreenshotAt' | 'captureScreenshotProof' | 'readWhileHidden' | 'scopedMapId'
> & {
  /** Map the current capture belongs to when no raid map is confirmed. */
  scopedMapId?: Readonly<Ref<string | null>>;
  confirmedMapId?: Ref<string | undefined>;
  confirmedMapName?: Ref<string | null>;
};
