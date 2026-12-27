import {
  isValidSecondaryView,
  type TaskPrimaryView,
  type TaskSecondaryView,
} from '@/types/taskFilter';
import { isValidSortMode, type TaskSortMode } from '@/types/taskSort';
import { readSelectValue } from '@/utils/selectValue';
import type { Task } from '@/types/tarkov';
export const normalizeSortMode = (value: unknown): TaskSortMode => {
  const candidate = readSelectValue(value);
  return isValidSortMode(candidate) ? candidate : 'none';
};
export const normalizeSecondaryView = (value: unknown): TaskSecondaryView => {
  const candidate = readSelectValue(value);
  // Preferences saved while the separate Active filter was visible belong in Available.
  if (candidate === 'active') return 'available';
  return typeof candidate === 'string' && isValidSecondaryView(candidate) ? candidate : 'all';
};
export const getTaskSecondaryViewForPrimaryView = (
  primaryView: TaskPrimaryView | string | null | undefined,
  value: unknown
): TaskSecondaryView => {
  if (primaryView === 'graph') {
    return 'all';
  }
  return normalizeSecondaryView(value);
};
export interface TaskTypeFilterOptions {
  showKappa: boolean;
  showLightkeeper: boolean;
  showNonSpecial: boolean;
  userPrestigeLevel: number;
  prestigeTaskMap: Map<string, number>;
  excludedTaskIds: Set<string>;
}
type TaskTypeSetting = 'showKappa' | 'showLightkeeper' | 'showNonSpecial';
/** One task category of the type filter and the setting that shows it. */
interface TaskTypeRule {
  setting: TaskTypeSetting;
  includes: (task: Task) => boolean;
}
const TASK_TYPE_RULES: readonly TaskTypeRule[] = [
  { setting: 'showKappa', includes: (task) => task.kappaRequired === true },
  { setting: 'showLightkeeper', includes: (task) => task.lightkeeperRequired === true },
  {
    setting: 'showNonSpecial',
    includes: (task) => task.kappaRequired !== true && task.lightkeeperRequired !== true,
  },
];
/** Edition exclusions and prestige-specific tasks apply whatever types are selected. */
export const isTaskInAccountScope = (
  taskId: string,
  options: Pick<TaskTypeFilterOptions, 'excludedTaskIds' | 'prestigeTaskMap' | 'userPrestigeLevel'>
): boolean =>
  !options.excludedTaskIds.has(taskId) &&
  (!options.prestigeTaskMap.has(taskId) ||
    options.prestigeTaskMap.get(taskId) === options.userPrestigeLevel);
/** Types are additive; an empty selection shows every type. */
const matchesSelectedTypes = (task: Task, selectedRules: readonly TaskTypeRule[]): boolean =>
  selectedRules.length === 0 || selectedRules.some((rule) => rule.includes(task));
export function filterTasksByDisplaySettings(
  taskList: Task[],
  options: Pick<TaskTypeFilterOptions, TaskTypeSetting>
): Task[] {
  const selectedRules = TASK_TYPE_RULES.filter((rule) => options[rule.setting]);
  return taskList.filter((task) => matchesSelectedTypes(task, selectedRules));
}
export function filterTasksByTypeSettings(
  taskList: Task[],
  options: TaskTypeFilterOptions
): Task[] {
  return filterTasksByDisplaySettings(taskList, options).filter((task) =>
    isTaskInAccountScope(task.id, options)
  );
}
export function buildTaskTypeFilterOptions(
  preferencesStore: {
    getHideNonKappaTasks: boolean;
    getShowLightkeeperTasks: boolean;
    getShowNonSpecialTasks: boolean;
  },
  tarkovStore: {
    getPrestigeLevel: () => number;
    getGameEdition: () => number | undefined;
  },
  metadataStore: {
    prestigeTaskMap: Map<string, number>;
    getExcludedTaskIdsForEdition: (edition: number | undefined) => Set<string>;
  }
): TaskTypeFilterOptions {
  return {
    showKappa: !preferencesStore.getHideNonKappaTasks,
    showLightkeeper: preferencesStore.getShowLightkeeperTasks,
    showNonSpecial: preferencesStore.getShowNonSpecialTasks,
    userPrestigeLevel: tarkovStore.getPrestigeLevel(),
    prestigeTaskMap: metadataStore.prestigeTaskMap,
    excludedTaskIds: metadataStore.getExcludedTaskIdsForEdition(tarkovStore.getGameEdition()),
  };
}
