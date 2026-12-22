import {
  buildTaskGraphEdges,
  buildTaskGraphNodes,
  collectTraderTaskGraph,
  scopeTasksToAllowed,
} from '@/features/tasks/taskGraphModel';
import { useMetadataStore } from '@/stores/useMetadata';
import { useProgressStore } from '@/stores/useProgress';
import type { Ref } from '#imports';
import type { TaskNodeData } from '@/features/tasks/taskGraphModel';
import type { Task } from '@/types/tarkov';
import type { Edge, Node } from '@vue-flow/core';
export { collectAncestorTaskIds, resolveTaskNodeStatus } from '@/features/tasks/taskGraphModel';
export type { TaskNodeData, TaskNodeStatus } from '@/features/tasks/taskGraphModel';
export function useTaskGraphData(
  traderId: Ref<string>,
  focusedTaskId: Ref<string | null>,
  allowedTaskIds?: Ref<Set<string> | null>
) {
  const metadataStore = useMetadataStore();
  const progressStore = useProgressStore();
  /** Tasks the graph may draw, or `null` until tasks are loaded and a trader is selected. */
  const scopeGraphTasks = (allTasks: Task[]): Task[] | null => {
    if (!allTasks.length || !traderId.value) return null;
    return scopeTasksToAllowed(allTasks, allowedTaskIds?.value);
  };
  const nodes = computed<Node<TaskNodeData>[]>(() => {
    const allTasks = metadataStore.tasks as Task[];
    const stateMap = progressStore.tasksState;
    const scopedTasks = scopeGraphTasks(allTasks);
    const graph = scopedTasks && collectTraderTaskGraph(scopedTasks, traderId.value);
    return graph ? buildTaskGraphNodes(graph, stateMap, focusedTaskId.value) : [];
  });
  const edges = computed<Edge[]>(() => {
    const scopedTasks = scopeGraphTasks(metadataStore.tasks as Task[]);
    return scopedTasks?.length ? buildTaskGraphEdges(scopedTasks, nodes.value) : [];
  });
  const selectedTask = computed(() => {
    const id = focusedTaskId.value;
    if (!id || !nodes.value.some((node) => node.id === id)) return undefined;
    return metadataStore.tasks.find((task) => task.id === id);
  });
  return { nodes, edges, selectedTask };
}
