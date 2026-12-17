import { describe, expect, it, vi } from 'vitest';
import {
  parseEftLogsForQuestImport,
  parseEftNotificationLogText,
  type EftParsedLogFile,
} from '@/utils/eft-logs/questParser';
import { createEftLogImportBudget } from '@/utils/eft-logs/sources';
const quest = '5ac2426c86f774138762edfe';
const at = '2026-02-21 10:00:00.000';
const marker = 'Got notification | ChatMessageReceived';
const record = (message: string, body = '', channel = 'push-notifications') =>
  `${at}|Info|${channel}|${message}\n${body}\n`;
const chat = (body: string) => record(marker, body);
type Fields = Record<string, unknown>;
const envelope = (message: Fields = {}, extra: Fields = {}) =>
  JSON.stringify({
    type: 'new_message',
    ...extra,
    message: { type: 12, templateId: `${quest} successMessageText`, ...message },
  });
/** Chat messages, parse errors, and completions found in the text. */
function tally(text: string): number[] {
  const result = parseEftNotificationLogText(text);
  return [result.chatMessageCount, result.parseErrorCount, result.completionEventCount];
}
const scanCases: [name: string, text: string, expected: number[]][] = [
  ['a payload on the following line', chat(envelope()), [1, 0, 1]],
  ['an inline payload on the marker line', record(`${marker} ${envelope()}`), [1, 0, 1]],
  [
    'a payload split across the marker line and body',
    record(`${marker} {"eventId":"split",`, `"message":{"type":12,"templateId":"${quest} x"}}`),
    [1, 0, 1],
  ],
  [
    'braces, quotes, and backslashes inside strings',
    chat(envelope({ text: '} {{ "quoted" \\ }}' })),
    [1, 0, 1],
  ],
  ['a string ending in an escaped backslash', chat(envelope({ text: 'C:\\' })), [1, 0, 1]],
  ['trailing text after the balanced payload', chat(`${envelope()} trailing } { "text`), [1, 0, 1]],
  ['whitespace after the marker', record(`${marker}   `, envelope()), [1, 0, 1]],
  ['a different notification marker', record(`${marker}V2`, envelope()), [0, 0, 0]],
  ['a payload glued to the marker', record(`${marker}${envelope()}`), [0, 0, 0]],
  ['a chat marker on another channel', record(marker, envelope(), 'application'), [0, 0, 0]],
  ['a missing payload', chat(''), [0, 1, 0]],
  ['a payload that is not an object', chat(`[${envelope()}]`), [0, 1, 0]],
  ['a truncated payload', chat('{"message": {"type": 12'), [0, 1, 0]],
  ['an unterminated string', chat('{"message": {"text": "abc}}'), [0, 1, 0]],
  ['a trailing escape inside a string', chat('{"message": {"text": "abc\\'), [0, 1, 0]],
  ['balanced but invalid JSON', chat('{"message": {type: 12}}'), [0, 1, 0]],
  ['a non-object message', chat('{"message": [12]}'), [0, 1, 0]],
  ['a null message', chat('{"message": null}'), [0, 1, 0]],
  ['an envelope without a message', chat('{"eventId": "orphan"}'), [0, 1, 0]],
  ['a non-string template', chat(envelope({ templateId: 42 })), [1, 0, 0]],
  ['a template without a quest ID', chat(envelope({ templateId: 'quest text' })), [1, 0, 0]],
  ['a 23-character quest ID', chat(envelope({ templateId: `${quest.slice(1)} x` })), [1, 0, 0]],
  ['an unsupported message type', chat(envelope({ type: 13 })), [1, 0, 0]],
  ['a string message type', chat(envelope({ type: '12' })), [1, 0, 0]],
];
describe('parseEftNotificationLogText record handling', () => {
  it.each(scanCases)('counts %s', (_name, text, expected) => {
    expect(tally(text)).toEqual(expected);
  });
  it('counts every record independently when they share one log', () => {
    const totals = scanCases.reduce(
      (sum, [, , expected]) => sum.map((value, index) => value + expected[index]!),
      [0, 0, 0]
    );
    expect(tally(scanCases.map(([, text]) => text).join(''))).toEqual(totals);
  });
  it('routes started, failed, and completed messages into separate buckets', () => {
    const text = [10, 11, 12]
      .map((type) => chat(envelope({ type }, { eventId: `type-${type}` })))
      .join('');
    const result = parseEftNotificationLogText(text);
    const keys = (events: { eventKey: string }[]) => events.map((event) => event.eventKey);
    expect(keys(result.startedEvents)).toEqual(['event:type-10']);
    expect(keys(result.failedEvents)).toEqual(['event:type-11']);
    expect(keys(result.completionEvents)).toEqual(['event:type-12']);
    expect(result).toMatchObject({
      chatMessageCount: 3,
      startedEventCount: 1,
      failedEventCount: 1,
      completionEventCount: 1,
      parseErrorCount: 0,
    });
    expect(Object.keys(result)).toEqual([
      'chatMessageCount',
      'completionEventCount',
      'startedEventCount',
      'failedEventCount',
      'completionEvents',
      'startedEvents',
      'failedEvents',
      'parseErrorCount',
    ]);
  });
  it('reads the first template token as the quest ID and keeps its case', () => {
    const upper = quest.toUpperCase();
    const text = chat(envelope({ templateId: `  ${upper}   successMessageText` }));
    expect(parseEftNotificationLogText(text).completionEvents[0]?.questId).toBe(upper);
  });
  it('charges the budget once for each extracted event', () => {
    const budget = createEftLogImportBudget();
    const retain = vi.spyOn(budget, 'retain');
    const text =
      chat(envelope({}, { eventId: 'charged' })) +
      chat(envelope({ templateId: 42 })) +
      chat(envelope({ type: 13 })) +
      chat('{"message":');
    expect(parseEftNotificationLogText(text, budget).completionEventCount).toBe(1);
    expect(retain.mock.calls).toEqual([['event:charged'.length + quest.length + at.length]]);
  });
});
type KeyCase = [name: string, extra: Fields, message: Fields, eventKey: string];
const keyCases: KeyCase[] = [
  ['a trimmed server event ID', { eventId: ' id-1 ' }, { _id: 'msg', dt: 5 }, 'event:id-1'],
  [
    'the message ID for a blank event ID',
    { eventId: '  ' },
    { _id: ' m-1 ' },
    `message:m-1:${quest}`,
  ],
  ['the message ID for a numeric event ID', { eventId: 7 }, { _id: 'm-2' }, `message:m-2:${quest}`],
  ['the send time for a blank message ID', {}, { _id: ' ', dt: 9 }, `fallback:9:${quest}`],
  ['the send time for a numeric message ID', {}, { _id: 5, dt: 1.5 }, `fallback:1.5:${quest}`],
  ['the receipt time without identifiers', {}, {}, `fallback:${at}:${quest}`],
];
describe('parseEftNotificationLogText event identity', () => {
  it.each(keyCases)('keys an event by %s', (_name, extra, message, eventKey) => {
    const text = chat(envelope(message, extra));
    expect(parseEftNotificationLogText(text).completionEvents[0]?.eventKey).toBe(eventKey);
  });
  it.each<[name: string, dt: string, sentAt: string | null, occurredAt: number | null]>([
    ['a positive send time', '1771668000', '1771668000', 1771668000000],
    ['a fractional send time', '1.5', '1.5', 1500],
    ['a zero send time', '0', null, null],
    ['a negative send time', '-1', null, null],
    ['a string send time', '"1771668000"', null, null],
    ['an overflowing send time', '1e400', null, null],
    ['a null send time', 'null', null, null],
  ])('uses %s for the fallback key and original time', (_name, dt, sentAt, occurredAt) => {
    const text = chat(`{"message":{"type":12,"templateId":"${quest} x","dt":${dt}}}`);
    const [event] = parseEftNotificationLogText(text).completionEvents;
    expect(event).toStrictEqual({
      eventKey: `fallback:${sentAt ?? at}:${quest}`,
      questId: quest,
      timestamp: at,
      ...(occurredAt === null ? {} : { occurredAt }),
    });
  });
});
const parsedSession = (version: string, index: number): EftParsedLogFile => ({
  name: `Logs/log_session_${index}/push-notifications_000.log`,
  version,
  timeline: [],
  legacy: [],
  accounts: [],
  notifications: parseEftNotificationLogText(''),
});
function versionOrder(versions: string[], includedVersions?: string[]) {
  const preview = parseEftLogsForQuestImport(versions.map(parsedSession), [], {
    includedVersions,
  });
  return { available: preview.availableVersions, included: preview.includedVersions };
}
describe('log version ordering', () => {
  it.each<[name: string, versions: string[], expected: string[]]>([
    [
      'numeric builds newest first',
      ['0.16.9.0.1', '0.16.10.0.1', '1.0.0.0.1'],
      ['1.0.0.0.1', '0.16.10.0.1', '0.16.9.0.1'],
    ],
    ['missing parts as zero', ['1.1.9', '1.2', '1.2.0.0.1'], ['1.2.0.0.1', '1.2', '1.1.9']],
    [
      'numeric ties by string order',
      ['1.2.0.0.1', '1.02.0.0.1', '01.2.0.0.1'],
      ['01.2.0.0.1', '1.02.0.0.1', '1.2.0.0.1'],
    ],
    ['a shorter equal build before its padded form', ['1.2.0', '1.2'], ['1.2', '1.2.0']],
    [
      'unparseable labels after builds and before unknown',
      ['beta', 'unknown', '1.0.0.0.1', 'alpha', '7'],
      ['1.0.0.0.1', '7', 'alpha', 'beta', 'unknown'],
    ],
    [
      'negative and non-numeric parts as labels',
      ['zeta', '1.-2', '2.0.0.0.0', '1.x'],
      ['2.0.0.0.0', '1.-2', '1.x', 'zeta'],
    ],
    [
      'leading digits of a part as its number',
      ['0.16.0.0.1', '1x.2', '2.0.0.0.0'],
      ['2.0.0.0.0', '1x.2', '0.16.0.0.1'],
    ],
    ['unknown after every known build', ['unknown', '0.16.9.0.1'], ['0.16.9.0.1', 'unknown']],
  ])('orders %s', (_name, versions, expected) => {
    expect(versionOrder(versions).available).toEqual(expected);
  });
  it('filters requested versions to available ones and keeps the preview order', () => {
    const versions = ['0.16.9.0.1', 'unknown', '1.0.0.0.1'];
    const requested = ['unknown', 'missing', '0.16.9.0.1', '1.0.0.0.1'];
    expect(versionOrder(versions, requested).included).toEqual([
      '1.0.0.0.1',
      '0.16.9.0.1',
      'unknown',
    ]);
  });
});
