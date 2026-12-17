import { describe, expect, it } from 'vitest';
import { computeStreamerKappaMetrics } from '@/server/utils/streamerKappa';
import type { GameEdition, NeededItemTaskObjective, Task } from '@/types/tarkov';
const COLLECTOR_TASK_ID = '5c51aac186f77432ea65c552';
const makeTask = (id: string, overrides: Partial<Task> = {}): Task => {
  return {
    factionName: 'Any',
    id,
    ...overrides,
  };
};
const makeNeededObjective = (
  id: string,
  taskId: string,
  count: number,
  itemId: string
): NeededItemTaskObjective => {
  return {
    count,
    id,
    item: {
      id: itemId,
    },
    needType: 'taskObjective',
    taskId,
  };
};
const makeEdition = (value: number, excludedTaskIds: string[] = []): GameEdition => {
  return {
    defaultCultistCircleLevel: 0,
    defaultStashLevel: 0,
    excludedTaskIds,
    id: `edition-${value}`,
    title: `Edition ${value}`,
    traderRepBonus: {},
    value,
  };
};
describe('computeStreamerKappaMetrics', () => {
  it('excludes failed and invalid kappa branches and computes collector item progress', () => {
    const tasks: Task[] = [
      makeTask('a', { kappaRequired: true }),
      makeTask('b', { kappaRequired: true }),
      makeTask('c', { kappaRequired: true }),
      makeTask('d', {
        kappaRequired: true,
        taskRequirements: [
          {
            status: ['complete'],
            task: { id: 'c' },
          },
        ],
      }),
      makeTask(COLLECTOR_TASK_ID, {
        name: 'Collector',
        trader: { id: 'fence', name: 'Fence' },
      }),
    ];
    const neededObjectives: NeededItemTaskObjective[] = [
      makeNeededObjective('collector-1', COLLECTOR_TASK_ID, 3, 'item-kappa'),
      makeNeededObjective('collector-2', COLLECTOR_TASK_ID, 2, 'item-kappa'),
      makeNeededObjective('ob-1', 'b', 3, 'item-not-collector'),
      makeNeededObjective('ob-2', 'b', 2, 'item-not-collector'),
    ];
    const result = computeStreamerKappaMetrics({
      editions: [makeEdition(1)],
      gameEdition: 1,
      neededItemTaskObjectives: neededObjectives,
      pmcFaction: 'USEC',
      taskCompletions: {
        a: { complete: true, failed: false },
        c: { complete: true, failed: true },
      },
      taskObjectives: {
        'collector-1': { complete: false, count: 2 },
        'collector-2': { complete: false, count: 1 },
      },
      tasks,
    });
    expect(result.tasks).toEqual({
      completed: 1,
      percentage: 50,
      remaining: 1,
      total: 2,
    });
    expect(result.items).toEqual({
      collected: 2,
      percentage: 40,
      remaining: 3,
      total: 5,
    });
  });
  it('applies faction and edition filtering to kappa totals', () => {
    const tasks: Task[] = [
      makeTask('task-any', { kappaRequired: true }),
      makeTask('task-edition-locked', { kappaRequired: true }),
      makeTask('task-bear', { factionName: 'BEAR', kappaRequired: true }),
    ];
    const result = computeStreamerKappaMetrics({
      editions: [makeEdition(1, ['task-edition-locked'])],
      gameEdition: 1,
      neededItemTaskObjectives: [],
      pmcFaction: 'USEC',
      taskCompletions: {},
      taskObjectives: {},
      tasks,
    });
    expect(result.tasks.total).toBe(1);
    expect(result.tasks.completed).toBe(0);
    expect(result.tasks.remaining).toBe(1);
    expect(result.items.total).toBe(0);
    expect(result.items.collected).toBe(0);
  });
  it('detects collector task by name and trader when id differs', () => {
    const tasks: Task[] = [
      makeTask('collector-overlay', {
        name: 'Collector',
        trader: { id: 'fence', name: 'Fence' },
      }),
    ];
    const result = computeStreamerKappaMetrics({
      editions: [makeEdition(1)],
      gameEdition: 1,
      neededItemTaskObjectives: [
        makeNeededObjective('collector-fallback', 'collector-overlay', 2, 'item-x'),
      ],
      pmcFaction: 'USEC',
      taskCompletions: {},
      taskObjectives: {
        'collector-fallback': { complete: false, count: 1 },
      },
      tasks,
    });
    expect(result.items.total).toBe(2);
    expect(result.items.collected).toBe(1);
  });
  describe('decomposed metric rules', () => {
    const collector = makeTask(COLLECTOR_TASK_ID, { kappaRequired: false });
    const compute = (
      overrides: Partial<Parameters<typeof computeStreamerKappaMetrics>[0]>
    ): ReturnType<typeof computeStreamerKappaMetrics> =>
      computeStreamerKappaMetrics({
        editions: [makeEdition(1)],
        gameEdition: 1,
        neededItemTaskObjectives: [],
        pmcFaction: 'USEC',
        taskCompletions: {},
        taskObjectives: {},
        tasks: [collector],
        ...overrides,
      });
    it('returns empty summaries with zero percentages when nothing is tracked', () => {
      expect(compute({ tasks: [] })).toEqual({
        items: { collected: 0, percentage: 0, remaining: 0, total: 0 },
        tasks: { completed: 0, percentage: 0, remaining: 0, total: 0 },
      });
    });
    it('counts Kappa tasks by faction and outcome', () => {
      const result = compute({
        pmcFaction: 'BEAR',
        tasks: [
          makeTask('done', { kappaRequired: true }),
          makeTask('open', { factionName: undefined, kappaRequired: true }),
          makeTask('bear', { factionName: 'BEAR', kappaRequired: true }),
          makeTask('usec', { factionName: 'USEC', kappaRequired: true }),
          makeTask('failed', { kappaRequired: true }),
          makeTask('optional', { kappaRequired: false }),
          makeTask('', { kappaRequired: true }),
        ],
        taskCompletions: {
          done: { complete: true, failed: false },
          failed: { complete: false, failed: true },
          optional: { complete: true, failed: false },
        },
      });
      expect(result.tasks).toMatchObject({ completed: 1, remaining: 2, total: 3 });
      expect(result.tasks.percentage).toBeCloseTo(33.33, 2);
    });
    it('merges repeated objectives per task and item without double-counting ids', () => {
      const result = compute({
        neededItemTaskObjectives: [
          makeNeededObjective('first', COLLECTOR_TASK_ID, 2, 'item'),
          makeNeededObjective('first', COLLECTOR_TASK_ID, 1, 'item'),
          makeNeededObjective('second', COLLECTOR_TASK_ID, -4, 'item'),
          {
            ...makeNeededObjective('marker', COLLECTOR_TASK_ID, 1, ''),
            markerItem: { id: 'mark' },
          },
          { ...makeNeededObjective('no-count', COLLECTOR_TASK_ID, 1, 'other'), count: undefined },
          { ...makeNeededObjective('no-item', COLLECTOR_TASK_ID, 5, '') },
          makeNeededObjective('', COLLECTOR_TASK_ID, 5, 'item'),
          makeNeededObjective('ineligible', 'other-task', 5, 'item'),
        ] as NeededItemTaskObjective[],
        taskObjectives: { first: { count: 2 }, second: { count: 9 }, marker: { complete: true } },
      });
      expect(result.items).toEqual({ collected: 4, percentage: 80, remaining: 1, total: 5 });
    });
    it('treats a zero item requirement as one item', () => {
      const result = compute({
        neededItemTaskObjectives: [makeNeededObjective('zero', COLLECTOR_TASK_ID, 0, 'item')],
      });
      expect(result.items).toEqual({ collected: 0, percentage: 0, remaining: 1, total: 1 });
    });
    it('collects every item once the collector task or all of its objectives are complete', () => {
      const objectives = [
        makeNeededObjective('one', COLLECTOR_TASK_ID, 3, 'item'),
        makeNeededObjective('two', COLLECTOR_TASK_ID, 3, 'item'),
      ];
      const byObjectives = compute({
        neededItemTaskObjectives: objectives,
        taskObjectives: { one: { complete: true }, two: { complete: true } },
      });
      expect(byObjectives.items.collected).toBe(6);
      const partlyComplete = compute({
        neededItemTaskObjectives: objectives,
        taskObjectives: { one: { complete: true, count: 1 } },
      });
      expect(partlyComplete.items.collected).toBe(1);
      const byTask = compute({
        neededItemTaskObjectives: objectives,
        taskCompletions: { [COLLECTOR_TASK_ID]: { complete: true, failed: false } },
      });
      expect(byTask.items).toEqual({ collected: 6, percentage: 100, remaining: 0, total: 6 });
    });
    it.each([
      ['failed', { complete: false, failed: true }, 0],
      ['open', {}, 3],
    ])('handles collector items for a %s collector task', (_label, completion, total) => {
      const result = compute({
        neededItemTaskObjectives: [makeNeededObjective('one', COLLECTOR_TASK_ID, 3, 'item')],
        taskCompletions: { [COLLECTOR_TASK_ID]: completion },
      });
      expect(result.items.total).toBe(total);
    });
    it('ignores item objectives for tasks that are not the collector', () => {
      const result = compute({
        tasks: [collector, makeTask('trader-task', { name: 'Collector' })],
        neededItemTaskObjectives: [makeNeededObjective('one', 'trader-task', 3, 'item')],
      });
      expect(result.items.total).toBe(0);
    });
  });
});
