import {
  TASK_SECONDARY_VIEWS,
  type TaskPrimaryView,
  type TaskSecondaryView,
} from '@/types/taskFilter';
import { isValidSortMode, type TaskSortMode } from '@/types/taskSort';
import { readSelectValue } from '@/utils/selectValue';
import type { Task } from '@/types/tarkov';
const VALID_SECONDARY_VIEWS = new Set<TaskSecondaryView>(TASK_SECONDARY_VIEWS);
export const normalizeSortMode = (value: unknown): TaskSortMode => {
  const candidate = readSelectValue(value);
  return isValidSortMode(candidate) ? candidate : 'none';
};
export const normalizeSecondaryView = (value: unknown): TaskSecondaryView => {
  const candidate = readSelectValue(value);
  // Preferences saved while the separate Active filter was visible belong in Available.
  if (candidate === 'active') return 'available';
  if (typeof candidate === 'string' && VALID_SECONDARY_VIEWS.has(candidate as TaskSecondaryView)) {
    return candidate as TaskSecondaryView;
  }
  return 'all';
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
const isTaskInAccountScope = (task: Task, options: TaskTypeFilterOptions): boolean =>
  !options.excludedTaskIds.has(task.id) &&
  (!options.prestigeTaskMap.has(task.id) ||
    options.prestigeTaskMap.get(task.id) === options.userPrestigeLevel);
/** Types are additive; an empty selection shows every type. */
const matchesSelectedTypes = (task: Task, selectedRules: readonly TaskTypeRule[]): boolean =>
  selectedRules.length === 0 || selectedRules.some((rule) => rule.includes(task));
export function filterTasksByTypeSettings(
  taskList: Task[],
  options: TaskTypeFilterOptions
): Task[] {
  const selectedRules = TASK_TYPE_RULES.filter((rule) => options[rule.setting]);
  return taskList.filter(
    (task) => isTaskInAccountScope(task, options) && matchesSelectedTypes(task, selectedRules)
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
