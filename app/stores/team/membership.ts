/**
 * Pure team membership rules shared by the team store and the team membership UI.
 *
 * Nothing here reads stores, Supabase or timers; callers pass the current values in so each
 * decision stays testable on its own.
 */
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
