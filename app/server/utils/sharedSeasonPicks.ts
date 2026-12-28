import { GAME_MODES, type GameMode } from '@/utils/constants';
import { sanitizeProfileCustomization } from '@/utils/profileAppearance';
import { picksBySeason } from '@/utils/seasonPicks';
import type { loadSharedProfileAppearance } from '@/server/utils/sharedProfileAppearance';
type RestFetch = (path: string, timeoutMs?: number) => Promise<Response>;
const PICKS_TIMEOUT_MS = 600;
/** Imported in-game modifiers by season. A failed read leaves them out of the profile. */
export const loadSharedSeasonPicks = async (
  restFetch: RestFetch,
  userId: string,
  mode: GameMode
) => {
  if (mode !== GAME_MODES.SEASONAL) return {};
  try {
    const response = await restFetch(
      `season_modifier_picks?select=season,modifier_ids&user_id=eq.${userId}&limit=20`,
      PICKS_TIMEOUT_MS
    );
    return response.ok ? picksBySeason(await response.json()) : {};
  } catch {
    return {};
  }
};
/** Omits picks when there are none, the player hides them, or that setting could not be read. */
export const projectSharedSeasonPicks = (
  picks: Awaited<ReturnType<typeof loadSharedSeasonPicks>>,
  row: Awaited<ReturnType<typeof loadSharedProfileAppearance>>
) => {
  if (row === undefined || Object.keys(picks).length === 0) return {};
  const { hiddenModules } = sanitizeProfileCustomization(row?.appearance);
  return hiddenModules.includes('modifiers') ? {} : { seasonPicks: picks };
};
