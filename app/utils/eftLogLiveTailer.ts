import {
  EFT_LOG_DIRECTORY_MAX_DEPTH,
  parseEftSessionFolderTimestamp,
  type EftLogDirectoryLike,
} from '@/utils/eftLogDirectoryReader';
import {
  createEftLogFileParser,
  eftLogTimestampMillis,
  isEftImportLogFileName,
  isEligibleImportEvent,
  knownQuestEventTime,
  latestEftQuestEvents,
  parseEftLogsForQuestImport,
  UNIDENTIFIED_LOG_ACCOUNT,
  type EftParsedLogFile,
  type EftQuestImportEvent,
} from '@/utils/eftLogQuestParser';
import {
  createEftRaidLogTracker,
  isEftRaidLogFile,
  RAID_EVIDENCE_LOOKBACK_MS,
  readEftRaidLogSignals,
  type EftLiveRaid,
  type EftRaidLogSignal,
} from '@/utils/eftLogRaidParser';
import { createEftRaidServerEvidence } from '@/utils/eftRaidServerEvidence';
export interface EftLogLiveTailTickResult {
  currentRaid: EftLiveRaid | null;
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
  resumeSessionName?: string | null;
  captureServerDetails?: boolean;
  resumeRaid?: { sessionName: string; raid: EftLiveRaid } | null;
}
export interface EftLogLiveTailTickOptions {
  preferredAccountId?: string | null;
  knownTaskIds?: Iterable<string>;
}
interface FileTailState {
  offset: number;
  decoder: TextDecoder;
  parser: ReturnType<typeof createEftLogFileParser>;
  raidSource: boolean;
}
interface SessionCandidate {
  handle: EftLogDirectoryLike;
  name: string;
  timestamp: number | null;
  depth: number;
}
const DEFAULT_MAX_SEEN_KEYS = 500;
const READ_CHUNK_BYTES = 256 * 1024;
const isArenaFolder = (name: string) => /^(?:log_)?arena(?:_|$)/i.test(name);
function compareSessions(left: SessionCandidate, right: SessionCandidate): number {
  const leftTime = left.timestamp ?? -Infinity;
  const rightTime = right.timestamp ?? -Infinity;
  if (leftTime !== rightTime) return rightTime - leftTime;
  return right.name.localeCompare(left.name);
}
function directoryCandidate(handle: EftLogDirectoryLike, depth: number): SessionCandidate {
  return {
    handle,
    name: handle.name,
    timestamp: parseEftSessionFolderTimestamp(handle.name),
    depth,
  };
}
function sessionCandidate(entry: FileSystemFileHandle | FileSystemDirectoryHandle) {
  if (entry.kind !== 'directory' || isArenaFolder(entry.name) || !/^log_/i.test(entry.name))
    return null;
  return directoryCandidate(entry as unknown as EftLogDirectoryLike, 1);
}
async function resolveSessions(root: EftLogDirectoryLike): Promise<SessionCandidate[]> {
  const sessions: SessionCandidate[] = [];
  let hasRootLogs = false;
  for await (const entry of root.values()) {
    const candidate = sessionCandidate(entry);
    if (candidate) sessions.push(candidate);
    else if (entry.kind === 'file' && isEftImportLogFileName(`${root.name}/${entry.name}`))
      hasRootLogs = true;
  }
  if (sessions.length) return sessions.sort(compareSessions);
  return hasRootLogs ? [directoryCandidate(root, 0)] : [];
}
async function collectSessionFiles(
  directory: EftLogDirectoryLike,
  prefix: string,
  depth: number
): Promise<Array<{ path: string; handle: FileSystemFileHandle }>> {
  const collected: Array<{ path: string; handle: FileSystemFileHandle }> = [];
  for await (const entry of directory.values()) {
    const path = `${prefix}/${entry.name}`;
    if (entry.kind === 'directory') {
      if (depth < EFT_LOG_DIRECTORY_MAX_DEPTH && !isArenaFolder(entry.name)) {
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
function needsAccountReview(
  result: Pick<EftLogLiveTailTickResult, 'detectedAccountIds' | 'hasMultipleAccounts'>,
  pinned?: string | null
) {
  return pinned ? !result.detectedAccountIds.includes(pinned) : result.hasMultipleAccounts;
}
function needsCompleteRoute(event: EftQuestImportEvent, routingCutoff: number): boolean {
  return (
    Number.isFinite(routingCutoff) &&
    (eftLogTimestampMillis(event.timestamp) ?? Infinity) >= routingCutoff
  );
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
  let activeSessionName = options.resumeSessionName ?? null;
  let pendingRead = false;
  let presentedRetiredUnknownMode = false;
  let fileStates = new Map<string, FileTailState>();
  let cachedAccounts: string[] = [];
  let cachedHasMultiple = false;
  let cachedHasUnknownMode = false;
  let cachedSelectedAccount: string | null = null;
  let cachedAccountPreference: string | null | undefined;
  let hadSessionRead = false;
  let raidCutoff = Date.now();
  let raidEvidenceSince = raidCutoff - RAID_EVIDENCE_LOOKBACK_MS;
  let raidHandoff = options.resumeRaid ?? null;
  let raidTracker = createEftRaidLogTracker(raidCutoff);
  let currentRaid: EftLiveRaid | null = null;
  const raidSignals: EftRaidLogSignal[] = [];
  const serverEvidence = createEftRaidServerEvidence();
  if (options.captureServerDetails) {
    const start = options.resumeRaid?.raid.startedAt ?? raidCutoff;
    serverEvidence.setEnabled(true, start - RAID_EVIDENCE_LOOKBACK_MS);
  }
  function resetRaid(cutoff = raidCutoff) {
    if (cutoff !== raidCutoff) raidEvidenceSince = cutoff;
    raidCutoff = cutoff;
    raidTracker = createEftRaidLogTracker(raidCutoff);
    currentRaid = null;
    raidSignals.length = 0;
    serverEvidence.clear();
  }
  function queueRaidSignals(text: string) {
    const signals = readEftRaidLogSignals(text, (signal, message) => {
      if (signal.at >= raidEvidenceSince) serverEvidence.observe(signal, message);
    });
    for (const signal of signals) {
      if (signal.at >= raidEvidenceSince) raidSignals.push(signal);
    }
  }
  function resetSessionState() {
    resetRaid();
    sessionEventKeys.clear();
    fileStates = new Map();
    cachedAccounts = [];
    cachedHasMultiple = false;
    cachedHasUnknownMode = false;
    cachedSelectedAccount = null;
    cachedAccountPreference = undefined;
    hadSessionRead = false;
    pendingRead = false;
    presentedRetiredUnknownMode = false;
  }
  function reset(nextSinceTimestamp?: number | null) {
    activeSessionName = null;
    resetSessionState();
    if (nextSinceTimestamp !== undefined) sinceTimestamp = nextSinceTimestamp;
  }
  async function readIncrementally(path: string, handle: FileSystemFileHandle): Promise<number> {
    const file = await handle.getFile();
    let state = fileStates.get(path);
    if (state?.raidSource && file.size < state.offset) resetRaid(Date.now());
    if (!state || file.size < state.offset) {
      const raidSource = isEftRaidLogFile(path);
      state = {
        offset: 0,
        decoder: new TextDecoder(),
        raidSource,
        parser: createEftLogFileParser(path, undefined, raidSource ? queueRaidSignals : undefined),
      };
      fileStates.set(path, state);
    }
    const initialOffset = state.offset;
    while (state.offset < file.size) {
      const end = Math.min(state.offset + READ_CHUNK_BYTES, file.size);
      const slice = file.slice(state.offset, end);
      const bytes = new Uint8Array(await slice.arrayBuffer());
      const text = state.decoder.decode(bytes, { stream: true });
      if (text) state.parser.push(text);
      state.offset = end;
      pendingRead = true;
    }
    return state.offset - initialOffset;
  }
  function emptyTick(): EftLogLiveTailTickResult {
    return {
      currentRaid: null,
      sessionName: null,
      bytesRead: 0,
      newEvents: [],
      detectedAccountIds: [],
      hasMultipleAccounts: false,
      selectedAccount: null,
      hasUnknownModeEvents: false,
    };
  }
  async function tick(
    root: EftLogDirectoryLike,
    tickOptions: EftLogLiveTailTickOptions = {}
  ): Promise<EftLogLiveTailTickResult> {
    const sessions = await resolveSessions(root);
    const latest = sessions[0];
    if (!latest) {
      raidHandoff = null;
      reset();
      return emptyTick();
    }
    if (raidHandoff) {
      const handoff = raidHandoff;
      raidHandoff = null;
      if (
        latest.name === handoff.sessionName &&
        (!activeSessionName || activeSessionName === latest.name)
      ) {
        activeSessionName = latest.name;
        raidCutoff = handoff.raid.startedAt;
        raidEvidenceSince = raidCutoff - RAID_EVIDENCE_LOOKBACK_MS;
        raidTracker = createEftRaidLogTracker(raidCutoff, handoff.raid);
      }
    }
    if (latest.name === activeSessionName) return readSession(latest, tickOptions);
    return switchSession(sessions, latest, tickOptions);
  }
  async function switchSession(
    sessions: SessionCandidate[],
    latest: SessionCandidate,
    tickOptions: EftLogLiveTailTickOptions
  ) {
    const previousIndex = sessions.findIndex((session) => session.name === activeSessionName);
    const previous = sessions[previousIndex];
    if (previous) {
      const drained = await readSession(previous, tickOptions);
      serverEvidence.clear();
      if (
        drained.newEvents.length ||
        (!tickOptions.preferredAccountId && drained.hasMultipleAccounts)
      )
        return { ...drained, currentRaid: null };
      if (drained.hasUnknownModeEvents && !presentedRetiredUnknownMode) {
        presentedRetiredUnknownMode = true;
        return { ...drained, currentRaid: null };
      }
    }
    const next = sessions[previousIndex - 1] ?? latest;
    resetSessionState();
    activeSessionName = next.name;
    return readSession(next, tickOptions);
  }
  async function readSession(
    session: SessionCandidate,
    tickOptions: EftLogLiveTailTickOptions
  ): Promise<EftLogLiveTailTickResult> {
    const files = await collectSessionFiles(session.handle, session.name, session.depth);
    let bytesRead = 0;
    for (const { path, handle } of files) {
      bytesRead += await readIncrementally(path, handle);
    }
    const preferredAccountId = tickOptions.preferredAccountId ?? null;
    const preferenceChanged = preferredAccountId !== cachedAccountPreference;
    if (!pendingRead && hadSessionRead && !preferenceChanged) {
      return {
        currentRaid,
        sessionName: activeSessionName,
        bytesRead: 0,
        newEvents: [],
        detectedAccountIds: cachedAccounts,
        hasMultipleAccounts: cachedHasMultiple,
        selectedAccount: cachedSelectedAccount,
        hasUnknownModeEvents: cachedHasUnknownMode,
      };
    }
    for (const state of fileStates.values()) {
      if (state.raidSource) queueRaidSignals(state.parser.peekPending());
    }
    currentRaid = raidTracker.update(raidSignals.splice(0));
    serverEvidence.reconcile(raidTracker.serverEvidenceCandidate());
    const result = summarizeSession(bytesRead, preferredAccountId, tickOptions);
    pendingRead = false;
    return result;
  }
  function parseSession(preferredAccountId: string | null, options: EftLogLiveTailTickOptions) {
    const snapshots: EftParsedLogFile[] = [];
    let routingCutoff = Infinity;
    for (const state of fileStates.values()) {
      const snapshot = state.parser.snapshot();
      snapshots.push(snapshot);
      routingCutoff = Math.min(routingCutoff, snapshot.pendingRoutingSince ?? Infinity);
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
    return {
      parsed: parseEftLogsForQuestImport(snapshots, knownTaskIds, {
        account: preferredAccountId ?? undefined,
      }),
      routingCutoff,
    };
  }
  function summarizeSession(
    bytesRead: number,
    preferredAccountId: string | null,
    options: EftLogLiveTailTickOptions
  ): EftLogLiveTailTickResult {
    const { parsed, routingCutoff } = parseSession(preferredAccountId, options);
    const detectedAccountIds = parsed.availableAccounts
      .map((account) => account.id)
      .filter((id) => id !== UNIDENTIFIED_LOG_ACCOUNT);
    // The raw raid event is not scoped to a pinned account when a session contains multiple accounts.
    if (parsed.hasMultipleAccounts) resetRaid(Date.now());
    cachedAccounts = detectedAccountIds;
    cachedHasMultiple = parsed.hasMultipleAccounts;
    cachedSelectedAccount = parsed.selectedAccount;
    cachedAccountPreference = preferredAccountId;
    hadSessionRead = true;
    const routable = parsed.events.filter((event) => !needsCompleteRoute(event, routingCutoff));
    const unseen = latestEftQuestEvents(routable).filter((event) => {
      if (sessionEventKeys.has(event.eventKey) || seenEventKeys.has(event.eventKey)) return false;
      if (sinceTimestamp === null) return true;
      const time = knownQuestEventTime(event);
      return time !== null && time >= sinceTimestamp;
    });
    const needsAccountSelection = needsAccountReview(
      { detectedAccountIds, hasMultipleAccounts: parsed.hasMultipleAccounts },
      preferredAccountId
    );
    if (needsAccountSelection) {
      cachedHasUnknownMode = false;
      return {
        currentRaid: null,
        sessionName: activeSessionName,
        bytesRead,
        newEvents: [],
        detectedAccountIds,
        hasMultipleAccounts: parsed.hasMultipleAccounts,
        selectedAccount: parsed.selectedAccount,
        hasUnknownModeEvents: false,
      };
    }
    const hasUnknownModeEvents = unseen.some((event) => event.mode === 'unknown');
    cachedHasUnknownMode = hasUnknownModeEvents;
    const newEvents = unseen.filter(isEligibleImportEvent);
    for (const event of newEvents) {
      sessionEventKeys.add(event.eventKey);
      retainBoundedKey(seenEventKeys, event.eventKey, maxSeenKeys);
    }
    return {
      currentRaid,
      sessionName: activeSessionName,
      bytesRead,
      newEvents,
      detectedAccountIds,
      hasMultipleAccounts: parsed.hasMultipleAccounts,
      selectedAccount: parsed.selectedAccount,
      hasUnknownModeEvents,
    };
  }
  function acknowledge(eventKeys: readonly string[]) {
    for (const key of eventKeys) {
      sessionEventKeys.add(key);
      retainBoundedKey(seenEventKeys, key, maxSeenKeys);
    }
    pendingRead = true;
  }
  return {
    tick,
    reset,
    resetRaid: () => resetRaid(Date.now()),
    setServerDetailsEnabled: serverEvidence.setEnabled,
    getServerDetails: () => serverEvidence.get(raidTracker.serverMatch()),
    acknowledge,
    getSeenEventKeys: () => [...seenEventKeys],
  };
}
export type EftLogLiveTailer = ReturnType<typeof createEftLogLiveTailer>;
