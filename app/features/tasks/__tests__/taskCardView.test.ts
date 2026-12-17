import { describe, expect, it } from 'vitest';
import {
  consolidateObjectiveRows,
  formatStandingReward,
  itemFullLabel,
  itemShortLabel,
  planCountDecrease,
  planCountIncrease,
  planCountSet,
  planCountToggle,
  pickMapObjectiveId,
  resolveBlockedSources,
  resolveItemPreviewImage,
  resolveFailureSources,
  resolveTaskStateVisual,
  type ObjectiveRow,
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
describe('consolidateObjectiveRows', () => {
  const row = (
    id: string,
    type: string,
    item: Partial<TaskObjective>,
    meta: Partial<ObjectiveRow['meta']> = {}
  ): ObjectiveRow => ({
    objective: { id, type, ...item },
    meta: { neededCount: 1, currentCount: 0, itemName: id, foundInRaid: false, ...meta },
  });
  const none = () => false;
  it('groups by the first item id and found-in-raid flag, keeping first-seen order', () => {
    const rows = [
      row('a', 'giveItem', { item: { id: '' }, items: [{ id: 'x' }] }),
      row('b', 'giveItem', { markerItem: { id: 'x' } }),
      row('c', 'giveItem', { questItem: { id: 'x' } }, { foundInRaid: true }),
      row('d', 'mark', {}),
    ];
    expect(consolidateObjectiveRows(rows, none).map((entry) => entry.itemKey)).toEqual([
      'x:0',
      'x:1',
      'd',
    ]);
  });
  it('counts hand-overs over their paired find objective', () => {
    const rows = [
      row('find', 'findItem', { item: { id: 'x' } }, { neededCount: 3, currentCount: 3 }),
      row('give', 'giveItem', { item: { id: 'x' } }, { neededCount: 3, currentCount: 1 }),
    ];
    const [entry] = consolidateObjectiveRows(rows, (id) => id === 'find');
    expect(entry).toMatchObject({
      countObjectives: [rows[1]],
      handedOverCount: 0,
      allComplete: false,
      currentCount: 1,
      meta: { itemName: 'find', neededCount: 3, currentCount: 1 },
    });
    expect(entry!.objectives).toEqual(rows);
  });
  it('treats completed hand-overs as delivered and leaves them out of the adjustable rows', () => {
    const rows = [
      row('g1', 'giveItem', { item: { id: 'x' } }, { neededCount: 2, currentCount: 0 }),
      row('g2', 'giveItem', { item: { id: 'x' } }, { neededCount: 3, currentCount: 1 }),
    ];
    const [entry] = consolidateObjectiveRows(rows, (id) => id === 'g1');
    expect(entry).toMatchObject({
      countObjectives: [rows[1]],
      handedOverCount: 2,
      currentCount: 3,
      meta: { neededCount: 5, currentCount: 3 },
    });
    expect(consolidateObjectiveRows(rows, () => true)[0]).toMatchObject({
      countObjectives: [],
      allComplete: true,
      currentCount: 5,
    });
  });
  it('counts find objectives when there is no hand-over, and every row otherwise', () => {
    const finds = [
      row('f1', 'findItem', { item: { id: 'x' } }, { neededCount: 2, currentCount: 1 }),
      row('f2', 'findQuestItem', { item: { id: 'x' } }, { neededCount: 1, currentCount: 1 }),
      row('p1', 'plantItem', { item: { id: 'x' } }, { neededCount: 4, currentCount: 4 }),
    ];
    expect(consolidateObjectiveRows(finds, none)[0]).toMatchObject({
      countObjectives: [finds[0], finds[1]],
      meta: { neededCount: 3, currentCount: 2 },
    });
    const plants = [row('p1', 'plantItem', { item: { id: 'x' } }, { neededCount: 4 })];
    expect(consolidateObjectiveRows(plants, none)[0]!.countObjectives).toEqual(plants);
  });
});
describe('pickMapObjectiveId', () => {
  const located = [
    { id: 'done', complete: true },
    { id: 'open', complete: false },
  ];
  it('prefers the first incomplete located objective', () => {
    expect(pickMapObjectiveId(located, false)).toBe('open');
  });
  it('falls back to the first located objective only when completed objectives show', () => {
    const allDone = [
      { id: 'first', complete: true },
      { id: 'second', complete: true },
    ];
    expect(pickMapObjectiveId(allDone, true)).toBe('first');
    expect(pickMapObjectiveId(allDone, false)).toBeNull();
    expect(pickMapObjectiveId([], true)).toBeNull();
  });
});
describe('resolveItemPreviewImage', () => {
  it('has no preview without an item', () => {
    expect(resolveItemPreviewImage(null)).toBeUndefined();
    expect(resolveItemPreviewImage(undefined)).toBeUndefined();
  });
  it("prefers the default preset's large images over the item's own", () => {
    const preset = {
      id: 'preset',
      image512pxLink: '',
      image8xLink: 'preset-8x',
      iconLink: 'preset-icon',
    };
    const item = {
      id: 'gun',
      image512pxLink: 'gun-512',
      iconLink: 'gun-icon',
      properties: { defaultPreset: preset },
    };
    expect(resolveItemPreviewImage(item)).toBe('preset-8x');
    expect(
      resolveItemPreviewImage({ ...item, properties: { defaultPreset: { id: 'bare' } } })
    ).toBe('gun-512');
  });
  it('falls back to the icons, preset first, and to nothing', () => {
    const preset = { id: 'preset', iconLink: 'preset-icon' };
    expect(
      resolveItemPreviewImage({
        id: 'gun',
        iconLink: 'gun-icon',
        properties: { defaultPreset: preset },
      })
    ).toBe('preset-icon');
    expect(resolveItemPreviewImage({ id: 'item', iconLink: 'item-icon' })).toBe('item-icon');
    expect(resolveItemPreviewImage({ id: 'item', iconLink: '' })).toBeUndefined();
  });
});
describe('item labels', () => {
  it('prefers the full name for alt text and the short name for link text', () => {
    const item = { id: 'key', name: 'Factory emergency exit key', shortName: 'Factory' };
    expect(itemFullLabel(item)).toBe('Factory emergency exit key');
    expect(itemShortLabel(item)).toBe('Factory');
  });
  it('falls back to the other name and then to the id', () => {
    expect(itemFullLabel({ id: 'key', name: '', shortName: 'Short' })).toBe('Short');
    expect(itemShortLabel({ id: 'key', shortName: '', name: 'Full' })).toBe('Full');
    expect(itemFullLabel({ id: 'key' })).toBe('key');
    expect(itemShortLabel({ id: 'key' })).toBe('key');
  });
});
