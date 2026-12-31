import { describe, expect, it } from 'vitest';
import {
  getHiddenMapTaskIds,
  getMapReputationLevels,
  meetsMapReputationMinimum,
  normalizeTaskIdList,
  resolveMapReputation,
} from '@/utils/maps/mapTaskVisibility';
import type { Task } from '@/types/tarkov';
describe('mapTaskVisibility', () => {
  it('returns hidden tasks on the current map in map order', () => {
    expect(getHiddenMapTaskIds(['a', 'b', 'c'], new Set(['c', 'a', 'elsewhere']))).toEqual([
      'a',
      'c',
    ]);
  });
  it('returns nothing when no map task is hidden', () => {
    expect(getHiddenMapTaskIds(['a'], new Set(['b']))).toEqual([]);
  });
  it('normalizes persisted task id lists', () => {
    expect(normalizeTaskIdList(['a', 'a', '', 3, null, 'b'])).toEqual(['a', 'b']);
    expect(normalizeTaskIdList('a')).toEqual([]);
    expect(normalizeTaskIdList(undefined)).toEqual([]);
  });
  const questsWith = (...rewards: number[][]) =>
    rewards.map((amounts) => ({
      finishRewards: {
        traderStanding: amounts.map((standing, index) => ({
          standing,
          trader: { id: String(index), name: `Trader ${index}` },
        })),
      },
    }));
  it('offers one level per distinct result, from each quest’s largest single reward', () => {
    const quests = [
      {},
      ...questsWith([0.25, 0.2, -0.1, 0], [0.75, 0.25, 1.5, 0.005, Infinity, NaN], [0.25], [0.02]),
    ];
    const levels = getMapReputationLevels(quests);
    expect(levels).toEqual([0.02, 0.25, 1.5]);
    const matched = levels.map(
      (level) => quests.filter((quest) => meetsMapReputationMinimum(quest as Task, level)).length
    );
    expect(matched).toEqual([4, 3, 1]);
    expect(getMapReputationLevels([{}, ...questsWith([-0.1, 0])])).toEqual([]);
  });
  it.each([
    { requested: null, levels: [0.1, 0.2], result: null },
    { requested: 0, levels: [0.1, 0.2], result: 0 },
    { requested: 0, levels: [], result: null },
    { requested: 0.2, levels: [0.1, 0.2], result: 0.2 },
    { requested: 0.15, levels: [0.1, 0.2], result: 0.2 },
    { requested: 0.2, levels: [0.25, 0.5], result: 0 },
    { requested: 0.3, levels: [0.1, 0.2], result: null },
  ])('reads a requested $requested as $result among $levels', ({ requested, levels, result }) => {
    expect(resolveMapReputation(requested, levels)).toBe(result);
  });
  it.each([
    { amounts: undefined, minimum: null, matches: true },
    { amounts: undefined, minimum: 0, matches: false },
    { amounts: [], minimum: 0, matches: false },
    { amounts: [0, -0.05], minimum: 0, matches: false },
    { amounts: [0.005], minimum: 0, matches: true },
    { amounts: [0.01, 0.05, -0.1], minimum: 0.05, matches: true },
    { amounts: [0.03, 0.03], minimum: 0.05, matches: false },
    { amounts: [Infinity, NaN], minimum: 0, matches: false },
  ])('matches rewards $amounts at minimum $minimum ($matches)', ({ amounts, minimum, matches }) => {
    const task = {
      finishRewards: amounts && {
        traderStanding: amounts.map((standing, index) => ({
          trader: { id: String(index), name: `Trader ${index}` },
          standing,
        })),
      },
    } as Task;
    expect(meetsMapReputationMinimum(task, minimum)).toBe(matches);
  });
});
