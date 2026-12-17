import { describe, expect, it } from 'vitest';
import { buildKappaPath } from '@/features/tasks/kappaPathModel';
import type { Task, TaskCounterDerivation, TaskOtherRequirement } from '@/types/tarkov';
const COLLECTOR = '5c51aac186f77432ea65c552';
type VariableGate = Extract<TaskOtherRequirement, { type: 'globalVariable' }>;
const required = (id: string, status?: string[]) => ({ task: { id }, status });
const task = (id: string, fields: Partial<Task> = {}): Task => ({ id, name: id, ...fields });
const completed = new Set(['hard', 'either-a', 'either-b', 'both-a']);
const isComplete = (id: string) => completed.has(id);
const contributors: TaskCounterDerivation = {
  type: 'taskGroupCompletions',
  groups: [{ anyOf: ['either-a', 'either-b'] }, ['both-a', 'both-b']],
};
const verifiedPool = {
  traderId: 'ragman',
  loyaltyLevel: 2,
  verification: 'verified',
  coverage: 'complete',
  derivation: contributors,
} as const;
const gate = (fields: Partial<VariableGate> = {}): VariableGate => ({
  id: 'gate',
  type: 'globalVariable',
  variableId: 'ragman-2',
  compareMethod: '>=',
  value: 2,
  counter: contributors,
  taskPool: verifiedPool,
  ...fields,
});
const entries = (path: ReturnType<typeof buildKappaPath>) =>
  path.sections.flatMap(({ traders }) => traders.flatMap(({ tasks }) => tasks));
describe('Kappa path evidence', () => {
  it('follows explicit successful completions across traders and keeps catalog tags separate', () => {
    const collector = task(COLLECTOR, { taskRequirements: [required('hard', ['Complete'])] });
    const hard = task('hard', {
      taskRequirements: [
        required('ancestor'),
        required('active', ['active']),
        required('fail', ['completed', 'failed']),
      ],
      trader: { id: 'prapor', name: 'Prapor' },
      traderTaskGroup: 3,
      kappaRequired: true,
    });
    const ancestor = task('ancestor', { traderTaskGroup: 0, taskRequirements: [required('hard')] });
    const catalog = task('tag', {
      kappaRequired: true,
      taskRequirements: [required('not-a-collector-parent')],
    });
    const path = buildKappaPath(
      [
        collector,
        hard,
        ancestor,
        catalog,
        task('active'),
        task('fail'),
        task('not-a-collector-parent'),
      ],
      isComplete
    );
    expect(path.collector).toBe(collector);
    expect(path.collectorComplete).toBe(false);
    expect(path.sections.map(({ section }) => section)).toEqual(['ll3', 'essential', 'other']);
    expect(path.sections[0]?.traders[0]).toMatchObject({
      traderName: 'Prapor',
      requiredCount: 1,
      completedCount: 1,
    });
    expect(entries(path).map(({ task, evidence }) => [task.id, evidence])).toEqual([
      ['hard', 'collector_prerequisite'],
      ['ancestor', 'collector_prerequisite'],
      ['tag', 'catalog'],
    ]);
    expect(path.hasAlternativePrerequisites).toBe(true);
  });
  it('does not rely on graph parent links or count a path that story can bypass', () => {
    const collector = task(COLLECTOR, {
      parents: ['graph-only'],
      taskRequirements: [required('story-branch'), required('unlisted')],
    });
    const storyBranch = task('story-branch', {
      storyUnlocks: [{ id: 'story', name: 'Story' }],
      taskRequirements: [required('bypassed')],
    });
    const path = buildKappaPath(
      [collector, storyBranch, task('bypassed'), task('graph-only')],
      isComplete
    );
    expect(entries(path).map(({ task }) => task.id)).toEqual(['story-branch']);
    expect(path.hasAlternativePrerequisites).toBe(true);
    expect(path.unlistedPrerequisiteIds).toEqual(['unlisted']);
  });
  it('filters catalog tags only, preserving even an out-of-filter hard edge and its gates', () => {
    const hard = task('hard', { otherRequirements: [gate()] });
    const collector = task(COLLECTOR, { taskRequirements: [required(hard.id)] });
    const excluded = task('excluded', { kappaRequired: true });
    const eligible = task('eligible', { kappaRequired: true });
    const path = buildKappaPath(
      [collector, excluded, eligible, hard],
      isComplete,
      (task) => task === eligible
    );
    expect(entries(path).map(({ task }) => task.id)).toEqual(['eligible', 'hard']);
    expect(path.pools[0]?.targetTasks).toEqual([hard]);
  });
  it('deduplicates exact gates but preserves distinct comparison operators and grouped credit', () => {
    const collector = task(COLLECTOR, {
      otherRequirements: [gate(), gate({ compareMethod: '>', value: 1 })],
    });
    const catalog = task('tag', {
      kappaRequired: true,
      otherRequirements: [gate({ id: 'different-id' })],
    });
    const path = buildKappaPath([collector, catalog, task('either-a')], isComplete);
    expect(path.pools).toMatchObject([
      {
        compareMethod: '>=',
        required: 2,
        current: 1,
        verified: true,
        targetTasks: [collector, catalog],
        traderId: 'ragman',
        loyaltyLevel: 2,
      },
      { compareMethod: '>', required: 1, current: 1, verified: true, targetTasks: [collector] },
    ]);
    expect(entries(path).map(({ task }) => task.id)).toEqual(['tag']);
  });
  it('preserves an explicit threshold with no progress claim for incomplete or unresolved pools', () => {
    const collector = task(COLLECTOR, {
      otherRequirements: [
        gate({ taskPool: { ...verifiedPool, coverage: 'partial' } }),
        gate({
          variableId: 'unresolved',
          taskPool: { ...verifiedPool, verification: 'unresolved' },
        }),
        gate({ variableId: 'unmapped', counter: undefined, taskPool: undefined }),
      ],
    });
    const path = buildKappaPath([collector], isComplete);
    expect(
      path.pools.map(({ required, current, verified }) => [required, current, verified])
    ).toEqual([
      [2, undefined, false],
      [2, undefined, false],
      [2, undefined, false],
    ]);
    expect(path.pools[0]?.contributors).toEqual(contributors);
    expect(path.pools[2]?.contributors).toBeUndefined();
  });
  it('returns catalog evidence even if the mode catalog has no Collector', () => {
    const path = buildKappaPath([task('tag', { kappaRequired: true })], isComplete);
    expect(path.collector).toBeUndefined();
    expect(path.collectorComplete).toBe(false);
    expect(entries(path)[0]?.evidence).toBe('catalog');
  });
});
