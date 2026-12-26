import type { RequirementTranslate } from '@/features/tasks/requirement-format';
import type { Task } from '@/types/tarkov';
/** In-game trader task-list sections, in the order the game shows them; `other` is unknown. */
const TRADER_TASK_SECTIONS = ['ll1', 'll2', 'll3', 'll4', 'essential', 'other'] as const;
export type TraderTaskSection = (typeof TRADER_TASK_SECTIONS)[number];
export const TRADER_LOYALTY_SECTIONS = ['ll1', 'll2', 'll3', 'll4'] as const;
export type TraderLoyaltySection = (typeof TRADER_LOYALTY_SECTIONS)[number];
export const TRADER_SECTION_LEVEL: Partial<Record<TraderTaskSection, number>> = {
  ll1: 1,
  ll2: 2,
  ll3: 3,
  ll4: 4,
};
export const isTraderLoyaltySection = (section: string): section is TraderLoyaltySection =>
  Object.hasOwn(TRADER_SECTION_LEVEL, section);
export const traderTaskSectionTitle = (t: RequirementTranslate, section: TraderTaskSection) => {
  const level = TRADER_SECTION_LEVEL[section];
  return level
    ? t('page.tasks.trader_sections.loyalty_level', { level })
    : t(`page.tasks.trader_sections.${section}`);
};
export interface TraderTaskSectionGroup {
  section: TraderTaskSection;
  tasks: Task[];
}
export interface RenderedTraderTaskSectionGroup {
  section: TraderTaskSection;
  tasks: Task[];
  totalCount: number;
  collapsed: boolean;
}
export interface TraderTaskSectionSlice {
  groups: RenderedTraderTaskSectionGroup[];
  hasMore: boolean;
}
const SECTION_BY_GROUP: Record<number, TraderTaskSection> = {
  0: 'essential',
  1: 'll1',
  2: 'll2',
  3: 'll3',
  4: 'll4',
};
const traderTaskSection = (task: Task): TraderTaskSection =>
  SECTION_BY_GROUP[task.traderTaskGroup ?? -1] ?? 'other';
const isSectionCollapsed = (
  section: TraderTaskSection,
  collapsed: ReadonlySet<TraderLoyaltySection>
): boolean => isTraderLoyaltySection(section) && collapsed.has(section);
/** Only worth sectioning when at least one task carries a known group. */
export const hasTraderTaskGroups = (tasks: Task[]): boolean =>
  tasks.some((task) => traderTaskSection(task) !== 'other');
/** Stable: keeps the active sort order inside each section, drops empty sections. */
export const groupTasksByTraderSection = (tasks: Task[]): TraderTaskSectionGroup[] =>
  TRADER_TASK_SECTIONS.map((section) => ({
    section,
    tasks: tasks.filter((task) => traderTaskSection(task) === section),
  })).filter((group) => group.tasks.length > 0);
type SliceState = {
  groups: RenderedTraderTaskSectionGroup[];
  remaining: number;
  hasMore: boolean;
};
const appendCollapsedGroup = (state: SliceState, group: TraderTaskSectionGroup): void => {
  state.groups.push({
    section: group.section,
    tasks: [],
    totalCount: group.tasks.length,
    collapsed: true,
  });
};
const appendExpandedGroup = (state: SliceState, group: TraderTaskSectionGroup): void => {
  if (state.remaining === 0) {
    state.hasMore = true;
    return;
  }
  const truncated = group.tasks.length > state.remaining;
  const tasks = truncated ? group.tasks.slice(0, state.remaining) : group.tasks;
  state.groups.push({
    section: group.section,
    tasks,
    totalCount: group.tasks.length,
    collapsed: false,
  });
  state.remaining -= tasks.length;
  state.hasMore = truncated;
};
/**
 * Slices grouped trader tasks by expanded card budget. Collapsed loyalty tiers render their
 * headers with true totals without consuming card budget, so lower sections remain reachable.
 */
export const sliceTraderTaskSections = (
  tasks: Task[],
  collapsedSections: ReadonlySet<TraderLoyaltySection>,
  expandedBudget: number
): TraderTaskSectionSlice => {
  const state: SliceState = {
    groups: [],
    remaining: Math.max(0, expandedBudget),
    hasMore: false,
  };
  for (const group of groupTasksByTraderSection(tasks)) {
    if (state.hasMore) break;
    if (isSectionCollapsed(group.section, collapsedSections)) appendCollapsedGroup(state, group);
    else appendExpandedGroup(state, group);
  }
  return { groups: state.groups, hasMore: state.hasMore };
};
/** Expanded card budget needed so `target` renders up to `batchSize` tasks immediately. */
export const expandedBudgetForTraderSection = (
  tasks: Task[],
  collapsedSections: ReadonlySet<TraderLoyaltySection>,
  target: TraderLoyaltySection,
  batchSize: number
): number => {
  let budget = 0;
  for (const group of groupTasksByTraderSection(tasks)) {
    if (group.section === target) return budget + Math.min(group.tasks.length, batchSize);
    if (!isSectionCollapsed(group.section, collapsedSections)) budget += group.tasks.length;
  }
  return budget;
};
/**
 * Section order, so incremental rendering fills one section before the next. Pinned tasks stay
 * first, as filtering ordered them, so pagination never pushes one out of the pinned section.
 */
export const orderTasksByTraderSection = (
  tasks: Task[],
  pinnedIds: ReadonlySet<string> = new Set()
): Task[] => [
  ...tasks.filter((task) => pinnedIds.has(task.id)),
  ...groupTasksByTraderSection(tasks.filter((task) => !pinnedIds.has(task.id))).flatMap(
    (group) => group.tasks
  ),
];
