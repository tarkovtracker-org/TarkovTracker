import { GAME_MODES, type GameMode } from '@/utils/constants';
import { picksBySeason } from '@/utils/seasonPicks';
import type { projectSharedProfileAppearance } from '@/server/utils/sharedProfileAppearance';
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
/** Omits picks when there are none or the player's published profile hides them. */
export const projectSharedSeasonPicks = (
  picks: Awaited<ReturnType<typeof loadSharedSeasonPicks>>,
  profile: ReturnType<typeof projectSharedProfileAppearance>
) => {
  const hidden = profile.appearance?.hiddenModules.includes('modifiers') === true;
  return hidden || Object.keys(picks).length === 0 ? {} : { seasonPicks: picks };
};
