import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, inject, isRef, nextTick, ref, type PropType } from 'vue';
import { useTaskAccountScope } from '@/composables/useTaskAccountScope';
import { TASK_DETAIL_WAIT_MS } from '@/composables/useTaskDetailReadiness';
import { useTaskCardExpansion } from '@/features/tasks/composables/useTaskCardExpansion';
import { jumpToMapObjectiveKey } from '@/features/tasks/task-context';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import type { TaskActionPayload } from '@/composables/useTaskActions';
import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
import type { Task, TaskObjective } from '@/types/tarkov';
import type { GameMode } from '@/utils/constants';
/**
 * Factory to create a default Task with all required properties.
 * Use this instead of type assertions to ensure compile-time safety.
 */
function createDefaultTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    name: 'Sample Task',
    kappaRequired: false,
    lightkeeperRequired: false,
    experience: 0,
    objectives: [],
    taskRequirements: [],
    minPlayerLevel: 1,
    ...overrides,
  };
}
const defaultTask: Task = createDefaultTask();
const mapTask: Task = createDefaultTask({ id: 'task-map', name: 'Map Task' });
const globalTask: Task = createDefaultTask({ id: 'task-global', name: 'Global Task' });
function createMapObjective(overrides: Partial<TaskObjective> = {}): TaskObjective {
  return {
    id: 'obj-1',
    type: 'visit',
    taskId: 'task-map-objective',
    possibleLocations: [{ map: { id: 'map-1' }, positions: [{ x: 10, y: 0, z: 20 }] }],
    ...overrides,
  };
}
type MapObjectiveZone = { map: { id: string }; outline: { x: number; z: number }[] };
type MapObjectiveLocation = {
  map: { id: string };
  positions?: Array<{ x: number; y?: number; z: number }>;
};
type MapObjectiveMark = {
  id?: string;
  zones: MapObjectiveZone[];
  possibleLocations?: MapObjectiveLocation[];
  users?: string[];
};
const TASK_SEARCH_DEBOUNCE_MS = 180;
const TASK_REFRESH_DEBOUNCE_MS = 50;
// Nuxt's navigation-repaint hook holds each route change for up to 100ms.
const ROUTE_NAVIGATION_MS = 100;
const taskUserView = ref('self');
const taskPrimaryView = ref('all');
const preferencesStoreMock = {
  get getTaskPrimaryView() {
    return taskPrimaryView.value;
  },
  set getTaskPrimaryView(view: string) {
    taskPrimaryView.value = view;
  },
  setTaskPrimaryView: (view: string) => {
    preferencesStoreMock.getTaskPrimaryView = view;
  },
  getTaskSecondaryView: 'available',
  setTaskSecondaryView: (status: string) => {
    preferencesStoreMock.getTaskSecondaryView = status;
  },
  get getTaskUserView() {
    return taskUserView.value;
  },
  getTaskMapView: 'all',
  getTaskTraderView: 'all',
  setTaskMapView: vi.fn(),
  setTaskTraderView: vi.fn(),
  setTaskSortMode: vi.fn(),
  setTaskSortDirection: vi.fn(),
  getTaskSortMode: 'none',
  getTaskSortDirection: 'asc',
  getTaskSharedByAllOnly: false,
  getHideGlobalTasks: false,
  getHideNonKappaTasks: false,
  getShowNonSpecialTasks: true,
  getShowLightkeeperTasks: true,
  getOnlyTasksWithRequiredKeys: false,
  getRespectTaskFiltersForImpact: true,
  getPinnedTaskIds: [] as string[],
  getHideCompletedMapObjectives: false,
  getMapHiddenTaskIds: [] as string[],
  getMapObjectiveColorMode: 'category',
  getMapObjectivePalette: 'okabe_ito',
  getMapTaskColors: {} as Record<string, string>,
  getShowMapExtracts: true,
  getHiddenTaskIds: [] as string[],
  unhideTasks: vi.fn(),
  mapTeamAllHidden: false,
  togglePinnedTask: vi.fn(),
  clearMapTaskVisibility: vi.fn(),
  setHideCompletedMapObjectives: vi.fn(),
};
const metadataStoreMock = reactive({
  alternativeTasks: {},
  tasks: [defaultTask],
  currentGameMode: 'pvp' as GameMode,
  loading: false,
  setLoading: (loading: boolean) => {
    metadataStoreMock.loading = loading;
  },
  updateLanguageAndGameMode: vi.fn(),
  fetchAllData: vi.fn(async () => {}),
  hasInitialized: true,
  languageCode: 'en',
  tasksCoreRevision: 0,
  tasksCoreRefreshing: false,
  tasksCoreGameMode: 'pvp' as GameMode | null,
  tasksRewardsGameMode: 'pvp' as GameMode | null,
  tasksRewardsHydrated: true,
  prestigeCatalogReady: true,
  prestigeError: null as Error | null,
  prestigeTaskMap: new Map<string, number>(),
  editionsLoading: false,
  objectiveModeCountDifferencesHydrated: true,
  getApiGameMode: () => 'regular',
  fetchTaskObjectivesData: vi.fn(() => Promise.resolve()),
  fetchTaskRewardsData: vi.fn(() => Promise.resolve()),
  fetchItemsLiteData: vi.fn(() => Promise.resolve()),
  ensureEditionsData: vi.fn(() => Promise.resolve()),
  fetchObjectiveModeCountDifferences: vi.fn(() => Promise.resolve()),
  mapsWithSvg: [] as Array<{ id: string; name: string }>,
  objectives: [],
  sortedTraders: [],
  editions: [],
  getExcludedTaskIdsForEdition: () => new Set<string>(),
  objectiveMaps: {},
  objectiveGPS: {},
  fetchMapSpawnsData: vi.fn(() => Promise.resolve()),
  getTaskById: (taskId: string): Task | undefined =>
    metadataStoreMock.tasks.find((task) => task.id === taskId),
});
const adminAuditAccess = ref(false);
vi.mock('@/features/tasks/composables/useAdminTaskAuditAccess', () => ({
  useAdminTaskAuditAccess: () => adminAuditAccess,
}));
const mapTaskCountsMock = {
  withHide: 0,
  withoutHide: 1,
};
const visibleTasksRef = ref<Task[]>([defaultTask]);
const focusedTaskRef = ref<Task | null>(null);
const updateVisibleTasksMock = vi.fn();
const isGlobalTaskMock = vi.fn((_task: Task) => false);
const clearPinnedTaskMock = vi.fn(() => {
  focusedTaskRef.value = null;
});
const handleTaskQueryParamMock = vi.fn();
const switchGameModeMock = vi.fn(async (_mode: GameMode) => {});
const fetchCatalogMock = vi.fn();
const setTaskAcceptanceUnknownMock = vi.fn();
type TaskToast = {
  id: string;
  title?: string;
  duration?: number;
  actions?: { label: string; onClick: () => void }[];
  'onUpdate:open'?: (open: boolean) => void;
};
const taskToasts = ref<TaskToast[]>([]);
let nextToastId = 0;
const taskToast = {
  toasts: taskToasts,
  add: vi.fn((toast: Partial<TaskToast>) => {
    const notification = { id: String(++nextToastId), ...toast };
    taskToasts.value.push(notification);
    return notification;
  }),
  update: vi.fn((id: string, changes: Partial<TaskToast>) => {
    const existing = taskToasts.value.find((toast) => toast.id === id);
    if (existing) Object.assign(existing, changes);
  }),
  remove: vi.fn((id: string) => {
    taskToasts.value = taskToasts.value.filter((toast) => toast.id !== id);
  }),
};
mockNuxtImport('useToast', () => () => taskToast);
vi.mock('@/utils/tarkovApiFetch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/tarkovApiFetch')>()),
  tarkovApiFetch: (...args: unknown[]) => fetchCatalogMock(...args),
}));
const progressStoreMock = {
  visibleTeamStores: { self: {} } as Record<string, Record<string, unknown>>,
  playerFaction: { self: 'USEC', mate: 'USEC', 'teammate-1': 'USEC' } as Record<string, string>,
  tasksCompletions: {} as Record<string, Record<string, boolean>>,
  tasksFailed: {} as Record<string, Record<string, boolean>>,
  unlockedTasks: {} as Record<string, Record<string, boolean>>,
  objectiveCompletions: {} as Record<string, Record<string, boolean>>,
};
const selfCompletedObjectiveIds = new Set<string>();
const selfCompletedTaskIds = new Set<string>();
const selfFailedTaskIds = new Set<string>();
vi.mock('pinia', async () => {
  const actual = await vi.importActual<typeof import('pinia')>('pinia');
  return {
    ...actual,
    storeToRefs: (store: Record<string, unknown>) => {
      const refs: Record<string, unknown> = {};
      Object.entries(store).forEach(([key, value]) => {
        refs[key] = value !== null && isRef(value) ? value : toRef(store, key);
      });
      return refs;
    },
  };
});
vi.mock('@/composables/useTaskFiltering', () => ({
  useTaskFiltering: () => ({
    visibleTasks: visibleTasksRef,
    teamMapAccounts: useTaskAccountScope().teamMapAccounts,
    reloadingTasks: ref(false),
    updateVisibleTasks: updateVisibleTasksMock,
    isGlobalTask: isGlobalTaskMock,
    calculateFilteredTasksForOptions: (...args: unknown[]) => {
      const hideCompletedMapObjectives = args[2] === true;
      const taskCount = hideCompletedMapObjectives
        ? mapTaskCountsMock.withHide
        : mapTaskCountsMock.withoutHide;
      return Array.from({ length: taskCount }, (_value, index) => ({
        ...defaultTask,
        id: `task-${index + 1}`,
      }));
    },
  }),
}));
let latestLoadMoreTasks: (() => void) | null = null;
let latestInfiniteScrollEnabled: { value: boolean } | null = null;
vi.mock('@/composables/useInfiniteScroll', () => ({
  useInfiniteScroll: (
    _sentinel: unknown,
    onLoadMore: () => void,
    options?: { enabled?: { value: boolean } }
  ) => {
    latestLoadMoreTasks = onLoadMore;
    latestInfiniteScrollEnabled = options?.enabled ?? null;
    return {
      checkAndLoadMore: vi.fn(),
    };
  },
}));
vi.mock('@/composables/useTarkovTime', () => ({
  useTarkovTime: () => ({
    tarkovTime: ref('12:00:00 / 00:00:00'),
  }),
}));
vi.mock('@/composables/useTaskDeepLink', () => ({
  useTaskDeepLink: () => ({
    pinnedTask: focusedTaskRef,
    clearPinnedTask: clearPinnedTaskMock,
    handleTaskQueryParam: handleTaskQueryParamMock,
    cleanup: vi.fn(),
  }),
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => metadataStoreMock,
}));
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => preferencesStoreMock,
}));
vi.mock('@/stores/useProgress', () => ({
  useProgressStore: () => progressStoreMock,
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    currentGameMode: 'pvp',
    getCurrentGameMode: () => metadataStoreMock.currentGameMode,
    getPrestigeLevel: () => 0,
    switchGameMode: switchGameModeMock,
    getCurrentProgressData: () => ({ taskCompletions: {} }),
    setTaskAcceptanceUnknown: setTaskAcceptanceUnknownMock,
    getGameEdition: () => 1,
    pvp: {
      apiUpdateHistory: [],
      displayName: null,
      hideoutModules: {},
      hideoutParts: {},
      level: 1,
      pmcFaction: 'USEC',
      prestigeLevel: 0,
      skillOffsets: {},
      skills: {},
      storyChapters: {},
      taskCompletions: {},
      taskObjectives: {},
      traders: {},
    },
    pve: {
      apiUpdateHistory: [],
      displayName: null,
      hideoutModules: {},
      hideoutParts: {},
      level: 1,
      pmcFaction: 'USEC',
      prestigeLevel: 0,
      skillOffsets: {},
      skills: {},
      storyChapters: {},
      taskCompletions: {},
      taskObjectives: {},
      traders: {},
    },
    isTaskObjectiveComplete: (objectiveId: string) => selfCompletedObjectiveIds.has(objectiveId),
    isTaskComplete: (taskId: string) => selfCompletedTaskIds.has(taskId),
    isTaskFailed: (taskId: string) => selfFailedTaskIds.has(taskId),
  }),
}));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    n: (value: number) => value.toFixed(2),
    t: (key: string, fallback?: string | Record<string, unknown>) =>
      typeof fallback === 'string' ? fallback : key,
  }),
}));
// Existing map and trader fixtures default to their corresponding route.
const TASK_VIEW_PATHS: Record<string, string> = {
  maps: '/tasks/maps',
  traders: '/traders/tasks',
  graph: '/tasks/graph',
};
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRoute: () => ({ query: {} }),
  useRouter: () => ({
    replace: vi.fn(() => Promise.resolve()),
    push: vi.fn(() => Promise.resolve()),
  }),
}));
const { leafletGetViewStateSpy, leafletSetViewStateSpy, leafletGetFloorSpy, leafletSetFloorSpy } =
  vi.hoisted(() => ({
    leafletGetViewStateSpy: vi.fn(),
    leafletSetViewStateSpy: vi.fn(),
    leafletGetFloorSpy: vi.fn(),
    leafletSetFloorSpy: vi.fn(),
  }));
vi.mock('@/features/maps/LeafletMap.vue', () => ({
  __esModule: true,
  default: defineComponent({
    props: {
      raidPosition: {
        type: Object as PropType<RaidPositionSession>,
        default: undefined,
      },
      canCleanupScreenshots: {
        type: Boolean,
        default: false,
      },
      marks: {
        type: Array,
        default: () => [],
      },
      initialView: {
        type: Object,
        default: null,
      },
      initialFloor: {
        type: String,
        default: undefined,
      },
      showExtracts: {
        type: Boolean,
        default: true,
      },
      showFullscreenToggle: {
        type: Boolean,
        default: false,
      },
      isFullscreen: {
        type: Boolean,
        default: false,
      },
      highlightedTaskId: {
        type: String,
        default: null,
      },
    },
    emits: ['toggle-fullscreen', 'objective-hover'],
    setup(props, { expose }) {
      expose({
        activateObjectivePopup: () => true,
        closeActivePopup: () => undefined,
        getViewState: leafletGetViewStateSpy,
        setViewState: leafletSetViewStateSpy,
        getFloor: leafletGetFloorSpy,
        setFloor: leafletSetFloorSpy,
      });
      const startRaidPosition = () => {
        if (props.raidPosition) captureRaidSession(props.raidPosition);
        return props.raidPosition?.start();
      };
      return { props, startRaidPosition };
    },
    template: `<div data-testid="leaflet-map" :data-marks="JSON.stringify(props.marks ?? [])" :data-initial-view="JSON.stringify(props.initialView ?? null)" :data-initial-floor="props.initialFloor ?? ''" :data-show-extracts="String(props.showExtracts)" :data-can-cleanup="String(props.canCleanupScreenshots)" :data-highlighted-task="props.highlightedTaskId ?? ''">
      <button v-if="props.raidPosition" data-testid="start-raid-position" @click="startRaidPosition" />
      <button
        type="button"
        data-testid="map-marker-hover"
        @click="$emit('objective-hover', 'task-shown')"
      />
      <button
        v-if="props.showFullscreenToggle"
        type="button"
        data-testid="map-fullscreen-toggle"
        @click="$emit('toggle-fullscreen')"
      />
    </div>`,
  }),
}));
// Direct page mounts use the screenshot session; the real provider is exercised in useRaidPosition.test.ts.
vi.mock('@/features/maps/composables/useAppRaidPosition', async () => {
  const { useRaidPosition } = await import('@/features/maps/composables/useRaidPosition');
  return { useAppRaidPosition: useRaidPosition };
});
const captureRaidSession = vi.hoisted(() => vi.fn<(session: RaidPositionSession) => void>());
const UButtonStub = {
  props: { to: [String, Object] },
  emits: ['click'],
  template:
    '<button v-bind="$attrs" :data-destination="JSON.stringify(to)" @click="$emit(\'click\')"><slot /></button>',
};
const AppTooltipStub = {
  template: '<div><slot /></div>',
};
const defaultGlobalStubs = {
  AppTooltip: AppTooltipStub,
  TaskCard: defineComponent({
    name: 'TaskCard',
    props: { accentVariant: String, task: { type: Object as PropType<Task>, required: true } },
    emits: ['on-task-action'],
    setup(props) {
      return useTaskCardExpansion({
        taskId: () => props.task.id,
        onMapView: ref(preferencesStoreMock.getTaskPrimaryView === 'maps'),
        collapseByDefault: () => false,
        hideTaskRewards: () => false,
        routeTaskId: () => undefined,
      });
    },
    template:
      '<button data-testid="task-card" :data-accent="accentVariant" :aria-expanded="taskExpanded" @click="toggleTaskVisibility">{{ task.id }}</button>',
  }),
  TaskFilterBar: {
    props: ['activeStatusView', 'searchStatusCounts', 'invalidCount', 'invalidActive'],
    emits: ['pin-status', 'select-invalid'],
    template:
      '<div data-testid="task-filter" :data-active-status="activeStatusView" :data-invalid-count="String(invalidCount)"><button data-testid="pin-status" @click="$emit(\'pin-status\', \'locked\')" /><button data-testid="request-invalid" @click="$emit(\'select-invalid\', true)" /></div>',
  },
  TraderNextStep: {
    props: { traderId: String, storyOnly: Boolean },
    template: '<aside v-if="storyOnly" data-testid="trader-story">{{ traderId }}</aside>',
  },
  TaskEmptyState: {
    props: ['reputationFiltered'],
    emits: ['clear-reputation'],
    template:
      '<div data-testid="task-empty-state"><button v-if="reputationFiltered" data-testid="clear-map-reputation" @click="$emit(\'clear-reputation\')" /></div>',
  },
  TaskLoadingState: true,
  TaskGraphView: {
    setup: () => ({ task: defaultTask }),
    template: '<div data-testid="trader-graph"><slot name="inspector" :task="task" /></div>',
  },
  KappaPathView: { template: '<div data-testid="kappa-path" />' },
  LightkeeperPathView: { template: '<div data-testid="lightkeeper-path" />' },
  Teleport: true,
  Transition: false,
  UAlert: {
    props: { title: String, description: String, close: Boolean },
    emits: ['update:open'],
    template:
      '<div>{{ title }} {{ description }}<slot name="actions" /><button v-if="close" data-slot="close" @click="$emit(\'update:open\', false)" /></div>',
  },
  UBadge: true,
  UButton: UButtonStub,
  UCard: true,
  UIcon: true,
};
describe('tasks page', () => {
  let wrapper: Awaited<ReturnType<typeof mountSuspended>>;
  let TasksPage: typeof import('@/pages/tasks.vue').default;
  const mountPage = async (route?: string, attachTo?: HTMLElement) => {
    wrapper?.unmount();
    wrapper = await mountSuspended(TasksPage, {
      route: route ?? TASK_VIEW_PATHS[preferencesStoreMock.getTaskPrimaryView] ?? '/tasks',
      attachTo,
      global: { stubs: defaultGlobalStubs },
    });
    await vi.waitFor(() => expect(wrapper.find('task-loading-state-stub').exists()).toBe(false));
  };
  const mountAttachedPage = () => mountPage(undefined, document.body);
  const getLeafletMarks = (): MapObjectiveMark[] => {
    const raw = wrapper.find('[data-testid="leaflet-map"]').attributes('data-marks') ?? '[]';
    return JSON.parse(raw) as MapObjectiveMark[];
  };
  // The app-bar search writes `?q=`, which the page reads.
  const setSearch = (q: string) =>
    wrapper.vm.$router.replace({ query: { ...wrapper.vm.$route.query, q: q || undefined } });
  const flushTransition = async () => {
    await nextTick();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await nextTick();
  };
  const isInsideInertSubtree = (element: Element | null): boolean => {
    let node: HTMLElement | null = element as HTMLElement | null;
    while (node) {
      if (node.inert) return true;
      node = node.parentElement;
    }
    return false;
  };
  beforeEach(async () => {
    adminAuditAccess.value = false;
    metadataStoreMock.hasInitialized = true;
    metadataStoreMock.loading = false;
    metadataStoreMock.currentGameMode = 'pvp';
    metadataStoreMock.tasksCoreGameMode = 'pvp';
    metadataStoreMock.tasksRewardsGameMode = 'pvp';
    metadataStoreMock.prestigeCatalogReady = true;
    metadataStoreMock.prestigeError = null;
    metadataStoreMock.prestigeTaskMap = new Map();
    fetchCatalogMock.mockReset();
    setTaskAcceptanceUnknownMock.mockClear();
    taskToasts.value = [];
    taskToast.add.mockClear();
    taskToast.remove.mockClear();
    taskToast.update.mockClear();
    switchGameModeMock.mockReset();
    metadataStoreMock.fetchAllData.mockReset();
    visibleTasksRef.value = [defaultTask];
    focusedTaskRef.value = null;
    updateVisibleTasksMock.mockReset();
    isGlobalTaskMock.mockReset();
    clearPinnedTaskMock.mockClear();
    handleTaskQueryParamMock.mockClear();
    leafletGetViewStateSpy.mockReset();
    leafletSetViewStateSpy.mockReset();
    leafletGetFloorSpy.mockReset();
    leafletSetFloorSpy.mockReset();
    isGlobalTaskMock.mockImplementation((_task: Task) => false);
    preferencesStoreMock.getTaskPrimaryView = 'all';
    preferencesStoreMock.getTaskTraderView = 'all';
    preferencesStoreMock.getTaskSecondaryView = 'available';
    preferencesStoreMock.getTaskMapView = 'all';
    preferencesStoreMock.getHideGlobalTasks = false;
    preferencesStoreMock.getPinnedTaskIds = [];
    preferencesStoreMock.getShowMapExtracts = true;
    preferencesStoreMock.getHideCompletedMapObjectives = false;
    preferencesStoreMock.getMapHiddenTaskIds = [];
    preferencesStoreMock.getMapObjectiveColorMode = 'category';
    preferencesStoreMock.getMapTaskColors = {};
    preferencesStoreMock.getHiddenTaskIds = [];
    preferencesStoreMock.clearMapTaskVisibility.mockReset();
    preferencesStoreMock.mapTeamAllHidden = false;
    preferencesStoreMock.setHideCompletedMapObjectives.mockReset();
    taskUserView.value = 'self';
    progressStoreMock.visibleTeamStores = { self: {} };
    progressStoreMock.tasksCompletions = {};
    progressStoreMock.tasksFailed = {};
    progressStoreMock.unlockedTasks = {};
    progressStoreMock.objectiveCompletions = {};
    selfCompletedObjectiveIds.clear();
    selfCompletedTaskIds.clear();
    selfFailedTaskIds.clear();
    metadataStoreMock.tasks = [defaultTask];
    metadataStoreMock.currentGameMode = 'pvp';
    metadataStoreMock.tasksRewardsHydrated = true;
    metadataStoreMock.mapsWithSvg = [];
    metadataStoreMock.fetchMapSpawnsData.mockClear();
    mapTaskCountsMock.withHide = 0;
    mapTaskCountsMock.withoutHide = 1;
    localStorage.removeItem(STORAGE_KEYS.tasksMapPanelExpanded);
    localStorage.removeItem(STORAGE_KEYS.tasksCollapsedTraderSections);
    const module = await import('@/pages/tasks.vue');
    TasksPage = module.default;
    await mountPage();
  });
  afterEach(async () => {
    await wrapper.vm.$router.replace({ query: {} });
    wrapper?.unmount();
  });
  const emitTaskAction = async (
    action: TaskActionPayload['action'],
    statusKey: string,
    taskId = defaultTask.id
  ) => {
    wrapper.getComponent({ name: 'TaskCard' }).vm.$emit('on-task-action', {
      action,
      statusKey,
      taskId,
      taskName: 'Sample Task',
    } satisfies TaskActionPayload);
    await nextTick();
  };
  const getTaskToast = () => taskToasts.value.find((toast) => toast['onUpdate:open']);
  it('routes graph card actions through list Undo and unmounts controls outside the personal scope', async () => {
    await mountPage('/tasks/graph');
    await vi.waitFor(() =>
      expect(wrapper.find('[data-testid="trader-graph"] [data-testid="task-card"]').exists()).toBe(
        true
      )
    );
    await emitTaskAction('complete', 'task.completed.graph');
    getTaskToast()!.actions?.[0]?.onClick();
    await flushPromises();
    expect(setTaskAcceptanceUnknownMock).toHaveBeenCalledExactlyOnceWith(defaultTask.id);
    await emitTaskAction('uncomplete', 'task.uncompleted.graph');
    expect(getTaskToast()?.title).toBe('task.uncompleted.graph');
    try {
      for (const scope of ['all', 'teammate', 'preview']) {
        taskUserView.value = scope;
        await nextTick();
        expect(wrapper.find('[data-testid="task-card"]').exists()).toBe(false);
        expect(wrapper.text()).toContain('page.tasks.graph.read_only');
        expect(getTaskToast()).toBeUndefined();
      }
      taskUserView.value = 'self';
      metadataStoreMock.tasksCoreGameMode = 'pve';
      await nextTick();
      expect(wrapper.find('[data-testid="task-card"]').exists()).toBe(false);
    } finally {
      taskUserView.value = 'self';
      metadataStoreMock.tasksCoreGameMode = 'pvp';
    }
  });
  it('renders Invalid diagnostics only for the current admin, even when an unprivileged component requests them', async () => {
    metadataStoreMock.tasks = [
      createDefaultTask({ id: 'broken', taskRequirements: [{ task: { id: 'missing' } }] }),
    ];
    await wrapper.vm.$router.replace({ query: { status: 'invalid' } });
    await nextTick();
    await wrapper.get('[data-testid="request-invalid"]').trigger('click');
    expect(wrapper.find('[data-testid="task-catalog-audit"]').exists()).toBe(false);
    adminAuditAccess.value = true;
    await nextTick();
    await wrapper.get('[data-testid="request-invalid"]').trigger('click');
    expect(wrapper.get('[data-testid="task-catalog-audit"]').text()).toContain('missing');
    metadataStoreMock.currentGameMode = 'pve';
    metadataStoreMock.tasksCoreGameMode = 'pve';
    metadataStoreMock.tasksRewardsGameMode = 'pve';
    metadataStoreMock.tasks = [createDefaultTask({ id: 'valid' })];
    await nextTick();
    expect(wrapper.get('[data-testid="task-catalog-audit"]').text()).not.toContain('missing');
    await wrapper.vm.$router.replace({ query: { task: 'valid' } });
    await nextTick();
    expect(wrapper.find('[data-testid="task-catalog-audit"]').exists()).toBe(false);
    await wrapper.get('[data-testid="request-invalid"]').trigger('click');
    expect(wrapper.find('[data-testid="task-catalog-audit"]').exists()).toBe(true);
    adminAuditAccess.value = false;
    await nextTick();
    expect(wrapper.find('[data-testid="task-catalog-audit"]').exists()).toBe(false);
  });
  it('withholds invalid prestige-dependent tasks until successful matching metadata arrives', async () => {
    metadataStoreMock.tasks = [
      createDefaultTask({ id: 'prestige-parent', requiredPrestige: { id: 'prestige-1' } }),
      createDefaultTask({
        id: 'prestige-child',
        taskRequirements: [{ task: { id: 'prestige-parent' } }],
      }),
    ];
    metadataStoreMock.prestigeCatalogReady = false;
    await nextTick();
    expect(wrapper.get('[data-testid="task-filter"]').attributes('data-invalid-count')).toBe(
      'undefined'
    );
    adminAuditAccess.value = true;
    await nextTick();
    await wrapper.get('[data-testid="request-invalid"]').trigger('click');
    const audit = () => wrapper.get('[data-testid="task-catalog-audit"]');
    expect(wrapper.get('[data-testid="task-filter"]').attributes('data-invalid-count')).toBe(
      'null'
    );
    expect(audit().text()).not.toContain('prestige-parent');
    metadataStoreMock.prestigeError = new Error('Offline');
    await nextTick();
    expect(audit().text()).toContain('unavailable');
    expect(audit().text()).not.toContain('prestige-parent');
    metadataStoreMock.prestigeError = null;
    metadataStoreMock.prestigeTaskMap = new Map([['prestige-parent', 0]]);
    metadataStoreMock.prestigeCatalogReady = true;
    await nextTick();
    expect(audit().text()).not.toContain('prestige-parent');
    expect(wrapper.get('[data-testid="task-filter"]').attributes('data-invalid-count')).toBe('0');
    metadataStoreMock.currentGameMode = 'pve';
    metadataStoreMock.prestigeCatalogReady = false;
    metadataStoreMock.prestigeTaskMap = new Map();
    await nextTick();
    expect(wrapper.get('[data-testid="task-filter"]').attributes('data-invalid-count')).toBe(
      'null'
    );
    expect(audit().text()).not.toContain('prestige-parent');
    // Empty but successfully loaded prestige data can expose a genuinely unresolved requirement.
    metadataStoreMock.prestigeCatalogReady = true;
    await nextTick();
    expect(wrapper.get('[data-testid="task-filter"]').attributes('data-invalid-count')).toBe(
      'null'
    );
    metadataStoreMock.tasksCoreGameMode = 'pve';
    metadataStoreMock.tasksRewardsGameMode = 'pve';
    await nextTick();
    expect(wrapper.get('[data-testid="task-filter"]').attributes('data-invalid-count')).toBe('2');
    expect(audit().text()).toContain('prestige-parent');
    expect(audit().text()).toContain('prestige-child');
  });
  it('keeps the admin Invalid list separate from the Lightkeeper graph and clears it when navigating away', async () => {
    adminAuditAccess.value = true;
    await nextTick();
    await wrapper.get('[data-testid="request-invalid"]').trigger('click');
    expect(wrapper.find('[data-testid="task-catalog-audit"]').exists()).toBe(true);
    await wrapper.vm.$router.replace({ path: '/tasks/graph', query: { goal: 'lightkeeper' } });
    await vi.waitFor(() =>
      expect(wrapper.find('[data-testid="lightkeeper-path"]').exists()).toBe(true)
    );
    expect(wrapper.find('[data-testid="task-catalog-audit"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="task-filter"]').attributes('data-invalid-count')).toBe(
      'undefined'
    );
    await wrapper.vm.$router.replace({ path: '/tasks', query: {} });
    await vi.waitFor(() =>
      expect(wrapper.find('[data-testid="lightkeeper-path"]').exists()).toBe(false)
    );
    expect(wrapper.find('[data-testid="task-catalog-audit"]').exists()).toBe(false);
  });
  it('keeps the latest Undo available for its own five-second window', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await emitTaskAction('complete', 'task.completed.first');
      const initial = getTaskToast()!;
      expect(initial).toMatchObject({ title: 'task.completed.first', duration: 0 });
      await vi.advanceTimersByTimeAsync(4000);
      await emitTaskAction('complete', 'task.completed.second', 'task-2');
      expect(taskToast.update).toHaveBeenCalledWith(
        initial.id,
        expect.objectContaining({ title: 'task.completed.second' })
      );
      await vi.advanceTimersByTimeAsync(1000);
      expect(getTaskToast()?.actions).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(3999);
      expect(getTaskToast()?.title).toBe('task.completed.second');
      await vi.advanceTimersByTimeAsync(1);
      expect(getTaskToast()).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
  it('undoes the latest task action and clears the toast when leaving the task page', async () => {
    await emitTaskAction('complete', 'task.completed.first');
    await emitTaskAction('complete', 'task.completed.second', 'task-2');
    const beforeUndo = getTaskToast()!;
    beforeUndo.actions?.[0]?.onClick();
    await flushPromises();
    expect(setTaskAcceptanceUnknownMock).toHaveBeenCalledExactlyOnceWith('task-2');
    expect(getTaskToast()).toMatchObject({ title: 'page.tasks.questcard.undo_complete' });
    expect(getTaskToast()?.actions).toBeUndefined();
    await mountPage();
    expect(taskToast.remove).toHaveBeenCalledWith(beforeUndo.id);
    expect(getTaskToast()).toBeUndefined();
    await emitTaskAction('available', 'task.available');
    const next = getTaskToast()!;
    expect(next.id).not.toBe(beforeUndo.id);
    expect(next.actions).toBeUndefined();
  });
  it('ignores a stale close callback after the toaster replaces an evicted task toast', async () => {
    await emitTaskAction('complete', 'task.completed.first');
    const evicted = getTaskToast()!;
    taskToasts.value = [];
    await emitTaskAction('available', 'task.available');
    const replacement = getTaskToast()!;
    expect(replacement.id).not.toBe(evicted.id);
    evicted['onUpdate:open']?.(false);
    await emitTaskAction('complete', 'task.completed.second');
    expect(taskToast.update).toHaveBeenLastCalledWith(
      replacement.id,
      expect.objectContaining({ title: 'task.completed.second' })
    );
    replacement['onUpdate:open']?.(true);
    taskToasts.value = [];
    replacement['onUpdate:open']?.(false);
    await nextTick();
    await emitTaskAction('complete', 'task.completed.third');
    expect(getTaskToast()).toMatchObject({ title: 'task.completed.third' });
    expect(getTaskToast()!.id).not.toBe(replacement.id);
  });
  it('offers confirmed modes for a shared quest missing in Seasonal PvP and keeps its link on switch', async () => {
    const id = '6745cbee909d2013670a4a55';
    const linkedTask = createDefaultTask({ id });
    metadataStoreMock.currentGameMode = 'seasonal';
    fetchCatalogMock.mockResolvedValue({ data: { tasks: [linkedTask] } });
    switchGameModeMock.mockImplementation(async (mode) => {
      metadataStoreMock.currentGameMode = mode;
    });
    metadataStoreMock.fetchAllData.mockImplementation(async () => {
      metadataStoreMock.tasks = [linkedTask];
    });
    await wrapper.vm.$router.replace({ query: { task: id } });
    const notice = () => wrapper.get('[data-testid="task-link-unavailable"]');
    await vi.waitFor(() =>
      expect(notice().find('[data-testid="task-link-switch-pve"]').exists()).toBe(true)
    );
    expect(notice().find('[data-testid="task-link-switch-pvp"]').exists()).toBe(true);
    expect(switchGameModeMock).not.toHaveBeenCalled();
    expect(wrapper.find('[data-testid="task-list"]').exists()).toBe(true);
    handleTaskQueryParamMock.mockClear();
    const focusAttempts: Array<{ mode: GameMode; task: unknown; catalogHasTask: boolean }> = [];
    handleTaskQueryParamMock.mockImplementationOnce(() => {
      focusAttempts.push({
        mode: metadataStoreMock.currentGameMode,
        task: wrapper.vm.$router.currentRoute.value.query.task,
        catalogHasTask: metadataStoreMock.tasks.some((task) => task.id === id),
      });
    });
    await notice().get('[data-testid="task-link-switch-pve"]').trigger('click');
    await vi.waitFor(() =>
      expect(focusAttempts).toEqual([{ mode: 'pve', task: id, catalogHasTask: true }])
    );
    expect(switchGameModeMock).toHaveBeenCalledExactlyOnceWith('pve');
    expect(wrapper.vm.$router.currentRoute.value.query.task).toBe(id);
    expect(wrapper.find('[data-testid="task-link-unavailable"]').exists()).toBe(false);
  });
  it('keeps the notice dismissible when alternate catalogs are unavailable', async () => {
    fetchCatalogMock.mockRejectedValue(new Error('offline'));
    await wrapper.vm.$router.replace({
      query: { task: 'unknown-task', highlightObjective: 'unknown-objective', q: 'sample' },
    });
    const notice = () => wrapper.get('[data-testid="task-link-unavailable"]');
    await vi.waitFor(() => expect(notice().text()).toContain('page.tasks.shared_link.no_match'));
    expect(notice().find('[data-testid^="task-link-switch-"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="task-list"]').exists()).toBe(true);
    await notice().get('[data-slot="close"]').trigger('click');
    const query = () => wrapper.vm.$router.currentRoute.value.query;
    await vi.waitFor(() => expect(query().task).toBeUndefined());
    expect(query().highlightObjective).toBeUndefined();
    expect(query().q).toBe('sample');
  });
  it('defers deep links until cached detail readiness clears with unchanged task IDs', async () => {
    let release!: () => void;
    metadataStoreMock.fetchTaskRewardsData.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        })
    );
    // Fake timers before the revision bump also hold the bounded detail wait, so only
    // `release()` can clear readiness; the deep link then waits on the refresh debounce.
    vi.useFakeTimers();
    try {
      metadataStoreMock.tasksCoreRevision += 1;
      await nextTick();
      handleTaskQueryParamMock.mockClear();
      void wrapper.vm.$router.replace({ query: { task: defaultTask.id } });
      await vi.advanceTimersByTimeAsync(ROUTE_NAVIGATION_MS + TASK_REFRESH_DEBOUNCE_MS);
      expect(wrapper.vm.$router.currentRoute.value.query.task).toBe(defaultTask.id);
      expect(handleTaskQueryParamMock).not.toHaveBeenCalled();
      release();
      await vi.advanceTimersByTimeAsync(TASK_REFRESH_DEBOUNCE_MS);
      expect(handleTaskQueryParamMock).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
  it.each([
    'fetchTaskObjectivesData',
    'fetchTaskRewardsData',
    'ensureEditionsData',
    'fetchItemsLiteData',
  ] as const)('filters merged details before revealing the first cards (%s)', async (action) => {
    wrapper.unmount();
    updateVisibleTasksMock.mockClear();
    let finishRewards: () => void = () => {};
    metadataStoreMock[action].mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishRewards = resolve;
        })
    );
    wrapper = await mountSuspended(TasksPage, {
      global: { stubs: defaultGlobalStubs },
    });
    await flushPromises();
    expect(metadataStoreMock[action]).toHaveBeenCalled();
    expect(wrapper.find('task-loading-state-stub').exists()).toBe(true);
    expect(wrapper.find('[data-testid="task-card"]').exists()).toBe(false);
    expect(updateVisibleTasksMock).not.toHaveBeenCalled();
    finishRewards();
    await vi.waitFor(() => expect(wrapper.find('[data-testid="task-card"]').exists()).toBe(true));
    expect(updateVisibleTasksMock).toHaveBeenCalled();
  });
  it.each([true, false])(
    'keeps the loading state until the initial filter refresh finishes (has tasks: %s)',
    async (hasTasks) => {
      wrapper.unmount();
      visibleTasksRef.value = [];
      updateVisibleTasksMock.mockClear();
      let finishRefresh: () => void = () => {};
      updateVisibleTasksMock.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            finishRefresh = resolve;
          })
      );
      wrapper = await mountSuspended(TasksPage, {
        global: { stubs: defaultGlobalStubs },
      });
      await vi.waitFor(() => expect(updateVisibleTasksMock).toHaveBeenCalled());
      expect(wrapper.find('task-loading-state-stub').exists()).toBe(true);
      expect(wrapper.find('[data-testid="task-empty-state"]').exists()).toBe(false);
      visibleTasksRef.value = hasTasks ? [defaultTask] : [];
      finishRefresh();
      await vi.waitFor(() => expect(wrapper.find('task-loading-state-stub').exists()).toBe(false));
      expect(wrapper.find('[data-testid="task-card"]').exists()).toBe(hasTasks);
      expect(wrapper.find('[data-testid="task-empty-state"]').exists()).toBe(!hasTasks);
    }
  );
  it('refreshes the settled team map when only a teammate edition or prestige changes', async () => {
    const state = reactive({ gameEdition: 5, currentGameMode: 'pvp', pvp: { prestigeLevel: 1 } });
    progressStoreMock.visibleTeamStores = { self: {}, mate: { $state: state } };
    taskUserView.value = 'all';
    try {
      await mountPage('/tasks/maps');
      updateVisibleTasksMock.mockClear();
      state.gameEdition = 1;
      await vi.waitFor(() => expect(updateVisibleTasksMock).toHaveBeenCalled());
      updateVisibleTasksMock.mockClear();
      state.pvp.prestigeLevel = 2;
      await vi.waitFor(() => expect(updateVisibleTasksMock).toHaveBeenCalled());
    } finally {
      taskUserView.value = 'self';
    }
  });
  it('refreshes the settled team map when you hide only yourself', async () => {
    progressStoreMock.visibleTeamStores = { self: {}, mate: {} };
    taskUserView.value = 'all';
    const preferences = preferencesStoreMock as { teamHide?: Record<string, boolean> };
    const teamHide = reactive({ self: false });
    preferences.teamHide = teamHide;
    try {
      await mountPage('/tasks/maps');
      updateVisibleTasksMock.mockClear();
      teamHide.self = true;
      await vi.waitFor(() => expect(updateVisibleTasksMock).toHaveBeenCalled());
    } finally {
      delete preferences.teamHide;
      taskUserView.value = 'self';
    }
  });
  it('refreshes after initialization changes even when the task array is unchanged', async () => {
    metadataStoreMock.hasInitialized = false;
    await nextTick();
    expect(wrapper.find('task-loading-state-stub').exists()).toBe(true);
    updateVisibleTasksMock.mockClear();
    metadataStoreMock.hasInitialized = true;
    await vi.waitFor(() => expect(updateVisibleTasksMock).toHaveBeenCalled());
    await vi.waitFor(() => expect(wrapper.find('task-loading-state-stub').exists()).toBe(false));
    expect(wrapper.find('[data-testid="task-card"]').exists()).toBe(true);
  });
  it('ignores a filter refresh settling from an earlier metadata cycle', async () => {
    let finishOld: () => void = () => {};
    let finishCurrent: () => void = () => {};
    updateVisibleTasksMock.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishOld = resolve;
        })
    );
    metadataStoreMock.loading = true;
    await nextTick();
    updateVisibleTasksMock.mockClear();
    metadataStoreMock.loading = false;
    await vi.waitFor(() => expect(updateVisibleTasksMock).toHaveBeenCalledTimes(1));
    metadataStoreMock.loading = true;
    await nextTick();
    updateVisibleTasksMock.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishCurrent = resolve;
        })
    );
    metadataStoreMock.loading = false;
    await vi.waitFor(() => expect(updateVisibleTasksMock).toHaveBeenCalledTimes(2));
    finishOld();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(wrapper.find('task-loading-state-stub').exists()).toBe(true);
    finishCurrent();
    await vi.waitFor(() => expect(wrapper.find('[data-testid="task-card"]').exists()).toBe(true));
  });
  it('keeps the loading state across a metadata reload until the new refresh finishes', async () => {
    metadataStoreMock.loading = true;
    await nextTick();
    visibleTasksRef.value = [];
    updateVisibleTasksMock.mockClear();
    let finishRefresh: () => void = () => {};
    updateVisibleTasksMock.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishRefresh = resolve;
        })
    );
    metadataStoreMock.loading = false;
    await vi.waitFor(() => expect(updateVisibleTasksMock).toHaveBeenCalled());
    expect(wrapper.find('task-loading-state-stub').exists()).toBe(true);
    expect(wrapper.find('[data-testid="task-empty-state"]').exists()).toBe(false);
    visibleTasksRef.value = [defaultTask];
    finishRefresh();
    await vi.waitFor(() => expect(wrapper.find('[data-testid="task-card"]').exists()).toBe(true));
  });
  it('renders task cards when tasks are available', async () => {
    expect(wrapper.find('[data-testid="task-card"]').exists()).toBe(true);
  });
  it('renders task filter bar', async () => {
    expect(wrapper.find('[data-testid="task-filter"]').exists()).toBe(true);
  });
  it('uses the all status filter for graph visibility without overwriting the stored filter', async () => {
    preferencesStoreMock.getTaskPrimaryView = 'graph';
    preferencesStoreMock.getTaskSecondaryView = 'available';
    await mountPage();
    expect(updateVisibleTasksMock).toHaveBeenCalled();
    const latestCall = updateVisibleTasksMock.mock.calls.at(-1);
    expect(latestCall?.[0]).toMatchObject({
      primaryView: 'graph',
      secondaryView: 'all',
    });
    expect(preferencesStoreMock.getTaskSecondaryView).toBe('available');
  });
  it.each(['kappa', 'lightkeeper'])(
    'opens a shareable %s graph path without the trader toolbar',
    async (goal) => {
      expect(preferencesStoreMock.getTaskPrimaryView).toBe('all');
      await mountPage(`/tasks/graph?goal=${goal}&q=food`);
      await vi.waitFor(() =>
        expect(wrapper.find(`[data-testid="${goal}-path"]`).exists()).toBe(true)
      );
      expect(wrapper.get('[data-testid="task-filter"]').attributes('style')).toContain(
        'display: none'
      );
      expect(wrapper.get('nav[aria-label="page.tasks.graph.scope_label"]').text()).toContain(
        `page.tasks.graph.${goal}_path`
      );
      expect(wrapper.find('[data-testid="task-graph-narrow"]').exists()).toBe(false);
    }
  );
  it('keeps graph search but clears a previous task focus when switching scopes', async () => {
    await mountPage('/tasks/graph?q=food&task=old&focus=map&highlightObjective=old-objective');
    const nav = () => wrapper.find('nav[aria-label="page.tasks.graph.scope_label"]');
    await vi.waitFor(() => expect(nav().exists()).toBe(true));
    const button = nav().get('button:nth-child(2)');
    expect(button.text()).toBe('page.tasks.graph.kappa_path');
    expect(JSON.parse(button.attributes('data-destination')!)).toEqual({
      path: '/tasks/graph',
      query: { q: 'food', goal: 'kappa' },
    });
  });
  it('searches every status while a query is active and restores the tab on clear', async () => {
    const latestSecondaryView = () => updateVisibleTasksMock.mock.calls.at(-1)?.[0].secondaryView;
    const filterBar = () => wrapper.find('[data-testid="task-filter"]');
    const scopeHint = () => wrapper.find('[data-testid="task-search-scope-hint"]');
    expect(latestSecondaryView()).toBe('available');
    vi.useFakeTimers();
    try {
      void setSearch('saving the mole');
      await vi.advanceTimersByTimeAsync(
        ROUTE_NAVIGATION_MS + TASK_SEARCH_DEBOUNCE_MS + TASK_REFRESH_DEBOUNCE_MS
      );
      expect(latestSecondaryView()).toBe('all');
      expect(filterBar().attributes('data-active-status')).toBe('all');
      expect(scopeHint().exists()).toBe(true);
      expect(preferencesStoreMock.getTaskSecondaryView).toBe('available');
      await scopeHint().find('button').trigger('click');
      await vi.advanceTimersByTimeAsync(ROUTE_NAVIGATION_MS + TASK_REFRESH_DEBOUNCE_MS);
      expect(latestSecondaryView()).toBe('available');
      expect(filterBar().attributes('data-active-status')).toBe('available');
      expect(scopeHint().exists()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
  it('narrows only the current search to a picked tab and returns to the saved tab on clear', async () => {
    const latestSecondaryView = () => updateVisibleTasksMock.mock.calls.at(-1)?.[0].secondaryView;
    const scopeHint = () => wrapper.find('[data-testid="task-search-scope-hint"]');
    vi.useFakeTimers();
    try {
      void setSearch('mole');
      await vi.advanceTimersByTimeAsync(
        ROUTE_NAVIGATION_MS + TASK_SEARCH_DEBOUNCE_MS + TASK_REFRESH_DEBOUNCE_MS
      );
      expect(latestSecondaryView()).toBe('all');
      await wrapper.find('[data-testid="pin-status"]').trigger('click');
      await vi.advanceTimersByTimeAsync(TASK_REFRESH_DEBOUNCE_MS);
      expect(latestSecondaryView()).toBe('locked');
      expect(scopeHint().exists()).toBe(true);
      void setSearch('mol');
      await vi.advanceTimersByTimeAsync(
        ROUTE_NAVIGATION_MS + TASK_SEARCH_DEBOUNCE_MS + TASK_REFRESH_DEBOUNCE_MS
      );
      expect(latestSecondaryView()).toBe('locked');
      await scopeHint().find('button').trigger('click');
      await vi.advanceTimersByTimeAsync(ROUTE_NAVIGATION_MS + TASK_REFRESH_DEBOUNCE_MS);
      expect(latestSecondaryView()).toBe('available');
      expect(preferencesStoreMock.getTaskSecondaryView).toBe('available');
    } finally {
      vi.useRealTimers();
    }
  });
  it('keeps initial task slice when tasks arrive after mount', async () => {
    visibleTasksRef.value = [];
    await mountPage();
    visibleTasksRef.value = Array.from({ length: 20 }, (_value, index) =>
      createDefaultTask({
        id: `task-${index + 1}`,
        name: `Task ${index + 1}`,
      })
    );
    await nextTick();
    expect(wrapper.findAll('[data-testid="task-card"]')).toHaveLength(8);
  });
  it('shows hidden-tasks footer action in map section and can show hidden tasks', async () => {
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    preferencesStoreMock.getHideCompletedMapObjectives = true;
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    await mountPage();
    const toggleButton = wrapper.find(
      'button[aria-label="page.tasks.map.map_complete_tasks_toggle_show"]'
    );
    expect(toggleButton.exists()).toBe(true);
    await toggleButton.trigger('click');
    expect(preferencesStoreMock.setHideCompletedMapObjectives).toHaveBeenCalledWith(false);
  });
  it('collapses and expands the map task list independently of the map panel', async () => {
    visibleTasksRef.value = [mapTask, globalTask];
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    await mountPage();
    const toggle = wrapper.get('[data-testid="map-task-expansion"]');
    expect(toggle.text()).toContain('page.tasks.collapse_all');
    await toggle.trigger('click');
    expect(toggle.text()).toContain('page.tasks.expand_all');
    expect(wrapper.findAll('[data-testid="task-card"][aria-expanded="false"]')).toHaveLength(2);
    await wrapper.get('[data-testid="task-card"]').trigger('click');
    expect(toggle.text()).toContain('page.tasks.collapse_all');
    expect(wrapper.findAll('[data-testid="task-card"][aria-expanded="true"]')).toHaveLength(1);
    const panel = wrapper.get('[data-testid="map-panel-toggle"]');
    expect(panel.attributes('aria-expanded')).toBe('true');
    await panel.trigger('click');
    expect(panel.attributes('aria-expanded')).toBe('false');
    await toggle.trigger('click');
    expect(panel.attributes('aria-expanded')).toBe('false');
    await toggle.trigger('click');
    expect(panel.attributes('aria-expanded')).toBe('false');
    expect(toggle.text()).toContain('page.tasks.collapse_all');
    expect(wrapper.findAll('[data-testid="task-card"][aria-expanded="true"]')).toHaveLength(2);
    visibleTasksRef.value = [mapTask];
    await vi.waitFor(() =>
      expect(wrapper.find('[data-testid="map-task-expansion"]').exists()).toBe(false)
    );
  });
  it('keeps newly listed cards collapsed until focused or the map changes', async () => {
    const map = ref('map-1');
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = map as unknown as string;
    visibleTasksRef.value = [mapTask, globalTask];
    await mountPage();
    await wrapper.get('[data-testid="map-task-expansion"]').trigger('click');
    visibleTasksRef.value = [mapTask, globalTask, defaultTask];
    await vi.waitFor(() => expect(wrapper.findAll('[data-testid="task-card"]')).toHaveLength(3));
    expect(wrapper.findAll('[data-testid="task-card"][aria-expanded="false"]')).toHaveLength(3);
    focusedTaskRef.value = defaultTask;
    await nextTick();
    expect(
      wrapper
        .get('[data-testid="focused-task-section"] [data-testid="task-card"]')
        .attributes('aria-expanded')
    ).toBe('true');
    map.value = 'map-2';
    await nextTick();
    expect(wrapper.findAll('[data-testid="task-card"][aria-expanded="true"]')).toHaveLength(3);
  });
  it('keeps hidden cards independent of the main map list', async () => {
    const hidden = ref<string[]>([]);
    preferencesStoreMock.getHiddenTaskIds = hidden as unknown as string[];
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    visibleTasksRef.value = [mapTask, globalTask, defaultTask];
    await mountPage();
    const toggle = wrapper.get('[data-testid="map-task-expansion"]');
    await toggle.trigger('click');
    hidden.value = [mapTask.id];
    await nextTick();
    await wrapper.get('[data-testid="user-hidden-tasks-toggle"]').trigger('click');
    const card = wrapper.get('[data-testid="user-hidden-tasks-section"] [data-testid="task-card"]');
    expect(card.attributes('aria-expanded')).toBe('true');
    await card.trigger('click');
    await toggle.trigger('click');
    expect(card.attributes('aria-expanded')).toBe('false');
    hidden.value = [];
    await nextTick();
    expect(wrapper.findAll('[data-testid="task-card"][aria-expanded="true"]')).toHaveLength(3);
  });
  it('expands the map panel by default on the map view', async () => {
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    await mountPage();
    const toggleButton = wrapper.find('[data-testid="map-panel-toggle"]');
    expect(toggleButton.attributes('aria-expanded')).toBe('true');
  });
  it('collapses and expands the map panel from the map header toggle', async () => {
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    await mountPage();
    const toggleButton = wrapper.find('[data-testid="map-panel-toggle"]');
    expect(toggleButton.exists()).toBe(true);
    expect(toggleButton.attributes('aria-expanded')).toBe('true');
    await toggleButton.trigger('click');
    await nextTick();
    expect(toggleButton.attributes('aria-expanded')).toBe('false');
    await toggleButton.trigger('click');
    await nextTick();
    expect(toggleButton.attributes('aria-expanded')).toBe('true');
  });
  it('restores the saved map panel expanded state', async () => {
    localStorage.setItem(STORAGE_KEYS.tasksMapPanelExpanded, 'true');
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    await mountPage();
    const toggleButton = wrapper.find('[data-testid="map-panel-toggle"]');
    expect(toggleButton.attributes('aria-expanded')).toBe('true');
  });
  it('expands the map panel when jumping to a map objective from a collapsed state', async () => {
    localStorage.setItem(STORAGE_KEYS.tasksMapPanelExpanded, 'false');
    const TaskCardJumpStub = defineComponent({
      setup() {
        const jumpToMapObjective = inject(jumpToMapObjectiveKey, null);
        return {
          jumpToMapObjective,
        };
      },
      template:
        '<button data-testid="jump-to-map-objective" @click="jumpToMapObjective?.(\'obj-1\')">Jump</button>',
    });
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    wrapper?.unmount();
    wrapper = await mountSuspended(TasksPage, {
      route: '/tasks/maps',
      global: {
        stubs: {
          ...defaultGlobalStubs,
          TaskCard: TaskCardJumpStub,
        },
      },
    });
    await vi.waitFor(() => expect(wrapper.find('task-loading-state-stub').exists()).toBe(false));
    const toggleButton = wrapper.find('[data-testid="map-panel-toggle"]');
    expect(toggleButton.attributes('aria-expanded')).toBe('false');
    const jumpButton = wrapper.find('[data-testid="jump-to-map-objective"]');
    expect(jumpButton.exists()).toBe(true);
    await jumpButton.trigger('click');
    await nextTick();
    expect(toggleButton.attributes('aria-expanded')).toBe('true');
  });
  it('opens both task maps with extracts following the saved preference', async () => {
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    preferencesStoreMock.getShowMapExtracts = false;
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    await mountPage();
    expect(wrapper.get('[data-testid="leaflet-map"]').attributes('data-show-extracts')).toBe(
      'false'
    );
    await wrapper.find('[data-testid="map-fullscreen-toggle"]').trigger('click');
    await flushTransition();
    const fullscreenMap = wrapper.get(
      '[data-testid="map-fullscreen-overlay"] [data-testid="leaflet-map"]'
    );
    expect(fullscreenMap.attributes('data-show-extracts')).toBe('false');
  });
  it('opens and closes the map full screen overlay', async () => {
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    const panelViewState = { center: [55.7558, 37.6173] as [number, number], zoom: 12 };
    leafletGetViewStateSpy.mockReturnValue(panelViewState);
    await mountPage();
    expect(wrapper.find('[data-testid="map-fullscreen-overlay"]').exists()).toBe(false);
    await wrapper.find('[data-testid="map-fullscreen-toggle"]').trigger('click');
    await flushTransition();
    expect(wrapper.find('[data-testid="map-fullscreen-overlay"]').exists()).toBe(true);
    const fullscreenMap = wrapper.find(
      '[data-testid="map-fullscreen-overlay"] [data-testid="leaflet-map"]'
    );
    expect(fullscreenMap.attributes('data-initial-view')).toBe(JSON.stringify(panelViewState));
    expect(fullscreenMap.attributes('data-can-cleanup')).toBe('true');
    expect(
      wrapper
        .get('#tasks-map-panel-content [data-testid="leaflet-map"]')
        .attributes('data-can-cleanup')
    ).toBe('false');
    const overlayViewState = { center: [59.939, 30.315] as [number, number], zoom: 14 };
    leafletGetViewStateSpy.mockReturnValue(overlayViewState);
    const exitButton = wrapper.find('[data-testid="map-fullscreen-exit"]');
    expect(exitButton.exists()).toBe(true);
    await exitButton.trigger('click');
    await flushTransition();
    expect(wrapper.find('[data-testid="map-fullscreen-overlay"]').exists()).toBe(false);
    expect(leafletSetViewStateSpy).toHaveBeenCalledWith(overlayViewState);
  });
  it('carries the inline map floor into the full screen overlay', async () => {
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    leafletGetFloorSpy.mockReturnValue('3rd Floor');
    await mountPage();
    await wrapper.find('[data-testid="map-fullscreen-toggle"]').trigger('click');
    await flushTransition();
    const fullscreenMap = wrapper.find(
      '[data-testid="map-fullscreen-overlay"] [data-testid="leaflet-map"]'
    );
    expect(fullscreenMap.attributes('data-initial-floor')).toBe('3rd Floor');
  });
  it('restores the full screen floor onto the inline map on close', async () => {
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    leafletGetFloorSpy.mockReturnValue('Ground Level');
    await mountPage();
    await wrapper.find('[data-testid="map-fullscreen-toggle"]').trigger('click');
    await flushTransition();
    leafletGetFloorSpy.mockReturnValue('2nd Floor');
    await wrapper.find('[data-testid="map-fullscreen-exit"]').trigger('click');
    await flushTransition();
    expect(wrapper.find('[data-testid="map-fullscreen-overlay"]').exists()).toBe(false);
    expect(leafletSetFloorSpy).toHaveBeenCalledWith('2nd Floor');
  });
  it('closes the map full screen overlay from the in-map control', async () => {
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    await mountPage();
    await wrapper.find('[data-testid="map-fullscreen-toggle"]').trigger('click');
    await flushTransition();
    const overlayToggle = wrapper.find(
      '[data-testid="map-fullscreen-overlay"] [data-testid="map-fullscreen-toggle"]'
    );
    expect(overlayToggle.exists()).toBe(true);
    await overlayToggle.trigger('click');
    await flushTransition();
    expect(wrapper.find('[data-testid="map-fullscreen-overlay"]').exists()).toBe(false);
  });
  it('keeps the map full screen control mounted while the map panel is collapsed', async () => {
    localStorage.setItem(STORAGE_KEYS.tasksMapPanelExpanded, 'false');
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    await mountPage();
    const toggleButton = wrapper.find('[data-testid="map-panel-toggle"]');
    expect(toggleButton.attributes('aria-expanded')).toBe('false');
    const panelContent = wrapper.find('#tasks-map-panel-content');
    expect(panelContent.attributes('style')).toContain('display: none');
    expect(panelContent.find('[data-testid="map-fullscreen-toggle"]').exists()).toBe(true);
    expect(panelContent.get('[data-testid="leaflet-map"]').attributes('data-can-cleanup')).toBe(
      'false'
    );
    await toggleButton.trigger('click');
    await flushTransition();
    expect(toggleButton.attributes('aria-expanded')).toBe('true');
    expect(wrapper.find('#tasks-map-panel-content').attributes('style') ?? '').not.toContain(
      'display: none'
    );
  });
  it('moves focus into the full screen overlay and restores it on close', async () => {
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    await mountAttachedPage();
    const fullscreenToggle = wrapper.find('[data-testid="map-fullscreen-toggle"]');
    fullscreenToggle.element.focus();
    await fullscreenToggle.trigger('click');
    await flushTransition();
    const overlay = wrapper.find('[data-testid="map-fullscreen-overlay"]');
    expect(overlay.exists()).toBe(true);
    const exitButton = wrapper.find('[data-testid="map-fullscreen-exit"]');
    expect(document.activeElement).toBe(exitButton.element);
    const overlayMapToggle = wrapper.find(
      '[data-testid="map-fullscreen-overlay"] [data-testid="map-fullscreen-toggle"]'
    );
    expect(overlayMapToggle.exists()).toBe(true);
    const raidClock = wrapper.get('[data-testid="map-fullscreen-raid-clock"] button');
    raidClock.element.focus();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true }));
    expect(document.activeElement).toBe(overlayMapToggle.element);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    expect(document.activeElement).toBe(raidClock.element);
    // Narrow screens hide the clock, so the loop starts at the exit button instead.
    raidClock.element.checkVisibility = () => false;
    exitButton.element.focus();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true }));
    expect(document.activeElement).toBe(overlayMapToggle.element);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    expect(document.activeElement).toBe(exitButton.element);
    await exitButton.trigger('click');
    await flushTransition();
    expect(wrapper.find('[data-testid="map-fullscreen-overlay"]').exists()).toBe(false);
    expect(document.activeElement).toBe(fullscreenToggle.element);
  });
  it('keeps both raid times outside the map title when the panel is expanded or collapsed', async () => {
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    await mountPage();
    const title = wrapper.get('[data-testid="map-panel-toggle"]');
    const checkClock = () => {
      const clock = wrapper.get('[data-testid="map-raid-clock"]');
      expect(title.element.contains(clock.element)).toBe(false);
      expect(clock.isVisible()).toBe(true);
      expect(clock.text().match(/\d{2}:\d{2}:\d{2}/g)).toEqual(['12:00:00', '00:00:00']);
    };
    checkClock();
    await title.trigger('click');
    await flushTransition();
    expect(title.attributes('aria-expanded')).toBe('false');
    checkClock();
  });
  it('names the map heading after the map and pairs both disclosure controls', async () => {
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    await mountPage();
    const headerToggle = wrapper.find('[data-testid="map-panel-toggle"]');
    expect(headerToggle.attributes('aria-label')).toBeUndefined();
    expect(headerToggle.text()).toContain('Map One');
    const collapseToggle = wrapper.find('[data-testid="map-collapse-toggle"]');
    expect(collapseToggle.attributes('aria-expanded')).toBe(
      headerToggle.attributes('aria-expanded')
    );
    expect(collapseToggle.attributes('aria-controls')).toBe('tasks-map-panel-content');
    await collapseToggle.trigger('click');
    await flushTransition();
    expect(headerToggle.attributes('aria-expanded')).toBe('false');
    expect(collapseToggle.attributes('aria-expanded')).toBe('false');
  });
  it('marks background content inert while the full screen map is open', async () => {
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    await mountAttachedPage();
    await wrapper.find('[data-testid="map-fullscreen-toggle"]').trigger('click');
    await flushTransition();
    const overlay = wrapper.find('[data-testid="map-fullscreen-overlay"]');
    expect(overlay.exists()).toBe(true);
    const panelToggleElement = wrapper.find('[data-testid="map-panel-toggle"]').element;
    expect(isInsideInertSubtree(panelToggleElement)).toBe(true);
    expect(isInsideInertSubtree(overlay.element)).toBe(false);
    await wrapper.find('[data-testid="map-fullscreen-exit"]').trigger('click');
    await flushTransition();
    expect(isInsideInertSubtree(panelToggleElement)).toBe(false);
  });
  it('leaves focus alone while a portalled popover is open in full screen', async () => {
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    await mountAttachedPage();
    await wrapper.find('[data-testid="map-fullscreen-toggle"]').trigger('click');
    await flushTransition();
    const popover = document.createElement('div');
    popover.setAttribute('data-reka-popper-content-wrapper', '');
    const popoverInput = document.createElement('button');
    popover.appendChild(popoverInput);
    document.body.appendChild(popover);
    popoverInput.focus();
    expect(document.activeElement).toBe(popoverInput);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    expect(document.activeElement).toBe(popoverInput);
    popover.remove();
  });
  it('keeps full screen open when Escape was already handled by a nested control', async () => {
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    await mountAttachedPage();
    await wrapper.find('[data-testid="map-fullscreen-toggle"]').trigger('click');
    await flushTransition();
    const handledEscape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    handledEscape.preventDefault();
    window.dispatchEvent(handledEscape);
    await flushTransition();
    expect(wrapper.find('[data-testid="map-fullscreen-overlay"]').exists()).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    await flushTransition();
    expect(wrapper.find('[data-testid="map-fullscreen-overlay"]').exists()).toBe(false);
  });
  it('lets an open popover consume Escape before closing full screen', async () => {
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    await mountAttachedPage();
    await wrapper.find('[data-testid="map-fullscreen-toggle"]').trigger('click');
    await flushTransition();
    const popover = document.createElement('div');
    popover.setAttribute('data-reka-popper-content-wrapper', '');
    popover.innerHTML = '<div role="dialog" data-state="open"></div>';
    document.body.appendChild(popover);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    await flushTransition();
    expect(wrapper.find('[data-testid="map-fullscreen-overlay"]').exists()).toBe(true);
    popover.remove();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    await flushTransition();
    expect(wrapper.find('[data-testid="map-fullscreen-overlay"]').exists()).toBe(false);
  });
  it('keeps raid tracking active across map, mode, and route changes', async () => {
    const selectedMap = ref('map-1');
    const view = ref('maps');
    const previousProperties = Object.getOwnPropertyDescriptors(preferencesStoreMock);
    Object.defineProperties(preferencesStoreMock, {
      getTaskPrimaryView: { get: () => view.value, set: (next: string) => (view.value = next) },
      getTaskMapView: { get: () => selectedMap.value },
    });
    metadataStoreMock.mapsWithSvg = [
      { id: 'map-1', name: 'Map One' },
      { id: 'map-2', name: 'Map Two' },
    ];
    const picker = vi.fn(async () => ({ values: async function* () {} }));
    vi.stubGlobal('showDirectoryPicker', picker);
    captureRaidSession.mockClear();
    try {
      await mountPage('/tasks/maps');
      await wrapper.get('[data-testid="start-raid-position"]').trigger('click');
      await flushPromises();
      const session = captureRaidSession.mock.lastCall![0];
      expect(session.status.value).toBe('watching');
      session.setFollow(true);
      selectedMap.value = 'map-2';
      // Let the queued map navigation finish before navigating away from the task map.
      await vi.waitFor(() => expect(wrapper.vm.$router.currentRoute.value.query.map).toBe('map-2'));
      expect(session.status.value).toBe('watching');
      expect(session.follow.value).toBe(true);
      expect(picker).toHaveBeenCalledOnce();
      metadataStoreMock.currentGameMode = 'pve';
      await nextTick();
      expect(session.status.value).toBe('watching');
      await wrapper.vm.$router.replace('/tasks');
      await vi.waitFor(() =>
        expect(wrapper.find('[data-testid="start-raid-position"]').exists()).toBe(false)
      );
      expect(session.status.value).toBe('watching');
      expect(picker).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
      Object.defineProperties(preferencesStoreMock, {
        getTaskPrimaryView: previousProperties.getTaskPrimaryView,
        getTaskMapView: previousProperties.getTaskMapView,
      });
    }
  });
  it('closes full screen and skips the view restore when the map view is left', async () => {
    const mapViewRef = ref('map-1');
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = mapViewRef as unknown as string;
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    leafletGetViewStateSpy.mockReturnValue({ center: [1, 2], zoom: 3 });
    leafletGetFloorSpy.mockReturnValue('Ground Level');
    await mountAttachedPage();
    await wrapper.find('[data-testid="map-fullscreen-toggle"]').trigger('click');
    await flushTransition();
    const panelToggleElement = wrapper.find('[data-testid="map-panel-toggle"]').element;
    expect(isInsideInertSubtree(panelToggleElement)).toBe(true);
    mapViewRef.value = 'all';
    await flushTransition();
    expect(wrapper.find('[data-testid="map-fullscreen-overlay"]').exists()).toBe(false);
    expect(leafletSetViewStateSpy).not.toHaveBeenCalled();
    expect(leafletSetFloorSpy).not.toHaveBeenCalled();
    expect(isInsideInertSubtree(panelToggleElement)).toBe(false);
  });
  it('shows re-hide footer action in map section when hidden tasks are visible', async () => {
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    preferencesStoreMock.getHideCompletedMapObjectives = false;
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    await mountPage();
    const toggleButton = wrapper.find(
      'button[aria-label="page.tasks.map.map_complete_tasks_toggle_hide"]'
    );
    expect(toggleButton.exists()).toBe(true);
    await toggleButton.trigger('click');
    expect(preferencesStoreMock.setHideCompletedMapObjectives).toHaveBeenCalledWith(true);
  });
  it('hides map hidden-count notice when search excludes hidden tasks', async () => {
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    preferencesStoreMock.getHideCompletedMapObjectives = true;
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    mapTaskCountsMock.withoutHide = 2;
    mapTaskCountsMock.withHide = 1;
    await mountPage();
    const mapVisibilitySelector =
      'button[aria-label="page.tasks.map.map_complete_tasks_toggle_show"]';
    expect(wrapper.find(mapVisibilitySelector).exists()).toBe(true);
    vi.useFakeTimers();
    try {
      void setSearch('no-match-query');
      await vi.advanceTimersByTimeAsync(ROUTE_NAVIGATION_MS + TASK_SEARCH_DEBOUNCE_MS);
      await nextTick();
      expect(wrapper.find(mapVisibilitySelector).exists()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
  it('shows map tasks first and then global tasks in map view', async () => {
    visibleTasksRef.value = [mapTask, globalTask];
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    preferencesStoreMock.getHideGlobalTasks = false;
    isGlobalTaskMock.mockImplementation((task: Task) => task.id === 'task-global');
    await mountPage();
    expect(
      wrapper
        .findAll('[data-testid="task-card"]')
        .map((item: { text: () => string }) => item.text())
    ).toEqual(['task-map', 'task-global']);
    expect(wrapper.text()).toContain('page.tasks.global_tasks_section');
  });
  it('does not show global section when global tasks are disabled', async () => {
    visibleTasksRef.value = [mapTask];
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    preferencesStoreMock.getHideGlobalTasks = true;
    isGlobalTaskMock.mockImplementation((task: Task) => task.id === 'task-global');
    await mountPage();
    expect(wrapper.text()).not.toContain('page.tasks.global_tasks_section');
  });
  it('keeps story guidance alongside an available essential task only for the selected trader', async () => {
    visibleTasksRef.value = [{ ...mapTask, id: 'starter', traderTaskGroup: 0 }];
    preferencesStoreMock.getTaskPrimaryView = 'traders';
    preferencesStoreMock.getTaskTraderView = 'therapist';
    await mountPage();
    expect(wrapper.get('[data-testid="task-card"]').text()).toBe('starter');
    expect(wrapper.get('[data-testid="trader-story"]').text()).toBe('therapist');
    preferencesStoreMock.getTaskSecondaryView = 'completed';
    await mountPage('/traders/tasks?status=completed');
    expect(preferencesStoreMock.getTaskSecondaryView).toBe('completed');
    expect(wrapper.find('[data-testid="trader-story"]').exists()).toBe(false);
  });
  it('sections the trader view like the in-game task list', async () => {
    visibleTasksRef.value = [
      { ...mapTask, id: 'task-essential', traderTaskGroup: 0 },
      { ...mapTask, id: 'task-unknown' },
      { ...mapTask, id: 'task-ll2', traderTaskGroup: 2 },
      { ...mapTask, id: 'task-ll1', traderTaskGroup: 1 },
    ];
    preferencesStoreMock.getTaskPrimaryView = 'traders';
    await mountPage();
    expect(
      wrapper
        .findAll('[data-testid^="trader-task-section-"]')
        .map((section: { attributes: (name: string) => string }) =>
          section.attributes('data-testid')
        )
    ).toEqual([
      'trader-task-section-ll1',
      'trader-task-section-ll2',
      'trader-task-section-essential',
      'trader-task-section-other',
    ]);
    expect(
      wrapper
        .findAll('[data-testid="task-card"]')
        .map((item: { text: () => string }) => item.text())
    ).toEqual(['task-ll1', 'task-ll2', 'task-essential', 'task-unknown']);
  });
  it('collapses loyalty tiers independently to reveal essential tasks and remembers state per mode and trader', async () => {
    visibleTasksRef.value = [
      ...Array.from({ length: 4 }, (_, index) => ({
        ...mapTask,
        id: `task-ll3-${index + 1}`,
        traderTaskGroup: 3 as const,
      })),
      ...Array.from({ length: 4 }, (_, index) => ({
        ...mapTask,
        id: `task-ll4-${index + 1}`,
        traderTaskGroup: 4 as const,
      })),
      { ...mapTask, id: 'task-essential', traderTaskGroup: 0 as const },
    ];
    preferencesStoreMock.getTaskPrimaryView = 'traders';
    preferencesStoreMock.getTaskTraderView = 'prapor';
    metadataStoreMock.currentGameMode = 'pvp';
    await mountPage();
    // Initial batch (8) fills LL3 + LL4; Essential is paginated until tiers collapse or load more.
    expect(wrapper.find('[data-testid="trader-task-section-essential"]').exists()).toBe(false);
    const ll3Toggle = wrapper.get('[data-testid="trader-section-toggle-ll3"]');
    const ll4Toggle = wrapper.get('[data-testid="trader-section-toggle-ll4"]');
    expect(ll3Toggle.attributes('aria-expanded')).toBe('true');
    expect(ll4Toggle.attributes('aria-expanded')).toBe('true');
    await ll3Toggle.trigger('click');
    await ll4Toggle.trigger('click');
    expect(ll3Toggle.attributes('aria-expanded')).toBe('false');
    expect(ll4Toggle.attributes('aria-expanded')).toBe('false');
    expect(wrapper.find('[data-testid="trader-task-section-essential"]').exists()).toBe(true);
    expect(
      wrapper
        .findAll('[data-testid="task-card"]')
        .map((item: { text: () => string }) => item.text())
    ).toEqual(['task-essential']);
    // Switching to another mode or trader starts expanded with no cross-mode surprise.
    metadataStoreMock.currentGameMode = 'pve';
    await nextTick();
    expect(
      wrapper.get('[data-testid="trader-section-toggle-ll3"]').attributes('aria-expanded')
    ).toBe('true');
    metadataStoreMock.currentGameMode = 'seasonal';
    await nextTick();
    expect(
      wrapper.get('[data-testid="trader-section-toggle-ll3"]').attributes('aria-expanded')
    ).toBe('true');
    metadataStoreMock.currentGameMode = 'pvp';
    await nextTick();
    expect(
      wrapper.get('[data-testid="trader-section-toggle-ll3"]').attributes('aria-expanded')
    ).toBe('false');
    // Expanding LL3 immediately reveals its cards.
    await wrapper.get('[data-testid="trader-section-toggle-ll3"]').trigger('click');
    expect(
      wrapper.get('[data-testid="trader-section-toggle-ll3"]').attributes('aria-expanded')
    ).toBe('true');
    expect(
      wrapper
        .findAll('[data-testid="task-card"]')
        .map((item: { text: () => string }) => item.text())
    ).toEqual(['task-ll3-1', 'task-ll3-2', 'task-ll3-3', 'task-ll3-4', 'task-essential']);
  });
  it('keeps focused deep-linked tasks visible even when their loyalty tier is collapsed', async () => {
    const focused = createDefaultTask({ id: 'task-ll4-focus', traderTaskGroup: 4 });
    visibleTasksRef.value = [
      focused,
      createDefaultTask({ id: 'task-ll4-other', traderTaskGroup: 4 }),
      createDefaultTask({ id: 'task-essential', traderTaskGroup: 0 }),
    ];
    focusedTaskRef.value = focused;
    preferencesStoreMock.getTaskPrimaryView = 'traders';
    preferencesStoreMock.getTaskTraderView = 'prapor';
    metadataStoreMock.currentGameMode = 'pvp';
    localStorage.setItem(
      STORAGE_KEYS.tasksCollapsedTraderSections,
      JSON.stringify({ 'pvp:prapor': ['ll4'] })
    );
    await mountPage();
    expect(wrapper.find('[data-testid="focused-task-section"]').exists()).toBe(true);
    expect(
      wrapper.get('[data-testid="trader-section-toggle-ll4"]').attributes('aria-expanded')
    ).toBe('false');
    expect(
      wrapper
        .findAll('[data-testid="task-card"]')
        .map((item: { text: () => string }) => item.text())
    ).toEqual(['task-ll4-focus', 'task-essential']);
  });
  it('keeps loading past the first batch when 9+ pinned tasks have no unpinned trader tasks', async () => {
    const pinned = Array.from({ length: 9 }, (_, index) =>
      createDefaultTask({ id: `pin-${index + 1}`, traderTaskGroup: 1 })
    );
    visibleTasksRef.value = pinned;
    preferencesStoreMock.getTaskPrimaryView = 'traders';
    preferencesStoreMock.getTaskTraderView = 'prapor';
    preferencesStoreMock.getPinnedTaskIds = pinned.map((entry) => entry.id);
    metadataStoreMock.currentGameMode = 'pvp';
    await mountPage();
    expect(wrapper.findAll('[data-testid="task-card"]')).toHaveLength(8);
    expect(latestInfiniteScrollEnabled?.value).toBe(true);
    latestLoadMoreTasks?.();
    await nextTick();
    expect(
      wrapper
        .findAll('[data-testid="task-card"]')
        .map((item: { text: () => string }) => item.text())
    ).toEqual(pinned.map((entry) => entry.id));
    expect(latestInfiniteScrollEnabled?.value).toBe(false);
  });
  it('keeps collapsed controls reachable beyond a partially loaded loyalty tier', async () => {
    const ll1 = Array.from({ length: 9 }, (_, index) =>
      createDefaultTask({ id: `ll1-${index}`, traderTaskGroup: 1 })
    );
    visibleTasksRef.value = [
      ...ll1,
      createDefaultTask({ id: 'll2', traderTaskGroup: 2 }),
      createDefaultTask({ id: 'll3', traderTaskGroup: 3 }),
      createDefaultTask({ id: 'll4', traderTaskGroup: 4 }),
      createDefaultTask({ id: 'essential', traderTaskGroup: 0 }),
    ];
    preferencesStoreMock.getTaskPrimaryView = 'traders';
    preferencesStoreMock.getTaskTraderView = 'prapor';
    metadataStoreMock.currentGameMode = 'pvp';
    localStorage.setItem(
      STORAGE_KEYS.tasksCollapsedTraderSections,
      JSON.stringify({ 'pvp:prapor': ['ll2', 'll4'] })
    );
    await mountPage();
    const cards = () =>
      wrapper
        .findAll('[data-testid="task-card"]')
        .map((item: { text: () => string }) => item.text());
    expect(cards()).toEqual(ll1.slice(0, 8).map((entry) => entry.id));
    expect(latestInfiniteScrollEnabled?.value).toBe(true);
    const ll2 = wrapper.get('[data-testid="trader-section-toggle-ll2"]');
    const ll4 = wrapper.get('[data-testid="trader-section-toggle-ll4"]');
    expect(ll2.attributes('aria-expanded')).toBe('false');
    expect(ll4.attributes('aria-expanded')).toBe('false');
    expect(wrapper.find('[data-testid="trader-section-toggle-ll3"]').exists()).toBe(false);
    await ll4.trigger('click');
    expect(ll4.attributes('aria-expanded')).toBe('true');
    expect(cards()).toEqual([...ll1.map((entry) => entry.id), 'll3', 'll4']);
    expect(latestInfiniteScrollEnabled?.value).toBe(true);
    latestLoadMoreTasks?.();
    await nextTick();
    expect(cards()).toEqual([...ll1.map((entry) => entry.id), 'll3', 'll4', 'essential']);
    expect(latestInfiniteScrollEnabled?.value).toBe(false);
  });
  it('loads all 9+ pinned tasks before rendering collapsed-only unpinned loyalty tiers', async () => {
    const pinned = Array.from({ length: 9 }, (_, index) =>
      createDefaultTask({ id: `pin-${index + 1}`, traderTaskGroup: 1 })
    );
    const collapsedLl3 = Array.from({ length: 3 }, (_, index) =>
      createDefaultTask({ id: `ll3-${index + 1}`, traderTaskGroup: 3 })
    );
    visibleTasksRef.value = [...pinned, ...collapsedLl3];
    preferencesStoreMock.getTaskPrimaryView = 'traders';
    preferencesStoreMock.getTaskTraderView = 'prapor';
    preferencesStoreMock.getPinnedTaskIds = pinned.map((entry) => entry.id);
    metadataStoreMock.currentGameMode = 'pvp';
    localStorage.setItem(
      STORAGE_KEYS.tasksCollapsedTraderSections,
      JSON.stringify({ 'pvp:prapor': ['ll3'] })
    );
    await mountPage();
    expect(wrapper.findAll('[data-testid="task-card"]')).toHaveLength(8);
    expect(wrapper.find('[data-testid="trader-section-toggle-ll3"]').exists()).toBe(false);
    expect(latestInfiniteScrollEnabled?.value).toBe(true);
    latestLoadMoreTasks?.();
    await nextTick();
    expect(
      wrapper
        .findAll('[data-testid="task-card"]')
        .map((item: { text: () => string }) => item.text())
    ).toEqual(pinned.map((entry) => entry.id));
    expect(
      wrapper.get('[data-testid="trader-section-toggle-ll3"]').attributes('aria-expanded')
    ).toBe('false');
    expect(latestInfiniteScrollEnabled?.value).toBe(false);
  });
  it('paginates 9+ pinned tasks with mixed collapsed and expanded trader groups without hiding pinned tasks', async () => {
    const pinned = Array.from({ length: 9 }, (_, index) =>
      createDefaultTask({ id: `pin-${index + 1}`, traderTaskGroup: 1 })
    );
    const ll2 = Array.from({ length: 4 }, (_, index) =>
      createDefaultTask({ id: `ll2-${index + 1}`, traderTaskGroup: 2 })
    );
    const ll3 = Array.from({ length: 5 }, (_, index) =>
      createDefaultTask({ id: `ll3-${index + 1}`, traderTaskGroup: 3 })
    );
    const ll4 = Array.from({ length: 4 }, (_, index) =>
      createDefaultTask({ id: `ll4-${index + 1}`, traderTaskGroup: 4 })
    );
    const essential = Array.from({ length: 4 }, (_, index) =>
      createDefaultTask({ id: `ess-${index + 1}`, traderTaskGroup: 0 })
    );
    visibleTasksRef.value = [...pinned, ...ll2, ...ll3, ...ll4, ...essential];
    preferencesStoreMock.getTaskPrimaryView = 'traders';
    preferencesStoreMock.getTaskTraderView = 'prapor';
    preferencesStoreMock.getPinnedTaskIds = pinned.map((entry) => entry.id);
    metadataStoreMock.currentGameMode = 'pvp';
    localStorage.setItem(
      STORAGE_KEYS.tasksCollapsedTraderSections,
      JSON.stringify({ 'pvp:prapor': ['ll2', 'll4'] })
    );
    await mountPage();
    // Batch 1 (8): first 8 pinned tasks only; unpinned collapsed tiers wait for remaining pinned tasks.
    expect(wrapper.findAll('[data-testid="task-card"]')).toHaveLength(8);
    expect(wrapper.find('[data-testid="trader-section-toggle-ll2"]').exists()).toBe(false);
    expect(latestInfiniteScrollEnabled?.value).toBe(true);
    // Batch 2 (16): all 9 pinned + collapsed LL2 (0) + 5 LL3 + collapsed LL4 (0) + 2 of 4 Essential.
    latestLoadMoreTasks?.();
    await nextTick();
    expect(
      wrapper
        .findAll('[data-testid="task-card"]')
        .map((item: { text: () => string }) => item.text())
    ).toEqual([
      ...pinned.map((entry) => entry.id),
      ...ll3.map((entry) => entry.id),
      'ess-1',
      'ess-2',
    ]);
    expect(
      wrapper.get('[data-testid="trader-section-toggle-ll2"]').attributes('aria-expanded')
    ).toBe('false');
    expect(
      wrapper.get('[data-testid="trader-section-toggle-ll4"]').attributes('aria-expanded')
    ).toBe('false');
    expect(latestInfiniteScrollEnabled?.value).toBe(true);
    // Batch 3 (24): remaining 2 Essential cards load and pagination finishes.
    latestLoadMoreTasks?.();
    await nextTick();
    expect(
      wrapper
        .findAll('[data-testid="task-card"]')
        .map((item: { text: () => string }) => item.text())
    ).toEqual([
      ...pinned.map((entry) => entry.id),
      ...ll3.map((entry) => entry.id),
      ...essential.map((entry) => entry.id),
    ]);
    expect(latestInfiniteScrollEnabled?.value).toBe(false);
    // Expanding LL2 keeps all 9 pinned tasks visible and immediately reveals LL2's 4 cards.
    await wrapper.get('[data-testid="trader-section-toggle-ll2"]').trigger('click');
    await nextTick();
    expect(
      wrapper.get('[data-testid="trader-section-toggle-ll2"]').attributes('aria-expanded')
    ).toBe('true');
    expect(
      wrapper
        .findAll('[data-testid="task-card"]')
        .map((item: { text: () => string }) => item.text())
    ).toEqual([
      ...pinned.map((entry) => entry.id),
      ...ll2.map((entry) => entry.id),
      ...ll3.map((entry) => entry.id),
      ...essential.map((entry) => entry.id),
    ]);
  });
  it('loads every trader task when the focused task is outside the selected trader list', async () => {
    const listed = Array.from({ length: 9 }, (_, index) =>
      createDefaultTask({ id: `ll1-${index + 1}`, traderTaskGroup: 1 })
    );
    visibleTasksRef.value = listed;
    focusedTaskRef.value = createDefaultTask({ id: 'map-focus', traderTaskGroup: 1 });
    preferencesStoreMock.getTaskPrimaryView = 'traders';
    preferencesStoreMock.getTaskTraderView = 'prapor';
    await mountPage();
    latestLoadMoreTasks?.();
    await nextTick();
    latestLoadMoreTasks?.();
    await nextTick();
    expect(
      wrapper
        .findAll('[data-testid="task-card"]')
        .map((item: { text: () => string }) => item.text())
    ).toEqual(['map-focus', ...listed.map((entry) => entry.id)]);
    expect(latestInfiniteScrollEnabled?.value).toBe(false);
  });
  it('shows matches from collapsed loyalty tiers during search and restores collapse when cleared', async () => {
    const ll3Task = createDefaultTask({
      id: 'task-ll3-match',
      name: 'Unique Sniper Target',
      traderTaskGroup: 3,
    });
    const essentialTask = createDefaultTask({
      id: 'task-essential',
      name: 'Essential Task',
      traderTaskGroup: 0,
    });
    visibleTasksRef.value = [ll3Task, essentialTask];
    metadataStoreMock.tasks = [ll3Task, essentialTask];
    preferencesStoreMock.getTaskPrimaryView = 'traders';
    preferencesStoreMock.getTaskTraderView = 'prapor';
    metadataStoreMock.currentGameMode = 'pvp';
    localStorage.setItem(
      STORAGE_KEYS.tasksCollapsedTraderSections,
      JSON.stringify({ 'pvp:prapor': ['ll3'] })
    );
    await mountPage('/traders/tasks');
    expect(
      wrapper.get('[data-testid="trader-section-toggle-ll3"]').attributes('aria-expanded')
    ).toBe('false');
    expect(
      wrapper
        .findAll('[data-testid="task-card"]')
        .map((item: { text: () => string }) => item.text())
    ).toEqual(['task-essential']);
    vi.useFakeTimers();
    try {
      void setSearch('Unique Sniper');
      await vi.advanceTimersByTimeAsync(ROUTE_NAVIGATION_MS + TASK_SEARCH_DEBOUNCE_MS);
      await nextTick();
      expect(wrapper.find('[data-testid^="trader-task-section-"]').exists()).toBe(false);
      expect(
        wrapper
          .findAll('[data-testid="task-card"]')
          .map((item: { text: () => string }) => item.text())
      ).toContain('task-ll3-match');
      void setSearch('');
      await vi.advanceTimersByTimeAsync(ROUTE_NAVIGATION_MS + TASK_SEARCH_DEBOUNCE_MS);
      await nextTick();
      expect(
        wrapper.get('[data-testid="trader-section-toggle-ll3"]').attributes('aria-expanded')
      ).toBe('false');
      expect(
        wrapper
          .findAll('[data-testid="task-card"]')
          .map((item: { text: () => string }) => item.text())
      ).toEqual(['task-essential']);
    } finally {
      vi.useRealTimers();
    }
  });
  it('keeps the trader view flat when no task has a known group', async () => {
    visibleTasksRef.value = [mapTask, globalTask];
    preferencesStoreMock.getTaskPrimaryView = 'traders';
    await mountPage();
    expect(wrapper.find('[data-testid^="trader-task-section-"]').exists()).toBe(false);
    expect(wrapper.findAll('[data-testid="task-card"]')).toHaveLength(2);
  });
  it('does not section grouped tasks outside the trader view', async () => {
    visibleTasksRef.value = [{ ...mapTask, traderTaskGroup: 0 }];
    preferencesStoreMock.getTaskPrimaryView = 'all';
    await mountPage();
    expect(wrapper.find('[data-testid^="trader-task-section-"]').exists()).toBe(false);
  });
  it('keeps global accent for pinned global tasks in map view', async () => {
    visibleTasksRef.value = [globalTask];
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    preferencesStoreMock.getHideGlobalTasks = false;
    preferencesStoreMock.getPinnedTaskIds = ['task-global'];
    isGlobalTaskMock.mockImplementation((task: Task) => task.id === 'task-global');
    await mountPage();
    expect(wrapper.find('[data-testid="task-card"]').attributes('data-accent')).toBe('global');
  });
  it('shows a focused task section for deep-linked tasks', async () => {
    const focusedTask = createDefaultTask({ id: 'task-focus', name: 'Focused Task' });
    visibleTasksRef.value = [focusedTask, defaultTask];
    focusedTaskRef.value = focusedTask;
    await mountPage();
    expect(wrapper.find('[data-testid="focused-task-section"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('page.tasks.focused_task_section');
    const taskIds = wrapper
      .findAll('[data-testid="task-card"]')
      .map((item: { text: () => string }) => item.text());
    expect(taskIds[0]).toBe('task-focus');
    const clearButton = wrapper.find('button[aria-label="common.clear_focus"]');
    expect(clearButton.exists()).toBe(true);
    await clearButton.trigger('click');
    expect(clearPinnedTaskMock).toHaveBeenCalledTimes(1);
  });
  it('moves quests hidden from the map into the collapsed hidden section', async () => {
    const shownTask = createDefaultTask({
      id: 'task-shown',
      name: 'Shown Task',
      objectives: [createMapObjective({ id: 'obj-shown', taskId: 'task-shown' })],
    });
    const hiddenTask = createDefaultTask({
      id: 'task-hidden',
      name: 'Hidden Task',
      objectives: [createMapObjective({ id: 'obj-hidden', taskId: 'task-hidden' })],
    });
    visibleTasksRef.value = [shownTask, hiddenTask];
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    preferencesStoreMock.getMapHiddenTaskIds = ['task-hidden'];
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    progressStoreMock.unlockedTasks = {
      'task-shown': { self: true },
      'task-hidden': { self: true },
    };
    await mountPage();
    expect(getLeafletMarks().map((mark) => mark.id)).toEqual(['obj-shown']);
    const section = wrapper.find('[data-testid="map-hidden-tasks-section"]');
    expect(section.exists()).toBe(true);
    expect(section.findAll('[data-testid="task-card"]')).toHaveLength(0);
    expect(wrapper.findAll('[data-testid="task-card"]')).toHaveLength(1);
    await section.find('[data-testid="map-hidden-tasks-toggle"]').trigger('click');
    expect(section.findAll('[data-testid="task-card"]')).toHaveLength(1);
    await section.find('[data-testid="map-hidden-tasks-show-all"]').trigger('click');
    expect(preferencesStoreMock.clearMapTaskVisibility).toHaveBeenCalledWith(['task-hidden']);
  });
  it('filters map markers and cards by reputation, preserving manually hidden quests', async () => {
    const trader = { id: 'trader-1', name: 'Test Trader' };
    const quests = [
      createDefaultTask({
        id: 'task-gain',
        objectives: [createMapObjective({ id: 'obj-gain', taskId: 'task-gain' })],
        finishRewards: { traderStanding: [{ trader, standing: 0.2 }] },
      }),
      createDefaultTask({
        id: 'task-no-gain',
        objectives: [createMapObjective({ id: 'obj-no-gain', taskId: 'task-no-gain' })],
      }),
      createDefaultTask({
        id: 'task-hidden',
        objectives: [createMapObjective({ id: 'obj-hidden', taskId: 'task-hidden' })],
      }),
    ];
    visibleTasksRef.value = quests;
    const offMapQuest = createDefaultTask({
      id: 'other-map',
      finishRewards: { traderStanding: [{ trader, standing: 0.25 }] },
    });
    metadataStoreMock.tasks = [...quests, offMapQuest];
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    preferencesStoreMock.getMapHiddenTaskIds = ['task-hidden'];
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    progressStoreMock.unlockedTasks = Object.fromEntries(
      quests.map(({ id }) => [id, { self: true }])
    );
    await mountPage();
    const filter = () => wrapper.get('[data-testid="map-raid-plan"] select');
    expect(getLeafletMarks().map((mark) => mark.id)).toEqual(['obj-gain', 'obj-no-gain']);
    await filter().setValue('0.2');
    expect(getLeafletMarks().map((mark) => mark.id)).toEqual(['obj-gain']);
    expect(wrapper.findAll('[data-testid="task-card"]')).toHaveLength(1);
    expect(wrapper.get('[data-testid="task-card"]').text()).toBe('task-gain');
    let finishRewards!: () => void;
    metadataStoreMock.fetchTaskRewardsData.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishRewards = resolve;
        })
    );
    vi.useFakeTimers();
    try {
      metadataStoreMock.tasksCoreRevision += 1;
      metadataStoreMock.tasksRewardsHydrated = false;
      metadataStoreMock.tasks = quests.map((quest) => ({ ...quest, finishRewards: undefined }));
      await nextTick();
      await vi.advanceTimersByTimeAsync(TASK_DETAIL_WAIT_MS);
      metadataStoreMock.tasks = [...quests, offMapQuest];
      metadataStoreMock.tasksRewardsHydrated = true;
      finishRewards();
      await vi.advanceTimersByTimeAsync(TASK_REFRESH_DEBOUNCE_MS);
      expect((filter().element as HTMLSelectElement).value).toBe('0.2');
      expect(getLeafletMarks().map((mark) => mark.id)).toEqual(['obj-gain']);
    } finally {
      vi.useRealTimers();
    }
    metadataStoreMock.tasks = [offMapQuest];
    await nextTick();
    expect(getLeafletMarks().map((mark) => mark.id)).toEqual(['obj-gain', 'obj-no-gain']);
    await filter().setValue('0.25');
    expect(getLeafletMarks()).toHaveLength(0);
    await wrapper.get('[data-testid="map-collapse-toggle"]').trigger('click');
    await wrapper.get('[data-testid="clear-map-reputation"]').trigger('click');
    expect(getLeafletMarks().map((mark) => mark.id)).toEqual(['obj-gain', 'obj-no-gain']);
    expect(wrapper.find('[data-testid="map-hidden-tasks-section"]').exists()).toBe(true);
  });
  it('offers the completed-objective toggle when all remaining map quests are manually hidden', async () => {
    const hiddenTask = createDefaultTask({
      id: 'task-hidden',
      objectives: [createMapObjective({ id: 'obj-hidden', taskId: 'task-hidden' })],
    });
    visibleTasksRef.value = [hiddenTask];
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    preferencesStoreMock.getHideCompletedMapObjectives = true;
    preferencesStoreMock.getMapHiddenTaskIds = [hiddenTask.id];
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    progressStoreMock.unlockedTasks = { [hiddenTask.id]: { self: true } };
    await mountPage();
    expect(wrapper.find('[data-testid="map-hidden-tasks-section"]').exists()).toBe(true);
    expect(wrapper.findAll('[data-testid="task-card"]')).toHaveLength(0);
    expect(
      wrapper.find('button[aria-label="page.tasks.map.map_complete_tasks_toggle_show"]').exists()
    ).toBe(true);
  });
  it('drops a marker hover when the full screen map opens or closes over it (#920)', async () => {
    visibleTasksRef.value = [
      createDefaultTask({
        id: 'task-shown',
        name: 'Shown Task',
        objectives: [createMapObjective({ id: 'obj-shown', taskId: 'task-shown' })],
      }),
    ];
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    preferencesStoreMock.getMapObjectiveColorMode = 'task';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    progressStoreMock.unlockedTasks = { 'task-shown': { self: true } };
    await mountPage();
    const inlineMap = () => wrapper.get('[data-testid="leaflet-map"]');
    await inlineMap().get('[data-testid="map-marker-hover"]').trigger('click');
    expect(inlineMap().attributes('data-highlighted-task')).toBe('task-shown');
    await wrapper.find('[data-testid="map-fullscreen-toggle"]').trigger('click');
    await flushTransition();
    const fullscreenMap = () =>
      wrapper.get('[data-testid="map-fullscreen-overlay"] [data-testid="leaflet-map"]');
    expect(fullscreenMap().attributes('data-highlighted-task')).toBe('');
    await fullscreenMap().get('[data-testid="map-marker-hover"]').trigger('click');
    expect(fullscreenMap().attributes('data-highlighted-task')).toBe('task-shown');
    await wrapper.get('[data-testid="map-fullscreen-exit"]').trigger('click');
    await flushTransition();
    expect(inlineMap().attributes('data-highlighted-task')).toBe('');
  });
  it('moves user-hidden tasks into their own section and off the map', async () => {
    const shownTask = createDefaultTask({
      id: 'task-shown',
      name: 'Shown Task',
      objectives: [createMapObjective({ id: 'obj-shown', taskId: 'task-shown' })],
    });
    const hiddenTask = createDefaultTask({
      id: 'task-hidden',
      name: 'Hidden Task',
      objectives: [createMapObjective({ id: 'obj-hidden', taskId: 'task-hidden' })],
    });
    visibleTasksRef.value = [shownTask, hiddenTask];
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    preferencesStoreMock.getHiddenTaskIds = ['task-hidden'];
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    progressStoreMock.unlockedTasks = {
      'task-shown': { self: true },
      'task-hidden': { self: true },
    };
    await mountPage();
    expect(getLeafletMarks().map((mark) => mark.id)).toEqual(['obj-shown']);
    expect(wrapper.find('[data-testid="map-hidden-tasks-section"]').exists()).toBe(false);
    const section = wrapper.find('[data-testid="user-hidden-tasks-section"]');
    expect(section.exists()).toBe(true);
    expect(wrapper.findAll('[data-testid="task-card"]')).toHaveLength(1);
    await section.find('[data-testid="user-hidden-tasks-toggle"]').trigger('click');
    expect(section.findAll('[data-testid="task-card"]')).toHaveLength(1);
    await section.find('[data-testid="user-hidden-tasks-show-all"]').trigger('click');
    expect(preferencesStoreMock.unhideTasks).toHaveBeenCalledWith(['task-hidden']);
  });
  it('keeps teammate objective markers when self already completed the same task objective', async () => {
    const task = createDefaultTask({
      id: 'task-map-objective',
      name: 'Map Objective Task',
      objectives: [createMapObjective()],
    });
    visibleTasksRef.value = [task];
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    preferencesStoreMock.getTaskSecondaryView = 'all';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    taskUserView.value = 'all';
    progressStoreMock.visibleTeamStores = { self: {}, 'teammate-1': {} };
    progressStoreMock.tasksCompletions = {
      [task.id]: { self: true, 'teammate-1': false },
    };
    progressStoreMock.tasksFailed = {
      [task.id]: { self: false, 'teammate-1': false },
    };
    progressStoreMock.unlockedTasks = {
      [task.id]: { self: false, 'teammate-1': true },
    };
    progressStoreMock.objectiveCompletions = {
      'obj-1': { self: true, 'teammate-1': false },
    };
    selfCompletedObjectiveIds.add('obj-1');
    selfCompletedTaskIds.add(task.id);
    await mountPage();
    expect(getLeafletMarks()).toEqual([
      expect.objectContaining({
        id: 'obj-1',
        users: ['teammate-1'],
      }),
    ]);
  });
  it('treats locked self tasks as teammate objectives on map markers', async () => {
    const task = createDefaultTask({
      id: 'task-map-objective',
      name: 'Map Objective Task',
      objectives: [createMapObjective()],
    });
    visibleTasksRef.value = [task];
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    preferencesStoreMock.getTaskSecondaryView = 'all';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    taskUserView.value = 'all';
    progressStoreMock.visibleTeamStores = { self: {}, 'teammate-1': {} };
    progressStoreMock.tasksCompletions = {
      [task.id]: { self: false, 'teammate-1': false },
    };
    progressStoreMock.tasksFailed = {
      [task.id]: { self: false, 'teammate-1': false },
    };
    progressStoreMock.unlockedTasks = {
      [task.id]: { self: false, 'teammate-1': true },
    };
    progressStoreMock.objectiveCompletions = {
      'obj-1': { self: false, 'teammate-1': false },
    };
    await mountPage();
    expect(getLeafletMarks()).toEqual([
      expect.objectContaining({
        id: 'obj-1',
        users: ['teammate-1'],
      }),
    ]);
  });
  it.each([
    { status: 'locked', expected: ['obj-1'] },
    { status: 'all', expected: ['obj-1'] },
    { status: 'available', expected: [] },
  ])(
    'draws locked task markers for the $status filter: $expected',
    async ({ status, expected }) => {
      const task = createDefaultTask({
        id: 'task-map-objective',
        name: 'Map Objective Task',
        objectives: [createMapObjective()],
      });
      visibleTasksRef.value = [task];
      preferencesStoreMock.getTaskPrimaryView = 'maps';
      preferencesStoreMock.getTaskMapView = 'map-1';
      preferencesStoreMock.getTaskSecondaryView = status;
      metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
      progressStoreMock.unlockedTasks = { [task.id]: { self: false } };
      await mountPage();
      expect(getLeafletMarks().map((mark) => mark.id)).toEqual(expected);
    }
  );
  it('keeps self marker ownership when objective is active for self and teammate', async () => {
    const task = createDefaultTask({
      id: 'task-map-objective',
      name: 'Map Objective Task',
      objectives: [createMapObjective()],
    });
    visibleTasksRef.value = [task];
    preferencesStoreMock.getTaskPrimaryView = 'maps';
    preferencesStoreMock.getTaskMapView = 'map-1';
    preferencesStoreMock.getTaskSecondaryView = 'all';
    metadataStoreMock.mapsWithSvg = [{ id: 'map-1', name: 'Map One' }];
    taskUserView.value = 'all';
    progressStoreMock.visibleTeamStores = { self: {}, 'teammate-1': {} };
    progressStoreMock.tasksCompletions = {
      [task.id]: { self: false, 'teammate-1': false },
    };
    progressStoreMock.tasksFailed = {
      [task.id]: { self: false, 'teammate-1': false },
    };
    progressStoreMock.unlockedTasks = {
      [task.id]: { self: true, 'teammate-1': true },
    };
    progressStoreMock.objectiveCompletions = {
      'obj-1': { self: false, 'teammate-1': false },
    };
    await mountPage();
    expect(getLeafletMarks()).toEqual([
      expect.objectContaining({
        id: 'obj-1',
        users: ['self', 'teammate-1'],
      }),
    ]);
  });
});
