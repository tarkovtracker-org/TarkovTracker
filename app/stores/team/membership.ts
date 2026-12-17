/**
 * Pure team membership rules shared by the team store and the team membership UI.
 *
 * Nothing here reads stores, Supabase or timers; callers pass the current values in so each
 * decision stays testable on its own.
 */
import { getGameModeSeasonNumber, isGameMode, type GameMode } from '@/utils/constants';
import type { SupabaseUser } from '@/types/supabase-plugin';
import type { MemberProfile } from '@/types/tarkov';
/** Minimum spacing between unforced roster reads. */
export const MEMBERS_REFRESH_THROTTLE_MS = 2000;
/** The viewer a roster read runs for: a signed-in session that carries a user id. */
export const signedInUserId = (
  user: Pick<SupabaseUser, 'id' | 'loggedIn'> | null | undefined
): string | null => (user?.loggedIn && user.id) || null;
/** A running roster read can be shared only while its team is still the selected one. */
export const canShareMembersRead = (readTeamId: string, selectedTeamId: string | null): boolean =>
  Boolean(selectedTeamId) && readTeamId === selectedTeamId;
/** Unforced reads are skipped while the previous read finished too recently. */
export const shouldThrottleMembersRefresh = (
  force: boolean,
  lastRefreshAt: number,
  now: number
): boolean => !force && now - lastRefreshAt < MEMBERS_REFRESH_THROTTLE_MS;
/** Roster members other than the viewer, in roster order. */
export const teammateIdsFor = (
  members: readonly string[] | null | undefined,
  viewerId: string | null | undefined
): string[] => members?.filter((member) => member !== viewerId) || [];
/** Tracked teammates that are no longer on the roster, in tracking order. */
export const departedTeammateIds = (
  trackedIds: readonly string[],
  teammateIds: readonly string[]
): string[] => trackedIds.filter((teammateId) => !teammateIds.includes(teammateId));
/** The viewer's own progress as their roster card shows it. */
export type LocalProgressSnapshot = {
  mode: GameMode;
  displayName: string | null;
  gameEdition: number;
  level: number | null;
  tasksCompleted: number;
};
const MIRRORED_PROFILE_FIELDS = ['displayName', 'level', 'tasksCompleted'] as const;
/**
 * Whether the viewer's roster card already shows this progress. The edition is not compared,
 * so an edition-only change leaves the card as it is.
 */
export const localProfileMatches = (
  profile: MemberProfile | undefined,
  snapshot: LocalProgressSnapshot
): boolean =>
  !!profile &&
  MIRRORED_PROFILE_FIELDS.every((field) => profile[field] === snapshot[field]) &&
  profile.gameMode === snapshot.mode;
export const localMemberProfile = (snapshot: LocalProgressSnapshot): MemberProfile => ({
  displayName: snapshot.displayName,
  gameEdition: snapshot.gameEdition,
  level: snapshot.level,
  tasksCompleted: snapshot.tasksCompleted,
  gameMode: snapshot.mode,
});
/** A teammate we currently track, and never the viewer's own row. */
export const isTrackedTeammate = (
  members: string[] | undefined,
  viewerId: string | null | undefined,
  userId: string | null
): userId is string => userId !== null && userId !== viewerId && members?.includes(userId) === true;
/** Rejects events for a mode/season pair that is not the active one. */
export const isActiveSeasonProgressEvent = (data: Record<string, unknown>): boolean => {
  const mode = data.game_mode;
  if (!isGameMode(mode)) return false;
  const expectedSeason = getGameModeSeasonNumber(mode);
  return data.season_number === expectedSeason;
};
/**
 * Keeps a profile pinned to the mode it was resolved for.
 *
 * A teammate is displayed in one game mode at a time, so an event for the other
 * mode must not overwrite the mode currently shown.
 */
export const teammateProfileAcceptsMode = (
  profile: MemberProfile | undefined,
  mode: GameMode
): boolean => !profile?.gameMode || profile.gameMode === mode;
/** Response envelope of the team membership Edge Functions (`team-join`, `team-kick`). */
export type TeamMutationResult = { success?: boolean; message?: string };
type TeamMutationError = { message?: string; data?: { message?: string } | null };
/**
 * Throws a rejected team mutation as an `Error`, so callers report it through the same catch
 * path as a failed request. `fallbackMessage` is read only when the function sent no message.
 */
export const assertTeamMutationSucceeded = (
  result: TeamMutationResult | null | undefined,
  fallbackMessage: () => string
): void => {
  const outcome: TeamMutationResult = result ?? {};
  if (outcome.success) return;
  throw new Error(outcome.message || fallbackMessage());
};
const backendErrorMessage = (error: TeamMutationError): string | undefined =>
  error.message || error.data?.message;
/** A failed team mutation's own message, then the response body's, then the raw value. */
export const teamMutationErrorMessage = (err: unknown): string =>
  backendErrorMessage((err ?? {}) as TeamMutationError) || String(err);
