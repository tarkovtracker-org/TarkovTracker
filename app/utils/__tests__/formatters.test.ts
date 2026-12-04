import { describe, expect, it } from 'vitest';
import { formatRelativeTime } from '@/utils/formatters';
const now = Date.UTC(2026, 11, 4, 12, 0, 0);
const ago = (ms: number) => now - ms;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
describe('formatRelativeTime', () => {
  it('uses the largest whole unit', () => {
    expect(formatRelativeTime(ago(5 * SECOND), now, 'en')).toBe('5 sec. ago');
    expect(formatRelativeTime(ago(3 * MINUTE), now, 'en')).toBe('3 min. ago');
    expect(formatRelativeTime(ago(2 * HOUR), now, 'en')).toBe('2 hr. ago');
    expect(formatRelativeTime(ago(3 * DAY), now, 'en')).toBe('3 days ago');
    expect(formatRelativeTime(ago(40 * DAY), now, 'en')).toBe('last mo.');
    expect(formatRelativeTime(ago(59 * DAY), now, 'en')).toBe('last mo.');
    expect(formatRelativeTime(now + 59 * DAY, now, 'en')).toBe('next mo.');
    expect(formatRelativeTime(ago(400 * DAY), now, 'en')).toBe('last yr.');
  });
  it('names yesterday and tomorrow instead of a day count', () => {
    expect(formatRelativeTime(ago(DAY + HOUR), now, 'en')).toBe('yesterday');
    expect(formatRelativeTime(now + DAY + HOUR, now, 'en')).toBe('tomorrow');
  });
  it('falls back to the runtime locale', () => {
    expect(formatRelativeTime(ago(2 * DAY), now)).toBe(
      new Intl.RelativeTimeFormat(undefined, { numeric: 'auto', style: 'short' }).format(-2, 'day')
    );
  });
  it('treats an identical timestamp as now', () => {
    expect(formatRelativeTime(now, now, 'en')).toBe('now');
  });
  it('accepts a custom step ladder', () => {
    expect(
      formatRelativeTime(ago(2 * DAY), now, 'en', {
        steps: [
          ['hour', HOUR],
          ['minute', MINUTE],
        ],
      })
    ).toBe('48 hr. ago');
  });
});
