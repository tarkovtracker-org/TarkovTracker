import { API_TOKEN_PREFIXES, LIMITS, type GameMode } from '@/utils/constants';
// The database and API gateway enforce the same rule; names saved before it are treated as unset.
const DISPLAY_NAME_PATTERN = new RegExp(`^[A-Za-z0-9_-]{1,${LIMITS.DISPLAY_NAME_MAX_LENGTH}}$`);
/** The trimmed name when it follows the display-name rule, otherwise `null`. */
export const sanitizeDisplayName = (value: unknown): string | null => {
  const name = typeof value === 'string' ? value.trim() : '';
  return DISPLAY_NAME_PATTERN.test(name) ? name : null;
};
/**
 * Generated name for a player who has not chosen one, matching the API gateway. Never fall back to
 * the login account's provider name or email: teammates can read display names.
 */
export const getDefaultDisplayName = (mode: GameMode, userId: string): string =>
  `${API_TOKEN_PREFIXES[mode].slice(0, -1)}-PMC-${userId.substring(0, 6)}`;
