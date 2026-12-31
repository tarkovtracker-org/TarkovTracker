import { describe, expect, it, vi } from 'vitest';
import { fromLocalDateTimeInput, toLocalDateTimeInput } from '@/utils/localDateTimeInput';
describe('local datetime-local helpers', () => {
  it('round-trips a time through the browser-local input format', () => {
    const time = Date.parse('2026-11-01T12:30:45');
    expect(toLocalDateTimeInput(time)).toBe('2026-11-01T12:30:45');
    expect(fromLocalDateTimeInput('2026-11-01T12:30:45')).toBe(time);
  });
  it.each([
    ['2026-03-08T12:30', 0, 0],
    ['2026-03-08T12:30:45', 45, 0],
    ['2026-03-08T12:30:45.1', 45, 100],
    ['2026-03-08T12:30:45.123', 45, 123],
  ] as const)('parses %s in local time', (input, seconds, ms) => {
    expect(fromLocalDateTimeInput(input)).toBe(new Date(2026, 2, 8, 12, 30, seconds, ms).getTime());
  });
  it.each(['2026-02-29T12:00', '2026-03-08', '2026-03-08T24:00', '2026-03-08T12:30Z'])(
    'rejects invalid local input %s',
    (input) => {
      expect(fromLocalDateTimeInput(input)).toBeNaN();
    }
  );
  it('rejects a spring-forward gap when the local clock shifts 02:30 to 03:30', () => {
    const hours = vi.spyOn(Date.prototype, 'getHours').mockReturnValue(3);
    try {
      expect(fromLocalDateTimeInput('2026-03-08T02:30')).toBeNaN();
    } finally {
      hours.mockRestore();
    }
  });
  it.each([null, undefined, Number.NaN, -1, 8.64e15 + 1])('renders %s as empty', (time) => {
    expect(toLocalDateTimeInput(time)).toBe('');
  });
  it('renders empty instead of throwing when the local shift leaves the Date range', () => {
    const offset = vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-600);
    expect(toLocalDateTimeInput(8.64e15)).toBe('');
    offset.mockRestore();
  });
  it('reports empty input as unset and malformed input as NaN', () => {
    expect(fromLocalDateTimeInput('')).toBeUndefined();
    expect(fromLocalDateTimeInput('not a date')).toBeNaN();
  });
});
