import { buildTaskFailureAlternatives } from '@tarkovtracker/progress-contracts/taskFailureEdges';
import {
  createGraph,
  type TaskGraph,
  getChildren,
  getParents,
  getPredecessors,
  getSuccessors,
  safeAddEdge,
  safeAddNode,
} from '@/utils/graphHelpers';
import { logger } from '@/utils/logger';
import { normalizeTaskObjectives } from '@/utils/taskNormalization';
import { buildRequiredKeysFromObjectives } from '@/utils/tasks/equipment';
import type {
  HideoutModule,
  HideoutStation,
  NeededItemHideoutModule,
  NeededItemTaskObjective,
  ObjectiveGPSInfo,
  ObjectiveMapInfo,
  StationLevelRequirement,
  TarkovItem,
  Task,
  TaskObjective,
  TaskRequirement,
} from '@/types/tarkov';
function buildContainsAllNeeds(
  taskId: string,
  objective: TaskObjective
): NeededItemTaskObjective[] {
  return (objective.containsAll ?? [])
    .filter((part) => Boolean(part?.id))
    .map((part) => ({
      id: `${objective.id}:${part.id}`,
      needType: 'taskObjective' as const,
      taskId,
      sourceObjectiveId: objective.id,
      type: objective.type,
      item: part,
      count: 1,
      foundInRaid: objective.foundInRaid ?? false,
    }));
}
interface ObjectiveEntry {
  taskId: string;
  objective: TaskObjective | null | undefined;
}
interface LocatedObjectiveEntry {
  taskId: string;
  objective: TaskObjective & { location: { id: string } };
}
/** Every objective with its task ID, in task and objective order; object-form lists included. */
const listObjectiveEntries = (taskList: Task[]): ObjectiveEntry[] =>
  taskList.flatMap((task) => {
    const objectives = Array.isArray(task.objectives)
      ? task.objectives
      : normalizeTaskObjectives<TaskObjective>(task.objectives);
    return objectives.map((objective) => ({ taskId: task.id, objective }));
  });
const isLocatedEntry = (entry: ObjectiveEntry): entry is LocatedObjectiveEntry =>
  Boolean(entry.objective?.location?.id);
const hasGpsCoordinates = ({ objective }: LocatedObjectiveEntry): boolean =>
  objective.x !== undefined && objective.y !== undefined;
/** Groups values by key, keeping first-seen key order and value order. */
const groupByKey = <T>(pairs: Array<readonly [string, T]>): Record<string, T[]> => {
  const groups: Record<string, T[]> = {};
  for (const [key, value] of pairs) (groups[key] ??= []).push(value);
  return groups;
};
const withUniqueValues = (groups: Record<string, string[]>): Record<string, string[]> =>
  Object.fromEntries(Object.entries(groups).map(([key, values]) => [key, [...new Set(values)]]));
/**
 * "findItem" and "findQuestItem" objectives are passive checks that complete once the player
 * holds the items for the matching "giveItem"/"giveQuestItem" objective, so they add no need.
 */
const PASSIVE_ITEM_OBJECTIVE_TYPES: ReadonlySet<string | undefined> = new Set([
  'findItem',
  'findQuestItem',
]);
const NEEDED_ITEM_SOURCES: ReadonlyArray<(objective: TaskObjective) => TarkovItem | undefined> = [
  (objective) => objective.item,
  (objective) => objective.items?.[0],
  (objective) => objective.markerItem,
];
const isNeededItemObjective = (
  objective: TaskObjective | null | undefined
): objective is TaskObjective =>
  objective != null &&
  NEEDED_ITEM_SOURCES.some((source) => Boolean(source(objective)?.id)) &&
  !PASSIVE_ITEM_OBJECTIVE_TYPES.has(objective.type);
/** Accepted items that have an ID, so the "Any N" count matches the cycled candidates. */
const validObjectiveItems = (objective: TaskObjective): TarkovItem[] =>
  Array.isArray(objective.items)
    ? objective.items.filter((entry): entry is NonNullable<typeof entry> => Boolean(entry?.id))
    : [];
/**
 * Canonical item for grouping, keying and progress: the explicit item, then the first valid
 * accepted item; never a sparse or ID-less entry that would break grouping.
 */
const primaryNeedItem = (objective: TaskObjective, validItems: TarkovItem[]): TarkovItem =>
  objective.item ?? validItems[0] ?? objective.markerItem!;
/**
 * When an objective accepts more than one item (e.g. "hand over any found-in-raid medicine
 * item"), the full list lets the UI show that alternatives are valid. Display-only.
 */
const acceptedItemsField = (validItems: TarkovItem[]): { acceptedItems?: TarkovItem[] } =>
  validItems.length > 1 ? { acceptedItems: validItems } : {};
const buildObjectiveNeed = (taskId: string, objective: TaskObjective): NeededItemTaskObjective => {
  const validItems = validObjectiveItems(objective);
  return {
    id: objective.id,
    needType: 'taskObjective',
    taskId,
    type: objective.type,
    item: primaryNeedItem(objective, validItems),
    markerItem: objective.markerItem,
    count: objective.count ?? 1,
    foundInRaid: objective.foundInRaid ?? false,
    ...acceptedItemsField(validItems),
  };
};
/** The objective's item need followed by one need per required weapon-build part. */
const buildObjectiveNeeds = ({ taskId, objective }: ObjectiveEntry): NeededItemTaskObjective[] =>
  isNeededItemObjective(objective)
    ? [buildObjectiveNeed(taskId, objective), ...buildContainsAllNeeds(taskId, objective)]
    : [];
export const extractObjectiveNeeds = (tasks: Task[]) =>
  listObjectiveEntries(tasks).flatMap(buildObjectiveNeeds);
/** ID of the station level a requirement points at, when that station and level exist. */
const findRequiredLevelId = (
  stations: HideoutStation[],
  requirement: StationLevelRequirement
): string | undefined =>
  stations
    .find((station) => station.id === requirement.station.id)
    ?.levels.find((level) => level.level === requirement.level)?.id;
/**
 * Composable for building task and hideout dependency graphs
 * Extracts complex graph algorithms from the metadata store
 */
export function useGraphBuilder() {
  const normalizeStatus = (status: string[] | undefined) =>
    (status ?? []).map((entry) => entry.toLowerCase());
  const isActiveOnly = (status: string[] | undefined) => {
    const normalized = normalizeStatus(status);
    const hasActive =
      normalized.includes('active') ||
      normalized.includes('accept') ||
      normalized.includes('accepted');
    const hasOther =
      normalized.includes('complete') ||
      normalized.includes('completed') ||
      normalized.includes('failed');
    return hasActive && !hasOther;
  };
  /**
   * Builds the task graph from task requirements
   */
  function buildTaskGraph(taskList: Task[]): TaskGraph {
    const taskIds = new Set(taskList.map(({ id }) => id));
    const newGraph = createGraph();
    const activeRequirements: { task: Task; requirement: TaskRequirement }[] = [];
    // Add all tasks as nodes and process non-active requirements
    taskList.forEach((task) => {
      safeAddNode(newGraph, task.id);
      task.taskRequirements?.forEach((requirement) => {
        if (requirement?.task?.id) {
          if (isActiveOnly(requirement.status)) {
            activeRequirements.push({ task, requirement });
          } else {
            // Ensure the required task exists before adding edge
            if (taskIds.has(requirement.task.id)) {
              safeAddNode(newGraph, requirement.task.id);
              safeAddEdge(newGraph, requirement.task.id, task.id);
            }
          }
        }
      });
    });
    // Handle active requirements by linking predecessors
    activeRequirements.forEach(({ task, requirement }) => {
      const requiredTaskNodeId = requirement.task.id;
      if (newGraph.hasNode(requiredTaskNodeId)) {
        const predecessors = getParents(newGraph, requiredTaskNodeId);
        predecessors.forEach((predecessorId) => {
          safeAddEdge(newGraph, predecessorId, task.id);
        });
      }
    });
    return newGraph;
  }
  /**
   * Processes tasks to extract map, GPS, and item information
   */
  function processTaskRelationships(taskList: Task[]) {
    const entries = listObjectiveEntries(taskList);
    const located = entries.filter(isLocatedEntry);
    const mapTaskPairs = located.map(
      ({ taskId, objective }) => [objective.location.id, taskId] as const
    );
    const objectiveMapPairs = located.map(
      ({ taskId, objective }) =>
        [
          taskId,
          { objectiveID: String(objective.id), mapID: String(objective.location.id) },
        ] as const
    );
    const objectiveGpsPairs = located
      .filter(hasGpsCoordinates)
      .map(
        ({ taskId, objective }) =>
          [taskId, { objectiveID: objective.id, x: objective.x, y: objective.y }] as const
      );
    return {
      tempMapTasks: withUniqueValues(groupByKey(mapTaskPairs)),
      tempObjectiveMaps: groupByKey<ObjectiveMapInfo>(objectiveMapPairs),
      tempObjectiveGPS: groupByKey<ObjectiveGPSInfo>(objectiveGpsPairs),
      tempAlternativeTasks: buildTaskFailureAlternatives(taskList),
      tempNeededObjectives: entries.flatMap(buildObjectiveNeeds),
    };
  }
  /**
   * Enhances tasks with graph relationship data
   */
  function enhanceTasksWithRelationships(
    taskList: Task[],
    graph: TaskGraph,
    alternativeTasks: Record<string, string[]>
  ): Task[] {
    return taskList.map((task) => ({
      ...task,
      traderIcon: task.trader?.imageLink,
      alternatives: alternativeTasks[task.id] ?? task.alternatives,
      requiredKeys: buildRequiredKeysFromObjectives(
        normalizeTaskObjectives<TaskObjective>(task.objectives)
      ),
      predecessors: getPredecessors(graph, task.id),
      successors: getSuccessors(graph, task.id),
      parents: getParents(graph, task.id),
      children: getChildren(graph, task.id),
    }));
  }
  /**
   * Builds the hideout dependency graph from station level requirements
   */
  function buildHideoutGraph(stations: HideoutStation[]): TaskGraph {
    const newGraph = createGraph();
    stations.forEach((station) => {
      station.levels.forEach((level) => {
        safeAddNode(newGraph, level.id);
        level.stationLevelRequirements?.forEach((requirement) => {
          if (!requirement?.station?.id) return;
          const requiredLevelId = findRequiredLevelId(stations, requirement);
          if (requiredLevelId) {
            safeAddNode(newGraph, requiredLevelId);
            safeAddEdge(newGraph, requiredLevelId, level.id);
          } else {
            logger.warn(
              `[GraphBuilder] Could not find required level ID for station ${requirement.station.id} ` +
                `level ${requirement.level} needed by ${level.id}`
            );
          }
        });
      });
    });
    return newGraph;
  }
  /**
   * Converts hideout levels to modules with relationship data
   */
  function createHideoutModules(stations: HideoutStation[], graph: TaskGraph): HideoutModule[] {
    const modules: HideoutModule[] = [];
    stations.forEach((station) => {
      station.levels.forEach((level) => {
        const moduleData: HideoutModule = {
          ...level,
          stationId: station.id,
          predecessors: getPredecessors(graph, level.id),
          successors: getSuccessors(graph, level.id),
          parents: getParents(graph, level.id),
          children: getChildren(graph, level.id),
        };
        modules.push(moduleData);
      });
    });
    return modules;
  }
  /**
   * Extracts item requirements from hideout modules
   */
  function extractItemRequirements(modules: HideoutModule[]): NeededItemHideoutModule[] {
    const neededItems: NeededItemHideoutModule[] = [];
    modules.forEach((module) => {
      module.itemRequirements?.forEach((req) => {
        if (req?.item?.id) {
          // Parse FIR status from attributes field
          let foundInRaid = false;
          if (req.attributes && Array.isArray(req.attributes)) {
            const firAttribute = req.attributes.find(
              (attr) => attr.type === 'foundInRaid' || attr.name === 'foundInRaid'
            );
            if (firAttribute) {
              foundInRaid = firAttribute.value === 'true';
            }
          }
          neededItems.push({
            id: req.id,
            needType: 'hideoutModule',
            hideoutModule: { ...module },
            item: req.item,
            count: req.count,
            foundInRaid,
          });
        }
      });
    });
    return neededItems;
  }
  /**
   * Processes task data and returns enhanced tasks with graph relationships
   * and all derived data structures
   */
  function processTaskData(taskList: Task[]) {
    if (taskList.length === 0) {
      return {
        tasks: [],
        taskGraph: createGraph(),
        mapTasks: {},
        objectiveMaps: {},
        objectiveGPS: {},
        alternativeTasks: {},
        neededItemTaskObjectives: [],
      };
    }
    const newGraph = buildTaskGraph(taskList);
    const processedData = processTaskRelationships(taskList);
    const enhancedTasks = enhanceTasksWithRelationships(
      taskList,
      newGraph,
      processedData.tempAlternativeTasks
    );
    return {
      tasks: enhancedTasks,
      taskGraph: newGraph,
      mapTasks: processedData.tempMapTasks,
      objectiveMaps: processedData.tempObjectiveMaps,
      objectiveGPS: processedData.tempObjectiveGPS,
      alternativeTasks: processedData.tempAlternativeTasks,
      neededItemTaskObjectives: processedData.tempNeededObjectives,
    };
  }
  /**
   * Processes hideout data and returns modules with graph relationships
   * and item requirements
   */
  function processHideoutData(stationList: HideoutStation[]) {
    if (stationList.length === 0) {
      return {
        hideoutModules: [],
        hideoutGraph: createGraph(),
        neededItemHideoutModules: [],
      };
    }
    const newGraph = buildHideoutGraph(stationList);
    const newModules = createHideoutModules(stationList, newGraph);
    const newNeededItems = extractItemRequirements(newModules);
    return {
      hideoutModules: newModules,
      hideoutGraph: newGraph,
      neededItemHideoutModules: newNeededItems,
    };
  }
  return {
    // Individual graph building functions
    buildTaskGraph,
    processTaskRelationships,
    enhanceTasksWithRelationships,
    buildHideoutGraph,
    createHideoutModules,
    extractItemRequirements,
    // High-level processing functions
    processTaskData,
    processHideoutData,
  };
}
