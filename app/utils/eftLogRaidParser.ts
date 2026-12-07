/** Local game state shared only among tabs of the same tracker account. */
export interface EftLiveRaid {
  location: string;
  raidId: string;
  startedAt: number;
}
type RaidCandidate = Omit<EftLiveRaid, 'startedAt'>;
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
function parseHeader(match: RegExpMatchArray, text: string): EftRaidLogSignal | null {
  const end = match.index! + match[0].length;
  if (end === text.length) return null;
  const isApplication = match[3] === 'application';
  const message = match[4]!;
  if (!(isApplication ? APP_SIGNAL : MATCH_OVER).test(message)) return null;
  const at = Date.parse(match[1]!.replace(' ', 'T') + (match[2] ?? ''));
  if (!Number.isFinite(at)) return null;
  if (isApplication) return parseApplication(message, at);
  const body = text.slice(end).split(/\r?\n(?=\d{4}-\d{2}-\d{2} )/, 1)[0]!;
  return parseMatchOver(at, body);
}
/** Reads completed headers only. Local wall-clock receipts may omit the time-zone offset. */
export function* readEftRaidLogSignals(text: string): Generator<EftRaidLogSignal> {
  for (const match of text.matchAll(new RegExp(HEADER))) {
    const signal = parseHeader(match, text);
    if (signal) yield signal;
  }
}
function signalOrder(signal: EftRaidLogSignal): number {
  return { reset: 0, scene: 1, candidate: 2, start: 3, end: 4 }[signal.kind];
}
export function createEftRaidLogTracker(since: number) {
  let candidate: RaidCandidate | null = null;
  let scene: string | null = null;
  let currentRaid: EftLiveRaid | null = null;
  let latestTime = since;
  const seenAtLatestTime = new Set<string>();
  function start(at: number) {
    const next = candidate ?? (scene ? { location: scene, raidId: `local:${at}` } : null);
    currentRaid = next ? { ...next, startedAt: at } : null;
    candidate = null;
    scene = null;
  }
  function rememberCandidate(raid: RaidCandidate) {
    if (raid.raidId === currentRaid?.raidId) return;
    candidate = raid;
    currentRaid = null;
  }
  function end(raidId: string) {
    if (candidate?.raidId === raidId) {
      candidate = null;
      scene = null;
    }
    if (currentRaid?.raidId === raidId) currentRaid = null;
  }
  function apply(signal: EftRaidLogSignal) {
    switch (signal.kind) {
      case 'scene':
        scene = signal.location;
        return;
      case 'candidate':
        return rememberCandidate(signal.raid);
      case 'start':
        return start(signal.at);
      case 'end':
        return end(signal.raidId);
      case 'reset':
        candidate = null;
        scene = null;
        currentRaid = null;
    }
  }
  function ingest(signal: EftRaidLogSignal) {
    if (signal.at < latestTime) return;
    if (signal.at > latestTime) seenAtLatestTime.clear();
    latestTime = signal.at;
    const key = JSON.stringify(signal);
    if (seenAtLatestTime.has(key)) return;
    seenAtLatestTime.add(key);
    apply(signal);
  }
  return {
    update(signals: EftRaidLogSignal[]) {
      signals.sort((a, b) => a.at - b.at || signalOrder(a) - signalOrder(b));
      for (const signal of signals) ingest(signal);
      return currentRaid;
    },
  };
}
