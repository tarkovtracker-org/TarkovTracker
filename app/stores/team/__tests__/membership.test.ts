import { describe, expect, it, vi } from 'vitest';
import {
  assertTeamMutationSucceeded,
  canShareMembersRead,
  departedTeammateIds,
  isActiveSeasonProgressEvent,
  isTrackedTeammate,
  localMemberProfile,
  localProfileMatches,
  MEMBERS_REFRESH_THROTTLE_MS,
  shouldThrottleMembersRefresh,
  signedInUserId,
  teammateIdsFor,
  teammateProfileAcceptsMode,
  teamMutationErrorMessage,
  type LocalProgressSnapshot,
} from '@/stores/team/membership';
import { ACTIVE_SEASON_NUMBER, GAME_MODES } from '@/utils/constants';
import type { MemberProfile } from '@/types/tarkov';
describe('roster refresh rules', () => {
  it.each([
    ['a signed-in user', { id: 'user-1', loggedIn: true }, 'user-1'],
    ['a signed-out session', { id: 'user-1', loggedIn: false }, null],
    ['a session without an id', { id: null, loggedIn: true }, null],
    ['a session with an empty id', { id: '', loggedIn: true }, null],
    ['a missing user', undefined, null],
    ['a null user', null, null],
  ])('resolves the roster viewer for %s', (_label, user, expected) => {
    expect(signedInUserId(user)).toBe(expected);
  });
  it.each([
    ['the selected team', 'team-1', 'team-1', true],
    ['another selected team', 'team-1', 'team-2', false],
    ['no selected team', 'team-1', null, false],
    ['an empty selected team', '', '', false],
  ])('shares a running read with %s', (_label, readTeamId, selectedTeamId, expected) => {
    expect(canShareMembersRead(readTeamId, selectedTeamId)).toBe(expected);
  });
  it('throttles only unforced refreshes inside the spacing window', () => {
    const lastRefreshAt = 10_000;
    const insideWindow = lastRefreshAt + MEMBERS_REFRESH_THROTTLE_MS - 1;
    const atWindowEnd = lastRefreshAt + MEMBERS_REFRESH_THROTTLE_MS;
    expect(MEMBERS_REFRESH_THROTTLE_MS).toBe(2000);
    expect(shouldThrottleMembersRefresh(false, lastRefreshAt, insideWindow)).toBe(true);
    expect(shouldThrottleMembersRefresh(false, lastRefreshAt, atWindowEnd)).toBe(false);
    expect(shouldThrottleMembersRefresh(true, lastRefreshAt, insideWindow)).toBe(false);
    expect(shouldThrottleMembersRefresh(false, 0, insideWindow)).toBe(false);
  });
});
describe('teammate store reconciliation', () => {
  it('lists every member except the viewer in roster order', () => {
    expect(teammateIdsFor(['c', 'self', 'a', 'self'], 'self')).toEqual(['c', 'a']);
    expect(teammateIdsFor(['c', 'a'], undefined)).toEqual(['c', 'a']);
  });
  it.each([null, undefined])('treats a %s roster as empty', (members) => {
    expect(teammateIdsFor(members, 'self')).toEqual([]);
  });
  it('lists tracked teammates that left the roster in tracking order', () => {
    expect(departedTeammateIds(['b', 'a', 'c'], ['c', 'd'])).toEqual(['b', 'a']);
    expect(departedTeammateIds([], ['c'])).toEqual([]);
    expect(departedTeammateIds(['a'], [])).toEqual(['a']);
  });
});
describe('viewer profile mirroring', () => {
  const snapshot: LocalProgressSnapshot = {
    displayName: 'Viewer',
    gameEdition: 3,
    level: 15,
    mode: GAME_MODES.PVP,
    tasksCompleted: 2,
  };
  const mirrored: MemberProfile = {
    displayName: 'Viewer',
    gameEdition: 3,
    gameMode: GAME_MODES.PVP,
    level: 15,
    tasksCompleted: 2,
  };
  it('builds the roster card profile from local progress', () => {
    expect(localMemberProfile(snapshot)).toEqual(mirrored);
    expect(Object.keys(localMemberProfile(snapshot))).toEqual([
      'displayName',
      'gameEdition',
      'level',
      'tasksCompleted',
      'gameMode',
    ]);
  });
  it('matches a profile that already shows the progress, ignoring the edition', () => {
    expect(localProfileMatches(mirrored, snapshot)).toBe(true);
    expect(localProfileMatches({ ...mirrored, gameEdition: 5 }, snapshot)).toBe(true);
  });
  it.each([
    ['a missing profile', undefined],
    ['another display name', { ...mirrored, displayName: 'Renamed' }],
    ['another level', { ...mirrored, level: 16 }],
    ['another completed task count', { ...mirrored, tasksCompleted: 3 }],
    ['another mode', { ...mirrored, gameMode: GAME_MODES.PVE }],
    ['no mode', { ...mirrored, gameMode: undefined }],
  ])('does not match %s', (_label, profile) => {
    expect(localProfileMatches(profile, snapshot)).toBe(false);
  });
});
describe('teammate progress event filters', () => {
  it.each([
    ['a tracked teammate', ['viewer', 'mate'], 'mate', true],
    ['the viewer', ['viewer', 'mate'], 'viewer', false],
    ['a user outside the roster', ['viewer', 'mate'], 'outsider', false],
    ['a missing user id', ['viewer', 'mate'], null, false],
    ['a missing roster', undefined, 'mate', false],
  ])('tracks %s', (_label, members, userId, expected) => {
    expect(isTrackedTeammate(members, 'viewer', userId)).toBe(expected);
  });
  it.each([
    ['PvP season 0', { game_mode: GAME_MODES.PVP, season_number: 0 }, true],
    ['PvE season 0', { game_mode: GAME_MODES.PVE, season_number: 0 }, true],
    [
      'the active Seasonal season',
      { game_mode: GAME_MODES.SEASONAL, season_number: ACTIVE_SEASON_NUMBER },
      true,
    ],
    [
      'an older Seasonal season',
      { game_mode: GAME_MODES.SEASONAL, season_number: ACTIVE_SEASON_NUMBER - 1 },
      false,
    ],
    ['a Seasonal row without a season', { game_mode: GAME_MODES.SEASONAL }, false],
    ['a PvP row for a season', { game_mode: GAME_MODES.PVP, season_number: 1 }, false],
    ['the upstream Seasonal mode name', { game_mode: 'pvp-season', season_number: 0 }, false],
    ['a missing mode', { season_number: 0 }, false],
  ])('accepts %s only when it is the active pair', (_label, row, expected) => {
    expect(isActiveSeasonProgressEvent(row)).toBe(expected);
  });
  it.each([
    ['a profile pinned to the same mode', { gameMode: GAME_MODES.PVP }, true],
    ['a profile pinned to another mode', { gameMode: GAME_MODES.PVE }, false],
    ['a profile without a mode', {}, true],
    ['a missing profile', undefined, true],
  ])('lets %s show a PvP event', (_label, pinned, expected) => {
    const profile = pinned && ({ ...pinned } as MemberProfile);
    expect(teammateProfileAcceptsMode(profile, GAME_MODES.PVP)).toBe(expected);
  });
});
describe('team mutation outcomes', () => {
  it('accepts a successful mutation without reading the fallback message', () => {
    const fallback = vi.fn(() => 'fallback');
    expect(() =>
      assertTeamMutationSucceeded({ message: 'ignored', success: true }, fallback)
    ).not.toThrow();
    expect(fallback).not.toHaveBeenCalled();
  });
  it('throws the message the Edge Function sent with a rejection', () => {
    const fallback = vi.fn(() => 'fallback');
    expect(() =>
      assertTeamMutationSucceeded({ message: 'Team is full', success: false }, fallback)
    ).toThrow(new Error('Team is full'));
    expect(fallback).not.toHaveBeenCalled();
  });
  it.each([
    ['a rejection without a message', { success: false }],
    ['a rejection with an empty message', { message: '', success: false }],
    ['a missing response', undefined],
    ['a null response', null],
  ])('throws the fallback message for %s', (_label, result) => {
    expect(() => assertTeamMutationSucceeded(result, () => 'Failed to join team')).toThrow(
      new Error('Failed to join team')
    );
  });
  it.each([
    ['an error message', new Error('Invite expired'), 'Invite expired'],
    [
      'a response body message behind an empty error message',
      Object.assign(new Error(''), { data: { message: 'Code mismatch' } }),
      'Code mismatch',
    ],
    ['a plain object message', { message: 'Not the team owner' }, 'Not the team owner'],
    ['a plain response body message', { data: { message: 'Cooldown active' } }, 'Cooldown active'],
    ['the raw value without a null response body', { data: null }, '[object Object]'],
    ['the error name of an empty error', new Error(''), 'Error'],
    ['a thrown string', 'offline', 'offline'],
    ['an empty thrown string', '', ''],
    ['a thrown number', 0, '0'],
    ['undefined', undefined, 'undefined'],
    ['null', null, 'null'],
  ])('maps %s to the reported message', (_label, failure, message) => {
    expect(teamMutationErrorMessage(failure)).toBe(message);
  });
});
