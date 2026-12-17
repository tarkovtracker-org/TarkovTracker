import { describe, expect, it, vi } from 'vitest';
import {
  countCompletedObjectives,
  countSelfUnlocked,
  mergeNeededHideoutItems,
  mergeNeededTaskItems,
  type ObjectiveRelevanceContext,
} from '@/features/dashboard/dashboardStats';
import type { NeededItemHideoutModule, NeededItemTaskObjective, Task } from '@/types/tarkov';
const ROUBLES = '5449016a4bdc2d6f028b456f';
const DOLLARS = '5696686a4bdc2da3298b456a';
const item = (id: string) => ({ id, name: id });
const taskNeed = (
  id: string,
  taskId: string,
  itemId: string | undefined,
  count?: number,
  extra: Partial<NeededItemTaskObjective> = {}
) =>
  ({
    id,
    needType: 'taskObjective',
    taskId,
    item: itemId ? item(itemId) : undefined,
    count,
    ...extra,
  }) as NeededItemTaskObjective;
const hideoutNeed = (
  id: string,
  moduleId: string | undefined,
  itemId: string | undefined,
  count?: number
) =>
  ({
    id,
    needType: 'hideoutModule',
    hideoutModule: moduleId ? { id: moduleId } : undefined,
    item: itemId ? item(itemId) : undefined,
    count,
  }) as unknown as NeededItemHideoutModule;
const relevance = (
  tasks: Array<Partial<Task>>,
  overrides: Partial<ObjectiveRelevanceContext> = {}
): ObjectiveRelevanceContext => {
  const byId = new Map(tasks.map((task) => [task.id, task as Task]));
  return {
    findTask: (taskId) => byId.get(taskId),
    isAvailableForEdition: () => true,
    isFailed: () => false,
    isSuccessful: () => false,
    isInvalid: () => false,
    getFaction: () => 'USEC',
    ...overrides,
  };
};
describe('countSelfUnlocked', () => {
  it('counts tasks the signed-in player can start', () => {
    expect(countSelfUnlocked(undefined)).toBe(0);
    expect(countSelfUnlocked(null)).toBe(0);
    expect(
      countSelfUnlocked({
        'task-a': { self: true, teammate: false },
        'task-b': { self: false, teammate: true },
        'task-c': { teammate: true },
        'task-d': { self: true },
      })
    ).toBe(2);
  });
});
describe('countCompletedObjectives', () => {
  it('counts completed objectives with ids for counted tasks only', () => {
    const tasks = [
      { id: 'counted', objectives: [{ id: 'done' }, { id: 'open' }, { id: '' }, null] },
      { id: 'skipped', objectives: [{ id: 'done' }] },
      { id: 'no-objectives' },
    ] as unknown as Task[];
    const isCounted = vi.fn((taskId: string) => taskId !== 'skipped');
    const isObjectiveComplete = vi.fn((objectiveId: string) => objectiveId !== 'open');
    expect(countCompletedObjectives(tasks, isCounted, isObjectiveComplete)).toBe(1);
    expect(isCounted.mock.calls).toEqual([['counted'], ['skipped'], ['no-objectives']]);
    expect(isObjectiveComplete.mock.calls).toEqual([['done'], ['open']]);
  });
});
describe('mergeNeededTaskItems relevance', () => {
  const task = (id: string, factionName: string | undefined = 'Any') => ({ id, factionName });
  it('skips needs without ids, without a known task, or for currency items', () => {
    const merged = mergeNeededTaskItems(
      [
        null as unknown as NeededItemTaskObjective,
        taskNeed('', 'task', 'item'),
        taskNeed('no-task-id', '', 'item'),
        taskNeed('unknown-task', 'missing', 'item'),
        taskNeed('roubles', 'task', ROUBLES),
        taskNeed('dollar-marker', 'task', undefined, 1, { markerItem: item(DOLLARS) }),
        taskNeed('no-item', 'task', undefined),
        taskNeed('marker', 'task', undefined, 2, { markerItem: item('marker-item') }),
        taskNeed('plain', 'task', 'item', 3),
        taskNeed('currency-marker-only', 'task', 'item-2', 4, { markerItem: item(DOLLARS) }),
      ],
      relevance([task('task')])
    );
    expect(merged.map((entry) => entry.id)).toEqual(['marker', 'plain', 'currency-marker-only']);
  });
  it('excludes tasks outside the edition, failed tasks, and invalid tasks not yet completed', () => {
    const tasks = ['edition', 'failed', 'invalid-open', 'invalid-done', 'open'].map((id) =>
      task(id)
    );
    const merged = mergeNeededTaskItems(
      tasks.map((entry) => taskNeed(`need-${entry.id}`, entry.id, 'item', 1)),
      relevance(tasks, {
        isAvailableForEdition: (taskId) => taskId !== 'edition',
        isFailed: (taskId) => taskId === 'failed',
        isSuccessful: (taskId) => taskId === 'invalid-done',
        isInvalid: (taskId) => taskId.startsWith('invalid'),
      })
    );
    expect(merged.map((entry) => entry.taskId)).toEqual(['invalid-done', 'open']);
  });
  it('requires a task faction that is Any or the player faction', () => {
    const tasks = [task('any'), task('usec', 'USEC'), task('bear', 'BEAR'), task('unset', '')];
    const needs = tasks.map((entry) => taskNeed(`need-${entry.id}`, entry.id, 'item', 1));
    const forUsec = mergeNeededTaskItems(needs, relevance(tasks));
    expect(forUsec.map((entry) => entry.taskId)).toEqual(['any', 'usec']);
    const withoutFaction = mergeNeededTaskItems(
      needs,
      relevance(tasks, { getFaction: () => undefined })
    );
    expect(withoutFaction).toEqual([]);
  });
  it('checks task status in order and reads the faction last', () => {
    const reads: string[] = [];
    const context = relevance([task('invalid')], {
      isAvailableForEdition: () => (reads.push('edition'), true),
      isFailed: () => (reads.push('failed'), false),
      isSuccessful: () => (reads.push('successful'), false),
      isInvalid: () => (reads.push('invalid'), true),
      getFaction: () => (reads.push('faction'), 'USEC'),
    });
    expect(mergeNeededTaskItems([taskNeed('need', 'invalid', 'item')], context)).toEqual([]);
    expect(reads).toEqual(['edition', 'failed', 'successful', 'invalid']);
  });
});
describe('mergeNeededTaskItems merging', () => {
  it('sums counts per task and item and keeps each objective id once', () => {
    const merged = mergeNeededTaskItems(
      [
        taskNeed('obj-1', 'task-a', 'item-1', 2),
        taskNeed('obj-2', 'task-b', 'item-1', 3),
        taskNeed('obj-1', 'task-a', 'item-1', 4),
        taskNeed('obj-3', 'task-a', 'item-1', 0),
        taskNeed('obj-4', 'task-a', 'item-2'),
      ],
      relevance([
        { id: 'task-a', factionName: 'Any' },
        { id: 'task-b', factionName: 'Any' },
      ])
    );
    expect(merged).toEqual([
      expect.objectContaining({
        id: 'obj-1',
        taskId: 'task-a',
        count: 7,
        objectiveIds: ['obj-1', 'obj-3'],
      }),
      expect.objectContaining({ id: 'obj-2', taskId: 'task-b', count: 3, objectiveIds: ['obj-2'] }),
      expect.objectContaining({ id: 'obj-4', taskId: 'task-a', count: 1, objectiveIds: ['obj-4'] }),
    ]);
  });
});
describe('mergeNeededHideoutItems', () => {
  it('skips incomplete or currency requirements and sums counts per module and item', () => {
    const merged = mergeNeededHideoutItems([
      null as unknown as NeededItemHideoutModule,
      hideoutNeed('', 'module-1', 'item-1', 5),
      hideoutNeed('no-module', undefined, 'item-1', 5),
      hideoutNeed('no-item', 'module-1', undefined, 5),
      hideoutNeed('roubles', 'module-1', ROUBLES, 5),
      hideoutNeed('first', 'module-1', 'item-1', 2),
      hideoutNeed('other-module', 'module-2', 'item-1', 3),
      hideoutNeed('repeat', 'module-1', 'item-1', 0),
      hideoutNeed('uncounted', 'module-1', 'item-2'),
    ]);
    expect(merged).toEqual([
      expect.objectContaining({ id: 'first', count: 3 }),
      expect.objectContaining({ id: 'other-module', count: 3 }),
      expect.objectContaining({ id: 'uncounted', count: 1 }),
    ]);
  });
});
