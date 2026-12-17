import { describe, expect, it } from 'vitest';
import {
  addAggregatedNeed,
  addGroupedNeedCounts,
  createGroupAccumulator,
  hasTaskTypeSelection,
  passesTaskEditionAndPrestige,
  showsUnknownTaskNeeds,
  withGroupTotals,
} from '@/features/neededitems/neededItemsAggregation';
import type { NeededItemHideoutModule, NeededItemTaskObjective, TarkovItem } from '@/types/tarkov';
import type { TaskTypeFilterOptions } from '@/utils/taskTypeFilters';
const item: TarkovItem = { id: 'item-1', name: 'Item', iconLink: 'icon.png' };
const options = (overrides: Partial<TaskTypeFilterOptions> = {}): TaskTypeFilterOptions => ({
  showKappa: true,
  showLightkeeper: true,
  showNonSpecial: true,
  userPrestigeLevel: 0,
  prestigeTaskMap: new Map(),
  excludedTaskIds: new Set(),
  ...overrides,
});
const objective = (
  id: string,
  count: number | undefined,
  foundInRaid = false
): NeededItemTaskObjective => ({
  id,
  needType: 'taskObjective',
  taskId: 'task-1',
  item,
  count: count as number,
  foundInRaid,
});
const hideout = (id: string, foundInRaid = false) =>
  ({ id, needType: 'hideoutModule', item, count: 1, foundInRaid }) as NeededItemHideoutModule;
describe('neededItemsAggregation', () => {
  it('detects whether any task type is selected', () => {
    expect(hasTaskTypeSelection(options())).toBe(true);
    expect(hasTaskTypeSelection(options({ showKappa: false, showLightkeeper: false }))).toBe(true);
    expect(
      hasTaskTypeSelection(
        options({ showKappa: false, showLightkeeper: false, showNonSpecial: false })
      )
    ).toBe(false);
  });
  it('drops edition-excluded tasks and tasks of another prestige level', () => {
    const settings = options({
      excludedTaskIds: new Set(['excluded']),
      prestigeTaskMap: new Map([
        ['prestige-0', 0],
        ['prestige-1', 1],
      ]),
    });
    expect(passesTaskEditionAndPrestige('excluded', settings)).toBe(false);
    expect(passesTaskEditionAndPrestige('prestige-1', settings)).toBe(false);
    expect(passesTaskEditionAndPrestige('prestige-0', settings)).toBe(true);
    expect(passesTaskEditionAndPrestige('plain', settings)).toBe(true);
  });
  it('shows unknown-task needs unless a type selection hides non-special tasks', () => {
    expect(showsUnknownTaskNeeds(options(), true)).toBe(true);
    expect(showsUnknownTaskNeeds(options({ showNonSpecial: false }), true)).toBe(false);
    expect(showsUnknownTaskNeeds(options({ showNonSpecial: false }), false)).toBe(true);
  });
  it('sums repeated keys onto the first need and flags self-hidden needs', () => {
    const aggregated = new Map();
    addAggregatedNeed(aggregated, { key: 'a', need: objective('first', 2), hiddenForSelf: true });
    addAggregatedNeed(aggregated, {
      key: 'b',
      need: objective('other', undefined),
      hiddenForSelf: false,
    });
    addAggregatedNeed(aggregated, { key: 'a', need: objective('second', 3), hiddenForSelf: false });
    expect([...aggregated.values()]).toEqual([
      { ...objective('first', 5), hiddenForSelf: true },
      objective('other', 0),
    ]);
    expect(aggregated.get('b')).not.toHaveProperty('hiddenForSelf');
  });
  it('splits grouped counts into task and hideout FIR buckets', () => {
    const group = createGroupAccumulator({ id: item.id, data: item, name: 'Display name' });
    addGroupedNeedCounts(group, objective('task-fir', 3, true), 3, 1);
    addGroupedNeedCounts(group, objective('task-non-fir', 2), 2, 2);
    addGroupedNeedCounts(group, hideout('hideout-fir', true), 4, 0);
    addGroupedNeedCounts(group, hideout('hideout-non-fir'), 6, 5);
    expect(withGroupTotals(group)).toEqual({
      item: {
        id: 'item-1',
        name: 'Display name',
        iconLink: 'icon.png',
        image512pxLink: undefined,
        backgroundColor: undefined,
        wikiLink: undefined,
        link: undefined,
      },
      taskFir: 3,
      taskFirCurrent: 1,
      taskNonFir: 2,
      taskNonFirCurrent: 2,
      hideoutFir: 4,
      hideoutFirCurrent: 0,
      hideoutNonFir: 6,
      hideoutNonFirCurrent: 5,
      total: 15,
      currentCount: 8,
    });
  });
});
