import { describe, expect, it } from 'vitest';
import {
  buildKeepLocalOutcome,
  buildMissingRowOutcome,
  buildRemoteRowOutcome,
  canUseGuestFallback,
  describeSessionTransition,
  isAccountSwitch,
  isActiveSession,
  isPreferencesLoadError,
  readSnapshotState,
  resolveLocaleOverrideToRestore,
  resolveSnapshotPersistedAt,
  selectOwnerSnapshot,
  shouldKeepLocalState,
  type ActivePreferencesSessionTransition,
} from '@/stores/preferences/syncReconciliation';
const LOCAL_AT = Date.parse('2026-03-19T15:52:10.000Z');
const snapshot = (ownerUserId: string | null, persistedAt?: number | null) => ({
  ownerUserId,
  persistedAt,
  state: { localeOverride: 'de' },
});
const activeSession = (
  activeUserId: string,
  previousUserId: string | null
): ActivePreferencesSessionTransition => ({
  userId: activeUserId,
  activeUserId,
  previousUserId,
  isInitialRun: false,
});
describe('describeSessionTransition', () => {
  it('describes the initial run', () => {
    expect(describeSessionTransition([true, 'user-1'], undefined)).toEqual({
      userId: 'user-1',
      activeUserId: 'user-1',
      previousUserId: null,
      isInitialRun: true,
    });
  });
  it.each([
    [[false, 'user-1'] as const, null],
    [[true, null] as const, null],
    [[true, ''] as const, null],
    [[true, 'user-2'] as const, 'user-2'],
  ])('derives the active user from %o', (current, activeUserId) => {
    expect(describeSessionTransition(current, [true, 'user-1']).activeUserId).toBe(activeUserId);
  });
  it('keeps the raw and previous user ids', () => {
    expect(describeSessionTransition([false, 'user-2'], [true, 'user-1'])).toEqual({
      userId: 'user-2',
      activeUserId: null,
      previousUserId: 'user-1',
      isInitialRun: false,
    });
  });
});
describe('session predicates', () => {
  it('detects an active session', () => {
    expect(isActiveSession(describeSessionTransition([true, 'user-1'], undefined))).toBe(true);
    expect(isActiveSession(describeSessionTransition([false, null], undefined))).toBe(false);
  });
  it('treats only a different previous account as an account switch', () => {
    expect(isAccountSwitch(activeSession('user-2', 'user-1'))).toBe(true);
    expect(isAccountSwitch(activeSession('user-1', 'user-1'))).toBe(false);
    expect(isAccountSwitch(activeSession('user-1', null))).toBe(false);
    expect(isAccountSwitch(activeSession('user-1', ''))).toBe(false);
  });
  it('allows the guest fallback only for a first sign-in', () => {
    expect(canUseGuestFallback(activeSession('user-1', null))).toBe(true);
    expect(canUseGuestFallback(activeSession('user-1', 'user-1'))).toBe(false);
    expect(canUseGuestFallback(describeSessionTransition([false, null], undefined))).toBe(false);
  });
});
describe('local snapshot selection', () => {
  it('selects a snapshot only for its signed-in owner', () => {
    const owned = snapshot('user-1');
    expect(selectOwnerSnapshot('user-1', owned)).toBe(owned);
    expect(selectOwnerSnapshot('user-2', owned)).toBeNull();
    expect(selectOwnerSnapshot(null, snapshot(null))).toBeNull();
    expect(selectOwnerSnapshot('user-1', null)).toBeNull();
  });
  it('reads snapshot state', () => {
    expect(readSnapshotState(snapshot('user-1'))).toEqual({ localeOverride: 'de' });
    expect(readSnapshotState(null)).toBeNull();
  });
  it('prefers the owner timestamp over the guest timestamp', () => {
    expect(resolveSnapshotPersistedAt(snapshot('user-1', 1), snapshot(null, 2))).toBe(1);
    expect(resolveSnapshotPersistedAt(snapshot('user-1', null), snapshot(null, 2))).toBe(2);
    expect(resolveSnapshotPersistedAt(null, snapshot(null, 2))).toBe(2);
    expect(resolveSnapshotPersistedAt(null, null)).toBeUndefined();
  });
});
describe('shouldKeepLocalState', () => {
  const localState = { streamerMode: true };
  it.each([
    ['2026-03-19T15:52:00.000Z', true],
    ['2026-03-19T15:52:10.000Z', false],
    ['2026-03-19T15:53:00.000Z', false],
  ])('compares the local timestamp with remote updated_at %s', (updatedAt, expected) => {
    expect(shouldKeepLocalState(localState, LOCAL_AT, { updated_at: updatedAt })).toBe(expected);
  });
  it.each([
    [{}],
    [{ updated_at: '' }],
    [{ updated_at: '   ' }],
    [{ updated_at: 'bad' }],
    [{ updated_at: 1 }],
  ])('keeps timestamped local state when the remote timestamp is unusable: %o', (row) => {
    expect(shouldKeepLocalState(localState, LOCAL_AT, row)).toBe(true);
  });
  it.each([null, undefined, Number.NaN])(
    'never keeps local state without a usable local timestamp (%s)',
    (persistedAt) => {
      expect(shouldKeepLocalState(localState, persistedAt, {})).toBe(false);
    }
  );
  it('never keeps local state when there is none', () => {
    expect(shouldKeepLocalState(null, LOCAL_AT, {})).toBe(false);
  });
});
describe('resolveLocaleOverrideToRestore', () => {
  const restoreState = { localeOverride: ' de ' };
  it('keeps an explicit remote clear', () => {
    expect(resolveLocaleOverrideToRestore({ locale_override: null }, restoreState)).toBeNull();
  });
  it('keeps a usable remote locale', () => {
    expect(resolveLocaleOverrideToRestore({ locale_override: 'fr' }, restoreState)).toBeNull();
  });
  it.each([
    [{}],
    [{ locale_override: '  ' }],
    [{ locale_override: 7 }],
    [{ locale_override: undefined }],
  ])('restores the trimmed local locale for row %o', (row) => {
    expect(resolveLocaleOverrideToRestore(row, restoreState)).toBe('de');
  });
  it('restores nothing when there is no usable local locale', () => {
    expect(resolveLocaleOverrideToRestore({}, null)).toBeNull();
    expect(resolveLocaleOverrideToRestore({}, { localeOverride: '  ' })).toBeNull();
    expect(resolveLocaleOverrideToRestore({}, { localeOverride: null })).toBeNull();
  });
});
describe('remote load outcomes', () => {
  it('treats only non-PGRST116 errors as load failures', () => {
    expect(isPreferencesLoadError(null)).toBe(false);
    expect(isPreferencesLoadError({ code: 'PGRST116' })).toBe(false);
    expect(isPreferencesLoadError({ code: 'PGRST999' })).toBe(true);
    expect(isPreferencesLoadError({})).toBe(true);
  });
  it('seeds private defaults for a brand-new account and uploads restored local state', () => {
    expect(buildMissingRowOutcome(null)).toEqual({
      shouldApplyShareVisibilityDefaults: true,
      shouldSyncLocalStateToRemote: false,
      localeOverrideToRestore: null,
    });
    expect(buildMissingRowOutcome({ streamerMode: true })).toEqual({
      shouldApplyShareVisibilityDefaults: false,
      shouldSyncLocalStateToRemote: true,
      localeOverrideToRestore: null,
    });
  });
  it('builds keep-local and remote-row outcomes', () => {
    expect(buildKeepLocalOutcome()).toEqual({
      shouldApplyShareVisibilityDefaults: false,
      shouldSyncLocalStateToRemote: true,
      localeOverrideToRestore: null,
    });
    expect(buildRemoteRowOutcome('de')).toEqual({
      shouldApplyShareVisibilityDefaults: false,
      shouldSyncLocalStateToRemote: false,
      localeOverrideToRestore: 'de',
    });
  });
});
