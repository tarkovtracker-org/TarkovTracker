import { describe, expect, it } from 'vitest';
import {
  expandedBudgetForTraderSection,
  groupTasksByTraderSection,
  hasTraderTaskGroups,
  isTraderLoyaltySection,
  orderTasksByTraderSection,
  sliceTraderTaskSections,
  type TraderLoyaltySection,
} from '@/features/tasks/traderTaskGroups';
import type { Task, TraderTaskGroup } from '@/types/tarkov';
const task = (id: string, traderTaskGroup?: TraderTaskGroup): Task =>
  traderTaskGroup === undefined ? { id } : { id, traderTaskGroup };
describe('trader task sections', () => {
  const tasks = [
    task('essential-a', 0),
    task('ll4-a', 4),
    task('unknown'),
    task('ll2-a', 2),
    task('ll3-a', 3),
    task('ll1-a', 1),
    task('essential-b', 0),
    task('ll1-b', 1),
  ];
  it('groups in the in-game order and keeps the sort order inside each section', () => {
    expect(
      groupTasksByTraderSection(tasks).map((group) => [
        group.section,
        group.tasks.map((entry) => entry.id),
      ])
    ).toEqual([
      ['ll1', ['ll1-a', 'll1-b']],
      ['ll2', ['ll2-a']],
      ['ll3', ['ll3-a']],
      ['ll4', ['ll4-a']],
      ['essential', ['essential-a', 'essential-b']],
      ['other', ['unknown']],
    ]);
  });
  it('orders tasks section by section for incremental rendering', () => {
    expect(orderTasksByTraderSection(tasks).map((entry) => entry.id)).toEqual([
      'll1-a',
      'll1-b',
      'll2-a',
      'll3-a',
      'll4-a',
      'essential-a',
      'essential-b',
      'unknown',
    ]);
  });
  it('keeps pinned tasks first so pagination cannot drop them', () => {
    const pinned = new Set(['unknown', 'll4-a']);
    expect(orderTasksByTraderSection(tasks, pinned).map((entry) => entry.id)).toEqual([
      'll4-a',
      'unknown',
      'll1-a',
      'll1-b',
      'll2-a',
      'll3-a',
      'essential-a',
      'essential-b',
    ]);
  });
  it('sections only when at least one task has a known group', () => {
    expect(hasTraderTaskGroups([task('a'), task('b')])).toBe(false);
    expect(hasTraderTaskGroups([task('a'), task('b', 0)])).toBe(true);
    expect(hasTraderTaskGroups([])).toBe(false);
  });
  it('identifies only ll1 through ll4 as collapsible loyalty sections', () => {
    expect(isTraderLoyaltySection('ll1')).toBe(true);
    expect(isTraderLoyaltySection('ll2')).toBe(true);
    expect(isTraderLoyaltySection('ll3')).toBe(true);
    expect(isTraderLoyaltySection('ll4')).toBe(true);
    expect(isTraderLoyaltySection('essential')).toBe(false);
    expect(isTraderLoyaltySection('other')).toBe(false);
    expect(isTraderLoyaltySection('constructor')).toBe(false);
    expect(isTraderLoyaltySection('__proto__')).toBe(false);
  });
  it('slices expanded sections within budget and preserves true totals on truncated groups', () => {
    const sliced = sliceTraderTaskSections(
      [task('ll1-1', 1), task('ll1-2', 1), task('ll1-3', 1), task('ll2-1', 2), task('ess-1', 0)],
      new Set(),
      2
    );
    expect(sliced).toEqual({
      groups: [
        {
          section: 'll1',
          tasks: [task('ll1-1', 1), task('ll1-2', 1)],
          totalCount: 3,
          collapsed: false,
        },
      ],
      hasMore: true,
    });
  });
  it('skips collapsed loyalty tiers in the card budget so lower sections like essential render immediately', () => {
    const collapsed = new Set<TraderLoyaltySection>(['ll3', 'll4']);
    const many = [
      task('ll1-1', 1),
      task('ll2-1', 2),
      task('ll3-1', 3),
      task('ll3-2', 3),
      task('ll3-3', 3),
      task('ll4-1', 4),
      task('ll4-2', 4),
      task('ess-1', 0),
      task('ess-2', 0),
    ];
    const sliced = sliceTraderTaskSections(many, collapsed, 4);
    expect(
      sliced.groups.map((group) => ({
        section: group.section,
        ids: group.tasks.map((entry) => entry.id),
        totalCount: group.totalCount,
        collapsed: group.collapsed,
      }))
    ).toEqual([
      { section: 'll1', ids: ['ll1-1'], totalCount: 1, collapsed: false },
      { section: 'll2', ids: ['ll2-1'], totalCount: 1, collapsed: false },
      { section: 'll3', ids: [], totalCount: 3, collapsed: true },
      { section: 'll4', ids: [], totalCount: 2, collapsed: true },
      { section: 'essential', ids: ['ess-1', 'ess-2'], totalCount: 2, collapsed: false },
    ]);
    expect(sliced.hasMore).toBe(false);
  });
  it('keeps trailing collapsed loyalty tiers visible even when earlier expanded tiers used the full budget', () => {
    const collapsed = new Set<TraderLoyaltySection>(['ll2']);
    const sliced = sliceTraderTaskSections(
      [task('ll1-1', 1), task('ll1-2', 1), task('ll2-1', 2), task('ll2-2', 2)],
      collapsed,
      2
    );
    expect(
      sliced.groups.map((g) => [g.section, g.tasks.length, g.totalCount, g.collapsed])
    ).toEqual([
      ['ll1', 2, 2, false],
      ['ll2', 0, 2, true],
    ]);
    expect(sliced.hasMore).toBe(false);
  });
  it('computes expanded budget needed to reveal an expanded loyalty tier immediately', () => {
    const collapsed = new Set<TraderLoyaltySection>(['ll2']);
    const list = [
      task('ll1-1', 1),
      task('ll1-2', 1),
      task('ll2-1', 2),
      task('ll2-2', 2),
      task('ll3-1', 3),
      task('ll3-2', 3),
      task('ll3-3', 3),
    ];
    expect(expandedBudgetForTraderSection(list, collapsed, 'll3', 2)).toBe(4);
    expect(expandedBudgetForTraderSection(list, new Set(), 'll3', 8)).toBe(7);
  });
});
