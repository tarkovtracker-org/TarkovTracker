import { Unzip, UnzipInflate, UnzipPassThrough, type UnzipFile } from 'fflate';
import {
  compactEftLogSessionModeEvidence,
  createEftLogFileParser,
  eftLogSessionKey,
  isEftImportLogFileName,
  type EftParsedLogFile,
} from '@/utils/eft-logs/questParser';
export interface EftLogImportLimits {
  inputBytes: number;
  expandedBytes: number;
  evidenceCount: number;
  evidenceChars: number;
  entries: number;
  nameChars: number;
}
// Preserve the 513 MiB streaming regression and allow several times the documented 1,121-file
// corpus. Evidence has separate ceilings: streaming text alone does not bound retained objects.
const DEFAULT_LIMITS: Readonly<EftLogImportLimits> = {
  inputBytes: 1024 * 1024 * 1024,
  expandedBytes: 1024 * 1024 * 1024,
  evidenceCount: 100000,
  evidenceChars: 16 * 1024 * 1024,
  entries: 8192,
  nameChars: 1024 * 1024,
};
export class EftLogImportBudgetError extends Error {
  constructor(readonly limit: keyof EftLogImportLimits) {
    super(
      'The selected logs exceed the safe import budget. Select fewer recent sessions or extract only the relevant log files. No progress was imported.'
    );
    this.name = 'EftLogImportBudgetError';
  }
}
/** One budget per selection, including every archive member and every retained evidence item. */
export function createEftLogImportBudget(overrides: Partial<EftLogImportLimits> = {}) {
  const limits = { ...DEFAULT_LIMITS, ...overrides };
  const used: EftLogImportLimits = {
    inputBytes: 0,
    expandedBytes: 0,
    evidenceCount: 0,
    evidenceChars: 0,
    entries: 0,
    nameChars: 0,
  };
  const charge = (key: keyof EftLogImportLimits, amount: number): void => {
    if (amount > limits[key] - used[key]) throw new EftLogImportBudgetError(key);
    used[key] += amount;
  };
  return {
    charge,
    releaseEvidence(count: number): void {
      used.evidenceCount -= count;
    },
    retain(chars: number): void {
      charge('evidenceCount', 1);
      charge('evidenceChars', chars);
    },
    entry(name: string): void {
      charge('entries', 1);
      charge('nameChars', name.length);
    },
  };
}
export type EftLogImportBudget = ReturnType<typeof createEftLogImportBudget>;
// ZIP input chunks are smaller because DEFLATE can expand one chunk by roughly 1,000 times.
const RAW_CHUNK_BYTES = 256 * 1024;
const ZIP_INFLATE_BYTES = 1024;
export class EftLogArchiveError extends Error {
  constructor() {
    super('Invalid or incomplete EFT log archive.');
    this.name = 'EftLogArchiveError';
  }
}
export interface EftLogReadProgress {
  bytesRead: number;
  totalBytes: number;
}
interface ReadOptions {
  signal: AbortSignal;
  /** Internal overrides for bounded regression fixtures; the UI uses automatic defaults. */
  limits?: Partial<EftLogImportLimits>;
  onProgress: (progress: EftLogReadProgress) => void;
}
/** Reads bounded slices with backpressure instead of loading a complete file into memory. */
async function readChunks(
  file: File,
  chunkSize: number,
  consume: (chunk: Uint8Array, final: boolean) => void | Promise<void>,
  onChunk: (bytes: number) => void,
  signal: AbortSignal
): Promise<void> {
  for (let offset = 0; offset < file.size; offset += chunkSize) {
    signal.throwIfAborted();
    const end = Math.min(offset + chunkSize, file.size);
    const chunk = new Uint8Array(await file.slice(offset, end).arrayBuffer());
    signal.throwIfAborted();
    await consume(chunk, end === file.size);
    onChunk(chunk.byteLength);
  }
}
/** Batches small inflation outputs so the record reader cannot rescan a large pending record per KiB. */
function createLogDecoder(name: string, budget: EftLogImportBudget, signal: AbortSignal) {
  const decoder = new TextDecoder();
  const parser = createEftLogFileParser(name, budget);
  let pending: Uint8Array<ArrayBuffer> | null = null;
  let buffered = 0;
  const flush = (final: boolean): void => {
    signal.throwIfAborted();
    parser.push(decoder.decode(pending?.subarray(0, buffered), { stream: !final }));
    buffered = 0;
    if (final) pending = null;
  };
  const append = (chunk: Uint8Array): void => {
    pending ??= new Uint8Array(RAW_CHUNK_BYTES);
    for (let offset = 0; offset < chunk.byteLength;) {
      const length = Math.min(RAW_CHUNK_BYTES - buffered, chunk.byteLength - offset);
      pending.set(chunk.subarray(offset, offset + length), buffered);
      buffered += length;
      offset += length;
      if (buffered === RAW_CHUNK_BYTES) flush(false);
    }
  };
  return {
    push(chunk: Uint8Array, final: boolean): void {
      signal.throwIfAborted();
      budget.charge('expandedBytes', chunk.byteLength);
      if (chunk.byteLength) append(chunk);
      if (final) flush(true);
    },
    finish(): EftParsedLogFile {
      signal.throwIfAborted();
      return parser.finish();
    },
  };
}
/** Consumes ignored ZIP entries without inflation or fflate's deferred-entry buffering. */
function discardZipEntry(unzip: Unzip, entry: UnzipFile): void {
  class DiscardEntry extends UnzipPassThrough {
    static override readonly compression = entry.compression;
  }
  unzip.register(DiscardEntry);
  entry.ondata = () => {};
  entry.start();
}
/** Rejects incorrect declared ZIP sizes without allocating based on those declarations. */
function checkZipEntrySize(entry: UnzipFile, bytesRead: number): void {
  if (entry.originalSize !== undefined && bytesRead !== entry.originalSize) {
    throw new EftLogArchiveError();
  }
}
/** Streams one supported archive entry into parsed evidence, checking its actual decoded size. */
function startZipLog(
  entry: UnzipFile,
  finish: (file: EftParsedLogFile) => void,
  budget: EftLogImportBudget,
  signal: AbortSignal,
  onExpanded: (bytes: number) => void
): void {
  const decoder = createLogDecoder(entry.name, budget, signal);
  let bytesRead = 0;
  entry.ondata = (error, chunk, final) => {
    if (error) throw error;
    bytesRead += chunk.byteLength;
    decoder.push(chunk, final);
    onExpanded(chunk.byteLength);
    if (!final) return;
    checkZipEntrySize(entry, bytesRead);
    finish(decoder.finish());
  };
  entry.start();
}
/** Verifies the end record in the bounded ZIP comment window, including ZIP64 archives. */
async function checkZipEnd(file: File, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  const tail = await file.slice(Math.max(0, file.size - 65557)).arrayBuffer();
  signal.throwIfAborted();
  const view = new DataView(tail);
  for (let offset = view.byteLength - 22; offset >= 0; offset--) {
    if (view.getUint32(offset, true) !== 0x06054b50) continue;
    if (offset + 22 + view.getUint16(offset + 20, true) === view.byteLength) return;
  }
  throw new EftLogArchiveError();
}
/** Streams archive members immediately so neither compressed nor expanded whole files accumulate. */
async function readZip(
  file: File,
  onChunk: (bytes: number) => void,
  signal: AbortSignal,
  budget: EftLogImportBudget
): Promise<{ files: EftParsedLogFile[]; scanned: number }> {
  await checkZipEnd(file, signal);
  const files: EftParsedLogFile[] = [];
  let scanned = 0;
  const active = new Set<UnzipFile>();
  let expandedSinceYield = 0;
  const unzip = new Unzip((entry) => {
    signal.throwIfAborted();
    budget.entry(entry.name);
    scanned++;
    if (!isEftImportLogFileName(entry.name)) {
      discardZipEntry(unzip, entry);
      return;
    }
    // discardZipEntry overwrites this method's entry in the shared decoder registry, and fflate
    // resolves the decoder from that registry inside entry.start(), so restore both first.
    unzip.register(UnzipInflate);
    unzip.register(UnzipPassThrough);
    active.add(entry);
    startZipLog(
      entry,
      (source) => {
        active.delete(entry);
        files.push(source);
      },
      budget,
      signal,
      (bytes) => {
        expandedSinceYield += bytes;
      }
    );
  });
  const inflate = async (chunk: Uint8Array, final: boolean): Promise<void> => {
    for (let offset = 0; offset < chunk.byteLength; offset += ZIP_INFLATE_BYTES) {
      signal.throwIfAborted();
      const end = Math.min(offset + ZIP_INFLATE_BYTES, chunk.byteLength);
      unzip.push(chunk.subarray(offset, end), final && end === chunk.byteLength);
      if (expandedSinceYield < RAW_CHUNK_BYTES) continue;
      expandedSinceYield = 0;
      // Let UI cancellation run after bounded expanded work, even for very compressible input.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  };
  try {
    await readChunks(file, RAW_CHUNK_BYTES, inflate, onChunk, signal);
  } finally {
    for (const entry of active) entry.terminate();
    active.clear();
  }
  return { files, scanned };
}
/** Reads a raw log through the same incremental UTF-8/record parser as archive entries. */
async function readRaw(
  file: File,
  onChunk: (bytes: number) => void,
  signal: AbortSignal,
  budget: EftLogImportBudget
): Promise<EftParsedLogFile> {
  const decoder = createLogDecoder(file.webkitRelativePath || file.name, budget, signal);
  await readChunks(file, RAW_CHUNK_BYTES, decoder.push, onChunk, signal);
  return decoder.finish();
}
/** Identifies supported sources before reading their contents. */
function isSupportedSource(file: File): boolean {
  return (
    file.name.toLowerCase().endsWith('.zip') ||
    isEftImportLogFileName(file.webkitRelativePath || file.name)
  );
}
function groupLooseSessionIndexes(files: File[]): Map<string, number[]> {
  const sessions = new Map<string, number[]>();
  for (const [index, file] of files.entries()) {
    const key = eftLogSessionKey(file.webkitRelativePath || file.name);
    const indexes = sessions.get(key) ?? [];
    indexes.push(index);
    sessions.set(key, indexes);
  }
  return sessions;
}
/** Read each known loose-file session together, then restore the original source order. */
async function readLooseSessions(
  files: File[],
  onChunk: (bytes: number) => void,
  signal: AbortSignal,
  budget: EftLogImportBudget
): Promise<EftParsedLogFile[]> {
  const sources: EftParsedLogFile[] = [];
  for (const indexes of groupLooseSessionIndexes(files).values()) {
    const session: EftParsedLogFile[] = [];
    for (const index of indexes) {
      signal.throwIfAborted();
      const source = await readRaw(files[index]!, onChunk, signal, budget);
      sources[index] = source;
      session.push(source);
    }
    compactEftLogSessionModeEvidence(session, budget);
  }
  return sources;
}
/** Processes sources sequentially, retaining parsed evidence instead of complete log text. */
export async function readEftLogSources(files: File[], options: ReadOptions) {
  options.signal.throwIfAborted();
  const budget = createEftLogImportBudget(options.limits);
  for (const file of files) budget.entry(file.webkitRelativePath || file.name);
  const selected = files.filter(isSupportedSource);
  for (const file of selected) budget.charge('inputBytes', file.size);
  const totalBytes = selected.reduce((total, file) => total + file.size, 0);
  let bytesRead = 0;
  let scanned = files.length - selected.length;
  const sources: EftParsedLogFile[] = [];
  const onChunk = (bytes: number) => {
    bytesRead += bytes;
    options.onProgress({ bytesRead, totalBytes });
  };
  onChunk(0);
  // An archive can contribute more members to a session at any point in the selection.
  if (!selected.some((file) => file.name.toLowerCase().endsWith('.zip'))) {
    const looseSources = await readLooseSessions(selected, onChunk, options.signal, budget);
    options.signal.throwIfAborted();
    return { sources: looseSources, scanned: files.length };
  }
  for (const file of selected) {
    options.signal.throwIfAborted();
    if (file.name.toLowerCase().endsWith('.zip')) {
      const archive = await readZip(file, onChunk, options.signal, budget);
      scanned += archive.scanned;
      for (const source of archive.files) sources.push(source);
    } else {
      sources.push(await readRaw(file, onChunk, options.signal, budget));
      scanned++;
    }
  }
  options.signal.throwIfAborted();
  return { sources, scanned };
}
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
