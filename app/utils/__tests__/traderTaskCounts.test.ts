import { describe, expect, it } from 'vitest';
import {
  countsHiddenTasksInView,
  excludesInvalidTasksInView,
  matchesTaskFaction,
  matchesUserTraderView,
  type UserTaskState,
} from '@/utils/traderTaskCounts';
import type { TaskSecondaryView } from '@/types/taskFilter';
const state = (overrides: Partial<UserTaskState> = {}): UserTaskState => ({
  isUnlocked: false,
  isCompleted: false,
  isFailed: false,
  ...overrides,
});
describe('traderTaskCounts', () => {
  it.each([
    ['all', state(), true],
    ['available', state({ isUnlocked: true }), true],
    ['available', state({ isUnlocked: true, isCompleted: true }), false],
    ['available', state(), false],
    ['locked', state(), true],
    ['locked', state({ isUnlocked: true }), false],
    ['locked', state({ isFailed: true }), false],
    ['completed', state({ isCompleted: true }), true],
    ['completed', state({ isCompleted: true, isFailed: true }), false],
    ['failed', state({ isFailed: true }), true],
    ['failed', state({ isCompleted: true }), false],
  ] as const)('matches a %s user view for %o', (view, taskState, expected) => {
    expect(matchesUserTraderView(view, taskState)).toBe(expected);
  });
  it('never matches an unknown view', () => {
    expect(matchesUserTraderView('unknown' as TaskSecondaryView, state())).toBe(false);
  });
  it('counts hidden tasks only in finished views', () => {
    expect(
      ['all', 'available', 'locked', 'completed', 'failed'].filter(countsHiddenTasksInView)
    ).toEqual(['completed', 'failed']);
  });
  it('drops invalid tasks only from to-do views', () => {
    expect(
      ['all', 'available', 'locked', 'completed', 'failed'].filter(excludesInvalidTasksInView)
    ).toEqual(['available', 'locked']);
  });
  it.each([
    ['Any', 'USEC', true],
    ['USEC', 'USEC', true],
    ['BEAR', 'USEC', false],
    [undefined, undefined, true],
    [undefined, 'USEC', true],
    ['', 'BEAR', true],
    ['BEAR', undefined, false],
  ] as const)('matches task faction %s against team faction %s', (task, team, expected) => {
    expect(matchesTaskFaction(task, team)).toBe(expected);
  });
});
