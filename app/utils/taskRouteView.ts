import type { Task } from '@/types/tarkov';
import type { LocationQuery, LocationQueryRaw } from 'vue-router';
export type TaskRouteView = 'list' | 'traders' | 'maps' | 'graph';
export const TASK_ROUTE_PATHS: Record<TaskRouteView, string> = {
  list: '/tasks',
  traders: '/traders/tasks',
  maps: '/tasks/maps',
  graph: '/tasks/graph',
};
export const TASK_VIEW_TAB_PATHS = { ...TASK_ROUTE_PATHS, traders: '/tasks/traders' };
const ROUTE_VIEW_BY_PATH = new Map<string, TaskRouteView>([
  [TASK_ROUTE_PATHS.list, 'list'],
  [TASK_VIEW_TAB_PATHS.traders, 'traders'],
  [TASK_ROUTE_PATHS.traders, 'traders'],
  [TASK_ROUTE_PATHS.maps, 'maps'],
  [TASK_ROUTE_PATHS.graph, 'graph'],
]);
const normalizeTaskPath = (path: string): string => path.replace(/\/+$/, '') || '/';
export const isCompactTaskTraderPath = (path: string): boolean =>
  normalizeTaskPath(path) === TASK_VIEW_TAB_PATHS.traders;
export const resolveTaskRouteView = (path: string): TaskRouteView =>
  ROUTE_VIEW_BY_PATH.get(normalizeTaskPath(path)) ?? 'list';
export const isTaskRoute = (path: string) => ROUTE_VIEW_BY_PATH.has(normalizeTaskPath(path));
export const isTaskListPath = (path: string): boolean =>
  normalizeTaskPath(path) === TASK_ROUTE_PATHS.list;
// A Map, so params like `constructor` cannot resolve to inherited object keys.
const LEGACY_VIEW_PATHS = new Map<string | null | undefined, string>([
  ['all', TASK_ROUTE_PATHS.list],
  ['traders', TASK_VIEW_TAB_PATHS.traders],
  ['maps', TASK_ROUTE_PATHS.maps],
  ['graph', TASK_ROUTE_PATHS.graph],
]);
/** Maps a pre-route `/tasks?view=<view>` link to its route, keeping the other query params. */
export const resolveLegacyTaskViewRedirect = (
  path: string,
  query: LocationQuery
): { path: string; query: LocationQueryRaw } | null => {
  if (path === '/' && query.trader) return { path: '/traders', query };
  if (!isTaskListPath(path) || query.view === undefined) return null;
  const { view, ...rest } = query;
  const legacyView = Array.isArray(view) ? view[0] : view;
  return { path: LEGACY_VIEW_PATHS.get(legacyView) ?? TASK_ROUTE_PATHS.list, query: rest };
};
/** Task type facts a deep link uses to relax filters that would hide the linked task. */
export type TaskLinkTraits = {
  isKappaRequired: boolean;
  isLightkeeperTask: boolean;
  isNonSpecial: boolean;
  canEvaluateRequiredKeys: boolean;
  hasRequiredKeys: boolean;
};
// Without a resolved Lightkeeper trader id, fall back to the trader name.
const isLightkeeperTraderTask = (task: Task, lightkeeperTraderId: string | undefined): boolean =>
  lightkeeperTraderId !== undefined
    ? task.trader?.id === lightkeeperTraderId
    : task.trader?.name?.toLowerCase() === 'lightkeeper';
const isLightkeeperLinkTask = (task: Task, lightkeeperTraderId: string | undefined): boolean =>
  task.lightkeeperRequired === true || isLightkeeperTraderTask(task, lightkeeperTraderId);
const hasTaskRequiredKeys = (task: Task): boolean => (task.requiredKeys?.length ?? 0) > 0;
/** Required keys only count once task objectives have hydrated. */
export const classifyTaskLinkTraits = (
  task: Task,
  lightkeeperTraderId: string | undefined,
  objectivesHydrated: boolean
): TaskLinkTraits => {
  const isKappaRequired = task.kappaRequired === true;
  const isLightkeeperTask = isLightkeeperLinkTask(task, lightkeeperTraderId);
  return {
    isKappaRequired,
    isLightkeeperTask,
    isNonSpecial: !isKappaRequired && !isLightkeeperTask,
    canEvaluateRequiredKeys: objectivesHydrated,
    hasRequiredKeys: objectivesHydrated && hasTaskRequiredKeys(task),
  };
};
// Map-focus and objective links stay on their current task view; plain links move to the list.
export const keepsTaskView = (focusOnMap: boolean, objectiveId: string | undefined): boolean =>
  focusOnMap || Boolean(objectiveId);
