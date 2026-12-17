import { describe, expect, it } from 'vitest';
import {
  buildAlternativeSourceIndex,
  buildCraftSourceIndex,
  buildObjectiveCountIndex,
  indexById,
  resolveItemIndex,
} from '@/stores/metadata/derivedIndexes';
import type { HideoutStation, TarkovItem, Task } from '@/types/tarkov';
const reward = (itemId?: string) => ({ item: itemId ? { id: itemId } : undefined, count: 1 });
const station = (id: string, levels: unknown[]) =>
  ({ id, name: `${id} station`, levels }) as unknown as HideoutStation;
describe('indexById', () => {
  it('indexes entries by id with later duplicates replacing earlier ones', () => {
    const first = { id: 'a', label: 'first' };
    const replacement = { id: 'a', label: 'replacement' };
    const other = { id: 'b', label: 'other' };
    const index = indexById([first, other, replacement]);
    expect([...index.keys()]).toEqual(['a', 'b']);
    expect(index.get('a')).toBe(replacement);
  });
});
describe('resolveItemIndex', () => {
  const items = [{ id: 'bolts', name: 'Bolts' }] as TarkovItem[];
  it('keeps the maintained index when it has entries', () => {
    const maintained = new Map([['nuts', { id: 'nuts', name: 'Nuts' } as TarkovItem]]);
    expect(resolveItemIndex(items, maintained)).toBe(maintained);
  });
  it('builds an index from the item list while the maintained index is empty', () => {
    expect(resolveItemIndex(items, new Map())).toEqual(new Map([['bolts', items[0]]]));
  });
});
describe('buildCraftSourceIndex', () => {
  it('lists each producing station level once, in catalog order', () => {
    const index = buildCraftSourceIndex([
      station('workbench', [
        {
          level: 1,
          crafts: [
            { rewardItems: [reward('ammo'), reward('ammo')] },
            { rewardItems: [reward('grip')] },
          ],
        },
        { level: 2, crafts: [{ rewardItems: [reward('ammo')] }] },
      ]),
      station('lavatory', [{ level: 1, crafts: [{ rewardItems: [reward('ammo')] }] }]),
    ]);
    expect([...index.keys()]).toEqual(['ammo', 'grip']);
    expect(index.get('ammo')).toEqual([
      { stationId: 'workbench', stationName: 'workbench station', stationLevel: 1 },
      { stationId: 'workbench', stationName: 'workbench station', stationLevel: 2 },
      { stationId: 'lavatory', stationName: 'lavatory station', stationLevel: 1 },
    ]);
  });
  it('skips rewards without item ids and tolerates missing catalog lists', () => {
    const index = buildCraftSourceIndex([
      station('medstation', [
        { level: 1 },
        { level: 2, crafts: [{}, { rewardItems: [reward(), undefined, reward('salewa')] }] },
      ]),
      { id: 'empty', name: 'Empty' } as HideoutStation,
    ]);
    expect([...index.entries()]).toEqual([
      ['salewa', [{ stationId: 'medstation', stationName: 'medstation station', stationLevel: 2 }]],
    ]);
  });
});
describe('buildAlternativeSourceIndex', () => {
  it('reverses alternatives into unique failure sources per task', () => {
    expect(
      buildAlternativeSourceIndex({
        'source-a': ['alt-x', 'alt-y'],
        'source-b': ['alt-x', 'alt-x'],
        'source-c': [],
      })
    ).toEqual({ 'alt-x': ['source-a', 'source-b'], 'alt-y': ['source-a'] });
  });
});
describe('buildObjectiveCountIndex', () => {
  const task = (id: string, objectives: unknown) => ({ id, objectives }) as Task;
  it('counts objectives that have an id and a numeric count', () => {
    const counts = buildObjectiveCountIndex([
      task('t1', [
        { id: 'kill', count: 5 },
        { id: 'visit' },
        { id: '', count: 2 },
        { id: 'zero', count: 0 },
      ]),
      task('t2', { 0: { id: 'object-form', count: 3 } }),
      task('t3', undefined),
    ]);
    expect([...counts.entries()]).toEqual([
      ['kill', 5],
      ['zero', 0],
      ['object-form', 3],
    ]);
  });
  it('also counts deduplicated objectives under their unclaimed shared id', () => {
    const counts = buildObjectiveCountIndex([
      task('t1', [{ id: 'shared:t1', count: 4 }]),
      task('t2', [
        { id: 'shared:t2', count: 6 },
        { id: ':t2', count: 1 },
        { id: 'shared:t1', count: 9 },
      ]),
      task('t3', [{ id: 'shared', count: 8 }]),
    ]);
    expect(Object.fromEntries(counts)).toEqual({
      'shared:t1': 9,
      shared: 8,
      'shared:t2': 6,
      ':t2': 1,
    });
  });
});
