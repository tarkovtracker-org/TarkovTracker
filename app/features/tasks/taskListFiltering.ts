/**
 * Pure predicates and list helpers behind the Tasks list filters: map and global task
 * classification, merged map views, and the perf timings of the visible-list pipeline.
 * `useTaskFiltering` combines them with store state.
 */
import { normalizeTaskObjectives } from '@/utils/taskNormalization';
import { isMapObjectiveType } from '@/utils/tasks/objectiveTypes';
import type { Task, TaskObjective } from '@/types/tarkov';
import type { MergedMap } from '@/types/taskFilter';
/** Objective types that make a task without objective maps worth doing on any map. */
const RAID_RELEVANT_OBJECTIVE_TYPES: ReadonlySet<string | undefined> = new Set([
  'shoot',
  'extract',
  'mark',
  'visit',
  'findItem',
  'findQuestItem',
  'plantItem',
  'plantQuestItem',
  'useItem',
  'experience',
]);
const isFoundInRaidHandIn = (objective: TaskObjective): boolean =>
  objective.type === 'giveItem' && Boolean(objective.foundInRaid);
export const isRaidRelevantObjective = (objective: TaskObjective | null | undefined): boolean => {
  if (!objective) return false;
  return RAID_RELEVANT_OBJECTIVE_TYPES.has(objective.type) || isFoundInRaidHandIn(objective);
};
/** Objectives as an array; object-form objective lists are normalized. */
export const getTaskObjectives = (task: Task): TaskObjective[] => {
  const objectives = task.objectives;
  return Array.isArray(objectives)
    ? objectives
    : normalizeTaskObjectives<TaskObjective>(objectives);
};
export const isObjectiveOnMap = (
  objective: TaskObjective | null | undefined,
  mapIds: string[]
): boolean =>
  Array.isArray(objective?.maps) &&
  objective.maps.some((map) => mapIds.includes(map.id)) &&
  isMapObjectiveType(objective.type);
export const hasObjectiveMaps = (
  objective: TaskObjective | null | undefined
): objective is TaskObjective & { maps: NonNullable<TaskObjective['maps']> } =>
  Array.isArray(objective?.maps) && objective.maps.length > 0 && isMapObjectiveType(objective.type);
/** No objective is tied to a map, but at least one is done in raid, so any map works. */
export const isGlobalTask = (task: Task): boolean => {
  const objectives = getTaskObjectives(task);
  return !objectives.some(hasObjectiveMaps) && objectives.some(isRaidRelevantObjective);
};
const getObjectiveMapIds = (task: Task): Set<string> =>
  new Set(
    getTaskObjectives(task)
      .filter(hasObjectiveMaps)
      .flatMap((objective) => objective.maps.map((map) => map.id))
  );
const listTaskOnMap = (byMap: Map<string, Task[]>, mapId: string, task: Task): void => {
  const listed = byMap.get(mapId);
  if (listed) listed.push(task);
  else byMap.set(mapId, [task]);
};
/** Tasks by the map their objectives name, plus the IDs of tasks that fit any map. */
export const indexTasksByObjectiveMap = (tasks: Task[], hideGlobalTasks: boolean) => {
  const byMap = new Map<string, Task[]>();
  for (const task of tasks) {
    for (const mapId of getObjectiveMapIds(task)) listTaskOnMap(byMap, mapId, task);
  }
  const globals = hideGlobalTasks ? [] : tasks.filter(isGlobalTask);
  return { byMap, globalIds: new Set(globals.map((task) => task.id)) };
};
const NO_IDS: ReadonlySet<string> = new Set();
/** How many IDs both sets contain. */
export const countShared = (
  ids: ReadonlySet<string> = NO_IDS,
  otherIds: ReadonlySet<string> = NO_IDS
): number => [...ids].filter((id) => otherIds.has(id)).length;
export const taskHasMap = (task: Task, mapIds: string[]): boolean =>
  getTaskObjectives(task).some((objective) => isObjectiveOnMap(objective, mapIds));
/** The selected map with the maps merged into the same view, or just the selected map. */
export const resolveMapViewIds = (mapView: string, mergedMaps: MergedMap[]): string[] =>
  mergedMaps.find((map) => map.mergedIds && map.mergedIds.includes(mapView))?.mergedIds || [
    mapView,
  ];
/** Appends candidates whose IDs are not listed yet, in order, without repeating an ID. */
export const appendMissingTasks = (tasks: Task[], candidates: Task[]): Task[] => {
  const listedIds = new Set(tasks.map((task) => task.id));
  const missing = candidates.filter((task) => {
    if (listedIds.has(task.id)) return false;
    listedIds.add(task.id);
    return true;
  });
  return [...tasks, ...missing];
};
/** Stage timings for the perf log: rounded to 0.1 ms while perf logging is on, else blank. */
export const formatStageTimings = (
  timings: Record<string, number>,
  perfOn: boolean
): Record<string, number | undefined> =>
  Object.fromEntries(
    Object.entries(timings).map(([stage, ms]) => [
      stage,
      perfOn ? Math.round(ms * 10) / 10 : undefined,
    ])
  );
