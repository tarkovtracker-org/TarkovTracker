import { isPlainObject } from '@/server/utils/deepMerge';
import { isAchievementId } from '@/utils/achievementProgress';
import type { Achievement } from '@/types/achievement';
const readText = (value: unknown): string => (typeof value === 'string' ? value : '');
function playerCompletion(value: unknown) {
  return typeof value === 'number' && value >= 0 && value <= 100
    ? { adjustedPlayersCompletedPercent: value }
    : {};
}
function achievementImage(id: string, url: unknown) {
  const imageLink = `https://assets.tarkov.dev/achievement-${id}-icon.webp`;
  return url === imageLink ? { imageLink } : {};
}
function adaptAchievement(id: string, raw: unknown): Achievement | undefined {
  if (!isPlainObject(raw) || raw.id !== id) return undefined;
  const name = readText(raw.name);
  if (!name) return undefined;
  return {
    id,
    name,
    description: readText(raw.description),
    rarity: readText(raw.normalizedRarity),
    ...playerCompletion(raw.adjustedPlayersCompletedPercent),
    ...achievementImage(id, raw.imageLink),
  };
}
export function adaptAchievementCatalog(source: unknown): Achievement[] {
  if (!isPlainObject(source)) return [];
  return Object.entries(source)
    .filter(([id]) => isAchievementId(id))
    .flatMap(([id, entry]) => adaptAchievement(id, entry) ?? []);
}
