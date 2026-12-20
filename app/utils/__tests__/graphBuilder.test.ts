import { describe, expect, it, vi } from 'vitest';
import { createGraphBuilder } from '@/utils/graphBuilder';
import { logger } from '@/utils/logger';
import type { HideoutStation, Task } from '@/types/tarkov';
describe('createGraphBuilder hideout requirements', () => {
  it.each(['5449016a4bdc2d6f028b456f', '5696686a4bdc2da3298b456a', '569668774bdc2da2298b4568'])(
    'preserves currency item %s in hideout requirement metadata',
    (itemId) => {
      const stations: HideoutStation[] = [
        {
          id: 'station-1',
          name: 'Heating',
          levels: [
            {
              id: 'station-1-level-1',
              level: 1,
              constructionTime: 0,
              itemRequirements: [
                {
                  id: `currency-${itemId}`,
                  item: { id: itemId, name: 'Currency' },
                  count: 25000,
                  quantity: 25000,
                },
              ],
              stationLevelRequirements: [],
              skillRequirements: [],
              traderRequirements: [],
              crafts: [],
            },
          ],
        },
      ];
      const { processHideoutData } = createGraphBuilder();
      expect(processHideoutData(stations).neededItemHideoutModules).toMatchObject([
        {
          id: `currency-${itemId}`,
          item: { id: itemId, name: 'Currency' },
          count: 25000,
        },
      ]);
    }
  );
});
describe('createGraphBuilder alternatives', () => {
  it('does not create alternatives from failed-only requirements', () => {
    const prerequisite: Task = {
      id: 'out-of-curiosity',
      name: 'Out of Curiosity',
      failConditions: [],
      objectives: [],
      taskRequirements: [],
    };
    const dependentFailedOnly: Task = {
      id: 'trust-regain',
      name: 'Trust Regain',
      failConditions: [],
      objectives: [],
      taskRequirements: [{ task: { id: 'out-of-curiosity' }, status: ['failed'] }],
    };
    const { processTaskData } = createGraphBuilder();
    const result = processTaskData([prerequisite, dependentFailedOnly]);
    expect(result.alternativeTasks['out-of-curiosity']).toBeUndefined();
  });
  it('creates alternatives from complete-status fail conditions', () => {
    const source: Task = {
      id: 'out-of-curiosity',
      name: 'Out of Curiosity',
      failConditions: [],
      objectives: [],
      taskRequirements: [],
    };
    const failedBySourceCompletion: Task = {
      id: 'big-customer',
      name: 'Big Customer',
      failConditions: [
        {
          id: 'obj-fail',
          status: ['complete'],
          task: { id: 'out-of-curiosity' },
        },
      ],
      objectives: [],
      taskRequirements: [],
    };
    const { processTaskData } = createGraphBuilder();
    const result = processTaskData([source, failedBySourceCompletion]);
    expect(result.alternativeTasks['out-of-curiosity']).toEqual(['big-customer']);
  });
  it('creates alternatives from object-form fail conditions in active requirements', () => {
    const prerequisite: Task = {
      id: 'out-of-curiosity',
      name: 'Out of Curiosity',
      failConditions: {
        fail: {
          id: 'obj-fail',
          status: ['complete'],
          task: { id: 'big-customer' },
        },
      } as unknown as Task['failConditions'],
      objectives: [],
      taskRequirements: [],
    };
    const dependentActiveOnly: Task = {
      id: 'big-customer',
      name: 'Big Customer',
      failConditions: [],
      objectives: [],
      taskRequirements: [{ task: { id: 'out-of-curiosity' }, status: ['active'] }],
    };
    const { processTaskData } = createGraphBuilder();
    const result = processTaskData([prerequisite, dependentActiveOnly]);
    expect(result.alternativeTasks['out-of-curiosity']).toContain('big-customer');
  });
  it('handles sparse objective arrays when deriving required keys', () => {
    const keyedTask: Task = {
      id: 'keyed-task',
      name: 'Keyed Task',
      failConditions: [],
      objectives: [
        null as unknown as NonNullable<Task['objectives']>[number],
        {
          id: 'obj-key',
          requiredKeys: [[{ id: 'item-key', name: 'Dorm Room 114 Key' }]],
        },
      ],
      taskRequirements: [],
    };
    const { processTaskData } = createGraphBuilder();
    const result = processTaskData([keyedTask]);
    expect(result.tasks[0]?.requiredKeys).toEqual([
      {
        anyOf: false,
        keys: [{ id: 'item-key', name: 'Dorm Room 114 Key' }],
        maps: undefined,
        optional: false,
      },
    ]);
  });
});
describe('createGraphBuilder needed item accepted items', () => {
  it('carries all accepted items for "any of these" objectives', () => {
    const task: Task = {
      id: 'first-in-line',
      name: 'First in Line',
      failConditions: [],
      objectives: [
        {
          id: 'obj-meds',
          type: 'giveItem',
          count: 3,
          foundInRaid: true,
          items: [
            { id: 'augmentin', name: 'Augmentin antibiotic pills' },
            { id: 'analgin', name: 'Analgin painkillers' },
            { id: 'ibuprofen', name: 'Ibuprofen painkillers' },
          ],
        },
      ],
      taskRequirements: [],
    };
    const { processTaskData } = createGraphBuilder();
    const result = processTaskData([task]);
    const need = result.neededItemTaskObjectives.find((n) => n.id === 'obj-meds');
    expect(need).toBeDefined();
    // Primary item stays canonical for grouping/keying/progress.
    expect(need?.item?.id).toBe('augmentin');
    expect(need?.count).toBe(3);
    // Full list is carried for display-only cycling.
    expect(need?.acceptedItems?.map((i) => i.id)).toEqual(['augmentin', 'analgin', 'ibuprofen']);
  });
  it('filters falsy/invalid entries when deriving acceptedItems', () => {
    const task: Task = {
      id: 'mixed-items-task',
      name: 'Mixed Items Task',
      failConditions: [],
      objectives: [
        {
          id: 'obj-meds',
          type: 'giveItem',
          count: 3,
          foundInRaid: true,
          items: [
            { id: 'augmentin', name: 'Augmentin antibiotic pills' },
            null,
            { name: 'Missing id item' },
            { id: 'ibuprofen', name: 'Ibuprofen painkillers' },
          ],
        },
      ],
      taskRequirements: [],
    } as unknown as Task;
    const { processTaskData } = createGraphBuilder();
    const result = processTaskData([task]);
    const need = result.neededItemTaskObjectives.find((n) => n.id === 'obj-meds');
    expect(need).toBeDefined();
    expect(need?.item?.id).toBe('augmentin');
    expect(need?.count).toBe(3);
    // Only valid entries (with a real id) are retained, in order.
    expect(need?.acceptedItems?.map((i) => i.id)).toEqual(['augmentin', 'ibuprofen']);
  });
  it('omits acceptedItems when filtering leaves a single valid entry', () => {
    const task: Task = {
      id: 'one-valid-task',
      name: 'One Valid Task',
      failConditions: [],
      objectives: [
        {
          id: 'obj-one-valid',
          type: 'giveItem',
          count: 2,
          items: [{ id: 'bitcoin', name: 'Physical Bitcoin' }, null, { name: 'Missing id item' }],
        },
      ],
      taskRequirements: [],
    } as unknown as Task;
    const { processTaskData } = createGraphBuilder();
    const result = processTaskData([task]);
    const need = result.neededItemTaskObjectives.find((n) => n.id === 'obj-one-valid');
    expect(need?.item?.id).toBe('bitcoin');
    expect(need?.acceptedItems).toBeUndefined();
  });
  it('uses the first valid item as primary when items[0] lacks an id', () => {
    const task: Task = {
      id: 'sparse-primary-task',
      name: 'Sparse Primary Task',
      failConditions: [],
      objectives: [
        {
          id: 'obj-sparse-primary',
          type: 'giveItem',
          count: 3,
          // No explicit `item`; items[0] has no id, so the guard passes via
          // markerItem. Primary must be the first valid item, not the sparse entry.
          items: [
            { name: 'Missing id item' },
            { id: 'augmentin', name: 'Augmentin antibiotic pills' },
            { id: 'analgin', name: 'Analgin painkillers' },
          ],
          markerItem: { id: 'marker', name: 'Marker' },
        },
      ],
      taskRequirements: [],
    } as unknown as Task;
    const { processTaskData } = createGraphBuilder();
    const result = processTaskData([task]);
    const need = result.neededItemTaskObjectives.find((n) => n.id === 'obj-sparse-primary');
    expect(need).toBeDefined();
    // Canonical item is the first valid (id-bearing) item, never the id-less entry.
    expect(need?.item?.id).toBe('augmentin');
    expect(need?.acceptedItems?.map((i) => i.id)).toEqual(['augmentin', 'analgin']);
  });
  it('does not set acceptedItems for single-item objectives', () => {
    const task: Task = {
      id: 'single-item-task',
      name: 'Single Item Task',
      failConditions: [],
      objectives: [
        {
          id: 'obj-single',
          type: 'giveItem',
          count: 1,
          items: [{ id: 'bitcoin', name: 'Physical Bitcoin' }],
        },
      ],
      taskRequirements: [],
    };
    const { processTaskData } = createGraphBuilder();
    const result = processTaskData([task]);
    const need = result.neededItemTaskObjectives.find((n) => n.id === 'obj-single');
    expect(need?.item?.id).toBe('bitcoin');
    expect(need?.acceptedItems).toBeUndefined();
  });
});
describe('createGraphBuilder buildWeapon containsAll needs', () => {
  const buildTask = (foundInRaid?: boolean): Task =>
    ({
      id: 'gunsmith-11',
      name: 'Gunsmith - Part 11',
      failConditions: [],
      objectives: [
        {
          id: 'obj-build',
          type: 'buildWeapon',
          count: 1,
          ...(foundInRaid === undefined ? {} : { foundInRaid }),
          item: { id: 'vector', name: 'KRISS Vector' },
          containsAll: [
            { id: 'rail', name: 'Vector modular rail' },
            { name: 'Missing id mod' },
            { id: 'foregrip', name: 'Skeletonized foregrip' },
          ],
        },
      ],
      taskRequirements: [],
    }) as unknown as Task;
  it('emits a need per explicit mod alongside the base weapon', () => {
    const { processTaskData } = createGraphBuilder();
    const needs = processTaskData([buildTask()]).neededItemTaskObjectives;
    const byId = [...needs].sort((a, b) => a.id.localeCompare(b.id));
    expect(byId.map((need) => [need.id, need.item?.id])).toEqual([
      ['obj-build', 'vector'],
      ['obj-build:foregrip', 'foregrip'],
      ['obj-build:rail', 'rail'],
    ]);
    expect(needs.every((need) => need.taskId === 'gunsmith-11' && need.count === 1)).toBe(true);
  });
  it('keeps mod progress separate from the objective while pointing back to it', () => {
    const { processTaskData } = createGraphBuilder();
    const needs = processTaskData([buildTask()]).neededItemTaskObjectives;
    const mods = needs.filter((need) => need.id !== 'obj-build');
    expect(mods.map((need) => need.sourceObjectiveId)).toEqual(['obj-build', 'obj-build']);
    expect(needs.find((need) => need.id === 'obj-build')?.sourceObjectiveId).toBeUndefined();
  });
  it('mirrors the objective found-in-raid flag onto its mods', () => {
    const { processTaskData } = createGraphBuilder();
    const needs = processTaskData([buildTask(true)]).neededItemTaskObjectives;
    expect(needs.every((need) => need.foundInRaid === true)).toBe(true);
  });
});
describe('createGraphBuilder objective map and GPS lookups', () => {
  const objectiveTask = (id: string, objectives: unknown): Task =>
    ({ id, name: id, objectives, taskRequirements: [] }) as unknown as Task;
  it('lists each task once per objective map, in first-seen order', () => {
    const tasks = [
      objectiveTask('task-a', [
        { id: 'a1', location: { id: 'customs' } },
        { id: 'a2', location: { id: 'woods' } },
        { id: 'a3', location: { id: 'customs' } },
      ]),
      objectiveTask('task-b', [null, { id: 'b1' }, { id: 'b2', location: { id: 'customs' } }]),
    ];
    const { tempMapTasks, tempObjectiveMaps } =
      createGraphBuilder().processTaskRelationships(tasks);
    expect(tempMapTasks).toEqual({ customs: ['task-a', 'task-b'], woods: ['task-a'] });
    expect(Object.keys(tempMapTasks)).toEqual(['customs', 'woods']);
    expect(tempObjectiveMaps).toEqual({
      'task-a': [
        { objectiveID: 'a1', mapID: 'customs' },
        { objectiveID: 'a2', mapID: 'woods' },
        { objectiveID: 'a3', mapID: 'customs' },
      ],
      'task-b': [{ objectiveID: 'b2', mapID: 'customs' }],
    });
  });
  it('reads object-form objectives and skips objectives without a location ID', () => {
    const tasks = [
      objectiveTask('task-object', {
        first: { id: 'o1', location: { id: 'interchange' } },
        second: { id: 'o2', location: { id: '' } },
      }),
    ];
    const { tempMapTasks, tempObjectiveMaps } =
      createGraphBuilder().processTaskRelationships(tasks);
    expect(tempMapTasks).toEqual({ interchange: ['task-object'] });
    expect(tempObjectiveMaps).toEqual({
      'task-object': [{ objectiveID: 'o1', mapID: 'interchange' }],
    });
  });
  it('records GPS only for located objectives with both coordinates', () => {
    const tasks = [
      objectiveTask('task-gps', [
        { id: 'g1', location: { id: 'shoreline' }, x: 0, y: 12 },
        { id: 'g2', location: { id: 'shoreline' }, x: 5 },
        { id: 'g3', x: 1, y: 2 },
      ]),
    ];
    const { tempObjectiveGPS } = createGraphBuilder().processTaskRelationships(tasks);
    expect(tempObjectiveGPS).toEqual({ 'task-gps': [{ objectiveID: 'g1', x: 0, y: 12 }] });
  });
});
describe('createGraphBuilder objective item needs', () => {
  const needsFor = (objectives: unknown[]) =>
    createGraphBuilder().processTaskRelationships([
      { id: 'task', name: 'Task', objectives, taskRequirements: [] } as unknown as Task,
    ]).tempNeededObjectives;
  const bitcoin = { id: 'bitcoin', name: 'Physical Bitcoin' };
  const marker = { id: 'marker', name: 'Marker' };
  it('skips passive find objectives and objectives without an item ID', () => {
    const needs = needsFor([
      null,
      { id: 'find', type: 'findItem', item: bitcoin },
      { id: 'find-quest', type: 'findQuestItem', item: bitcoin },
      { id: 'no-item', type: 'giveItem', item: { name: 'Nameless' }, items: [] },
      { id: 'give', type: 'giveItem', item: bitcoin },
    ]);
    expect(needs.map((need) => need.id)).toEqual(['give']);
  });
  it('fills count and found-in-raid defaults and keeps the marker item', () => {
    const [need] = needsFor([{ id: 'give', type: 'giveItem', item: bitcoin, markerItem: marker }]);
    expect(need).toStrictEqual({
      id: 'give',
      needType: 'taskObjective',
      taskId: 'task',
      type: 'giveItem',
      item: bitcoin,
      markerItem: marker,
      count: 1,
      foundInRaid: false,
    });
  });
  it('falls back to the marker item when no accepted item has an ID', () => {
    const [need] = needsFor([
      { id: 'mark', type: 'mark', items: [{ name: 'Nameless' }], markerItem: marker },
    ]);
    expect(need?.item).toBe(marker);
    expect(need).not.toHaveProperty('acceptedItems');
  });
  it('prefers the explicit item over accepted items while listing the alternatives', () => {
    const analgin = { id: 'analgin', name: 'Analgin' };
    const [need] = needsFor([
      { id: 'meds', type: 'giveItem', item: bitcoin, items: [analgin, bitcoin], count: 2 },
    ]);
    expect(need?.item).toBe(bitcoin);
    expect(need?.count).toBe(2);
    expect(need?.acceptedItems).toEqual([analgin, bitcoin]);
  });
});
describe('createGraphBuilder hideout station requirements', () => {
  const level = (id: string, levelNumber: number, requirements: unknown[] = []) => ({
    id,
    level: levelNumber,
    constructionTime: 0,
    itemRequirements: [],
    stationLevelRequirements: requirements,
    skillRequirements: [],
    traderRequirements: [],
    crafts: [],
  });
  const stations = (requirements: unknown[]): HideoutStation[] =>
    [
      { id: 'generator', name: 'Generator', levels: [level('generator-1', 1)] },
      { id: 'medstation', name: 'Medstation', levels: [level('medstation-1', 1, requirements)] },
    ] as unknown as HideoutStation[];
  it('links the required station level to the level that needs it', () => {
    const graph = createGraphBuilder().buildHideoutGraph(
      stations([{ id: 'r', station: { id: 'generator', name: 'Generator' }, level: 1 }])
    );
    expect(graph.outNeighbors('generator-1')).toEqual(['medstation-1']);
  });
  it('warns when the required station or level does not exist', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const graph = createGraphBuilder().buildHideoutGraph(
      stations([
        { id: 'r1', station: { id: 'generator', name: 'Generator' }, level: 3 },
        { id: 'r2', station: { id: 'missing', name: 'Missing' }, level: 1 },
      ])
    );
    expect(warn.mock.calls).toEqual([
      [
        '[GraphBuilder] Could not find required level ID for station generator level 3 needed by medstation-1',
      ],
      [
        '[GraphBuilder] Could not find required level ID for station missing level 1 needed by medstation-1',
      ],
    ]);
    expect(graph.inNeighbors('medstation-1')).toEqual([]);
  });
  it('ignores requirements without a station ID', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const graph = createGraphBuilder().buildHideoutGraph(
      stations([null, { id: 'r', station: { id: '', name: '' }, level: 1 }])
    );
    expect(warn).not.toHaveBeenCalled();
    expect(graph.nodes()).toEqual(['generator-1', 'medstation-1']);
  });
});
