import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { repairCompletedProgress, repairFailedProgress } from '@/stores/tarkov/progressRepair';
import type { UserProgressData } from '@/stores/progressState';
import type { Task, TaskObjective } from '@/types/tarkov';
const NOW = 1_700_000_000_000;
const progress = (overrides: Record<string, unknown>): UserProgressData =>
  ({ taskCompletions: {}, ...overrides }) as unknown as UserProgressData;
const task = (id: string, objectives: unknown, extra: Partial<Task> = {}): Task =>
  ({ id, objectives, ...extra }) as Task;
const objective = (id: string, count?: number) => ({ id, count }) as TaskObjective;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});
describe('completed task objective repair', () => {
  it('creates missing objectives at their required count and skips ids it cannot key', () => {
    const pvp = progress({ taskCompletions: { t: { complete: true, timestamp: 50 } } });
    const definitions = [objective('a', 3), objective('b'), null, objective('')];
    expect(repairCompletedProgress({ pvp }, [task('t', definitions)])).toBe(2);
    expect(pvp.taskObjectives).toStrictEqual({
      a: { complete: true, count: 3, timestamp: 50 },
      b: { complete: true, timestamp: 50 },
    });
    expect(Object.keys(pvp.taskObjectives.a ?? {})).toEqual(['complete', 'count', 'timestamp']);
  });
  it('raises short counts in place and keeps an existing clock', () => {
    const short = { complete: true, count: 1, timestamp: 7 };
    const pvp = progress({
      taskCompletions: { t: { complete: true, timestamp: 50 } },
      taskObjectives: { a: short },
    });
    expect(repairCompletedProgress({ pvp }, [task('t', [objective('a', 3)])])).toBe(1);
    expect(pvp.taskObjectives.a).toBe(short);
    expect(short).toStrictEqual({ complete: true, count: 3, timestamp: 7 });
  });
  it('leaves satisfied objectives unstamped and uncounted', () => {
    const pvp = progress({
      taskCompletions: { t: { complete: true, timestamp: 50 } },
      taskObjectives: { a: { complete: true, count: 5 }, b: { complete: true } },
    });
    expect(
      repairCompletedProgress({ pvp }, [task('t', [objective('a', 3), objective('b', 0)])])
    ).toBe(0);
    expect(pvp.taskObjectives).toStrictEqual({
      a: { complete: true, count: 5 },
      b: { complete: true },
    });
  });
  it('stamps a falsy objective clock from the completion, else from now', () => {
    const pvp = progress({
      taskCompletions: {
        stamped: { complete: true, timestamp: 50 },
        zero: { complete: true, timestamp: 0 },
        unknown: { complete: true },
      },
      taskObjectives: { a: { complete: false, count: 3, timestamp: 0 } },
    });
    const tasks = [
      task('stamped', [objective('a', 3)]),
      task('zero', [objective('b')]),
      task('unknown', [objective('c')]),
    ];
    expect(repairCompletedProgress({ pvp }, tasks)).toBe(3);
    expect(pvp.taskObjectives.a).toStrictEqual({ complete: true, count: 3, timestamp: 50 });
    expect(pvp.taskObjectives.b).toStrictEqual({ complete: true, timestamp: 0 });
    expect(pvp.taskObjectives.c).toStrictEqual({ complete: true, timestamp: NOW });
  });
  it('keeps the current NaN required-count handling', () => {
    const pvp = progress({
      taskCompletions: { t: { complete: true, timestamp: 50 } },
      taskObjectives: { a: { complete: true, count: 2 } },
    });
    expect(repairCompletedProgress({ pvp }, [task('t', [objective('a', Number.NaN)])])).toBe(1);
    expect(pvp.taskObjectives.a?.count).toBeNaN();
    expect(pvp.taskObjectives.a?.timestamp).toBe(50);
  });
  it('only repairs successfully completed catalog tasks', () => {
    const pvp = progress({
      taskCompletions: {
        failed: { complete: true, failed: true },
        open: { complete: false },
        missing: { complete: true },
        empty: { complete: true },
      },
    });
    const tasks = [
      task('failed', [objective('a')]),
      task('open', [objective('b')]),
      task('empty', undefined),
    ];
    expect(repairCompletedProgress({ pvp }, tasks)).toBe(0);
    expect(pvp.taskObjectives).toStrictEqual({});
  });
});
describe('failed task objective reset', () => {
  it('zeroes the objectives of a cleared stale failure and stamps them with the status clock', () => {
    const pvp = progress({
      taskCompletions: { x: { complete: true, failed: true, timestamp: 5 } },
      taskObjectives: { a: { complete: true, count: 2, timestamp: 3 }, b: { complete: true } },
    });
    const definitions = [objective('a', 2), objective('b'), objective('c', 4), null];
    expect(repairFailedProgress({ pvp }, [task('x', definitions)])).toBe(1);
    expect(pvp.taskCompletions.x).toStrictEqual({
      complete: false,
      failed: false,
      timestamp: NOW,
      active: false,
      manual: false,
    });
    expect(pvp.taskObjectives).toStrictEqual({
      a: { complete: false, count: 0, timestamp: NOW },
      b: { complete: false, timestamp: NOW },
      c: { complete: false, count: 0, timestamp: NOW },
    });
  });
  it('creates the objective map only for a catalog task with an objective list', () => {
    const withoutList = progress({ taskCompletions: { x: { complete: true, failed: true } } });
    expect(repairFailedProgress({ pvp: withoutList }, [task('x', undefined)])).toBe(1);
    expect(withoutList).not.toHaveProperty('taskObjectives');
    const emptyList = progress({ taskCompletions: { x: { complete: true, failed: true } } });
    expect(repairFailedProgress({ pvp: emptyList }, [task('x', [])])).toBe(1);
    expect(emptyList.taskObjectives).toStrictEqual({});
  });
  it('zeroes a branch loser without restamping its objectives', () => {
    const pvp = progress({
      taskCompletions: { x: { complete: true, timestamp: 100 } },
      taskObjectives: { a: { complete: true, count: 1, timestamp: 9 } },
    });
    const tasks = [task('x', [], { alternatives: ['y'] }), task('y', [objective('a', 1)])];
    expect(repairFailedProgress({ pvp }, tasks)).toBe(1);
    expect(pvp.taskCompletions.y).toStrictEqual({
      complete: true,
      failed: true,
      active: false,
      manual: false,
      timestamp: NOW,
    });
    expect(pvp.taskObjectives.a).toStrictEqual({ complete: false, count: 0, timestamp: 9 });
  });
});
