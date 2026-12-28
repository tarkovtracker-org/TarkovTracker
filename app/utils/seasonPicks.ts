import { ACTIVE_SEASON_NUMBER } from '@/utils/constants';
import { isActiveSeasonTime } from '@/utils/season';
/** The personal modifiers a player chose in game for one season. Season-wide rules are left out. */
export interface SeasonPicks {
  season: number;
  ids: string[];
}
export type PicksBySeason = Record<number, string[]>;
const MAX_SEASON_PICKS = 256;
const isPickId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{24}$/.test(value);
/**
 * Tarkov.dev lists each season's rules for everyone beside the player's own picks. A rule that only
 * one season used proves which season a snapshot is from, even if its capture time does not.
 */
const SEASON_ONLY_RULES: Record<number, readonly string[]> = {
  1: [
    '69c41a86383fc5c9ad03f3d5',
    '69c41adf883efd5e3b09ccae',
    '69ce5d9296f3b267fa08f137',
    '69ce5e104e0a1c7ca20781c9',
    '69ce5eb3e4b79de94a0d78c8',
  ],
  2: [
    '6acc9ac83e6ce6f2e705a42d',
    '6acc9b82961ec842740c4ad7',
    '6acc9c0bab6ccf4ead084fb9',
    '6acc9d378a02617a5c0a5c2c',
    '6acc9d81bd0cb72e350ce7ac',
  ],
};
// No Insurance applied to everyone in both seasons.
const RULE_IDS = new Set(['69c41a19cd28c936320a7523', ...Object.values(SEASON_ONLY_RULES).flat()]);
/** Valid, unique modifier IDs, or undefined when the value is not a list. */
export function readModifierIds(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return [...new Set(value.filter(isPickId))].slice(0, MAX_SEASON_PICKS);
}
function seasonOf(ids: readonly string[], capturedAt: number | null): number | null {
  const match = Object.entries(SEASON_ONLY_RULES).find(([, rules]) =>
    rules.some((rule) => ids.includes(rule))
  );
  if (match) return Number(match[0]);
  return capturedAt !== null && isActiveSeasonTime(capturedAt) ? ACTIVE_SEASON_NUMBER : null;
}
/** A snapshot's personal picks, or null when it has none or its season cannot be proven. */
export function resolveSeasonPicks(
  ids: readonly string[] | undefined,
  capturedAt: number | null
): SeasonPicks | null {
  if (!ids) return null;
  const season = seasonOf(ids, capturedAt);
  const picks = ids.filter((id) => !RULE_IDS.has(id));
  return season === null || picks.length === 0 ? null : { season, ids: picks };
}
const isSeasonRow = (row: unknown): row is { season: number; modifier_ids: unknown } =>
  typeof row === 'object' && row !== null && Number.isSafeInteger(Reflect.get(row, 'season'));
/** Stored rows by season. Malformed rows and seasons without picks are left out. */
export function picksBySeason(rows: unknown): PicksBySeason {
  if (!Array.isArray(rows)) return {};
  return Object.fromEntries(
    rows
      .filter(isSeasonRow)
      .map((row) => [row.season, readModifierIds(row.modifier_ids) ?? []] as const)
      .filter(([, ids]) => ids.length > 0)
  );
}
const SHARE_PARAMS: Record<number, string> = { 1: 'kord', 2: 'untar' };
/** Planner link that opens these picks without saving them for the viewer. */
export const seasonPicksPath = (season: number, ids: Iterable<string>): string =>
  `/resources/seasonal-modifiers?${SHARE_PARAMS[season] ?? 'untar'}=${[...ids].join(',')}`;
export const samePicks = (left: readonly string[], right: readonly string[]): boolean => {
  const ids = new Set(left);
  return ids.size === new Set(right).size && right.every((id) => ids.has(id));
};
