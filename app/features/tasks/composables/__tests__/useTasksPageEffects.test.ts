import { describe, expect, it, vi } from 'vitest';
import { computed, nextTick, reactive, ref, type Ref } from 'vue';
import { useTasksPageEffects } from '@/features/tasks/composables/useTasksPageEffects';
import type { Task } from '@/types/tarkov';
type TestRoute = {
  query: Record<string, string | undefined>;
};
const createTask = (id: string): Task =>
  ({
    experience: 0,
    id,
    kappaRequired: false,
    lightkeeperRequired: false,
    minPlayerLevel: 1,
    name: `Task ${id}`,
    objectives: [],
    taskRequirements: [],
  }) as Task;
const createRoute = (task?: string, highlightObjective?: string) =>
  reactive<TestRoute>({ query: { task, highlightObjective } });
type EffectsHarnessOptions = {
  contextKey?: string;
  initialIds: string[];
  routeTask?: string;
  taskListRef?: Ref<HTMLElement | null>;
  visibleTaskCount?: number;
};
const createEffectsHarness = ({
  contextKey = 'available|asc',
  initialIds,
  routeTask,
  taskListRef,
  visibleTaskCount: initialVisibleTaskCount = 8,
}: EffectsHarnessOptions) => {
  const context = ref(contextKey);
  const localProgressRevision = ref(0);
  const filteredTasksState = ref(initialIds.map(createTask));
  const visibleTaskCount = ref(initialVisibleTaskCount);
  const checkAndLoadMore = vi.fn(async () => undefined);
  const handleTaskQueryParam = vi.fn();
  useTasksPageEffects({
    batchSize: 8,
    checkAndLoadMore,
    deliberateContextKey: context,
    filteredTasks: computed(() => filteredTasksState.value),
    handleTaskQueryParam,
    localProgressRevision,
    metadataStore: { fetchMapSpawnsData: vi.fn(async () => undefined) },
    route: createRoute(routeTask),
    selectedMapData: computed(() => null),
    showMapDisplay: computed(() => false),
    stopResize: vi.fn(),
    taskListRef,
    tasksLoading: ref(false),
    visibleTaskCount,
  });
  const setFilteredIds = (ids: string[]) => {
    filteredTasksState.value = ids.map(createTask);
  };
  return { checkAndLoadMore, context, localProgressRevision, setFilteredIds, visibleTaskCount };
};
const taskIds = (prefix: string, count: number) =>
  Array.from({ length: count }, (_value, index) => `${prefix}${index + 1}`);
describe('useTasksPageEffects', () => {
  it('does not run load-more when filtered task ids are unchanged', async () => {
    const metadataStore = {
      fetchMapSpawnsData: vi.fn(async () => undefined),
    };
    const showMapDisplay = computed(() => true);
    const selectedMapData = computed(() => ({ id: 'woods' }));
    const stopResize = vi.fn();
    const filteredTasksState = ref([createTask('1')]);
    const filteredTasks = computed(() => filteredTasksState.value);
    const visibleTaskCount = ref(8);
    const checkAndLoadMore = vi.fn(async () => undefined);
    const route = createRoute();
    const tasksLoading = ref(false);
    const handleTaskQueryParam = vi.fn();
    useTasksPageEffects({
      batchSize: 8,
      checkAndLoadMore,
      filteredTasks,
      handleTaskQueryParam,
      metadataStore,
      route,
      selectedMapData,
      showMapDisplay,
      stopResize,
      tasksLoading,
      visibleTaskCount,
    });
    filteredTasksState.value = [createTask('1')];
    await nextTick();
    await nextTick();
    expect(checkAndLoadMore).not.toHaveBeenCalled();
  });
  it('fetches map spawns, resets paging, and handles deep-link query', async () => {
    const metadataStore = {
      fetchMapSpawnsData: vi.fn(async () => undefined),
    };
    const showMapDisplay = computed(() => true);
    const selectedMapData = computed(() => ({ id: 'woods' }));
    const stopResize = vi.fn();
    const filteredTasksState = ref([createTask('1')]);
    const filteredTasks = computed(() => filteredTasksState.value);
    const visibleTaskCount = ref(8);
    const checkAndLoadMore = vi.fn(async () => undefined);
    const route = createRoute('task-1');
    const tasksLoading = ref(false);
    const handleTaskQueryParam = vi.fn(() => {
      route.query.task = undefined;
    });
    useTasksPageEffects({
      batchSize: 8,
      checkAndLoadMore,
      filteredTasks,
      handleTaskQueryParam,
      metadataStore,
      route,
      selectedMapData,
      showMapDisplay,
      stopResize,
      tasksLoading,
      visibleTaskCount,
    });
    filteredTasksState.value = [createTask('1'), createTask('2')];
    await nextTick();
    await nextTick();
    expect(metadataStore.fetchMapSpawnsData).toHaveBeenCalledTimes(1);
    expect(visibleTaskCount.value).toBe(2);
    expect(checkAndLoadMore).toHaveBeenCalled();
    expect(handleTaskQueryParam).toHaveBeenCalledTimes(1);
    expect(stopResize).not.toHaveBeenCalled();
  });
  it('attempts deep-link handling immediately even when filtered tasks are empty', async () => {
    const metadataStore = {
      fetchMapSpawnsData: vi.fn(async () => undefined),
    };
    const showMapDisplay = computed(() => false);
    const selectedMapData = computed(() => null);
    const stopResize = vi.fn();
    const filteredTasksState = ref<Task[]>([]);
    const filteredTasks = computed(() => filteredTasksState.value);
    const visibleTaskCount = ref(8);
    const checkAndLoadMore = vi.fn(async () => undefined);
    const route = createRoute('task-1');
    const tasksLoading = ref(false);
    const handleTaskQueryParam = vi.fn();
    useTasksPageEffects({
      batchSize: 8,
      checkAndLoadMore,
      filteredTasks,
      handleTaskQueryParam,
      metadataStore,
      route,
      selectedMapData,
      showMapDisplay,
      stopResize,
      tasksLoading,
      visibleTaskCount,
    });
    await nextTick();
    expect(handleTaskQueryParam).toHaveBeenCalledTimes(1);
  });
  it('retries deep-link handling when filtered task ids change without a count change', async () => {
    const metadataStore = {
      fetchMapSpawnsData: vi.fn(async () => undefined),
    };
    const showMapDisplay = computed(() => false);
    const selectedMapData = computed(() => null);
    const stopResize = vi.fn();
    const filteredTasksState = ref<Task[]>([createTask('task-hidden')]);
    const filteredTasks = computed(() => filteredTasksState.value);
    const visibleTaskCount = ref(8);
    const checkAndLoadMore = vi.fn(async () => undefined);
    const route = createRoute('task-target');
    const tasksLoading = ref(false);
    const handleTaskQueryParam = vi.fn();
    useTasksPageEffects({
      batchSize: 8,
      checkAndLoadMore,
      filteredTasks,
      handleTaskQueryParam,
      metadataStore,
      route,
      selectedMapData,
      showMapDisplay,
      stopResize,
      tasksLoading,
      visibleTaskCount,
    });
    await nextTick();
    handleTaskQueryParam.mockClear();
    filteredTasksState.value = [createTask('task-target')];
    await nextTick();
    await nextTick();
    expect(handleTaskQueryParam).toHaveBeenCalledTimes(1);
  });
  it('preserves loaded batches when progress shrinks the filtered list', async () => {
    const harness = createEffectsHarness({
      initialIds: taskIds('task-', 30),
      visibleTaskCount: 24,
    });
    harness.localProgressRevision.value += 1;
    harness.setFilteredIds(taskIds('task-', 30).filter((id) => id !== 'task-3'));
    await nextTick();
    await nextTick();
    expect(harness.visibleTaskCount.value).toBe(24);
    expect(harness.checkAndLoadMore).toHaveBeenCalled();
  });
  it('preserves at least one batch for a shallow progress-shrunk list', async () => {
    const harness = createEffectsHarness({ initialIds: ['a', 'b', 'c'], visibleTaskCount: 3 });
    harness.localProgressRevision.value += 1;
    harness.setFilteredIds(['a', 'c']);
    await nextTick();
    await nextTick();
    expect(harness.visibleTaskCount.value).toBe(2);
  });
  it('resets paging without anchoring for a deliberate context change', async () => {
    const harness = createEffectsHarness({
      initialIds: taskIds('task-', 30),
      visibleTaskCount: 24,
    });
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    harness.localProgressRevision.value += 1;
    harness.context.value = 'locked|asc';
    harness.setFilteredIds(taskIds('other-', 30));
    await nextTick();
    await nextTick();
    expect(harness.visibleTaskCount.value).toBe(8);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(harness.checkAndLoadMore).toHaveBeenCalled();
  });
  it('restores the next surviving card to the completed card position after local progress', async () => {
    const cardRect = (taskId: string, top: number, bottom: number) => {
      const card = document.createElement('div');
      card.dataset.taskId = taskId;
      card.getBoundingClientRect = () => new DOMRect(0, top, 100, bottom - top);
      return card;
    };
    const taskList = document.createElement('div');
    // The fixed app bar ends at y=64; `b` is the first card crossing that line.
    taskList.append(cardRect('a', -100, 50), cardRect('b', 50, 200), cardRect('c', 210, 360));
    const header = document.createElement('header');
    header.getBoundingClientRect = () => new DOMRect(0, 0, 100, 64);
    document.body.append(header, taskList);
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    try {
      const harness = createEffectsHarness({
        initialIds: ['a', 'b', 'c', ...taskIds('rest-', 20)],
        taskListRef: ref(taskList),
        visibleTaskCount: 24,
      });
      harness.localProgressRevision.value += 1;
      harness.setFilteredIds(['a', 'c', ...taskIds('rest-', 20)]);
      // Let the pre-render watcher capture the anchor from the old cards, then
      // swap in the post-removal layout (c slides up by b's height) before the
      // next-tick restore measures it.
      await Promise.resolve();
      taskList.replaceChildren(cardRect('a', -100, 50), cardRect('c', 60, 210));
      await nextTick();
      await nextTick();
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ behavior: 'instant', top: 10 });
      expect(document.activeElement).toBe(document.body);
      // The local bump is consumed: a later background change keeps the count
      // but must not move the scroll position again.
      scrollTo.mockClear();
      harness.setFilteredIds(['a', ...taskIds('rest-', 20)]);
      await nextTick();
      await nextTick();
      expect(harness.visibleTaskCount.value).toBe(21);
      expect(scrollTo).not.toHaveBeenCalled();
    } finally {
      header.remove();
      taskList.remove();
    }
  });
  it('falls back to the next rendered neighbour when the surviving neighbour leaves the slice', async () => {
    const cardRect = (taskId: string, top: number, bottom: number) => {
      const card = document.createElement('div');
      card.dataset.taskId = taskId;
      card.getBoundingClientRect = () => new DOMRect(0, top, 100, bottom - top);
      return card;
    };
    const taskList = document.createElement('div');
    // The fixed app bar ends at y=64; `b` is the first card crossing that line.
    taskList.append(
      cardRect('a', -100, 50),
      cardRect('b', 50, 200),
      cardRect('c', 210, 360),
      cardRect('d', 370, 520)
    );
    const header = document.createElement('header');
    header.getBoundingClientRect = () => new DOMRect(0, 0, 100, 64);
    document.body.append(header, taskList);
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    try {
      const harness = createEffectsHarness({
        initialIds: ['a', 'b', 'c', 'd', ...taskIds('rest-', 20)],
        taskListRef: ref(taskList),
        visibleTaskCount: 8,
      });
      harness.localProgressRevision.value += 1;
      // `b` is completed away and `c` survives but is reordered past the
      // rendered slice, so only `d` can take the anchor position.
      harness.setFilteredIds(['a', 'd', ...taskIds('rest-', 20), 'c']);
      await Promise.resolve();
      taskList.replaceChildren(cardRect('a', -100, 50), cardRect('d', 74, 224));
      await nextTick();
      await nextTick();
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ behavior: 'instant', top: 24 });
    } finally {
      header.remove();
      taskList.remove();
    }
  });
  it('does not anchor background updates or while a deep link owns scrolling', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const background = createEffectsHarness({
      initialIds: taskIds('task-', 30),
      visibleTaskCount: 24,
    });
    background.setFilteredIds(taskIds('task-', 29));
    await nextTick();
    await nextTick();
    expect(background.visibleTaskCount.value).toBe(24);
    expect(scrollTo).not.toHaveBeenCalled();
    const deepLinked = createEffectsHarness({
      initialIds: taskIds('task-', 30),
      routeTask: 'task-3',
      visibleTaskCount: 24,
    });
    deepLinked.localProgressRevision.value += 1;
    deepLinked.setFilteredIds(taskIds('task-', 29));
    await nextTick();
    await nextTick();
    expect(deepLinked.visibleTaskCount.value).toBe(24);
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
