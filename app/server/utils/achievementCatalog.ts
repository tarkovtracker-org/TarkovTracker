import { isPlainObject } from '@/server/utils/deepMerge';
import { isAchievementId } from '@/utils/achievementProgress';
import type { Achievement } from '@/types/achievement';
const readText = (value: unknown): string => (typeof value === 'string' ? value : '');
function playerCompletion(value: unknown) {
  return typeof value === 'number' && value >= 0 && value <= 100
    ? { adjustedPlayersCompletedPercent: value }
    : {};
}
function adaptAchievement(id: string, raw: unknown): Achievement | undefined {
  if (!isPlainObject(raw) || raw.id !== id) return undefined;
  const name = readText(raw.name);
  if (!name) return undefined;
  const expectedImage = `https://assets.tarkov.dev/achievement-${id}-icon.webp`;
  return {
    id,
    name,
    description: readText(raw.description),
    hidden: raw.hidden === true,
    rarity: readText(raw.normalizedRarity),
    ...playerCompletion(raw.adjustedPlayersCompletedPercent),
    ...(raw.imageLink === expectedImage ? { imageLink: expectedImage } : {}),
  };
}
export function adaptAchievementCatalog(source: unknown): Achievement[] {
  if (!isPlainObject(source)) return [];
  return Object.entries(source)
    .filter(([id]) => isAchievementId(id))
    .flatMap(([id, entry]) => adaptAchievement(id, entry) ?? []);
}
