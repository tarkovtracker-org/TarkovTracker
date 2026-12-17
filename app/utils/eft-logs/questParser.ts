import { ACTIVE_SEASON, GAME_MODES, type GameMode } from '@/utils/constants';
import type { EftLogImportBudget } from '@/utils/eft-logs/sources';
const CHAT_MESSAGE_MARKER = 'Got notification | ChatMessageReceived';
const BACKEND_URL_PATTERN =
  /(?:https?|wss?):\/\/([A-Za-z0-9._-]+\.escapefromtarkov\.com)(\/[A-Za-z0-9_./-]*)?/g;
const LOG_LINE_TIMESTAMP_PATTERN =
  /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}(?: [+-]\d{2}:\d{2})?)/;
const RECORD_PATTERN =
  /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}(?: [+-]\d{2}:\d{2})?\|([^\r\n]*)/gm;
const SESSION_VERSION_PATTERN = /(?:^|[_\s-])(\d+\.\d+\.\d+\.\d+\.\d+)(?=$|[_\s-])/;
const ACCOUNT_SIGNAL_PATTERN =
  /\b(?:SelectProfile|PrepareSelectedProfileLocally|CompleteSelectedProfile)\b|\bAccountId:\s*(\d+)|[\r\n]/g;
const UNKNOWN_MODE = 'unknown' as const;
export const UNKNOWN_LOG_VERSION = 'unknown';
export const UNIDENTIFIED_LOG_ACCOUNT = 'unidentified';
export type EftQuestEventMode = GameMode | typeof UNKNOWN_MODE;
export interface EftLogInputFile {
  name: string;
  text: string;
}
export interface EftQuestEvent {
  eventKey: string;
  questId: string;
  timestamp: string | null;
  occurredAt?: number;
}
export interface EftLogTextParseResult {
  chatMessageCount: number;
  completionEventCount: number;
  startedEventCount: number;
  completionEvents: EftQuestEvent[];
  startedEvents: EftQuestEvent[];
  failedEvents: EftQuestEvent[];
  failedEventCount: number;
  parseErrorCount: number;
}
export type EftQuestEventStatus = 'started' | 'completed' | 'failed';
export interface EftQuestImportEvent extends EftQuestEvent {
  mode: EftQuestEventMode;
  status: EftQuestEventStatus;
  matchedModes?: GameMode[];
}
export interface EftQuestImportPreview {
  events: EftQuestImportEvent[];
  failedEventCount: number;
  dedupedFailedEventCount: number;
  matchedFailedTaskIds: string[];
  matchedFailedTaskIdsByMode: Record<EftQuestEventMode, string[]>;
  unmatchedFailedQuestIds: string[];
  parseErrorCount: number;
  skippedSeasonalEventCount: number;
  chatMessageCount: number;
  completionEventCount: number;
  startedEventCount: number;
  dedupedCompletionEventCount: number;
  dedupedStartedEventCount: number;
  filesParsed: number;
  matchedTaskIds: string[];
  matchedTaskIdsByMode: Record<EftQuestEventMode, string[]>;
  matchedStartedTaskIds: string[];
  matchedStartedTaskIdsByMode: Record<EftQuestEventMode, string[]>;
  questIds: string[];
  startedQuestIds: string[];
  unmatchedQuestIds: string[];
  unmatchedStartedQuestIds: string[];
  availableVersions: string[];
  includedVersions: string[];
  versionSessionCounts: Record<string, number>;
  availableAccounts: EftLogAccountSummary[];
  hasMultipleAccounts: boolean;
  selectedAccount: string | null;
}
export interface EftLogAccountSummary {
  id: string;
  sessionCount: number;
  lastSeen: number | null;
  /** Known game modes observed while this account was logged in, in canonical mode order. */
  modes: GameMode[];
}
export interface ParseEftLogsForQuestImportOptions {
  includedVersions?: Iterable<string> | null;
  account?: string | null;
  taskIdsByMode?: Partial<Record<GameMode, Iterable<string>>>;
  /** Narrow caller-owned allowlist for explicit completion evidence only; never supplies task metadata. */
  completedTaskIdsByMode?: Partial<Record<GameMode, Iterable<string>>>;
}
interface ChatMessagePayload {
  eventId?: unknown;
  message: {
    _id?: unknown;
    dt?: unknown;
    templateId?: unknown;
    type?: unknown;
  };
}
type QuestEventBucket = 'startedEvents' | 'failedEvents' | 'completionEvents';
/** Quest notification message types and the result list that collects each of them. */
const QUEST_EVENT_BUCKETS = new Map<unknown, QuestEventBucket>([
  [10, 'startedEvents'],
  [11, 'failedEvents'],
  [12, 'completionEvents'],
]);
interface ChatRecord {
  timestamp: string;
  payload: ChatMessagePayload | null;
}
interface BucketedQuestEvent {
  bucket: QuestEventBucket;
  event: EftQuestEvent;
}
interface VersionSortKey {
  group: number;
  parts: number[];
}
interface JsonBlock {
  end: number;
  text: string;
}
interface BackendModeSignal {
  mode: EftQuestEventMode;
  timestamp: number;
}
export interface EftParsedLogFile {
  name: string;
  version: string;
  timeline: BackendModeSignal[];
  legacy: BackendModeSignal[];
  accounts: AccountSignal[];
  notifications: EftLogTextParseResult | null;
}
interface AccountSignal {
  accountId: string;
  timestamp: number;
}
interface BackendModeSignals {
  timeline: BackendModeSignal[];
}
interface LogRecord {
  timestamp: string;
  channel: string;
  message: string;
  body: string;
}
/** Yields timestamp-delimited records without allowing malformed JSON to consume the next record. */
function* readLogRecords(text: string): Generator<LogRecord> {
  const matches = text.matchAll(new RegExp(RECORD_PATTERN));
  let previous: RegExpExecArray | undefined;
  for (const match of matches) {
    if (previous) yield toLogRecord(text, previous, match.index);
    previous = match;
  }
  if (previous) yield toLogRecord(text, previous, text.length);
}
/** Decodes versioned and legacy pipe-delimited headers while preserving message delimiters. */
function toLogRecord(text: string, match: RegExpExecArray, end: number): LogRecord {
  const fields = match[1]!.split('|');
  const headerChannelIndex = /^\d+(?:\.\d+){4}$/.test(fields[0] ?? '') ? 2 : 1;
  const channelIndex = mirroredChannelIndex(fields, headerChannelIndex);
  return {
    timestamp: extractLogLineTimestamp(match[0])!,
    channel: (fields[channelIndex] ?? '').toLowerCase(),
    message: fields.slice(channelIndex + 1).join('|'),
    body: text.slice(match.index + match[0].length, end).trim(),
  };
}
/** Unwraps only explicitly source-prefixed output mirrors, never generic output chatter. */
function mirroredChannelIndex(fields: string[], index: number): number {
  const sources = ['application', 'backend', 'notifications', 'push-notifications'];
  return fields[index]?.toLowerCase() === 'output' &&
    sources.includes(fields[index + 1]?.toLowerCase() ?? '')
    ? index + 1
    : index;
}
/** Parses log timestamps as UTC when no explicit offset is present; invalid values return null. */
export function eftLogTimestampMillis(timestamp: string | null): number | null {
  if (!timestamp) return null;
  const normalized = timestamp.replace(' ', 'T').replace(/ ([+-])/, '$1');
  const millis = Date.parse(/[+-]\d{2}:\d{2}$/.test(normalized) ? normalized : `${normalized}Z`);
  return Number.isFinite(millis) ? millis : null;
}
/** Checks the original event time against the active season, including its start but excluding its end. */
export function isCurrentSeasonLogEvent(event: EftQuestEvent): boolean {
  const time = event.occurredAt ?? eftLogTimestampMillis(event.timestamp);
  return (
    time !== null &&
    time >= Date.parse(ACTIVE_SEASON.startsOn) &&
    time < Date.parse(ACTIVE_SEASON.endsAt)
  );
}
/** Rejects arrays and null when validating notification payload objects. */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
/** Returns the nesting change for a brace outside JSON strings. */
function jsonDepthChange(char: string | undefined): number {
  if (char === '{') return 1;
  return char === '}' ? -1 : 0;
}
/** Returns the index after the string opened at `quoteIndex`, or the text length when unterminated. */
function skipJsonString(text: string, quoteIndex: number): number {
  for (let index = quoteIndex + 1; index < text.length; index++) {
    if (text[index] === '\\') index++;
    else if (text[index] === '"') return index + 1;
  }
  return text.length;
}
/** Advances one character, or past a whole string so quoted braces never change the depth. */
function nextJsonScanIndex(text: string, index: number): number {
  return text[index] === '"' ? skipJsonString(text, index) : index + 1;
}
/** Finds a balanced JSON object while respecting quoted braces and escape sequences. */
function readJsonBlock(text: string, start: number): JsonBlock | null {
  let depth = 0;
  for (let index = start; index < text.length; index = nextJsonScanIndex(text, index)) {
    depth += jsonDepthChange(text[index]);
    if (depth === 0 && text[index] === '}') {
      return { end: index + 1, text: text.slice(start, index + 1) };
    }
  }
  return null;
}
/** Accepts only a 24-character quest ID from the first token of a string notification template. */
function extractQuestId(templateId: unknown): string | null {
  if (typeof templateId !== 'string') return null;
  const questId = templateId.trim().split(/\s+/)[0];
  return questId && /^[a-f\d]{24}$/i.test(questId) ? questId : null;
}
/** Returns a trimmed string field, or an empty string for any other value. */
function trimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}
/** Reads a notification send time in seconds when it is a positive finite number. */
function positiveSendTime(dt: unknown): number | null {
  return typeof dt === 'number' && Number.isFinite(dt) && dt > 0 ? dt : null;
}
/** Uses the server event ID, or stable message fields, to identify replayed notifications. */
function buildEventKey(payload: ChatMessagePayload, questId: string, timestamp: string): string {
  const eventId = trimmedString(payload.eventId);
  if (eventId) return `event:${eventId}`;
  const messageId = trimmedString(payload.message._id);
  if (messageId) return `message:${messageId}:${questId}`;
  return `fallback:${positiveSendTime(payload.message.dt) ?? timestamp}:${questId}`;
}
/** Validates the object envelope before interpreting quest notification fields. */
function toChatMessagePayload(value: unknown): ChatMessagePayload | null {
  if (!isPlainObject(value)) return null;
  if (!isPlainObject(value.message)) return null;
  return value as unknown as ChatMessagePayload;
}
/** Recognizes an actual log session directory rather than a standalone filename. */
function isSessionDirectory(directory: string, slashIndex: number): boolean {
  return slashIndex >= 0 && /(?:^|\/)log_/.test(directory);
}
/** Groups related files by session directory or the timestamp/build prefix of individual filenames. */
export function eftLogSessionKey(fileName: string): string {
  const normalized = fileName.replaceAll('\\', '/').toLowerCase();
  const slashIndex = normalized.lastIndexOf('/');
  const directory = normalized.slice(0, slashIndex);
  if (isSessionDirectory(directory, slashIndex)) return directory;
  // Preserve sessions when files are selected individually instead of as a directory.
  const prefix = /^(\d{4}\.\d{2}\.\d{2}_\d{1,2}-\d{2}-\d{2}_\d+(?:\.\d+){4})(?=[ _-])/.exec(
    normalized.slice(slashIndex + 1)
  );
  if (prefix) return `${normalized.slice(0, slashIndex + 1)}log_${prefix[1]}`;
  return slashIndex === -1 ? '__root__' : directory;
}
/** Extracts the receipt timestamp from a record header without its channel or payload. */
function extractLogLineTimestamp(text: string): string | null {
  const match = LOG_LINE_TIMESTAMP_PATTERN.exec(text);
  if (!match) return null;
  return match[1] ?? null;
}
/** Reads a five-part EFT build version from a session path or filename. */
function extractSessionVersion(value: string): string | null {
  const normalized = value.replaceAll('\\', '/').toLowerCase();
  const match = SESSION_VERSION_PATTERN.exec(normalized);
  if (!match) return null;
  const version = match[1]?.trim();
  if (!version) return null;
  return version;
}
/** Converts version components to nonnegative integers for numeric ordering. */
function parseVersionParts(value: string): number[] | null {
  const parts = value.split('.');
  if (parts.length < 2) return null;
  const parsed = parts.map((part) => Number.parseInt(part, 10));
  if (parsed.some((part) => Number.isNaN(part) || part < 0)) return null;
  return parsed;
}
/** Groups numeric builds first, then other labels, then the unknown version. */
function versionSortKey(version: string): VersionSortKey {
  if (version === UNKNOWN_LOG_VERSION) return { group: 2, parts: [] };
  const parts = parseVersionParts(version);
  return parts ? { group: 0, parts } : { group: 1, parts: [] };
}
/** Reads one build component, treating missing trailing components as zero. */
function versionPart(parts: number[], index: number): number {
  return parts[index] ?? 0;
}
/** Compares build components newest first; returns 0 when every component matches. */
function compareVersionParts(left: number[], right: number[]): number {
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index++) {
    const leftPart = versionPart(left, index);
    const rightPart = versionPart(right, index);
    if (leftPart !== rightPart) return rightPart - leftPart;
  }
  return 0;
}
/** Orders newer builds first and leaves unknown builds after known versions. */
function compareVersionKeys(left: string, right: string): number {
  if (left === right) return 0;
  const leftKey = versionSortKey(left);
  const rightKey = versionSortKey(right);
  return (
    leftKey.group - rightKey.group ||
    compareVersionParts(leftKey.parts, rightKey.parts) ||
    left.localeCompare(right)
  );
}
/** Returns distinct build identifiers in the preview selection order. */
function sortVersionKeys(versions: Iterable<string>): string[] {
  return Array.from(new Set(versions)).sort(compareVersionKeys);
}
/** Excludes shared backend requests that do not identify the active character mode. */
function isSharedProdModePath(path: string): boolean {
  if (path.startsWith('/client/game/mode')) return true;
  if (path.startsWith('/client/menu/locale')) return true;
  return false;
}
/** Reads explicit mode declarations only from application and output channels. */
function declaredRecordMode(record: LogRecord): GameMode | undefined {
  if (!['application', 'output'].includes(record.channel)) return undefined;
  const declared = /(?:^|\s)Session mode:\s*(Regular|Pve|PvpSeason)\b/i.exec(record.message);
  const modes: Record<string, GameMode> = {
    regular: GAME_MODES.PVP,
    pve: GAME_MODES.PVE,
    pvpseason: GAME_MODES.SEASONAL,
  };
  return modes[declared?.[1]?.toLowerCase() ?? ''];
}
/** Maps known gateway and notification hosts to persistent or Seasonal progress modes. */
function gatewayMode(host: string): GameMode | undefined {
  if (/^(gw|wsn)-pvp[-_]season(?:[-.]|$)/.test(host)) return GAME_MODES.SEASONAL;
  if (/^(gw|wsn)-pve(?:[-.]|$)/.test(host)) return GAME_MODES.PVE;
  if (/^(gw|wsn)-pvp(?:[-.]|$)/.test(host)) return GAME_MODES.PVP;
  return undefined;
}
/** Accepts outgoing backend requests and notification connection records as URL evidence. */
function isModeSignalRecord(record: LogRecord): boolean {
  if (record.channel === 'backend') return record.message.includes('---> Request');
  return (
    ['notifications', 'push-notifications'].includes(record.channel) &&
    !record.message.trimStart().startsWith('Got notification |')
  );
}
/** Allows legacy production hosts only when their request path is mode-specific. */
function isLegacyModeUrl(host: string, path: string): boolean {
  return host.startsWith('prod-') && !isSharedProdModePath(path);
}
/** Separates explicit gateway evidence from the lower-priority legacy PvP fallback. */
function collectUrlModeSignal(
  match: RegExpExecArray,
  timestamp: number,
  timeline: BackendModeSignal[],
  legacy: BackendModeSignal[],
  budget?: EftLogImportBudget
): void {
  const host = match[1]!.toLowerCase();
  const path = (match[2] ?? '').toLowerCase();
  const mode = gatewayMode(host);
  if (mode) {
    budget?.retain(0);
    timeline.push({ mode, timestamp: timestamp });
  } else if (isLegacyModeUrl(host, path)) {
    budget?.retain(0);
    legacy.push({ mode: GAME_MODES.PVP, timestamp: timestamp });
  }
}
/** Adds a recognized session declaration at its receipt timestamp. */
function collectDeclaredModeSignal(
  record: LogRecord,
  timeline: BackendModeSignal[],
  timestamp: number,
  budget?: EftLogImportBudget
): void {
  const declared = declaredRecordMode(record);
  if (declared) {
    budget?.retain(0);
    timeline.push({ mode: declared, timestamp });
  }
}
/** Scan each token once: repeated profile markers must not retry the remaining record. */
function profileAccountId(message: string): string | undefined {
  let selectedProfile = false;
  for (const match of message.matchAll(ACCOUNT_SIGNAL_PATTERN)) {
    if (match[1]) {
      if (selectedProfile) return match[1];
      continue;
    }
    selectedProfile = !/[\r\n]/.test(match[0]);
  }
  return undefined;
}
/** Reads the numeric account ID from profile-selection records; profile IDs differ per mode. */
function collectAccountSignal(
  record: LogRecord,
  timestamp: number,
  accounts: AccountSignal[],
  budget?: EftLogImportBudget
): void {
  if (!['application', 'output'].includes(record.channel)) return;
  const accountId = profileAccountId(record.message);
  if (!accountId) return;
  budget?.retain(accountId.length);
  accounts.push({ accountId: copyEvidenceString(accountId), timestamp });
}
/** Rejects invalid timestamps before collecting declarations and eligible connection URLs. */
function collectRecordModeSignals(
  record: LogRecord,
  source: Pick<EftParsedLogFile, 'timeline' | 'legacy' | 'accounts'>,
  budget?: EftLogImportBudget
): void {
  const { timeline, legacy, accounts } = source;
  const timestamp = eftLogTimestampMillis(record.timestamp);
  if (timestamp === null) return;
  collectAccountSignal(record, timestamp, accounts, budget);
  collectDeclaredModeSignal(record, timeline, timestamp, budget);
  // Delayed responses and URLs inside JSON chat text are not mode switches.
  if (!isModeSignalRecord(record)) return;
  for (const match of record.message.matchAll(new RegExp(BACKEND_URL_PATTERN))) {
    collectUrlModeSignal(match, timestamp, timeline, legacy, budget);
  }
}
/** Builds a session timeline, enabling legacy fallback only without explicit PvP or Seasonal evidence. */
function collectBackendModeSignals(files: EftParsedLogFile[]): BackendModeSignals {
  const timeline = files.flatMap((file) => file.timeline);
  const legacy = files.flatMap((file) => file.legacy);
  // Legacy prod hosts remain useful alongside PvE, but must not override explicit PvP/Season signals.
  if (
    !timeline.some(
      (signal) => signal.mode === GAME_MODES.PVP || signal.mode === GAME_MODES.SEASONAL
    )
  )
    for (const signal of legacy) timeline.push(signal);
  return { timeline: combineModeSignals(timeline) };
}
/** Keeps agreement at one instant and marks conflicting simultaneous modes as unknown. */
function reconcileModeSignal(prior: EftQuestEventMode, mode: EftQuestEventMode): EftQuestEventMode {
  return prior === mode ? mode : UNKNOWN_MODE;
}
/** Sorts signals and combines simultaneous evidence before binary-search routing. */
function combineModeSignals(timeline: BackendModeSignal[]): BackendModeSignal[] {
  timeline.sort((left, right) => left.timestamp - right.timestamp);
  const combined: BackendModeSignal[] = [];
  for (const signal of timeline) {
    const prior = combined.at(-1);
    if (prior?.timestamp === signal.timestamp) {
      prior.mode = reconcileModeSignal(prior.mode, signal.mode);
    } else combined.push({ ...signal });
  }
  return combined;
}
/** Releases redundant mode evidence after every file belonging to this session has been read. */
export function compactEftLogSessionModeEvidence(
  files: EftParsedLogFile[],
  budget: EftLogImportBudget
): void {
  const owner = files.find((file) => file.timeline.length || file.legacy.length);
  if (!owner) return;
  const { timeline } = collectBackendModeSignals(files);
  const transitions = timeline.filter((signal, index) => signal.mode !== timeline[index - 1]?.mode);
  for (const file of files) {
    budget.releaseEvidence(file.timeline.length + file.legacy.length);
    file.timeline = [];
    file.legacy = [];
  }
  budget.charge('evidenceCount', transitions.length);
  owner.timeline = transitions;
}
/** Uses the latest preceding valid signal; future signals never identify an earlier event. */
function resolveEventModeFromTimeline(
  timestamp: string | null,
  timeline: BackendModeSignal[]
): EftQuestEventMode {
  const time = eftLogTimestampMillis(timestamp);
  if (time === null) return UNKNOWN_MODE;
  return resolveModeAtTime(time, timeline);
}
/** Binary-searches the latest signal at or before a numeric time. */
function resolveModeAtTime(time: number, timeline: BackendModeSignal[]): EftQuestEventMode {
  let low = 0;
  let high = timeline.length - 1;
  let resolved: EftQuestEventMode = UNKNOWN_MODE;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const signal = timeline[mid]!;
    if (signal.timestamp <= time) {
      resolved = signal.mode;
      low = mid + 1;
    } else high = mid - 1;
  }
  return resolved;
}
/** Copies retained substrings so a short identifier cannot pin an entire decoded batch/JSON string.
 * JSON roundtripping preserves UTF-16 identity, including lone surrogates in event IDs.
 */
function copyEvidenceString(value: string): string {
  return JSON.parse(JSON.stringify(value)) as string;
}
/** Recognizes chat notifications on notification channels, with the payload inline or on later lines. */
function isChatMessageRecord(record: LogRecord): boolean {
  if (!['notifications', 'push-notifications'].includes(record.channel)) return false;
  return (
    record.message.trim() === CHAT_MESSAGE_MARKER ||
    record.message.startsWith(`${CHAT_MESSAGE_MARKER} {`)
  );
}
/** Reads the payload after the chat marker; null means a missing, unbalanced, or invalid object. */
function readChatMessagePayload(record: LogRecord): ChatMessagePayload | null {
  const json = (record.message.slice(CHAT_MESSAGE_MARKER.length) + record.body).trim();
  const block = json.startsWith('{') ? readJsonBlock(json, 0) : null;
  if (!block) return null;
  try {
    return toChatMessagePayload(JSON.parse(block.text));
  } catch {
    return null;
  }
}
/** Yields every chat notification record with its payload, which is null when malformed. */
function* readChatRecords(text: string): Generator<ChatRecord> {
  for (const record of readLogRecords(text)) {
    if (isChatMessageRecord(record)) {
      yield { timestamp: record.timestamp, payload: readChatMessagePayload(record) };
    }
  }
}
/** Keeps the original send time in milliseconds only when the notification carries one. */
function occurredAtField(dt: unknown): Pick<EftQuestEvent, 'occurredAt'> {
  const seconds = positiveSendTime(dt);
  return seconds === null ? {} : { occurredAt: seconds * 1000 };
}
/** Builds the retained event for a quest notification and charges its evidence to the budget. */
function readQuestEvent(
  payload: ChatMessagePayload,
  timestamp: string,
  budget?: EftLogImportBudget
): BucketedQuestEvent | null {
  const questId = extractQuestId(payload.message.templateId);
  const bucket = QUEST_EVENT_BUCKETS.get(payload.message.type);
  if (!questId || !bucket) return null;
  const eventKey = buildEventKey(payload, questId, timestamp);
  budget?.retain(eventKey.length + questId.length + timestamp.length);
  return {
    bucket,
    event: {
      eventKey: copyEvidenceString(eventKey),
      questId: copyEvidenceString(questId),
      timestamp: copyEvidenceString(timestamp),
      ...occurredAtField(payload.message.dt),
    },
  };
}
/** Extracts quest starts, failures, and completions and counts malformed notification payloads. */
export function parseEftNotificationLogText(
  text: string,
  budget?: EftLogImportBudget
): EftLogTextParseResult {
  const events: Record<QuestEventBucket, EftQuestEvent[]> = {
    completionEvents: [],
    startedEvents: [],
    failedEvents: [],
  };
  let chatMessageCount = 0;
  let parseErrorCount = 0;
  for (const { timestamp, payload } of readChatRecords(text)) {
    if (!payload) {
      parseErrorCount++;
      continue;
    }
    chatMessageCount++;
    const quest = readQuestEvent(payload, timestamp, budget);
    if (quest) events[quest.bucket].push(quest.event);
  }
  return {
    chatMessageCount,
    completionEventCount: events.completionEvents.length,
    startedEventCount: events.startedEvents.length,
    failedEventCount: events.failedEvents.length,
    completionEvents: events.completionEvents,
    startedEvents: events.startedEvents,
    failedEvents: events.failedEvents,
    parseErrorCount,
  };
}
/** Combines parsed notification evidence without retaining source text. */
function appendNotificationResult(
  target: EftLogTextParseResult,
  source: EftLogTextParseResult
): void {
  const counts = [
    'chatMessageCount',
    'completionEventCount',
    'startedEventCount',
    'failedEventCount',
    'parseErrorCount',
  ] as const;
  for (const key of counts) target[key] += source[key];
  const buckets = ['completionEvents', 'startedEvents', 'failedEvents'] as const;
  for (const key of buckets) {
    for (const event of source[key]) target[key].push(event);
  }
}
/** Uses the first versioned record header when the path did not identify a build. */
function updateSourceVersion(
  source: EftParsedLogFile,
  text: string,
  budget?: EftLogImportBudget
): void {
  if (source.version !== UNKNOWN_LOG_VERSION) return;
  const version = /^\d{4}-[^\r\n|]+\|(\d+(?:\.\d+){4})\|/m.exec(text)?.[1];
  if (!version) return;
  budget?.charge('evidenceChars', version.length);
  source.version = copyEvidenceString(version);
}
function pendingRoutingTime(path: string, tail: string): number | null {
  if (!tail || !matchesChannel(path, '(?:application|output|backend)')) return null;
  const [record] = readLogRecords(tail);
  return eftLogTimestampMillis(record?.timestamp ?? null);
}
/** Adds only quest notifications and mode signals from a batch of complete records. */
function appendLogText(source: EftParsedLogFile, text: string, budget?: EftLogImportBudget): void {
  updateSourceVersion(source, text, budget);
  for (const record of readLogRecords(text)) {
    collectRecordModeSignals(record, source, budget);
  }
  appendSourceNotifications(source, text, budget);
}
/** Keeps output context-only files out of notification/account counts until notification evidence appears. */
function appendSourceNotifications(
  source: EftParsedLogFile,
  text: string,
  budget?: EftLogImportBudget
): void {
  if (!isEftQuestEvidenceLogFileName(source.name)) return;
  const result = parseEftNotificationLogText(text, budget);
  if (source.notifications) appendNotificationResult(source.notifications, result);
  else if (result.chatMessageCount + result.parseErrorCount > 0) source.notifications = result;
}
/** Parses complete records once and retains only evidence needed for later version/mode selection. */
export function createEftLogFileParser(
  name: string,
  budget?: EftLogImportBudget,
  onRecords?: (text: string) => void
) {
  const source: EftParsedLogFile = {
    name,
    version: extractSessionVersion(name) ?? UNKNOWN_LOG_VERSION,
    timeline: [],
    legacy: [],
    accounts: [],
    notifications: isEftNotificationLogFileName(name) ? parseEftNotificationLogText('') : null,
  };
  const reader = createEftLogRecordReader((text) => {
    appendLogText(source, text, budget);
    onRecords?.(text);
  }, name);
  const snapshot = (): EftParsedLogFile & { pendingRoutingSince: number | null } => {
    const cloned: EftParsedLogFile = {
      name: source.name,
      version: source.version,
      timeline: [...source.timeline],
      legacy: [...source.legacy],
      accounts: [...source.accounts],
      notifications: source.notifications
        ? {
            ...source.notifications,
            completionEvents: [...source.notifications.completionEvents],
            startedEvents: [...source.notifications.startedEvents],
            failedEvents: [...source.notifications.failedEvents],
          }
        : null,
    };
    const pending = reader.peekPending();
    if (pending.endsWith('\n')) {
      appendLogText(cloned, pending);
      return { ...cloned, pendingRoutingSince: null };
    }
    if (pending) appendSourceNotifications(cloned, pending);
    return { ...cloned, pendingRoutingSince: pendingRoutingTime(name, pending) };
  };
  return {
    push: reader.push,
    peekPending: reader.peekPending,
    snapshot,
    finish: (): EftParsedLogFile => {
      reader.finish();
      return source;
    },
  };
}
/** Adapts in-memory callers to the same parser used by chunked file reads. */
function parseEftLogFile(file: EftLogInputFile): EftParsedLogFile {
  const parser = createEftLogFileParser(file.name);
  parser.push(file.text);
  return parser.finish();
}
/** Recognizes Arena session paths so their notifications cannot enter EFT progress. */
function isArenaLog(fileName: string): boolean {
  return /(?:^|[/\\])(?:log_)?arena[_/\\]/i.test(fileName);
}
/** Matches supported log channel filenames, including numbered rotations, while excluding Arena. */
function matchesChannel(fileName: string, channel: string): boolean {
  if (isArenaLog(fileName)) return false;
  const name = fileName.replaceAll('\\', '/').split('/').pop() ?? '';
  return new RegExp(String.raw`(?:^|[ _-])${channel}(?:_\d+)?\.log$`, 'i').test(name);
}
/** Identifies legacy and current quest notification filenames. */
export function isEftNotificationLogFileName(fileName: string): boolean {
  return matchesChannel(fileName, '(?:push-notifications|notifications)');
}
/** Identifies dedicated notification files and output files that may contain explicit notification mirrors. */
export function isEftQuestEvidenceLogFileName(fileName: string): boolean {
  return matchesChannel(fileName, '(?:push-notifications|notifications|output)');
}
/** Identifies backend logs that can provide session mode evidence. */
export function isEftBackendLogFileName(fileName: string): boolean {
  return matchesChannel(fileName, 'backend');
}
/** Accepts notification records and the application, output, and backend context needed for routing. */
export function isEftImportLogFileName(fileName: string): boolean {
  return (
    isEftNotificationLogFileName(fileName) ||
    matchesChannel(fileName, '(?:backend|application|output)')
  );
}
/** Creates independent values for each detected mode and the unresolved-mode bucket. */
function modeBuckets<T>(create: () => T): Record<EftQuestEventMode, T> {
  return { pvp: create(), pve: create(), seasonal: create(), unknown: create() };
}
/** Prefers original server time and otherwise uses the notification receipt timestamp. */
export function knownQuestEventTime(event: EftQuestEvent): number | null {
  return event.occurredAt ?? eftLogTimestampMillis(event.timestamp);
}
/** Places events without usable timestamps before dated history during reconciliation. */
function questEventTime(event: EftQuestEvent): number {
  return knownQuestEventTime(event) ?? -1;
}
/** Chooses later history, breaking equal-time ties as completed, failed, then started. */
function supersedesQuestEvent(event: EftQuestImportEvent, prior: EftQuestImportEvent): boolean {
  const time = questEventTime(event);
  const priorTime = questEventTime(prior);
  const rank = { started: 0, failed: 1, completed: 2 };
  return time > priorTime || (time === priorTime && rank[event.status] > rank[prior.status]);
}
/** Routes unresolved events only when an explicit import destination is supplied. */
function routeUnknownEvent(event: EftQuestImportEvent, targetMode?: GameMode): EftQuestImportEvent {
  return event.mode === UNKNOWN_MODE && targetMode ? { ...event, mode: targetMode } : event;
}
// Reconcile after routing unknown events too, so a restart and completion cannot land in different buckets.
/** Recognizes quest events eligible for their resolved destination catalog. */
export function isEligibleImportEvent(
  event: EftQuestImportEvent
): event is EftQuestImportEvent & { mode: GameMode } {
  if (event.mode === UNKNOWN_MODE) return false;
  return event.matchedModes?.includes(event.mode) ?? true;
}
/** Checks the same Seasonal eligibility constraint for both preview and progress application. */
export function hasOutsideSeasonEvents(
  events: EftQuestImportEvent[],
  targetMode: GameMode
): boolean {
  if (targetMode !== GAME_MODES.SEASONAL) return false;
  return latestEftQuestEvents(events, targetMode).some(
    (event) =>
      event.mode === GAME_MODES.SEASONAL &&
      isEligibleImportEvent(event) &&
      !isCurrentSeasonLogEvent(event)
  );
}
/** Reconciles each destination and quest after manual routing, retaining one authoritative state. */
export function latestEftQuestEvents(
  events: EftQuestImportEvent[],
  targetMode?: GameMode
): EftQuestImportEvent[] {
  const latest = new Map<string, EftQuestImportEvent>();
  for (const original of events) {
    const event = routeUnknownEvent(original, targetMode);
    const key = `${event.mode}:${event.questId}`;
    const prior = latest.get(key);
    if (!prior || supersedesQuestEvent(event, prior)) latest.set(key, event);
  }
  return [...latest.values()];
}
/** Keeps strong server identities global; sparse fallback identities remain scoped to their mode. */
function eventDeduplicationKey(event: EftQuestImportEvent): string {
  const scope = event.eventKey.startsWith('fallback:') ? `${event.mode}:` : '';
  return `${scope}${event.status}:${event.questId}:${event.eventKey}`;
}
/** Uses receipt time for routing evidence even when all replays share the same original event time. */
function eventReceiptTime(event: EftQuestEvent): number {
  return eftLogTimestampMillis(event.timestamp) ?? Infinity;
}
/** Retains the earliest delivery's routing, marking conflicting simultaneous deliveries as unknown. */
function retainEarliestEvent(duplicate: EftQuestImportEvent, event: EftQuestImportEvent): void {
  const time = eventReceiptTime(event);
  const priorTime = eventReceiptTime(duplicate);
  if (time < priorTime) {
    Object.assign(duplicate, event);
  } else if (time === priorTime) {
    duplicate.mode = reconcileModeSignal(duplicate.mode, event.mode);
  }
}
interface SessionLogs {
  files: EftParsedLogFile[];
  version: string;
}
interface ImportCounts {
  chatMessageCount: number;
  completionEventCount: number;
  startedEventCount: number;
  failedEventCount: number;
  parseErrorCount: number;
  filesParsed: number;
}
/** Groups related evidence while preserving the first known session version. */
function addSessionFile(groups: Map<string, SessionLogs>, file: EftParsedLogFile): void {
  const sessionKey = eftLogSessionKey(file.name);
  const group = groups.get(sessionKey) ?? {
    files: [],
    version: extractSessionVersion(sessionKey) ?? file.version,
  };
  if (group.version === UNKNOWN_LOG_VERSION) group.version = file.version;
  group.files.push(file);
  groups.set(sessionKey, group);
}
/** Accepts both streamed evidence and existing small in-memory parser callers. */
function groupLogSources(files: (EftLogInputFile | EftParsedLogFile)[]): SessionLogs[] {
  const groups = new Map<string, SessionLogs>();
  for (const input of files) {
    if (!isEftImportLogFileName(input.name)) continue;
    addSessionFile(groups, 'text' in input ? parseEftLogFile(input) : input);
  }
  return [...groups.values()];
}
/** Orders a session's profile selections so events resolve to the latest preceding login. */
function collectSessionAccountSignals(group: SessionLogs): AccountSignal[] {
  return group.files.flatMap((file) => file.accounts).sort((a, b) => a.timestamp - b.timestamp);
}
/** Attributes an event to the latest preceding profile selection; ties and future selections never apply. */
function resolveEventAccount(timestamp: string | null, signals: AccountSignal[]): string {
  const time = eftLogTimestampMillis(timestamp);
  if (time === null) return UNIDENTIFIED_LOG_ACCOUNT;
  let low = 0;
  let high = signals.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    const signal = signals[middle]!;
    if (signal.timestamp === time) return UNIDENTIFIED_LOG_ACCOUNT;
    if (signal.timestamp < time) low = middle + 1;
    else high = middle;
  }
  return signals[low - 1]?.accountId ?? UNIDENTIFIED_LOG_ACCOUNT;
}
/** Lists recorded accounts and preserves any events that cannot resolve to a preceding login. */
function sessionAccountIds(
  group: SessionLogs,
  signals = collectSessionAccountSignals(group)
): string[] {
  const ids = [...new Set(signals.map((signal) => signal.accountId))];
  const hasUnidentifiedEvents = group.files.some((file) => {
    const result = file.notifications;
    if (!result) return false;
    return [result.completionEvents, result.startedEvents, result.failedEvents].some((events) =>
      events.some(
        (event) => resolveEventAccount(event.timestamp, signals) === UNIDENTIFIED_LOG_ACCOUNT
      )
    );
  });
  if (hasUnidentifiedEvents) ids.push(UNIDENTIFIED_LOG_ACCOUNT);
  return ids.length > 0 ? ids : [UNIDENTIFIED_LOG_ACCOUNT];
}
/** Keeps the newest known login time, treating a missing time as unknown. */
function mergeLastSeen(current: number | null, candidate: number | null): number | null {
  if (current === null) return candidate;
  if (candidate === null) return current;
  return Math.max(current, candidate);
}
/** Groups repeated logins into one window, ending at the next different account. */
function* accountWindows(signals: AccountSignal[]) {
  let first = signals[0];
  for (const [index, latest] of signals.entries()) {
    const next = signals[index + 1];
    if (next?.accountId === latest.accountId) continue;
    yield {
      id: latest.accountId,
      start: first!.timestamp,
      latest: latest.timestamp,
      end: next?.timestamp ?? Infinity,
    };
    first = next;
  }
}
/** Collects the modes and latest login in one pass over consecutive account windows. */
function summarizeSessionLogins(signals: AccountSignal[], timeline: BackendModeSignal[]) {
  const accounts = new Map<string, { timestamp: number; modes: Set<GameMode> }>();
  const transitions = timeline.values();
  let signal = transitions.next().value;
  for (const { id, start, latest, end } of accountWindows(signals)) {
    const account = accounts.get(id) ?? { timestamp: latest, modes: new Set<GameMode>() };
    account.timestamp = latest;
    for (const time of [start, latest]) {
      const loginMode = resolveModeAtTime(time, timeline);
      if (loginMode !== UNKNOWN_MODE) account.modes.add(loginMode);
    }
    while (signal && signal.timestamp < end) {
      if (signal.timestamp >= start && signal.mode !== UNKNOWN_MODE) account.modes.add(signal.mode);
      signal = transitions.next().value;
    }
    accounts.set(id, account);
  }
  return accounts;
}
/** Adds one session to each account it contains, tracking that account's latest login. */
function addSessionToSummaries(
  summaries: Map<string, EftLogAccountSummary>,
  group: SessionLogs
): void {
  const signals = collectSessionAccountSignals(group);
  const { timeline } = collectBackendModeSignals(group.files);
  const logins = summarizeSessionLogins(signals, timeline);
  for (const id of sessionAccountIds(group, signals)) {
    const summary = summaries.get(id) ?? { id, sessionCount: 0, lastSeen: null, modes: [] };
    const login = logins.get(id);
    summary.sessionCount++;
    summary.lastSeen = mergeLastSeen(summary.lastSeen, login?.timestamp ?? null);
    const seen = new Set([...summary.modes, ...(login?.modes ?? [])]);
    summary.modes = Object.values(GAME_MODES).filter((mode) => seen.has(mode));
    summaries.set(id, summary);
  }
}
/** Summarizes notification sessions per account, newest account first and unidentified last. */
function summarizeAccounts(groups: SessionLogs[]): EftLogAccountSummary[] {
  const summaries = new Map<string, EftLogAccountSummary>();
  for (const group of groups) {
    if (group.files.some((file) => file.notifications)) addSessionToSummaries(summaries, group);
  }
  return [...summaries.values()].sort(compareAccountSummaries);
}
/** Puts identified accounts first by recency, with the unidentified bucket always last. */
function compareAccountSummaries(left: EftLogAccountSummary, right: EftLogAccountSummary): number {
  const leftUnidentified = left.id === UNIDENTIFIED_LOG_ACCOUNT;
  if (leftUnidentified !== (right.id === UNIDENTIFIED_LOG_ACCOUNT))
    return leftUnidentified ? 1 : -1;
  return (
    (right.lastSeen ?? -Infinity) - (left.lastSeen ?? -Infinity) || left.id.localeCompare(right.id)
  );
}
interface AccountSelection {
  selected: string | null;
  hasMultiple: boolean;
  includes: (accountId: string) => boolean;
}
/** Chooses the requested account, defaulting to the most recent; null requests every account. */
function selectAccount(
  available: EftLogAccountSummary[],
  requested?: string | null
): AccountSelection {
  const identified = available.filter((account) => account.id !== UNIDENTIFIED_LOG_ACCOUNT);
  const hasMultiple = identified.length > 1;
  const all = { selected: null, hasMultiple, includes: () => true };
  if (requested === null || identified.length === 0) return all;
  const selected = available.some((account) => account.id === requested)
    ? requested!
    : identified[0]!.id;
  // A lone account owns logs that never recorded a login; with several accounts they stay separate.
  const includesUnidentified = !hasMultiple && selected !== UNIDENTIFIED_LOG_ACCOUNT;
  return {
    selected,
    hasMultiple,
    includes: (id) => id === selected || (includesUnidentified && id === UNIDENTIFIED_LOG_ACCOUNT),
  };
}
/** Counts sessions with notification files, including empty logs, for the version selector. */
function countVersionSessions(groups: SessionLogs[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const group of groups) {
    if (!group.files.some((file) => file.notifications)) continue;
    counts[group.version] = (counts[group.version] ?? 0) + 1;
  }
  return counts;
}
/** Restricts requested builds to available versions and preserves newest-first ordering. */
function selectIncludedVersions(
  available: string[],
  requested?: Iterable<string> | null
): string[] {
  if (requested == null) return available;
  return sortVersionKeys([...requested].filter((version) => available.includes(version)));
}
/** Counts parsed notifications without retaining or re-reading their source text. */
function addImportCounts(counts: ImportCounts, result: EftLogTextParseResult): void {
  const keys = ['chatMessageCount', 'parseErrorCount'] as const;
  for (const key of keys) counts[key] += result[key];
  counts.filesParsed++;
}
/** Deduplicates strong event identities using the earliest delivery's routing evidence. */
function retainImportEvent(
  seen: Map<string, EftQuestImportEvent>,
  event: EftQuestImportEvent
): void {
  const key = eventDeduplicationKey(event);
  const duplicate = seen.get(key);
  if (duplicate) retainEarliestEvent(duplicate, event);
  else seen.set(key, event);
}
const EVENT_COUNT_KEYS = {
  completed: 'completionEventCount',
  started: 'startedEventCount',
  failed: 'failedEventCount',
} as const;
/** Routes each file's events against the complete session timeline, regardless of file order. */
function collectFileEvents(
  file: EftParsedLogFile,
  context: SessionContext,
  seen: Map<string, EftQuestImportEvent>,
  counts: ImportCounts
): void {
  const result = file.notifications;
  if (!result) return;
  addImportCounts(counts, result);
  const buckets = {
    completed: result.completionEvents,
    started: result.startedEvents,
    failed: result.failedEvents,
  };
  for (const status of ['completed', 'started', 'failed'] as const) {
    for (const event of buckets[status]) {
      if (!context.includesAccount(resolveEventAccount(event.timestamp, context.accounts)))
        continue;
      counts[EVENT_COUNT_KEYS[status]]++;
      const mode = resolveEventModeFromTimeline(event.timestamp, context.timeline);
      retainImportEvent(seen, { ...event, mode, status });
    }
  }
}
interface SessionContext {
  timeline: BackendModeSignal[];
  accounts: AccountSignal[];
  includesAccount: (accountId: string) => boolean;
}
/** Collects evidence only from the selected versions before applying season or catalog guards. */
function collectImportEvents(
  groups: SessionLogs[],
  included: Set<string>,
  includesAccount: (accountId: string) => boolean
) {
  const seen = new Map<string, EftQuestImportEvent>();
  const counts: ImportCounts = {
    chatMessageCount: 0,
    completionEventCount: 0,
    startedEventCount: 0,
    failedEventCount: 0,
    parseErrorCount: 0,
    filesParsed: 0,
  };
  for (const group of groups) {
    if (!included.has(group.version)) continue;
    const context: SessionContext = {
      timeline: collectBackendModeSignals(group.files).timeline,
      accounts: collectSessionAccountSignals(group),
      includesAccount,
    };
    for (const file of group.files) collectFileEvents(file, context, seen, counts);
  }
  return { counts, events: [...seen.values()] };
}
/** Removes only out-of-season Seasonal history, retaining unresolved events for manual routing. */
function filterSeasonEvents(events: EftQuestImportEvent[]) {
  let skippedSeasonalEventCount = 0;
  const included = events.filter((event) => {
    if (event.mode !== GAME_MODES.SEASONAL || isCurrentSeasonLogEvent(event)) return true;
    skippedSeasonalEventCount++;
    return false;
  });
  return { events: included, skippedSeasonalEventCount };
}
/** Annotates event eligibility without changing the active metadata store or progress mode. */
const matchesImportTaskId = (
  event: EftQuestImportEvent,
  ids: ReadonlySet<string>,
  completedIds: ReadonlySet<string> | undefined
): boolean =>
  ids.has(event.questId) ||
  (event.status === 'completed' && completedIds?.has(event.questId) === true);
function matchEventModes(
  events: EftQuestImportEvent[],
  catalogs: ParseEftLogsForQuestImportOptions['taskIdsByMode'],
  completedCatalogs: ParseEftLogsForQuestImportOptions['completedTaskIdsByMode']
): void {
  if (!catalogs) return;
  const idsByMode = new Map(Object.entries(catalogs).map(([mode, ids]) => [mode, new Set(ids)]));
  const completedIdsByMode = new Map(
    Object.entries(completedCatalogs ?? {}).map(([mode, ids]) => [mode, new Set(ids)])
  );
  for (const event of events) {
    event.matchedModes = [...idsByMode]
      .filter(([mode]) => event.mode === UNKNOWN_MODE || event.mode === mode)
      .filter(([mode, ids]) => matchesImportTaskId(event, ids, completedIdsByMode.get(mode)))
      .map(([mode]) => mode as GameMode);
  }
}
/** Summarizes reconciled quest states while preserving the full deduplicated evidence for confirmation. */
function summarizeImportEvents(events: EftQuestImportEvent[], taskIdSet: Set<string>) {
  const isMatched = (event: EftQuestImportEvent) =>
    event.matchedModes ? event.matchedModes.length > 0 : taskIdSet.has(event.questId);
  const latest = latestEftQuestEvents(events);
  const idsFor = (status: EftQuestEventStatus) =>
    [
      ...new Set(latest.filter((event) => event.status === status).map((event) => event.questId)),
    ].sort((left, right) => left.localeCompare(right));
  const matchedByMode = (status: EftQuestEventStatus) => {
    const buckets = modeBuckets<string[]>(() => []);
    for (const event of latest)
      if (event.status === status && isMatched(event)) buckets[event.mode].push(event.questId);
    Object.values(buckets).forEach((ids) => {
      ids.sort((left, right) => left.localeCompare(right));
    });
    return buckets;
  };
  const matchedIdsFor = (status: EftQuestEventStatus) =>
    [
      ...new Set(
        latest
          .filter((event) => event.status === status && isMatched(event))
          .map((event) => event.questId)
      ),
    ].sort((left, right) => left.localeCompare(right));
  const questIds = idsFor('completed');
  const startedQuestIds = idsFor('started');
  const failedQuestIds = idsFor('failed');
  const matchedCompletionIds = new Set([...taskIdSet, ...matchedIdsFor('completed')]);
  return {
    events,
    dedupedCompletionEventCount: events.filter((event) => event.status === 'completed').length,
    dedupedStartedEventCount: events.filter((event) => event.status === 'started').length,
    dedupedFailedEventCount: events.filter((event) => event.status === 'failed').length,
    questIds,
    startedQuestIds,
    matchedTaskIds: matchedIdsFor('completed'),
    matchedStartedTaskIds: matchedIdsFor('started'),
    matchedFailedTaskIds: matchedIdsFor('failed'),
    matchedTaskIdsByMode: matchedByMode('completed'),
    matchedStartedTaskIdsByMode: matchedByMode('started'),
    matchedFailedTaskIdsByMode: matchedByMode('failed'),
    unmatchedQuestIds: questIds.filter((id) => !matchedCompletionIds.has(id)),
    unmatchedStartedQuestIds: startedQuestIds.filter((id) => !taskIdSet.has(id)),
    unmatchedFailedQuestIds: failedQuestIds.filter((id) => !taskIdSet.has(id)),
  };
}
/** Builds a version-filtered preview from compact evidence, preserving mode, identity and season guards. */
export function parseEftLogsForQuestImport(
  files: (EftLogInputFile | EftParsedLogFile)[],
  taskIds: Iterable<string>,
  options: ParseEftLogsForQuestImportOptions = {}
): EftQuestImportPreview {
  const allGroups = groupLogSources(files);
  const availableAccounts = summarizeAccounts(allGroups);
  const account = selectAccount(availableAccounts, options.account);
  const groups = allGroups.filter((group) => sessionAccountIds(group).some(account.includes));
  const versionSessionCounts = countVersionSessions(groups);
  const availableVersions = sortVersionKeys(Object.keys(versionSessionCounts));
  const includedVersions = selectIncludedVersions(availableVersions, options.includedVersions);
  const collected = collectImportEvents(groups, new Set(includedVersions), account.includes);
  const seasonal = filterSeasonEvents(collected.events);
  matchEventModes(seasonal.events, options.taskIdsByMode, options.completedTaskIdsByMode);
  return {
    ...summarizeImportEvents(seasonal.events, new Set(taskIds)),
    ...collected.counts,
    ...seasonal,
    availableVersions,
    includedVersions,
    versionSessionCounts,
    availableAccounts,
    hasMultipleAccounts: account.hasMultiple,
    selectedAccount: account.selected,
  };
}
// A file can contain any number of records; only an unfinished individual record is buffered.
const MAX_RECORD_CHARS = 8 * 1024 * 1024;
const RECORD_START = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}(?: [+-]\d{2}:\d{2})?\|/gm;
export class EftLogRecordSizeError extends Error {
  constructor(readonly path: string) {
    super('An individual EFT log record exceeds the parser buffer.');
    this.name = 'EftLogRecordSizeError';
  }
}
/** Bounds malformed or exceptionally large records, independently of file/selection sizes. */
function checkRecordLength(length: number, path: string): void {
  if (length > MAX_RECORD_CHARS) throw new EftLogRecordSizeError(path);
}
/** Finds the final record boundary while validating each completed record's length. */
function lastRecordStart(text: string, path: string): number {
  let start = 0;
  for (const match of text.matchAll(new RegExp(RECORD_START))) {
    checkRecordLength(match.index - start, path);
    start = match.index;
  }
  return start;
}
/** Keeps split headers/JSON intact and releases completed records after every input chunk. */
export function createEftLogRecordReader(consume: (text: string) => void, path: string) {
  let pending = '';
  return {
    push(text: string): void {
      const combined = pending + text;
      const end = lastRecordStart(combined, path);
      if (end > 0) consume(combined.slice(0, end));
      pending = combined.slice(end);
      checkRecordLength(pending.length, path);
    },
    peekPending(): string {
      return pending;
    },
    finish(): void {
      if (pending) consume(pending);
      pending = '';
    },
  };
}
