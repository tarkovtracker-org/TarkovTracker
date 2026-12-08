import { useEventListener } from '@vueuse/core';
import type { ScreenshotDirectory } from '@/features/maps/composables/useRememberedRaidFolder';
import type { RaidScreenshotPosition } from '@/features/maps/utils/raidScreenshotPosition';
export interface RaidPosition extends RaidScreenshotPosition {
  capturedAt: number;
}
export interface RaidScreenshotCapture {
  point: RaidPosition;
  file: FileSystemFileHandle;
  size: number;
}
type CleanupDirectory = ScreenshotDirectory &
  Required<Pick<ScreenshotDirectory, 'getFileHandle' | 'removeEntry'>>;
interface CleanupSession {
  directory: CleanupDirectory;
  since: number;
}
type CleanupStatus = 'off' | 'authorizing' | 'active' | 'error';
const MAX_PLOT_AGE_MS = 15_000;
const CAPTURE_MINUTE_MS = 60_000;
// EFT puts local capture time in the filename, with minute (not second) precision.
function getCaptureMinute(name: string) {
  const stamp = /^(\d{4}-\d{2}-\d{2})\[(\d{2})-(\d{2})\]/.exec(name);
  if (!stamp) return NaN;
  const iso = `${stamp[1]}T${stamp[2]}:${stamp[3]}:00`;
  const minute = Date.parse(iso);
  if (!Number.isFinite(minute)) return NaN;
  const localTime = new Date(minute - new Date(minute).getTimezoneOffset() * CAPTURE_MINUTE_MS);
  return localTime.toISOString().startsWith(iso) ? minute : NaN;
}
function hasTrustedCaptureTime(capture: RaidScreenshotCapture, eligibleSince: number) {
  const minute = getCaptureMinute(capture.file.name);
  const modified = capture.point.capturedAt;
  // If opt-in or visibility started within that minute, the file could predate either.
  return minute >= eligibleSince && modified >= minute && modified < minute + CAPTURE_MINUTE_MS;
}
const PNG_END = [0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130];
function matchesCapture(file: File, capture: RaidScreenshotCapture) {
  return file.size === capture.size && file.lastModified === capture.point.capturedAt;
}
async function hasPngEnd(file: File) {
  // Skip a file that the game is still writing. Read the end chunk only, never the image.
  if (file.size <= PNG_END.length) return false;
  const end = new Uint8Array(await file.slice(-PNG_END.length).arrayBuffer());
  return PNG_END.every((byte, index) => end[index] === byte);
}
function isMissing(error: unknown) {
  return error instanceof DOMException && error.name === 'NotFoundError';
}
function isTransientRead(error: unknown) {
  return isMissing(error) || (error instanceof DOMException && error.name === 'NotReadableError');
}
function canRemoveFiles(directory: ScreenshotDirectory): directory is CleanupDirectory {
  return (
    typeof directory.getFileHandle === 'function' && typeof directory.removeEntry === 'function'
  );
}
async function stillNamesCapture(directory: CleanupDirectory, capture: RaidScreenshotCapture) {
  const current = await directory.getFileHandle(capture.file.name);
  if (!(await capture.file.isSameEntry(current))) return false;
  return matchesCapture(await current.getFile(), capture);
}
async function finishedCapture(capture: RaidScreenshotCapture) {
  const snapshot = await capture.file.getFile();
  return matchesCapture(snapshot, capture) && (await hasPngEnd(snapshot));
}
async function removeCapture(
  directory: CleanupDirectory,
  capture: RaidScreenshotCapture,
  isCurrent: () => boolean
) {
  try {
    if (!(await finishedCapture(capture))) return;
    if (!(await stillNamesCapture(directory, capture))) return;
  } catch (error) {
    if (isTransientRead(error)) return;
    throw error;
  }
  if (isCurrent()) await directory.removeEntry(capture.file.name);
}
export function useRaidScreenshotCleanup() {
  const status = ref<CleanupStatus>('off');
  let session: CleanupSession | null = null;
  let pending: RaidScreenshotCapture | null = null;
  let revision = 0;
  let mapVisible = false;
  let visibleSince = Infinity;
  function invalidate() {
    pending = null;
    revision += 1;
  }
  function updateVisibilityWindow() {
    invalidate();
    visibleSince = mapVisible && !document.hidden ? Date.now() : Infinity;
  }
  function setMapVisible(visible: boolean) {
    if (mapVisible === visible) return;
    mapVisible = visible;
    updateVisibilityWindow();
  }
  useEventListener(
    () => (import.meta.client ? document : undefined),
    'visibilitychange',
    updateVisibilityWindow
  );
  function disable() {
    invalidate();
    session = null;
    status.value = 'off';
  }
  async function enable(directory: ScreenshotDirectory) {
    if (session) return;
    if (!canRemoveFiles(directory)) {
      status.value = 'error';
      return;
    }
    const request = { directory, since: Infinity };
    session = request;
    status.value = 'authorizing';
    try {
      const permission = await directory.requestPermission({ mode: 'readwrite' });
      if (session !== request) return;
      if (permission !== 'granted') return fail(request);
      request.since = Date.now();
      status.value = 'active';
    } catch {
      fail(request);
    }
  }
  function fail(request: CleanupSession) {
    if (session !== request) return;
    disable();
    status.value = 'error';
  }
  function remember(directory: ScreenshotDirectory, capture: RaidScreenshotCapture) {
    pending = null;
    if (session?.directory !== directory) return;
    if (capture.point.capturedAt > Date.now()) return;
    if (!hasTrustedCaptureTime(capture, Math.max(session.since, visibleSince))) return;
    pending = capture;
  }
  function afterPlot(point: RaidPosition, isStillPlotted: () => boolean) {
    const request = session;
    const capture = pending;
    if (!request || capture?.point !== point || document.hidden) return;
    pending = null;
    const isFresh = () => Date.now() - point.capturedAt <= MAX_PLOT_AGE_MS;
    if (!isFresh()) return;
    const version = revision;
    const sameSession = () => session === request && revision === version;
    const canRemove = () => sameSession() && !document.hidden && isFresh() && isStillPlotted();
    void removeCapture(request.directory, capture, canRemove).catch((error: unknown) => {
      if (sameSession() && !isMissing(error)) fail(request);
    });
  }
  return { status, enable, disable, invalidate, remember, afterPlot, setMapVisible };
}
