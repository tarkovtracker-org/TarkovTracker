import { describe, expect, it } from 'vitest';
import {
  formatStandingReward,
  planCountDecrease,
  planCountIncrease,
  planCountSet,
  planCountToggle,
  resolveBlockedSources,
  resolveFailureSources,
  resolveTaskStateVisual,
  type StatusSourceLookup,
} from '@/features/tasks/taskCardView';
import type { Task, TaskObjective, TaskRequirement } from '@/types/tarkov';
const lookupFor = (
  successful: string[],
  tasks: Task[] = [],
  alternativeSourceIds: string[] = []
): StatusSourceLookup => ({
  alternativeSourceIds,
  getTaskById: (taskId) => tasks.find((task) => task.id === taskId),
  isTaskSuccessful: (taskId) => successful.includes(taskId),
});
const failCondition = (taskId: string, status: string[], name?: string): TaskObjective => ({
  id: `fail-${taskId}`,
  task: { id: taskId, name },
  status,
});
describe('resolveFailureSources', () => {
  it('lists successful fail-condition tasks with their trigger statuses', () => {
    const conditions = [
      failCondition('a', ['Complete'], 'Task A'),
      failCondition('b', ['complete', 'active', 'failed']),
    ];
    expect(resolveFailureSources(conditions, lookupFor(['a', 'b']))).toEqual([
      { id: 'a', name: 'Task A', triggerStatuses: ['completed'] },
      { id: 'b', name: 'b', triggerStatuses: ['completed', 'failed'] },
    ]);
  });
  it('skips conditions without a task, without a completion status, or not yet successful', () => {
    const conditions = [
      null,
      { id: 'no-task', status: ['complete'] },
      failCondition('failed-only', ['failed']),
      failCondition('pending', ['complete']),
    ] as unknown as TaskObjective[];
    expect(resolveFailureSources(conditions, lookupFor(['failed-only']))).toEqual([]);
    expect(resolveFailureSources(undefined, lookupFor([]))).toEqual([]);
  });
  it('merges repeated tasks, keeping the first name and every trigger status once', () => {
    const conditions = [
      failCondition('a', ['complete'], 'First name'),
      failCondition('a', ['complete', 'failed'], 'Second name'),
      failCondition('a', ['completed']),
    ];
    expect(resolveFailureSources(conditions, lookupFor(['a']))).toEqual([
      { id: 'a', name: 'First name', triggerStatuses: ['completed', 'failed'] },
    ]);
  });
  it('adds successful, named alternative sources after the fail conditions', () => {
    const tasks = [
      { id: 'alt', name: 'Alternative' },
      { id: 'a', name: 'Catalog name' },
      { id: 'nameless' },
    ];
    const lookup = lookupFor(['a', 'alt', 'nameless'], tasks, [
      'alt',
      'a',
      'nameless',
      'missing',
      'pending',
    ]);
    expect(resolveFailureSources([failCondition('a', ['complete', 'failed'])], lookup)).toEqual([
      { id: 'a', name: 'a', triggerStatuses: ['completed', 'failed'] },
      { id: 'alt', name: 'Alternative', triggerStatuses: ['completed'] },
    ]);
  });
});
describe('resolveBlockedSources', () => {
  const requirement = (taskId: string, status?: string[]): TaskRequirement => ({
    task: { id: taskId },
    status,
  });
  it('lists successful tasks that a failed-only prerequisite needed', () => {
    const tasks = [{ id: 'a', name: 'Task A' }];
    expect(
      resolveBlockedSources(
        [requirement('a', ['failed']), requirement('b', ['Failed'])],
        lookupFor(['a', 'b'], tasks)
      )
    ).toEqual([
      { id: 'a', name: 'Task A', triggerStatuses: ['completed'] },
      { id: 'b', name: 'b', triggerStatuses: ['completed'] },
    ]);
  });
  it('skips prerequisites that are not failed-only, not successful, or have no task id', () => {
    const requirements = [
      requirement('complete', ['complete']),
      requirement('mixed', ['failed', 'active']),
      requirement('default'),
      requirement('pending', ['failed']),
      { task: { id: '' }, status: ['failed'] },
    ];
    expect(
      resolveBlockedSources(requirements, lookupFor(['complete', 'mixed', 'default', '']))
    ).toEqual([]);
    expect(resolveBlockedSources(undefined, lookupFor([]))).toEqual([]);
  });
  it('appends named alternatives once, after the prerequisite sources', () => {
    const tasks = [
      { id: 'a', name: 'Task A' },
      { id: 'alt', name: 'Alternative' },
    ];
    const lookup = lookupFor(['a', 'alt'], tasks, ['alt', 'a', 'alt']);
    expect(resolveBlockedSources([requirement('a', ['failed'])], lookup)).toEqual([
      { id: 'a', name: 'Task A', triggerStatuses: ['completed'] },
      { id: 'alt', name: 'Alternative', triggerStatuses: ['completed'] },
    ]);
  });
});
describe('resolveTaskStateVisual', () => {
  const flags = { isComplete: false, isFailed: false, isLocked: false, isInvalid: false };
  it.each([
    [
      { isFailed: true, isComplete: true, isInvalid: true, isLocked: true },
      'mdi-close-octagon',
      'text-error-400',
    ],
    [{ isComplete: true, isInvalid: true, isLocked: true }, 'mdi-check', 'text-completed-400'],
    [{ isInvalid: true, isLocked: true }, 'mdi-cancel', 'text-surface-400'],
    [{ isLocked: true }, 'mdi-lock', 'text-locked-500'],
  ])('picks the highest-priority state mark for %o', (state, icon, color) => {
    expect(resolveTaskStateVisual({ ...flags, ...state })).toMatchObject({ icon, color });
  });
  it('has no mark for an available task', () => {
    expect(resolveTaskStateVisual(flags)).toBeUndefined();
  });
});
describe('formatStandingReward', () => {
  it.each([
    [0.15, '+0.15', 'text-success-400'],
    [0, '+0.00', 'text-success-400'],
    [-0.2, '-0.20', 'text-error-400'],
  ])('formats %d as %s', (standing, amount, toneClass) => {
    expect(formatStandingReward(standing)).toEqual({ amount, toneClass });
  });
});
describe('objective count plans', () => {
  it('decreases above zero and only ever uncompletes below the requirement', () => {
    expect(planCountDecrease(0, 3)).toBeNull();
    expect(planCountDecrease(-1, 3)).toBeNull();
    expect(planCountDecrease(3, 3)).toEqual({ count: 2, complete: false });
    expect(planCountDecrease(5, 3)).toEqual({ count: 4 });
  });
  it('increases below the requirement and only ever completes on reaching it', () => {
    expect(planCountIncrease(3, 3)).toBeNull();
    expect(planCountIncrease(4, 3)).toBeNull();
    expect(planCountIncrease(1, 3)).toEqual({ count: 2 });
    expect(planCountIncrease(2, 3)).toEqual({ count: 3, complete: true });
  });
  it('toggles a met requirement back to one short and an unmet one to full', () => {
    expect(planCountToggle(3, 3)).toEqual({ count: 2, complete: false });
    expect(planCountToggle(9, 3)).toEqual({ count: 2, complete: false });
    expect(planCountToggle(0, 0)).toEqual({ count: 0, complete: false });
    expect(planCountToggle(1, 3)).toEqual({ count: 3, complete: true });
  });
  it('clamps a typed count to the requirement and derives completion from it', () => {
    expect(planCountSet(-2, 3)).toEqual({ count: 0, complete: false });
    expect(planCountSet(2, 3)).toEqual({ count: 2, complete: false });
    expect(planCountSet(3, 3)).toEqual({ count: 3, complete: true });
    expect(planCountSet(7, 3)).toEqual({ count: 3, complete: true });
  });
});
