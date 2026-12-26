import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, nextTick, reactive, ref } from 'vue';
import { TASK_STATE, type TaskState } from '@/utils/constants';
import type { UseNeededItemsReturn } from '@/composables/useNeededItems';
import type { NeededItemHideoutModule, NeededItemTaskObjective, TarkovItem } from '@/types/tarkov';
const createItem = (id: string, name: string): TarkovItem => ({
  id,
  name,
  shortName: name.substring(0, 4),
  iconLink: `https://example.com/${id}.png`,
  image512pxLink: `https://example.com/${id}-512.png`,
  wikiLink: `https://wiki.example.com/${id}`,
  link: `https://tarkov.dev/item/${id}`,
});
const createTaskObjective = (
  id: string,
  taskId: string,
  item: TarkovItem,
  count: number,
  foundInRaid: boolean = false
): NeededItemTaskObjective => ({
  id,
  needType: 'taskObjective',
  taskId,
  item,
  count,
  foundInRaid,
});
const createHideoutModule = (
  id: string,
  stationId: string,
  level: number,
  item: TarkovItem,
  count: number,
  foundInRaid: boolean = false
): NeededItemHideoutModule => ({
  id,
  needType: 'hideoutModule',
  hideoutModule: {
    id: `${stationId}-${level}`,
    stationId,
    level,
    predecessors: [],
    successors: [],
    parents: [],
    children: [],
    constructionTime: 0,
    itemRequirements: [],
    stationLevelRequirements: [],
    skillRequirements: [],
    traderRequirements: [],
    crafts: [],
  },
  item,
  count,
  foundInRaid,
});
const createNeededItems = (options: { includeTeamItems?: boolean } = {}) => {
  const items = {
    bolts: createItem('item-bolts', 'Bolts'),
    screws: createItem('item-screws', 'Screws'),
    wires: createItem('item-wires', 'Wires'),
    cpu: createItem('item-cpu', 'CPU'),
  };
  const taskObjectives: NeededItemTaskObjective[] = [
    createTaskObjective('obj-1', 'task-1', items.bolts, 5, true),
    createTaskObjective('obj-2', 'task-1', items.screws, 3, false),
    createTaskObjective('obj-3', 'task-2', items.bolts, 2, false),
    createTaskObjective('obj-4', 'task-kappa', items.wires, 4, true),
  ];
  if (options.includeTeamItems) {
    taskObjectives.push({
      ...createTaskObjective('obj-team', 'task-team', createItem('item-team', 'Team Item'), 1),
      teamId: 'team-1',
    });
  }
  const hideoutModules: NeededItemHideoutModule[] = [
    createHideoutModule('hideout-1', 'station-1', 1, items.bolts, 10, false),
    createHideoutModule('hideout-2', 'station-2', 2, items.cpu, 1, true),
  ];
  return { items, taskObjectives, hideoutModules };
};
const createMetadataStore = (
  taskObjectives: NeededItemTaskObjective[],
  hideoutModules: NeededItemHideoutModule[]
) => {
  const tasks = [
    { id: 'task-1', name: 'Task One', factionName: 'Any' },
    { id: 'task-2', name: 'Task Two', factionName: 'Any' },
    { id: 'task-kappa', name: 'Kappa Task', factionName: 'Any', kappaRequired: true },
  ];
  return reactive({
    tasks,
    neededItemTaskObjectives: taskObjectives,
    neededItemHideoutModules: hideoutModules,
    itemsFullLoaded: true,
    items: [
      createItem('item-bolts', 'Bolts'),
      createItem('item-screws', 'Screws'),
      createItem('item-wires', 'Wires'),
      createItem('item-cpu', 'CPU'),
    ],
    itemsLoading: false,
    itemsError: null as Error | null,
    tasksObjectivesHydrated: true,
    tasksObjectivesPending: false,
    tasksCoreRefreshing: false,
    hideoutStations: [{ id: 'station-1', name: 'Workbench' }],
    hideoutLoading: false,
    editions: new Map(),
    prestigeTaskMap: new Map<string, number>(),
    getTaskById: (taskId: string) => {
      return tasks.find((task) => task.id === taskId);
    },
    getExcludedTaskIdsForEdition: () => new Set<string>(),
    getItemById: (itemId: string) => {
      const items: Record<string, TarkovItem> = {
        'item-bolts': createItem('item-bolts', 'Bolts'),
        'item-screws': createItem('item-screws', 'Screws'),
        'item-wires': createItem('item-wires', 'Wires'),
        'item-cpu': createItem('item-cpu', 'CPU'),
      };
      return items[itemId];
    },
    getStationById: (stationId: string) => {
      const stations: Record<string, { id: string; name: string }> = {
        'station-1': { id: 'station-1', name: 'Workbench' },
        'station-2': { id: 'station-2', name: 'Intelligence Center' },
      };
      return stations[stationId];
    },
    fetchItemsLiteData: vi.fn(),
    fetchTaskObjectivesData: vi.fn(),
    fetchHideoutData: vi.fn(),
    ensureItemsFullLoaded: vi.fn(),
  });
};
const createProgressStore = () => ({
  playerFaction: { self: 'USEC' },
  tasksCompletions: {
    'task-1': { self: false },
    'task-2': { self: true },
    'task-kappa': { self: false },
  },
  tasksFailed: {} as Record<string, Record<string, boolean>>,
  objectiveCompletions: {} as Record<string, Record<string, boolean>>,
  teamStores: {} as Record<string, object>,
  invalidTasks: {
    'task-1': { self: false },
    'task-2': { self: false },
    'task-kappa': { self: false },
  },
  moduleCompletions: {
    'station-1-1': { self: false },
    'station-2-2': { self: false },
  },
  tasksState: {
    'task-1': TASK_STATE.ACTIVE,
    'task-2': TASK_STATE.ACTIVE,
    'task-kappa': TASK_STATE.AVAILABLE,
  } as Record<string, TaskState>,
  getTeamIndex: (teamId: string) => (teamId === 'self' ? 'self' : teamId),
});
const createPreferencesStore = () => ({
  getHideNonKappaTasks: false,
  getHiddenTaskIds: [] as string[],
  getShowLightkeeperTasks: true,
  getShowNonSpecialTasks: true,
  getNeededItemsViewMode: 'grid',
  setNeededItemsViewMode: vi.fn(),
  getNeededTypeView: 'all',
  setNeededTypeView: vi.fn(),
  getNeededItemsFirFilter: 'all',
  setNeededItemsFirFilter: vi.fn(),
  getNeededItemsGroupByItem: false,
  setNeededItemsGroupByItem: vi.fn(),
  getNeededItemsHideNonFirSpecialEquipment: false,
  setNeededItemsHideNonFirSpecialEquipment: vi.fn(),
  getNeededItemsKappaOnly: false,
  setNeededItemsKappaOnly: vi.fn(),
  getNeededItemsSortBy: 'priority',
  setNeededItemsSortBy: vi.fn(),
  getNeededItemsSortDirection: 'desc',
  setNeededItemsSortDirection: vi.fn(),
  getNeededItemsHideOwned: false,
  setNeededItemsHideOwned: vi.fn(),
  itemsTeamAllHidden: false,
  setItemsTeamHideAll: vi.fn(),
  itemsTeamNonFIRHidden: false,
  getHideoutRequireStationLevels: true,
  getHideoutRequireSkillLevels: true,
  getHideoutRequireTraderLoyalty: true,
});
const createTarkovStore = () => ({
  getGameEdition: () => 1,
  getPrestigeLevel: () => 0,
  getObjectiveCount: (id: string) => {
    const counts: Record<string, number> = {
      'obj-1': 2,
      'obj-2': 1,
      'obj-3': 0,
      'obj-4': 4,
    };
    return counts[id] ?? 0;
  },
  getHideoutPartCount: (id: string) => {
    const counts: Record<string, number> = {
      'hideout-1': 5,
      'hideout-2': 0,
    };
    return counts[id] ?? 0;
  },
});
const neededIds = (items: { id: string }[]) => items.map((item) => item.id);
const mountedWrappers: Array<ReturnType<typeof mount>> = [];
afterEach(() => {
  for (const wrapper of mountedWrappers) {
    wrapper.unmount();
  }
  mountedWrappers.length = 0;
});
const setup = async (
  overrides: {
    includeTeamItems?: boolean;
    metadataStore?: Partial<ReturnType<typeof createMetadataStore>>;
    preferencesStore?: Partial<ReturnType<typeof createPreferencesStore>>;
    progressStore?: Partial<ReturnType<typeof createProgressStore>>;
    tarkovStore?: Partial<ReturnType<typeof createTarkovStore>>;
  } = {}
) => {
  const { taskObjectives, hideoutModules } = createNeededItems({
    includeTeamItems: overrides.includeTeamItems,
  });
  const metadataStore = Object.assign(
    createMetadataStore(taskObjectives, hideoutModules),
    overrides.metadataStore
  );
  const progressStore = { ...createProgressStore(), ...overrides.progressStore };
  const preferencesStore = { ...createPreferencesStore(), ...overrides.preferencesStore };
  const tarkovStore = { ...createTarkovStore(), ...overrides.tarkovStore };
  vi.resetModules();
  vi.doMock('@/stores/useMetadata', () => ({
    useMetadataStore: () => metadataStore,
  }));
  vi.doMock('@/stores/useProgress', () => ({
    useProgressStore: () => progressStore,
  }));
  vi.doMock('@/stores/usePreferences', () => ({
    usePreferencesStore: () => preferencesStore,
  }));
  vi.doMock('@/stores/useTarkov', () => ({
    useTarkovStore: () => tarkovStore,
  }));
  vi.doMock('@/utils/editionHelpers', () => ({
    isTaskAvailableForEdition: () => true,
  }));
  const { useNeededItems } = await import('@/composables/useNeededItems');
  const search = ref('');
  let neededItems: UseNeededItemsReturn | null = null;
  const wrapper = mount(
    defineComponent({
      setup() {
        neededItems = useNeededItems({ search });
        return () => null;
      },
    })
  );
  mountedWrappers.push(wrapper);
  await nextTick();
  if (!neededItems) {
    throw new Error('useNeededItems did not initialize - result is null after mounting');
  }
  return {
    metadataStore,
    progressStore,
    preferencesStore,
    tarkovStore,
    search,
    neededItems: neededItems as UseNeededItemsReturn,
  };
};
describe('useNeededItems', () => {
  it('skips objective retries until there is an active task core', async () => {
    const { neededItems, metadataStore } = await setup({
      metadataStore: { tasks: [], tasksCoreRefreshing: true, tasksObjectivesHydrated: false },
    });
    neededItems.ensureNeededItemsData();
    expect(metadataStore.fetchTaskObjectivesData).not.toHaveBeenCalled();
    metadataStore.tasks = [{ id: 'new-core', name: 'New task', factionName: 'Any' }];
    neededItems.ensureNeededItemsData();
    expect(metadataStore.fetchTaskObjectivesData).not.toHaveBeenCalled();
    metadataStore.tasksCoreRefreshing = false;
    neededItems.ensureNeededItemsData();
    expect(metadataStore.fetchTaskObjectivesData).toHaveBeenCalledOnce();
  });
  it.each([
    { id: 'obj-1', sourceObjectiveId: undefined, savedCount: 2 },
    { id: 'obj-1:part', sourceObjectiveId: 'obj-1', savedCount: 0 },
  ])(
    'moves the checked handover $id to Completed with a partial saved count',
    async ({ id, sourceObjectiveId, savedCount }) => {
      const objective = {
        ...createTaskObjective(id, 'task-1', createItem('item-bolts', 'Bolts'), 5, true),
        type: 'giveItem',
        sourceObjectiveId,
      };
      const objectiveCompletions = reactive({ 'obj-1': { self: true } });
      const { neededItems } = await setup({
        metadataStore: { neededItemTaskObjectives: [objective], neededItemHideoutModules: [] },
        progressStore: { objectiveCompletions },
      });
      expect(neededItems.filteredItems.value).toEqual([]);
      expect(neededItems.groupedItems.value).toEqual([]);
      expect(neededItems.objectivesByItemId.value.get('item-bolts')).toBeUndefined();
      const completed = await setup({
        metadataStore: { neededItemTaskObjectives: [objective], neededItemHideoutModules: [] },
        progressStore: { objectiveCompletions },
        preferencesStore: { getNeededTypeView: 'completed' },
      });
      expect(neededIds(completed.neededItems.filteredItems.value)).toEqual([id]);
      expect(completed.neededItems.groupedItems.value[0]?.currentCount).toBe(5);
      objectiveCompletions['obj-1'].self = false;
      expect(neededIds(neededItems.filteredItems.value)).toEqual([id]);
      expect(neededItems.groupedItems.value[0]?.currentCount).toBe(savedCount);
    }
  );
  it('treats checked handovers as owned when filtering Completed', async () => {
    const handover = {
      ...createTaskObjective('obj-1', 'task-1', createItem('item-bolts', 'Bolts'), 5),
      type: 'giveItem',
    };
    const { neededItems } = await setup({
      metadataStore: { neededItemTaskObjectives: [handover], neededItemHideoutModules: [] },
      progressStore: { objectiveCompletions: { 'obj-1': { self: true } } },
      preferencesStore: { getNeededTypeView: 'completed', getNeededItemsHideOwned: true },
    });
    expect(neededItems.filteredItems.value).toEqual([]);
  });
  it('retains teammate needs without adding checked handovers to personal item totals', async () => {
    const bolts = createItem('item-bolts', 'Bolts');
    const handover = { ...createTaskObjective('obj-1', 'task-1', bolts, 5), type: 'giveItem' };
    const pending = { ...handover, id: 'obj-2' };
    const options = {
      metadataStore: {
        neededItemTaskObjectives: [handover, pending],
        neededItemHideoutModules: [],
      },
      progressStore: {
        objectiveCompletions: { 'obj-1': { self: true, 'team-1': false } },
        teamStores: { 'team-1': {} },
      },
      preferencesStore: { getNeededItemsHideOwned: true },
    };
    const { neededItems } = await setup(options);
    expect(neededIds(neededItems.filteredItems.value)).toEqual(
      expect.arrayContaining(['obj-1', 'obj-2'])
    );
    expect(neededItems.groupedItems.value[0]).toMatchObject({ total: 5, currentCount: 1 });
    expect(neededIds(neededItems.objectivesByItemId.value.get(bolts.id)!.taskObjectives)).toEqual([
      'obj-2',
    ]);
    const { neededItems: teamHidden } = await setup({
      ...options,
      preferencesStore: { ...options.preferencesStore, itemsTeamAllHidden: true },
    });
    expect(neededIds(teamHidden.filteredItems.value)).toEqual(['obj-2']);
  });
  describe('allItems', () => {
    it('combines task objectives and hideout modules', async () => {
      const { neededItems } = await setup();
      expect(neededItems.allItems.value.length).toBe(6);
    });
    it('excludes currency requirements from needed inventory items', async () => {
      const currency = createItem('5449016a4bdc2d6f028b456f', 'Roubles');
      const currencyRequirement = createHideoutModule(
        'currency-roubles',
        'station-1',
        1,
        currency,
        400000
      );
      const { neededItems } = await setup({
        metadataStore: { neededItemHideoutModules: [currencyRequirement] },
      });
      expect(neededItems.allItems.value).not.toContainEqual(currencyRequirement);
    });
    it('preserves separate progress keys for objectives that need the same item', async () => {
      const sharedMod = createItem('560d657b4bdc2da74d8b4572', 'Shared weapon mod');
      const firstObjectiveId = '676529af9c90953d090882ea';
      const secondObjectiveId = '67652a2f4f75e1a9543289ed';
      const taskId = '676529af9c90953d090882e7';
      const taskObjectives: NeededItemTaskObjective[] = [
        {
          ...createTaskObjective(`${firstObjectiveId}:${sharedMod.id}`, taskId, sharedMod, 1),
          sourceObjectiveId: firstObjectiveId,
        },
        {
          ...createTaskObjective(`${secondObjectiveId}:${sharedMod.id}`, taskId, sharedMod, 1),
          sourceObjectiveId: secondObjectiveId,
        },
      ];
      const { neededItems } = await setup({
        metadataStore: { neededItemTaskObjectives: taskObjectives },
        preferencesStore: { getNeededItemsHideOwned: true },
        tarkovStore: {
          getObjectiveCount: (id: string) => (id === taskObjectives[1]?.id ? 1 : 0),
        },
      });
      const allTaskItems = neededItems.allItems.value.filter(
        (item): item is NeededItemTaskObjective => item.needType === 'taskObjective'
      );
      const filteredTaskItems = neededItems.filteredItems.value.filter(
        (item): item is NeededItemTaskObjective => item.needType === 'taskObjective'
      );
      expect(allTaskItems).toEqual(taskObjectives);
      expect(filteredTaskItems).toEqual([taskObjectives[0]]);
    });
    it('excludes task objectives for invalid tasks', async () => {
      const { neededItems } = await setup({
        progressStore: {
          invalidTasks: {
            'task-1': { self: true },
            'task-2': { self: false },
            'task-kappa': { self: false },
          },
        },
      });
      const taskIds = neededItems.allItems.value
        .filter((item) => item.needType === 'taskObjective')
        .map((item) => (item as NeededItemTaskObjective).taskId);
      expect(taskIds).not.toContain('task-1');
      expect(taskIds).toContain('task-kappa');
    });
    it('excludes incomplete hidden task objectives but keeps completed ones', async () => {
      const { neededItems } = await setup({
        preferencesStore: { getHiddenTaskIds: ['task-1', 'task-2'] },
      });
      const taskIds = neededItems.allItems.value
        .filter((item) => item.needType === 'taskObjective')
        .map((item) => (item as NeededItemTaskObjective).taskId);
      expect(taskIds).not.toContain('task-1');
      expect(taskIds).toContain('task-2');
      expect(taskIds).toContain('task-kappa');
      expect(neededItems.allItems.value.some((item) => item.needType === 'hideoutModule')).toBe(
        true
      );
    });
    it('excludes hidden failed task objectives even though failed tasks carry completion', async () => {
      const { neededItems } = await setup({
        preferencesStore: { getHiddenTaskIds: ['task-2'] },
        progressStore: { tasksFailed: { 'task-2': { self: true } } },
      });
      const taskIds = neededItems.allItems.value
        .filter((item) => item.needType === 'taskObjective')
        .map((item) => (item as NeededItemTaskObjective).taskId);
      expect(taskIds).not.toContain('task-2');
      expect(taskIds).toContain('task-1');
    });
    it("keeps teammates' needs for a task the user hid", async () => {
      const { neededItems } = await setup({
        includeTeamItems: true,
        preferencesStore: { getHiddenTaskIds: ['task-team'] },
      });
      const teamNeeds = neededItems.allItems.value.filter(
        (item) => item.needType === 'taskObjective' && item.teamId === 'team-1'
      );
      expect(teamNeeds).toHaveLength(1);
    });
    it('keeps a hidden task objective while a teammate still needs it', async () => {
      const teamProgress = {
        preferencesStore: { getHiddenTaskIds: ['task-1'] },
        progressStore: {
          objectiveCompletions: { 'obj-1': { self: false, 'team-1': false } },
          teamStores: { 'team-1': {} },
        },
      };
      const taskObjectiveIds = (items: { needType: string; id: string }[]) =>
        items.filter((item) => item.needType === 'taskObjective').map((item) => item.id);
      const { neededItems } = await setup(teamProgress);
      expect(taskObjectiveIds(neededItems.allItems.value)).toContain('obj-1');
      expect(taskObjectiveIds(neededItems.allItems.value)).not.toContain('obj-2');
      const { neededItems: teamHidden } = await setup({
        ...teamProgress,
        preferencesStore: { ...teamProgress.preferencesStore, itemsTeamAllHidden: true },
      });
      expect(taskObjectiveIds(teamHidden.allItems.value)).not.toContain('obj-1');
      const { neededItems: teammateDone } = await setup({
        ...teamProgress,
        progressStore: {
          ...teamProgress.progressStore,
          objectiveCompletions: { 'obj-1': { self: false, 'team-1': true } },
        },
      });
      expect(taskObjectiveIds(teammateDone.allItems.value)).not.toContain('obj-1');
    });
    it("keeps a teammate-only objective out of the user's counts and Smart Fill targets", async () => {
      const teamProgress = {
        preferencesStore: { getHiddenTaskIds: ['task-1'] },
        progressStore: {
          objectiveCompletions: { 'obj-1': { self: false, 'team-1': false } },
          teamStores: { 'team-1': {} },
        },
      };
      const { neededItems } = await setup(teamProgress);
      const { neededItems: dropped } = await setup({
        ...teamProgress,
        progressStore: { ...teamProgress.progressStore, teamStores: {} },
      });
      const findNeed = (items: (NeededItemTaskObjective | NeededItemHideoutModule)[], id: string) =>
        items.find((item) => item.needType === 'taskObjective' && item.id === id) as
          NeededItemTaskObjective | undefined;
      expect(findNeed(neededItems.allItems.value, 'obj-1')?.hiddenForSelf).toBe(true);
      expect(findNeed(neededItems.allItems.value, 'obj-3')?.hiddenForSelf).toBeUndefined();
      expect(findNeed(neededItems.filteredItems.value, 'obj-1')).toBeDefined();
      expect(findNeed(dropped.allItems.value, 'obj-1')).toBeUndefined();
      expect(neededItems.filterTabsWithCounts.value).toEqual(dropped.filterTabsWithCounts.value);
      expect(neededItems.groupedItems.value).toEqual(dropped.groupedItems.value);
      expect(neededItems.groupedNeedCount.value).toBe(dropped.groupedNeedCount.value);
      expect(neededItems.groupedNeedCount.value).toBeLessThan(
        neededItems.filteredItems.value.length
      );
      const boltObjectives = neededItems.objectivesByItemId.value.get('item-bolts');
      expect(boltObjectives?.taskObjectives.map((need) => need.id)).not.toContain('obj-1');
    });
    it("keeps a teammate-only objective under Hide owned when the user's own count is met", async () => {
      const ownsObj1 = {
        preferencesStore: { getNeededItemsHideOwned: true },
        progressStore: {
          objectiveCompletions: { 'obj-1': { self: false, 'team-1': false } },
          teamStores: { 'team-1': {} },
        },
        tarkovStore: { getObjectiveCount: (id: string) => (id === 'obj-1' ? 5 : 0) },
      };
      const hasObj1 = (items: (NeededItemTaskObjective | NeededItemHideoutModule)[]) =>
        items.some((item) => item.needType === 'taskObjective' && item.id === 'obj-1');
      const { neededItems: visibleTask } = await setup(ownsObj1);
      expect(hasObj1(visibleTask.filteredItems.value)).toBe(false);
      const { neededItems: hiddenTask } = await setup({
        ...ownsObj1,
        preferencesStore: { ...ownsObj1.preferencesStore, getHiddenTaskIds: ['task-1'] },
      });
      expect(hasObj1(hiddenTask.filteredItems.value)).toBe(true);
    });
    it('includes all items regardless of completion status', async () => {
      const { neededItems } = await setup();
      const taskIds = neededItems.allItems.value
        .filter((item) => item.needType === 'taskObjective')
        .map((item) => (item as NeededItemTaskObjective).taskId);
      expect(taskIds).toContain('task-2');
    });
  });
  describe('filterTabsWithCounts', () => {
    it('calculates counts for each tab', async () => {
      const { neededItems } = await setup();
      const tabs = neededItems.filterTabsWithCounts.value;
      expect(tabs).toHaveLength(4);
      expect(tabs.find((t) => t.value === 'all')?.count).toBeGreaterThan(0);
      expect(tabs.find((t) => t.value === 'tasks')?.count).toBeGreaterThan(0);
      expect(tabs.find((t) => t.value === 'hideout')?.count).toBeGreaterThan(0);
    });
  });
  describe('filteredItems', () => {
    it('filters by completion status (completed tab)', async () => {
      const { neededItems } = await setup({
        preferencesStore: { getNeededTypeView: 'completed' },
      });
      // task-2 (obj-3) is the only completed parent; no hideout module is completed.
      expect(neededIds(neededItems.filteredItems.value)).toEqual(['obj-3']);
    });
    it('filters by tasks only', async () => {
      const { neededItems } = await setup({
        preferencesStore: { getNeededTypeView: 'tasks' },
      });
      expect(neededIds(neededItems.filteredItems.value)).toEqual(['obj-1', 'obj-2', 'obj-4']);
    });
    it('filters by hideout only', async () => {
      const { neededItems } = await setup({
        preferencesStore: { getNeededTypeView: 'hideout' },
      });
      expect(neededIds(neededItems.filteredItems.value)).toEqual(['hideout-1', 'hideout-2']);
    });
    it('filters by FIR status', async () => {
      const { neededItems } = await setup({
        preferencesStore: { getNeededItemsFirFilter: 'fir' },
      });
      expect(neededIds(neededItems.filteredItems.value)).toEqual(['obj-1', 'obj-4', 'hideout-2']);
    });
    it('filters by non-FIR status', async () => {
      const { neededItems } = await setup({
        preferencesStore: { getNeededItemsFirFilter: 'non-fir' },
      });
      expect(neededIds(neededItems.filteredItems.value)).toEqual(['obj-2', 'hideout-1']);
    });
    it('filters by kappa-required tasks', async () => {
      const { neededItems } = await setup({
        preferencesStore: { getNeededItemsKappaOnly: true },
      });
      // Hideout needs are not task-gated, so only non-kappa task objectives drop out.
      expect(neededIds(neededItems.filteredItems.value)).toEqual([
        'hideout-1',
        'obj-4',
        'hideout-2',
      ]);
    });
    it('filters out task objectives hidden by prestige mapping', async () => {
      const { neededItems } = await setup({
        metadataStore: { prestigeTaskMap: new Map([['task-1', 1]]) },
        tarkovStore: { getPrestigeLevel: () => 0 },
      });
      const filtered = neededItems.filteredItems.value;
      const taskObjectives = filtered.filter((item) => item.needType === 'taskObjective');
      expect(
        taskObjectives.some((item) => (item as NeededItemTaskObjective).taskId === 'task-1')
      ).toBe(false);
      expect(
        taskObjectives.some((item) => (item as NeededItemTaskObjective).taskId === 'task-kappa')
      ).toBe(true);
    });
    it('filters out non-special task objectives when task settings disable them', async () => {
      const { neededItems } = await setup({
        preferencesStore: {
          getHideNonKappaTasks: false,
          getShowLightkeeperTasks: false,
          getShowNonSpecialTasks: false,
        },
      });
      // Only task-kappa is a special (kappa) task; hideout needs are not task-type gated.
      expect(neededIds(neededItems.filteredItems.value)).toEqual([
        'hideout-1',
        'obj-4',
        'hideout-2',
      ]);
    });
    it('filters by search term', async () => {
      const { neededItems, search } = await setup();
      search.value = 'bolts';
      // obj-3 also needs Bolts but belongs to the completed task-2.
      expect(neededIds(neededItems.filteredItems.value)).toEqual(['obj-1', 'hideout-1']);
    });
    it('hides owned items when enabled', async () => {
      const { neededItems } = await setup({
        preferencesStore: { getNeededItemsHideOwned: true },
      });
      // obj-4 is the only need whose current count (4) meets its required count (4).
      expect(neededIds(neededItems.filteredItems.value)).toEqual([
        'obj-1',
        'obj-2',
        'hideout-1',
        'hideout-2',
      ]);
    });
    it('filters out team-owned items when hideTeamItems is enabled', async () => {
      const { neededItems } = await setup({
        preferencesStore: { itemsTeamAllHidden: true },
        includeTeamItems: true,
      });
      const filtered = neededItems.filteredItems.value;
      const hasTeamItem = filtered.some(
        (item) => item.needType === 'taskObjective' && item.teamId === 'team-1'
      );
      expect(hasTeamItem).toBe(false);
    });
  });
  describe('groupedItems', () => {
    it('groups items by itemId', async () => {
      const { neededItems } = await setup({
        preferencesStore: { getNeededItemsGroupByItem: true },
      });
      const grouped = neededItems.groupedItems.value;
      const boltsGroup = grouped.find((g) => g.item.name === 'Bolts');
      expect(boltsGroup).toBeDefined();
      expect(boltsGroup?.total).toBeGreaterThan(0);
    });
    it('aggregates counts correctly', async () => {
      const { neededItems } = await setup({
        preferencesStore: { getNeededItemsGroupByItem: true },
      });
      const grouped = neededItems.groupedItems.value;
      const boltsGroup = grouped.find((g) => g.item.name === 'Bolts');
      expect(boltsGroup?.taskFir).toBe(5);
      expect(boltsGroup?.taskNonFir).toBe(0);
      expect(boltsGroup?.hideoutNonFir).toBe(10);
    });
    it('tracks current progress', async () => {
      const { neededItems } = await setup({
        preferencesStore: { getNeededItemsGroupByItem: true },
      });
      const grouped = neededItems.groupedItems.value;
      const boltsGroup = grouped.find((g) => g.item.name === 'Bolts');
      expect(boltsGroup?.taskFirCurrent).toBe(2);
      expect(boltsGroup?.hideoutNonFirCurrent).toBe(5);
    });
  });
  describe('displayItems', () => {
    it('returns filteredItems when groupByItem is false', async () => {
      const { neededItems } = await setup({
        preferencesStore: { getNeededItemsGroupByItem: false },
      });
      expect(neededItems.displayItems.value).toEqual(neededItems.filteredItems.value);
    });
    it('returns groupedItems when groupByItem is true', async () => {
      const { neededItems } = await setup({
        preferencesStore: { getNeededItemsGroupByItem: true },
      });
      expect(neededItems.displayItems.value).toEqual(neededItems.groupedItems.value);
    });
  });
  describe('objectivesByItemId', () => {
    it('maps items to their objectives', async () => {
      const { neededItems } = await setup();
      const map = neededItems.objectivesByItemId.value;
      const boltsEntry = map.get('item-bolts');
      expect(boltsEntry).toBeDefined();
      expect(boltsEntry?.taskObjectives.length).toBeGreaterThan(0);
      expect(boltsEntry?.hideoutModules.length).toBeGreaterThan(0);
    });
    it('keeps owned objectives in Smart Fill targets when hide-owned is enabled', async () => {
      const item = createItem('item-shared', 'Shared Item');
      const objectives = [
        createTaskObjective('obj-owned', 'task-1', item, 1),
        createTaskObjective('obj-needed', 'task-1', item, 0),
      ];
      const { neededItems } = await setup({
        metadataStore: { neededItemTaskObjectives: objectives, neededItemHideoutModules: [] },
        preferencesStore: { getNeededItemsHideOwned: true },
        tarkovStore: { getObjectiveCount: (id: string) => (id === 'obj-owned' ? 1 : 0) },
      });
      expect(neededItems.filteredItems.value.map((item) => item.id)).toEqual(['obj-needed']);
      expect(
        neededItems.objectivesByItemId.value
          .get('item-shared')
          ?.taskObjectives.map((item) => item.id)
      ).toEqual(['obj-owned', 'obj-needed']);
    });
    it('preserves pooled Smart Fill targets when an owned direct need is hidden during search', async () => {
      const augmentin = createItem('item-augmentin', 'Augmentin');
      const direct = createTaskObjective('obj-owned-direct', 'task-1', augmentin, 1);
      const primary = createItem('item-cms', 'CMS Kit');
      const pooled: NeededItemTaskObjective = {
        ...createTaskObjective('obj-pool-search', 'task-1', primary, 5, true),
        acceptedItems: [primary, augmentin],
      };
      const { neededItems, search } = await setup({
        metadataStore: { neededItemTaskObjectives: [direct, pooled] },
        preferencesStore: { getNeededItemsHideOwned: true },
        tarkovStore: { getObjectiveCount: (id: string) => (id === direct.id ? 1 : 0) },
      });
      search.value = 'augmentin';
      expect(neededItems.filteredItems.value.map((need) => need.id)).toEqual([pooled.id]);
      expect(neededItems.groupedItems.value.map((group) => group.item.id)).toContain(augmentin.id);
      expect(
        neededItems.objectivesByItemId.value
          .get(augmentin.id)
          ?.taskObjectives.map((objective) => objective.id)
      ).toEqual([direct.id, pooled.id]);
    });
    it('keeps hidden team objectives out of Smart Fill targets', async () => {
      const { neededItems } = await setup({
        includeTeamItems: true,
        preferencesStore: { itemsTeamAllHidden: true },
      });
      const taskObjectiveIds = Array.from(neededItems.objectivesByItemId.value.values()).flatMap(
        ({ taskObjectives }) => taskObjectives.map((item) => item.id)
      );
      expect(taskObjectiveIds).not.toContain('obj-team');
    });
  });
  describe('sorting', () => {
    it('sorts by priority in descending order', async () => {
      const { neededItems } = await setup({
        preferencesStore: { getNeededItemsSortBy: 'priority', getNeededItemsSortDirection: 'desc' },
      });
      // Active tasks (obj-1, obj-2) > buildable station-1 level 1 > available task-kappa >
      // station-2 level 2, which is not the next level. Ties keep fixture order.
      expect(neededIds(neededItems.filteredItems.value)).toEqual([
        'obj-1',
        'obj-2',
        'hideout-1',
        'obj-4',
        'hideout-2',
      ]);
    });
    describe('hideout priority', () => {
      const lockedByStation = () => {
        const module = createHideoutModule(
          'hideout-locked',
          'station-1',
          1,
          createItem('item-cpu', 'CPU'),
          1
        );
        module.hideoutModule.stationLevelRequirements = [
          { id: 'req-1', station: { id: 'station-2', name: 'Intelligence Center' }, level: 1 },
        ];
        return module;
      };
      const buildable = () =>
        createHideoutModule('hideout-ready', 'station-2', 1, createItem('item-bolts', 'Bolts'), 1);
      const sortedHideoutIds = async (
        modules: NeededItemHideoutModule[],
        preferences: Partial<ReturnType<typeof createPreferencesStore>> = {}
      ) => {
        const { neededItems } = await setup({
          metadataStore: { neededItemTaskObjectives: [], neededItemHideoutModules: modules },
          preferencesStore: {
            getNeededItemsSortBy: 'priority',
            getNeededItemsSortDirection: 'desc',
            ...preferences,
          },
        });
        return neededItems.filteredItems.value.map((item) => item.id);
      };
      it('ranks buildable stations before stations with unmet prerequisites', async () => {
        const ids = await sortedHideoutIds([lockedByStation(), buildable()]);
        expect(ids).toEqual(['hideout-ready', 'hideout-locked']);
      });
      it('ranks the next station level before later levels', async () => {
        const later = createHideoutModule(
          'hideout-later',
          'station-1',
          3,
          createItem('item-cpu', 'CPU'),
          1
        );
        const ids = await sortedHideoutIds([later, buildable()]);
        expect(ids).toEqual(['hideout-ready', 'hideout-later']);
      });
      it('ignores station prerequisites the user has chosen not to enforce', async () => {
        const ids = await sortedHideoutIds([lockedByStation(), buildable()], {
          getHideoutRequireStationLevels: false,
        });
        expect(ids).toEqual(['hideout-locked', 'hideout-ready']);
      });
    });
    it('sorts by name in ascending order', async () => {
      const { neededItems } = await setup({
        preferencesStore: { getNeededItemsSortBy: 'name', getNeededItemsSortDirection: 'asc' },
      });
      const filtered = neededItems.filteredItems.value;
      expect(filtered.map((item) => item.item.name)).toEqual([
        'Bolts',
        'Bolts',
        'CPU',
        'Screws',
        'Wires',
      ]);
      expect(neededIds(filtered)).toEqual(['obj-1', 'hideout-1', 'hideout-2', 'obj-2', 'obj-4']);
    });
    it('sorts by count in descending order', async () => {
      const { neededItems } = await setup({
        preferencesStore: { getNeededItemsSortBy: 'count', getNeededItemsSortDirection: 'desc' },
      });
      const filtered = neededItems.filteredItems.value;
      expect(filtered.map((item) => item.count)).toEqual([10, 5, 4, 3, 1]);
      expect(neededIds(filtered)).toEqual(['hideout-1', 'obj-1', 'obj-4', 'obj-2', 'hideout-2']);
    });
  });
  describe('pooled accepted item objectives', () => {
    const createPooledObjective = (): NeededItemTaskObjective => {
      const primary = createItem('item-cms', 'CMS Kit');
      const augmentin = createItem('item-augmentin', 'Augmentin');
      const analgin = createItem('item-analgin', 'Analgin');
      return {
        id: 'obj-pool',
        needType: 'taskObjective',
        taskId: 'task-1',
        type: 'giveItem',
        item: primary,
        count: 5,
        foundInRaid: true,
        acceptedItems: [primary, augmentin, analgin],
      };
    };
    it('matches pooled objectives by any accepted item name', async () => {
      const { neededItems, search } = await setup({
        metadataStore: { neededItemTaskObjectives: [createPooledObjective()] },
      });
      search.value = 'augmentin';
      const ids = neededItems.filteredItems.value.map((item) => item.id);
      expect(ids).toContain('obj-pool');
      expect(ids).not.toContain('hideout-1');
    });
    it('matches pooled objectives by accepted item short name', async () => {
      const { neededItems, search } = await setup({
        metadataStore: { neededItemTaskObjectives: [createPooledObjective()] },
      });
      search.value = 'anal';
      const ids = neededItems.filteredItems.value.map((item) => item.id);
      expect(ids).toContain('obj-pool');
    });
    it('excludes pooled objectives when no accepted item matches', async () => {
      const { neededItems, search } = await setup({
        metadataStore: { neededItemTaskObjectives: [createPooledObjective()] },
      });
      search.value = 'wrench';
      const ids = neededItems.filteredItems.value.map((item) => item.id);
      expect(ids).not.toContain('obj-pool');
    });
    it('groups pooled objectives under the matched accepted item while searching', async () => {
      const { neededItems, search } = await setup({
        metadataStore: { neededItemTaskObjectives: [createPooledObjective()] },
      });
      search.value = 'augmentin';
      const groupIds = neededItems.groupedItems.value.map((group) => group.item.id);
      expect(groupIds).toContain('item-augmentin');
      expect(groupIds).not.toContain('item-cms');
      const registered = neededItems.objectivesByItemId.value.get('item-augmentin');
      expect(registered?.taskObjectives.map((objective) => objective.id)).toEqual(['obj-pool']);
    });
    it('groups pooled objectives under an accepted item matched only by short name', async () => {
      const primary = createItem('item-cms', 'CMS Kit');
      const shortNameOnly = { ...createItem('item-analgin', 'Analgin Tablets'), shortName: 'AT-3' };
      const pooled: NeededItemTaskObjective = {
        ...createPooledObjective(),
        item: primary,
        acceptedItems: [primary, shortNameOnly],
      };
      const { neededItems, search } = await setup({
        metadataStore: { neededItemTaskObjectives: [pooled] },
      });
      search.value = 'at-3';
      const groupIds = neededItems.groupedItems.value.map((group) => group.item.id);
      expect(groupIds).toContain('item-analgin');
      expect(groupIds).not.toContain('item-cms');
    });
    it('keeps searched item totals equal to its direct needs when pools also accept it', async () => {
      // #882: searching LEDX inflated its combined total with every pooled
      // "any of these" objective that also accepts LEDX.
      const augmentin = createItem('item-augmentin', 'Augmentin');
      const direct = createTaskObjective('obj-direct', 'task-1', augmentin, 2, true);
      const secondPool: NeededItemTaskObjective = {
        ...createPooledObjective(),
        id: 'obj-pool-2',
        count: 75,
      };
      const { neededItems, search } = await setup({
        metadataStore: {
          neededItemTaskObjectives: [direct, createPooledObjective(), secondPool],
        },
      });
      search.value = 'augmentin';
      const group = neededItems.groupedItems.value.find((g) => g.item.id === 'item-augmentin');
      expect(group?.total).toBe(2);
      const registered = neededItems.objectivesByItemId.value.get('item-augmentin');
      expect(registered?.taskObjectives.map((objective) => objective.id)).toEqual(['obj-direct']);
    });
    it('keeps the primary item as the group key when no accepted item matches', async () => {
      const { neededItems, search } = await setup({
        metadataStore: { neededItemTaskObjectives: [createPooledObjective()] },
      });
      // Searching the task name includes the objective without matching any of
      // its accepted items, exercising the primary-item group fallback.
      search.value = 'task one';
      const groupIds = neededItems.groupedItems.value.map((group) => group.item.id);
      expect(groupIds).toContain('item-cms');
      const registered = neededItems.objectivesByItemId.value.get('item-cms');
      expect(registered?.taskObjectives.map((objective) => objective.id)).toEqual(['obj-pool']);
    });
  });
  describe('loading state', () => {
    it('keeps screenshot import disabled until hideout requirements are available', async () => {
      const { metadataStore, neededItems } = await setup();
      const stations = metadataStore.hideoutStations;
      metadataStore.hideoutStations = [];
      expect(neededItems.itemsReady.value).toBe(true);
      expect(neededItems.stashImportReady.value).toBe(false);
      metadataStore.hideoutStations = stations;
      expect(neededItems.stashImportReady.value).toBe(true);
    });
    it('reports items ready when loaded', async () => {
      const { neededItems } = await setup();
      expect(neededItems.itemsReady.value).toBe(true);
    });
    it('keeps items ready during background loading when items are already present', async () => {
      const { metadataStore, neededItems } = await setup();
      metadataStore.itemsLoading = true;
      expect(neededItems.itemsReady.value).toBe(true);
      expect(neededItems.itemsError.value).toBeNull();
    });
    it('reports no error when items load successfully', async () => {
      const { neededItems } = await setup();
      expect(neededItems.itemsError.value).toBeNull();
    });
    it('reports items not ready while loading initial data', async () => {
      const { metadataStore, neededItems } = await setup();
      metadataStore.items = [];
      metadataStore.itemsLoading = true;
      expect(neededItems.itemsReady.value).toBe(false);
      expect(neededItems.itemsError.value).toBeNull();
    });
    it('exposes loading errors', async () => {
      const { metadataStore, neededItems } = await setup();
      const error = new Error('Items failed to load');
      metadataStore.itemsError = error;
      expect(neededItems.itemsError.value).toBe(error);
      expect(neededItems.itemsReady.value).toBe(false);
    });
    it('transitions through loading, success, and error states', async () => {
      const { metadataStore, neededItems } = await setup();
      metadataStore.items = [];
      metadataStore.itemsLoading = true;
      expect(neededItems.itemsReady.value).toBe(false);
      expect(neededItems.itemsError.value).toBeNull();
      metadataStore.items = [createItem('item-bolts', 'Bolts')];
      metadataStore.itemsLoading = false;
      expect(neededItems.itemsReady.value).toBe(true);
      expect(neededItems.itemsError.value).toBeNull();
      metadataStore.itemsError = new Error('Subsequent fetch failed');
      expect(neededItems.itemsError.value).not.toBeNull();
      expect(neededItems.itemsReady.value).toBe(false);
    });
  });
  describe('allItems collection rules', () => {
    const tasks = [
      { id: 'task-1', name: 'Task One', factionName: 'Any' },
      { id: 'task-no-faction', name: 'Unrestricted Task', factionName: '' },
      { id: 'task-bear', name: 'Bear Task', factionName: 'BEAR' },
      { id: 'task-usec', name: 'Usec Task', factionName: 'USEC' },
      { id: 'task-excluded', name: 'Edition Task', factionName: 'Any' },
      { id: 'task-prestige', name: 'Prestige Task', factionName: 'Any' },
    ];
    const metadataWith = (
      neededItemTaskObjectives: NeededItemTaskObjective[],
      neededItemHideoutModules: NeededItemHideoutModule[] = []
    ) => ({
      tasks,
      neededItemTaskObjectives,
      neededItemHideoutModules,
      getTaskById: (taskId: string) => tasks.find((task) => task.id === taskId),
    });
    it('sums repeated keys in first-seen order and normalizes missing counts', async () => {
      const bolts = createItem('item-bolts', 'Bolts');
      const screws = createItem('item-screws', 'Screws');
      const wires = createItem('item-wires', 'Wires');
      const { neededItems } = await setup({
        metadataStore: metadataWith(
          [
            createTaskObjective('obj-1', 'task-1', bolts, 2),
            createTaskObjective('obj-2', 'task-1', screws, 3),
            createTaskObjective('obj-1', 'task-1', bolts, 4),
          ],
          [
            createHideoutModule('hideout-1', 'station-1', 1, bolts, 10),
            createHideoutModule('hideout-2', 'station-2', 2, screws, 1),
            createHideoutModule('hideout-1b', 'station-1', 1, bolts, 5),
            { ...createHideoutModule('hideout-3', 'station-3', 1, wires, 0), count: undefined },
          ] as NeededItemHideoutModule[]
        ),
      });
      expect(neededItems.allItems.value.map(({ id, count }) => ({ id, count }))).toEqual([
        { id: 'obj-1', count: 6 },
        { id: 'obj-2', count: 3 },
        { id: 'hideout-1', count: 15 },
        { id: 'hideout-2', count: 1 },
        { id: 'hideout-3', count: 0 },
      ]);
      expect(neededItems.allItems.value.some((need) => 'hiddenForSelf' in need)).toBe(false);
    });
    it('skips needs without an item and warns once per need', async () => {
      const { neededItems } = await setup({
        metadataStore: metadataWith(
          [
            {
              ...createTaskObjective('obj-empty', 'task-1', createItem('', ''), 1),
              item: undefined,
            } as unknown as NeededItemTaskObjective,
          ],
          [{ ...createHideoutModule('hideout-empty', 'station-1', 1, createItem('', ''), 1) }]
        ),
      });
      const { logger } = await import('@/utils/logger');
      const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
      try {
        expect(neededItems.allItems.value).toEqual([]);
        expect(warn).toHaveBeenCalledTimes(2);
        expect(warn).toHaveBeenCalledWith(
          '[NeededItems] Skipping objective without item/markerItem:',
          expect.objectContaining({ id: 'obj-empty' })
        );
        expect(warn).toHaveBeenCalledWith(
          '[NeededItems] Skipping hideout requirement without item:',
          expect.objectContaining({ id: 'hideout-empty' })
        );
      } finally {
        warn.mockRestore();
      }
    });
    it('resolves the faction and validity of each need from its team', async () => {
      const item = createItem('item-bolts', 'Bolts');
      const { neededItems } = await setup({
        metadataStore: metadataWith([
          createTaskObjective('self-bear', 'task-bear', item, 1),
          createTaskObjective('self-usec', 'task-usec', item, 1),
          { ...createTaskObjective('team-id-usec', 'task-usec', item, 1), teamId: 'team-1' },
          { ...createTaskObjective('team-string-usec', 'task-usec', item, 1), team: 'team-1' },
          {
            ...createTaskObjective('team-object-usec', 'task-usec', item, 1),
            team: { id: 'team-1' },
          },
          { ...createTaskObjective('empty-team-usec', 'task-usec', item, 1), team: '' },
          { ...createTaskObjective('unknown-team-usec', 'task-usec', item, 1), teamId: 'team-2' },
          { ...createTaskObjective('invalid-team', 'task-1', item, 1), teamId: 'team-2' },
          createTaskObjective('self-any', 'task-1', item, 1),
          createTaskObjective('self-no-faction', 'task-no-faction', item, 1),
        ] as NeededItemTaskObjective[]),
        progressStore: {
          playerFaction: { self: 'USEC', 'team-1': 'BEAR' } as { self: string },
          invalidTasks: { 'task-1': { 'team-2': true } } as unknown as ReturnType<
            typeof createProgressStore
          >['invalidTasks'],
        },
      });
      expect(neededIds(neededItems.allItems.value)).toEqual([
        'self-usec',
        'empty-team-usec',
        'unknown-team-usec',
        'self-any',
        'self-no-faction',
      ]);
    });
    it('drops edition-excluded and other-prestige tasks', async () => {
      const item = createItem('item-bolts', 'Bolts');
      const { neededItems } = await setup({
        metadataStore: {
          ...metadataWith([
            createTaskObjective('excluded', 'task-excluded', item, 1),
            createTaskObjective('prestige', 'task-prestige', item, 1),
            createTaskObjective('kept', 'task-1', item, 1),
          ]),
          getExcludedTaskIdsForEdition: () => new Set(['task-excluded']),
          prestigeTaskMap: new Map([
            ['task-prestige', 1],
            ['task-1', 0],
          ]),
        },
      });
      expect(neededIds(neededItems.allItems.value)).toEqual(['kept']);
    });
    it.each([
      [{}, true],
      [{ getShowNonSpecialTasks: false }, false],
      [
        {
          getHideNonKappaTasks: true,
          getShowLightkeeperTasks: false,
          getShowNonSpecialTasks: false,
        },
        true,
      ],
    ])('keeps objectives of unknown tasks for type settings %o: %s', async (prefs, kept) => {
      const { neededItems } = await setup({
        metadataStore: metadataWith([
          createTaskObjective('unknown', 'task-unknown', createItem('item-bolts', 'Bolts'), 1),
        ]),
        preferencesStore: prefs,
      });
      expect(neededIds(neededItems.allItems.value)).toEqual(kept ? ['unknown'] : []);
    });
  });
  describe('groupedItems buckets', () => {
    it('splits task and hideout needs into capped FIR and non-FIR totals', async () => {
      const item = { ...createItem('item-x', 'Item X'), backgroundColor: 'violet' };
      const other = createItem('item-y', 'Item Y');
      const { neededItems } = await setup({
        metadataStore: {
          neededItemTaskObjectives: [
            createTaskObjective('task-fir', 'task-1', item, 3, true),
            createTaskObjective('task-non-fir', 'task-1', item, 2, false),
            createTaskObjective('task-other', 'task-1', other, 1, false),
          ],
          neededItemHideoutModules: [
            createHideoutModule('hideout-fir', 'station-1', 1, item, 4, true),
            createHideoutModule('hideout-non-fir', 'station-2', 2, item, 6, false),
          ],
        },
        tarkovStore: {
          getObjectiveCount: (id: string) => ({ 'task-fir': 1, 'task-non-fir': 5 })[id] ?? 0,
          getHideoutPartCount: (id: string) =>
            ({ 'hideout-fir': 1, 'hideout-non-fir': 10 })[id] ?? 0,
        },
      });
      const grouped = neededItems.groupedItems.value;
      expect(grouped).toHaveLength(2);
      expect(grouped.find((group) => group.item.id === 'item-x')).toEqual({
        item: {
          id: 'item-x',
          name: 'Item X',
          iconLink: item.iconLink,
          image512pxLink: item.image512pxLink,
          backgroundColor: 'violet',
          wikiLink: item.wikiLink,
          link: item.link,
        },
        taskFir: 3,
        taskFirCurrent: 1,
        taskNonFir: 2,
        taskNonFirCurrent: 2,
        hideoutFir: 4,
        hideoutFirCurrent: 1,
        hideoutNonFir: 6,
        hideoutNonFirCurrent: 6,
        total: 15,
        currentCount: 10,
      });
      expect(neededItems.groupedNeedCount.value).toBe(5);
    });
  });
});
describe('useNeededItems queueFullItemsLoad', () => {
  const NORMAL_LOAD = [false, { priority: 'normal', timeout: 5000, minTime: 16 }];
  const fullLoads = (metadataStore: { ensureItemsFullLoaded: ReturnType<typeof vi.fn> }) =>
    metadataStore.ensureItemsFullLoaded.mock.calls;
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it('loads the full item data after a delay once the lite items are loaded', async () => {
    const { metadataStore } = await setup({ metadataStore: { itemsFullLoaded: false } });
    vi.advanceTimersByTime(1499);
    expect(fullLoads(metadataStore)).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(fullLoads(metadataStore)).toEqual([NORMAL_LOAD]);
  });
  it('keeps a single normal-priority load queued until it runs', async () => {
    const { metadataStore, neededItems } = await setup({
      metadataStore: { itemsFullLoaded: false },
    });
    neededItems.queueFullItemsLoad();
    neededItems.queueFullItemsLoad({ delayMs: 0 });
    vi.advanceTimersByTime(1500);
    expect(fullLoads(metadataStore)).toEqual([NORMAL_LOAD]);
    neededItems.queueFullItemsLoad({ delayMs: 200, minTime: 4, timeout: 900 });
    vi.advanceTimersByTime(199);
    expect(fullLoads(metadataStore)).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(fullLoads(metadataStore)).toEqual([
      NORMAL_LOAD,
      [false, { priority: 'normal', timeout: 900, minTime: 4 }],
    ]);
  });
  it('runs a high-priority load at once and drops the pending normal load', async () => {
    const { metadataStore, neededItems } = await setup({
      metadataStore: { itemsFullLoaded: false },
    });
    neededItems.queueFullItemsLoad({ priority: 'high', timeout: 800, minTime: 8, delayMs: 5000 });
    expect(fullLoads(metadataStore)).toEqual([
      [false, { priority: 'high', timeout: 800, minTime: 8 }],
    ]);
    neededItems.queueFullItemsLoad({ priority: 'high' });
    expect(fullLoads(metadataStore)).toHaveLength(2);
    neededItems.queueFullItemsLoad();
    vi.advanceTimersByTime(5000);
    expect(fullLoads(metadataStore)).toEqual([
      [false, { priority: 'high', timeout: 800, minTime: 8 }],
      [false, { priority: 'high', timeout: 5000, minTime: 16 }],
    ]);
  });
  it('runs a normal-priority load at once without a delay', async () => {
    const { metadataStore, neededItems } = await setup({
      metadataStore: { itemsFullLoaded: false, items: [] },
    });
    neededItems.queueFullItemsLoad({ delayMs: 0 });
    expect(fullLoads(metadataStore)).toEqual([NORMAL_LOAD]);
    neededItems.queueFullItemsLoad({ delayMs: -1 });
    expect(fullLoads(metadataStore)).toEqual([NORMAL_LOAD, NORMAL_LOAD]);
  });
  it('skips loading once the full item data is loaded', async () => {
    const { metadataStore, neededItems } = await setup();
    neededItems.queueFullItemsLoad();
    neededItems.queueFullItemsLoad({ priority: 'high' });
    vi.advanceTimersByTime(5000);
    expect(fullLoads(metadataStore)).toEqual([]);
  });
  it('cancels the pending load when the component unmounts', async () => {
    const { metadataStore, neededItems } = await setup({
      metadataStore: { itemsFullLoaded: false },
    });
    mountedWrappers.pop()!.unmount();
    vi.advanceTimersByTime(5000);
    expect(fullLoads(metadataStore)).toEqual([]);
    neededItems.queueFullItemsLoad({ delayMs: 0 });
    expect(fullLoads(metadataStore)).toEqual([NORMAL_LOAD]);
  });
});
