import { describe, expect, it, vi } from 'vitest';
import { fromLocalDateTimeInput, toLocalDateTimeInput } from '@/utils/localDateTimeInput';
describe('local datetime-local helpers', () => {
  it('round-trips a time through the browser-local input format', () => {
    const time = Date.parse('2026-11-01T12:30:45');
    expect(toLocalDateTimeInput(time)).toBe('2026-11-01T12:30:45');
    expect(fromLocalDateTimeInput('2026-11-01T12:30:45')).toBe(time);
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
