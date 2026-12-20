/** Local calendar arithmetic, not elapsed 24-hour periods (which varies across DST). */
export const localActivityDay = (timestamp: number, offset = 0): number => {
  const date = new Date(timestamp);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset).getTime();
};
/** A date-only key. Keep the local calendar fields when formatting the heatmap. */
export const localActivityDateKey = (timestamp: number): string => {
  const date = new Date(timestamp);
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
    .toISOString()
    .slice(0, 10);
};
