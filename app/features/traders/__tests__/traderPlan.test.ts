import { expect, it } from 'vitest';
import {
  tradersWithTasks,
  summarizeTraders,
  nextTier,
  reputationTasks,
} from '@/features/traders/traderPlan';
import type { Task } from '@/types/tarkov';
const tier = (level: number) => ({
  id: String(level),
  level,
  requiredPlayerLevel: level,
  requiredReputation: 0,
  requiredCommerce: 0,
});
const trader = { id: 'a', name: 'A', levels: [tier(3), tier(1), tier(2)], unlock: null };
it('uses the next actual catalog tier in unordered data and skips non-loyalty traders', () => {
  expect(nextTier(trader, 1)?.level).toBe(2);
  expect(nextTier(trader, 3)).toBeUndefined();
  expect(nextTier({ ...trader, normalizedName: 'fence' }, 1)).toBeUndefined();
});
it('counts locked traders separately and excludes karma from maximum loyalty totals', () => {
  const roster = [
    trader,
    { ...trader, id: 'b', unlock: { kind: 'task' } },
    { ...trader, id: 'c', normalizedName: 'fence' },
  ];
  expect(summarizeTraders(roster, () => 3)).toEqual({ total: 2, max: 1, locked: 1 });
});
it('ranks positive net rewards from other traders and omits hidden and negative rewards', () => {
  const quest = (id: string, ...changes: number[]) =>
    ({
      id,
      trader: { id: 'b' },
      finishRewards: {
        traderStanding: changes.map((standing) => ({ trader: { id: 'a' }, standing })),
      },
    }) as Task;
  const tasks = [
    quest('small', 0.03, -0.02),
    quest('loss', -0.1),
    quest('hidden', 0.2),
    quest('gain', 0.02),
  ];
  expect(
    reputationTasks(tasks, 'a', ['hidden']).map(({ task, change }) => [task.id, change])
  ).toEqual([
    ['gain', 0.02],
    ['small', 0.01],
  ]);
});
it('omits catalog entries without a task assignment', () => {
  expect(
    tradersWithTasks(
      [trader, { ...trader, id: 'unused' }],
      [{ id: 'assigned', name: 'Assigned', trader }]
    )
  ).toEqual([trader]);
});
