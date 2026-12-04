import {
  parseEftSessionFolderTimestamp,
  type EftLogDirectoryLike,
} from '@/utils/eftLogDirectoryReader';
import {
  createEftLogFileParser,
  isEftImportLogFileName,
  isEligibleImportEvent,
  knownQuestEventTime,
  parseEftLogsForQuestImport,
  UNIDENTIFIED_LOG_ACCOUNT,
  type EftParsedLogFile,
  type EftQuestImportEvent,
} from '@/utils/eftLogQuestParser';
export interface EftLogLiveTailTickResult {
  sessionName: string | null;
  bytesRead: number;
  newEvents: EftQuestImportEvent[];
  detectedAccountIds: string[];
  hasMultipleAccounts: boolean;
  selectedAccount: string | null;
  hasUnknownModeEvents: boolean;
}
export interface EftLogLiveTailerOptions {
  initialSeenKeys?: Iterable<string>;
  maxSeenKeys?: number;
  sinceTimestamp?: number | null;
}
export interface EftLogLiveTailTickOptions {
  preferredAccountId?: string | null;
  knownTaskIds?: Iterable<string>;
}
interface FileTailState {
  offset: number;
  decoder: TextDecoder;
  parser: ReturnType<typeof createEftLogFileParser>;
}
interface SessionCandidate {
  handle: EftLogDirectoryLike;
  name: string;
  timestamp: number | null;
}
const DEFAULT_MAX_SEEN_KEYS = 500;
const isArenaFolder = (name: string) => /^(?:log_)?arena(?:_|$)/i.test(name);
function compareSessions(left: SessionCandidate, right: SessionCandidate): number {
  const leftTime = left.timestamp ?? -Infinity;
  const rightTime = right.timestamp ?? -Infinity;
  if (leftTime !== rightTime) return rightTime - leftTime;
  return right.name.localeCompare(left.name);
}
async function resolveLatestSession(root: EftLogDirectoryLike): Promise<SessionCandidate | null> {
  const sessions: SessionCandidate[] = [];
  let hasRootLogs = false;
  for await (const entry of root.values()) {
    if (entry.kind === 'directory') {
      if (!isArenaFolder(entry.name) && /^log_/i.test(entry.name)) {
        sessions.push({
          handle: entry as unknown as EftLogDirectoryLike,
          name: entry.name,
          timestamp: parseEftSessionFolderTimestamp(entry.name),
        });
      }
    } else if (isEftImportLogFileName(`${root.name}/${entry.name}`)) {
      hasRootLogs = true;
    }
  }
  if (sessions.length > 0) {
    sessions.sort(compareSessions);
    return sessions[0]!;
  }
  if (hasRootLogs) {
    return { handle: root, name: root.name, timestamp: parseEftSessionFolderTimestamp(root.name) };
  }
  return null;
}
async function collectSessionFiles(
  directory: EftLogDirectoryLike,
  prefix: string,
  depth = 0
): Promise<Array<{ path: string; handle: FileSystemFileHandle }>> {
  const collected: Array<{ path: string; handle: FileSystemFileHandle }> = [];
  for await (const entry of directory.values()) {
    const path = `${prefix}/${entry.name}`;
    if (entry.kind === 'directory') {
      if (depth < 1 && !isArenaFolder(entry.name)) {
        collected.push(
          ...(await collectSessionFiles(entry as unknown as EftLogDirectoryLike, path, depth + 1))
        );
      }
      continue;
    }
    if (isEftImportLogFileName(path)) {
      collected.push({ path, handle: entry as FileSystemFileHandle });
    }
  }
  return collected;
}
function retainBoundedKey(set: Set<string>, key: string, maxSize: number): void {
  if (set.has(key)) return;
  if (set.size >= maxSize) {
    const oldest = set.values().next().value;
    if (oldest !== undefined) set.delete(oldest);
  }
  set.add(key);
}
/**
 * Tails the newest non-Arena EFT session folder using incremental byte-offset slicing so live
 * polling reads only appended bytes while keeping partial trailing records buffered safely.
 */
export function createEftLogLiveTailer(options: EftLogLiveTailerOptions = {}) {
  const maxSeenKeys = options.maxSeenKeys ?? DEFAULT_MAX_SEEN_KEYS;
  const seenEventKeys = new Set<string>();
  const sessionEventKeys = new Set<string>();
  for (const key of options.initialSeenKeys ?? []) {
    retainBoundedKey(seenEventKeys, key, maxSeenKeys);
  }
  let sinceTimestamp = options.sinceTimestamp ?? null;
  let activeSessionName: string | null = null;
  let fileStates = new Map<string, FileTailState>();
  let cachedAccounts: string[] = [];
  let cachedHasMultiple = false;
  let cachedHasUnknownMode = false;
  let cachedSelectedAccount: string | null = null;
  let cachedAccountPreference: string | null | undefined;
  let hadSessionRead = false;
  function resetSessionState() {
    sessionEventKeys.clear();
    fileStates = new Map();
    cachedAccounts = [];
    cachedHasMultiple = false;
    cachedHasUnknownMode = false;
    cachedSelectedAccount = null;
    cachedAccountPreference = undefined;
    hadSessionRead = false;
  }
  function reset(nextSinceTimestamp?: number | null) {
    activeSessionName = null;
    resetSessionState();
    if (nextSinceTimestamp !== undefined) sinceTimestamp = nextSinceTimestamp;
  }
  async function readIncrementally(path: string, handle: FileSystemFileHandle): Promise<number> {
    const file = await handle.getFile();
    let state = fileStates.get(path);
    if (!state || file.size < state.offset) {
      state = {
        offset: 0,
        decoder: new TextDecoder(),
        parser: createEftLogFileParser(path),
      };
      fileStates.set(path, state);
    }
    if (file.size === state.offset) return 0;
    const slice = file.slice(state.offset, file.size);
    const bytes = new Uint8Array(await slice.arrayBuffer());
    const text = state.decoder.decode(bytes, { stream: true });
    if (text) state.parser.push(text);
    state.offset = file.size;
    return bytes.byteLength;
  }
  async function tick(
    root: EftLogDirectoryLike,
    tickOptions: EftLogLiveTailTickOptions = {}
  ): Promise<EftLogLiveTailTickResult> {
    const latest = await resolveLatestSession(root);
    if (!latest) {
      activeSessionName = null;
      resetSessionState();
      return {
        sessionName: null,
        bytesRead: 0,
        newEvents: [],
        detectedAccountIds: [],
        hasMultipleAccounts: false,
        selectedAccount: null,
        hasUnknownModeEvents: false,
      };
    }
    if (latest.name !== activeSessionName) {
      activeSessionName = latest.name;
      resetSessionState();
    }
    const files = await collectSessionFiles(latest.handle, latest.name);
    let bytesRead = 0;
    for (const { path, handle } of files) {
      bytesRead += await readIncrementally(path, handle);
    }
    const preferredAccountId = tickOptions.preferredAccountId ?? null;
    const preferenceChanged = preferredAccountId !== cachedAccountPreference;
    if (bytesRead === 0 && hadSessionRead && !preferenceChanged) {
      return {
        sessionName: activeSessionName,
        bytesRead: 0,
        newEvents: [],
        detectedAccountIds: cachedAccounts,
        hasMultipleAccounts: cachedHasMultiple,
        selectedAccount: cachedSelectedAccount,
        hasUnknownModeEvents: cachedHasUnknownMode,
      };
    }
    return summarizeSession(bytesRead, preferredAccountId, tickOptions);
  }
  function parseSession(preferredAccountId: string | null, options: EftLogLiveTailTickOptions) {
    const snapshots: EftParsedLogFile[] = [];
    for (const state of fileStates.values()) {
      snapshots.push(state.parser.snapshot());
    }
    const knownTaskIds = options.knownTaskIds
      ? [...options.knownTaskIds]
      : [
          ...new Set(
            snapshots.flatMap((file) => {
              const n = file.notifications;
              if (!n) return [];
              return [...n.completionEvents, ...n.startedEvents, ...n.failedEvents].map(
                (event) => event.questId
              );
            })
          ),
        ];
    return parseEftLogsForQuestImport(snapshots, knownTaskIds, {
      account: preferredAccountId ?? undefined,
    });
  }
  function summarizeSession(
    bytesRead: number,
    preferredAccountId: string | null,
    options: EftLogLiveTailTickOptions
  ): EftLogLiveTailTickResult {
    const parsed = parseSession(preferredAccountId, options);
    const detectedAccountIds = parsed.availableAccounts
      .map((account) => account.id)
      .filter((id) => id !== UNIDENTIFIED_LOG_ACCOUNT);
    cachedAccounts = detectedAccountIds;
    cachedHasMultiple = parsed.hasMultipleAccounts;
    cachedSelectedAccount = parsed.selectedAccount;
    cachedAccountPreference = preferredAccountId;
    hadSessionRead = true;
    const needsAccountSelection = preferredAccountId
      ? !detectedAccountIds.includes(preferredAccountId)
      : parsed.hasMultipleAccounts;
    if (needsAccountSelection) {
      cachedHasUnknownMode = false;
      return {
        sessionName: activeSessionName,
        bytesRead,
        newEvents: [],
        detectedAccountIds,
        hasMultipleAccounts: parsed.hasMultipleAccounts,
        selectedAccount: parsed.selectedAccount,
        hasUnknownModeEvents: false,
      };
    }
    const unseen = parsed.events.filter((event) => {
      if (sessionEventKeys.has(event.eventKey) || seenEventKeys.has(event.eventKey)) return false;
      if (sinceTimestamp === null) return true;
      const time = knownQuestEventTime(event);
      return time !== null && time >= sinceTimestamp;
    });
    const hasUnknownModeEvents = unseen.some((event) => event.mode === 'unknown');
    cachedHasUnknownMode = hasUnknownModeEvents;
    const newEvents = unseen.filter(isEligibleImportEvent);
    for (const event of newEvents) {
      sessionEventKeys.add(event.eventKey);
      retainBoundedKey(seenEventKeys, event.eventKey, maxSeenKeys);
    }
    return {
      sessionName: activeSessionName,
      bytesRead,
      newEvents,
      detectedAccountIds,
      hasMultipleAccounts: parsed.hasMultipleAccounts,
      selectedAccount: parsed.selectedAccount,
      hasUnknownModeEvents,
    };
  }
  return {
    tick,
    reset,
    getSeenEventKeys: () => [...seenEventKeys],
  };
}
export type EftLogLiveTailer = ReturnType<typeof createEftLogLiveTailer>;
