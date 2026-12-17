import { describe, expect, it } from 'vitest';
import {
  appendMissingTasks,
  formatStageTimings,
  getTaskObjectives,
  hasObjectiveMaps,
  isGlobalTask,
  isObjectiveOnMap,
  isRaidRelevantObjective,
  resolveMapViewIds,
  taskHasMap,
} from '@/features/tasks/taskListFiltering';
import type { Task, TaskObjective } from '@/types/tarkov';
const objective = (overrides: Partial<TaskObjective> = {}): TaskObjective => ({
  id: 'objective',
  ...overrides,
});
const task = (id: string, objectives?: unknown): Task =>
  ({ id, name: id, objectives }) as unknown as Task;
describe('isRaidRelevantObjective', () => {
  it.each([
    'shoot',
    'extract',
    'mark',
    'visit',
    'findItem',
    'findQuestItem',
    'plantItem',
    'plantQuestItem',
    'useItem',
    'experience',
  ])('counts %s objectives as done in raid', (type) => {
    expect(isRaidRelevantObjective(objective({ type }))).toBe(true);
  });
  it('counts only found-in-raid hand-ins', () => {
    expect(isRaidRelevantObjective(objective({ type: 'giveItem', foundInRaid: true }))).toBe(true);
    expect(isRaidRelevantObjective(objective({ type: 'giveItem', foundInRaid: false }))).toBe(
      false
    );
    expect(isRaidRelevantObjective(objective({ type: 'giveItem' }))).toBe(false);
  });
  it('rejects other, missing, and absent objectives', () => {
    expect(isRaidRelevantObjective(objective({ type: 'traderLevel' }))).toBe(false);
    expect(isRaidRelevantObjective(objective())).toBe(false);
    expect(isRaidRelevantObjective(null)).toBe(false);
    expect(isRaidRelevantObjective(undefined)).toBe(false);
  });
});
describe('getTaskObjectives', () => {
  it('returns array objectives as they are', () => {
    const objectives = [objective()];
    expect(getTaskObjectives(task('a', objectives))).toBe(objectives);
  });
  it('normalizes object-form objectives and treats missing objectives as empty', () => {
    const first = objective({ id: 'first' });
    expect(getTaskObjectives(task('a', { 0: first, 1: null }))).toEqual([first]);
    expect(getTaskObjectives(task('a'))).toEqual([]);
  });
});
describe('map objective predicates', () => {
  const onCustoms = objective({ type: 'mark', maps: [{ id: 'customs' }] });
  it('matches map-type objectives on one of the selected maps', () => {
    expect(isObjectiveOnMap(onCustoms, ['woods', 'customs'])).toBe(true);
    expect(isObjectiveOnMap(onCustoms, ['woods'])).toBe(false);
    expect(
      isObjectiveOnMap(objective({ type: 'giveItem', maps: [{ id: 'customs' }] }), ['customs'])
    ).toBe(false);
    expect(isObjectiveOnMap(objective({ type: 'mark' }), ['customs'])).toBe(false);
    expect(isObjectiveOnMap(null, ['customs'])).toBe(false);
  });
  it('detects map-type objectives tied to any map', () => {
    expect(hasObjectiveMaps(onCustoms)).toBe(true);
    expect(hasObjectiveMaps(objective({ type: 'mark', maps: [] }))).toBe(false);
    expect(hasObjectiveMaps(objective({ type: 'experience', maps: [{ id: 'customs' }] }))).toBe(
      false
    );
    expect(hasObjectiveMaps(undefined)).toBe(false);
  });
  it('finds tasks with an objective on the selected maps, including object-form lists', () => {
    expect(taskHasMap(task('a', [objective({ type: 'shoot' }), onCustoms]), ['customs'])).toBe(
      true
    );
    expect(taskHasMap(task('b', { first: onCustoms }), ['customs'])).toBe(true);
    expect(taskHasMap(task('c', [onCustoms]), ['woods'])).toBe(false);
  });
});
describe('isGlobalTask', () => {
  it('needs a raid objective and no map-tied objective', () => {
    expect(isGlobalTask(task('raid', [objective({ type: 'shoot' })]))).toBe(true);
    expect(
      isGlobalTask(
        task('mapped', [
          objective({ type: 'shoot' }),
          objective({ type: 'mark', maps: [{ id: 'customs' }] }),
        ])
      )
    ).toBe(false);
    expect(isGlobalTask(task('trader', [objective({ type: 'traderLevel' })]))).toBe(false);
    expect(isGlobalTask(task('empty'))).toBe(false);
  });
  it('ignores map tags on objective types that are not shown on maps', () => {
    const tagged = objective({ type: 'experience', maps: [{ id: 'customs' }] });
    expect(isGlobalTask(task('tagged', [tagged]))).toBe(true);
  });
});
describe('resolveMapViewIds', () => {
  const mergedMaps = [
    { id: 'gz', mergedIds: ['gz', 'gz-21'] },
    { id: 'customs' },
    { id: 'woods', mergedIds: [] },
  ];
  it('expands a map to the merged view that contains it', () => {
    expect(resolveMapViewIds('gz-21', mergedMaps)).toEqual(['gz', 'gz-21']);
    expect(resolveMapViewIds('gz', mergedMaps)).toEqual(['gz', 'gz-21']);
  });
  it('falls back to the selected map alone', () => {
    expect(resolveMapViewIds('customs', mergedMaps)).toEqual(['customs']);
    expect(resolveMapViewIds('woods', mergedMaps)).toEqual(['woods']);
    expect(resolveMapViewIds('labs', [])).toEqual(['labs']);
  });
});
describe('appendMissingTasks', () => {
  it('appends unlisted candidates in order without repeating an ID', () => {
    const listed = [task('a'), task('b')];
    const candidates = [task('b'), task('c'), task('d'), task('c')];
    const result = appendMissingTasks(listed, candidates);
    expect(result.map(({ id }) => id)).toEqual(['a', 'b', 'c', 'd']);
    expect(result[2]).toBe(candidates[1]);
    expect(listed.map(({ id }) => id)).toEqual(['a', 'b']);
  });
  it('keeps the listed tasks when there is nothing to add', () => {
    const listed = [task('a')];
    expect(appendMissingTasks(listed, [])).toEqual(listed);
  });
});
describe('formatStageTimings', () => {
  it('rounds every stage to a tenth of a millisecond while perf logging is on', () => {
    const formatted = formatStageTimings({ totalMs: 12.345, sortMs: 0.04, groupMs: 2 }, true);
    expect(formatted).toEqual({ totalMs: 12.3, sortMs: 0, groupMs: 2 });
    expect(Object.keys(formatted)).toEqual(['totalMs', 'sortMs', 'groupMs']);
  });
  it('blanks every stage while perf logging is off', () => {
    expect(formatStageTimings({ totalMs: 5, sortMs: 1 }, false)).toStrictEqual({
      totalMs: undefined,
      sortMs: undefined,
    });
  });
});
