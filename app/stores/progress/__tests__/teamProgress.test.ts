import { describe, expect, it, vi } from 'vitest';
import {
  buildFactionMap,
  buildInvalidProgressByTeam,
  buildInvalidTasks,
  buildModuleCompletions,
  buildObjectiveCompletions,
  buildPartCompletions,
  buildTasksState,
  collectHideoutPartIds,
  migrateDuplicateObjectiveIds,
  resolveTaskState,
  type TeamHideoutProgress,
  type TeamProgress,
} from '@/stores/progress/teamProgress';
import { createDefaultOwnedProgressData } from '@/utils/progressSanitizers';
import type { UserProgressData } from '@/stores/progressState';
import type { GameEdition, HideoutStation, Task, TaskObjective } from '@/types/tarkov';
const member = (teamId: string, data: Partial<UserProgressData> = {}): TeamProgress => ({
  teamId,
  data: { ...createDefaultOwnedProgressData(), ...data },
});
const withEdition = (
  progress: TeamProgress,
  edition?: Partial<GameEdition>
): TeamHideoutProgress => ({ ...progress, edition: edition as GameEdition | undefined });
const missing = <T>() => undefined as unknown as T;
describe('buildFactionMap', () => {
  it('keeps each member faction and defaults missing ones to USEC', () => {
    expect(
      buildFactionMap([
        member('self', { pmcFaction: 'BEAR' }),
        member('teammate', { pmcFaction: missing() }),
      ])
    ).toEqual({ self: 'BEAR', teammate: 'USEC' });
  });
});
describe('buildObjectiveCompletions', () => {
  it('flags completed objectives per member and treats missing progress as incomplete', () => {
    const objectives = [{ id: 'obj-1' }, { id: 'obj-2' }] as TaskObjective[];
    expect(
      buildObjectiveCompletions(objectives, [
        member('self', { taskObjectives: { 'obj-1': { complete: true } } }),
        member('teammate', { taskObjectives: missing() }),
      ])
    ).toEqual({
      'obj-1': { self: true, teammate: false },
      'obj-2': { self: false, teammate: false },
    });
  });
});
describe('invalid task maps', () => {
  const tasks = [
    { id: 'any-task', factionName: 'Any' },
    { id: 'bear-task', factionName: 'BEAR' },
  ] as Task[];
  it('computes invalid progress from each member faction and completions', () => {
    const invalid = buildInvalidProgressByTeam(tasks, [
      member('usec'),
      member('bear', { pmcFaction: 'BEAR' }),
      member('legacy', { pmcFaction: missing(), taskCompletions: missing() }),
      member('done', { taskCompletions: { 'bear-task': { complete: true } } }),
    ]);
    expect(invalid.usec?.invalidTasks).toEqual({ 'bear-task': true });
    expect(invalid.bear?.invalidTasks).toEqual({});
    expect(invalid.legacy?.invalidTasks).toEqual({ 'bear-task': true });
    expect(invalid.done?.invalidTasks).toEqual({});
  });
  it('reads invalid flags per task and defaults unknown members to valid', () => {
    expect(
      buildInvalidTasks(tasks, ['usec', 'unknown', 'empty'], {
        usec: { invalidTasks: { 'bear-task': true }, invalidObjectives: {} },
        empty: missing(),
      })
    ).toEqual({
      'any-task': { usec: false, unknown: false, empty: false },
      'bear-task': { usec: true, unknown: false, empty: false },
    });
  });
});
describe('buildModuleCompletions', () => {
  const stations = [
    null,
    { id: '', levels: [{ id: 'orphan', level: 1 }] },
    { id: 'no-levels' },
    {
      id: 'stash',
      normalizedName: 'stash',
      levels: [null, { id: '' }, { id: 'stash-1', level: 1 }, { id: 'stash-2', level: 2 }],
    },
    { id: 'cultist', normalizedName: 'cultist-circle', levels: [{ id: 'cultist-1', level: 1 }] },
    { id: 'bench', normalizedName: 'workbench', levels: [{ id: 'bench-1', level: 0 }] },
  ] as unknown as HideoutStation[];
  it('combines manual completions with edition defaults for special stations only', () => {
    const completions = buildModuleCompletions(stations, [
      withEdition(member('self'), { defaultStashLevel: 1, defaultCultistCircleLevel: 1 }),
      withEdition(member('built', { hideoutModules: { 'stash-2': { complete: true } } })),
      withEdition(member('legacy', { hideoutModules: missing() }), {
        defaultStashLevel: missing(),
        defaultCultistCircleLevel: 0,
      }),
    ]);
    expect(completions).toEqual({
      'stash-1': { self: true, built: false, legacy: false },
      'stash-2': { self: false, built: true, legacy: false },
      'cultist-1': { self: true, built: false, legacy: false },
      'bench-1': { self: false, built: false, legacy: false },
    });
    expect(Object.keys(completions)).toEqual(['stash-1', 'stash-2', 'cultist-1', 'bench-1']);
  });
  it('grants tiers at or below a zero default level without an edition', () => {
    const groundFloor = [
      { id: 'stash', normalizedName: 'stash', levels: [{ id: 'stash-0', level: 0 }] },
    ] as HideoutStation[];
    expect(buildModuleCompletions(groundFloor, [withEdition(member('self'))])).toEqual({
      'stash-0': { self: true },
    });
  });
});
describe('hideout part completions', () => {
  it('collects required part ids once in first-seen order', () => {
    const stations = [
      { id: 'no-levels' },
      {
        id: 'a',
        levels: [
          { id: 'a-1' },
          { id: 'a-2', itemRequirements: [{ id: 'part-2' }, { id: '' }, { id: 'part-1' }] },
        ],
      },
      { id: 'b', levels: [{ id: 'b-1', itemRequirements: [{ id: 'part-1' }, { id: 'part-3' }] }] },
    ] as unknown as HideoutStation[];
    expect([...collectHideoutPartIds(stations)]).toEqual(['part-2', 'part-1', 'part-3']);
  });
  it('flags completed parts per member and treats missing progress as incomplete', () => {
    expect(
      buildPartCompletions(new Set(['part-1', 'part-2']), [
        member('self', { hideoutParts: { 'part-1': { complete: true } } }),
        member('teammate', { hideoutParts: missing() }),
      ])
    ).toEqual({
      'part-1': { self: true, teammate: false },
      'part-2': { self: false, teammate: false },
    });
  });
});
describe('task states', () => {
  it.each([
    [{ complete: true }, 'COMPLETE'],
    [true, 'COMPLETE'],
    [{ failed: true }, 'FAILED'],
    [{ complete: true, failed: true }, 'FAILED'],
    [{ active: true }, 'ACTIVE'],
  ] as const)('uses the recorded state %j without checking availability', (completion, state) => {
    const isUnlocked = vi.fn(() => true);
    expect(resolveTaskState(completion, isUnlocked)).toBe(state);
    expect(isUnlocked).not.toHaveBeenCalled();
  });
  it.each([
    [true, 'AVAILABLE'],
    [false, 'LOCKED'],
  ] as const)('falls back to availability %s for unrecorded tasks', (unlocked, state) => {
    expect(resolveTaskState(undefined, () => unlocked)).toBe(state);
    expect(resolveTaskState({ active: false }, () => unlocked)).toBe(state);
  });
  it('maps every task by id and checks availability with that id', () => {
    const isUnlocked = vi.fn((taskId: string) => taskId === 'open');
    expect(
      buildTasksState(
        [{ id: 'done' }, { id: 'open' }, { id: 'locked' }] as Task[],
        { done: { complete: true } },
        isUnlocked
      )
    ).toEqual({ done: 'COMPLETE', open: 'AVAILABLE', locked: 'LOCKED' });
    expect(isUnlocked.mock.calls).toEqual([['open'], ['locked']]);
  });
});
describe('migrateDuplicateObjectiveIds', () => {
  it('reports no change without objectives or a recorded original id', () => {
    const duplicates = new Map([['original', ['duplicate']]]);
    expect(migrateDuplicateObjectiveIds(undefined, duplicates)).toBeUndefined();
    expect(migrateDuplicateObjectiveIds({ other: { count: 1 } }, duplicates)).toBeUndefined();
    expect(migrateDuplicateObjectiveIds({ original: { count: 1 } }, new Map())).toBeUndefined();
  });
  it('copies the original progress to missing duplicates and drops the original id', () => {
    const original = { complete: true, count: 2 };
    const migrated = migrateDuplicateObjectiveIds(
      { original, kept: { count: 1 }, existing: { count: 9 } },
      new Map([['original', ['existing', 'original', 'fresh']]])
    );
    expect(migrated).toEqual({ kept: { count: 1 }, existing: { count: 9 }, fresh: original });
    expect(Object.keys(migrated ?? {})).toEqual(['kept', 'existing', 'fresh']);
    expect(migrated?.fresh).not.toBe(original);
  });
  it('applies duplicate mappings in order so later mappings see earlier moves', () => {
    expect(
      migrateDuplicateObjectiveIds(
        { first: { count: 3 } },
        new Map([
          ['first', ['second']],
          ['second', ['third']],
        ])
      )
    ).toEqual({ third: { count: 3 } });
  });
});
