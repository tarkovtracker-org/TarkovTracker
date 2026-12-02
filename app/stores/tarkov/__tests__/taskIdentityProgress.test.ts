import fixture from '@tarkovtracker/progress-contracts/fixtures/task-id-aliases.json';
import { parseTaskIdAliases } from '@tarkovtracker/progress-contracts/taskIdAliases';
import { describe, expect, it } from 'vitest';
import { defaultState } from '@/stores/progressState';
import { resolveInitialSyncState } from '@/stores/tarkov/initialSyncState';
import { mergeProgressData } from '@/stores/tarkov/progressMerge';
import {
  reconcileModeTaskIdentities,
  reconcileUserTaskIdentities,
  retainResolvedTaskIdentities,
  taskAliasesForMode,
} from '@/stores/tarkov/taskIdentityProgress';
import { taskAvailabilityCandidatesBeforeAliases } from '@/utils/taskAvailabilityConfirmation';
import type { UserProgressData } from '@/stores/progressState';
const ledger = parseTaskIdAliases(fixture);
const aliases = ledger.modes.regular;
const retiredTask = 'placeholder_honest_review';
const retiredObjective = 'placeholder_honest_review_obj01';
const taskId = aliases.tasks[retiredTask]!;
const objectiveId = aliases.objectives[retiredObjective]!.id;
const modeProgress = (overrides: Partial<UserProgressData> = {}): UserProgressData => ({
  ...structuredClone(defaultState.pvp),
  ...overrides,
});
const reconcile = (current: UserProgressData, previous: UserProgressData) =>
  reconcileModeTaskIdentities(mergeProgressData(previous, current), current, previous, aliases);
describe('browser task identity reconciliation', () => {
  it.each([undefined, 30])(
    'preserves the canonical choice with a canonical clock of %s',
    (timestamp) => {
      const canonicalClock = timestamp === undefined ? {} : { timestamp };
      const current = modeProgress({
        taskCompletions: { [retiredTask]: { complete: true, timestamp: 30 } },
        taskObjectives: { [retiredObjective]: { complete: true, count: 8, timestamp: 30 } },
      });
      const previous = modeProgress({
        taskCompletions: { [taskId]: { complete: false, ...canonicalClock } },
        taskObjectives: { [objectiveId]: { count: 1, ...canonicalClock } },
      });
      const resolved = reconcile(current, previous);
      expect(resolved.taskCompletions).toEqual(previous.taskCompletions);
      expect(resolved.taskObjectives).toEqual({
        [objectiveId]: { complete: true, count: 1, ...canonicalClock },
      });
    }
  );
  it('chooses the newest copy of each identity before comparing it with its replacement', () => {
    const current = modeProgress({
      taskCompletions: {
        [retiredTask]: { complete: true },
        [taskId]: { complete: false, timestamp: 10 },
      },
    });
    const previous = modeProgress({
      taskCompletions: {
        [retiredTask]: { complete: true, timestamp: 70 },
        [taskId]: { complete: false, timestamp: 55 },
      },
    });
    expect(reconcile(current, previous).taskCompletions).toEqual({
      [taskId]: { complete: false, timestamp: 55 },
    });
  });
  it.each([false, true])(
    'keeps the newer reset epoch regardless of input order (%s)',
    (reverse) => {
      const current = modeProgress({
        progressEpoch: 2,
        taskObjectives: { [retiredObjective]: { count: 0, timestamp: 3 } },
      });
      const previous = modeProgress({
        progressEpoch: 1,
        taskCompletions: { [taskId]: { complete: true, timestamp: 50 } },
        taskObjectives: { [objectiveId]: { complete: true, count: 8, timestamp: 50 } },
      });
      const resolved = reverse ? reconcile(previous, current) : reconcile(current, previous);
      expect(resolved.progressEpoch).toBe(2);
      expect(resolved.taskCompletions).toEqual({});
      expect(resolved.taskObjectives).toEqual({ [objectiveId]: { count: 0, timestamp: 3 } });
    }
  );
  it('collapses duplicates before bounding confirmations retained from disk', () => {
    const stored = {
      [taskId]: { requirements: 'current', timestamp: 3000 },
      [retiredTask]: { requirements: 'obsolete', timestamp: 2000 },
      ...Object.fromEntries(
        Array.from({ length: 999 }, (_, index) => [
          `other-${index}`,
          { requirements: 'confirmed', timestamp: index },
        ])
      ),
    };
    const local = modeProgress({
      taskAvailability: taskAvailabilityCandidatesBeforeAliases(stored),
    });
    const resolved = reconcile(modeProgress(), local).taskAvailability!;
    expect(Object.keys(resolved)).toHaveLength(1000);
    expect(resolved).not.toHaveProperty(retiredTask);
    expect(resolved[taskId]).toEqual(stored[taskId]);
    expect(resolved['other-0']).toEqual(stored['other-0']);
  });
  it('keeps remote confirmation ties for unmapped tasks when startup prefers the local snapshot', () => {
    const local = modeProgress({
      taskAvailability: { ordinary: { requirements: 'local', timestamp: 10 } },
    });
    const remote = modeProgress({
      taskAvailability: { ordinary: { requirements: 'remote', timestamp: 10 } },
    });
    const resolved = resolveInitialSyncState(
      { ...defaultState, pvp: local },
      { ...defaultState, pvp: remote },
      200,
      100,
      0,
      0,
      { taskIdAliases: ledger, modeUpdatedAt: { pvp: 100 } }
    );
    expect(resolved.pvp.taskAvailability).toEqual(remote.taskAvailability);
  });
  it('keeps unrelated pending edits while preventing a pending retired ID from returning', () => {
    const resolved = modeProgress({
      taskObjectives: { [objectiveId]: { count: 2, timestamp: 30 } },
      taskAvailability: { ordinary: { requirements: 'remote', timestamp: 20 } },
    });
    const pending = modeProgress({
      taskObjectives: {
        [retiredObjective]: { count: 9, timestamp: 10 },
        other: { count: 3, timestamp: 40 },
      },
      taskAvailability: { ordinary: { requirements: '', timestamp: 25 } },
    });
    const next = retainResolvedTaskIdentities(pending, resolved, aliases);
    expect(next.taskObjectives).toEqual({
      ...resolved.taskObjectives,
      other: pending.taskObjectives.other,
    });
    expect(next.taskAvailability).toEqual(pending.taskAvailability);
  });
  it('uses only the mode’s published mappings without rewriting activity', () => {
    const task = 'placeholder_uninvited_guests_part_1';
    const seasonTaskId = ledger.modes['pvp-season'].tasks[task]!;
    const status = { complete: true, timestamp: 50 };
    const history = [
      {
        id: 'activity',
        timestamp: 50,
        type: 'task' as const,
        action: 'complete' as const,
        title: 'Completed',
        details: task,
      },
    ];
    const progress = modeProgress({
      taskCompletions: { [task]: status },
      manualActivityHistory: history,
    });
    const resolved = reconcileUserTaskIdentities(
      { ...defaultState, pvp: progress, pve: progress, seasonal: progress },
      ledger
    );
    expect(resolved.pvp.taskCompletions).toEqual({ [task]: status });
    expect(resolved.pve).toBe(progress);
    expect(taskAliasesForMode(ledger, 'pve')).toBeUndefined();
    expect(resolved.seasonal.taskCompletions).toEqual({ [seasonTaskId]: status });
    expect(resolved.seasonal.manualActivityHistory).toBe(history);
  });
});
