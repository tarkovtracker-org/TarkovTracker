import { readEftLogSources, type EftLogReadProgress } from '@/utils/eftLogFileReader';
import {
  createEftLogImportBudget,
  EftLogImportBudgetError,
  type EftLogImportLimits,
} from '@/utils/eftLogImportBudget';
import { isEftImportLogFileName } from '@/utils/eftLogQuestParser';
/** Minimal handle surface so tests and the File System Access API can share one reader. */
export interface EftLogDirectoryLike {
  readonly name: string;
  values(): AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle>;
}
export interface EftLogDirectoryReadOptions {
  signal: AbortSignal;
  /** Skip session folders older than this time (plus an overlap window and the newest session). */
  since?: number;
  limits?: Partial<EftLogImportLimits>;
  onProgress: (progress: EftLogReadProgress) => void;
}
export interface EftLogDirectoryReadResult {
  sources: Awaited<ReturnType<typeof readEftLogSources>>['sources'];
  scanned: number;
  skippedOlderSessions: number;
  totalSessionFolders: number;
}
/** A long-running session can still append to logs, so recent folders stay in the incremental scan. */
export const EFT_LOG_INCREMENTAL_OVERLAP_MS = 24 * 60 * 60 * 1000;
export const EFT_LOG_DIRECTORY_MAX_DEPTH = 4;
const MAX_ENUMERATED_ENTRIES = 100_000;
const SESSION_FOLDER_PATTERN = /^log_(\d{4})\.(\d{2})\.(\d{2})_(\d{1,2})-(\d{2})-(\d{2})/i;
const isArenaFolder = (name: string) => /^(?:log_)?arena(?:_|$)/i.test(name);
/** Reads the local start time EFT encodes in `log_YYYY.MM.DD_HH-MM-SS_<build>` folder names. */
export function parseEftSessionFolderTimestamp(folderName: string): number | null {
  const match = SESSION_FOLDER_PATTERN.exec(folderName);
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const date = new Date(year, month - 1, day, hour, minute, second);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }
  return date.getTime();
}
interface Candidate {
  handle: FileSystemFileHandle;
  path: string;
}
interface Walk {
  candidates: Candidate[];
  enumerated: number;
  fileCount: number;
}
async function* entriesOf(directory: EftLogDirectoryLike, walk: Walk, signal: AbortSignal) {
  for await (const entry of directory.values()) {
    signal.throwIfAborted();
    if (++walk.enumerated > MAX_ENUMERATED_ENTRIES) throw new EftLogImportBudgetError('entries');
    yield entry;
  }
}
/** Collects only filenames the importer can use, so irrelevant files are never opened. */
async function walkDirectory(
  directory: EftLogDirectoryLike,
  path: string,
  walk: Walk,
  signal: AbortSignal,
  depth: number
): Promise<void> {
  for await (const entry of entriesOf(directory, walk, signal)) {
    const entryPath = `${path}/${entry.name}`;
    if (entry.kind === 'directory') {
      if (depth < EFT_LOG_DIRECTORY_MAX_DEPTH && !isArenaFolder(entry.name)) {
        await walkDirectory(entry as FileSystemDirectoryHandle, entryPath, walk, signal, depth + 1);
      }
      continue;
    }
    walk.fileCount++;
    if (isEftImportLogFileName(entryPath)) {
      walk.candidates.push({ handle: entry as FileSystemFileHandle, path: entryPath });
    }
  }
}
interface SessionFolder {
  handle: FileSystemDirectoryHandle;
  name: string;
  timestamp: number | null;
}
interface RootListing {
  files: Candidate[];
  otherDirectories: FileSystemDirectoryHandle[];
  sessions: SessionFolder[];
}
async function listRoot(root: EftLogDirectoryLike, walk: Walk, signal: AbortSignal) {
  const listing: RootListing = { files: [], otherDirectories: [], sessions: [] };
  for await (const entry of entriesOf(root, walk, signal)) {
    if (entry.kind === 'file') {
      walk.fileCount++;
      const path = `${root.name}/${entry.name}`;
      if (isEftImportLogFileName(path)) {
        listing.files.push({ handle: entry as FileSystemFileHandle, path });
      }
    } else if (isArenaFolder(entry.name)) continue;
    else if (/^log_/i.test(entry.name)) {
      listing.sessions.push({
        handle: entry as FileSystemDirectoryHandle,
        name: entry.name,
        timestamp: parseEftSessionFolderTimestamp(entry.name),
      });
    } else listing.otherDirectories.push(entry as FileSystemDirectoryHandle);
  }
  return listing;
}
function selectSessions(sessions: SessionFolder[], since: number | undefined): SessionFolder[] {
  if (since === undefined) return sessions;
  const newest = Math.max(...sessions.map((session) => session.timestamp ?? -Infinity));
  const cutoff = since - EFT_LOG_INCREMENTAL_OVERLAP_MS;
  return sessions.filter(
    (session) =>
      session.timestamp === null || session.timestamp >= cutoff || session.timestamp === newest
  );
}
async function openFile({ handle, path }: Candidate): Promise<File> {
  const file = await handle.getFile();
  Object.defineProperty(file, 'webkitRelativePath', { configurable: true, value: path });
  return file;
}
/**
 * Reads a chosen Logs folder directly through its directory handle. Only quest-relevant log
 * files are opened, Arena sessions are skipped, and an incremental read skips older sessions.
 */
export async function readEftLogDirectory(
  root: EftLogDirectoryLike,
  options: EftLogDirectoryReadOptions
): Promise<EftLogDirectoryReadResult> {
  const { signal } = options;
  signal.throwIfAborted();
  const walk: Walk = { candidates: [], enumerated: 0, fileCount: 0 };
  const listing = await listRoot(root, walk, signal);
  const kept = selectSessions(listing.sessions, options.since);
  walk.candidates.push(...listing.files);
  for (const session of kept) {
    await walkDirectory(session.handle, `${root.name}/${session.name}`, walk, signal, 1);
  }
  for (const directory of listing.otherDirectories) {
    await walkDirectory(directory, `${root.name}/${directory.name}`, walk, signal, 1);
  }
  const preflight = createEftLogImportBudget(options.limits);
  for (const candidate of walk.candidates) preflight.entry(candidate.path);
  const files: File[] = [];
  for (const candidate of walk.candidates) {
    signal.throwIfAborted();
    files.push(await openFile(candidate));
  }
  const { sources } = await readEftLogSources(files, {
    signal,
    limits: options.limits,
    onProgress: options.onProgress,
  });
  return {
    sources,
    scanned: walk.fileCount,
    skippedOlderSessions: listing.sessions.length - kept.length,
    totalSessionFolders: listing.sessions.length,
  };
}
