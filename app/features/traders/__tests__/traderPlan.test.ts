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
it.each([
  [0.005, 0.01],
  [0.015, 0.02],
  [0.145, 0.15],
])('rounds gains and losses of %s away from zero and omits smaller losses', (standing, rounded) => {
  const other = { id: 'b', name: 'B' };
  const task: Task = {
    id: 'reward',
    name: 'Reward',
    finishRewards: {
      traderStanding: [
        { trader, standing },
        { trader: other, standing: -standing },
        { trader: { id: 'c', name: 'C' }, standing: -0.004 },
      ],
    },
  };
  const [reward] = reputationTasks([task], 'a', []);
  expect(reward?.change).toBe(rounded);
  expect(reward?.tradeoffs).toEqual([{ trader: other, standing: -rounded }]);
});
it('omits catalog entries without a task assignment', () => {
  expect(
    tradersWithTasks(
      [trader, { ...trader, id: 'unused' }],
      [{ id: 'assigned', name: 'Assigned', trader }]
    )
  ).toEqual([trader]);
});
it('marks only single quests that close the gap and shows net losses for other traders', () => {
  const task = (id: string, standing: number): Task => ({
    id,
    name: id,
    finishRewards: {
      traderStanding: [
        { trader: { id: 'a', name: 'A' }, standing },
        { trader: { id: 'b', name: 'B' }, standing: -0.05 },
        { trader: { id: 'b', name: 'B' }, standing: 0.02 },
        { trader: { id: 'c', name: 'C' }, standing: 0.01 },
      ],
    },
  });
  const tasks = [
    task('first', 0.04),
    task('second', 0.03),
    task('enough', 0.05),
    task('hidden', 0.1),
  ];
  const rewards = reputationTasks(tasks, 'a', ['hidden'], 0.05);
  expect(rewards.map(({ task, closesGap }) => [task.id, closesGap])).toEqual([
    ['enough', true],
    ['first', false],
    ['second', false],
  ]);
  expect(rewards[0]?.tradeoffs).toEqual([{ trader: { id: 'b', name: 'B' }, standing: -0.03 }]);
  expect(reputationTasks(tasks, 'a', ['hidden'], 0.0501)[0]?.closesGap).toBe(false);
  expect(reputationTasks(tasks, 'a', [], 0).every((entry) => !entry.closesGap)).toBe(true);
});
