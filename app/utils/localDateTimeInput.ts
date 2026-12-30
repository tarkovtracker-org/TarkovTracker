const MAX_DATE_MS = 8.64e15;
const MINUTE_MS = 60_000;
const isRenderableTime = (time: unknown): time is number =>
  Number.isFinite(time) && (time as number) >= 0 && (time as number) <= MAX_DATE_MS;
/** Formats epoch ms as a `datetime-local` value (seconds precision) in the browser's time zone. */
export function toLocalDateTimeInput(time: number | null | undefined): string {
  if (!isRenderableTime(time)) return '';
  const shifted = time - new Date(time).getTimezoneOffset() * MINUTE_MS;
  // East of UTC the shift can step past the Date range near its limits.
  return isRenderableTime(shifted) ? new Date(shifted).toISOString().slice(0, 19) : '';
}
const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/;
type LocalDateParts = [number, number, number, number, number, number, number];
function localParts(date: Date): number[] {
  return [
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds(),
  ];
}
function parseLocalDateParts(value: string): LocalDateParts | null {
  const match = LOCAL_DATE_TIME.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute, second = '0', fraction = ''] = match;
  return [
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
    Number(fraction.padEnd(3, '0')),
  ];
}
/** Parses a `datetime-local` value as local time; empty input is `undefined`, bad input is NaN. */
export function fromLocalDateTimeInput(value: string): number | undefined {
  if (!value) return undefined;
  const parts = parseLocalDateParts(value);
  if (!parts) return NaN;
  const date = new Date(...parts);
  return localParts(date).every((part, index) => part === parts[index]) ? date.getTime() : NaN;
}
