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
  if (!(await finishedCapture(capture))) return;
  if (!(await stillNamesCapture(directory, capture))) return;
  if (isCurrent()) await directory.removeEntry(capture.file.name);
}
export function useRaidScreenshotCleanup() {
  const status = ref<CleanupStatus>('off');
  let session: CleanupSession | null = null;
  let pending: RaidScreenshotCapture | null = null;
  let revision = 0;
  function invalidate() {
    pending = null;
    revision += 1;
  }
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
    if (capture.point.capturedAt <= session.since || capture.point.capturedAt > Date.now()) return;
    pending = capture;
  }
  function afterPlot(point: RaidPosition) {
    const request = session;
    const capture = pending;
    if (!request || capture?.point !== point || document.hidden) return;
    pending = null;
    if (Date.now() - point.capturedAt > MAX_PLOT_AGE_MS) return;
    const version = revision;
    const isCurrent = () => session === request && revision === version && !document.hidden;
    void removeCapture(request.directory, capture, isCurrent).catch((error: unknown) => {
      if (isCurrent() && !isMissing(error)) fail(request);
    });
  }
  return { status, enable, disable, invalidate, remember, afterPlot };
}
