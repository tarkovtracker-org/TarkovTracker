/**
 * Pure model behind the trader task graph: which tasks it draws, the ancestor and focus walks,
 * and the Vue Flow nodes and edges. `useTaskGraphData` supplies the reactive inputs.
 */
import { TASK_STATE } from '@/utils/constants';
import type { Task } from '@/types/tarkov';
import type { Edge, Node } from '@vue-flow/core';
export type TaskNodeStatus = 'completed' | 'available' | 'locked' | 'failed';
export interface TaskNodeData {
  taskId: string;
  taskName: string;
  traderName: string;
  traderId: string;
  traderImageLink: string | undefined;
  status: TaskNodeStatus;
  isCrossTrader: boolean;
  isFocused: boolean;
  isInFocusChain: boolean;
  isDimmed: boolean;
  isRoot: boolean;
  isLeaf: boolean;
  minPlayerLevel: number;
  kappaRequired: boolean;
  lightkeeperRequired: boolean;
}
const TASK_NODE_STATUS_BY_STATE: Record<string, TaskNodeStatus> = {
  [TASK_STATE.COMPLETE]: 'completed',
  [TASK_STATE.FAILED]: 'failed',
  [TASK_STATE.ACTIVE]: 'available',
  [TASK_STATE.AVAILABLE]: 'available',
};
export const resolveTaskNodeStatus = (
  taskId: string,
  tasksState: Record<string, string>
): TaskNodeStatus => {
  const state = tasksState[taskId] ?? '';
  return TASK_NODE_STATUS_BY_STATE[state] ?? 'locked';
};
const NO_TASK_IDS: ReadonlySet<string> = new Set();
/**
 * Depth-first walk from `startIds` along `linksOf`, never entering a `blocked` ID.
 * Returns every reached ID, start IDs included, in visit order.
 */
const walkTaskLinks = (
  startIds: Iterable<string>,
  linksOf: (taskId: string) => Iterable<string>,
  blocked: ReadonlySet<string> = NO_TASK_IDS
): Set<string> => {
  const reached = new Set<string>();
  const pending = [...startIds];
  while (pending.length) {
    const taskId = pending.pop()!;
    if (reached.has(taskId) || blocked.has(taskId)) continue;
    reached.add(taskId);
    pending.push(...linksOf(taskId));
  }
  return reached;
};
/** Graph parents, falling back to declared task requirements when the graph has none. */
const getTaskParentIds = (task: Task): string[] => {
  if (task.parents?.length) return task.parents;
  return (task.taskRequirements ?? [])
    .map((requirement) => requirement?.task?.id)
    .filter((id): id is string => Boolean(id));
};
const knownParentIds = (taskId: string, tasksById: Map<string, Task>): string[] => {
  const task = tasksById.get(taskId);
  return task ? getTaskParentIds(task).filter((parentId) => tasksById.has(parentId)) : [];
};
export const collectAncestorTaskIds = (
  seedTaskIds: Iterable<string>,
  tasksById: Map<string, Task>
): Set<string> => walkTaskLinks(seedTaskIds, (taskId) => knownParentIds(taskId, tasksById));
/**
 * The focused task with everything above it and everything below it. The downward walk does not
 * pass through ancestors, and unknown IDs listed as parents or children are still included.
 */
const collectFocusChain = (focusedTaskId: string, tasksById: Map<string, Task>): Set<string> => {
  const ancestors = walkTaskLinks([focusedTaskId], (id) => tasksById.get(id)?.parents || []);
  const blocked = new Set([...ancestors].filter((id) => id !== focusedTaskId));
  const descendants = walkTaskLinks(
    [focusedTaskId],
    (id) => tasksById.get(id)?.children || [],
    blocked
  );
  return new Set([...ancestors, ...descendants]);
};
/** Limits the graph to the allowed task IDs; no allow-list keeps every task. */
export const scopeTasksToAllowed = (
  tasks: Task[],
  allowedIds: Set<string> | null | undefined
): Task[] => (allowedIds == null ? tasks : tasks.filter((task) => allowedIds.has(task.id)));
/** One trader's tasks plus every known ancestor they need, which may belong to other traders. */
export interface TraderTaskGraph {
  tasksById: Map<string, Task>;
  traderTasks: Task[];
  nodeIds: Set<string>;
  /** Ancestors from other traders, sorted by ID. */
  crossTraderIds: string[];
}
/** `null` when the trader has no task in scope. */
export const collectTraderTaskGraph = (tasks: Task[], traderId: string): TraderTaskGraph | null => {
  const tasksById = new Map(tasks.map((task) => [task.id, task]));
  const traderTasks = tasks.filter((task) => task.trader?.id === traderId);
  if (!traderTasks.length) return null;
  const traderTaskIds = new Set(traderTasks.map((task) => task.id));
  const nodeIds = collectAncestorTaskIds(traderTaskIds, tasksById);
  const crossTraderIds = [...nodeIds]
    .filter((taskId) => !traderTaskIds.has(taskId))
    .sort((a, b) => a.localeCompare(b));
  return { tasksById, traderTasks, nodeIds, crossTraderIds };
};
interface TaskNodeContext {
  graph: TraderTaskGraph;
  tasksState: Record<string, string>;
  focusedTaskId: string | null;
  focusChain: Set<string> | null;
}
const traderNodeFields = (trader: Task['trader']) =>
  trader
    ? {
        traderName: trader.name ?? 'Unknown',
        traderId: trader.id ?? '',
        traderImageLink: trader.imageLink,
      }
    : { traderName: 'Unknown', traderId: '', traderImageLink: undefined };
/** Without a focused task every node counts as part of the chain and none is dimmed. */
const focusNodeFields = (taskId: string, { focusedTaskId, focusChain }: TaskNodeContext) => {
  const isInFocusChain = focusChain ? focusChain.has(taskId) : true;
  return { isFocused: focusedTaskId === taskId, isInFocusChain, isDimmed: !isInFocusChain };
};
const hasParentInGraph = (taskId: string, { tasksById, nodeIds }: TraderTaskGraph): boolean => {
  const task = tasksById.get(taskId);
  return task ? getTaskParentIds(task).some((parentId) => nodeIds.has(parentId)) : false;
};
const hasChildInGraph = (taskId: string, { tasksById, nodeIds }: TraderTaskGraph): boolean =>
  (tasksById.get(taskId)?.children ?? []).some((childId) => nodeIds.has(childId));
const requirementNodeFields = (task: Task) => ({
  minPlayerLevel: task.minPlayerLevel ?? 0,
  kappaRequired: task.kappaRequired ?? false,
  lightkeeperRequired: task.lightkeeperRequired ?? false,
});
const buildTaskNode = (
  task: Task,
  isCrossTrader: boolean,
  context: TaskNodeContext
): Node<TaskNodeData> => ({
  id: task.id,
  type: 'taskNode',
  position: { x: 0, y: 0 },
  data: {
    taskId: task.id,
    taskName: task.name ?? 'Unknown',
    ...traderNodeFields(task.trader),
    status: resolveTaskNodeStatus(task.id, context.tasksState),
    isCrossTrader,
    ...focusNodeFields(task.id, context),
    isRoot: !hasParentInGraph(task.id, context.graph),
    isLeaf: !hasChildInGraph(task.id, context.graph),
    ...requirementNodeFields(task),
  },
});
/** The trader's own tasks in list order, then the cross-trader ancestors. */
export const buildTaskGraphNodes = (
  graph: TraderTaskGraph,
  tasksState: Record<string, string>,
  focusedTaskId: string | null
): Node<TaskNodeData>[] => {
  const focusChain = focusedTaskId ? collectFocusChain(focusedTaskId, graph.tasksById) : null;
  const context: TaskNodeContext = { graph, tasksState, focusedTaskId, focusChain };
  const crossTraderTasks = graph.crossTraderIds.flatMap((id) => graph.tasksById.get(id) ?? []);
  return [
    ...graph.traderTasks.map((task) => buildTaskNode(task, false, context)),
    ...crossTraderTasks.map((task) => buildTaskNode(task, true, context)),
  ];
};
const taskParentEdges = (task: Task, nodeIds: ReadonlySet<string>): Edge[] =>
  getTaskParentIds(task)
    .filter((parentId) => nodeIds.has(parentId))
    .map((parentId): Edge => ({
      id: `${parentId}->${task.id}`,
      source: parentId,
      target: task.id,
      type: 'smoothstep',
      animated: false,
      pathOptions: { borderRadius: 12, offset: 28 },
    }));
/** One edge per parent link whose both ends are drawn, in task order. */
export const buildTaskGraphEdges = (tasks: Task[], nodes: Node[]): Edge[] => {
  const nodeIds = new Set(nodes.map((node) => node.id));
  return tasks
    .filter((task) => nodeIds.has(task.id))
    .flatMap((task) => taskParentEdges(task, nodeIds));
};
