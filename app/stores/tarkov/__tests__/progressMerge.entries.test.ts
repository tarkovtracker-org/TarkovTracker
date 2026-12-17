import { describe, expect, it } from 'vitest';
import {
  mergeCompletionMap,
  mergeProgressData,
  mergeStoryChapterProgress,
} from '@/stores/tarkov/progressMerge';
import type { UserProgressData } from '@/stores/progressState';
type CompletionEntry = { complete?: boolean; timestamp?: number; extra?: number };
type CompletionMap = Record<string, CompletionEntry>;
type StoryChapters = UserProgressData['storyChapters'];
const completionMap = (value: unknown) => value as CompletionMap;
const chapters = (value: unknown) => value as StoryChapters;
const progress = (value: Record<string, unknown>) => value as unknown as UserProgressData;
describe('mergeCompletionMap entry resolution', () => {
  it('drops ids that are missing or falsy on both sides', () => {
    expect(
      mergeCompletionMap(completionMap({ a: undefined, b: 0 }), completionMap({ a: null }))
    ).toEqual({});
  });
  it('copies a one-sided entry with every field instead of sharing it', () => {
    const local = completionMap({ a: { complete: true, timestamp: 5, extra: 1 } });
    const merged = mergeCompletionMap(local, undefined);
    expect(merged).toEqual({ a: { complete: true, timestamp: 5, extra: 1 } });
    expect(merged.a).not.toBe(local.a);
    const remote = completionMap({ a: { complete: false } });
    expect(mergeCompletionMap(completionMap({ a: 0 }), remote).a).toEqual({ complete: false });
    expect(mergeCompletionMap(null as unknown as CompletionMap, remote).a).not.toBe(remote.a);
  });
  it('lets the newer timestamp win and resolves ties for the remote side', () => {
    expect(
      mergeCompletionMap(
        completionMap({ a: { complete: true, timestamp: 5 }, b: { complete: true, timestamp: 6 } }),
        completionMap({
          a: { complete: false, timestamp: 5 },
          b: { complete: false, timestamp: 5 },
        })
      )
    ).toEqual({ a: { complete: false, timestamp: 5 }, b: { complete: true, timestamp: 6 } });
  });
  it('falls back to the older completion flag and omits unknown flags and empty clocks', () => {
    const merged = mergeCompletionMap(
      completionMap({
        a: { complete: true, timestamp: 1 },
        b: { extra: 1 },
        c: { complete: true },
      }),
      completionMap({ a: { timestamp: 2 }, b: { extra: 2 }, c: { complete: false } })
    );
    expect(merged.a).toStrictEqual({ complete: true, timestamp: 2 });
    expect(merged.b).toStrictEqual({});
    expect(merged.c).toStrictEqual({ complete: false });
  });
  it('keeps the current handling of NaN and negative clocks', () => {
    const merged = mergeCompletionMap(
      completionMap({
        nan: { complete: true, timestamp: Number.NaN },
        negative: { complete: true, timestamp: -5 },
      }),
      completionMap({
        nan: { complete: false, timestamp: 3 },
        negative: { complete: false, timestamp: -2 },
      })
    );
    expect(merged.nan).toStrictEqual({ complete: true });
    expect(merged.negative).toStrictEqual({ complete: false });
  });
  it('orders local ids first, then remote-only ids', () => {
    const entry = { complete: true };
    expect(Object.keys(mergeCompletionMap({ b: entry, a: entry }, { c: entry, a: entry }))).toEqual(
      ['b', 'a', 'c']
    );
  });
});
describe('mergeStoryChapterProgress chapter shapes', () => {
  it('merges chapter flags by clock and keeps only flags, clocks and objectives', () => {
    const merged = mergeStoryChapterProgress(
      chapters({ c: { complete: true, timestamp: 2, extra: 1 } }),
      chapters({ c: { extra: 2, objectives: { o: { complete: true, timestamp: 1 } } } })
    );
    expect(merged).toStrictEqual({
      c: { complete: true, timestamp: 2, objectives: { o: { complete: true, timestamp: 1 } } },
    });
  });
  it('rebuilds the objectives of a one-sided chapter with copies', () => {
    const objective = { complete: true, timestamp: 4 };
    const local = chapters({ c: { complete: false, extra: 1, objectives: { o: objective } } });
    const merged = mergeStoryChapterProgress(local, undefined);
    expect(merged).toStrictEqual({
      c: { complete: false, extra: 1, objectives: { o: { complete: true, timestamp: 4 } } },
    });
    expect(merged.c?.objectives).not.toBe(local.c?.objectives);
    expect(merged.c?.objectives?.o).not.toBe(objective);
  });
  it('keeps the one-sided empty objectives object as-is', () => {
    const remote = chapters({ c: { complete: true, objectives: {} } });
    const merged = mergeStoryChapterProgress(undefined, remote);
    expect(merged.c).toStrictEqual({ complete: true, objectives: {} });
    expect(merged.c?.objectives).toBe(remote.c?.objectives);
  });
  it('writes an empty objectives map when objective ids exist but none resolve', () => {
    const merged = mergeStoryChapterProgress(
      chapters({ c: { complete: true, timestamp: 1, objectives: { o: null } } }),
      chapters({ c: { timestamp: 2, objectives: { p: undefined } } })
    );
    expect(merged).toStrictEqual({ c: { complete: true, timestamp: 2, objectives: {} } });
  });
  it('drops chapters missing on both sides and orders local chapters first', () => {
    const merged = mergeStoryChapterProgress(
      chapters({ b: { complete: true }, gone: null, a: { complete: true } }),
      chapters({ c: { complete: false }, gone: undefined, a: { complete: false } })
    );
    expect(Object.keys(merged)).toEqual(['b', 'a', 'c']);
    expect(merged.a).toStrictEqual({ complete: false });
  });
});
describe('mergeProgressData countable objectives', () => {
  it('shares one-sided entries and lets a present remote null replace a local entry', () => {
    const shared = { complete: true, count: 2 };
    const merged = mergeProgressData(
      progress({ taskObjectives: { local: shared, nulled: { complete: true, count: 1 } } }),
      progress({ taskObjectives: { nulled: null, remote: { count: 3 } } })
    );
    expect(merged.taskObjectives.local).toBe(shared);
    expect(merged.taskObjectives.nulled).toBeNull();
    expect(Object.keys(merged.taskObjectives)).toEqual(['local', 'nulled', 'remote']);
  });
  it.each([
    [false, 3],
    [true, 1],
  ])(
    'resolves flags, counts and clocks of shared entries (preferNewerCount=%s)',
    (prefer, count) => {
      const merged = mergeProgressData(
        progress({
          taskObjectives: { a: { complete: true, count: 3, timestamp: 1 } },
          hideoutParts: { a: { complete: true, count: 3, timestamp: 1 } },
        }),
        progress({
          taskObjectives: { a: { count: 1, timestamp: 2 } },
          hideoutParts: { a: { count: 1, timestamp: 2 } },
        }),
        prefer
      );
      expect(merged.taskObjectives.a).toStrictEqual({ complete: true, count, timestamp: 2 });
      expect(merged.hideoutParts.a).toStrictEqual({ complete: true, count, timestamp: 2 });
    }
  );
  it.each([
    [false, { missing: 0, unknown: 5, odd: 0, older: 7 }],
    [true, { missing: 0, unknown: 2, odd: -4, older: 7 }],
  ])('keeps the current count edge cases (preferNewerCount=%s)', (prefer, counts) => {
    const merged = mergeProgressData(
      progress({
        taskObjectives: {
          missing: { complete: true },
          unknown: { count: 5 },
          odd: { count: Number.NaN },
          older: { count: 7, timestamp: 1 },
        },
      }),
      progress({
        taskObjectives: {
          missing: { timestamp: 1 },
          unknown: { count: 2 },
          odd: { count: -4 },
          older: { count: null, timestamp: 2 },
        },
      }),
      prefer
    );
    const entries = merged.taskObjectives;
    expect(entries.missing).toStrictEqual({ complete: true, count: 0, timestamp: 1 });
    expect(entries.unknown).toStrictEqual({
      complete: false,
      count: counts.unknown,
      timestamp: undefined,
    });
    expect(Object.keys(entries.unknown ?? {})).toEqual(['complete', 'count', 'timestamp']);
    expect(entries.odd?.count).toBe(counts.odd);
    expect(entries.older).toStrictEqual({ complete: false, count: counts.older, timestamp: 2 });
  });
  it('treats a NaN clock as older-wins and drops the merged clock', () => {
    const merged = mergeProgressData(
      progress({ hideoutParts: { a: { complete: true, count: 1, timestamp: Number.NaN } } }),
      progress({ hideoutParts: { a: { complete: false, count: 2, timestamp: 4 } } })
    );
    expect(merged.hideoutParts.a).toStrictEqual({ complete: true, count: 2, timestamp: undefined });
  });
});
describe('mergeProgressData task completions', () => {
  it('normalizes one-sided legacy and object entries', () => {
    const merged = mergeProgressData(
      progress({
        taskCompletions: { legacy: true, gone: null, kept: { complete: 1, timestamp: 3 } },
      }),
      progress({ taskCompletions: { gone: undefined, remote: { failed: true, manual: false } } })
    );
    expect(merged.taskCompletions).toStrictEqual({
      legacy: { complete: true, failed: false },
      kept: { complete: false, failed: false, timestamp: 3 },
      remote: { complete: false, failed: true, manual: false },
    });
  });
  it('lets the newer status win outright, with ties going to the remote side', () => {
    const merged = mergeProgressData(
      progress({
        taskCompletions: {
          undone: { complete: true, timestamp: 1 },
          done: { complete: false, timestamp: 1 },
          tie: { complete: true, failed: false, timestamp: 5 },
          legacy: true,
        },
      }),
      progress({
        taskCompletions: {
          undone: { complete: false, timestamp: 2 },
          done: { complete: true, timestamp: 2 },
          tie: { complete: false, failed: true, timestamp: 5 },
          legacy: false,
        },
      })
    );
    expect(merged.taskCompletions.undone).toStrictEqual({
      complete: false,
      failed: false,
      timestamp: 2,
    });
    expect(merged.taskCompletions.done).toStrictEqual({
      complete: true,
      failed: false,
      timestamp: 2,
    });
    expect(merged.taskCompletions.tie).toStrictEqual({
      complete: false,
      failed: true,
      timestamp: 5,
    });
    expect(merged.taskCompletions.legacy).toStrictEqual({
      complete: false,
      failed: false,
      timestamp: 0,
    });
  });
  it('keeps older-only fields and the earliest EFT completion time', () => {
    const merged = mergeProgressData(
      progress({
        taskCompletions: {
          a: { complete: true, manual: true, eftCompletedAt: 50, timestamp: 1 },
          b: { complete: true, eftCompletedAt: 30, timestamp: 2 },
        },
      }),
      progress({
        taskCompletions: {
          a: { complete: true, eftCompletedAt: 40, timestamp: 2 },
          b: { complete: true, timestamp: 1 },
        },
      })
    );
    expect(merged.taskCompletions.a).toStrictEqual({
      complete: true,
      failed: false,
      manual: true,
      eftCompletedAt: 40,
      timestamp: 2,
    });
    expect(Object.keys(merged.taskCompletions.a ?? {})).toEqual([
      'complete',
      'failed',
      'timestamp',
      'manual',
      'eftCompletedAt',
    ]);
    expect(merged.taskCompletions.b?.eftCompletedAt).toBe(30);
  });
  it('keeps the current NaN clock handling and local-first key order', () => {
    const merged = mergeProgressData(
      progress({
        taskCompletions: { z: { complete: true, timestamp: Number.NaN }, a: { complete: true } },
      }),
      progress({ taskCompletions: { b: { complete: true }, z: { complete: false, timestamp: 1 } } })
    );
    expect(merged.taskCompletions.z?.complete).toBe(true);
    expect(merged.taskCompletions.z?.timestamp).toBeNaN();
    expect(Object.keys(merged.taskCompletions)).toEqual(['z', 'a', 'b']);
  });
});
