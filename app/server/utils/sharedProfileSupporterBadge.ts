import { createLogger } from '@/server/utils/logger';
import { normalizeProfileSupporterBadge, type ProfileSupporterBadge } from '@/utils/profile';
import type { GameMode } from '@/utils/constants';
type BadgeResult = {
  supporterBadge: ProfileSupporterBadge;
  christmas2026?: true;
  founderChristmas2026?: true;
};
const logger = createLogger('SharedProfileSupporterBadge');
type RestFetch = (path: string, timeoutMs?: number) => Promise<Response>;
export const loadSharedProfileSupporterBadge = async (
  restFetch: RestFetch,
  userId: string,
  mode: GameMode,
  seasonNumber: number,
  founderChristmas2026 = false
): Promise<BadgeResult | null> => {
  try {
    // Consent, Streamer Mode, and mode visibility are checked on every request, even on cache hits.
    const response = await restFetch(
      `shared_profile_supporter_badges?select=badge,christmas_2026&user_id=eq.${userId}&game_mode=eq.${mode}&season_number=eq.${seasonNumber}&limit=1`,
      1000
    );
    if (!response.ok) {
      logger.warn('Supporter badge lookup returned an unsuccessful response', {
        status: response.status,
      });
      return null;
    }
    const rows = (await response.json()) as unknown;
    if (!Array.isArray(rows)) throw new TypeError('Unexpected supporter badge response');
    const supporterBadge = normalizeProfileSupporterBadge(rows[0]?.badge);
    if (!supporterBadge) return null;
    const result: BadgeResult = { supporterBadge };
    if (rows[0].christmas_2026 === true) result.christmas2026 = true;
    if (founderChristmas2026) result.founderChristmas2026 = true;
    return result;
  } catch (error) {
    logger.warn('Supporter badge lookup failed', {
      error: error instanceof Error ? error.name : 'unknown',
      status: (error as { statusCode?: number } | null)?.statusCode,
    });
    return null;
  }
};
export const withSharedProfileSupporterBadge = <T extends object>(
  payload: T,
  badge: BadgeResult | null
) => (badge ? { ...payload, ...badge } : payload);
