import { useActionHistoryStore } from '@/stores/useActionHistoryStore';
import { useMetadataStore } from '@/stores/useMetadata';
import { useTarkovStore } from '@/stores/useTarkov';
import {
  hasImportedAcceptance,
  strictAcceptancePredecessor,
} from '@/utils/shiftingBalanceAcceptance';
import {
  hasUnconfirmableStatusClock,
  isAvailabilityConfirmed,
  taskStatusTimestamp,
} from '@/utils/taskAvailabilityConfirmation';
import { otherRequirementsSignature } from '@/utils/taskOtherRequirements';
import { provesStartGates, releaseRecordedStoryObjectives } from '@/utils/taskProgress';
import { taskStatusSnapshot } from '@/utils/taskStatus';
import type { TaskActionPayload } from '@/composables/useTaskActions';
import type { TaskAvailabilityConfirmation } from '@/types/progress';
import type { Task, TaskObjective } from '@/types/tarkov';
interface TaskNotificationReturn {
  taskStatusUpdated: Ref<boolean>;
  taskStatus: Ref<string>;
  showUndoButton: Ref<boolean>;
  onTaskAction: (event: TaskActionPayload) => void;
  undoLastAction: () => Promise<void>;
  closeNotification: () => void;
  cleanup: () => void;
}
export function useTaskNotification(): TaskNotificationReturn {
  const { t } = useI18n({ useScope: 'global' });
  const actionHistoryStore = useActionHistoryStore();
  const metadataStore = useMetadataStore();
  const tarkovStore = useTarkovStore();
  const tasks = computed(() => metadataStore.tasks);
  const taskStatusUpdated = ref(false);
  const taskStatus = ref('');
  const showUndoButton = ref(false);
  const notificationTimeout = ref<ReturnType<typeof setTimeout> | null>(null);
  const updateTaskStatus = (statusKey: string, taskName: string, showUndo = false) => {
    if (notificationTimeout.value !== null) {
      clearTimeout(notificationTimeout.value);
      notificationTimeout.value = null;
    }
    taskStatus.value = t(statusKey, { name: taskName });
    taskStatusUpdated.value = true;
    showUndoButton.value = showUndo;
    notificationTimeout.value = setTimeout(() => {
      taskStatusUpdated.value = false;
      notificationTimeout.value = null;
    }, 5000);
  };
  const closeNotification = () => {
    if (notificationTimeout.value !== null) {
      clearTimeout(notificationTimeout.value);
      notificationTimeout.value = null;
    }
    taskStatusUpdated.value = false;
  };
  watch(
    () => actionHistoryStore.undoStack,
    () => {
      showUndoButton.value = false;
      closeNotification();
    },
    { flush: 'sync' }
  );
  const entryTitleKeys: Record<TaskActionPayload['action'], string> = {
    active: 'activity_log.entry.active',
    complete: 'activity_log.entry.completed',
    uncomplete: 'activity_log.entry.uncompleted',
    fail: 'activity_log.entry.failed',
    reset_failed: 'activity_log.entry.reset_failed',
    available: 'activity_log.entry.available',
  };
  const handleTaskObjectives = (
    objectives: TaskObjective[],
    action: 'setTaskObjectiveComplete' | 'setTaskObjectiveUncomplete'
  ) => {
    objectives.forEach((o) => {
      if (action === 'setTaskObjectiveUncomplete') {
        tarkovStore.setTaskObjectiveUncomplete(o.id);
        return;
      }
      tarkovStore.setTaskObjectiveComplete(o.id);
      if (o.count !== undefined && o.count > 0) tarkovStore.setObjectiveCount(o.id, o.count);
    });
  };
  const clearTaskObjectives = (objectives: TaskObjective[]) => {
    objectives.forEach((objective) => {
      if (!objective?.id) return;
      tarkovStore.setTaskObjectiveUncomplete(objective.id);
      const currentCount = tarkovStore.getObjectiveCount(objective.id);
      if ((objective.count ?? 0) > 0 || currentCount > 0) {
        tarkovStore.setObjectiveCount(objective.id, 0);
      }
    });
  };
  const alternativeObjectives = (taskId: string) =>
    tasks.value.find((task) => task.id === taskId)?.objectives ?? [];
  const failAlternatives = (alternatives: string[] | undefined) => {
    if (!Array.isArray(alternatives)) return;
    for (const taskId of alternatives) {
      if (tarkovStore.isTaskComplete(taskId)) continue;
      tarkovStore.setTaskFailed(taskId);
      clearTaskObjectives(alternativeObjectives(taskId));
    }
  };
  const needsLevel = (currentLevel: unknown, minLevel: number) =>
    typeof currentLevel !== 'number' || !Number.isFinite(currentLevel) || currentLevel < minLevel;
  const raiseToMinLevel = (minLevel: number | undefined) => {
    if (minLevel !== undefined && needsLevel(tarkovStore.playerLevel(), minLevel)) {
      tarkovStore.setLevel(minLevel);
    }
  };
  type AvailabilitySnapshot = {
    saved: TaskAvailabilityConfirmation;
    epoch: number;
    imported: boolean;
    predecessor?: { id: string; captured: number; current: string };
  };
  type UndoContext = {
    event: TaskActionPayload;
    task: Task | undefined;
    previousAcceptance: boolean | undefined;
    previousConfirmation: AvailabilitySnapshot | undefined;
    alternativeAcceptances: ReadonlyMap<string, boolean | undefined>;
    releaseStoryObjectives: () => void;
  };
  const restoreTaskAcceptance = (taskId: string, active: boolean | undefined) => {
    if (active === undefined) tarkovStore.setTaskAcceptanceUnknown(taskId);
    else if (active) tarkovStore.setTaskActive(taskId);
    else tarkovStore.setTaskUncompleted(taskId, { restoreAcceptance: true });
  };
  const restoreSelectedAcceptance = ({ event, previousAcceptance }: UndoContext) =>
    restoreTaskAcceptance(event.taskId, previousAcceptance);
  const previousAcceptance = (taskId: string): boolean | undefined => {
    const active = tarkovStore.getCurrentProgressData()?.taskCompletions?.[taskId]?.active;
    return typeof active === 'boolean' ? active : undefined;
  };
  const captureAvailabilityPredecessor = (
    task: Task,
    completions: ReturnType<typeof tarkovStore.getCurrentProgressData>['taskCompletions']
  ) => {
    const id = strictAcceptancePredecessor(task);
    if (!id) return;
    const status = completions?.[id];
    return { id, captured: taskStatusTimestamp(status), current: taskStatusSnapshot(status) };
  };
  const captureAvailability = (task: Task | undefined): AvailabilitySnapshot | undefined => {
    if (!task) return;
    const { taskAvailability, taskCompletions, progressEpoch } =
      tarkovStore.getCurrentProgressData();
    const confirmation = taskAvailability?.[task.id];
    if (!confirmation) return;
    const imported = hasImportedAcceptance(task.id, {
      completions: taskCompletions ?? {},
      confirmations: taskAvailability,
    });
    if (
      !imported &&
      !isAvailabilityConfirmed(
        confirmation,
        taskCompletions?.[task.id],
        otherRequirementsSignature(task, taskCompletions)
      )
    )
      return;
    return {
      saved: { ...confirmation },
      imported,
      epoch: progressEpoch ?? 0,
      predecessor: captureAvailabilityPredecessor(task, taskCompletions),
    };
  };
  const readTaskStatus = (id: string) =>
    taskStatusSnapshot(tarkovStore.getCurrentProgressData()?.taskCompletions?.[id]);
  const rebaseEarlierConfirmations = (id: string, previous: string, current: string) => {
    for (const action of actionHistoryStore.undoStack) {
      action.rebaseAcceptancePredecessor?.(id, previous, current);
    }
  };
  const confirmationStillMatches = (task: Task, snapshot: AvailabilitySnapshot) => {
    const progress = tarkovStore.getCurrentProgressData();
    const current = progress?.taskAvailability?.[task.id];
    const previous = snapshot.saved;
    return (
      (progress?.progressEpoch ?? 0) === snapshot.epoch &&
      current?.timestamp === previous.timestamp &&
      current.requirements === previous.requirements
    );
  };
  const restorableRequirements = (task: Task, snapshot: AvailabilitySnapshot) => {
    if (snapshot.imported) return snapshot.saved.requirements;
    const completions = tarkovStore.getCurrentProgressData()?.taskCompletions;
    const predecessor = snapshot.predecessor;
    if (predecessor && taskStatusSnapshot(completions?.[predecessor.id]) !== predecessor.current) {
      return;
    }
    const original = predecessor
      ? { ...completions, [predecessor.id]: { timestamp: predecessor.captured } }
      : completions;
    if (otherRequirementsSignature(task, original) === snapshot.saved.requirements) {
      return otherRequirementsSignature(task, completions);
    }
  };
  const restoreAvailability = ({ task, previousConfirmation }: UndoContext) => {
    if (!task || !previousConfirmation || !confirmationStillMatches(task, previousConfirmation))
      return;
    const requirements = restorableRequirements(task, previousConfirmation);
    if (requirements) tarkovStore.confirmTaskAvailability(task.id, requirements);
  };
  const captureAlternativeAcceptances = (alternatives: string[] | undefined) =>
    new Map(
      (Array.isArray(alternatives) ? alternatives : [])
        .filter((id) => !tarkovStore.isTaskComplete(id))
        .map((id) => [id, previousAcceptance(id)] as const)
    );
  const checkAcceptanceRestores = (context: UndoContext) => {
    const completions = tarkovStore.getCurrentProgressData()?.taskCompletions;
    const restores = [
      [context.event.taskId, context.previousAcceptance] as const,
      ...context.alternativeAcceptances,
    ];
    if (
      restores.some(
        ([id, active]) => active === undefined && hasUnconfirmableStatusClock(completions?.[id])
      )
    ) {
      throw new Error('Task acceptance clock cannot advance');
    }
  };
  const showUndoStatus = ({ event }: UndoContext, statusKey: string) => {
    updateTaskStatus(statusKey, event.taskName);
  };
  const uncompleteObjectives = (task: Task | undefined) => {
    if (task?.objectives) handleTaskObjectives(task.objectives, 'setTaskObjectiveUncomplete');
  };
  // 'available' mutates an unbounded set of prerequisite tasks and is not safely reversible.
  const undoHandlers: Partial<Record<TaskActionPayload['action'], (context: UndoContext) => void>> =
    {
      active: (context) => {
        restoreSelectedAcceptance(context);
        restoreAvailability(context);
        context.releaseStoryObjectives();
        showUndoStatus(context, 'page.tasks.questcard.undo_active');
      },
      complete: (context) => {
        checkAcceptanceRestores(context);
        restoreSelectedAcceptance(context);
        restoreAvailability(context);
        context.releaseStoryObjectives();
        uncompleteObjectives(context.task);
        for (const [taskId, active] of context.alternativeAcceptances) {
          restoreTaskAcceptance(taskId, active);
          handleTaskObjectives(alternativeObjectives(taskId), 'setTaskObjectiveUncomplete');
        }
        showUndoStatus(context, 'page.tasks.questcard.undo_complete');
      },
      uncomplete: (context) => {
        tarkovStore.setTaskComplete(context.event.taskId);
        if (context.task?.objectives) {
          handleTaskObjectives(context.task.objectives, 'setTaskObjectiveComplete');
        }
        const { statusWrite, taskId } = context.event;
        const written = statusWrite?.alternatives;
        failAlternatives(
          statusWrite ? [...(written?.keys() ?? [])] : metadataStore.alternativeTasks[taskId]
        );
        raiseToMinLevel(context.task?.minPlayerLevel);
        showUndoStatus(context, 'page.tasks.questcard.undo_uncomplete');
      },
      reset_failed: (context) => {
        if (context.event.wasManualFail) {
          tarkovStore.setTaskFailed(context.event.taskId, { manual: true });
        } else {
          tarkovStore.setTaskFailed(context.event.taskId);
        }
        if (context.task?.objectives) clearTaskObjectives(context.task.objectives);
        showUndoStatus(context, 'page.tasks.questcard.undo_reset_failed');
      },
      fail: (context) => {
        restoreSelectedAcceptance(context);
        restoreAvailability(context);
        context.releaseStoryObjectives();
        uncompleteObjectives(context.task);
        showUndoStatus(context, 'page.tasks.questcard.undo_failed');
      },
    };
  const taskProvesStartGates = (task: Task) => {
    const data = tarkovStore.getCurrentProgressData();
    return provesStartGates(
      task,
      data?.taskCompletions?.[task.id],
      data?.taskAvailability?.[task.id],
      data?.taskCompletions
    );
  };
  const capturesConfirmation = ({ action, statusWrite }: TaskActionPayload) =>
    Boolean(statusWrite && (action === 'active' || action === 'complete' || action === 'fail'));
  /** Register a reversible action in the global undo store for actions we can revert. */
  const registerUndo = (event: TaskActionPayload, description: string) => {
    const handler = undoHandlers[event.action];
    if (!handler) return;
    const task = tasks.value.find(({ id }) => id === event.taskId);
    const alternatives = metadataStore.alternativeTasks[event.taskId];
    const context: UndoContext = {
      event,
      task,
      previousAcceptance: previousAcceptance(event.taskId),
      previousConfirmation: capturesConfirmation(event) ? captureAvailability(task) : undefined,
      alternativeAcceptances: captureAlternativeAcceptances(
        event.action === 'complete' ? alternatives : undefined
      ),
      releaseStoryObjectives: () =>
        releaseRecordedStoryObjectives({
          store: tarkovStore,
          recorded: event.recordedStoryObjectives ?? [],
          tasks: tasks.value ?? [],
          provesStartGates: taskProvesStartGates,
        }),
    };
    const { taskId, statusWrite } = event;
    const epoch = tarkovStore.getCurrentProgressData()?.progressEpoch ?? 0;
    const previousStatuses = new Map(
      [taskId, ...(alternatives ?? [])].map((id) => [id, readTaskStatus(id)])
    );
    const writtenStatuses = (): [string, string][] =>
      statusWrite?.selected === undefined
        ? []
        : [[taskId, statusWrite.selected], ...(statusWrite.alternatives ?? [])];
    const rebasePriorWrites = () => {
      for (const [id] of writtenStatuses()) {
        const previous = previousStatuses.get(id);
        if (previous === undefined) continue;
        const current = readTaskStatus(id);
        rebaseEarlierConfirmations(id, previous, current);
        const prior = actionHistoryStore.undoStack.findLast(({ taskStatusWrite: status }) => {
          if (!status) return false;
          const snapshot =
            id === status.taskId ? status.write.selected : status.write.alternatives?.get(id);
          return snapshot === previous;
        })?.taskStatusWrite;
        if (prior?.taskId === id) prior.write.selected = current;
        else prior?.write.alternatives?.set(id, current);
      }
    };
    actionHistoryStore.pushAction({
      id: `task-${event.taskId}-${Date.now()}`,
      description,
      taskStatusWrite: statusWrite && { taskId, write: statusWrite },
      rebaseAcceptancePredecessor: (id, previous, current) => {
        const predecessor = context.previousConfirmation?.predecessor;
        if (predecessor?.id === id && predecessor.current === previous) {
          predecessor.current = current;
        }
      },
      canUndo: () => {
        const sameEpoch = (tarkovStore.getCurrentProgressData()?.progressEpoch ?? 0) === epoch;
        const statusMatches =
          !statusWrite ||
          (statusWrite.selected !== undefined &&
            writtenStatuses().every(([id, status]) => readTaskStatus(id) === status));
        if (!sameEpoch || !statusMatches) showUndoButton.value = false;
        return sameEpoch && statusMatches;
      },
      undo: () => {
        handler(context);
        rebasePriorWrites();
        showUndoButton.value = false;
      },
    });
  };
  const showActionStatus = (event: TaskActionPayload) => {
    if (event.undoKey) {
      updateTaskStatus(event.undoKey, event.taskName, false);
    } else if (event.statusKey) {
      // Only offer the inline Undo button for actions we can actually reverse.
      updateTaskStatus(event.statusKey, event.taskName, event.action !== 'available');
    }
  };
  const onTaskAction = (event: TaskActionPayload) => {
    const title = t(entryTitleKeys[event.action], { name: event.taskName });
    registerUndo(event, title);
    showActionStatus(event);
  };
  const undoLastAction = () => {
    return actionHistoryStore.undoLastAction();
  };
  const cleanup = () => {
    if (notificationTimeout.value !== null) {
      clearTimeout(notificationTimeout.value);
      notificationTimeout.value = null;
    }
  };
  onScopeDispose(cleanup);
  return {
    taskStatusUpdated,
    taskStatus,
    showUndoButton,
    onTaskAction,
    undoLastAction,
    closeNotification,
    cleanup,
  };
}
