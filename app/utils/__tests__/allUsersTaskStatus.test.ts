import { describe, expect, it } from 'vitest';
import {
  getAllUsersTraderRank,
  getUserTraderRank,
  matchesAllUsersView,
  type TeamTaskStatus,
} from '@/utils/allUsersTaskStatus';
const locked: TeamTaskStatus = {
  teamId: 'self',
  isUnlocked: false,
  isCompleted: false,
  isFailed: false,
};
const completed = { ...locked, teamId: 'teammate', isCompleted: true };
const available = { ...locked, isUnlocked: true };
const failed = { ...locked, teamId: 'teammate', isFailed: true };
describe('team task status', () => {
  it('requires all teammates to be locked for the Locked view', () => {
    expect(matchesAllUsersView('locked', [locked, completed], false)).toBe(false);
    expect(matchesAllUsersView('locked', [locked, { ...locked, teamId: 'teammate' }], false)).toBe(
      true
    );
  });
  it('keeps a mixed-status quest in each matching team view', () => {
    expect(matchesAllUsersView('available', [available, failed], false)).toBe(true);
    expect(matchesAllUsersView('failed', [available, failed], false)).toBe(true);
  });
  it('ranks available work ahead of locked, completed and failed trader tasks', () => {
    expect(getAllUsersTraderRank([available, failed], false)).toBe(0);
    expect(getAllUsersTraderRank([locked, completed], false)).toBe(1);
    expect(getAllUsersTraderRank([completed], false)).toBe(2);
    expect(getAllUsersTraderRank([failed], false)).toBe(3);
  });
  it('ranks a personal trader task by the same status order', () => {
    expect(getUserTraderRank({ ...available, isInvalid: false })).toBe(0);
    expect(getUserTraderRank({ ...available, isInvalid: true })).toBe(1);
    expect(getUserTraderRank({ ...completed, isInvalid: false })).toBe(2);
    expect(getUserTraderRank({ ...failed, isInvalid: false })).toBe(3);
  });
});
