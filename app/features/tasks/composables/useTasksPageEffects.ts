import {
  captureTaskListScrollAnchor,
  resolvePreservedVisibleTaskCount,
  resolveTaskListScrollAnchorTaskId,
  shouldPreserveLoadedTasks,
  type TaskListCardRect,
  type TaskListScrollAnchor,
} from '@/features/tasks/taskListScrollAnchor';
import { logger } from '@/utils/logger';
import type { Task } from '@/types/tarkov';
type RefLike<T> = { value: T };
type ComputedRefLike<T> = Readonly<{ value: T }>;
type TasksPageEffectsInputs = {
  batchSize: number;
  checkAndLoadMore: () => Promise<void> | void;
  /**
   * Fingerprint of the deliberate list context (primary/secondary/user view,
   * map, trader, sort, search and filter preferences, game mode). A change
   * resets paging as before; an unchanged context means the list moved for a
   * progress reason, so loaded batches are preserved. Omit to always reset.
   */
  deliberateContextKey?: ComputedRefLike<string>;
  filteredTasks: ComputedRefLike<Task[]>;
  handleTaskQueryParam: () => Promise<void> | void;
  /**
   * Bumped by the page for its own task actions only. While bumped, the next
   * progress-caused list change restores the scroll anchor; background or
   * teammate updates never move the scroll position or steal focus.
   */
  localProgressRevision?: RefLike<number>;
  metadataStore: {
    fetchMapSpawnsData: () => Promise<unknown>;
  };
  route: {
    query: Record<string, unknown>;
  };
  selectedMapData: ComputedRefLike<unknown>;
  showMapDisplay: ComputedRefLike<boolean>;
  stopResize: () => void;
  taskListRef?: RefLike<HTMLElement | null>;
  tasksLoading: RefLike<boolean>;
  visibleTaskCount: RefLike<number>;
};
export function useTasksPageEffects({
  batchSize,
  checkAndLoadMore,
  deliberateContextKey,
  filteredTasks,
  handleTaskQueryParam,
  localProgressRevision,
  metadataStore,
  route,
  selectedMapData,
  showMapDisplay,
  stopResize,
  taskListRef,
  tasksLoading,
  visibleTaskCount,
}: TasksPageEffectsInputs) {
  const filteredTaskIdsKey = computed(() => filteredTasks.value.map((task) => task.id).join(','));
  // Bottom edge of fixed chrome pinned to the viewport top (the app bar on
  // every width), so an anchored card is never restored underneath it.
  const getAnchorLine = (): number => {
    if (typeof document === 'undefined') return 0;
    let anchorLine = 0;
    for (const header of document.querySelectorAll('header')) {
      const rect = header.getBoundingClientRect();
      if (rect.top <= 0 && rect.bottom > anchorLine) anchorLine = rect.bottom;
    }
    return Number.isFinite(anchorLine) ? anchorLine : 0;
  };
  const getTaskListElement = (): HTMLElement | null | undefined => {
    if (typeof document === 'undefined') return taskListRef?.value;
    return taskListRef?.value ?? document.querySelector('[data-testid="task-list"]');
  };
  const readCardRects = (taskListElement: HTMLElement): TaskListCardRect[] => {
    const seenTaskIds = new Set<string>();
    const rects: TaskListCardRect[] = [];
    for (const card of taskListElement.querySelectorAll<HTMLElement>('[data-task-id]')) {
      const taskId = card.dataset.taskId;
      if (!taskId || seenTaskIds.has(taskId)) continue;
      seenTaskIds.add(taskId);
      const rect = card.getBoundingClientRect();
      rects.push({ bottom: rect.bottom, taskId, top: rect.top });
    }
    return rects;
  };
  const captureScrollAnchor = (): TaskListScrollAnchor | null => {
    const taskListElement = getTaskListElement();
    if (!taskListElement?.isConnected) return null;
    return captureTaskListScrollAnchor(readCardRects(taskListElement), getAnchorLine());
  };
  const findAnchorTargetCard = (
    anchor: TaskListScrollAnchor,
    previousTaskIds: readonly string[]
  ): HTMLElement | undefined => {
    const cards = Array.from(
      getTaskListElement()?.querySelectorAll<HTMLElement>('[data-task-id]') ?? []
    );
    // Resolve only among the cards actually rendered: a survivor reordered
    // outside the rendered slice has no card to restore to, so the next
    // eligible rendered neighbour is the fallback instead.
    const targetTaskId = resolveTaskListScrollAnchorTaskId(
      anchor.taskId,
      previousTaskIds,
      cards.map((card) => card.dataset.taskId ?? '')
    );
    if (!targetTaskId) return undefined;
    return cards.find((card) => card.dataset.taskId === targetTaskId);
  };
  const restoreScrollAnchor = (
    anchor: TaskListScrollAnchor,
    previousTaskIds: readonly string[]
  ) => {
    if (typeof window === 'undefined') return;
    const targetCard = findAnchorTargetCard(anchor, previousTaskIds);
    if (!targetCard) return;
    const delta = targetCard.getBoundingClientRect().top - getAnchorLine() - anchor.offsetTop;
    if (!Number.isFinite(delta) || delta === 0) return;
    // Scroll only: focus is never moved for a progress-caused list change.
    window.scrollTo({ behavior: 'instant', top: window.scrollY + delta });
  };
  // A deep link owns scrolling while `?task=` is present, and a hidden page
  // must not be scrolled from the background.
  const canCaptureScrollAnchor = (): boolean => {
    if (route.query.task) return false;
    if (typeof document === 'undefined') return false;
    return document.visibilityState !== 'hidden';
  };
  let previousDeliberateContextKey = deliberateContextKey?.value;
  let consumedLocalProgressRevision = localProgressRevision?.value ?? 0;
  const consumeDeliberateContext = (): boolean => {
    const nextContextKey = deliberateContextKey?.value;
    const preserveLoaded = shouldPreserveLoadedTasks(previousDeliberateContextKey, nextContextKey);
    previousDeliberateContextKey = nextContextKey;
    return preserveLoaded;
  };
  const consumeLocalProgress = (): boolean => {
    const localProgressRevisionValue = localProgressRevision?.value;
    const hasLocalProgress =
      localProgressRevisionValue !== undefined &&
      localProgressRevisionValue !== consumedLocalProgressRevision;
    consumedLocalProgressRevision = localProgressRevisionValue ?? consumedLocalProgressRevision;
    return hasLocalProgress;
  };
  const captureLocalScrollAnchor = (
    preserveLoaded: boolean,
    hasLocalProgress: boolean
  ): TaskListScrollAnchor | null => {
    if (!preserveLoaded || !hasLocalProgress) return null;
    return canCaptureScrollAnchor() ? captureScrollAnchor() : null;
  };
  const hasListChanged = (newTasks: Task[], oldTasks: Task[] | undefined): boolean =>
    !oldTasks ||
    newTasks.length !== oldTasks.length ||
    newTasks.some((task, index) => task.id !== oldTasks[index]?.id);
  watch(
    [showMapDisplay, selectedMapData],
    ([showMap, selectedMap]) => {
      if (!showMap || !selectedMap) return;
      metadataStore.fetchMapSpawnsData().catch((error) => {
        logger.error('[Tasks] Failed to load map spawn data:', error);
      });
    },
    { immediate: true }
  );
  watch(showMapDisplay, (isVisible) => {
    if (!isVisible) {
      stopResize();
    }
  });
  watch(
    () => filteredTasks.value,
    (newTasks, oldTasks) => {
      const preserveLoaded = consumeDeliberateContext();
      const hasLocalProgress = consumeLocalProgress();
      if (!hasListChanged(newTasks, oldTasks)) return;
      const scrollAnchor = captureLocalScrollAnchor(preserveLoaded, hasLocalProgress);
      visibleTaskCount.value = preserveLoaded
        ? resolvePreservedVisibleTaskCount(visibleTaskCount.value, batchSize, newTasks.length)
        : Math.min(batchSize, newTasks.length);
      void nextTick(() => {
        if (scrollAnchor) {
          restoreScrollAnchor(scrollAnchor, scrollAnchor.taskIds);
        }
        void checkAndLoadMore();
      });
    }
  );
  watch(
    [
      () => route.query.task,
      () => route.query.highlightObjective,
      tasksLoading,
      filteredTaskIdsKey,
    ],
    ([taskQueryParam, , loading]) => {
      if (taskQueryParam && !loading) {
        void handleTaskQueryParam();
      }
    },
    { immediate: true, flush: 'post' }
  );
}
