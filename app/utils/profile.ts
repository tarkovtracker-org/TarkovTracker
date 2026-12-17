import type { SupporterStatus } from '@/composables/useSupporter';
import {
  GAME_MODE_VALUES,
  getGameModeSeasonNumber,
  isGameMode,
  type GameMode,
} from '@/utils/constants';
import type { SupabaseClient } from '@supabase/supabase-js';
const PUBLIC_PROFILE_PATH =
  /^\/profile\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89ab][0-9a-fA-F]{3}-[0-9a-fA-F]{12}\/(?:pvp|pve|seasonal)$(?![\s\S])/;
// Cloudflare decodes unreserved characters before routing. Apply the same rule to raw paths.
const normalizeUnreserved = (pathname: string): string =>
  pathname.replace(/%([0-9a-f]{2})/gi, (encoded, hex: string) => {
    const decoded = String.fromCharCode(Number.parseInt(hex, 16));
    return /^[a-z0-9._~-]$/i.test(decoded) ? decoded : encoded;
  });
export const isPublicProfileShellPath = (pathname: string): boolean => {
  return PUBLIC_PROFILE_PATH.test(normalizeUnreserved(pathname));
};
export const isHandleProfileShellPath = (pathname: string): boolean =>
  /^\/@(?=[a-z0-9_]*[a-z])[a-z0-9_]{3,24}(?:\/(?:pvp|pve|seasonal))?$(?![\s\S])/.test(pathname);
export type ProfileSupporterBadge = 'supporter' | 'active_subscriber';
export const normalizeProfileSupporterBadge = (value: unknown): ProfileSupporterBadge | null =>
  value === 'supporter' || value === 'active_subscriber' ? value : null;
export const getOwnProfileSupporterBadge = (
  supporter: SupporterStatus | null,
  hasActiveSubscriptionAccess: boolean
): ProfileSupporterBadge | null => {
  // The retention trigger clears has_ever_supported when a supporter is disqualified.
  if (!supporter?.hasEverSupported) return null;
  const subscribed =
    hasActiveSubscriptionAccess &&
    supporter.status === 'active' &&
    Boolean(supporter.stripeSubscriptionId);
  return subscribed ? 'active_subscriber' : 'supporter';
};
export type ProfileVisibilityRow = {
  game_mode: unknown;
  profile_public: unknown;
  season_number: unknown;
};
type ProfileVisibilityQueryResult = {
  data: ProfileVisibilityRow[] | null;
  error: unknown;
};
export const fetchProfileVisibilityRows = async (
  client: Pick<SupabaseClient, 'from'>,
  userId: string,
  modes?: GameMode[]
): Promise<ProfileVisibilityQueryResult> => {
  const baseModeQuery = client
    .from('user_game_mode_progress')
    .select('game_mode,season_number,profile_public')
    .eq('user_id', userId);
  return await (modes ? baseModeQuery.in('game_mode', modes) : baseModeQuery);
};
export type LoadedProfileVisibility =
  | { current: false }
  | { current: true; error: null; visibility: Record<GameMode, boolean> }
  | { current: true; error: unknown; visibility: null };
const createLoadedProfileVisibility = (
  result: ProfileVisibilityQueryResult,
  current: boolean
): LoadedProfileVisibility => {
  if (!current) return { current: false };
  if (result.error) return { current: true, error: result.error, visibility: null };
  return {
    current: true,
    error: null,
    visibility: collectProfileVisibility(result.data),
  };
};
export const isCurrentProfileVisibilityRequest = (
  requestId: number,
  latestRequestId: number,
  requestedUserId: string,
  currentUserId: string | null | undefined
): boolean => requestId === latestRequestId && requestedUserId === currentUserId;
const isActiveProfileVisibilityRow = (
  row: ProfileVisibilityRow
): row is ProfileVisibilityRow & { game_mode: GameMode } =>
  isGameMode(row.game_mode) && row.season_number === getGameModeSeasonNumber(row.game_mode);
export const createProfileVisibility = (): Record<GameMode, boolean> =>
  Object.fromEntries(GAME_MODE_VALUES.map((mode) => [mode, false])) as Record<GameMode, boolean>;
export const collectProfileVisibility = (
  rows: ProfileVisibilityRow[] | null | undefined
): Record<GameMode, boolean> => {
  const visibility = createProfileVisibility();
  for (const row of rows ?? []) {
    if (isActiveProfileVisibilityRow(row)) visibility[row.game_mode] = row.profile_public === true;
  }
  return visibility;
};
export const loadCurrentProfileVisibility = async (
  fetchRows: () => PromiseLike<ProfileVisibilityQueryResult>,
  isCurrent: () => boolean
): Promise<LoadedProfileVisibility> => {
  try {
    return createLoadedProfileVisibility(await fetchRows(), isCurrent());
  } catch (error) {
    return createLoadedProfileVisibility({ data: null, error }, isCurrent());
  }
};
