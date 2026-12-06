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
/** Parses a `datetime-local` value as local time; empty input is `undefined`, bad input is NaN. */
export function fromLocalDateTimeInput(value: string): number | undefined {
  return value ? Date.parse(value) : undefined;
}
