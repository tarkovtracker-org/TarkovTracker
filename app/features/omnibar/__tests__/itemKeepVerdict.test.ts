import { expect, it } from 'vitest';
import {
  getItemKeepVerdict,
  indexItemNeeds,
  itemDemands,
  type ItemNeed,
} from '@/features/omnibar/itemKeepVerdict';
import type { TarkovItem } from '@/types/tarkov';
const item = { id: 'a' } as TarkovItem;
const needs: ItemNeed[] = [
  {
    needType: 'taskObjective',
    taskId: 't',
    id: 'o',
    item,
    count: 3,
    foundInRaid: true,
    acceptedItems: [item, { id: 'b' } as TarkovItem],
  },
  { needType: 'taskObjective', taskId: 'direct', id: 'direct', item, count: 4, foundInRaid: true },
  { needType: 'taskObjective', taskId: 't', id: 'other', item, count: 4 },
];
const reader = {
  isTaskComplete: () => false,
  isTaskObjectiveComplete: () => false,
  isHideoutModuleComplete: () => false,
  isHideoutPartComplete: () => false,
  getObjectiveCount: () => 1,
  getHideoutPartCount: () => 0,
};
const empty = { protectedUse: false, hidden: [], self: [], team: [] };
const self = itemDemands(needs, reader, () => 'Quest');
it.each([
  { ids: ['a'], alternative: false, keep: 2 },
  { ids: ['a', 'a'], alternative: false, keep: 2 },
  { ids: ['a', 'b'], alternative: true, keep: 0 },
])('counts definite requirements for accepted IDs $ids', ({ ids, alternative, keep }) => {
  const need: ItemNeed = {
    needType: 'taskObjective',
    taskId: 't',
    id: 'o',
    item,
    count: 3,
    acceptedItems: ids.map((id) => ({ id }) as TarkovItem),
  };
  const demands = itemDemands([need], reader, () => 'Quest');
  expect(demands).toMatchObject([{ alternative, count: 2 }]);
  expect(getItemKeepVerdict({ ...empty, self: demands })).toMatchObject({ any: keep, fir: 0 });
});
it('splits remaining FIR and unrestricted quantities without counting the primary twice', () => {
  const index = indexItemNeeds(needs);
  expect(index.get('a')).toHaveLength(3);
  expect(index.get('b')).toEqual([needs[0]]);
  expect(getItemKeepVerdict({ ...empty, self })).toMatchObject({ status: 'keep', fir: 3, any: 3 });
});
it('combines repeated sources without mixing optional and direct targets', () => {
  const team = itemDemands([...needs, ...needs], reader, () => 'Alex');
  expect(team).toHaveLength(3);
  expect(team.find((entry) => entry.fir && !entry.alternative)?.count).toBe(6);
});
it('keeps team-only needs visible', () => {
  expect(getItemKeepVerdict({ ...empty, team: self }).status).toBe('team');
});
it('protects hidden tasks and outstanding uses even with all counts collected', () => {
  expect(getItemKeepVerdict({ ...empty, hidden: ['Quest'] }).status).toBe('protected');
  expect(getItemKeepVerdict({ ...empty, protectedUse: true }).status).toBe('protected');
});
it('requires affirmative catalog evidence before showing zero uses', () => {
  expect(getItemKeepVerdict({ ...empty, protectedUse: undefined }).status).toBe('unknown');
  expect(getItemKeepVerdict({ ...empty, protectedUse: undefined, self }).status).toBe('keep');
  expect(getItemKeepVerdict(empty).status).toBe('safe');
});
