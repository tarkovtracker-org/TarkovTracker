import { describe, expect, it, vi } from 'vitest';
import { reactive, watch } from 'vue';
import {
  actions,
  getters,
  migrateToGameModeStructure,
  type UserState,
} from '@/stores/progressState';
import { ACTIVE_SEASON_NUMBER, TASK_ID_REGISTRY } from '@/utils/constants';
import {
  hasImportedAcceptance,
  hasManualAcceptance,
  importedAcceptanceSignature,
} from '@/utils/shiftingBalanceAcceptance';
import { MAX_CONFIRMATION_TIMESTAMP } from '@/utils/taskAvailabilityConfirmation';
import { otherRequirementsSignature } from '@/utils/tasks/requirements';
import type { ManualActivityEntry } from '@/types/progress';
import type { Task } from '@/types/tarkov';
const createBaseState = (): UserState =>
  ({
    currentGameMode: 'pvp',
    gameEdition: 1,
    tarkovUid: null,
    pvp: {
      level: 1,
      pmcFaction: 'USEC',
      displayName: null,
      taskObjectives: {},
      taskCompletions: {},
      hideoutParts: {},
      hideoutModules: {},
      traders: {},
      skills: {},
      prestigeLevel: 0,
      skillOffsets: {},
      storyChapters: {},
    },
    pve: {
      level: 1,
      pmcFaction: 'USEC',
      displayName: null,
      taskObjectives: {},
      taskCompletions: {},
      hideoutParts: {},
      hideoutModules: {},
      traders: {},
      skills: {},
      prestigeLevel: 0,
      skillOffsets: {},
      storyChapters: {},
    },
  }) as UserState;
const createStateWithTaskCompletion = (completion: unknown): UserState =>
  ({
    ...createBaseState(),
    pvp: {
      ...createBaseState().pvp,
      taskCompletions: { 'task-1': completion },
    },
  }) as UserState;
describe('progressState getters task completion compatibility', () => {
  it('treats legacy boolean completions as complete', () => {
    const state = createStateWithTaskCompletion(true);
    expect(getters.isTaskComplete(state)('task-1')).toBe(true);
    expect(getters.isTaskFailed(state)('task-1')).toBe(false);
  });
  it('treats complete+failed as failed precedence', () => {
    const state = createStateWithTaskCompletion({ complete: true, failed: true });
    expect(getters.isTaskComplete(state)('task-1')).toBe(false);
    expect(getters.isTaskFailed(state)('task-1')).toBe(true);
  });
  it('reads active completions and defaults missing or explicitly false flags to inactive', () => {
    const activeState = createStateWithTaskCompletion({
      active: true,
      complete: false,
      failed: false,
    });
    const inactiveState = createStateWithTaskCompletion({
      active: false,
      complete: false,
      failed: false,
    });
    const legacyState = createStateWithTaskCompletion({ complete: false, failed: false });
    expect(getters.isTaskActive(activeState)('task-1')).toBe(true);
    expect(getters.isTaskActive(inactiveState)('task-1')).toBe(false);
    expect(getters.isTaskActive(legacyState)('task-1')).toBe(false);
  });
});
describe('progressState task lifecycle', () => {
  const acceptTask: (this: UserState, taskId: string) => void = actions.setTaskActive;
  it.each([
    { action: 'accept', prior: undefined, apply: acceptTask, next: true },
    { action: 'undo', prior: true, apply: actions.setTaskAcceptanceUnknown, next: undefined },
  ])('preserves valid legacy Jaeger evidence through $action', ({ prior, apply, next }) => {
    const id = TASK_ID_REGISTRY.CUT_DOWN_TO_THE_ROOT;
    const state = createBaseState();
    state.pvp.taskCompletions[id] = {
      complete: false,
      timestamp: 1000,
      ...(prior && { active: prior }),
    };
    state.pvp.taskAvailability = {
      [id]: { timestamp: 1000, requirements: importedAcceptanceSignature(id)! },
    };
    const hasEvidence = () =>
      hasImportedAcceptance(id, {
        completions: state.pvp.taskCompletions,
        confirmations: state.pvp.taskAvailability,
      });
    expect(hasEvidence()).toBe(true);
    apply.call(state, id);
    expect(state.pvp.taskCompletions[id]?.active).toBe(next);
    expect(hasEvidence()).toBe(true);
    actions.setTaskUncompleted.call(state, id);
    expect(hasEvidence()).toBe(false);
    actions.setTaskActive.call(state, id);
    expect(hasEvidence()).toBe(false);
  });
  it.each([
    { action: 'accept', prior: undefined, apply: acceptTask },
    { action: 'undo', prior: true, apply: actions.setTaskAcceptanceUnknown },
  ])(
    'preserves the manual Jaeger observation through $action without reviving it after reset',
    ({ prior, apply }) => {
      const id = TASK_ID_REGISTRY.CUT_DOWN_TO_THE_ROOT;
      const dependent: Task = {
        id: TASK_ID_REGISTRY.PRESERVE_A_VALUABLE_PIECE,
        taskRequirements: [{ task: { id }, status: ['active'] }],
        otherRequirements: [{ type: 'dialogue', id: 'other-gate', traders: ['jaeger'] }],
      };
      const state = createBaseState();
      const completions = state.pvp.taskCompletions;
      completions[id] = { complete: false, timestamp: 1000, ...(prior && { active: prior }) };
      const signature = () => otherRequirementsSignature(dependent, completions)!;
      state.pvp.taskAvailability = {
        [dependent.id]: { timestamp: 1000, requirements: signature() },
      };
      const hasEvidence = () =>
        hasManualAcceptance(
          dependent.id,
          id,
          { completions, confirmations: state.pvp.taskAvailability },
          signature()
        );
      expect(hasEvidence()).toBe(true);
      apply.call(state, id);
      expect(hasEvidence()).toBe(true);
      actions.setTaskUncompleted.call(state, id);
      expect(hasEvidence()).toBe(false);
      actions.setTaskActive.call(state, id);
      expect(hasEvidence()).toBe(false);
    }
  );
  it.each([
    { previous: 5000, confirmation: undefined, expected: 5001 },
    { previous: 9000, confirmation: 8000, expected: 9001 },
    { previous: 5000, confirmation: 10000, expected: 10001 },
    {
      previous: 5000,
      confirmation: MAX_CONFIRMATION_TIMESTAMP,
      expected: MAX_CONFIRMATION_TIMESTAMP,
    },
  ])(
    'restores unknown acceptance atomically after clocks $previous/$confirmation',
    ({ previous, confirmation, expected }) => {
      const state = reactive(
        createStateWithTaskCompletion({
          active: true,
          complete: false,
          failed: false,
          timestamp: previous,
        })
      );
      if (confirmation !== undefined)
        state.pvp.taskAvailability = {
          'task-1': { timestamp: confirmation, requirements: 'gate' },
        };
      const observed: Array<{ active: boolean | undefined; timestamp: number | undefined }> = [];
      const stop = watch(
        () => state.pvp.taskCompletions['task-1'],
        (row) => observed.push({ active: row?.active, timestamp: row?.timestamp }),
        { flush: 'sync' }
      );
      const now = vi.spyOn(Date, 'now').mockReturnValue(5000);
      try {
        actions.setTaskAcceptanceUnknown.call(state, 'task-1');
        expect(state.pvp.taskCompletions['task-1']).not.toHaveProperty('active');
        expect(observed).toEqual([{ active: undefined, timestamp: expected }]);
      } finally {
        now.mockRestore();
        stop();
      }
    }
  );
  it('rejects unknown restoration at a saturated status clock without mutating it', () => {
    const state = reactive(
      createStateWithTaskCompletion({
        active: true,
        complete: false,
        failed: false,
        timestamp: MAX_CONFIRMATION_TIMESTAMP,
      })
    );
    const original = state.pvp.taskCompletions['task-1'];
    const observed = vi.fn();
    const stop = watch(() => state.pvp.taskCompletions['task-1'], observed, { flush: 'sync' });
    try {
      expect(() => actions.setTaskAcceptanceUnknown.call(state, 'task-1')).toThrow(
        'Task acceptance clock cannot advance'
      );
      expect(state.pvp.taskCompletions['task-1']).toBe(original);
      expect(observed).not.toHaveBeenCalled();
    } finally {
      stop();
    }
  });
  const statusWriters = [
    { name: 'accept', write: actions.setTaskActive },
    { name: 'complete', write: actions.setTaskComplete },
    { name: 'fail', write: actions.setTaskFailed },
    { name: 'uncomplete', write: actions.setTaskUncompleted },
  ];
  it.each(statusWriters)(
    'orders $name after existing task and confirmation clocks',
    ({ write }) => {
      const state = createStateWithTaskCompletion({ timestamp: 20000 });
      state.pvp.taskAvailability = { 'task-1': { timestamp: 10000, requirements: 'gate' } };
      const now = vi.spyOn(Date, 'now').mockReturnValue(5000);
      try {
        write.call(state, 'task-1');
        expect(state.pvp.taskCompletions['task-1']?.timestamp).toBe(20001);
        write.call(state, 'task-1');
        expect(state.pvp.taskCompletions['task-1']?.timestamp).toBe(20002);
      } finally {
        now.mockRestore();
      }
    }
  );
  it.each(statusWriters)(
    'preserves ordinary $name writes at the persistable clock ceiling',
    ({ name, write }) => {
      const state = createStateWithTaskCompletion({ timestamp: MAX_CONFIRMATION_TIMESTAMP });
      state.pvp.taskAvailability = {
        'task-1': { timestamp: MAX_CONFIRMATION_TIMESTAMP, requirements: 'gate' },
      };
      const now = vi.spyOn(Date, 'now').mockReturnValue(5000);
      try {
        expect(() => write.call(state, 'task-1')).not.toThrow();
        expect(state.pvp.taskCompletions['task-1']).toMatchObject({
          active: name === 'accept',
          complete: ['complete', 'fail'].includes(name),
          failed: name === 'fail',
          timestamp: MAX_CONFIRMATION_TIMESTAMP,
        });
      } finally {
        now.mockRestore();
      }
    }
  );
  it('writes canonical active, completed, failed, and neutral states', () => {
    const state = createBaseState();
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(5000);
    try {
      actions.setTaskActive.call(state, 'task-1');
      expect(state.pvp.taskCompletions['task-1']).toEqual({
        active: true,
        complete: false,
        failed: false,
        manual: false,
        timestamp: 5000,
      });
      actions.setTaskComplete.call(state, 'task-1');
      expect(state.pvp.taskCompletions['task-1']).toMatchObject({
        active: false,
        complete: true,
        failed: false,
      });
      actions.setTaskFailed.call(state, 'task-1');
      expect(state.pvp.taskCompletions['task-1']).toMatchObject({
        active: false,
        complete: true,
        failed: true,
      });
      actions.setTaskUncompleted.call(state, 'task-1');
      expect(state.pvp.taskCompletions['task-1']).toMatchObject({
        active: false,
        complete: false,
        failed: false,
      });
    } finally {
      nowSpy.mockRestore();
    }
  });
});
describe('task availability confirmations', () => {
  it('confirms and clears without touching task status or objectives', () => {
    // Review #979: confirming must not create a completion record that reads as active, and a
    // clear must not rewrite (and so on merge override) another device's status.
    const state = createBaseState();
    state.pvp.taskObjectives.objective = { count: 2, complete: false };
    actions.confirmTaskAvailability.call(state, 'task', 'requirements');
    expect(state.pvp.taskCompletions.task).toBeUndefined();
    expect(state.pvp.taskAvailability?.task?.requirements).toBe('requirements');
    actions.clearTaskAvailability.call(state, 'task');
    expect(state.pvp.taskCompletions.task).toBeUndefined();
    expect(state.pvp.taskAvailability?.task?.requirements).toBe('');
    expect(state.pvp.taskObjectives.objective).toEqual({ count: 2, complete: false });
  });
  it('leaves an existing completion untouched when clearing', () => {
    const state = createBaseState();
    const completion = { complete: true, failed: false, manual: true, timestamp: 10 };
    state.pvp.taskCompletions.task = { ...completion };
    actions.clearTaskAvailability.call(state, 'task');
    expect(state.pvp.taskCompletions.task).toEqual(completion);
  });
  it('stamps confirmations after the status clock and after the previous confirmation', () => {
    const state = createBaseState();
    const future = Date.now() + 60_000;
    state.pvp.taskCompletions.task = { complete: false, failed: false, timestamp: future };
    actions.confirmTaskAvailability.call(state, 'task', 'requirements');
    const first = state.pvp.taskAvailability!.task!.timestamp;
    expect(first).toBeGreaterThanOrEqual(future);
    actions.clearTaskAvailability.call(state, 'task');
    expect(state.pvp.taskAvailability!.task!.timestamp).toBeGreaterThan(first);
  });
  it('advances a status change past a confirmation stamped by a clock running ahead', () => {
    const state = createBaseState();
    const ahead = Date.now() + 3_600_000;
    state.pvp.taskAvailability = { task: { requirements: 'requirements', timestamp: ahead } };
    for (const action of [
      actions.setTaskComplete,
      actions.setTaskFailed,
      actions.setTaskUncompleted,
    ]) {
      action.call(state, 'task');
      expect(state.pvp.taskCompletions.task!.timestamp!).toBeGreaterThan(ahead);
    }
  });
  it('scopes confirmations to the current mode and retires them on later status changes', () => {
    const state = createBaseState();
    for (const action of [
      actions.setTaskUncompleted,
      actions.setTaskComplete,
      actions.setTaskFailed,
    ]) {
      actions.confirmTaskAvailability.call(state, 'task', 'requirements');
      expect(state.pve.taskAvailability?.task).toBeUndefined();
      const confirmedAt = state.pvp.taskAvailability!.task!.timestamp;
      vi.useFakeTimers();
      vi.setSystemTime(confirmedAt + 5);
      action.call(state, 'task');
      expect(state.pvp.taskCompletions.task!.timestamp!).toBeGreaterThan(confirmedAt);
      vi.useRealTimers();
    }
  });
});
describe('story objective completion clock', () => {
  it('stamps a completion after an entry another device wrote ahead', () => {
    const state = createBaseState();
    const ahead = Date.now() + 3_600_000;
    state.pvp.storyChapters.boreas = {
      objectives: { drives: { complete: false, timestamp: ahead } },
    };
    actions.setStoryObjectiveComplete.call(state, 'boreas', 'drives');
    const entry = state.pvp.storyChapters.boreas.objectives!.drives!;
    expect(entry.complete).toBe(true);
    expect(entry.timestamp!).toBeGreaterThan(ahead);
  });
  it('stamps an uncompletion after an entry another device wrote ahead', () => {
    const state = createBaseState();
    const ahead = Date.now() + 3_600_000;
    state.pvp.storyChapters.boreas = {
      objectives: { drives: { complete: true, timestamp: ahead } },
    };
    actions.setStoryObjectiveUncomplete.call(state, 'boreas', 'drives');
    const entry = state.pvp.storyChapters.boreas.objectives!.drives!;
    expect(entry.complete).toBe(false);
    expect(entry.timestamp!).toBeGreaterThan(ahead);
  });
});
describe('progressState storyline timestamps', () => {
  it('records timestamps for storyline uncomplete actions', () => {
    const state = createBaseState();
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(5000);
    try {
      actions.setStoryChapterUncomplete.call(state, 'chapter-1');
      actions.setStoryObjectiveUncomplete.call(state, 'chapter-1', 'objective-1');
      expect(state.pvp.storyChapters['chapter-1']).toMatchObject({
        complete: false,
        timestamp: 5000,
        objectives: {
          'objective-1': {
            complete: false,
            timestamp: 5000,
          },
        },
      });
    } finally {
      nowSpy.mockRestore();
    }
  });
});
describe('migrateToGameModeStructure', () => {
  it('preserves linked uid while stripping legacy tarkov.dev payloads', () => {
    const migrated = migrateToGameModeStructure({
      currentGameMode: 'pvp',
      gameEdition: 4,
      tarkovUid: 67890,
      pvp: {
        level: 20,
        pmcFaction: 'USEC',
        tarkovDevProfile: {
          aid: 12345,
          importedAt: 111,
        },
      },
      pve: {
        level: 12,
        pmcFaction: 'BEAR',
        tarkovDevProfile: {
          aid: 67890,
          importedAt: 222,
        },
      },
    });
    expect(migrated.tarkovUid).toBe(67890);
    expect(migrated.pvp).not.toHaveProperty('tarkovDevProfile');
    expect(migrated.pve).not.toHaveProperty('tarkovDevProfile');
  });
  it('keeps seasonal progress when the stored season matches the active season', () => {
    const migrated = migrateToGameModeStructure({
      currentGameMode: 'seasonal',
      pvp: { level: 5 },
      pve: { level: 3 },
      seasonal: { level: 20 },
      seasonalSeasonNumber: ACTIVE_SEASON_NUMBER,
    });
    expect(migrated.seasonal.level).toBe(20);
    expect(migrated.seasonalSeasonNumber).toBe(ACTIVE_SEASON_NUMBER);
  });
  it('discards seasonal progress when no stored season number is present', () => {
    const migrated = migrateToGameModeStructure({
      currentGameMode: 'seasonal',
      pvp: { level: 5 },
      pve: { level: 3 },
      seasonal: { level: 20 },
    });
    expect(migrated.seasonal.level).toBe(1);
    expect(migrated.seasonalSeasonNumber).toBe(ACTIVE_SEASON_NUMBER);
  });
  it('does not reuse a seasonal legacy payload as PvP compatibility data', () => {
    const migrated = migrateToGameModeStructure({
      currentGameMode: 'seasonal',
      seasonalSeasonNumber: ACTIVE_SEASON_NUMBER,
      level: 27,
      taskCompletions: { 'task-1': { complete: true } },
    });
    expect(migrated.seasonal.level).toBe(27);
    expect(migrated.pvp.level).toBe(1);
    expect(migrated.pvp.taskCompletions).toEqual({});
    expect(migrated.pve.level).toBe(1);
  });
  it('discards seasonal progress carried over from a previous season', () => {
    const migrated = migrateToGameModeStructure({
      currentGameMode: 'seasonal',
      pvp: { level: 5 },
      pve: { level: 3 },
      seasonal: { level: 20, taskCompletions: { 'task-1': { complete: true } } },
      seasonalSeasonNumber: ACTIVE_SEASON_NUMBER - 1,
    });
    expect(migrated.seasonal.level).toBe(1);
    expect(migrated.seasonal.taskCompletions).toEqual({});
    expect(migrated.seasonalSeasonNumber).toBe(ACTIVE_SEASON_NUMBER);
    expect(migrated.pvp.level).toBe(5);
    expect(migrated.pve.level).toBe(3);
  });
});
describe('migrateToGameModeStructure input shapes', () => {
  const STATE_KEYS = [
    'currentGameMode',
    'gameEdition',
    'tarkovUid',
    'pvp',
    'pve',
    'seasonal',
    'seasonalSeasonNumber',
  ];
  it('keeps the stored account fields of the current structure without validating them', () => {
    const migrated = migrateToGameModeStructure({
      currentGameMode: 'garbage',
      gameEdition: 'x',
      tarkovUid: 0,
      pvp: { level: 4 },
      pve: { level: 2 },
    });
    expect(Object.keys(migrated)).toEqual(STATE_KEYS);
    expect(migrated.currentGameMode).toBe('garbage');
    expect(migrated.gameEdition).toBe('x');
    expect(migrated.tarkovUid).toBe(0);
    expect([migrated.pvp.level, migrated.pve.level, migrated.seasonal.level]).toEqual([4, 2, 1]);
    const defaults = migrateToGameModeStructure({ currentGameMode: '', pvp: {}, pve: {} });
    expect([defaults.currentGameMode, defaults.gameEdition, defaults.tarkovUid]).toEqual([
      'pvp',
      1,
      null,
    ]);
  });
  it('moves partial legacy progress to PvP unless Seasonal is selected', () => {
    const pve = migrateToGameModeStructure({ currentGameMode: 'pve', level: 8, pve: { level: 2 } });
    expect(Object.keys(pve)).toEqual(STATE_KEYS);
    expect([pve.currentGameMode, pve.pvp.level, pve.pve.level, pve.seasonal.level]).toEqual([
      'pve',
      8,
      2,
      1,
    ]);
    const invalid = migrateToGameModeStructure({
      currentGameMode: 'garbage',
      gameEdition: 3,
      tarkovUid: 5,
      level: 12,
    });
    expect([invalid.currentGameMode, invalid.pvp.level, invalid.pve.level]).toEqual(['pvp', 12, 1]);
    expect([invalid.gameEdition, invalid.tarkovUid]).toEqual([3, 5]);
    const kept = migrateToGameModeStructure({
      currentGameMode: 'pve',
      pvp: { level: 9 },
      level: 30,
    });
    expect([kept.pvp.level, kept.pve.level, kept.seasonal.level]).toEqual([9, 1, 1]);
  });
  it('moves partial legacy progress to Seasonal and reconciles its season', () => {
    const seasonal = migrateToGameModeStructure({
      currentGameMode: 'seasonal',
      pvp: { level: 4 },
      level: 11,
      seasonalSeasonNumber: ACTIVE_SEASON_NUMBER,
    });
    expect([seasonal.pvp.level, seasonal.pve.level, seasonal.seasonal.level]).toEqual([4, 1, 11]);
    const stored = migrateToGameModeStructure({
      currentGameMode: 'seasonal',
      pvp: { level: 2 },
      seasonal: { level: 6 },
      level: 40,
      seasonalSeasonNumber: ACTIVE_SEASON_NUMBER,
    });
    expect([stored.pvp.level, stored.pve.level, stored.seasonal.level]).toEqual([2, 1, 6]);
    const stale = migrateToGameModeStructure({
      currentGameMode: 'seasonal',
      level: 11,
      seasonalSeasonNumber: ACTIVE_SEASON_NUMBER - 1,
    });
    expect([stale.seasonal.level, stale.seasonalSeasonNumber]).toEqual([1, ACTIVE_SEASON_NUMBER]);
  });
  it('treats state without a stored mode as PvP-only legacy progress', () => {
    const legacy = migrateToGameModeStructure({
      level: 15,
      gameEdition: 2,
      tarkovUid: 77,
      seasonalSeasonNumber: 1,
      pvp: { level: 9 },
      pve: { level: 4 },
    });
    expect(Object.keys(legacy)).toEqual(STATE_KEYS);
    expect([legacy.currentGameMode, legacy.gameEdition, legacy.tarkovUid]).toEqual(['pvp', 2, 77]);
    expect([legacy.pvp.level, legacy.pve.level, legacy.seasonal.level]).toEqual([15, 1, 1]);
    expect(legacy.seasonalSeasonNumber).toBe(ACTIVE_SEASON_NUMBER);
    expect(legacy.pve).not.toBe(legacy.seasonal);
    for (const input of [null, undefined, 5]) {
      const migrated = migrateToGameModeStructure(input);
      expect([migrated.currentGameMode, migrated.gameEdition, migrated.tarkovUid]).toEqual([
        'pvp',
        1,
        null,
      ]);
      expect(migrated.pvp).toEqual(migrated.pve);
    }
  });
});
describe('manual activity history actions', () => {
  const entry = (overrides: Partial<ManualActivityEntry> = {}): ManualActivityEntry => ({
    id: 'manual-1',
    timestamp: 1000,
    type: 'task',
    action: 'complete',
    title: 'Completed Task: Debut',
    ...overrides,
  });
  it('writes entries into the selected mode only', () => {
    const state = createBaseState();
    actions.addManualActivityEntries.call(state, [entry({ id: 'pvp-1' })]);
    expect(
      getters
        .getManualActivityHistory(state)()
        .map((item) => item.id)
    ).toEqual(['pvp-1']);
    expect(state.pve.manualActivityHistory ?? []).toEqual([]);
    actions.switchGameMode.call(state, 'pve');
    expect(getters.getManualActivityHistory(state)()).toEqual([]);
    actions.addManualActivityEntries.call(state, [entry({ id: 'pve-1' })]);
    expect(
      getters
        .getManualActivityHistory(state)()
        .map((item) => item.id)
    ).toEqual(['pve-1']);
    expect(state.pvp.manualActivityHistory?.map((item) => item.id)).toEqual(['pvp-1']);
  });
  it('orders entries newest first and collapses duplicate ids', () => {
    const state = createBaseState();
    actions.addManualActivityEntries.call(state, [entry({ id: 'dup', timestamp: 100 })]);
    actions.addManualActivityEntries.call(state, [entry({ id: 'other', timestamp: 500 })]);
    actions.addManualActivityEntries.call(state, [
      entry({ id: 'dup', timestamp: 900, title: 'Newer' }),
    ]);
    const history = getters.getManualActivityHistory(state)();
    expect(history.map((item) => item.id)).toEqual(['dup', 'other']);
    expect(history[0]?.title).toBe('Newer');
  });
  it('caps the history at 50 entries, retaining the newest', () => {
    const state = createBaseState();
    actions.addManualActivityEntries.call(
      state,
      Array.from({ length: 70 }, (_unused, index) =>
        entry({ id: `manual-${index}`, timestamp: 1000 + index })
      )
    );
    const history = getters.getManualActivityHistory(state)();
    expect(history).toHaveLength(50);
    expect(history[0]?.id).toBe('manual-69');
    expect(history.at(-1)?.id).toBe('manual-20');
  });
  it('drops malformed entries', () => {
    const state = createBaseState();
    actions.addManualActivityEntries.call(state, [
      { id: '', timestamp: 1, type: 'task', action: 'complete', title: 'no id' },
      { id: 'no-title', timestamp: 1, type: 'task', action: 'complete', title: '   ' },
      { id: 'bad-type', timestamp: 1, type: 'quest', action: 'complete', title: 'x' },
      { id: 'bad-action', timestamp: 1, type: 'task', action: 'deleted', title: 'x' },
      { id: 'no-timestamp', timestamp: Number.NaN, type: 'task', action: 'complete', title: 'x' },
    ] as unknown as ManualActivityEntry[]);
    expect(getters.getManualActivityHistory(state)()).toEqual([]);
  });
  it('ignores an empty batch and clears only the selected mode', () => {
    const state = createBaseState();
    actions.addManualActivityEntries.call(state, [entry({ id: 'pvp-1' })]);
    actions.addManualActivityEntries.call(state, []);
    expect(getters.getManualActivityHistory(state)()).toHaveLength(1);
    actions.switchGameMode.call(state, 'pve');
    actions.addManualActivityEntries.call(state, [entry({ id: 'pve-1' })]);
    actions.clearManualActivityHistory.call(state);
    expect(state.pve.manualActivityHistory).toEqual([]);
    expect(state.pvp.manualActivityHistory?.map((item) => item.id)).toEqual(['pvp-1']);
  });
});
describe('manual activity clearing', () => {
  it('discards malformed stored history before appending an entry', () => {
    const state = createBaseState();
    state.pvp.manualActivityHistory = {} as ManualActivityEntry[];
    const entry: ManualActivityEntry = {
      id: 'valid',
      timestamp: 1,
      type: 'task',
      action: 'complete',
      title: 'Valid',
    };
    expect(() => actions.addManualActivityEntries.call(state, [entry])).not.toThrow();
    expect(state.pvp.manualActivityHistory).toEqual([entry]);
  });
  it('advances the history generation without changing gameplay or another mode', () => {
    const state = createBaseState();
    state.pvp.level = 42;
    state.pvp.progressEpoch = 3;
    actions.clearManualActivityHistory.call(state);
    expect(state.pvp.manualActivityEpoch).toBe(1);
    expect(state.pvp.level).toBe(42);
    expect(state.pvp.progressEpoch).toBe(3);
    expect(state.pve.manualActivityEpoch).toBeUndefined();
    actions.clearManualActivityHistory.call(state);
    expect(state.pvp.manualActivityEpoch).toBe(2);
  });
});
describe('legacy XP state migration', () => {
  it('preserves saved levels and prestige in every mode while dropping retired offsets', () => {
    const legacy = createBaseState();
    legacy.seasonal = structuredClone(legacy.pvp);
    for (const [index, mode] of (['pvp', 'pve', 'seasonal'] as const).entries()) {
      Object.assign(legacy[mode], { level: 30 + index, prestigeLevel: index, xpOffset: 999999 });
    }
    legacy.seasonalSeasonNumber = ACTIVE_SEASON_NUMBER;
    const migrated = migrateToGameModeStructure(legacy);
    for (const [index, mode] of (['pvp', 'pve', 'seasonal'] as const).entries()) {
      expect(migrated[mode]).toMatchObject({ level: 30 + index, prestigeLevel: index });
      expect(migrated[mode]).not.toHaveProperty('xpOffset');
    }
  });
});
