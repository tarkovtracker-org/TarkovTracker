import { describe, expect, it } from 'vitest';
import { defaultState } from '@/stores/progressState';
import { buildPrestigeRunSummary } from '@/stores/tarkov/prestige';
import type { UserProgressData } from '@/types/progress';
const progress = (overrides: Record<string, unknown>): UserProgressData =>
  ({ ...structuredClone(defaultState.pvp), ...overrides }) as UserProgressData;
describe('buildPrestigeRunSummary', () => {
  it('counts completions and spans every recorded action, in a stable key order', () => {
    const summary = buildPrestigeRunSummary(
      progress({
        level: 37,
        prestigeLevel: 2,
        taskCompletions: {
          done: { complete: true, failed: false, timestamp: 5_000 },
          doneWithoutFailFlag: { complete: true, timestamp: 4_000.9 },
          completedThenFailed: { complete: true, failed: true, timestamp: 9_000 },
          failedOnly: { failed: true },
          active: { active: true, timestamp: 0 },
        },
        taskObjectives: {
          a: { complete: true, timestamp: 2_000 },
          b: { complete: false, timestamp: 12_000 },
          c: {},
        },
        hideoutModules: { m1: { complete: true }, m2: { complete: false, timestamp: Number.NaN } },
        hideoutParts: {
          p1: { complete: true, count: 1, timestamp: 3_000 },
          p2: { complete: true },
        },
        storyChapters: {
          ch1: {
            complete: true,
            timestamp: 7_000,
            objectives: {
              o1: { complete: true, timestamp: 1_500 },
              o2: { complete: false, timestamp: 20_000 },
            },
          },
          ch2: { complete: false },
        },
      })
    );
    expect(Object.entries(summary)).toEqual([
      ['completedHideoutModules', 1],
      ['completedHideoutParts', 2],
      ['completedObjectives', 1],
      ['completedStoryChapters', 1],
      ['completedTasks', 2],
      ['failedTasks', 2],
      ['firstActionAt', 1_500],
      ['lastActionAt', 20_000],
      ['level', 37],
      ['prestigeLevel', 2],
    ]);
  });
  it('defaults missing records, level, and prestige level', () => {
    const summary = buildPrestigeRunSummary(
      progress({
        hideoutModules: undefined,
        hideoutParts: undefined,
        level: undefined,
        prestigeLevel: null,
        storyChapters: undefined,
        taskCompletions: undefined,
        taskObjectives: null,
      })
    );
    expect(summary).toEqual({
      completedHideoutModules: 0,
      completedHideoutParts: 0,
      completedObjectives: 0,
      completedStoryChapters: 0,
      completedTasks: 0,
      failedTasks: 0,
      firstActionAt: null,
      lastActionAt: null,
      level: 1,
      prestigeLevel: 0,
    });
  });
  it('keeps a zero level and skips null entries and unusable timestamps', () => {
    const summary = buildPrestigeRunSummary(
      progress({
        level: 0,
        taskCompletions: { a: null, b: { complete: true, timestamp: Number.POSITIVE_INFINITY } },
        taskObjectives: { a: { complete: true, timestamp: -5 }, b: { timestamp: '9000' } },
        hideoutParts: { p: { timestamp: 0.5 } },
        hideoutModules: { m: null },
        storyChapters: {
          missing: null,
          withoutObjectives: { complete: true, objectives: null },
          withNullObjective: { objectives: { o: null, p: { timestamp: 8_000 } } },
        },
      })
    );
    expect(summary).toMatchObject({
      completedHideoutModules: 0,
      completedHideoutParts: 0,
      completedObjectives: 1,
      completedStoryChapters: 1,
      completedTasks: 1,
      failedTasks: 0,
      firstActionAt: 0,
      lastActionAt: 8_000,
      level: 0,
    });
  });
});
