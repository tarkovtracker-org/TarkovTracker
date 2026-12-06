import { describe, expect, it, vi } from 'vitest';
import { actions, defaultState } from '@/stores/progressState';
import { mergeProgressData } from '@/stores/tarkov/progressMerge';
import {
  buildTaskEvaluations,
  type TaskAvailabilityTeamData,
  type TaskEvaluationOptions,
} from '@/stores/taskAvailability';
import { TASK_ID_REGISTRY, type GameMode } from '@/utils/constants';
import { importedAcceptanceSignature } from '@/utils/shiftingBalanceAcceptance';
import { otherRequirementsSignature } from '@/utils/taskOtherRequirements';
import { normalizeTraderRequirements } from '@/utils/taskRequirements';
import type { Task, RequirementComparison, StoryChapter } from '@/types/tarkov';
const data = (overrides: Partial<TaskAvailabilityTeamData> = {}): TaskAvailabilityTeamData => ({
  completions: {},
  faction: 'USEC',
  level: 1,
  mode: 'pvp',
  traders: {},
  prestigeLevel: 0,
  storyChapters: {},
  ...overrides,
});
const taskWithTrader = (kind = 'level', method = '>=', value = 3, trader = 'prapor'): Task => ({
  id: 'target',
  normalizedTraderRequirements: normalizeTraderRequirements([
    {
      id: 'req',
      requirementType: kind,
      compareMethod: method,
      value,
      trader: { id: trader, name: trader },
    },
  ]),
});
const evaluate = (
  task: Task,
  progress = data(),
  others: Task[] = [],
  options: Partial<TaskEvaluationOptions> = {}
) =>
  buildTaskEvaluations([task, ...others], new Map([['self', progress]]), {
    requireTraderLevels: true,
    ...options,
  })[task.id]!.self!;
describe('Shifting Balance acceptance', () => {
  const { CUT_DOWN_TO_THE_ROOT, PRESERVE_A_VALUABLE_PIECE } = TASK_ID_REGISTRY;
  const jaeger: Task = { id: CUT_DOWN_TO_THE_ROOT };
  const lightkeeper: Task = {
    id: PRESERVE_A_VALUABLE_PIECE,
    taskRequirements: [{ task: { id: jaeger.id }, status: ['active'] }],
  };
  const incomplete = { complete: false, failed: false, timestamp: 100 };
  const imported = { requirements: importedAcceptanceSignature(jaeger.id)!, timestamp: 100 };
  const confirmed = {
    requirements: otherRequirementsSignature(lightkeeper, { [jaeger.id]: incomplete })!,
    timestamp: 100,
  };
  it('does not interpret eligible or reset as accepted, without changing other quests', () => {
    const existing = { ...lightkeeper, id: 'existing-quest' };
    expect(evaluate(existing, data(), [jaeger]).available).toBe(true);
    for (const completions of [{}, { [jaeger.id]: incomplete }]) {
      const result = evaluate(lightkeeper, data({ completions }), [jaeger]);
      expect(result.blockers).toEqual([{ type: 'task_acceptance', taskId: jaeger.id }]);
    }
  });
  it.each([jaeger.id, lightkeeper.id])(
    'accepts current confirmation at %s, not stale confirmation',
    (id) => {
      const confirmations = { [id]: id === jaeger.id ? imported : confirmed };
      const run = (timestamp: number) =>
        evaluate(
          lightkeeper,
          data({ confirmations, completions: { [jaeger.id]: { ...incomplete, timestamp } } }),
          [jaeger]
        );
      expect(run(100).available).toBe(true);
      expect(run(101).available).toBe(false);
    }
  );
  it.each([true, false])('uses explicit acceptance %s alongside EFT evidence', (active) => {
    const completions = { [jaeger.id]: { ...incomplete, active } };
    const confirmations = { [jaeger.id]: imported };
    expect(evaluate(lightkeeper, data({ completions, confirmations }), [jaeger]).available).toBe(
      active
    );
    expect(evaluate(lightkeeper, data({ completions }), [jaeger]).available).toBe(false);
  });
  it.each([
    ['confirmation first', 200],
    ['reset first', 200],
    ['confirmation first', 100],
    ['reset first', 100],
  ])('invalidates an unseen confirmation after sync (%s, reset clock %i)', (order, resetClock) => {
    const baseline = structuredClone(defaultState);
    baseline.pvp.taskCompletions[jaeger.id] = { ...incomplete };
    const fast = structuredClone(baseline);
    const slow = structuredClone(baseline);
    vi.useFakeTimers();
    try {
      vi.setSystemTime(10_000);
      actions.confirmTaskAvailability.call(
        fast,
        lightkeeper.id,
        otherRequirementsSignature(lightkeeper, fast.pvp.taskCompletions)!
      );
      vi.setSystemTime(resetClock);
      actions.setTaskUncompleted.call(slow, jaeger.id);
      const available = (progress: typeof fast.pvp) =>
        evaluate(
          lightkeeper,
          data({ completions: progress.taskCompletions, confirmations: progress.taskAvailability }),
          [jaeger]
        ).available;
      expect(available(fast.pvp)).toBe(true);
      expect(available(slow.pvp)).toBe(false);
      const ordered = order === 'confirmation first' ? [fast.pvp, slow.pvp] : [slow.pvp, fast.pvp];
      const firstSync = mergeProgressData(baseline.pvp, ordered[0]);
      expect(available(firstSync)).toBe(order === 'confirmation first');
      const merged = mergeProgressData(firstSync, ordered[1]);
      expect(merged.taskCompletions[jaeger.id]?.timestamp).toBe(Math.max(101, resetClock));
      expect(merged.taskAvailability?.[lightkeeper.id]?.timestamp).toBe(10_000);
      expect(available(merged)).toBe(false);
      slow.pvp = merged;
      actions.confirmTaskAvailability.call(
        slow,
        lightkeeper.id,
        otherRequirementsSignature(lightkeeper, slow.pvp.taskCompletions)!
      );
      expect(available(mergeProgressData(fast.pvp, slow.pvp))).toBe(true);
      expect(available(mergeProgressData(slow.pvp, fast.pvp))).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
  it.each([{ complete: true }, { failed: true }])(
    'cannot bypass a closed branch: %j',
    (completion) => {
      const result = evaluate(
        lightkeeper,
        data({
          completions: { [jaeger.id]: completion },
          confirmations: { [jaeger.id]: imported, [lightkeeper.id]: confirmed },
        }),
        [jaeger]
      );
      expect(result.blockers).toEqual([{ type: 'task_acceptance_closed', taskId: jaeger.id }]);
    }
  );
});
describe('canonical task availability', () => {
  it('preserves cycle and missing-reference diagnostics through active prerequisites', () => {
    const a: Task = { id: 'a', taskRequirements: [{ task: { id: 'b' }, status: ['active'] }] };
    const b: Task = { id: 'b', taskRequirements: [{ task: { id: 'a' }, status: ['active'] }] };
    expect(evaluate(a, data(), [b]).blockers).toContainEqual(
      expect.objectContaining({ type: 'cycle' })
    );
    expect(evaluate(a).blockers).toContainEqual(
      expect.objectContaining({ type: 'unknown', reason: 'task_reference' })
    );
  });
  it.each([1, 2, 3, 4])('evaluates LL%i against loyalty, never reputation', (required) => {
    const task = taskWithTrader('level', '>=', required);
    expect(
      evaluate(task, data({ traders: { prapor: { level: required, reputation: -10 } } })).available
    ).toBe(true);
    if (required > 1)
      expect(
        evaluate(task, data({ traders: { prapor: { level: required - 1, reputation: 100 } } }))
          .blockers
      ).toMatchObject([{ type: 'trader_level', required }]);
  });
  it.each<RequirementComparison>(['>=', '>', '<=', '<', '=', '==', '!='])(
    'honors declared %s comparisons for positive/negative/zero reputation',
    (method) => {
      const operators = {
        '>=': (a: number, b: number) => a >= b,
        '>': (a: number, b: number) => a > b,
        '<=': (a: number, b: number) => a <= b,
        '<': (a: number, b: number) => a < b,
        '=': (a: number, b: number) => a === b,
        '==': (a: number, b: number) => a === b,
        '!=': (a: number, b: number) => a !== b,
      };
      for (const threshold of [-3, 0, 0.5])
        for (const current of [threshold - 1, threshold, threshold + 1]) {
          expect(
            evaluate(
              taskWithTrader('reputation', method, threshold),
              data({ traders: { prapor: { reputation: current } } })
            ).available
          ).toBe(operators[method](current, threshold));
        }
    }
  );
  it('keeps Fence level and reputation independently required', () => {
    const task = taskWithTrader('level', '>=', 2, 'fence');
    task.normalizedTraderRequirements!.push(
      ...taskWithTrader('reputation', '<', -3, 'fence').normalizedTraderRequirements!
    );
    expect(
      evaluate(task, data({ traders: { fence: { level: 2, reputation: -3 } } })).blockers[0]?.type
    ).toBe('trader_reputation');
    expect(
      evaluate(task, data({ traders: { fence: { level: 2, reputation: -4 } } })).available
    ).toBe(true);
  });
  it('does not silently ignore unknown requirements even with trader gating disabled', () => {
    for (const raw of [
      null,
      { requirementType: 'future' },
      { value: 3 },
      { requirementType: 'level', value: 3 },
      { requirementType: 'level', value: NaN },
      { requirementType: 'reputation', compareMethod: 'approximately', value: 1 },
    ]) {
      const task: Task = {
        id: 'unknown',
        normalizedTraderRequirements: normalizeTraderRequirements([raw]),
      };
      expect(evaluate(task, data(), [], { requireTraderLevels: false }).blockers[0]?.type).toBe(
        'unknown'
      );
    }
  });
  it('retains real player-level and exact prestige gates', () => {
    const task: Task = {
      id: 'new-beginning',
      minPlayerLevel: 40,
      requiredPrestige: { id: 'prestige-2' },
    };
    const options = { prestigeTaskMap: new Map([[task.id, 2]]) };
    expect(evaluate(task, data({ level: 40, prestigeLevel: 2 }), [], options).available).toBe(true);
    expect(
      evaluate(task, data({ level: 39, prestigeLevel: 1 }), [], options).blockers.map((b) => b.type)
    ).toEqual(['player_level', 'prestige']);
    expect(
      evaluate(task, data({ level: 50, prestigeLevel: 3 }), [], options).blockers[0]?.type
    ).toBe('prestige');
    expect(evaluate(task, data({ level: 50 })).blockers[0]?.type).toBe('unknown');
  });
  it.each(['complete', 'completed', 'active', 'accept', 'accepted', 'failed'])(
    'honors %s prerequisite status',
    (status) => {
      const task: Task = {
        id: 'target',
        taskRequirements: [{ task: { id: 'prior' }, status: [status] }],
      };
      const completion =
        status === 'failed' ? { complete: true, failed: true } : { complete: true };
      expect(
        evaluate(task, data({ completions: { prior: completion } }), [{ id: 'prior' }]).available
      ).toBe(true);
    }
  );
  it('treats complete|failed as either terminal outcome without treating failed as active', () => {
    const task: Task = {
      id: 'target',
      taskRequirements: [{ task: { id: 'prior' }, status: ['complete', 'failed'] }],
    };
    const progress = data({ completions: { prior: { complete: true, failed: true } } });
    expect(evaluate(task, progress, [{ id: 'prior' }]).available).toBe(true);
    task.taskRequirements![0]!.status = ['active'];
    expect(evaluate(task, progress, [{ id: 'prior' }]).available).toBe(false);
    expect(evaluate({ id: 'prior' }, progress).blockers).toEqual([
      { type: 'failed', taskId: 'prior' },
    ]);
  });
  it('preserves recursive unlockability and terminates cycles', () => {
    const a: Task = { id: 'a', taskRequirements: [{ task: { id: 'b' }, status: ['active'] }] };
    const b: Task = { id: 'b', minPlayerLevel: 2 };
    expect(evaluate(a, data({ level: 2 }), [b]).available).toBe(true);
    b.taskRequirements = [{ task: { id: 'a' }, status: ['active'] }];
    expect(evaluate(a, data({ level: 2 }), [b]).available).toBe(false);
  });
  it('blocks malformed references and unsupported statuses', () => {
    const task: Task = {
      id: 'target',
      taskRequirements: [{ task: { id: '' }, status: ['complete'] }],
    };
    expect(evaluate(task).blockers[0]?.type).toBe('unknown');
    task.taskRequirements = [{ task: { id: 'prior' }, status: ['future'] }];
    expect(evaluate(task).blockers[0]?.type).toBe('unknown');
  });
  it('allows quest completion OR story progression, while keeping trader gates', () => {
    const task: Task = {
      ...taskWithTrader(),
      storyUnlocks: [
        { id: 'batya', name: 'Batya' },
        { id: 'ticket', name: 'The Ticket' },
      ],
      taskRequirements: [{ task: { id: 'chemical' }, status: ['complete', 'failed'] }],
    };
    const story = data({
      traders: { prapor: { level: 3 } },
      storyChapters: { ticket: { objectives: { first: { complete: true } } } },
    });
    expect(evaluate(task, story).available).toBe(true);
    story.traders.prapor!.level = 2;
    expect(evaluate(task, story).blockers.map((b) => b.type)).toEqual(['trader_level']);
    const quest = data({
      traders: { prapor: { level: 3 } },
      completions: { chemical: { failed: true } },
    });
    expect(evaluate(task, quest, [{ id: 'chemical' }]).available).toBe(true);
    expect(
      evaluate(task, data({ traders: { prapor: { level: 3 } } }), [{ id: 'chemical' }]).blockers[0]
    ).toMatchObject({
      type: 'prerequisite',
      chapterIds: ['batya', 'ticket'],
    });
  });
  it('isolates per-mode and teammate progression', () => {
    const task = taskWithTrader();
    const teams = new Map<GameMode, TaskAvailabilityTeamData>(
      ['pvp', 'pve', 'seasonal'].map((mode) => [
        mode as GameMode,
        data({ mode: mode as GameMode, traders: { prapor: { level: mode === 'pvp' ? 3 : 1 } } }),
      ])
    );
    const results = buildTaskEvaluations([task], teams, { requireTraderLevels: true });
    expect(results.target?.pvp?.available).toBe(true);
    expect(results.target?.pve?.available).toBe(false);
    expect(results.target?.seasonal?.available).toBe(false);
  });
  it('keeps ordinary prerequisites alongside missing-reference diagnostics', () => {
    const task: Task = {
      id: 'target',
      taskRequirements: [
        { task: { id: 'missing' }, status: ['complete'] },
        { task: { id: 'known' }, status: ['complete'] },
      ],
    };
    const result = evaluate(task, data({ completions: { missing: { complete: true } } }), [
      { id: 'known' },
    ]);
    expect(result.blockers).toEqual([
      { type: 'unknown', taskId: 'missing', reason: 'task_reference' },
      { type: 'prerequisite', requirements: [task.taskRequirements![1]], chapterIds: [] },
    ]);
  });
  it('does not infer safety for an absent failed-branch reference', () => {
    const task: Task = {
      id: 'target',
      failConditions: [],
      failedRequirements: [{ task: { id: 'missing' } }],
    };
    expect(evaluate(task).blockers).toContainEqual({
      type: 'unknown',
      taskId: 'missing',
      reason: 'failed_requirement',
    });
  });
});
it('fails closed on missing failed-branch references and foreign factions', () => {
  expect(
    evaluate({ id: 'target', failedRequirements: [{ task: { id: 'missing' } }] }).blockers
  ).toContainEqual({ type: 'unknown', taskId: 'missing', reason: 'failed_requirement' });
  expect(evaluate({ id: 'target', factionName: 'BEAR' }).blockers).toContainEqual({
    type: 'faction',
    reason: 'BEAR',
  });
});
it('fails closed when a failed-branch requirement has no task reference', () => {
  const task = { id: 'target', failedRequirements: [{}] } as Task;
  expect(evaluate(task).blockers).toContainEqual({ type: 'unknown', reason: 'failed_requirement' });
});
const traderGateCatalog = [
  {
    id: 'tour',
    name: 'Tour',
    normalizedName: 'tour',
    wikiLink: '',
    order: 1,
    objectives: {
      'unlock-trader': {
        id: 'unlock-trader',
        order: 1,
        type: 'main',
        description: 'Unlock trader',
        unlocks: [{ type: 'trader', id: 'trader-id', name: 'Trader' }],
      },
    },
  },
] satisfies StoryChapter[];
describe('storyline trader task availability', () => {
  const task: Task = { id: 'ungated-task', trader: { id: 'trader-id', name: 'Trader' } };
  it.each(['pvp', 'pve', 'seasonal'] as const)(
    'enforces objective unlocks without task-level gates in %s',
    (mode) => {
      expect(
        evaluate(task, data({ mode, storyCatalog: traderGateCatalog })).blockers
      ).toContainEqual({
        type: 'trader_unlock',
        trader: task.trader,
        chapterIds: ['tour'],
        objective: { id: 'unlock-trader', name: 'Unlock trader' },
      });
    }
  );
  it('does not bypass the gate with reputation, chapter completion, other tasks or disabled loyalty gating', () => {
    const progress = data({
      storyCatalog: traderGateCatalog,
      traders: { 'trader-id': { level: 4, reputation: 0.2 } },
      storyChapters: { tour: { complete: true } },
      completions: { 'other-task': true },
    });
    expect(
      evaluate(task, progress, [{ ...task, id: 'other-task' }], { requireTraderLevels: false })
        .available
    ).toBe(false);
  });
  it('opens after the exact objective is recorded', () => {
    const progress = data({
      storyCatalog: traderGateCatalog,
      storyChapters: { tour: { objectives: { 'unlock-trader': { complete: true } } } },
    });
    expect(evaluate(task, progress).available).toBe(true);
  });
  it('does not let an unlocked story route bypass the trader objective', () => {
    const storyTask = {
      ...task,
      storyUnlocks: [{ id: 'tour', name: 'Tour' }],
      taskRequirements: [{ task: { id: 'missing' }, status: ['complete'] }],
    };
    const progress = data({
      storyCatalog: traderGateCatalog,
      storyChapters: { tour: { objectives: { unrelated: { complete: true } } } },
      confirmations: { [task.id]: { timestamp: 1, requirements: '[]' } },
    });
    expect(evaluate(storyTask, progress).blockers.map((blocker) => blocker.type)).toEqual([
      'trader_unlock',
    ]);
  });
  it('keeps independent task gates after the trader unlock objective is complete', () => {
    expect(
      evaluate(
        { ...task, minPlayerLevel: 10 },
        data({
          storyCatalog: traderGateCatalog,
          storyChapters: { tour: { objectives: { 'unlock-trader': { complete: true } } } },
        })
      ).blockers
    ).toMatchObject([{ type: 'player_level', required: 10 }]);
  });
  it('opens tutorial traders without storing an objective mark', () => {
    const chapter = traderGateCatalog[0]!;
    const objective = chapter.objectives['unlock-trader'];
    const progress = data({
      storyCatalog: [
        {
          ...chapter,
          objectives: { 'unlock-trader': { ...objective, completionPolicy: 'tutorial' } },
        },
      ],
    });
    expect(evaluate(task, progress).available).toBe(true);
    expect(progress.storyChapters).toEqual({});
  });
  it('keeps unrelated traders available', () => {
    expect(
      evaluate(
        { ...task, trader: { id: 'other-trader', name: 'Other' } },
        data({ storyCatalog: traderGateCatalog })
      ).available
    ).toBe(true);
  });
});
describe('configured trader unlocks', () => {
  const gates = [
    ['lightkeeper', TASK_ID_REGISTRY.GETTING_ACQUAINTED],
    ['btr-driver', TASK_ID_REGISTRY.A_HELPING_HAND],
    ['ref', TASK_ID_REGISTRY.EASY_MONEY_PART_1_PVP],
  ] as const;
  it.each(['pvp', 'pve', 'seasonal'] as const)(
    'retains missing configured gates and recorded completions in %s',
    (mode) => {
      for (const [name, configuredId] of gates) {
        const id =
          name === 'ref' && mode === 'pve' ? TASK_ID_REGISTRY.EASY_MONEY_PART_1_PVE : configuredId;
        const task: Task = { id: 'target', trader: { id: name, name, normalizedName: name } };
        const blocked = evaluate(task, data({ mode }));
        expect(blocked.available).toBe(false);
        expect(blocked.blockers).toEqual([
          { type: 'trader_unlock', taskId: id, trader: { id: name, name } },
        ]);
        expect(evaluate(task, data({ mode }), [{ id }]).available).toBe(false);
        expect(
          evaluate(task, data({ mode, completions: { [id]: { complete: true } } })).available
        ).toBe(true);
        expect(evaluate(task, data({ mode, prestigeLevel: 1 })).available).toBe(false);
        expect(evaluate({ ...task, id }, data({ mode })).available).toBe(true);
      }
    }
  );
  it.each(['pvp', 'pve', 'seasonal'] as const)(
    "does not use the other mode's Ref gate in %s",
    (mode) => {
      const wrongId =
        mode === 'pve'
          ? TASK_ID_REGISTRY.EASY_MONEY_PART_1_PVP
          : TASK_ID_REGISTRY.EASY_MONEY_PART_1_PVE;
      const task: Task = { id: 'target', trader: { id: 'ref', name: 'Ref' } };
      expect(
        evaluate(task, data({ mode, completions: { [wrongId]: true } }), [{ id: wrongId }])
          .available
      ).toBe(false);
    }
  );
});
describe('reward-based trader unlocks', () => {
  // Mirrors json.tarkov.dev: Mechanic's Introduction lists Jaeger in finishRewards.traderUnlock.
  const jaeger = { id: '5c0647fdd443bc2504c2d371', name: 'Jaeger', normalizedName: 'jaeger' };
  const introduction: Task = {
    id: '5d2495a886f77425cd51e403',
    trader: { id: 'mechanic', name: 'Mechanic', normalizedName: 'mechanic' },
    finishRewards: { traderUnlock: [jaeger.id] as unknown as { id: string; name: string } },
  };
  const acquaintance: Task = { id: '5d24b81486f77439c92d6ba8', trader: jaeger };
  it('locks the unlocked trader’s ungated tasks until the reward task is complete', () => {
    expect(evaluate(acquaintance, data(), [introduction]).blockers).toEqual([
      { type: 'trader_unlock', taskId: introduction.id, trader: { id: jaeger.id, name: 'Jaeger' } },
    ]);
  });
  it('opens the trader once the reward task is complete', () => {
    const progress = data({ completions: { [introduction.id]: true } });
    expect(evaluate(acquaintance, progress, [introduction]).available).toBe(true);
  });
  it('accepts the legacy single-object reward shape', () => {
    const legacy = { ...introduction, finishRewards: { traderUnlock: jaeger } };
    expect(evaluate(acquaintance, data(), [legacy]).available).toBe(false);
  });
  it('does not block the reward task itself or other traders', () => {
    expect(evaluate(introduction, data(), [acquaintance]).available).toBe(true);
    const other: Task = { id: 'other', trader: { id: 'prapor', name: 'Prapor' } };
    expect(evaluate(other, data(), [introduction]).available).toBe(true);
  });
});
describe('active prerequisite requirements', () => {
  const dependent: Task = {
    id: 'dependent',
    taskRequirements: [{ task: { id: 'prerequisite' }, status: ['active'] }],
  };
  const prerequisite: Task = { id: 'prerequisite' };
  const availabilityFor = (completions: TaskAvailabilityTeamData['completions']) =>
    evaluate(dependent, data({ completions }), [prerequisite], { requireTraderLevels: false })
      .available;
  it('keeps legacy incomplete prerequisites available for active requirements', () => {
    expect(availabilityFor({ prerequisite: { complete: false, failed: false } })).toBe(true);
  });
  it('keeps the planning fallback for explicitly inactive ordinary prerequisites', () => {
    expect(
      availabilityFor({ prerequisite: { active: false, complete: false, failed: false } })
    ).toBe(true);
  });
  it('accepts explicitly active and completed prerequisites', () => {
    expect(
      availabilityFor({ prerequisite: { active: true, complete: false, failed: false } })
    ).toBe(true);
    expect(availabilityFor({ prerequisite: { complete: true, failed: false } })).toBe(true);
  });
});
