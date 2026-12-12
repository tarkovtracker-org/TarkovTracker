import type { UserProgressData } from '@/types/progress';
type Progress = NonNullable<UserProgressData['achievements']>;
export const isAchievementId = (id: string) => /^[a-f0-9]{24}$/.test(id);
export function recordAchievement(data: UserProgressData, id: string, complete: boolean) {
  if (!isAchievementId(id)) return;
  const entries = (data.achievements ??= {});
  const previous = entries[id];
  if (previous?.complete === complete) return;
  entries[id] = { complete, timestamp: Math.max(Date.now(), (previous?.timestamp ?? 0) + 1) };
}
const validTimestamp = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
export function sanitizeAchievements(value: unknown): Progress {
  const result: Progress = {};
  if (!value || typeof value !== 'object') return result;
  for (const [id, entry] of Object.entries(value)) {
    if (!isAchievementId(id) || typeof entry?.complete !== 'boolean') continue;
    if (validTimestamp(entry.timestamp))
      result[id] = { complete: entry.complete, timestamp: entry.timestamp };
  }
  return result;
}
