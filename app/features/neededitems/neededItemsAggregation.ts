import type {
  GroupedNeededItem,
  NeededItemHideoutModule,
  NeededItemTaskObjective,
  TarkovItem,
} from '@/types/tarkov';
import type { TaskTypeFilterOptions } from '@/utils/taskTypeFilters';
type Need = NeededItemTaskObjective | NeededItemHideoutModule;
/** A need that passed collection, with the key it is aggregated under. */
export type CollectedNeed = { key: string; need: Need; hiddenForSelf: boolean };
export type GroupTarget = { id: string; data: TarkovItem; name: string };
export type GroupedNeededItemAccumulator = Omit<GroupedNeededItem, 'total' | 'currentCount'>;
type GroupCountField = keyof Omit<GroupedNeededItemAccumulator, 'item'>;
export const hasTaskTypeSelection = (options: TaskTypeFilterOptions): boolean =>
  options.showKappa || options.showLightkeeper || options.showNonSpecial;
/** Edition exclusions and prestige-specific tasks outside the user's prestige level. */
export const passesTaskEditionAndPrestige = (
  taskId: string,
  options: TaskTypeFilterOptions
): boolean => {
  if (options.excludedTaskIds.has(taskId)) return false;
  const taskPrestigeLevel = options.prestigeTaskMap.get(taskId);
  return taskPrestigeLevel === undefined || taskPrestigeLevel === options.userPrestigeLevel;
};
/** Objectives of tasks missing from metadata only show while non-special tasks are visible. */
export const showsUnknownTaskNeeds = (
  options: TaskTypeFilterOptions,
  hasTypeSelection: boolean
): boolean => !hasTypeSelection || options.showNonSpecial;
const createAggregatedNeed = (need: Need, count: number, hiddenForSelf: boolean): Need => ({
  ...need,
  count,
  ...(hiddenForSelf && { hiddenForSelf }),
});
/** Repeated keys sum their counts onto the first-seen need; missing counts count as zero. */
export const addAggregatedNeed = (
  aggregated: Map<string, Need>,
  { key, need, hiddenForSelf }: CollectedNeed
): void => {
  const existing = aggregated.get(key);
  const normalizedCount = need.count ?? 0;
  aggregated.set(
    key,
    existing
      ? { ...existing, count: (existing.count ?? 0) + normalizedCount }
      : createAggregatedNeed(need, normalizedCount, hiddenForSelf)
  );
};
export const createGroupAccumulator = ({
  data,
  name,
}: GroupTarget): GroupedNeededItemAccumulator => ({
  item: {
    id: data.id,
    name,
    iconLink: data.iconLink,
    image512pxLink: data.image512pxLink,
    backgroundColor: data.backgroundColor,
    wikiLink: data.wikiLink,
    link: data.link,
  },
  taskFir: 0,
  taskFirCurrent: 0,
  taskNonFir: 0,
  taskNonFirCurrent: 0,
  hideoutFir: 0,
  hideoutFirCurrent: 0,
  hideoutNonFir: 0,
  hideoutNonFirCurrent: 0,
});
const GROUP_COUNT_FIELDS: Record<
  'task' | 'hideout',
  Record<'fir' | 'nonFir', readonly [GroupCountField, GroupCountField]>
> = {
  task: { fir: ['taskFir', 'taskFirCurrent'], nonFir: ['taskNonFir', 'taskNonFirCurrent'] },
  hideout: {
    fir: ['hideoutFir', 'hideoutFirCurrent'],
    nonFir: ['hideoutNonFir', 'hideoutNonFirCurrent'],
  },
};
/** Adds a need to its task or hideout bucket, split by its Found in Raid requirement. */
export const addGroupedNeedCounts = (
  group: GroupedNeededItemAccumulator,
  need: Need,
  count: number,
  currentCount: number
): void => {
  const source = need.needType === 'taskObjective' ? 'task' : 'hideout';
  const [totalField, currentField] =
    GROUP_COUNT_FIELDS[source][need.foundInRaid ? 'fir' : 'nonFir'];
  group[totalField] += count;
  group[currentField] += currentCount;
};
export const withGroupTotals = (group: GroupedNeededItemAccumulator): GroupedNeededItem => ({
  ...group,
  total: group.taskFir + group.taskNonFir + group.hideoutFir + group.hideoutNonFir,
  currentCount:
    group.taskFirCurrent +
    group.taskNonFirCurrent +
    group.hideoutFirCurrent +
    group.hideoutNonFirCurrent,
});
