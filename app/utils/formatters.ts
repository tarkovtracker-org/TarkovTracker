/**
 * Formatting utilities for consistent number and text display across the application
 */
import { useSafeLocale } from '@/composables/i18nHelpers';
/**
 * Format a number with locale-specific separators (pure utility)
 * @param num - The number to format
 * @param locale - Optional locale string (e.g., "en-US"). Falls back to browser default if not provided
 * @returns Locale-formatted string (e.g., "1,234,567")
 */
function formatLocaleNumber(num: number, locale?: string): string {
  return num.toLocaleString(locale);
}
/**
 * Formatter factory for formatLocaleNumber that uses the current i18n locale
 * @returns Function that formats numbers using the current locale
 */
export function useLocaleNumberFormatter(): (num: number) => string {
  const locale = useSafeLocale();
  return (num: number) => formatLocaleNumber(num, locale.value);
}
/**
 * Calculate percentage as a number
 * @param completed - Number of completed items
 * @param total - Total number of items
 * @returns Percentage as a number (0-100), or 0 if total is 0
 */
export function calculatePercentageNum(completed: number, total: number): number {
  return total > 0 ? (completed / total) * 100 : 0;
}
interface RelativeTimeSteps {
  /** Largest unit first; each entry is `[unit, milliseconds]`. */
  steps?: ReadonlyArray<[Intl.RelativeTimeFormatUnit, number]>;
}
const RELATIVE_TIME_STEPS: ReadonlyArray<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365 * 24 * 60 * 60 * 1000],
  ['month', 30 * 24 * 60 * 60 * 1000],
  ['day', 24 * 60 * 60 * 1000],
  ['hour', 60 * 60 * 1000],
  ['minute', 60 * 1000],
  ['second', 1000],
];
/**
 * Format the distance between two timestamps as a localized relative time.
 * Uses the largest whole unit, so a 26-hour gap reads as "yesterday" rather
 * than "26 hours ago". Callers pair it with an absolute date in a tooltip.
 * @param timestamp - Target time in epoch milliseconds
 * @param now - Reference time in epoch milliseconds (defaults to now)
 * @param locale - Optional BCP 47 locale; falls back to the runtime default
 * @returns Localized relative time (e.g., "2 days ago", "yesterday")
 */
export function formatRelativeTime(
  timestamp: number,
  now: number = Date.now(),
  locale?: string,
  { steps = RELATIVE_TIME_STEPS }: RelativeTimeSteps = {}
): string {
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' });
  const elapsed = timestamp - now;
  const magnitude = Math.abs(elapsed);
  for (const [unit, milliseconds] of steps) {
    if (magnitude >= milliseconds || unit === steps[steps.length - 1]?.[0]) {
      return formatter.format(Math.trunc(elapsed / milliseconds), unit);
    }
  }
  return formatter.format(0, 'second');
}
