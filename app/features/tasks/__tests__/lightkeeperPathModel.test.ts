import { describe, expect, it } from 'vitest';
import { buildLightkeeperPaths } from '@/features/tasks/lightkeeperPathModel';
import { GAME_MODE_VALUES, TASK_ID_REGISTRY } from '@/utils/constants';
import { createGraphBuilder } from '@/utils/graphBuilder';
import { getPredecessors } from '@/utils/graphHelpers';
import { buildTaskEvaluations } from '@/utils/tasks/availability';
import { filterTasksByTypeSettings } from '@/utils/taskTypeFilters';
import type { Task } from '@/types/tarkov';
const goal = TASK_ID_REGISTRY.GETTING_ACQUAINTED;
const trader = { id: '638f541a29ffd1183d187f57', name: 'Lightkeeper' };
const requires = (id: string, status = ['complete']) => ({ task: { id }, status });
// The regular, pve and pvp-season overlay snapshots share these completion edges.
const chain = [
  'trust_but_verify',
  'false_call',
  'clip_their_wings',
  'fallen_bird',
  'bite_the_dust',
  'a_time_to_throw_stones',
  'a_time_to_gather_stones',
  'the_other_side',
].map((name) => `placeholder_to_the_light_${name}`);
const ids = [...chain, goal];
const mechanic = 'fixture-mechanic';
const loyaltyGates = {
  Therapist: 'fixture-therapist',
  Skier: 'fixture-skier',
  Peacekeeper: 'fixture-peacekeeper',
  Mechanic: mechanic,
  Ragman: 'fixture-ragman',
  Jaeger: 'fixture-jaeger',
};
const tasks: Task[] = ids.map((id, index) =>
  index
    ? { id, taskRequirements: [requires(ids[index - 1]!)] }
    : {
        id,
        normalizedTraderRequirements: Object.entries(loyaltyGates).map(([name, traderId]) => ({
          id: name,
          requirementType: 'level',
          compareMethod: '>=',
          value: 3,
          trader: { id: traderId, name },
        })),
        otherRequirements: [{ id: 'talk', type: 'dialogue', traders: [mechanic] }],
      }
);
tasks.push(
  { id: 'placeholder_to_the_light_someone_called', taskRequirements: [requires(chain[1]!)] },
  { id: 'placeholder_to_the_light_dangerous_ambitions', taskRequirements: [requires(chain[3]!)] },
  { id: 'after', trader }
);
const editions = [1, 2, 3, 4, 5].map((value) => ({
  value,
  id: String(value),
  title: String(value),
  defaultStashLevel: 1,
  defaultCultistCircleLevel: 0,
  traderRepBonus: {},
}));
const base = { faction: 'USEC', gameEditionValue: 1, editions };
describe('Lightkeeper evidence', () => {
  it.each(GAME_MODE_VALUES)(
    'matches graph ancestors and personal availability in %s without tags',
    (mode) => {
      const graph = createGraphBuilder().buildTaskGraph(tasks);
      expect(new Set(getPredecessors(graph, goal))).toEqual(new Set(chain));
      expect(
        filterTasksByTypeSettings(tasks, {
          showKappa: false,
          showLightkeeper: true,
          showNonSpecial: false,
          userPrestigeLevel: 0,
          prestigeTaskMap: new Map(),
          excludedTaskIds: new Set(),
        })
      ).toEqual([]);
      for (const faction of ['USEC', 'BEAR'])
        for (const { value } of editions)
          for (const prestigeLevel of [0, 1, 5]) {
            const [path] = buildLightkeeperPaths(
              tasks,
              mode,
              {
                faction,
                editions,
                gameEditionValue: value,
                prestigeLevel,
                prestigeTaskMap: new Map(),
              },
              trader.id
            );
            expect(path?.tasks.map((task) => task.id)).toEqual(ids);
            expect(path).toMatchObject({ reward: false, incomplete: false });
            const evaluate = (complete: boolean, failed = false) =>
              buildTaskEvaluations(
                tasks,
                new Map([
                  [
                    'self',
                    {
                      faction,
                      mode,
                      level: 60,
                      prestigeLevel,
                      traders: {},
                      completions: { [goal]: { complete, failed } },
                    },
                  ],
                ]),
                { requireTraderLevels: true }
              );
            const locked = evaluate(false);
            expect(locked[chain[0]!]!.self!.blockers.map((b) => b.type)).toEqual([
              ...Array(6).fill('trader_level'),
              'dialogue',
            ]);
            expect(locked.after!.self!.blockers).toMatchObject([
              { type: 'trader_unlock', taskId: goal },
            ]);
            expect(evaluate(true).after!.self!.available).toBe(true);
            expect(evaluate(true, true).after!.self!.available).toBe(false);
          }
    }
  );
  it('keeps distinct reward routes separate, de-duplicates a diamond and ignores tags and non-completion edges', () => {
    const paths = buildLightkeeperPaths(
      [
        {
          id: goal,
          taskRequirements: [
            requires('left'),
            requires('right'),
            requires('ignored', ['failed', 'complete']),
            requires('active', ['active']),
          ],
        },
        { id: 'left', taskRequirements: [requires('base')] },
        { id: 'right', taskRequirements: [requires('base')] },
        { id: 'base' },
        { id: 'tag', lightkeeperRequired: true },
        { id: 'ignored' },
        { id: 'active' },
        {
          id: 'alternative',
          finishRewards: { traderUnlock: trader },
          storyUnlocks: [{ id: 'other', name: 'other' }],
          taskRequirements: [requires('left')],
        },
      ],
      'pvp',
      base,
      trader.id
    );
    expect(paths.map((path) => path.tasks.map((task) => task.id))).toEqual([
      ['base', 'left', 'right', goal],
      ['alternative'],
    ]);
    expect(paths.map((path) => path.reward)).toEqual([false, true]);
    expect(paths.every((path) => path.incomplete)).toBe(true);
  });
  it('marks unsupported non-task gates incomplete even when all task dependencies are known', () => {
    const unknownGates: Task[] = [
      { id: goal, otherRequirements: [{ type: 'unknown', upstreamType: 'unsupported' }] },
      {
        id: goal,
        normalizedTraderRequirements: [
          { id: 'unknown-trader', requirementType: 'unknown', reason: 'type' },
        ],
      },
    ];
    for (const task of unknownGates) {
      expect(buildLightkeeperPaths([task], 'pvp', base)[0]).toMatchObject({
        tasks: [task],
        incomplete: true,
      });
    }
  });
  it('marks missing, disabled, ineligible, cyclic and malformed gates unknown', () => {
    const eligibility = {
      ...base,
      prestigeLevel: 0,
      prestigeTaskMap: new Map([['prestige', 1]]),
      editions: [{ ...editions[0]!, excludedTaskIds: ['edition'] }],
    };
    const catalog: Task[] = [
      {
        id: goal,
        taskRequirements: [
          'absent',
          'disabled',
          'faction',
          'edition',
          'prestige',
          goal,
          'broken',
        ].map((id) => requires(id)),
      },
      { id: 'disabled', disabled: true },
      { id: 'faction', factionName: 'BEAR' },
      { id: 'edition' },
      { id: 'prestige' },
      { id: 'broken', requirementDiagnostics: ['task_requirement'] },
    ];
    const [path] = buildLightkeeperPaths(catalog, 'pve', eligibility);
    expect(path?.tasks.map((task) => task.id)).toEqual(['broken', goal]);
    expect(path?.incomplete).toBe(true);
    expect(buildLightkeeperPaths([], 'pve', eligibility)[0]).toMatchObject({
      tasks: [],
      incomplete: true,
    });
  });
});
