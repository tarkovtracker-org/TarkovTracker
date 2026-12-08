import { storeToRefs } from 'pinia';
import { useDashboardFocusAnalytics } from '@/composables/useDashboardFocusAnalytics';
import { useRouteSearchQuery } from '@/composables/useRouteSearchQuery';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { useProgressStore } from '@/stores/useProgress';
import { getQueryString } from '@/utils/routeHelpers';
import { isTaskListPath, resolveTaskRouteView, TASK_ROUTE_PATHS } from '@/utils/taskRouteView';
import type { Task } from '@/types/tarkov';
import type { TaskSecondaryView } from '@/types/taskFilter';
export type UseTaskDeepLinkOptions = {
  filteredTasks: Ref<Task[]>;
  expandMapPanel?: () => void;
  leafletMapRef: Ref<{
    activateObjectivePopup: (id: string) => boolean;
    closeActivePopup: () => void;
  } | null>;
};
export interface UseTaskDeepLinkReturn {
  pinnedTaskId: Ref<string | null>;
  pinnedTask: ComputedRef<Task | null>;
  clearPinnedTask: () => void;
  handleTaskQueryParam: () => Promise<void>;
  scrollToTask: (taskId: string) => Promise<boolean>;
  highlightTask: (taskElement: HTMLElement) => void;
  highlightObjective: (objectiveId: string) => Promise<void>;
  cleanup: () => void;
}
export function useTaskDeepLink({
  filteredTasks,
  expandMapPanel,
  leafletMapRef,
}: UseTaskDeepLinkOptions): UseTaskDeepLinkReturn {
  const route = useRoute();
  const router = useRouter();
  const { setSearchQuery } = useRouteSearchQuery();
  const metadataStore = useMetadataStore();
  const preferencesStore = usePreferencesStore();
  const progressStore = useProgressStore();
  const { trackFocusedTaskVisible } = useDashboardFocusAnalytics();
  const { tasks } = storeToRefs(metadataStore);
  const { tasksCompletions, unlockedTasks, tasksFailed } = storeToRefs(progressStore);
  const pinnedTaskId = ref<string | null>(null);
  const linkedMapTask = shallowRef<{ taskId: string; mapId: string } | null>(null);
  const highlightTimeout = ref<ReturnType<typeof setTimeout> | null>(null);
  const objectiveHighlightTimeout = ref<ReturnType<typeof setTimeout> | null>(null);
  const findFocusableTask = (taskId: string | null) => {
    const linked = linkedMapTask.value;
    if (linked?.taskId === taskId && linked.mapId === preferencesStore.getTaskMapView) {
      return tasks.value.find((task) => task.id === taskId);
    }
    return filteredTasks.value.find((task) => task.id === taskId);
  };
  const pinnedTask = computed(() => findFocusableTask(pinnedTaskId.value) ?? null);
  const clearPinnedTask = () => {
    pinnedTaskId.value = null;
    linkedMapTask.value = null;
  };
  const lightkeeperTraderId = computed(() => metadataStore.getTraderByName('lightkeeper')?.id);
  const getTaskStatus = (taskId: string): TaskSecondaryView => {
    const userView = preferencesStore.getTaskUserView;
    if (userView === 'all') {
      if (!preferencesStore.getShowAllFilter) preferencesStore.setShowAllFilter(true);
      return 'all';
    }
    if (tasksFailed.value[taskId]?.[userView]) return 'failed';
    if (tasksCompletions.value[taskId]?.[userView]) return 'completed';
    return unlockedTasks.value[taskId]?.[userView] ? 'available' : 'locked';
  };
  const highlightTask = (taskElement: HTMLElement) => {
    taskElement.classList.add(
      'ring-2',
      'ring-primary-500',
      'ring-offset-2',
      'ring-offset-surface-900'
    );
    if (highlightTimeout.value) {
      clearTimeout(highlightTimeout.value);
    }
    highlightTimeout.value = setTimeout(() => {
      taskElement.classList.remove(
        'ring-2',
        'ring-primary-500',
        'ring-offset-2',
        'ring-offset-surface-900'
      );
      highlightTimeout.value = null;
    }, 2000);
  };
  const waitForObjectiveElement = async (
    objectiveId: string,
    maxAttempts = 30
  ): Promise<HTMLElement | null> => {
    return new Promise((resolve) => {
      let done = false;
      let observer: MutationObserver | null = null;
      let timeoutId: ReturnType<typeof setTimeout> | null = null;
      const timeoutMs = maxAttempts * 50;
      const cleanup = () => {
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        if (observer) {
          observer.disconnect();
          observer = null;
        }
      };
      const checkElement = () => {
        const element =
          document.getElementById(`objective-${objectiveId}`) ??
          document.querySelector<HTMLElement>(`[data-objective-ids*="${objectiveId}"]`);
        if (element && !done) {
          done = true;
          cleanup();
          resolve(element);
        }
        return element;
      };
      if (checkElement()) return;
      observer = new MutationObserver(() => {
        if (done) return;
        checkElement();
      });
      const observeTarget =
        document.getElementById('task-list') ||
        document.getElementById('task-container') ||
        document.body;
      observer.observe(observeTarget, { childList: true, subtree: true });
      timeoutId = setTimeout(() => {
        if (done) return;
        done = true;
        cleanup();
        resolve(checkElement() || null);
      }, timeoutMs);
    });
  };
  const highlightObjective = async (objectiveId: string) => {
    if (objectiveHighlightTimeout.value) {
      clearTimeout(objectiveHighlightTimeout.value);
      objectiveHighlightTimeout.value = null;
    }
    document.querySelectorAll('.objective-highlight').forEach((element) => {
      element.classList.remove('objective-highlight');
    });
    const element = await waitForObjectiveElement(objectiveId, 30);
    if (!element) return;
    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    element.classList.add('objective-highlight');
    objectiveHighlightTimeout.value = setTimeout(() => {
      element.classList.remove('objective-highlight');
      objectiveHighlightTimeout.value = null;
    }, 3500);
  };
  const waitForTaskToRender = async (taskId: string, maxAttempts = 10) => {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      await nextTick();
      if (findFocusableTask(taskId)) {
        return true;
      }
      if (attempt < maxAttempts - 1) {
        await new Promise((resolve) => {
          setTimeout(resolve, 25);
        });
      }
    }
    return Boolean(findFocusableTask(taskId));
  };
  const waitForTaskElement = async (taskId: string, maxAttempts = 40) => {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      await nextTick();
      const taskElement = document.getElementById(`task-${taskId}`);
      if (taskElement) {
        return taskElement;
      }
      if (attempt < maxAttempts - 1) {
        await new Promise((resolve) => {
          setTimeout(resolve, 25);
        });
      }
    }
    return document.getElementById(`task-${taskId}`);
  };
  const scrollToTask = async (taskId: string, isCurrent = () => true) => {
    if (!(await waitForTaskToRender(taskId)) || !isCurrent()) return false;
    pinnedTaskId.value = taskId;
    const focusedTaskElement = await waitForTaskElement(taskId);
    if (!focusedTaskElement || !isCurrent()) return false;
    focusedTaskElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
    highlightTask(focusedTaskElement);
    return true;
  };
  // Only the list shows every task; the maps and graph routes hand plain task links to it.
  const handOffToListRoute = async (keepTaskView: boolean) => {
    if (keepTaskView || isTaskListPath(route.path)) return false;
    await router.replace({ path: TASK_ROUTE_PATHS.list, query: { ...route.query } });
    return true;
  };
  const showLinkedObjective = async (objectiveId: string | undefined, isCurrent: () => boolean) => {
    if (!objectiveId) return true;
    await highlightObjective(objectiveId);
    if (!isCurrent()) return false;
    leafletMapRef.value?.activateObjectivePopup(objectiveId);
    return true;
  };
  const prepareMapFocus = (taskId: string, focusOnMap: boolean) => {
    linkedMapTask.value = focusOnMap ? { taskId, mapId: preferencesStore.getTaskMapView } : null;
    if (focusOnMap) expandMapPanel?.();
  };
  const finishTaskLink = async (
    taskId: string,
    objectiveId: string | undefined,
    isCurrent: () => boolean
  ) => {
    if (!(await scrollToTask(taskId, isCurrent))) return;
    trackFocusedTaskVisible(taskId);
    if (!(await showLinkedObjective(objectiveId, isCurrent)) || !isCurrent()) return;
    // Keep the chosen filter when consuming the link; an absent status restores Available.
    const nextQuery = {
      ...route.query,
      status: preferencesStore.getTaskSecondaryView,
    } as Record<string, string | string[] | undefined>;
    delete nextQuery.task;
    delete nextQuery.highlightObjective;
    delete nextQuery.focus;
    router.replace({ query: nextQuery });
  };
  const handleTaskQueryParam = async () => {
    const taskId = getQueryString(route.query.task);
    const objectiveIdToHighlight = getQueryString(route.query.highlightObjective);
    if (!taskId) return;
    const taskInMetadata = tasks.value.find((t) => t.id === taskId);
    if (!taskInMetadata) return;
    // Settle the cleared search before any hand-off reads the query, or it would restore it.
    const startPath = router.currentRoute.value.path;
    const isCurrent = () => {
      const current = router.currentRoute.value;
      return current.path === startPath && getQueryString(current.query.task) === taskId;
    };
    // Queued behind any pending search write, so that write cannot restore `q` afterwards.
    await setSearchQuery('');
    // The user may have left while the queue drained; never pull them back to the list.
    if (!isCurrent()) return;
    const focusOnMap =
      resolveTaskRouteView(route.path) === 'maps' && getQueryString(route.query.focus) === 'map';
    if (await handOffToListRoute(focusOnMap || Boolean(objectiveIdToHighlight))) return;
    if (!objectiveIdToHighlight) {
      const isKappaRequired = taskInMetadata.kappaRequired === true;
      const isLightkeeperTraderTask =
        lightkeeperTraderId.value !== undefined
          ? taskInMetadata.trader?.id === lightkeeperTraderId.value
          : taskInMetadata.trader?.name?.toLowerCase() === 'lightkeeper';
      const isLightkeeperTask =
        taskInMetadata.lightkeeperRequired === true || isLightkeeperTraderTask;
      const isNonSpecial = !isKappaRequired && !isLightkeeperTask;
      const canEvaluateRequiredKeys = metadataStore.tasksObjectivesHydrated;
      const hasRequiredKeys =
        canEvaluateRequiredKeys && (taskInMetadata.requiredKeys?.length ?? 0) > 0;
      if (isLightkeeperTask && !preferencesStore.getShowLightkeeperTasks) {
        preferencesStore.setShowLightkeeperTasks(true);
      }
      if (isKappaRequired && preferencesStore.getHideNonKappaTasks) {
        preferencesStore.setHideNonKappaTasks(false);
      }
      if (isNonSpecial && !preferencesStore.getShowNonSpecialTasks) {
        preferencesStore.setShowNonSpecialTasks(true);
      }
      if (
        canEvaluateRequiredKeys &&
        !hasRequiredKeys &&
        preferencesStore.getOnlyTasksWithRequiredKeys
      ) {
        preferencesStore.setOnlyTasksWithRequiredKeys(false);
      }
      if (preferencesStore.getTaskSecondaryView !== 'all') {
        preferencesStore.setTaskSecondaryView(getTaskStatus(taskId));
      }
      preferencesStore.setTaskPrimaryView(focusOnMap ? 'maps' : 'all');
    }
    prepareMapFocus(taskId, focusOnMap);
    await finishTaskLink(taskId, objectiveIdToHighlight, isCurrent);
  };
  const cleanup = () => {
    if (highlightTimeout.value) {
      clearTimeout(highlightTimeout.value);
      highlightTimeout.value = null;
    }
    if (objectiveHighlightTimeout.value) {
      clearTimeout(objectiveHighlightTimeout.value);
      objectiveHighlightTimeout.value = null;
    }
  };
  return {
    pinnedTaskId,
    pinnedTask,
    clearPinnedTask,
    handleTaskQueryParam,
    scrollToTask,
    highlightTask,
    highlightObjective,
    cleanup,
  };
}
