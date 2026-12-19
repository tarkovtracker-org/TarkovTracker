const DAY = 86_400_000;
type PassDates = { startedAt: string; expiresAt: string | null };
/** Calendar month anniversaries clamp to the last day of shorter UTC months. */
function eleventhMonth(start: Date) {
  const end = new Date(start);
  end.setUTCMonth(start.getUTCMonth() + 12, 0);
  return end.setUTCDate(Math.min(start.getUTCDate(), end.getUTCDate()));
}
export function seasonPassWarning(pass: PassDates | null, cap: string | null, now: number) {
  if (!pass || !cap || pass.expiresAt !== cap) return null;
  const deadline = Date.parse(cap);
  const start = new Date(pass.startedAt);
  const extended = deadline > start.getTime() + 365 * DAY;
  const warnAt = extended ? deadline - 30 * DAY : eleventhMonth(start);
  return now >= warnAt && now < deadline ? cap : null;
}
