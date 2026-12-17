import type { PersistedPreferencesState } from '@/stores/preferences/sanitizers';
import type { PersistedPreferencesSnapshot } from '@/stores/usePreferences';
// Pure decisions behind the preferences sync plugin's auth watcher.
type SessionWatchValue = readonly [loggedIn: boolean, userId: string | null];
export type PreferencesSessionTransition = {
  /** Raw user id from the auth state, used to scope local snapshot reads. */
  userId: string | null;
  /** The signed-in user id, or null while signed out. */
  activeUserId: string | null;
  previousUserId: string | null;
  isInitialRun: boolean;
};
export type ActivePreferencesSessionTransition = PreferencesSessionTransition & {
  activeUserId: string;
};
export type PreferencesRow = Record<string, unknown>;
export type RemotePreferencesOutcome = {
  shouldApplyShareVisibilityDefaults: boolean;
  shouldSyncLocalStateToRemote: boolean;
  localeOverrideToRestore: string | null;
};
const resolveActiveUserId = (loggedIn: boolean, userId: string | null): string | null =>
  loggedIn && userId ? userId : null;
export const describeSessionTransition = (
  [loggedIn, userId]: SessionWatchValue,
  previous: SessionWatchValue | undefined
): PreferencesSessionTransition => ({
  userId,
  activeUserId: resolveActiveUserId(loggedIn, userId),
  previousUserId: previous?.[1] ?? null,
  isInitialRun: previous === undefined,
});
export const isActiveSession = (
  session: PreferencesSessionTransition
): session is ActivePreferencesSessionTransition => session.activeUserId !== null;
export const isAccountSwitch = (session: ActivePreferencesSessionTransition): boolean =>
  Boolean(session.previousUserId) && session.previousUserId !== session.activeUserId;
/** Guest or in-memory preferences may seed a first sign-in, never an account switch. */
export const canUseGuestFallback = (session: PreferencesSessionTransition): boolean =>
  session.activeUserId !== null && session.previousUserId === null;
export const selectOwnerSnapshot = (
  activeUserId: string | null,
  snapshot: PersistedPreferencesSnapshot | null
): PersistedPreferencesSnapshot | null =>
  activeUserId && snapshot?.ownerUserId === activeUserId ? snapshot : null;
export const readSnapshotState = (
  snapshot: PersistedPreferencesSnapshot | null
): PersistedPreferencesState | null => snapshot?.state ?? null;
export const resolveSnapshotPersistedAt = (
  ownerSnapshot: PersistedPreferencesSnapshot | null,
  guestSnapshot: PersistedPreferencesSnapshot | null
): number | null | undefined => ownerSnapshot?.persistedAt ?? guestSnapshot?.persistedAt;
const parseTimestamp = (value: unknown): number | null => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return null;
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
};
const isUsableTimestamp = (value: number | null | undefined): value is number =>
  typeof value === 'number' && !Number.isNaN(value);
/**
 * Timestamped local preferences win when they are newer than the remote row or when the remote
 * row has no usable updated_at. Local preferences without a timestamp never win.
 */
const shouldPreferLocalState = (
  persistedAt: number | null | undefined,
  row: PreferencesRow
): boolean => {
  if (!isUsableTimestamp(persistedAt)) {
    return false;
  }
  const remoteUpdatedAt = parseTimestamp(row.updated_at);
  return remoteUpdatedAt === null || persistedAt > remoteUpdatedAt;
};
export const shouldKeepLocalState = (
  restoreState: PersistedPreferencesState | null,
  persistedAt: number | null | undefined,
  row: PreferencesRow
): boolean => Boolean(restoreState) && shouldPreferLocalState(persistedAt, row);
const normalizeLocaleOverride = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmedLocaleOverride = value.trim();
  return trimmedLocaleOverride.length > 0 ? trimmedLocaleOverride : null;
};
const isExplicitLocaleOverrideClear = (row: PreferencesRow): boolean =>
  Object.prototype.hasOwnProperty.call(row, 'locale_override') && row.locale_override === null;
/**
 * After a remote row is applied, the local locale is restored only when the row carries no usable
 * locale. An explicit `locale_override: null` is a deliberate clear and is kept.
 */
export const resolveLocaleOverrideToRestore = (
  row: PreferencesRow,
  restoreState: PersistedPreferencesState | null
): string | null => {
  if (isExplicitLocaleOverrideClear(row) || normalizeLocaleOverride(row.locale_override)) {
    return null;
  }
  return normalizeLocaleOverride(restoreState?.localeOverride);
};
export const isPreferencesLoadError = (error: { code?: string } | null): boolean =>
  Boolean(error && error.code !== 'PGRST116');
export const buildMissingRowOutcome = (
  restoreState: PersistedPreferencesState | null
): RemotePreferencesOutcome => ({
  shouldApplyShareVisibilityDefaults: !restoreState,
  shouldSyncLocalStateToRemote: Boolean(restoreState),
  localeOverrideToRestore: null,
});
export const buildKeepLocalOutcome = (): RemotePreferencesOutcome => ({
  shouldApplyShareVisibilityDefaults: false,
  shouldSyncLocalStateToRemote: true,
  localeOverrideToRestore: null,
});
export const buildRemoteRowOutcome = (
  localeOverrideToRestore: string | null
): RemotePreferencesOutcome => ({
  shouldApplyShareVisibilityDefaults: false,
  shouldSyncLocalStateToRemote: false,
  localeOverrideToRestore,
});
