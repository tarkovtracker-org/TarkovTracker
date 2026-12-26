import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it, vi } from 'vitest';
import { computed, nextTick, reactive, ref } from 'vue';
import { TASK_ID_REGISTRY } from '@/utils/constants';
/**
 * Creates dashboard stats mock with configurable data states
 */
const createDashboardStatsMock = (
  options: {
    completedTasks?: number;
    totalTasks?: number;
    availableTasksCount?: number;
    failedTasksCount?: number;
    completedObjectives?: number;
    totalObjectives?: number;
    completedTaskItems?: number;
    totalTaskItems?: number;
    completedHideoutItems?: number;
    totalHideoutItems?: number;
    completedKappaTasks?: number;
    totalKappaTasks?: number;
    completedLightkeeperTasks?: number;
    totalLightkeeperTasks?: number;
    traderStats?: Array<{
      id: string;
      name: string;
      normalizedName?: string;
      imageLink: string | null;
      completedTasks: number;
      totalTasks: number;
      percentage: number;
    }>;
  } = {}
) => {
  const {
    completedTasks = 5,
    totalTasks = 10,
    availableTasksCount = 2,
    failedTasksCount = 1,
    completedObjectives = 3,
    totalObjectives = 6,
    completedTaskItems = 4,
    totalTaskItems = 8,
    completedHideoutItems = 2,
    totalHideoutItems = 5,
    completedKappaTasks = 1,
    totalKappaTasks = 2,
    completedLightkeeperTasks = 0,
    totalLightkeeperTasks = 1,
    traderStats = [
      {
        id: 'trader-1',
        name: 'Trader One',
        imageLink: null,
        completedTasks: 2,
        totalTasks: 4,
        percentage: 50,
      },
    ],
  } = options;
  return () => ({
    completedTasks: computed(() => completedTasks),
    totalTasks: computed(() => totalTasks),
    availableTasksCount: computed(() => availableTasksCount),
    failedTasksCount: computed(() => failedTasksCount),
    completedObjectives: computed(() => completedObjectives),
    totalObjectives: computed(() => totalObjectives),
    completedTaskItems: computed(() => completedTaskItems),
    totalTaskItems: computed(() => totalTaskItems),
    completedHideoutItems: computed(() => completedHideoutItems),
    totalHideoutItems: computed(() => totalHideoutItems),
    completedKappaTasks: computed(() => completedKappaTasks),
    totalKappaTasks: computed(() => totalKappaTasks),
    completedLightkeeperTasks: computed(() => completedLightkeeperTasks),
    totalLightkeeperTasks: computed(() => totalLightkeeperTasks),
    traderStats: ref(traderStats),
  });
};
const setup = async (
  dashboardStatsOptions: Parameters<typeof createDashboardStatsMock>[0] = {},
  storeOverrides: {
    playerLevel?: number;
    showKappaTasks?: boolean;
    showNonSpecialTasks?: boolean;
    showLightkeeperTasks?: boolean;
    onlyTasksWithRequiredKeys?: boolean;
    traderSortMode?: 'default' | 'progress' | 'level';
    traderSortDirection?: 'asc' | 'desc';
  } = {},
  metadata: {
    hideoutStations?: unknown[];
    initializationFailed?: boolean;
    tasks?: unknown[];
    tasksCoreGameMode?: string;
    tasksRewardsHydrated?: boolean;
    storyChapters?: unknown[];
    storyChaptersGameMode?: string;
  } = {},
  tarkovOverrides: Record<string, unknown> = {}
) => {
  const {
    playerLevel = 8,
    showKappaTasks = true,
    showNonSpecialTasks = true,
    showLightkeeperTasks = true,
    onlyTasksWithRequiredKeys = false,
    traderSortMode = 'default',
    traderSortDirection = 'desc',
  } = storeOverrides;
  vi.resetModules();
  const setTraderSortMode = vi.fn();
  const setTraderSortDirection = vi.fn();
  // Exercise the hub's fallback requirement without loading the quest evaluation stores.
  vi.doMock('@/composables/useDashboardUpNext', () => ({
    useTraderNextStep: () => ref(undefined),
  }));
  vi.doMock('@/composables/useDashboardStats', () => ({
    useDashboardStats: createDashboardStatsMock(dashboardStatsOptions),
  }));
  vi.doMock('@/stores/useTarkov', () => ({
    useTarkovStore: () => ({
      playerLevel: vi.fn(() => playerLevel),
      getTraderLevel: vi.fn(() => 1),
      getTraderReputation: vi.fn(() => 0),
      setTraderLevel: vi.fn(),
      setTraderReputation: vi.fn(),
      isTaskComplete: vi.fn(() => false),
      getCurrentGameMode: vi.fn(() => 'pvp'),
      getCurrentProgressData: vi.fn(() => undefined),
      isStoryObjectiveComplete: vi.fn(() => false),
      isStoryChapterComplete: vi.fn(() => false),
      ...tarkovOverrides,
    }),
  }));
  const sortedTraders = createDashboardStatsMock(dashboardStatsOptions)().traderStats.value;
  vi.doMock('@/stores/useMetadata', () => ({
    useMetadataStore: () => ({
      sortedTraders,
      get hideoutStations() {
        return metadata.hideoutStations ?? [{ id: 'station' }];
      },
      get initializationFailed() {
        return metadata.initializationFailed ?? false;
      },
      get tasks() {
        return [
          ...(metadata.tasks ?? []),
          ...sortedTraders.map((trader) => ({ id: 'assigned-' + trader.id, trader })),
        ];
      },
      get tasksCoreGameMode() {
        return metadata.tasksCoreGameMode ?? 'pvp';
      },
      get tasksRewardsHydrated() {
        return metadata.tasksRewardsHydrated ?? true;
      },
      storyChapters: metadata.storyChapters ?? [],
      storyChaptersGameMode: metadata.storyChaptersGameMode ?? 'pvp',
    }),
  }));
  vi.doMock('@/stores/usePreferences', () => ({
    usePreferencesStore: () => ({
      get getHideNonKappaTasks() {
        return !showKappaTasks;
      },
      get getShowNonSpecialTasks() {
        return showNonSpecialTasks;
      },
      get getShowLightkeeperTasks() {
        return showLightkeeperTasks;
      },
      get getOnlyTasksWithRequiredKeys() {
        return onlyTasksWithRequiredKeys;
      },
      get getTraderSortMode() {
        return traderSortMode;
      },
      get getTraderSortDirection() {
        return traderSortDirection;
      },
      setTraderSortMode,
      setTraderSortDirection,
      dashboardNoticeDismissed: false,
      setTaskPrimaryView: vi.fn(),
      setTaskTraderView: vi.fn(),
    }),
  }));
  vi.doMock('vue-router', () => ({
    useRouter: () => ({ push: vi.fn() }),
  }));
  const { default: DashboardPage } = await import('@/pages/index.vue');
  const { default: TraderHub } = await import('@/features/traders/TraderHub.vue');
  return { DashboardPage, TraderHub, setTraderSortMode, setTraderSortDirection };
};
const defaultGlobalStubs = {
  AppTooltip: { template: '<span><slot /></span>' },
  RecommendedMapsCard: true,
  DashboardUpNext: {
    template: '<div data-testid="dashboard-up-next"></div>',
  },
  DashboardMigrationBanner: {
    template: '<div data-testid="dashboard-migration-banner"></div>',
  },
  DashboardProgressSummary: {
    template: '<div data-testid="dashboard-progress-summary"><slot name="actions" /></div>',
  },
  DashboardChangelog: {
    template: '<div data-testid="dashboard-changelog"></div>',
  },
  TraderChoice: {
    props: ['trader', 'completedTasks', 'totalTasks', 'percentage', 'unlock'],
    template:
      '<div data-testid="trader-card" :data-id="trader.id" :data-unlock="unlock?.kind ?? \'none\'">{{ trader.name }}</div>',
  },
  SelectMenuFixed: {
    name: 'SelectMenuFixed',
    props: ['modelValue', 'items', 'valueKey'],
    emits: ['update:modelValue'],
    template: '<div data-testid="sort-select"></div>',
  },
  UIcon: true,
};
describe('dashboard page', () => {
  it('keeps unavailable progress out of the dashboard until the catalog arrives', async () => {
    const metadata = reactive({
      hideoutStations: [] as unknown[],
      initializationFailed: false,
      tasks: [] as unknown[],
    });
    const { DashboardPage } = await setup({ traderStats: [] }, {}, metadata);
    const wrapper = await mountSuspended(DashboardPage, { global: { stubs: defaultGlobalStubs } });
    const summary = '[data-testid="dashboard-progress-summary"]';
    const recommendations = { name: 'RecommendedMapsCard' };
    expect(wrapper.find(summary).exists()).toBe(false);
    expect(wrapper.findComponent(recommendations).exists()).toBe(false);
    expect(wrapper.get('[role="status"]').text()).toContain('Loading Tarkov Data');
    metadata.tasks = [{ id: 'cached' }];
    await nextTick();
    expect(wrapper.find(summary).exists()).toBe(false);
    metadata.initializationFailed = true;
    await nextTick();
    expect(wrapper.get('[role="status"]').text()).toContain('Error Loading Tarkov Data');
    expect(wrapper.findComponent(recommendations).exists()).toBe(false);
    metadata.hideoutStations = [{ id: 'station' }];
    await nextTick();
    expect(wrapper.find(summary).exists()).toBe(true);
    expect(wrapper.getComponent(recommendations).props()).toMatchObject({
      variant: 'dashboard',
      mode: 'solo',
    });
    expect(wrapper.find('[role="status"]').exists()).toBe(false);
  });
  it('renders the up next list', async () => {
    const { DashboardPage } = await setup();
    const wrapper = await mountSuspended(DashboardPage, {
      global: { stubs: defaultGlobalStubs },
    });
    expect(wrapper.find('[data-testid="dashboard-up-next"]').exists()).toBe(true);
  });
  it('renders the migration guide banner', async () => {
    const { DashboardPage } = await setup();
    const wrapper = await mountSuspended(DashboardPage, {
      global: { stubs: defaultGlobalStubs },
    });
    expect(wrapper.find('[data-testid="dashboard-migration-banner"]').exists()).toBe(true);
  });
  it('replaces the progress breakdown with the summary strip', async () => {
    const { DashboardPage } = await setup();
    const wrapper = await mountSuspended(DashboardPage, {
      global: { stubs: defaultGlobalStubs },
    });
    expect(wrapper.find('[data-testid="dashboard-progress-summary"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="dashboard-progress-toggle"]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('Milestones');
  });
  it('links to Traders without rendering the editor or trader grid', async () => {
    const { DashboardPage } = await setup();
    const wrapper = await mountSuspended(DashboardPage, { global: { stubs: defaultGlobalStubs } });
    expect(wrapper.find('a[href="/traders"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="trader-card"]').exists()).toBe(false);
  });
  describe('locked traders', () => {
    const traders = [
      {
        id: 'lightkeeper-id',
        name: 'Lightkeeper',
        normalizedName: 'lightkeeper',
        imageLink: null,
        completedTasks: 0,
        totalTasks: 5,
        percentage: 0,
      },
      {
        id: 'ragman-id',
        name: 'Ragman',
        normalizedName: 'ragman',
        imageLink: null,
        completedTasks: 0,
        totalTasks: 5,
        percentage: 0,
      },
      {
        id: 'prapor-id',
        name: 'Prapor',
        normalizedName: 'prapor',
        imageLink: null,
        completedTasks: 0,
        totalTasks: 5,
        percentage: 0,
      },
      {
        id: 'jaeger-id',
        name: 'Jaeger',
        normalizedName: 'jaeger',
        imageLink: null,
        completedTasks: 0,
        totalTasks: 5,
        percentage: 0,
      },
    ];
    const metadata = {
      tasks: [
        { id: TASK_ID_REGISTRY.GETTING_ACQUAINTED, name: 'Getting Acquainted' },
        {
          id: 'ragman-task',
          name: 'Only Business',
          trader: { id: 'ragman-id' },
          otherRequirements: [
            {
              id: 'overlay.talk-to-ragman',
              type: 'storyObjective',
              storyChapter: { id: 'tour', name: 'Tour' },
              objective: { id: 'talk-to-ragman', name: 'Talk to Ragman' },
            },
          ],
        },
      ],
      storyChapters: [
        { id: 'tour', name: 'Tour', traderUnlocks: [{ id: 'ragman-id', name: 'Ragman' }] },
      ],
    };
    const renderedCards = (wrapper: {
      findAll: (s: string) => Array<{ attributes: (a: string) => string | undefined }>;
    }) =>
      wrapper
        .findAll('[data-testid="trader-card"]')
        .map((node) => `${node.attributes('data-id')}:${node.attributes('data-unlock')}`);
    it('waits for the selected mode catalog and rewards before warning about a missing unlock', async () => {
      const mode = ref('pvp');
      const taskMetadata = reactive({
        tasksCoreGameMode: 'pvp',
        tasksRewardsHydrated: true,
        tasks: [
          { id: TASK_ID_REGISTRY.EASY_MONEY_PART_1_PVP as string, name: 'Easy Money - Part 1' },
        ],
      });
      const refTrader = { ...traders[0]!, id: 'ref-id', name: 'Ref', normalizedName: 'ref' };
      const { TraderHub } = await setup({ traderStats: [refTrader] }, {}, taskMetadata, {
        getCurrentGameMode: () => mode.value,
      });
      const wrapper = await mountSuspended(TraderHub, {
        global: { stubs: defaultGlobalStubs },
      });
      expect(renderedCards(wrapper)).toEqual(['ref-id:task']);
      mode.value = 'seasonal';
      await nextTick();
      expect(renderedCards(wrapper)).toEqual([]);
      taskMetadata.tasks = [{ id: 'other-task', name: 'Another task' }];
      taskMetadata.tasksCoreGameMode = 'seasonal';
      taskMetadata.tasksRewardsHydrated = false;
      await nextTick();
      expect(renderedCards(wrapper)).toEqual(['ref-id:pending']);
      taskMetadata.tasksRewardsHydrated = true;
      await nextTick();
      expect(renderedCards(wrapper)).toEqual(['ref-id:unknown']);
    });
    const praporGateMetadata = {
      ...metadata,
      storyChapters: [
        {
          ...metadata.storyChapters[0],
          objectives: {
            'open-prapor': {
              id: 'open-prapor',
              order: 1,
              type: 'main',
              description: 'Hand over weapons to Mechanic',
              unlocks: [{ type: 'trader', id: 'prapor-id', name: 'Prapor' }],
            },
          },
        },
      ],
    };
    it('renders Prapor locked until his explicit storyline objective is complete', async () => {
      const complete = ref(false);
      const { TraderHub } = await setup({ traderStats: traders }, {}, praporGateMetadata, {
        getTraderReputation: () => 0.2,
        isStoryObjectiveComplete: (_chapter: string, objective: string) =>
          objective === 'open-prapor' && complete.value,
      });
      const wrapper = await mountSuspended(TraderHub, {
        global: { stubs: defaultGlobalStubs },
      });
      expect(renderedCards(wrapper)).toContain('prapor-id:story');
      complete.value = true;
      await nextTick();
      expect(renderedCards(wrapper)).toContain('prapor-id:none');
    });
    it('reuses the gate map for progress changes and rebuilds it after mode changes', async () => {
      const complete = ref(false);
      const mode = ref('pvp');
      const objective = praporGateMetadata.storyChapters[0]!.objectives['open-prapor'];
      const readUnlocks = vi.fn(() => objective.unlocks);
      const catalog = {
        ...praporGateMetadata,
        get tasksCoreGameMode() {
          return mode.value;
        },
        storyChapters: [
          {
            ...praporGateMetadata.storyChapters[0],
            objectives: {
              'open-prapor': {
                ...objective,
                get unlocks() {
                  return readUnlocks();
                },
              },
            },
          },
        ],
      };
      const { TraderHub } = await setup({ traderStats: traders }, {}, catalog, {
        getCurrentGameMode: () => mode.value,
        isStoryObjectiveComplete: () => complete.value,
      });
      const wrapper = await mountSuspended(TraderHub, {
        global: { stubs: defaultGlobalStubs },
      });
      expect(renderedCards(wrapper)).toContain('prapor-id:story');
      expect(readUnlocks).toHaveBeenCalledTimes(1);
      complete.value = true;
      await nextTick();
      expect(renderedCards(wrapper)).toContain('prapor-id:none');
      expect(readUnlocks).toHaveBeenCalledTimes(1);
      complete.value = false;
      mode.value = 'pve';
      await nextTick();
      expect(renderedCards(wrapper)).toContain('prapor-id:none');
      mode.value = 'pvp';
      await nextTick();
      expect(renderedCards(wrapper)).toContain('prapor-id:story');
      expect(readUnlocks).toHaveBeenCalledTimes(2);
    });
    it('does not borrow trader gates from the previous mode catalog', async () => {
      const { TraderHub } = await setup(
        { traderStats: traders },
        {},
        { ...praporGateMetadata, tasksCoreGameMode: 'pve' },
        {
          getCurrentGameMode: () => 'pve',
        }
      );
      const wrapper = await mountSuspended(TraderHub, {
        global: { stubs: defaultGlobalStubs },
      });
      expect(renderedCards(wrapper)).toContain('prapor-id:none');
    });
    it('renders every trader in one grid with locked traders last', async () => {
      const { TraderHub } = await setup({ traderStats: traders }, {}, metadata);
      const wrapper = await mountSuspended(TraderHub, {
        global: { stubs: defaultGlobalStubs },
      });
      expect(renderedCards(wrapper)).toEqual([
        'prapor-id:none',
        'jaeger-id:none',
        'ragman-id:story',
        'lightkeeper-id:task',
      ]);
      expect(wrapper.find('[data-testid="dashboard-locked-traders-toggle"]').exists()).toBe(false);
    });
    it('unlocks a story-gated trader once its objective is recorded', async () => {
      const { TraderHub } = await setup({ traderStats: traders }, {}, metadata, {
        isStoryObjectiveComplete: (chapterId: string, objectiveId: string) =>
          chapterId === 'tour' && objectiveId === 'talk-to-ragman',
      });
      const wrapper = await mountSuspended(TraderHub, {
        global: { stubs: defaultGlobalStubs },
      });
      expect(renderedCards(wrapper)).toEqual([
        'prapor-id:none',
        'ragman-id:none',
        'jaeger-id:none',
        'lightkeeper-id:task',
      ]);
    });
    it('unlocks a story-gated trader with a completed task hidden by dashboard filters', async () => {
      // traderStats counts only filtered tasks, so Ragman reports 0 completed here.
      const { TraderHub } = await setup({ traderStats: traders }, {}, metadata, {
        isTaskComplete: (id: string) => id === 'ragman-task',
      });
      const wrapper = await mountSuspended(TraderHub, {
        global: { stubs: defaultGlobalStubs },
      });
      expect(renderedCards(wrapper)).toContain('ragman-id:none');
    });
  });
  describe('trader sorting', () => {
    const sortableTraders = [
      {
        id: 'prapor',
        name: 'Prapor',
        normalizedName: 'prapor',
        imageLink: null,
        completedTasks: 3,
        totalTasks: 10,
        percentage: 30,
      },
      {
        id: 'therapist',
        name: 'Therapist',
        normalizedName: 'therapist',
        imageLink: null,
        completedTasks: 8,
        totalTasks: 10,
        percentage: 80,
      },
      {
        id: 'skier',
        name: 'Skier',
        normalizedName: 'skier',
        imageLink: null,
        completedTasks: 5,
        totalTasks: 10,
        percentage: 50,
      },
    ];
    const renderedTraderOrder = (wrapper: {
      findAll: (s: string) => Array<{ attributes: (a: string) => string | undefined }>;
    }) => wrapper.findAll('[data-testid="trader-card"]').map((node) => node.attributes('data-id'));
    it('renders traders in canonical order for default sort mode', async () => {
      const { TraderHub } = await setup(
        { traderStats: sortableTraders },
        { traderSortMode: 'default' }
      );
      const wrapper = await mountSuspended(TraderHub, {
        global: { stubs: defaultGlobalStubs },
      });
      expect(renderedTraderOrder(wrapper)).toEqual(['prapor', 'therapist', 'skier']);
    });
    it('sorts traders by progress descending', async () => {
      const { TraderHub } = await setup(
        { traderStats: sortableTraders },
        { traderSortMode: 'progress', traderSortDirection: 'desc' }
      );
      const wrapper = await mountSuspended(TraderHub, {
        global: { stubs: defaultGlobalStubs },
      });
      expect(renderedTraderOrder(wrapper)).toEqual(['therapist', 'skier', 'prapor']);
    });
    it('sorts traders by progress ascending', async () => {
      const { TraderHub } = await setup(
        { traderStats: sortableTraders },
        { traderSortMode: 'progress', traderSortDirection: 'asc' }
      );
      const wrapper = await mountSuspended(TraderHub, {
        global: { stubs: defaultGlobalStubs },
      });
      expect(renderedTraderOrder(wrapper)).toEqual(['prapor', 'skier', 'therapist']);
    });
    it('persists sort mode changes through the preferences store', async () => {
      const { TraderHub, setTraderSortMode } = await setup(
        { traderStats: sortableTraders },
        { traderSortMode: 'default' }
      );
      const wrapper = await mountSuspended(TraderHub, {
        global: { stubs: defaultGlobalStubs },
      });
      const select = wrapper.findComponent({ name: 'SelectMenuFixed' });
      expect(select.exists()).toBe(true);
      select.vm.$emit('update:modelValue', 'progress');
      await wrapper.vm.$nextTick();
      expect(setTraderSortMode).toHaveBeenCalledWith('progress');
    });
  });
});
