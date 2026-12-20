import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NeededItemHideoutModule, NeededItemTaskObjective, TarkovItem } from '@/types/tarkov';
import type { TaskEvaluationMap } from '@/utils/tasks/availability';
const mockStoreState = {
  taskEvaluations: {} as TaskEvaluationMap,
  tasks: new Map<string, { kappaRequired?: boolean; minPlayerLevel?: number }>(),
  objectiveCounts: {} as Record<string, number>,
  hideoutPartCounts: {} as Record<string, number>,
  completeParts: new Set<string>(),
  taskObjectiveEntries: {} as Record<
    string,
    { count?: number; complete?: boolean; timestamp?: number }
  >,
  hideoutPartEntries: {} as Record<
    string,
    { count?: number; complete?: boolean; timestamp?: number }
  >,
  patchedState: null as unknown,
};
vi.mock('@/stores/useProgress', () => ({
  useProgressStore: () => ({
    taskEvaluations: mockStoreState.taskEvaluations,
    getTeamIndex: (id: string) => id,
  }),
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({
    getTaskById: (id: string) => mockStoreState.tasks.get(id),
  }),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    getObjectiveCount: (id: string) => mockStoreState.objectiveCounts[id] ?? 0,
    getHideoutPartCount: (id: string) => mockStoreState.hideoutPartCounts[id] ?? 0,
    isHideoutPartComplete: (id: string) => mockStoreState.completeParts.has(id),
    $patch: (fn: (state: unknown) => void) => {
      const state = {
        currentGameMode: 'pvp',
        pvp: { taskObjectives: {}, hideoutParts: {} },
        pve: { taskObjectives: {}, hideoutParts: {} },
      };
      state.pvp.taskObjectives = { ...mockStoreState.taskObjectiveEntries };
      state.pvp.hideoutParts = { ...mockStoreState.hideoutPartEntries };
      fn(state);
      mockStoreState.patchedState = state;
    },
  }),
}));
const expectDefined = <T>(value: T, message?: string): NonNullable<T> => {
  if (value === undefined || value === null) {
    throw new Error(message ?? 'Expected value to be defined');
  }
  return value;
};
const createItem = (id: string): TarkovItem => ({
  id,
  name: `Item ${id}`,
  shortName: id,
  normalizedName: id.toLowerCase(),
  iconLink: `https://example.com/${id}.png`,
  link: `https://example.com/${id}`,
  wikiLink: `https://wiki.example.com/${id}`,
});
const createTaskObjective = (
  id: string,
  taskId: string,
  options: {
    count?: number;
    foundInRaid?: boolean;
    item?: TarkovItem;
  } = {}
): NeededItemTaskObjective => ({
  id,
  needType: 'taskObjective',
  taskId,
  count: options.count ?? 1,
  foundInRaid: options.foundInRaid ?? false,
  item: options.item ?? createItem('item-1'),
});
const createHideoutModule = (
  id: string,
  options: {
    count?: number;
    foundInRaid?: boolean;
    level?: number;
    item?: TarkovItem;
  } = {}
): NeededItemHideoutModule => ({
  id,
  needType: 'hideoutModule',
  count: options.count ?? 1,
  foundInRaid: options.foundInRaid ?? false,
  item: options.item ?? createItem('item-1'),
  hideoutModule: {
    id: `module-${id}`,
    level: options.level ?? 1,
    stationId: 'station-1',
    predecessors: [],
    successors: [],
    parents: [],
    children: [],
    description: '',
    constructionTime: 0,
    itemRequirements: [],
    stationLevelRequirements: [],
    skillRequirements: [],
    traderRequirements: [],
    crafts: [],
  },
});
describe('useItemDistribution', () => {
  beforeEach(() => {
    mockStoreState.taskEvaluations = {};
    mockStoreState.tasks.clear();
    mockStoreState.objectiveCounts = {};
    mockStoreState.hideoutPartCounts = {};
    mockStoreState.completeParts = new Set();
    mockStoreState.taskObjectiveEntries = {};
    mockStoreState.hideoutPartEntries = {};
    mockStoreState.patchedState = null;
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });
  describe('getObjectiveCurrentCount', () => {
    it('returns task objective count from store', async () => {
      mockStoreState.objectiveCounts = { 'obj-1': 5 };
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { getObjectiveCurrentCount } = useItemDistribution();
      const objective = createTaskObjective('obj-1', 'task-1');
      expect(getObjectiveCurrentCount(objective)).toBe(5);
    });
    it('returns hideout part count from store', async () => {
      mockStoreState.hideoutPartCounts = { 'hideout-1': 3 };
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { getObjectiveCurrentCount } = useItemDistribution();
      const module = createHideoutModule('hideout-1');
      expect(getObjectiveCurrentCount(module)).toBe(3);
    });
    it('returns 0 for missing counts', async () => {
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { getObjectiveCurrentCount } = useItemDistribution();
      const objective = createTaskObjective('missing', 'task-1');
      expect(getObjectiveCurrentCount(objective)).toBe(0);
    });
  });
  describe('sortTaskObjectives', () => {
    it('prioritizes kappa-required tasks', async () => {
      mockStoreState.tasks.set('task-kappa', { kappaRequired: true, minPlayerLevel: 20 });
      mockStoreState.tasks.set('task-normal', { kappaRequired: false, minPlayerLevel: 10 });
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { sortTaskObjectives } = useItemDistribution();
      const objectives = [
        createTaskObjective('obj-1', 'task-normal'),
        createTaskObjective('obj-2', 'task-kappa'),
      ];
      const sorted = sortTaskObjectives(objectives);
      const first = expectDefined(sorted[0]);
      const second = expectDefined(sorted[1]);
      expect(first.taskId).toBe('task-kappa');
      expect(second.taskId).toBe('task-normal');
    });
    it('sorts by canonical readiness within same kappa priority', async () => {
      mockStoreState.taskEvaluations = {
        'task-low': { self: { available: true, blockers: [] } },
        'task-mid': {
          self: { available: false, blockers: [{ type: 'trader_level', current: 2, required: 3 }] },
        },
        'task-high': {
          self: { available: false, blockers: [{ type: 'prerequisite', requirements: [] }] },
        },
      };
      mockStoreState.tasks.set('task-high', { kappaRequired: true, minPlayerLevel: 30 });
      mockStoreState.tasks.set('task-low', { kappaRequired: true, minPlayerLevel: 10 });
      mockStoreState.tasks.set('task-mid', { kappaRequired: true, minPlayerLevel: 20 });
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { sortTaskObjectives } = useItemDistribution();
      const objectives = [
        createTaskObjective('obj-1', 'task-high'),
        createTaskObjective('obj-2', 'task-low'),
        createTaskObjective('obj-3', 'task-mid'),
      ];
      const sorted = sortTaskObjectives(objectives);
      const first = expectDefined(sorted[0]);
      const second = expectDefined(sorted[1]);
      const third = expectDefined(sorted[2]);
      expect(first.taskId).toBe('task-low');
      expect(second.taskId).toBe('task-mid');
      expect(third.taskId).toBe('task-high');
    });
    it('ranks teammate objectives using their own task readiness', async () => {
      mockStoreState.tasks.set('a', {});
      mockStoreState.tasks.set('b', {});
      const ready = { available: true, blockers: [] };
      const locked = {
        available: false,
        blockers: [{ type: 'player_level' as const, current: 1, required: 20 }],
      };
      mockStoreState.taskEvaluations = {
        a: { self: ready, teammate: locked },
        b: { self: locked, teammate: ready },
      };
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const objectives = ['a', 'b'].map((id) => ({
        ...createTaskObjective(id, id),
        teamId: 'teammate',
      }));
      expect(
        useItemDistribution()
          .sortTaskObjectives(objectives)
          .map((o) => o.taskId)
      ).toEqual(['b', 'a']);
    });
    it('handles missing task metadata gracefully', async () => {
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { sortTaskObjectives } = useItemDistribution();
      const objectives = [
        createTaskObjective('obj-1', 'unknown-task'),
        createTaskObjective('obj-2', 'another-unknown'),
      ];
      expect(() => sortTaskObjectives(objectives)).not.toThrow();
    });
  });
  describe('sortHideoutModules', () => {
    it('sorts by hideout level', async () => {
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { sortHideoutModules } = useItemDistribution();
      const modules = [
        createHideoutModule('mod-3', { level: 3 }),
        createHideoutModule('mod-1', { level: 1 }),
        createHideoutModule('mod-2', { level: 2 }),
      ];
      const sorted = sortHideoutModules(modules);
      const first = expectDefined(sorted[0]);
      const second = expectDefined(sorted[1]);
      const third = expectDefined(sorted[2]);
      expect(first.hideoutModule.level).toBe(1);
      expect(second.hideoutModule.level).toBe(2);
      expect(third.hideoutModule.level).toBe(3);
    });
  });
  describe('distributeItems', () => {
    it.each([
      { type: 'task', foundInRaid: true },
      { type: 'task', foundInRaid: false },
      { type: 'hideout', foundInRaid: true },
      { type: 'hideout', foundInRaid: false },
    ] as const)(
      'normalizes zero-count $type needs (FIR: $foundInRaid)',
      async ({ type, foundInRaid }) => {
        const { useItemDistribution } = await import('@/composables/useItemDistribution');
        const { distributeItems, applyDistribution } = useItemDistribution();
        const options = { count: 0, foundInRaid };
        const tasks = type === 'task' ? [createTaskObjective('need', 'task-1', options)] : [];
        const hideout = type === 'hideout' ? [createHideoutModule('need', options)] : [];
        const fir = foundInRaid ? 1 : 0;
        const nonFir = foundInRaid ? 0 : 1;
        const first = distributeItems(fir, nonFir, tasks, hideout);
        expect(first).toEqual({
          updates: [{ id: 'need', type, count: 1, needed: 1 }],
          remainingFir: 0,
          remainingNonFir: 0,
        });
        const counts =
          type === 'task' ? mockStoreState.objectiveCounts : mockStoreState.hideoutPartCounts;
        counts.need = 1;
        expect(distributeItems(fir, nonFir, tasks, hideout)).toEqual({
          updates: [],
          remainingFir: 0,
          remainingNonFir: 0,
        });
        const reduced = distributeItems(0, 0, tasks, hideout);
        expect(reduced.updates).toEqual([{ id: 'need', type, count: 0, needed: 1 }]);
        applyDistribution(reduced);
        const state = mockStoreState.patchedState as {
          pvp: { taskObjectives: Record<string, unknown>; hideoutParts: Record<string, unknown> };
        };
        const entries = type === 'task' ? state.pvp.taskObjectives : state.pvp.hideoutParts;
        expect(entries.need).toMatchObject({ count: 0, complete: false });
      }
    );
    it('tops up existing counts in additive mode without ever lowering them', async () => {
      mockStoreState.tasks.set('task-1', { kappaRequired: true, minPlayerLevel: 10 });
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { distributeItems } = useItemDistribution();
      const tasks = [
        createTaskObjective('partial', 'task-1', { count: 5, foundInRaid: false }),
        createTaskObjective('full', 'task-1', { count: 2, foundInRaid: false }),
        createTaskObjective('over', 'task-1', { count: 1, foundInRaid: false }),
      ];
      mockStoreState.objectiveCounts.partial = 2;
      mockStoreState.objectiveCounts.full = 2;
      mockStoreState.objectiveCounts.over = 3;
      const added = distributeItems(0, 4, tasks, [], { additive: true });
      expect(added.updates).toEqual([{ id: 'partial', type: 'task', count: 5, needed: 5 }]);
      expect(added.remainingNonFir).toBe(1);
      const replaced = distributeItems(0, 4, tasks, []);
      expect(replaced.updates).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: 'over', count: 1 })])
      );
    });
    it('keeps FIR pools and hideout order when topping up additively', async () => {
      mockStoreState.tasks.set('task-1', { kappaRequired: true, minPlayerLevel: 10 });
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { distributeItems } = useItemDistribution();
      const tasks = [
        createTaskObjective('task-fir', 'task-1', { count: 3, foundInRaid: true }),
        createTaskObjective('task-any', 'task-1', { count: 2, foundInRaid: false }),
      ];
      const hideout = [createHideoutModule('part', { count: 4, foundInRaid: false })];
      mockStoreState.objectiveCounts['task-fir'] = 1;
      mockStoreState.hideoutPartCounts.part = 1;
      // 3 FIR + 2 non-FIR: FIR need takes 2 FIR, non-FIR task takes 2 non-FIR,
      // the hideout part takes the last FIR unit as fallback.
      const result = distributeItems(3, 2, tasks, hideout, { additive: true });
      expect(result.updates).toEqual([
        { id: 'task-fir', type: 'task', count: 3, needed: 3 },
        { id: 'task-any', type: 'task', count: 2, needed: 2 },
        { id: 'part', type: 'hideout', count: 2, needed: 4 },
      ]);
      expect(result).toMatchObject({ remainingFir: 0, remainingNonFir: 0 });
    });
    it('never routes non-FIR units to FIR-only needs when topping up', async () => {
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { distributeItems } = useItemDistribution();
      const hideout = [createHideoutModule('fir-part', { count: 2, foundInRaid: true })];
      const result = distributeItems(0, 5, [], hideout, { additive: true });
      expect(result.updates).toEqual([]);
      expect(result.remainingNonFir).toBe(5);
    });
    it('treats a hideout part ticked complete without a count as full', async () => {
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { distributeItems, getObjectiveCurrentCount } = useItemDistribution();
      const part = createHideoutModule('done-part', { count: 5 });
      mockStoreState.completeParts.add('done-part');
      expect(getObjectiveCurrentCount(part)).toBe(5);
      expect(distributeItems(0, 2, [], [part], { additive: true }).updates).toEqual([]);
      expect(distributeItems(0, 2, [], [part]).updates).toEqual([
        { id: 'done-part', type: 'hideout', count: 2, needed: 5 },
      ]);
    });
    it('keeps a partial stored count on a completed part, as the Hideout page shows it', async () => {
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { distributeItems, getObjectiveCurrentCount } = useItemDistribution();
      const part = createHideoutModule('partial-part', { count: 5 });
      mockStoreState.completeParts.add('partial-part');
      mockStoreState.hideoutPartCounts['partial-part'] = 2;
      expect(getObjectiveCurrentCount(part)).toBe(2);
      expect(distributeItems(0, 2, [], [part], { additive: true }).updates).toEqual([
        { id: 'partial-part', type: 'hideout', count: 4, needed: 5 },
      ]);
    });
    it('distributes FIR items to FIR task objectives first', async () => {
      mockStoreState.tasks.set('task-1', { kappaRequired: true, minPlayerLevel: 10 });
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { distributeItems } = useItemDistribution();
      const taskObjectives = [
        createTaskObjective('obj-fir', 'task-1', { count: 3, foundInRaid: true }),
      ];
      const result = distributeItems(5, 0, taskObjectives, []);
      expect(result.updates).toHaveLength(1);
      const update = expectDefined(result.updates[0]);
      expect(update).toEqual({
        id: 'obj-fir',
        type: 'task',
        count: 3,
        needed: 3,
      });
      expect(result.remainingFir).toBe(2);
      expect(result.remainingNonFir).toBe(0);
    });
    it('distributes non-FIR items to non-FIR task objectives', async () => {
      mockStoreState.tasks.set('task-1', { kappaRequired: true, minPlayerLevel: 10 });
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { distributeItems } = useItemDistribution();
      const taskObjectives = [
        createTaskObjective('obj-nonfir', 'task-1', { count: 3, foundInRaid: false }),
      ];
      const result = distributeItems(0, 5, taskObjectives, []);
      expect(result.updates).toHaveLength(1);
      const update = expectDefined(result.updates[0]);
      expect(update.count).toBe(3);
      expect(result.remainingNonFir).toBe(2);
    });
    it('uses FIR items for non-FIR objectives when non-FIR pool is depleted', async () => {
      mockStoreState.tasks.set('task-1', { kappaRequired: true, minPlayerLevel: 10 });
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { distributeItems } = useItemDistribution();
      const taskObjectives = [
        createTaskObjective('obj-nonfir', 'task-1', { count: 5, foundInRaid: false }),
      ];
      const result = distributeItems(3, 2, taskObjectives, []);
      expect(result.updates).toHaveLength(1);
      const update = expectDefined(result.updates[0]);
      expect(update.count).toBe(5);
      expect(result.remainingFir).toBe(0);
      expect(result.remainingNonFir).toBe(0);
    });
    it('distributes to hideout modules after task objectives', async () => {
      mockStoreState.tasks.set('task-1', { kappaRequired: true, minPlayerLevel: 10 });
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { distributeItems } = useItemDistribution();
      const taskObjectives = [
        createTaskObjective('obj-1', 'task-1', { count: 2, foundInRaid: true }),
      ];
      const hideoutModules = [createHideoutModule('mod-1', { count: 3, foundInRaid: true })];
      const result = distributeItems(6, 0, taskObjectives, hideoutModules);
      expect(result.updates).toHaveLength(2);
      const objectiveUpdate = expectDefined(result.updates.find((u) => u.id === 'obj-1'));
      const hideoutUpdate = expectDefined(result.updates.find((u) => u.id === 'mod-1'));
      expect(objectiveUpdate.count).toBe(2);
      expect(hideoutUpdate.count).toBe(3);
      expect(result.remainingFir).toBe(1);
    });
    it('treats collected counts as totals instead of adding to current progress', async () => {
      // #867: re-running Smart Fill with 6 collected after 5 were already
      // assigned must leave 6 assigned, not 5 + 6.
      mockStoreState.hideoutPartCounts = { 'mod-1': 3, 'mod-2': 2 };
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { distributeItems } = useItemDistribution();
      const hideoutModules = [
        createHideoutModule('mod-1', { count: 8, level: 1 }),
        createHideoutModule('mod-2', { count: 4, level: 2 }),
      ];
      const result = distributeItems(0, 6, [], hideoutModules);
      const assigned = (id: string) =>
        result.updates.find((u) => u.id === id)?.count ?? mockStoreState.hideoutPartCounts[id];
      expect(assigned('mod-1')! + assigned('mod-2')!).toBe(6);
      expect(result.remainingNonFir).toBe(0);
      mockStoreState.hideoutPartCounts = {
        'mod-1': assigned('mod-1')!,
        'mod-2': assigned('mod-2')!,
      };
      const repeated = distributeItems(0, 6, [], hideoutModules);
      expect(repeated.updates).toHaveLength(0);
      expect(repeated.remainingNonFir).toBe(0);
    });
    it('lowers current progress when the collected total is smaller', async () => {
      mockStoreState.tasks.set('task-1', { kappaRequired: true, minPlayerLevel: 10 });
      mockStoreState.objectiveCounts = { 'obj-1': 4 };
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { distributeItems } = useItemDistribution();
      const taskObjectives = [
        createTaskObjective('obj-1', 'task-1', { count: 5, foundInRaid: true }),
      ];
      const result = distributeItems(2, 0, taskObjectives, []);
      const update = expectDefined(result.updates[0]);
      expect(update.count).toBe(2);
      expect(result.remainingFir).toBe(0);
    });
    it('returns empty updates when objectives are already satisfied', async () => {
      mockStoreState.tasks.set('task-1', { kappaRequired: true, minPlayerLevel: 10 });
      mockStoreState.objectiveCounts = { 'obj-1': 5 };
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { distributeItems } = useItemDistribution();
      const taskObjectives = [
        createTaskObjective('obj-1', 'task-1', { count: 5, foundInRaid: true }),
      ];
      const result = distributeItems(10, 0, taskObjectives, []);
      expect(result.updates).toHaveLength(0);
      expect(result.remainingFir).toBe(5);
    });
    it('handles empty objectives array', async () => {
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { distributeItems } = useItemDistribution();
      const result = distributeItems(5, 5, [], []);
      expect(result.updates).toHaveLength(0);
      expect(result.remainingFir).toBe(5);
      expect(result.remainingNonFir).toBe(5);
    });
  });
  describe('applyDistribution', () => {
    it('updates task objectives in store', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(456);
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { applyDistribution } = useItemDistribution();
      applyDistribution({
        updates: [{ id: 'obj-1', type: 'task', count: 3, needed: 5 }],
        remainingFir: 0,
        remainingNonFir: 0,
      });
      const state = mockStoreState.patchedState as {
        pvp: {
          taskObjectives: Record<string, { count: number; complete: boolean; timestamp: number }>;
        };
      };
      expect(state.pvp.taskObjectives['obj-1']).toEqual({
        count: 3,
        complete: false,
        timestamp: 456,
      });
    });
    it('updates hideout parts in store', async () => {
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { applyDistribution } = useItemDistribution();
      applyDistribution({
        updates: [{ id: 'mod-1', type: 'hideout', count: 5, needed: 5 }],
        remainingFir: 0,
        remainingNonFir: 0,
      });
      const state = mockStoreState.patchedState as {
        pvp: { hideoutParts: Record<string, { count: number; complete: boolean }> };
      };
      const part = expectDefined(state.pvp.hideoutParts['mod-1']);
      expect(part.count).toBe(5);
      expect(part.complete).toBe(true);
    });
    it('timestamps task and hideout reductions so realtime merges keep them', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(456);
      mockStoreState.objectiveCounts = { 'obj-1': 5 };
      mockStoreState.taskObjectiveEntries = {
        'obj-1': { count: 5, complete: true, timestamp: 123 },
      };
      mockStoreState.hideoutPartEntries = {
        'mod-1': { count: 5, complete: true, timestamp: 123 },
      };
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { applyDistribution } = useItemDistribution();
      applyDistribution({
        updates: [
          { id: 'obj-1', type: 'task', count: 3, needed: 5 },
          { id: 'mod-1', type: 'hideout', count: 3, needed: 5 },
        ],
        remainingFir: 0,
        remainingNonFir: 0,
      });
      const state = mockStoreState.patchedState as {
        pvp: {
          taskObjectives: Record<string, { count: number; complete: boolean; timestamp: number }>;
          hideoutParts: Record<string, { count: number; complete: boolean; timestamp: number }>;
        };
      };
      const objective = expectDefined(state.pvp.taskObjectives['obj-1']);
      expect(objective.count).toBe(3);
      expect(objective.complete).toBe(false);
      expect(objective.timestamp).toBe(456);
      const hideoutPart = expectDefined(state.pvp.hideoutParts['mod-1']);
      expect(hideoutPart.count).toBe(3);
      expect(hideoutPart.complete).toBe(false);
      expect(hideoutPart.timestamp).toBe(456);
    });
    it('timestamps completed task objectives without setting their complete flag', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(456);
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { applyDistribution } = useItemDistribution();
      applyDistribution({
        updates: [{ id: 'obj-1', type: 'task', count: 5, needed: 5 }],
        remainingFir: 0,
        remainingNonFir: 0,
      });
      const state = mockStoreState.patchedState as {
        pvp: {
          taskObjectives: Record<string, { count: number; complete?: boolean; timestamp: number }>;
        };
      };
      const objective = expectDefined(state.pvp.taskObjectives['obj-1']);
      expect(objective.count).toBe(5);
      expect(objective.complete).toBeUndefined();
      expect(objective.timestamp).toBe(456);
    });
    it('does not patch store when updates array is empty', async () => {
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { applyDistribution } = useItemDistribution();
      applyDistribution({
        updates: [],
        remainingFir: 0,
        remainingNonFir: 0,
      });
      expect(mockStoreState.patchedState).toBeNull();
    });
  });
  describe('resetObjectives', () => {
    it('resets task objective state with a fresh timestamp', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(456);
      mockStoreState.taskObjectiveEntries = {
        'obj-1': { count: 1, complete: true, timestamp: 123 },
      };
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { resetObjectives } = useItemDistribution();
      const taskObjectives = [
        createTaskObjective('obj-1', 'task-1'),
        createTaskObjective('obj-2', 'task-2'),
      ];
      resetObjectives(taskObjectives, []);
      const state = mockStoreState.patchedState as {
        pvp: {
          taskObjectives: Record<string, { count: number; complete: boolean; timestamp: number }>;
        };
      };
      expect(state.pvp.taskObjectives['obj-1']).toEqual({
        count: 0,
        complete: false,
        timestamp: 456,
      });
      expect(state.pvp.taskObjectives['obj-2']).toEqual({
        count: 0,
        complete: false,
        timestamp: 456,
      });
    });
    it('resets hideout part state with a fresh timestamp', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(456);
      mockStoreState.hideoutPartEntries = {
        'mod-1': { count: 1, complete: true, timestamp: 123 },
      };
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { resetObjectives } = useItemDistribution();
      const hideoutModules = [createHideoutModule('mod-1'), createHideoutModule('mod-2')];
      resetObjectives([], hideoutModules);
      const state = mockStoreState.patchedState as {
        pvp: {
          hideoutParts: Record<string, { count: number; complete: boolean; timestamp: number }>;
        };
      };
      const firstPart = expectDefined(state.pvp.hideoutParts['mod-1']);
      const secondPart = expectDefined(state.pvp.hideoutParts['mod-2']);
      expect(firstPart.count).toBe(0);
      expect(secondPart.count).toBe(0);
      expect(firstPart.complete).toBe(false);
      expect(secondPart.complete).toBe(false);
      expect(firstPart.timestamp).toBe(456);
      expect(secondPart.timestamp).toBe(456);
    });
    it('does not patch store when both arrays are empty', async () => {
      const { useItemDistribution } = await import('@/composables/useItemDistribution');
      const { resetObjectives } = useItemDistribution();
      resetObjectives([], []);
      expect(mockStoreState.patchedState).toBeNull();
    });
  });
});
