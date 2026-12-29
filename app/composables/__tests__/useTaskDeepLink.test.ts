import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computed,
  defineComponent,
  isRef,
  nextTick,
  onBeforeUnmount,
  reactive,
  ref,
  watch,
} from 'vue';
import { filterTasksByTypeSettings } from '@/utils/taskTypeFilters';
import type { TarkovMap, Task } from '@/types/tarkov';
type QueryRecord = Record<string, string | string[] | undefined>;
const routeState = reactive({
  path: '/tasks',
  query: reactive<QueryRecord>({}),
});
const applyRouteQuery = (query: QueryRecord) => {
  Object.keys(routeState.query).forEach((key) => {
    routeState.query[key] = undefined;
  });
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined) {
      routeState.query[key] = value;
    }
  });
};
const replace = vi.fn(async ({ query }: { query: QueryRecord }) => {
  applyRouteQuery(query);
});
const push = vi.fn(async ({ query }: { query: QueryRecord }) => {
  applyRouteQuery(query);
});
mockNuxtImport('useRoute', () => () => routeState);
mockNuxtImport('useRouter', () => () => ({
  currentRoute: { value: routeState },
  replace,
  push,
  beforeEach: vi.fn(),
  beforeResolve: vi.fn(),
  onError: vi.fn(),
  afterEach: vi.fn(),
}));
const metadataTasks = ref<Task[]>([]);
const metadataState = reactive({
  tasksObjectivesHydrated: false,
});
const preferenceState = reactive({
  hideNonKappaTasks: false,
  onlyTasksWithRequiredKeys: true,
  showLightkeeperTasks: true,
  showNonSpecialTasks: true,
  taskMapView: 'all',
  taskPrimaryView: 'all',
  taskSecondaryView: 'all',
  taskUserView: 'self',
  showAllFilter: true,
});
const setHideNonKappaTasks = vi.fn((value: boolean) => {
  preferenceState.hideNonKappaTasks = value;
});
const setOnlyTasksWithRequiredKeys = vi.fn((value: boolean) => {
  preferenceState.onlyTasksWithRequiredKeys = value;
});
const setShowLightkeeperTasks = vi.fn((value: boolean) => {
  preferenceState.showLightkeeperTasks = value;
});
const setShowNonSpecialTasks = vi.fn((value: boolean) => {
  preferenceState.showNonSpecialTasks = value;
});
const setTaskPrimaryView = vi.fn((value: string) => {
  preferenceState.taskPrimaryView = value;
});
const setTaskSecondaryView = vi.fn((value: string) => {
  preferenceState.taskSecondaryView = value;
});
const setShowAllFilter = vi.fn((value: boolean) => {
  preferenceState.showAllFilter = value;
});
const tasksCompletions = ref<Record<string, Record<string, boolean>>>({});
const tasksFailed = ref<Record<string, Record<string, boolean>>>({});
const unlockedTasks = ref<Record<string, Record<string, boolean>>>({});
const trackFocusedTaskVisible = vi.fn();
describe('useTaskDeepLink', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    document.body.innerHTML = '';
    routeState.path = '/tasks';
    applyRouteQuery({});
    metadataTasks.value = [];
    metadataState.tasksObjectivesHydrated = false;
    preferenceState.hideNonKappaTasks = false;
    preferenceState.onlyTasksWithRequiredKeys = true;
    preferenceState.showLightkeeperTasks = true;
    preferenceState.showNonSpecialTasks = true;
    preferenceState.taskMapView = 'all';
    preferenceState.taskPrimaryView = 'all';
    preferenceState.taskSecondaryView = 'all';
    preferenceState.taskUserView = 'self';
    preferenceState.showAllFilter = true;
    tasksCompletions.value = {};
    tasksFailed.value = {};
    unlockedTasks.value = {};
    vi.doMock('pinia', async () => {
      const actual = await vi.importActual<typeof import('pinia')>('pinia');
      return {
        ...actual,
        storeToRefs: (store: Record<string, unknown>) => {
          const refs: Record<string, unknown> = {};
          Object.entries(store).forEach(([key, value]) => {
            if (typeof value === 'function') return;
            refs[key] = isRef(value) ? value : computed(() => store[key as keyof typeof store]);
          });
          return refs;
        },
      };
    });
    vi.doMock('@/stores/useMetadata', () => ({
      useMetadataStore: () => ({
        tasks: metadataTasks,
        get tasksObjectivesHydrated() {
          return metadataState.tasksObjectivesHydrated;
        },
      }),
    }));
    vi.doMock('@/stores/usePreferences', () => ({
      usePreferencesStore: () => ({
        get getHideNonKappaTasks() {
          return preferenceState.hideNonKappaTasks;
        },
        get getOnlyTasksWithRequiredKeys() {
          return preferenceState.onlyTasksWithRequiredKeys;
        },
        get getShowLightkeeperTasks() {
          return preferenceState.showLightkeeperTasks;
        },
        get getShowNonSpecialTasks() {
          return preferenceState.showNonSpecialTasks;
        },
        get getTaskMapView() {
          return preferenceState.taskMapView;
        },
        getTaskTraderView: 'all',
        getTaskSortMode: 'impact',
        getTaskSortDirection: 'desc',
        setTaskMapView: (map: string) => {
          preferenceState.taskMapView = map;
        },
        get getTaskPrimaryView() {
          return preferenceState.taskPrimaryView;
        },
        get getTaskSecondaryView() {
          return preferenceState.taskSecondaryView;
        },
        get getTaskUserView() {
          return preferenceState.taskUserView;
        },
        get getShowAllFilter() {
          return preferenceState.showAllFilter;
        },
        setShowAllFilter,
        setHideNonKappaTasks,
        setOnlyTasksWithRequiredKeys,
        setShowLightkeeperTasks,
        setShowNonSpecialTasks,
        setTaskPrimaryView,
        setTaskSecondaryView,
      }),
    }));
    vi.doMock('@/stores/useProgress', () => ({
      useProgressStore: () => ({
        tasksCompletions,
        tasksFailed,
        unlockedTasks,
      }),
    }));
    vi.doMock('@/composables/useDashboardFocusAnalytics', () => ({
      useDashboardFocusAnalytics: () => ({
        trackFocusedTaskVisible,
      }),
    }));
  });
  it('moves the highlight immediately and gives the new task two full seconds', async () => {
    const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
    const { highlightTask } = useTaskDeepLink({ filteredTasks: ref([]) });
    const first = document.createElement('div');
    const second = document.createElement('div');
    const ring = ['ring-2', 'ring-primary-400', 'ring-offset-2', 'ring-offset-surface-900'];
    vi.useFakeTimers();
    try {
      highlightTask(first);
      expect([...first.classList]).toEqual(expect.arrayContaining(ring));
      vi.advanceTimersByTime(1000);
      highlightTask(second);
      expect(first.className).toBe('');
      vi.advanceTimersByTime(1999);
      expect([...second.classList]).toEqual(expect.arrayContaining(ring));
      vi.advanceTimersByTime(1);
      expect(second.className).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });
  it('removes the active task highlight and cancels its timer on cleanup', async () => {
    const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
    const { highlightTask, cleanup } = useTaskDeepLink({ filteredTasks: ref([]) });
    const task = document.createElement('div');
    task.className = 'task';
    vi.useFakeTimers();
    try {
      highlightTask(task);
      expect(vi.getTimerCount()).toBe(1);
      cleanup();
      expect(task.className).toBe('task');
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
  it('does not clear required-keys preference before objectives hydrate', async () => {
    metadataTasks.value = [
      {
        id: 'task-no-keys',
        name: 'Task Without Keys',
        requiredKeys: [],
      },
    ];
    applyRouteQuery({ task: 'task-no-keys' });
    const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
    const taskDeepLink = useTaskDeepLink({
      filteredTasks: ref([]),
    });
    await taskDeepLink.handleTaskQueryParam();
    expect(setOnlyTasksWithRequiredKeys).not.toHaveBeenCalled();
    expect(preferenceState.onlyTasksWithRequiredKeys).toBe(true);
  });
  it('clears required-keys preference after objectives hydrate when task has no keys', async () => {
    metadataState.tasksObjectivesHydrated = true;
    metadataTasks.value = [
      {
        id: 'task-no-keys',
        name: 'Task Without Keys',
        requiredKeys: [],
      },
    ];
    applyRouteQuery({ task: 'task-no-keys' });
    const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
    const taskDeepLink = useTaskDeepLink({
      filteredTasks: ref([]),
    });
    await taskDeepLink.handleTaskQueryParam();
    expect(setOnlyTasksWithRequiredKeys).toHaveBeenCalledWith(false);
    expect(preferenceState.onlyTasksWithRequiredKeys).toBe(false);
  });
  it.each([true, false])(
    'focuses a map badge link even when its task is filtered out (%s)',
    async (isVisible) => {
      const task = { id: 'map-badge-task', name: 'Map task', requiredKeys: [] };
      metadataTasks.value = [task];
      routeState.path = '/tasks/maps';
      preferenceState.taskPrimaryView = 'maps';
      applyRouteQuery({ task: task.id, map: 'map-1', focus: 'map' });
      const element = document.createElement('div');
      element.id = `task-${task.id}`;
      element.scrollIntoView = vi.fn();
      const expandMapPanel = vi.fn();
      document.body.appendChild(element);
      try {
        const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
        const link = useTaskDeepLink({
          filteredTasks: ref(isVisible ? metadataTasks.value : []),
          expandMapPanel,
        });
        await link.handleTaskQueryParam();
        expect(link.pinnedTaskId.value).toBe(task.id);
        expect(link.pinnedTask.value?.id).toBe(task.id);
        expect(expandMapPanel).toHaveBeenCalledOnce();
        expect(element.scrollIntoView).toHaveBeenCalled();
        expect(preferenceState.taskPrimaryView).toBe('maps');
        expect(replace).toHaveBeenCalledWith({ query: { map: 'map-1', status: 'all' } });
        expect(replace).not.toHaveBeenCalledWith(expect.objectContaining({ path: '/tasks' }));
        link.clearPinnedTask();
        expect(link.pinnedTask.value).toBeNull();
      } finally {
        element.remove();
      }
    }
  );
  it('keeps a filtered quest pinned after cold map data replaces the saved map', async () => {
    vi.useFakeTimers();
    const task = { id: 'map-link-cold-task', name: 'Cold map quest', requiredKeys: [] };
    metadataTasks.value = [task];
    tasksCompletions.value = { [task.id]: { self: true } };
    routeState.path = '/tasks/maps';
    applyRouteQuery({ task: task.id, map: 'map-2', focus: 'map' });
    preferenceState.taskMapView = 'map-1';
    const maps = ref<TarkovMap[]>([]);
    // Completed objectives are hidden: the linked quest is absent from the filtered list.
    const filteredTasks = ref<Task[]>([]);
    const tasksLoading = ref(true);
    const expandMapPanel = vi.fn();
    const element = document.createElement('div');
    element.id = `task-${task.id}`;
    element.scrollIntoView = vi.fn();
    document.body.appendChild(element);
    const { useTaskRouteSync } = await import('@/composables/useTaskRouteSync');
    const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
    const pinnedTask = ref<Task | null>(null);
    const wrapper = mount(
      defineComponent({
        setup() {
          useTaskRouteSync({ maps, traders: ref([]) });
          const link = useTaskDeepLink({ filteredTasks, expandMapPanel });
          watch(
            tasksLoading,
            (loading) => {
              if (!loading) void link.handleTaskQueryParam();
            },
            { flush: 'post' }
          );
          watch(link.pinnedTask, (task) => {
            pinnedTask.value = task;
          });
          onBeforeUnmount(link.cleanup);
          return () => null;
        },
      })
    );
    try {
      await vi.advanceTimersByTimeAsync(500);
      expect(preferenceState.taskMapView).toBe('map-1');
      maps.value = [{ id: 'map-1' } as TarkovMap, { id: 'map-2' } as TarkovMap];
      await nextTick();
      await vi.advanceTimersByTimeAsync(50);
      tasksLoading.value = false;
      await vi.advanceTimersByTimeAsync(200);
      expect(preferenceState.taskMapView).toBe('map-2');
      expect(routeState.query).toMatchObject({ map: 'map-2', task: undefined, focus: undefined });
      expect(pinnedTask.value?.id).toBe(task.id);
      expect(expandMapPanel).toHaveBeenCalledOnce();
      expect(element.scrollIntoView).toHaveBeenCalledOnce();
      expect(replace).not.toHaveBeenCalledWith(expect.objectContaining({ path: '/tasks' }));
    } finally {
      wrapper.unmount();
      element.remove();
      vi.useRealTimers();
    }
  });
  it('leaves a newer map badge link intact while the older card renders', async () => {
    vi.useFakeTimers();
    const task = { id: 'older-map-task', name: 'Older map task', requiredKeys: [] };
    metadataTasks.value = [task];
    routeState.path = '/tasks/maps';
    applyRouteQuery({ task: task.id, map: 'map-1', focus: 'map' });
    const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
    const link = useTaskDeepLink({
      filteredTasks: ref(metadataTasks.value),
    });
    const element = document.createElement('div');
    element.id = `task-${task.id}`;
    element.scrollIntoView = vi.fn();
    try {
      const olderLink = link.handleTaskQueryParam();
      await vi.advanceTimersByTimeAsync(50);
      applyRouteQuery({ task: 'newer-map-task', map: 'map-2', focus: 'map' });
      document.body.appendChild(element);
      await vi.advanceTimersByTimeAsync(25);
      await olderLink;
      expect(element.scrollIntoView).not.toHaveBeenCalled();
      expect(routeState.query.task).toBe('newer-map-task');
    } finally {
      element.remove();
      vi.useRealTimers();
    }
  });
  it('hands a plain task link on the maps route to the list route', async () => {
    metadataTasks.value = [{ id: 'task-on-map', name: 'Map Task', requiredKeys: [] }];
    routeState.path = '/tasks/maps';
    applyRouteQuery({ task: 'task-on-map', map: 'map-1' });
    const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
    const taskDeepLink = useTaskDeepLink({
      filteredTasks: ref(metadataTasks.value),
    });
    await taskDeepLink.handleTaskQueryParam();
    expect(replace).toHaveBeenCalledWith({
      path: '/tasks',
      query: expect.objectContaining({ task: 'task-on-map', map: 'map-1' }),
    });
    expect(taskDeepLink.pinnedTaskId.value).toBeFalsy();
  });
  it('clears the page search before handing a task link to the list route', async () => {
    metadataTasks.value = [{ id: 'task-on-map', name: 'Map Task', requiredKeys: [] }];
    routeState.path = '/tasks/maps';
    applyRouteQuery({ task: 'task-on-map', q: 'mole' });
    const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
    const taskDeepLink = useTaskDeepLink({
      filteredTasks: ref(metadataTasks.value),
    });
    await taskDeepLink.handleTaskQueryParam();
    expect(replace).toHaveBeenNthCalledWith(1, { query: { task: 'task-on-map', q: undefined } });
    expect(replace).toHaveBeenLastCalledWith({
      path: '/tasks',
      query: expect.not.objectContaining({ q: 'mole' }),
    });
  });
  it('clears the page search after a search write still waiting in the queue', async () => {
    metadataTasks.value = [{ id: 'task-on-map', name: 'Map Task', requiredKeys: [] }];
    routeState.path = '/tasks/maps';
    applyRouteQuery({ task: 'task-on-map', q: 'mo' });
    const { queueQueryWrite } = await import('@/utils/routeHelpers');
    const { useRouteSearchQuery } = await import('@/composables/useRouteSearchQuery');
    let landEarlierWrite = () => {};
    const earlierWriteLanded = new Promise<void>((resolve) => (landEarlierWrite = resolve));
    void queueQueryWrite(() => earlierWriteLanded);
    const typedSearch = useRouteSearchQuery().setSearchQuery('mole');
    const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
    const taskDeepLink = useTaskDeepLink({
      filteredTasks: ref(metadataTasks.value),
    });
    const deepLink = taskDeepLink.handleTaskQueryParam();
    landEarlierWrite();
    await Promise.all([typedSearch, deepLink]);
    expect(replace).toHaveBeenLastCalledWith({
      path: '/tasks',
      query: expect.not.objectContaining({ q: expect.anything() }),
    });
  });
  it('stops handling a task link once the user leaves while the search clear waits', async () => {
    metadataTasks.value = [{ id: 'task-on-map', name: 'Map Task', requiredKeys: [] }];
    routeState.path = '/tasks/maps';
    applyRouteQuery({ task: 'task-on-map', q: 'mo' });
    const { queueQueryWrite } = await import('@/utils/routeHelpers');
    let landEarlierWrite = () => {};
    const earlierWriteLanded = new Promise<void>((resolve) => (landEarlierWrite = resolve));
    void queueQueryWrite(() => earlierWriteLanded);
    const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
    const taskDeepLink = useTaskDeepLink({
      filteredTasks: ref(metadataTasks.value),
    });
    const deepLink = taskDeepLink.handleTaskQueryParam();
    routeState.path = '/hideout';
    landEarlierWrite();
    await deepLink;
    expect(replace).not.toHaveBeenCalled();
  });
  it('keeps the deep-linked task focused even when it is already visible', async () => {
    metadataTasks.value = [
      {
        id: 'task-visible',
        name: 'Visible Task',
        requiredKeys: [],
      },
    ];
    applyRouteQuery({ task: 'task-visible' });
    const taskElement = document.createElement('div');
    taskElement.id = 'task-task-visible';
    taskElement.scrollIntoView = vi.fn();
    document.body.appendChild(taskElement);
    const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
    const taskDeepLink = useTaskDeepLink({
      filteredTasks: ref(metadataTasks.value),
    });
    await taskDeepLink.handleTaskQueryParam();
    expect(taskDeepLink.pinnedTaskId.value).toBe('task-visible');
    expect(taskElement.scrollIntoView).toHaveBeenCalled();
    expect(trackFocusedTaskVisible).toHaveBeenCalledWith('task-visible');
    expect(replace).toHaveBeenCalledWith({ query: { status: 'all' } });
  });
  it.each(['teammate', 'all'])(
    'focuses a link in the %s view when self already completed it',
    async (view) => {
      metadataTasks.value = [{ id: 'team-task', name: 'Team Task' }];
      preferenceState.taskUserView = view;
      preferenceState.taskSecondaryView = 'locked';
      preferenceState.showAllFilter = false;
      tasksCompletions.value = { 'team-task': { self: true } };
      unlockedTasks.value = { 'team-task': { teammate: true } };
      applyRouteQuery({ task: 'team-task' });
      const taskElement = document.createElement('div');
      taskElement.id = 'task-team-task';
      document.body.appendChild(taskElement);
      const expected = view === 'all' ? 'all' : 'available';
      const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
      const link = useTaskDeepLink({
        filteredTasks: computed(() =>
          preferenceState.taskSecondaryView === expected ? metadataTasks.value : []
        ),
      });
      await link.handleTaskQueryParam();
      expect(setTaskSecondaryView).toHaveBeenCalledWith(expected);
      expect(link.pinnedTaskId.value).toBe('team-task');
      if (view === 'all') expect(setShowAllFilter).toHaveBeenCalledWith(true);
      link.cleanup();
    }
  );
  it.each(['locked', 'completed', 'failed'] as const)(
    'keeps a %s task focused after query cleanup synchronizes the status filter',
    async (status) => {
      const task: Task = { id: 'target', name: 'Target', requiredKeys: [] };
      metadataTasks.value = [task];
      preferenceState.taskSecondaryView = 'available';
      if (status === 'completed') tasksCompletions.value.target = { self: true };
      if (status === 'failed') tasksFailed.value.target = { self: true };
      applyRouteQuery({ task: task.id });
      const previousReplace = replace.getMockImplementation()!;
      replace.mockImplementation(async ({ query }) => {
        applyRouteQuery(query);
        preferenceState.taskSecondaryView = String(query.status ?? 'available');
      });
      try {
        const filteredTasks = computed(() =>
          [status, 'all'].includes(preferenceState.taskSecondaryView) ? [task] : []
        );
        const element = document.createElement('div');
        element.id = `task-${task.id}`;
        element.scrollIntoView = vi.fn();
        document.body.appendChild(element);
        const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
        const link = useTaskDeepLink({ filteredTasks });
        await link.handleTaskQueryParam();
        expect(link.pinnedTask.value?.id).toBe(task.id);
        expect(routeState.query.task).toBeUndefined();
        expect(preferenceState.taskSecondaryView).toBe(status);
      } finally {
        replace.mockImplementation(previousReplace);
      }
    }
  );
  it('waits for the task element to mount before clearing the deep-link query', async () => {
    vi.useFakeTimers();
    try {
      metadataTasks.value = [
        {
          id: 'task-delayed',
          name: 'Delayed Task',
          requiredKeys: [],
        },
      ];
      applyRouteQuery({ task: 'task-delayed' });
      const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
      const filteredTasks = ref<Task[]>(metadataTasks.value);
      const taskDeepLink = useTaskDeepLink({
        filteredTasks,
      });
      const handleTaskQueryParamPromise = taskDeepLink.handleTaskQueryParam();
      await vi.advanceTimersByTimeAsync(50);
      const taskElement = document.createElement('div');
      taskElement.id = 'task-task-delayed';
      taskElement.scrollIntoView = vi.fn();
      document.body.appendChild(taskElement);
      await vi.advanceTimersByTimeAsync(25);
      await handleTaskQueryParamPromise;
      expect(taskDeepLink.pinnedTaskId.value).toBe('task-delayed');
      expect(taskElement.scrollIntoView).toHaveBeenCalled();
      expect(trackFocusedTaskVisible).toHaveBeenCalledWith('task-delayed');
      expect(replace).toHaveBeenCalledWith({ query: { status: 'all' } });
    } finally {
      vi.useRealTimers();
    }
  });
  it('waits for filtered tasks to settle before bailing on a deep link', async () => {
    vi.useFakeTimers();
    try {
      metadataTasks.value = [
        {
          id: 'task-filter-delay',
          name: 'Delayed By Filters',
          requiredKeys: [],
        },
      ];
      applyRouteQuery({ task: 'task-filter-delay' });
      const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
      const filteredTasks = ref<Task[]>([]);
      const taskDeepLink = useTaskDeepLink({
        filteredTasks,
      });
      const taskElement = document.createElement('div');
      taskElement.id = 'task-task-filter-delay';
      taskElement.scrollIntoView = vi.fn();
      const handleTaskQueryParamPromise = taskDeepLink.handleTaskQueryParam();
      await vi.advanceTimersByTimeAsync(50);
      filteredTasks.value = metadataTasks.value;
      document.body.appendChild(taskElement);
      await vi.advanceTimersByTimeAsync(25);
      await handleTaskQueryParamPromise;
      expect(taskDeepLink.pinnedTaskId.value).toBe('task-filter-delay');
      expect(taskElement.scrollIntoView).toHaveBeenCalled();
      expect(trackFocusedTaskVisible).toHaveBeenCalledWith('task-filter-delay');
      expect(replace).toHaveBeenCalledWith({ query: { status: 'all' } });
    } finally {
      vi.useRealTimers();
    }
  });
  const appendTaskElement = (taskId: string) => {
    const element = document.createElement('div');
    element.id = `task-${taskId}`;
    element.scrollIntoView = vi.fn();
    document.body.appendChild(element);
    return element;
  };
  it('ignores links to unknown tasks', async () => {
    applyRouteQuery({ task: 'missing-task', q: 'mole' });
    const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
    const link = useTaskDeepLink({ filteredTasks: ref([]) });
    await link.handleTaskQueryParam();
    expect(replace).not.toHaveBeenCalled();
    expect(setTaskPrimaryView).not.toHaveBeenCalled();
    expect(link.pinnedTaskId.value).toBeNull();
  });
  it.each([
    {
      name: 'a Lightkeeper-required task',
      task: { lightkeeperRequired: true },
      prefs: { showLightkeeperTasks: false },
      calls: { setShowLightkeeperTasks: true },
    },
    {
      name: 'an untagged Lightkeeper trader task',
      task: { trader: { id: 'trader-lk', name: 'Lightkeeper' } },
      prefs: { showLightkeeperTasks: false, showNonSpecialTasks: false },
      calls: { setShowNonSpecialTasks: true },
    },
    {
      name: 'a Kappa task',
      task: { kappaRequired: true },
      prefs: { hideNonKappaTasks: true, showNonSpecialTasks: false },
      calls: { setHideNonKappaTasks: false },
    },
    {
      name: 'a non-special task',
      task: {},
      prefs: { showNonSpecialTasks: false, hideNonKappaTasks: true },
      calls: { setShowNonSpecialTasks: true },
    },
    {
      name: 'a Kappa Lightkeeper task',
      task: { kappaRequired: true, lightkeeperRequired: true },
      prefs: { showLightkeeperTasks: false, hideNonKappaTasks: true, showNonSpecialTasks: false },
      calls: { setShowLightkeeperTasks: true, setHideNonKappaTasks: false },
    },
    {
      name: 'an already visible task',
      task: { kappaRequired: true },
      prefs: {},
      calls: {},
    },
  ])('reveals $name hidden by task type filters', async ({ task, prefs, calls }) => {
    Object.assign(preferenceState, prefs);
    const linked = { id: 'typed-task', name: 'Typed task', requiredKeys: [], ...task } as Task;
    metadataTasks.value = [linked];
    applyRouteQuery({ task: linked.id });
    appendTaskElement(linked.id);
    const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
    const link = useTaskDeepLink({ filteredTasks: ref([linked]) });
    await link.handleTaskQueryParam();
    const setters = { setShowLightkeeperTasks, setHideNonKappaTasks, setShowNonSpecialTasks };
    for (const [setterName, setter] of Object.entries(setters)) {
      if (setterName in calls) {
        expect(setter).toHaveBeenCalledWith(calls[setterName as keyof typeof calls]);
      } else {
        expect(setter).not.toHaveBeenCalled();
      }
    }
    expect(setOnlyTasksWithRequiredKeys).not.toHaveBeenCalled();
    expect(setTaskSecondaryView).not.toHaveBeenCalled();
    expect(setTaskPrimaryView).toHaveBeenCalledWith('all');
    expect(link.pinnedTaskId.value).toBe(linked.id);
    link.cleanup();
  });
  describe('with the real task type filter', () => {
    const lightkeeper = { id: 'trader-lk', name: 'Lightkeeper' };
    const kappaOnly = { kappa: true, lightkeeper: false, regular: false };
    const lightkeeperOnly = { kappa: false, lightkeeper: true, regular: false };
    const kappaAndLightkeeper = { kappa: true, lightkeeper: true, regular: false };
    const regularOnly = { kappa: false, lightkeeper: false, regular: true };
    const untagged = { trader: lightkeeper };
    const tagged = { trader: lightkeeper, lightkeeperRequired: true };
    const kappa = { trader: lightkeeper, kappaRequired: true };
    it.each([
      ['untagged', 'Kappa only', untagged, kappaOnly, { ...kappaOnly, regular: true }],
      [
        'untagged',
        'Lightkeeper only',
        untagged,
        lightkeeperOnly,
        { ...lightkeeperOnly, regular: true },
      ],
      [
        'untagged',
        'Kappa and Lightkeeper',
        untagged,
        kappaAndLightkeeper,
        { ...kappaAndLightkeeper, regular: true },
      ],
      ['untagged', 'Regular only', untagged, regularOnly, regularOnly],
      ['tagged', 'Kappa only', tagged, kappaOnly, kappaAndLightkeeper],
      ['tagged', 'Lightkeeper only', tagged, lightkeeperOnly, lightkeeperOnly],
      ['Kappa', 'Lightkeeper only', kappa, lightkeeperOnly, kappaAndLightkeeper],
      ['Kappa', 'Kappa only', kappa, kappaOnly, kappaOnly],
    ])('focuses a Lightkeeper-issued %s task from %s', async (_kind, _from, task, from, to) => {
      preferenceState.hideNonKappaTasks = !from.kappa;
      preferenceState.showLightkeeperTasks = from.lightkeeper;
      preferenceState.showNonSpecialTasks = from.regular;
      const linked: Task = { id: 'lk-task', name: 'Lightkeeper task', requiredKeys: [], ...task };
      metadataTasks.value = [linked];
      applyRouteQuery({ task: linked.id });
      const element = appendTaskElement(linked.id);
      const filteredTasks = computed(() =>
        filterTasksByTypeSettings(metadataTasks.value, {
          showKappa: !preferenceState.hideNonKappaTasks,
          showLightkeeper: preferenceState.showLightkeeperTasks,
          showNonSpecial: preferenceState.showNonSpecialTasks,
          userPrestigeLevel: 0,
          prestigeTaskMap: new Map(),
          excludedTaskIds: new Set(),
        })
      );
      const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
      const link = useTaskDeepLink({ filteredTasks });
      await link.handleTaskQueryParam();
      expect(filteredTasks.value.map(({ id }) => id)).toEqual([linked.id]);
      expect({
        kappa: !preferenceState.hideNonKappaTasks,
        lightkeeper: preferenceState.showLightkeeperTasks,
        regular: preferenceState.showNonSpecialTasks,
      }).toEqual(to);
      expect(element.scrollIntoView).toHaveBeenCalledOnce();
      expect(element.classList.contains('ring-2')).toBe(true);
      link.cleanup();
    });
  });
  it('keeps the required-keys filter for a hydrated task that has keys', async () => {
    metadataState.tasksObjectivesHydrated = true;
    const linked = {
      id: 'keyed-task',
      name: 'Keyed task',
      requiredKeys: [{ keys: [{ id: 'key-1' }] }],
    } as unknown as Task;
    metadataTasks.value = [linked];
    applyRouteQuery({ task: linked.id });
    appendTaskElement(linked.id);
    const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
    const link = useTaskDeepLink({ filteredTasks: ref([linked]) });
    await link.handleTaskQueryParam();
    expect(setOnlyTasksWithRequiredKeys).not.toHaveBeenCalled();
    expect(preferenceState.onlyTasksWithRequiredKeys).toBe(true);
    link.cleanup();
  });
  it.each([
    { path: '/tasks/maps', opens: [['objective-1']] },
    { path: '/tasks', opens: [] },
  ])(
    'leaves filters alone for an objective link; popups on $path: $opens',
    async ({ path, opens }) => {
      routeState.path = path;
      preferenceState.showNonSpecialTasks = false;
      preferenceState.taskSecondaryView = 'available';
      const linked = { id: 'objective-task', name: 'Objective task', requiredKeys: [] } as Task;
      metadataTasks.value = [linked];
      applyRouteQuery({ task: linked.id, highlightObjective: 'objective-1' });
      appendTaskElement(linked.id);
      const objective = document.createElement('div');
      objective.id = 'objective-objective-1';
      objective.scrollIntoView = vi.fn();
      document.body.appendChild(objective);
      const openObjectivePopup = vi.fn();
      const { useTaskDeepLink } = await import('@/composables/useTaskDeepLink');
      const link = useTaskDeepLink({
        filteredTasks: ref([linked]),
        openObjectivePopup,
      });
      await link.handleTaskQueryParam();
      expect(setShowNonSpecialTasks).not.toHaveBeenCalled();
      expect(setTaskSecondaryView).not.toHaveBeenCalled();
      expect(setTaskPrimaryView).not.toHaveBeenCalled();
      expect(objective.scrollIntoView).toHaveBeenCalled();
      expect(objective.classList.contains('objective-highlight')).toBe(true);
      expect(openObjectivePopup.mock.calls).toEqual(opens);
      expect(trackFocusedTaskVisible).toHaveBeenCalledWith(linked.id);
      expect(replace).toHaveBeenLastCalledWith({ query: { status: 'available' } });
      link.cleanup();
    }
  );
});
