// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildDiagnosticReport,
  copyDiagnosticReport,
  getErrorSummary,
  listErrorTextCandidates,
  readErrorText,
  readStringField,
} from '@/utils/errorDiagnostics';
const writeToClipboard = vi.hoisted(() => vi.fn(async (_text: string) => true));
vi.mock('@/composables/useCopyToClipboard', () => ({ writeToClipboard }));
const withCause = (message: string, cause: unknown) => new Error(message, { cause });
describe('getErrorSummary', () => {
  it.each([
    ['a trimmed string', '  plain text  ', 'plain text'],
    ['an Error message', new Error('  boom  '), 'boom'],
    ['a message field', { message: ' field message ' }, 'field message'],
    [
      'statusText after a blank message',
      { message: ' ', statusText: 'Bad Gateway' },
      'Bad Gateway',
    ],
    [
      'statusText before data',
      { statusText: 'Bad Gateway', data: { message: 'data message' } },
      'Bad Gateway',
    ],
    ['string data', { data: ' raw data ' }, 'raw data'],
    [
      'data.message before data.error',
      { data: { message: 'data message', error: 'data error' } },
      'data message',
    ],
    [
      'data.error after a blank data.message',
      { data: { message: '  ', error: 'data error' } },
      'data error',
    ],
    [
      'data on an Error',
      Object.assign(new Error(' '), { data: { message: 'from data' } }),
      'from data',
    ],
    ['an Error cause', { cause: new Error('cause error') }, 'cause error'],
    ['an object cause', { cause: { message: 'cause object' } }, 'cause object'],
    ['an Error with an Error cause', withCause('', new Error('inner')), 'inner'],
    ['the outer message before its cause', withCause('outer', new Error('inner')), 'outer'],
  ])('uses %s', (_label, error, expected) => {
    expect(getErrorSummary(error, 'Fallback')).toBe(expected);
  });
  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a number', 42],
    ['a blank string', '   '],
    ['an Error with a blank message', new Error('   ')],
    ['a non-string message', { message: 42 }],
    ['statusMessage', { statusMessage: 'ignored' }],
    ['a string cause', { cause: 'string cause' }],
    ['a nested cause', { cause: { cause: { message: 'deep' } } }],
    ['a non-object data.message', { data: 7 }],
    ['a function', Object.assign(() => undefined, { message: 'fn', statusText: 'fn' })],
  ])('falls back for %s', (_label, error) => {
    expect(getErrorSummary(error, 'Fallback')).toBe('Fallback');
  });
  it.each([
    ['status', { status: 404, message: 'Not found' }, 'HTTP 404 · Not found'],
    ['statusCode', { statusCode: 500 }, 'HTTP 500 · Fallback'],
    ['context status', { context: { status: 401 } }, 'HTTP 401 · Fallback'],
    ['a trimmed code', { code: '  PGRST116 ', message: 'x' }, 'PGRST116 · x'],
    [
      'a cause code after a blank code',
      { code: '  ', cause: { code: ' E_CAUSE ' } },
      'E_CAUSE · Fallback',
    ],
    ['an Error cause code', withCause('x', { code: 'E1' }), 'E1 · x'],
    [
      'status, code and message',
      { status: 409, code: '23505', message: 'dup' },
      'HTTP 409 · 23505 · dup',
    ],
  ])('prefixes %s', (_label, error, expected) => {
    expect(getErrorSummary(error, 'Fallback')).toBe(expected);
  });
  it.each([
    ['a blank cause code', { cause: { code: '   ' } }, 'Fallback'],
    ['a non-string code', { code: 12 }, 'Fallback'],
    ['a string cause', { cause: 'E_STRING' }, 'Fallback'],
    ['a string error as a code', 'E_TEXT', 'E_TEXT'],
  ])('ignores the code of %s', (_label, error, expected) => {
    expect(getErrorSummary(error, 'Fallback')).toBe(expected);
  });
  it('returns an empty fallback when nothing is readable', () => {
    expect(getErrorSummary(null, '')).toBe('');
  });
});
describe('buildDiagnosticReport', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-02T03:04:05.000Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it('reports only the title, timestamp and default message without an error', () => {
    expect(buildDiagnosticReport({ title: 'Sign-in failed' })).toBe(
      ['Sign-in failed', 'Timestamp: 2026-01-02T03:04:05.000Z', 'Message: Unexpected error'].join(
        '\n'
      )
    );
  });
  it('lists status, code, name, message, context and sanitized details', () => {
    const error = Object.assign(new Error('  boom  '), {
      code: ' E_AUTH ',
      email: 'player@example.test',
      status: 401,
    });
    const report = buildDiagnosticReport({
      title: 'Sign-in failed',
      error,
      context: { provider: 'twitch', attempt: 2, ok: false, missing: undefined, empty: null },
    });
    expect(report.split('\n')).toEqual([
      'Sign-in failed',
      'Timestamp: 2026-01-02T03:04:05.000Z',
      'Status: 401',
      'Code: E_AUTH',
      'Error: Error',
      'Message: boom',
      'provider: twitch',
      'attempt: 2',
      'ok: false',
      'empty: null',
      'Details:',
      '{',
      '  "code": " E_AUTH ",',
      '  "email": "[REDACTED]",',
      '  "status": 401',
      '}',
    ]);
  });
  it('uses a trimmed object name and the cause code', () => {
    const report = buildDiagnosticReport({
      title: 'T',
      error: { name: '  AuthApiError ', cause: { code: 'E_CAUSE' }, statusText: 'Unauthorized' },
    });
    expect(report.split('\n').slice(2, 5)).toEqual([
      'Code: E_CAUSE',
      'Error: AuthApiError',
      'Message: Unauthorized',
    ]);
  });
  it('skips a blank Error name and prints string details as is', () => {
    const blankName = new Error('named');
    blankName.name = '  ';
    expect(buildDiagnosticReport({ title: 'T', error: blankName }).split('\n')).toEqual([
      'T',
      'Timestamp: 2026-01-02T03:04:05.000Z',
      'Message: named',
      'Details:',
      '{',
      '  "name": "[REDACTED]"',
      '}',
    ]);
    expect(buildDiagnosticReport({ title: 'T', error: ' raw failure ' }).split('\n')).toEqual([
      'T',
      'Timestamp: 2026-01-02T03:04:05.000Z',
      'Message: raw failure',
      'Details:',
      ' raw failure ',
    ]);
  });
  it('includes details for a null error', () => {
    expect(buildDiagnosticReport({ title: 'T', error: null }).split('\n').slice(-2)).toEqual([
      'Details:',
      'null',
    ]);
  });
});
describe('readErrorText', () => {
  it.each([
    ['an Error message, trimmed', new Error('  boom  '), 'boom'],
    ['a blank Error message', new Error('   '), ''],
    ['an object message, untrimmed', { message: '  as is  ' }, '  as is  '],
    ['an inherited object message', Object.create({ message: 'inherited' }), 'inherited'],
    ['a blank object message', { message: '   ' }, ''],
    ['a non-string object message', { message: 404 }, ''],
    ['a string, trimmed', '  text  ', 'text'],
    ['a blank string', '   ', ''],
    ['a function message', Object.assign(() => undefined, { message: 'fn' }), ''],
    ['null', null, ''],
    ['undefined', undefined, ''],
    ['a number', 7, ''],
  ])('reads %s', (_label, error, expected) => {
    expect(readErrorText(error)).toBe(expected);
  });
  it('throws for an Error whose message is not a string', () => {
    const error = new Error('x');
    Object.defineProperty(error, 'message', { value: 42 });
    expect(() => readErrorText(error)).toThrow(TypeError);
  });
});
describe('listErrorTextCandidates', () => {
  it('lists the error, cause and reason texts in order', () => {
    expect(
      listErrorTextCandidates({
        message: ' root ',
        cause: new Error(' cause '),
        reason: ' reason ',
      })
    ).toEqual([' root ', 'cause', 'reason']);
  });
  it('skips blank and missing texts', () => {
    expect(listErrorTextCandidates({ cause: { message: '  ' }, reason: 'Load failed' })).toEqual([
      'Load failed',
    ]);
    expect(listErrorTextCandidates(new Error(''))).toEqual([]);
    expect(listErrorTextCandidates('  only text  ')).toEqual(['only text']);
    expect(listErrorTextCandidates(null)).toEqual([]);
  });
  it('reads one level of cause and reason', () => {
    expect(
      listErrorTextCandidates({ cause: { cause: { message: 'deep' } }, reason: { reason: 'deep' } })
    ).toEqual([]);
  });
});
describe('readStringField', () => {
  it.each([
    ['a string field', { name: 'TaskCard' }, 'TaskCard'],
    ['an empty string field', { name: '' }, ''],
    ['an inherited string field', Object.create({ name: 'Base' }), 'Base'],
    ['a non-string field', { name: 42 }, null],
    ['a missing field', {}, null],
    ['a function value', Object.assign(() => undefined, { displayName: 'fn' }), null],
    ['null', null, null],
    ['undefined', undefined, null],
    ['a string value', 'TaskCard', null],
  ])('reads the name of %s', (_label, value, expected) => {
    expect(readStringField(value, 'name')).toBe(expected);
  });
  it('reads the requested key', () => {
    expect(readStringField({ name: 'a', label: 'b' }, 'label')).toBe('b');
  });
});
describe('copyDiagnosticReport', () => {
  it('copies the report through the clipboard helper', async () => {
    writeToClipboard.mockResolvedValueOnce(false);
    await expect(copyDiagnosticReport('report')).resolves.toBe(false);
    expect(writeToClipboard).toHaveBeenCalledWith('report');
  });
});
