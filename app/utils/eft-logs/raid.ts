/** Local game state shared only among tabs of the same tracker account. */
export interface EftLiveRaid {
  location: string;
  raidId: string;
  startedAt: number;
}
type RaidCandidate = Omit<EftLiveRaid, 'startedAt'>;
type CandidateSignal = Extract<EftRaidLogSignal, { kind: 'candidate' }>;
type InspectCandidate = (signal: CandidateSignal, message: string) => void;
type EftRaidServerMatch = { candidate: CandidateSignal; recent: boolean };
export type EftRaidLogSignal =
  | { kind: 'candidate'; at: number; raid: RaidCandidate }
  | { kind: 'scene'; at: number; location: string }
  | { kind: 'start' | 'stop' | 'reset'; at: number }
  | { kind: 'end'; at: number; raidId: string };
type RaidReplaySignal = EftRaidLogSignal | { kind: 'resume'; at: number; raid: EftLiveRaid };
const HEADER =
  /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3})(?: ([+-]\d{2}:\d{2}))?\|(?:\d+(?:\.\d+){4}\|)?[^|\r\n]+\|(application|push-notifications|notifications)\|([^\r\n]*)/gm;
const CANDIDATE = /^TRACE-NetworkGameCreate profileStatus:\s/;
const SCENE = /^scene preset path:(maps\/[\w./-]+\.bundle)(?:\s|$)/;
const RESET =
  /^(?:MatchingCancel(?:l?ed)?|MatchingAborted|MatchingFailed|GameAborted|SelectProfile|PrepareSelectedProfileLocally|CompleteSelectedProfile|Session mode:)(?:\b|\s|$)/;
const MATCH_OVER = /^Got notification\s*\|\s*UserMatchOver\s*$/;
const APP_SIGNAL =
  /^(?:scene preset path:|TRACE-NetworkGameCreate profileStatus:|GameStarted|Matching|GameAborted|GameStopped|SelectProfile|PrepareSelectedProfileLocally|CompleteSelectedProfile|Session mode:)/;
export function isEftRaidLogFile(path: string): boolean {
  const name = path.split('/').at(-1) ?? '';
  return /(?:^|[ _-])(?:application|push-notifications|notifications)(?:_\d+)?\.log$/i.test(name);
}
function parseCandidate(message: string, at: number): EftRaidLogSignal | null {
  const location = /\bLocation:\s*([\w-]+)\s*,/.exec(message)?.[1];
  const raidId = /\bshortId:\s*([A-Z0-9]{6})\b/.exec(message)?.[1];
  return location && raidId ? { kind: 'candidate', at, raid: { location, raidId } } : null;
}
function parseApplication(message: string, at: number): EftRaidLogSignal | null {
  const scene = SCENE.exec(message)?.[1];
  if (scene) return { kind: 'scene', at, location: scene };
  if (CANDIDATE.test(message)) return parseCandidate(message, at);
  if (/^GameStarted\b/.test(message)) return { kind: 'start', at };
  if (/^GameStopped\b/.test(message)) return { kind: 'stop', at };
  return RESET.test(message) ? { kind: 'reset', at } : null;
}
function parseMatchOver(at: number, body: string): EftRaidLogSignal | null {
  try {
    const raidId: unknown = JSON.parse(body)?.shortId;
    if (typeof raidId === 'string' && /^[A-Z0-9]{6}$/.test(raidId))
      return { kind: 'end', at, raidId };
  } catch {
    // A notification may still be arriving across write chunks.
  }
  return null;
}
function parseInspectedApplication(
  message: string,
  at: number,
  inspectCandidate?: InspectCandidate
) {
  const signal = parseApplication(message, at);
  if (signal?.kind === 'candidate') inspectCandidate?.(signal, message);
  return signal;
}
function parseHeader(
  match: RegExpMatchArray,
  text: string,
  inspectCandidate?: InspectCandidate
): EftRaidLogSignal | null {
  const end = match.index! + match[0].length;
  if (end === text.length) return null;
  const isApplication = match[3] === 'application';
  const message = match[4]!;
  if (!(isApplication ? APP_SIGNAL : MATCH_OVER).test(message)) return null;
  const at = Date.parse(match[1]!.replace(' ', 'T') + (match[2] ?? ''));
  if (!Number.isFinite(at)) return null;
  if (isApplication) return parseInspectedApplication(message, at, inspectCandidate);
  const body = text.slice(end).split(/\r?\n(?=\d{4}-\d{2}-\d{2} )/, 1)[0]!;
  return parseMatchOver(at, body);
}
/** Reads completed headers only. Local wall-clock receipts may omit the time-zone offset. */
export function* readEftRaidLogSignals(
  text: string,
  inspectCandidate?: InspectCandidate
): Generator<EftRaidLogSignal> {
  for (const match of text.matchAll(new RegExp(HEADER))) {
    const signal = parseHeader(match, text, inspectCandidate);
    if (signal) yield signal;
  }
}
function signalOrder(signal: RaidReplaySignal): number {
  return { reset: 0, scene: 1, candidate: 2, start: 3, resume: 4, end: 5, stop: 5 }[signal.kind];
}
// Keep a short ordered journal so files flushed on different polls can still be reconciled.
const MAX_UNSEALED_RAID_SIGNALS = 128;
export const RAID_EVIDENCE_LOOKBACK_MS = 5 * 60 * 1000;
interface RaidLogState {
  candidate: CandidateSignal | null;
  serverMatch: EftRaidServerMatch | null;
  scene: string | null;
  current: EftLiveRaid | null;
}
function finishRaidSetup(state: RaidLogState, at: number) {
  if (at === state.current?.startedAt) return;
  const next =
    state.candidate?.raid ??
    (state.scene ? { location: state.scene, raidId: `local:${at}` } : null);
  state.current = next ? { ...next, startedAt: at } : null;
  state.serverMatch = state.candidate ? { candidate: state.candidate, recent: false } : null;
  state.candidate = null;
  state.scene = null;
}
function rememberRaidCandidate(state: RaidLogState, candidate: CandidateSignal) {
  if (candidate.raid.raidId === state.current?.raidId) {
    if (candidate.raid.location === state.current.location)
      state.serverMatch = { candidate, recent: false };
    return;
  }
  state.candidate = candidate;
  state.serverMatch = null;
  state.current = null;
}
function finishRaid(state: RaidLogState, raidId: string) {
  if (state.candidate?.raid.raidId === raidId) {
    state.candidate = null;
    state.scene = null;
  }
  if (state.current?.raidId === raidId) stopCurrentRaid(state);
}
function stopCurrentRaid(state: RaidLogState) {
  if (state.serverMatch) state.serverMatch = { ...state.serverMatch, recent: true };
  state.current = null;
}
function restoreRaid(state: RaidLogState, raid: EftLiveRaid) {
  const match = state.serverMatch;
  const candidate = state.candidate ?? (match?.recent === false ? match.candidate : undefined);
  state.serverMatch =
    candidate?.raid.raidId === raid.raidId && candidate.raid.location === raid.location
      ? { candidate, recent: false }
      : null;
  state.current = raid;
  state.candidate = null;
  state.scene = null;
}
function applyRaidSignal(state: RaidLogState, signal: RaidReplaySignal) {
  switch (signal.kind) {
    case 'scene':
      state.scene = signal.location;
      return;
    case 'candidate':
      return rememberRaidCandidate(state, signal);
    case 'start':
      return finishRaidSetup(state, signal.at);
    case 'resume':
      return restoreRaid(state, signal.raid);
    case 'stop':
      state.candidate = null;
      state.scene = null;
      return stopCurrentRaid(state);
    case 'end':
      return finishRaid(state, signal.raidId);
    case 'reset':
      state.candidate = null;
      state.serverMatch = null;
      state.scene = null;
      state.current = null;
  }
}
function sameRaid(a: EftLiveRaid | null, b: EftLiveRaid | null) {
  return a?.startedAt === b?.startedAt && a?.raidId === b?.raidId && a?.location === b?.location;
}
export function createEftRaidLogTracker(since: number, resumed: EftLiveRaid | null = null) {
  const checkpoint: RaidLogState = {
    candidate: null,
    serverMatch: null,
    scene: null,
    current: null,
  };
  const pending = new Map<string, RaidReplaySignal>();
  // The accepted handoff's identity is authoritative. Earlier local receipts can supply
  // matching server evidence, but cannot change the map or cross the handoff boundary.
  if (resumed) pending.set('resume', { kind: 'resume', at: since, raid: resumed });
  let sealedAt = since - RAID_EVIDENCE_LOOKBACK_MS - 1;
  let current = resumed;
  let serverMatch: EftRaidServerMatch | null = null;
  let pendingCandidate: CandidateSignal | null = null;
  function append(signals: EftRaidLogSignal[]) {
    const size = pending.size;
    for (const signal of signals) {
      if (signal.at > sealedAt) pending.set(JSON.stringify(signal), signal);
    }
    return size !== pending.size;
  }
  function sealOverflow(ordered: [string, RaidReplaySignal][]) {
    const excess = ordered.length - MAX_UNSEALED_RAID_SIGNALS;
    if (excess <= 0) return;
    sealedAt = ordered[excess - 1]![1].at;
    for (const [key, signal] of ordered) {
      if (signal.at > sealedAt) break;
      applyRaidSignal(checkpoint, signal);
      pending.delete(key);
    }
  }
  function update(signals: EftRaidLogSignal[]) {
    if (!append(signals)) return current;
    const ordered = [...pending.entries()].sort(
      ([, a], [, b]) => a.at - b.at || signalOrder(a) - signalOrder(b)
    );
    sealOverflow(ordered);
    const replay = { ...checkpoint };
    for (const [, signal] of ordered) {
      if (signal.at > sealedAt) applyRaidSignal(replay, signal);
    }
    serverMatch = replay.serverMatch;
    pendingCandidate = replay.candidate;
    const live = replay.current && replay.current.startedAt >= since ? replay.current : null;
    if (!sameRaid(current, live)) current = live;
    return current;
  }
  return {
    update,
    serverMatch: () => serverMatch,
    serverEvidenceCandidate: () => serverMatch?.candidate ?? pendingCandidate,
  };
}
interface RaidCandidateIdentity {
  at: number;
  raid: { raidId: string; location: string };
}
interface EftRaidServerEndpoint {
  ip: string;
  port: number;
}
export interface EftRaidServerDetails extends EftRaidServerEndpoint {
  recent: boolean;
}
export function parseRaidIpv4(ip: string): number | null {
  const chunks = ip.split('.');
  if (chunks.length !== 4) return null;
  let result = 0;
  for (const chunk of chunks) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(chunk) || Number(chunk) > 255) return null;
    result = result * 256 + Number(chunk);
  }
  return result;
}
function isOnlineCandidate(message: string) {
  return /\bRaidMode:\s*Online\s*(?:,|$)/i.test(message);
}
function readPort(message: string) {
  const port = Number(/\bPort:\s*(\d{1,5})\s*(?:,|$)/i.exec(message)?.[1]);
  return port > 0 && port <= 65535 ? port : null;
}
function readIpv4(message: string) {
  const ip = /\bIp:\s*(\d{1,3}(?:\.\d{1,3}){3})\s*(?:,|$)/i.exec(message)?.[1];
  if (!ip || /^(?:0|127)\./.test(ip)) return null;
  const ipv4 = parseRaidIpv4(ip);
  return ipv4 !== null && ipv4 < 224 * 2 ** 24 ? ip : null;
}
function readEndpoint(message: string): EftRaidServerEndpoint | null {
  if (!isOnlineCandidate(message)) return null;
  const ip = readIpv4(message);
  const port = readPort(message);
  return ip && port ? { ip, port } : null;
}
function candidateKey(candidate: RaidCandidateIdentity | null): string | null {
  if (!candidate) return null;
  return `${candidate.at}:${candidate.raid.raidId}:${candidate.raid.location}`;
}
/** A single tab-local candidate, kept separate from shared raid state and the signal journal. */
export function createEftRaidServerEvidence() {
  let since: number | null = null;
  let record: { key: string; at: number; details: EftRaidServerDetails | null } | null = null;
  function clear() {
    record = null;
  }
  function setEnabled(enabled: boolean, cutoff = Date.now()) {
    if (enabled === (since !== null)) return;
    since = enabled ? cutoff : null;
    clear();
  }
  function observe(signal: RaidCandidateIdentity, message: string) {
    if (since === null || signal.at < since || (record && signal.at < record.at)) return;
    const key = candidateKey(signal)!;
    if (record?.key === key) return;
    const endpoint = readEndpoint(message);
    record = { key, at: signal.at, details: endpoint ? { ...endpoint, recent: false } : null };
  }
  function reconcile(candidate: RaidCandidateIdentity | null) {
    if (record?.key !== candidateKey(candidate)) clear();
  }
  function get(match: { candidate: RaidCandidateIdentity; recent: boolean } | null) {
    if (!match || !record?.details || record.key !== candidateKey(match.candidate)) return null;
    if (record.details.recent !== match.recent)
      record.details = { ...record.details, recent: match.recent };
    return record.details;
  }
  return { observe, clear, reconcile, setEnabled, get };
}
