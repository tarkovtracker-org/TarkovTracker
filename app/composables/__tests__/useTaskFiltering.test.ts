import { describe, expect, it, vi } from 'vitest';
import type { Task, TaskObjective } from '@/types/tarkov';
import type { TaskFilterAndSortOptions } from '@/types/taskFilter';
const createTasks = (): Task[] => [
  {
    id: 'task-map',
    name: 'Map Task',
    factionName: 'Any',
    trader: { id: 'trader-1', name: 'Trader One' },
    requiredKeys: [
      {
        keys: [{ id: 'key-map', name: 'Map Key' }],
        maps: [{ id: 'map-1', name: 'Map One' }],
      },
    ],
    objectives: [
      {
        id: 'obj-map',
        maps: [{ id: 'map-1' }],
        type: 'mark',
      },
    ],
  },
  {
    id: 'task-trader',
    name: 'Trader Task',
    factionName: 'Any',
    trader: { id: 'trader-2', name: 'Trader Two' },
    objectives: [],
  },
  {
    id: 'task-locked',
    name: 'Locked Task',
    factionName: 'Any',
    trader: { id: 'trader-1', name: 'Trader One' },
    requiredKeys: [
      {
        keys: [{ id: 'key-locked', name: 'Locked Key' }],
      },
    ],
  },
  {
    id: 'task-failed',
    name: 'Failed Task',
    factionName: 'Any',
  },
  {
    id: 'task-invalid',
    name: 'Invalid Task',
    factionName: 'Any',
  },
  {
    id: 'task-bear',
    name: 'Bear Task',
    factionName: 'BEAR',
  },
  {
    id: 'task-global',
    name: 'Global Task',
    factionName: 'Any',
    objectives: [{ id: 'obj-global', type: 'shoot', count: 10 }],
  },
  {
    id: 'task-non-raid',
    name: 'Non-Raid Task',
    factionName: 'Any',
    objectives: [{ id: 'obj-non-raid', type: 'traderLevel', count: 2 }],
  },
  {
    id: 'task-kappa',
    name: 'Kappa Task',
    factionName: 'Any',
    kappaRequired: true,
    successors: ['task-map'],
    trader: { id: 'trader-1', name: 'Trader One' },
  },
  {
    id: 'task-lightkeeper',
    name: 'Lightkeeper Task',
    factionName: 'Any',
    lightkeeperRequired: true,
    trader: { id: 'trader-2', name: 'Trader Two' },
    requiredKeys: [
      {
        keys: [{ id: 'key-lightkeeper', name: 'Lightkeeper Key' }],
      },
    ],
  },
];
type Filtering = Awaited<ReturnType<typeof setup>>['taskFiltering'];
/** Badge totals by map, without the any-map and per-member detail. */
const mapTotals = (
  taskFiltering: Filtering,
  ...args: Parameters<Filtering['calculateMapTaskCounts']>
) =>
  Object.fromEntries(
    Object.entries(taskFiltering.calculateMapTaskCounts(...args)).map(([id, { total }]) => [
      id,
      total,
    ])
  );
const createProgressStore = () => ({
  visibleTeamStores: { self: {} } as Record<string, Record<string, unknown>>,
  tasksCompletions: {
    'task-map': { self: false },
    'task-trader': { self: true },
    'task-locked': { self: false },
    'task-failed': { self: false },
    'task-invalid': { self: false },
    'task-bear': { self: false },
    'task-global': { self: false },
    'task-non-raid': { self: false },
    'task-kappa': { self: false },
    'task-lightkeeper': { self: false },
  } as Record<string, Record<string, boolean>>,
  tasksFailed: {
    'task-failed': { self: true },
  } as Record<string, Record<string, boolean>>,
  unlockedTasks: {
    'task-map': { self: true },
    'task-trader': { self: true },
    'task-invalid': { self: true },
    'task-global': { self: true },
    'task-non-raid': { self: true },
    'task-kappa': { self: true },
    'task-lightkeeper': { self: true },
  } as Record<string, Record<string, boolean>>,
  objectiveCompletions: {
    'obj-map': { self: false },
    'obj-global': { self: false },
    'obj-non-raid': { self: false },
  } as Record<string, Record<string, boolean>>,
  invalidTasks: {
    'task-invalid': { self: true },
  } as Record<string, Record<string, boolean>>,
  playerFaction: { self: 'USEC' } as Record<string, string>,
  getDisplayName: (teamId: string) => teamId,
  getTaskStatus(teamId: string, taskId: string): 'completed' | 'failed' | 'incomplete' {
    if (this.tasksFailed[taskId]?.[teamId]) return 'failed';
    if (this.tasksCompletions[taskId]?.[teamId]) return 'completed';
    return 'incomplete';
  },
});
const createMetadataStore = (tasks: Task[]) => {
  const traders = [
    { id: 'trader-1', name: 'Trader One', normalizedName: 'trader one' },
    { id: 'trader-2', name: 'Trader Two', normalizedName: 'trader two' },
  ];
  return {
    tasks,
    traders,
    tasksObjectivesHydrated: true,
    prestigeTaskMap: new Map<string, number>(),
    getTraderByName: (name: string) => traders.find((trader) => trader.name === name),
    getExcludedTaskIdsForEdition: () => new Set<string>(),
  };
};
const createPreferencesStore = () => ({
  getHideNonKappaTasks: false,
  getShowLightkeeperTasks: true,
  getShowNonSpecialTasks: true,
  getRespectTaskFiltersForImpact: true,
  getOnlyTasksWithRequiredKeys: false,
  getTaskSharedByAllOnly: false,
  getHideGlobalTasks: false,
  getHideCompletedMapObjectives: false,
  getTaskUserView: 'self',
  getTaskSecondaryView: 'available',
  getPinnedTaskIds: [] as string[],
  getHiddenTaskIds: [] as string[],
  getTaskPrimaryView: 'all',
  teamHide: {} as Record<string, boolean>,
});
const createTarkovStore = () => ({
  getPrestigeLevel: () => 0,
  getGameEdition: () => 1,
});
const setup = async () => {
  const tasks = createTasks();
  const progressStore = createProgressStore();
  const metadataStore = createMetadataStore(tasks);
  const preferencesStore = createPreferencesStore();
  const tarkovStore = createTarkovStore();
  vi.resetModules();
  vi.doMock('@/stores/useProgress', () => ({
    useProgressStore: () => progressStore,
  }));
  vi.doMock('@/stores/useMetadata', () => ({
    useMetadataStore: () => metadataStore,
  }));
  vi.doMock('@/stores/usePreferences', () => ({
    usePreferencesStore: () => preferencesStore,
  }));
  vi.doMock('@/stores/useTarkov', () => ({
    useTarkovStore: () => tarkovStore,
  }));
  const { useTaskFiltering } = await import('@/composables/useTaskFiltering');
  return {
    tasks,
    progressStore,
    metadataStore,
    preferencesStore,
    tarkovStore,
    taskFiltering: useTaskFiltering(),
  };
};
describe('useTaskFiltering', () => {
  it('filters tasks by map view using merged maps', async () => {
    const { taskFiltering, tasks, preferencesStore } = await setup();
    preferencesStore.getHideGlobalTasks = true;
    const mergedMaps = [{ id: 'map-1', mergedIds: ['map-1', 'map-1b'] }];
    const result = taskFiltering.filterTasksByView(tasks, 'maps', 'map-1b', 'all', mergedMaps);
    expect(result.map((task) => task.id)).toEqual(['task-map']);
  });
  it('excludes tasks that only define top-level map id in map filtering', async () => {
    const { taskFiltering, preferencesStore } = await setup();
    preferencesStore.getHideGlobalTasks = true;
    const mergedMaps = [{ id: 'map-1', mergedIds: ['map-1'] }];
    const mapOnlyTask: Task = {
      id: 'task-top-level-map',
      name: 'Top Level Map Task',
      factionName: 'Any',
      map: { id: 'map-1' },
      objectives: [],
    };
    const result = taskFiltering.filterTasksByMap([mapOnlyTask], 'map-1', mergedMaps);
    expect(result.map((task) => task.id)).toEqual([]);
  });
  it('includes useItem objectives in map filtering', async () => {
    const { taskFiltering } = await setup();
    const useItemTask: Task = {
      id: 'task-use-item',
      name: 'Use Item Task',
      factionName: 'Any',
      objectives: [
        {
          id: 'obj-use-item',
          maps: [{ id: 'map-woods' }],
          type: 'useItem',
        },
      ],
    };
    const mergedMaps = [{ id: 'map-woods', mergedIds: ['map-woods'] }];
    const result = taskFiltering.filterTasksByView(
      [useItemTask],
      'maps',
      'map-woods',
      'all',
      mergedMaps
    );
    expect(result.map((task) => task.id)).toEqual(['task-use-item']);
  });
  it('filters tasks by trader view', async () => {
    const { taskFiltering, tasks } = await setup();
    const mergedMaps = [{ id: 'map-1', mergedIds: ['map-1'] }];
    const result = taskFiltering.filterTasksByView(tasks, 'traders', 'all', 'trader-2', mergedMaps);
    expect(result.map((task) => task.id)).toEqual(['task-trader', 'task-lightkeeper']);
  });
  it('applies selected traders together in the list before status and search filtering', async () => {
    const { taskFiltering, tasks } = await setup();
    const options: TaskFilterAndSortOptions = {
      primaryView: 'all',
      secondaryView: 'all',
      userView: 'self',
      mapView: 'all',
      traderView: 'trader-2',
      traderIds: ['trader-1', 'trader-2'],
      mergedMaps: [],
      sortMode: 'alphabetical',
      sortDirection: 'asc',
    };
    const expectedIds = [
      'task-kappa',
      'task-lightkeeper',
      'task-locked',
      'task-map',
      'task-trader',
    ];
    const ids = (results: Task[]) => results.map((task) => task.id).sort();
    expect(ids(taskFiltering.calculateFilteredTasksForOptions(tasks, options, false))).toEqual(
      expectedIds
    );
    await taskFiltering.updateVisibleTasks(options, false);
    expect(ids(taskFiltering.visibleTasks.value)).toEqual(expectedIds);
    expect(
      ids(
        taskFiltering.calculateFilteredTasksForOptions(
          tasks,
          { ...options, primaryView: 'traders' },
          false
        )
      )
    ).toEqual(['task-lightkeeper', 'task-trader']);
    expect(
      taskFiltering.calculateFilteredTasksForOptions(tasks, { ...options, traderIds: [] }, false)
    ).toContainEqual(tasks.find((task) => task.id === 'task-global'));
  });
  it('filters tasks by available status for a user', async () => {
    const { taskFiltering, tasks } = await setup();
    const result = taskFiltering.filterTasksByStatus(tasks, 'available', 'self');
    expect(result.map((task) => task.id)).toEqual([
      'task-map',
      'task-global',
      'task-non-raid',
      'task-kappa',
      'task-lightkeeper',
    ]);
  });
  it('calculates status counts excluding invalid availability', async () => {
    const { taskFiltering } = await setup();
    const counts = taskFiltering.calculateStatusCounts('self');
    expect(counts).toEqual({
      all: 9,
      available: 5,
      locked: 1,
      completed: 1,
      failed: 1,
    });
  });
  it('calculateStatusCounts respects task type settings (Kappa only)', async () => {
    const { taskFiltering, preferencesStore } = await setup();
    preferencesStore.getHideNonKappaTasks = false;
    preferencesStore.getShowLightkeeperTasks = false;
    preferencesStore.getShowNonSpecialTasks = false;
    const counts = taskFiltering.calculateStatusCounts('self');
    expect(counts.all).toBe(1);
    expect(counts.available).toBe(1);
  });
  it('calculateStatusCounts respects task type settings (Kappa + Lightkeeper)', async () => {
    const { taskFiltering, preferencesStore } = await setup();
    preferencesStore.getHideNonKappaTasks = false;
    preferencesStore.getShowLightkeeperTasks = true;
    preferencesStore.getShowNonSpecialTasks = false;
    const counts = taskFiltering.calculateStatusCounts('self');
    expect(counts.all).toBe(2);
  });
  it('calculateStatusCounts includes dual-tag tasks when filtering by Lightkeeper only', async () => {
    const { taskFiltering, preferencesStore, metadataStore, progressStore } = await setup();
    metadataStore.tasks.push({
      id: 'task-kappa-lightkeeper',
      name: 'Kappa Lightkeeper Task',
      factionName: 'Any',
      kappaRequired: true,
      lightkeeperRequired: true,
      trader: { id: 'trader-1', name: 'Trader One' },
    });
    progressStore.unlockedTasks['task-kappa-lightkeeper'] = { self: true };
    progressStore.tasksCompletions['task-kappa-lightkeeper'] = { self: false };
    preferencesStore.getHideNonKappaTasks = true;
    preferencesStore.getShowLightkeeperTasks = true;
    preferencesStore.getShowNonSpecialTasks = false;
    const counts = taskFiltering.calculateStatusCounts('self');
    expect(counts.all).toBe(2);
    expect(counts.available).toBe(2);
  });
  it('calculateTraderCounts respects task type settings', async () => {
    const { taskFiltering, preferencesStore } = await setup();
    const allCounts = taskFiltering.calculateTraderCounts('self', 'all');
    expect(allCounts['trader-1']).toBe(3);
    expect(allCounts['trader-2']).toBe(2);
    preferencesStore.getHideNonKappaTasks = false;
    preferencesStore.getShowLightkeeperTasks = false;
    preferencesStore.getShowNonSpecialTasks = false;
    const kappaCounts = taskFiltering.calculateTraderCounts('self', 'all');
    expect(kappaCounts['trader-1']).toBe(1);
    expect(kappaCounts['trader-2']).toBeUndefined();
  });
  it('calculateTraderCounts includes dual-tag tasks when filtering by Lightkeeper only', async () => {
    const { taskFiltering, preferencesStore, metadataStore, progressStore } = await setup();
    metadataStore.tasks.push({
      id: 'task-kappa-lightkeeper',
      name: 'Kappa Lightkeeper Task',
      factionName: 'Any',
      kappaRequired: true,
      lightkeeperRequired: true,
      trader: { id: 'trader-1', name: 'Trader One' },
    });
    progressStore.unlockedTasks['task-kappa-lightkeeper'] = { self: true };
    progressStore.tasksCompletions['task-kappa-lightkeeper'] = { self: false };
    preferencesStore.getHideNonKappaTasks = true;
    preferencesStore.getShowLightkeeperTasks = true;
    preferencesStore.getShowNonSpecialTasks = false;
    const counts = taskFiltering.calculateTraderCounts('self', 'all');
    expect(counts['trader-1']).toBe(1);
    expect(counts['trader-2']).toBe(1);
  });
  it('sorts impact using filtered successors when enforcement is enabled', async () => {
    const { taskFiltering, preferencesStore } = await setup();
    preferencesStore.getShowNonSpecialTasks = false;
    preferencesStore.getShowLightkeeperTasks = true;
    preferencesStore.getHideNonKappaTasks = false;
    preferencesStore.getRespectTaskFiltersForImpact = true;
    await taskFiltering.updateVisibleTasks(
      {
        primaryView: 'all',
        secondaryView: 'available',
        userView: 'self',
        mapView: 'all',
        traderView: 'all',
        mergedMaps: [],
        sortMode: 'impact',
        sortDirection: 'desc',
      },
      false
    );
    expect(taskFiltering.visibleTasks.value.map((task) => task.id)).toEqual([
      'task-lightkeeper',
      'task-kappa',
    ]);
  });
  it('filters visible tasks to only tasks with required keys when enabled', async () => {
    const { taskFiltering, preferencesStore } = await setup();
    preferencesStore.getOnlyTasksWithRequiredKeys = true;
    await taskFiltering.updateVisibleTasks(
      {
        primaryView: 'all',
        secondaryView: 'available',
        userView: 'self',
        mapView: 'all',
        traderView: 'all',
        mergedMaps: [],
        sortMode: 'none',
        sortDirection: 'asc',
      },
      false
    );
    expect(taskFiltering.visibleTasks.value.map((task) => task.id)).toEqual([
      'task-map',
      'task-lightkeeper',
    ]);
  });
  it('does not apply required-keys filtering before objectives hydrate', async () => {
    const { taskFiltering, tasks, preferencesStore, metadataStore } = await setup();
    preferencesStore.getOnlyTasksWithRequiredKeys = true;
    metadataStore.tasksObjectivesHydrated = false;
    tasks.forEach((task) => {
      task.requiredKeys = undefined;
    });
    await taskFiltering.updateVisibleTasks(
      {
        primaryView: 'all',
        secondaryView: 'available',
        userView: 'self',
        mapView: 'all',
        traderView: 'all',
        mergedMaps: [],
        sortMode: 'none',
        sortDirection: 'asc',
      },
      false
    );
    expect(taskFiltering.visibleTasks.value.map((task) => task.id)).toEqual([
      'task-map',
      'task-global',
      'task-non-raid',
      'task-kappa',
      'task-lightkeeper',
    ]);
    const statusCounts = taskFiltering.calculateStatusCounts('self');
    expect(statusCounts).toEqual({
      all: 9,
      available: 5,
      locked: 1,
      completed: 1,
      failed: 1,
    });
  });
  it('filters status, trader, and map counts by required keys when enabled', async () => {
    const { taskFiltering, preferencesStore, metadataStore } = await setup();
    preferencesStore.getOnlyTasksWithRequiredKeys = true;
    const statusCounts = taskFiltering.calculateStatusCounts('self');
    expect(statusCounts).toEqual({
      all: 3,
      available: 2,
      locked: 1,
      completed: 0,
      failed: 0,
    });
    const traderCounts = taskFiltering.calculateTraderCounts('self', 'all');
    expect(traderCounts['trader-1']).toBe(2);
    expect(traderCounts['trader-2']).toBe(1);
    const mapCounts = mapTotals(
      taskFiltering,
      [{ id: 'map-1', mergedIds: ['map-1'] }],
      metadataStore.tasks,
      { hideGlobalTasks: false, userView: 'self', secondaryView: 'available' }
    );
    expect(mapCounts['map-1']).toBe(1);
  });
  it('sorts impact using all successors when enforcement is disabled', async () => {
    const { taskFiltering, preferencesStore } = await setup();
    preferencesStore.getShowNonSpecialTasks = false;
    preferencesStore.getShowLightkeeperTasks = true;
    preferencesStore.getHideNonKappaTasks = false;
    preferencesStore.getRespectTaskFiltersForImpact = false;
    await taskFiltering.updateVisibleTasks(
      {
        primaryView: 'all',
        secondaryView: 'available',
        userView: 'self',
        mapView: 'all',
        traderView: 'all',
        mergedMaps: [],
        sortMode: 'impact',
        sortDirection: 'desc',
      },
      false
    );
    expect(taskFiltering.visibleTasks.value.map((task) => task.id)).toEqual([
      'task-kappa',
      'task-lightkeeper',
    ]);
  });
  it('prioritizes map-specific tasks ahead of global tasks in map view sorting', async () => {
    const { taskFiltering } = await setup();
    await taskFiltering.updateVisibleTasks(
      {
        primaryView: 'maps',
        secondaryView: 'available',
        userView: 'self',
        mapView: 'map-1',
        traderView: 'all',
        mergedMaps: [{ id: 'map-1', mergedIds: ['map-1'] }],
        sortMode: 'alphabetical',
        sortDirection: 'asc',
      },
      false
    );
    expect(taskFiltering.visibleTasks.value.map((task) => task.id)).toEqual([
      'task-map',
      'task-global',
    ]);
  });
  it('groups trader all-view tasks by availability before locked, completed, and failed', async () => {
    const { taskFiltering, tasks } = await setup();
    const completedTask = tasks.find((task) => task.id === 'task-trader');
    const failedTask = tasks.find((task) => task.id === 'task-failed');
    if (completedTask?.trader) {
      completedTask.trader.id = 'trader-1';
      completedTask.trader.name = 'Trader One';
    }
    if (failedTask) {
      failedTask.trader = {
        id: 'trader-1',
        name: 'Trader One',
      };
    }
    await taskFiltering.updateVisibleTasks(
      {
        primaryView: 'traders',
        secondaryView: 'all',
        userView: 'self',
        mapView: 'all',
        traderView: 'trader-1',
        mergedMaps: [],
        sortMode: 'alphabetical',
        sortDirection: 'asc',
      },
      false
    );
    expect(taskFiltering.visibleTasks.value.map((task) => task.id)).toEqual([
      'task-kappa',
      'task-map',
      'task-locked',
      'task-trader',
      'task-failed',
    ]);
  });
  it('keeps pinned tasks first while preserving status rank within pinned and unpinned groups', async () => {
    const { taskFiltering, tasks, preferencesStore } = await setup();
    preferencesStore.getPinnedTaskIds = ['task-failed', 'task-trader'];
    const completedTask = tasks.find((task) => task.id === 'task-trader');
    const failedTask = tasks.find((task) => task.id === 'task-failed');
    if (completedTask?.trader) {
      completedTask.trader.id = 'trader-1';
      completedTask.trader.name = 'Trader One';
    }
    if (failedTask) {
      failedTask.trader = {
        id: 'trader-1',
        name: 'Trader One',
      };
    }
    await taskFiltering.updateVisibleTasks(
      {
        primaryView: 'traders',
        secondaryView: 'all',
        userView: 'self',
        mapView: 'all',
        traderView: 'trader-1',
        mergedMaps: [],
        sortMode: 'alphabetical',
        sortDirection: 'asc',
      },
      false
    );
    expect(taskFiltering.visibleTasks.value.map((task) => task.id)).toEqual([
      'task-trader',
      'task-failed',
      'task-kappa',
      'task-map',
      'task-locked',
    ]);
  });
  describe('isRaidRelevantObjective', () => {
    it('returns true for all raid-relevant objective types', async () => {
      const { taskFiltering } = await setup();
      const raidTypes = [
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
      ];
      for (const type of raidTypes) {
        const obj: TaskObjective = { id: 'test', type };
        expect(taskFiltering.isRaidRelevantObjective(obj)).toBe(true);
      }
    });
    it('returns true for giveItem with foundInRaid', async () => {
      const { taskFiltering } = await setup();
      const obj: TaskObjective = { id: 'test', type: 'giveItem', foundInRaid: true };
      expect(taskFiltering.isRaidRelevantObjective(obj)).toBe(true);
    });
    it('returns false for giveItem without foundInRaid', async () => {
      const { taskFiltering } = await setup();
      const obj: TaskObjective = { id: 'test', type: 'giveItem', foundInRaid: false };
      expect(taskFiltering.isRaidRelevantObjective(obj)).toBe(false);
    });
    it('returns false for non-raid objective types', async () => {
      const { taskFiltering } = await setup();
      const nonRaidTypes = [
        'traderLevel',
        'traderStanding',
        'skill',
        'buildWeapon',
        'giveQuestItem',
      ];
      for (const type of nonRaidTypes) {
        const obj: TaskObjective = { id: 'test', type };
        expect(taskFiltering.isRaidRelevantObjective(obj)).toBe(false);
      }
    });
  });
  describe('isGlobalTask', () => {
    it('returns true for mapless task with raid-relevant objectives', async () => {
      const { taskFiltering, tasks } = await setup();
      const globalTask = tasks.find((t) => t.id === 'task-global')!;
      expect(taskFiltering.isGlobalTask(globalTask)).toBe(true);
    });
    it('returns false for task with mapped objective assignment', async () => {
      const { taskFiltering, tasks } = await setup();
      const mapTask = tasks.find((t) => t.id === 'task-map')!;
      expect(taskFiltering.isGlobalTask(mapTask)).toBe(false);
    });
    it('returns true for task with task.map assignment but no mapped objectives', async () => {
      const { taskFiltering } = await setup();
      const taskWithMapMetadataOnly: Task = {
        id: 'task-with-map-metadata-only',
        name: 'Task With Map Metadata Only',
        factionName: 'Any',
        map: { id: 'map-1' },
        objectives: [{ id: 'obj', type: 'shoot' }],
      };
      expect(taskFiltering.isGlobalTask(taskWithMapMetadataOnly)).toBe(true);
    });
    it('returns false for map task with object-form objectives', async () => {
      const { taskFiltering } = await setup();
      const objectObjectiveTask: Task = {
        id: 'task-object-objective-map',
        name: 'Object Objective Map Task',
        factionName: 'Any',
        objectives: {
          primary: {
            id: 'obj-objective-map',
            maps: [{ id: 'map-1' }],
            type: 'mark',
          },
        } as unknown as Task['objectives'],
      };
      expect(taskFiltering.isGlobalTask(objectObjectiveTask)).toBe(false);
    });
    it('returns false for mapless task with only non-raid objectives', async () => {
      const { taskFiltering, tasks } = await setup();
      const nonRaidTask = tasks.find((t) => t.id === 'task-non-raid')!;
      expect(taskFiltering.isGlobalTask(nonRaidTask)).toBe(false);
    });
    it('returns false for task with objective map assignments', async () => {
      const { taskFiltering } = await setup();
      const taskWithLocations: Task = {
        id: 'task-with-locations',
        name: 'Task With Locations',
        factionName: 'Any',
        objectives: [{ id: 'obj', type: 'shoot', maps: [{ id: 'map-1' }] }],
      };
      expect(taskFiltering.isGlobalTask(taskWithLocations)).toBe(false);
    });
  });
  describe('filterTasksByMap with global tasks', () => {
    it('includes tasks with object-form objectives when map matches', async () => {
      const { taskFiltering, preferencesStore } = await setup();
      preferencesStore.getHideGlobalTasks = true;
      const taskWithObjectObjectives: Task = {
        id: 'task-objective-map',
        name: 'Task Objective Map',
        factionName: 'Any',
        objectives: {
          primary: {
            id: 'obj-objective-map-filter',
            maps: [{ id: 'map-1' }],
            type: 'mark',
          },
        } as unknown as Task['objectives'],
      };
      const mergedMaps = [{ id: 'map-1', mergedIds: ['map-1'] }];
      const result = taskFiltering.filterTasksByMap(
        [taskWithObjectObjectives],
        'map-1',
        mergedMaps
      );
      expect(result.map((task) => task.id)).toEqual(['task-objective-map']);
    });
    it('includes global tasks when hideGlobalTasks is false', async () => {
      const { taskFiltering, tasks, preferencesStore } = await setup();
      preferencesStore.getHideGlobalTasks = false;
      const mergedMaps = [{ id: 'map-1', mergedIds: ['map-1'] }];
      const result = taskFiltering.filterTasksByMap(tasks, 'map-1', mergedMaps);
      const resultIds = result.map((t) => t.id);
      expect(resultIds).toContain('task-map');
      expect(resultIds).toContain('task-global');
    });
    it('excludes global tasks when hideGlobalTasks is true', async () => {
      const { taskFiltering, tasks, preferencesStore } = await setup();
      preferencesStore.getHideGlobalTasks = true;
      const mergedMaps = [{ id: 'map-1', mergedIds: ['map-1'] }];
      const result = taskFiltering.filterTasksByMap(tasks, 'map-1', mergedMaps);
      const resultIds = result.map((t) => t.id);
      expect(resultIds).toContain('task-map');
      expect(resultIds).not.toContain('task-global');
    });
  });
  describe('hide completed map objectives behavior', () => {
    it('hides completed object-form map objectives when enabled', async () => {
      const { taskFiltering, preferencesStore, progressStore } = await setup();
      preferencesStore.getHideGlobalTasks = true;
      progressStore.objectiveCompletions['obj-objective-map-complete'] = { self: true };
      const taskWithObjectObjectives: Task = {
        id: 'task-objective-map-complete',
        name: 'Task Objective Map Complete',
        factionName: 'Any',
        objectives: {
          primary: {
            id: 'obj-objective-map-complete',
            maps: [{ id: 'map-1' }],
            type: 'mark',
          },
        } as unknown as Task['objectives'],
      };
      const result = taskFiltering.filterTasksByMap(
        [taskWithObjectObjectives],
        'map-1',
        [{ id: 'map-1', mergedIds: ['map-1'] }],
        {
          hideMapObjectiveCompleteTasks: true,
          userView: 'self',
          secondaryView: 'available',
        }
      );
      expect(result).toEqual([]);
    });
    it('hides tasks with no remaining objectives on selected map when enabled', async () => {
      const { taskFiltering, preferencesStore, progressStore } = await setup();
      preferencesStore.getHideGlobalTasks = true;
      preferencesStore.getHideCompletedMapObjectives = true;
      progressStore.objectiveCompletions['obj-map'] = { self: true };
      await taskFiltering.updateVisibleTasks(
        {
          primaryView: 'maps',
          secondaryView: 'available',
          userView: 'self',
          mapView: 'map-1',
          traderView: 'all',
          mergedMaps: [{ id: 'map-1', mergedIds: ['map-1'] }],
          sortMode: 'none',
          sortDirection: 'asc',
        },
        false
      );
      expect(taskFiltering.visibleTasks.value.map((task) => task.id)).toEqual([]);
    });
    it('does not change status counts when map-objective hiding is enabled', async () => {
      const { taskFiltering, preferencesStore, progressStore } = await setup();
      const before = taskFiltering.calculateStatusCounts('self');
      preferencesStore.getHideCompletedMapObjectives = true;
      progressStore.objectiveCompletions['obj-map'] = { self: true };
      const after = taskFiltering.calculateStatusCounts('self');
      expect(after).toEqual(before);
    });
    it('treats all-users map objective completion by relevant faction members only', async () => {
      const { taskFiltering, tasks, preferencesStore, progressStore } = await setup();
      preferencesStore.getHideGlobalTasks = true;
      preferencesStore.getHideCompletedMapObjectives = true;
      progressStore.visibleTeamStores = { self: {}, bear: {} };
      progressStore.playerFaction = { self: 'USEC', bear: 'BEAR' };
      progressStore.objectiveCompletions['obj-map'] = { self: true, bear: false };
      const mapTask = tasks.find((task) => task.id === 'task-map')!;
      mapTask.factionName = 'USEC';
      await taskFiltering.updateVisibleTasks(
        {
          primaryView: 'maps',
          secondaryView: 'all',
          userView: 'all',
          mapView: 'map-1',
          traderView: 'all',
          mergedMaps: [{ id: 'map-1', mergedIds: ['map-1'] }],
          sortMode: 'none',
          sortDirection: 'asc',
        },
        false
      );
      expect(taskFiltering.visibleTasks.value.map((task) => task.id)).toEqual([]);
    });
    it('hides all-users available tasks when only non-available teammates have incomplete map objectives', async () => {
      const { taskFiltering, preferencesStore, progressStore } = await setup();
      preferencesStore.getHideGlobalTasks = true;
      preferencesStore.getHideCompletedMapObjectives = true;
      progressStore.visibleTeamStores = { self: {}, teammate: {} };
      progressStore.playerFaction = { self: 'USEC', teammate: 'USEC' };
      progressStore.unlockedTasks['task-map'] = { self: true, teammate: true };
      progressStore.tasksCompletions['task-map'] = { self: false, teammate: true };
      progressStore.tasksFailed['task-map'] = { self: false, teammate: false };
      progressStore.objectiveCompletions['obj-map'] = { self: true, teammate: false };
      await taskFiltering.updateVisibleTasks(
        {
          primaryView: 'maps',
          secondaryView: 'available',
          userView: 'all',
          mapView: 'map-1',
          traderView: 'all',
          mergedMaps: [{ id: 'map-1', mergedIds: ['map-1'] }],
          sortMode: 'none',
          sortDirection: 'asc',
        },
        false
      );
      expect(taskFiltering.visibleTasks.value.map((task) => task.id)).toEqual([]);
    });
    it('can compare map-visible tasks with and without map-objective hiding for available view', async () => {
      const { taskFiltering, metadataStore, preferencesStore, progressStore } = await setup();
      preferencesStore.getHideGlobalTasks = true;
      progressStore.objectiveCompletions['obj-map'] = { self: true };
      const options = {
        primaryView: 'maps' as const,
        secondaryView: 'available' as const,
        userView: 'self',
        mapView: 'map-1',
        traderView: 'all',
        mergedMaps: [{ id: 'map-1', mergedIds: ['map-1'] }],
        sortMode: 'none' as const,
        sortDirection: 'asc' as const,
      };
      const withoutHiding = taskFiltering.calculateFilteredTasksForOptions(
        metadataStore.tasks,
        options,
        false
      );
      const withHiding = taskFiltering.calculateFilteredTasksForOptions(
        metadataStore.tasks,
        options,
        true
      );
      expect(withoutHiding.map((task) => task.id)).toContain('task-map');
      expect(withHiding.map((task) => task.id)).not.toContain('task-map');
      expect(withoutHiding.length - withHiding.length).toBe(1);
    });
  });
  describe('calculateMapTaskCounts with global tasks', () => {
    it('includes global tasks in map counts when hideGlobalTasks is false', async () => {
      const { taskFiltering, metadataStore } = await setup();
      const mergedMaps = [
        { id: 'map-1', mergedIds: ['map-1'] },
        { id: 'map-2', mergedIds: ['map-2'] },
      ];
      const counts = mapTotals(taskFiltering, mergedMaps, metadataStore.tasks, {
        hideGlobalTasks: false,
        userView: 'self',
        secondaryView: 'available',
      });
      expect(counts['map-1']).toBeGreaterThanOrEqual(1);
      expect(counts['map-2']).toBeGreaterThanOrEqual(1);
    });
    it('excludes global tasks from map counts when hideGlobalTasks is true', async () => {
      const { taskFiltering, metadataStore } = await setup();
      const mergedMaps = [{ id: 'map-1', mergedIds: ['map-1'] }];
      const countsWithGlobal = mapTotals(taskFiltering, mergedMaps, metadataStore.tasks, {
        hideGlobalTasks: false,
        userView: 'self',
        secondaryView: 'available',
      });
      const countsWithoutGlobal = mapTotals(taskFiltering, mergedMaps, metadataStore.tasks, {
        hideGlobalTasks: true,
        userView: 'self',
        secondaryView: 'available',
      });
      expect(countsWithGlobal['map-1']).toBeGreaterThan(countsWithoutGlobal['map-1'] ?? 0);
    });
    it('adds same global count to all maps', async () => {
      const { taskFiltering, metadataStore } = await setup();
      const mergedMaps = [
        { id: 'map-1', mergedIds: ['map-1'] },
        { id: 'map-other', mergedIds: ['map-other'] },
      ];
      const counts = mapTotals(taskFiltering, mergedMaps, metadataStore.tasks, {
        hideGlobalTasks: false,
        userView: 'self',
        secondaryView: 'available',
      });
      expect(counts['map-other']).toBeGreaterThanOrEqual(1);
    });
    it('does not double-count global tasks with non-map objective map tags', async () => {
      const { taskFiltering } = await setup();
      const taskWithNonMapObjectiveMaps: Task = {
        id: 'task-non-map-objective-maps',
        name: 'Task Non-Map Objective Maps',
        factionName: 'Any',
        objectives: [{ id: 'obj-exp', type: 'experience', maps: [{ id: 'map-1' }] }],
      };
      const counts = mapTotals(
        taskFiltering,
        [{ id: 'map-1', mergedIds: ['map-1'] }],
        [taskWithNonMapObjectiveMaps],
        { hideGlobalTasks: false, userView: 'self', secondaryView: 'all' }
      );
      expect(counts['map-1']).toBe(1);
    });
    it('counts a mixed quest only on its maps and checks completion per map group', async () => {
      const { taskFiltering, progressStore } = await setup();
      const task: Task = {
        id: 'two-map-task',
        name: 'Two-map task',
        factionName: 'Any',
        objectives: [
          { id: 'raid', type: 'shoot' },
          { id: 'day', type: 'mark', maps: [{ id: 'day' }, { id: 'day' }] },
          { id: 'night', type: 'mark', maps: [{ id: 'night' }] },
        ],
      };
      const maps = [
        { id: 'merged', mergedIds: ['day', 'night', 'day'] },
        { id: 'day' },
        { id: 'night' },
        { id: 'other' },
      ];
      const count = (hideCompleted = false) =>
        mapTotals(taskFiltering, maps, [task], {
          hideGlobalTasks: false,
          userView: 'self',
          secondaryView: 'all',
          hideCompleted,
        });
      expect(count()).toEqual({ merged: 1, day: 1, night: 1, other: 0 });
      progressStore.objectiveCompletions.day = { self: true };
      expect(count(true)).toEqual({ merged: 1, day: 0, night: 1, other: 0 });
      progressStore.objectiveCompletions.night = { self: true };
      expect(count(true)).toEqual({ merged: 0, day: 0, night: 0, other: 0 });
    });
    it('removes map-complete tasks from map totals when hiding is enabled', async () => {
      const { taskFiltering, metadataStore, progressStore } = await setup();
      progressStore.objectiveCompletions['obj-map'] = { self: true };
      const mergedMaps = [{ id: 'map-1', mergedIds: ['map-1'] }];
      const countsWithoutHiding = mapTotals(taskFiltering, mergedMaps, metadataStore.tasks, {
        hideGlobalTasks: false,
        userView: 'self',
        secondaryView: 'available',
        hideCompleted: false,
      });
      const countsWithHiding = mapTotals(taskFiltering, mergedMaps, metadataStore.tasks, {
        hideGlobalTasks: false,
        userView: 'self',
        secondaryView: 'available',
        hideCompleted: true,
      });
      expect(countsWithoutHiding['map-1']).toBeGreaterThan(countsWithHiding['map-1'] ?? 0);
      expect(countsWithoutHiding['map-1']! - countsWithHiding['map-1']!).toBe(1);
    });
  });
});
describe('map badge and status counts', () => {
  const mapTask = (id: string, mapIds: string[]): Task => ({
    id,
    name: id,
    factionName: 'Any',
    objectives: mapIds.map((mapId) => ({
      id: `${id}-${mapId}`,
      type: 'mark',
      maps: [{ id: mapId }],
    })),
  });
  const anyMapTask: Task = {
    id: 'any-map',
    name: 'Any map',
    factionName: 'Any',
    objectives: [{ id: 'kills', type: 'shoot' }],
  };
  const unmappedTask: Task = {
    id: 'hand-in',
    name: 'Hand in',
    factionName: 'Any',
    objectives: [{ id: 'level', type: 'traderLevel' }],
  };
  const tasks = [
    mapTask('both', ['customs', 'woods']),
    mapTask('customs-only', ['customs']),
    mapTask('elsewhere', ['unlisted']),
    anyMapTask,
    unmappedTask,
  ];
  const maps = [{ id: 'customs' }, { id: 'woods', mergedIds: ['woods', 'woods-night'] }];
  const setupCounts = async (unlocked: Record<string, string[]>) => {
    const context = await setup();
    context.metadataStore.tasks = tasks;
    context.progressStore.unlockedTasks = Object.fromEntries(
      tasks.map(({ id }) => [
        id,
        Object.fromEntries((unlocked[id] ?? []).map((member) => [member, true])),
      ])
    );
    const members = [...new Set(['self', ...Object.values(unlocked).flat()])];
    context.progressStore.visibleTeamStores = Object.fromEntries(members.map((id) => [id, {}]));
    context.progressStore.playerFaction = Object.fromEntries(members.map((id) => [id, 'USEC']));
    return context;
  };
  const everythingFor = (...members: string[]) =>
    Object.fromEntries(tasks.map(({ id }) => [id, members]));
  const options = { hideGlobalTasks: false, userView: 'self', secondaryView: 'available' } as const;
  it('counts a quest on several maps once in the status total and leaves unmapped quests out', async () => {
    const { taskFiltering } = await setupCounts(everythingFor('self'));
    const { customs, woods } = taskFiltering.calculateMapTaskCounts(maps, tasks, options);
    expect(customs).toEqual({ total: 3, anyMap: 1, members: [] });
    expect(woods).toEqual({ total: 2, anyMap: 1, members: [] });
    const status = taskFiltering.calculateMapStatusCounts(maps, tasks, options);
    expect(status.available).toBe(3);
    expect(taskFiltering.calculateStatusCounts('self').available).toBe(5);
    expect(status).toMatchObject({ all: 3, locked: 0, completed: 0, failed: 0 });
  });
  it('follows the any-map, finished-here and hidden-quest filters in badges and totals', async () => {
    const { taskFiltering, progressStore, preferencesStore } = await setupCounts(
      everythingFor('self')
    );
    const count = (extra: object) => ({
      badge: taskFiltering.calculateMapTaskCounts(maps, tasks, { ...options, ...extra }).customs!
        .total,
      status: taskFiltering.calculateMapStatusCounts(maps, tasks, { ...options, ...extra })
        .available,
    });
    expect(count({ hideGlobalTasks: true })).toEqual({ badge: 2, status: 2 });
    progressStore.objectiveCompletions['both-customs'] = { self: true };
    // Finished on Customs but still open on Woods, so only the Customs badge drops it.
    expect(count({ hideCompleted: true })).toEqual({ badge: 2, status: 3 });
    progressStore.objectiveCompletions['both-woods'] = { self: true };
    expect(count({ hideCompleted: true })).toEqual({ badge: 2, status: 2 });
    preferencesStore.getHiddenTaskIds = ['customs-only'];
    expect(count({})).toEqual({ badge: 2, status: 2 });
  });
  it('counts a shared quest once in the total and once for each member who needs it', async () => {
    const { taskFiltering, preferencesStore } = await setupCounts({
      both: ['self', 'mate'],
      'customs-only': ['self'],
      'any-map': ['mate'],
    });
    preferencesStore.getTaskUserView = 'all';
    const team = { ...options, userView: 'all' };
    const { customs, woods } = taskFiltering.calculateMapTaskCounts(maps, tasks, team);
    expect(customs).toEqual({
      total: 3,
      anyMap: 1,
      members: [
        { id: 'self', count: 2 },
        { id: 'mate', count: 2 },
      ],
    });
    expect(woods!.members).toEqual([
      { id: 'self', count: 1 },
      { id: 'mate', count: 2 },
    ]);
    expect(taskFiltering.calculateMapStatusCounts(maps, tasks, team).available).toBe(3);
  });
  it('leaves you out of the combined list and counts once you hide yourself', async () => {
    const { taskFiltering, preferencesStore } = await setupCounts({
      both: ['self', 'mate'],
      'customs-only': ['self'],
      'any-map': ['mate'],
    });
    preferencesStore.getTaskUserView = 'all';
    preferencesStore.teamHide = { self: true };
    const team = { ...options, userView: 'all' };
    const { customs } = taskFiltering.calculateMapTaskCounts(maps, tasks, team);
    expect(customs).toEqual({ total: 2, anyMap: 1, members: [] });
    expect(
      taskFiltering
        .filterTasksForAllUsers(tasks, 'available')
        .map(({ id, neededBy }) => [id, neededBy])
    ).toEqual([
      ['both', ['mate']],
      ['any-map', ['mate']],
    ]);
    expect(taskFiltering.calculateStatusCounts('all').available).toBe(2);
  });
});
describe('useTaskFiltering filter stages', () => {
  const ids = (results: Task[]) => results.map((task) => task.id);
  const mergedMaps = [{ id: 'map-1', mergedIds: ['map-1'] }];
  it('lists a task as locked only while it is not unlocked, finished, or invalid', async () => {
    const { taskFiltering, tasks, progressStore } = await setup();
    delete progressStore.unlockedTasks['task-non-raid'];
    delete progressStore.unlockedTasks['task-trader'];
    expect(ids(taskFiltering.filterTasksForUser(tasks, 'locked', 'self'))).toEqual([
      'task-locked',
      'task-non-raid',
    ]);
  });
  it('lets an explicit global-task override win over the saved preference', async () => {
    const { taskFiltering, tasks, preferencesStore } = await setup();
    preferencesStore.getHideGlobalTasks = true;
    expect(
      ids(
        taskFiltering.filterTasksByMap(tasks, 'map-1', mergedMaps, {
          hideGlobalTasksOverride: false,
        })
      )
    ).toEqual(['task-map', 'task-global']);
    preferencesStore.getHideGlobalTasks = false;
    expect(
      ids(
        taskFiltering.filterTasksByMap(tasks, 'map-1', mergedMaps, {
          hideGlobalTasksOverride: true,
        })
      )
    ).toEqual(['task-map']);
  });
  it('checks map completion for the current user when no view is given', async () => {
    const { taskFiltering, tasks, preferencesStore, progressStore } = await setup();
    preferencesStore.getHideGlobalTasks = true;
    const hideComplete = { hideMapObjectiveCompleteTasks: true };
    progressStore.objectiveCompletions['obj-map'] = { self: true, mate: false };
    expect(taskFiltering.filterTasksByMap(tasks, 'map-1', mergedMaps, hideComplete)).toEqual([]);
    progressStore.objectiveCompletions['obj-map'] = { self: false, mate: true };
    expect(ids(taskFiltering.filterTasksByMap(tasks, 'map-1', mergedMaps, hideComplete))).toEqual([
      'task-map',
    ]);
  });
  it('applies the team-shared filter only to the whole team view', async () => {
    const { taskFiltering, preferencesStore, progressStore } = await setup();
    preferencesStore.getTaskSharedByAllOnly = true;
    progressStore.visibleTeamStores = { self: {}, mate: {} };
    progressStore.playerFaction = { self: 'USEC', mate: 'USEC' };
    progressStore.unlockedTasks['task-map'] = { self: true, mate: true };
    progressStore.unlockedTasks['task-global'] = { self: true, mate: false };
    const options: TaskFilterAndSortOptions = {
      primaryView: 'all',
      secondaryView: 'available',
      userView: 'all',
      mapView: 'all',
      traderView: 'all',
      mergedMaps: [],
      sortMode: 'none',
      sortDirection: 'asc',
    };
    await taskFiltering.updateVisibleTasks(options, false);
    expect(ids(taskFiltering.visibleTasks.value)).toEqual(['task-map']);
    await taskFiltering.updateVisibleTasks({ ...options, userView: 'self' }, false);
    expect(ids(taskFiltering.visibleTasks.value)).toContain('task-global');
  });
});
it('handles absent team snapshots and recovers deterministic sorting without trader metadata', async () => {
  const { taskFiltering, metadataStore, progressStore } = await setup();
  Object.assign(metadataStore, { traders: undefined });
  Object.assign(progressStore, { visibleTeamStores: undefined });
  const filters: TaskFilterAndSortOptions = {
    primaryView: 'all',
    secondaryView: 'all',
    userView: 'all',
    mapView: 'all',
    traderView: 'all',
    mergedMaps: [],
    sortMode: 'progression',
    sortDirection: 'asc',
  };
  await taskFiltering.updateVisibleTasks(filters, false);
  expect(taskFiltering.visibleTasks.value).toEqual([]);
  expect(taskFiltering.reloadingTasks.value).toBe(false);
  progressStore.visibleTeamStores = { self: {} };
  await taskFiltering.updateVisibleTasks(filters, false);
  const first = taskFiltering.visibleTasks.value.map((task) => task.id);
  expect(first.length).toBeGreaterThan(0);
  expect(new Set(first).size).toBe(first.length);
  await taskFiltering.updateVisibleTasks(filters, false);
  expect(taskFiltering.visibleTasks.value.map((task) => task.id)).toEqual(first);
});
