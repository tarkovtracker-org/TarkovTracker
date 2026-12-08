/** Local game state shared only among tabs of the same tracker account. */
export interface EftLiveRaid {
  location: string;
  raidId: string;
  startedAt: number;
}
type RaidCandidate = Omit<EftLiveRaid, 'startedAt'>;
type CandidateSignal = Extract<EftRaidLogSignal, { kind: 'candidate' }>;
type InspectCandidate = (signal: CandidateSignal, message: string) => void;
export type EftRaidLogSignal =
  | { kind: 'candidate'; at: number; raid: RaidCandidate }
  | { kind: 'scene'; at: number; location: string }
  | { kind: 'start' | 'reset'; at: number }
  | { kind: 'end'; at: number; raidId: string };
const HEADER =
  /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3})(?: ([+-]\d{2}:\d{2}))?\|(?:\d+(?:\.\d+){4}\|)?[^|\r\n]+\|(application|push-notifications|notifications)\|([^\r\n]*)/gm;
const CANDIDATE = /^TRACE-NetworkGameCreate profileStatus:\s/;
const SCENE = /^scene preset path:(maps\/[\w./-]+\.bundle)(?:\s|$)/;
const RESET =
  /^(?:MatchingCancel(?:l?ed)?|MatchingAborted|MatchingFailed|GameAborted|GameStopped|SelectProfile|PrepareSelectedProfileLocally|CompleteSelectedProfile|Session mode:)(?:\b|\s|$)/;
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
function signalOrder(signal: EftRaidLogSignal): number {
  return { reset: 0, scene: 1, candidate: 2, start: 3, end: 4 }[signal.kind];
}
// Keep a short ordered journal so files flushed on different polls can still be reconciled.
const MAX_UNSEALED_RAID_SIGNALS = 128;
export const RAID_EVIDENCE_LOOKBACK_MS = 5 * 60 * 1000;
interface RaidLogState {
  candidate: CandidateSignal | null;
  activeCandidate: CandidateSignal | null;
  scene: string | null;
  current: EftLiveRaid | null;
}
function finishRaidSetup(state: RaidLogState, at: number, since: number) {
  if (at === state.current?.startedAt) return;
  const next =
    state.candidate?.raid ??
    (state.scene ? { location: state.scene, raidId: `local:${at}` } : null);
  state.current = next && at >= since ? { ...next, startedAt: at } : null;
  state.activeCandidate = state.current ? state.candidate : null;
  state.candidate = null;
  state.scene = null;
}
function rememberRaidCandidate(state: RaidLogState, candidate: CandidateSignal) {
  if (candidate.raid.raidId === state.current?.raidId) {
    if (candidate.raid.location === state.current.location) state.activeCandidate = candidate;
    return;
  }
  state.candidate = candidate;
  state.activeCandidate = null;
  state.current = null;
}
function finishRaid(state: RaidLogState, raidId: string) {
  if (state.candidate?.raid.raidId === raidId) {
    state.candidate = null;
    state.scene = null;
  }
  if (state.current?.raidId === raidId) {
    state.activeCandidate = null;
    state.current = null;
  }
}
function applyRaidSignal(state: RaidLogState, signal: EftRaidLogSignal, since: number) {
  switch (signal.kind) {
    case 'scene':
      state.scene = signal.location;
      return;
    case 'candidate':
      return rememberRaidCandidate(state, signal);
    case 'start':
      return finishRaidSetup(state, signal.at, since);
    case 'end':
      return finishRaid(state, signal.raidId);
    case 'reset':
      state.candidate = null;
      state.activeCandidate = null;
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
    activeCandidate: null,
    scene: null,
    current: resumed,
  };
  const pending = new Map<string, EftRaidLogSignal>();
  let sealedAt = (resumed ? since : since - RAID_EVIDENCE_LOOKBACK_MS) - 1;
  let current = resumed;
  let currentCandidate: CandidateSignal | null = null;
  let pendingCandidate: CandidateSignal | null = null;
  function append(signals: EftRaidLogSignal[]) {
    const size = pending.size;
    for (const signal of signals) {
      if (signal.at > sealedAt) pending.set(JSON.stringify(signal), signal);
    }
    return size !== pending.size;
  }
  function sealOverflow(ordered: [string, EftRaidLogSignal][]) {
    const excess = ordered.length - MAX_UNSEALED_RAID_SIGNALS;
    if (excess <= 0) return;
    sealedAt = ordered[excess - 1]![1].at;
    for (const [key, signal] of ordered) {
      if (signal.at > sealedAt) break;
      applyRaidSignal(checkpoint, signal, since);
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
      if (signal.at > sealedAt) applyRaidSignal(replay, signal, since);
    }
    currentCandidate = replay.activeCandidate;
    pendingCandidate = replay.candidate;
    if (!sameRaid(current, replay.current)) current = replay.current;
    return current;
  }
  return {
    update,
    currentCandidate: () => currentCandidate,
    pendingCandidate: () => pendingCandidate,
  };
}
