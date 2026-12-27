import assert from 'node:assert/strict';
import { describe, expect, it } from 'vitest';
import {
  conflictingPairs,
  groupModifiers,
  lowestNetCost,
  lowestNetCostWith,
  matchesSearch,
  suggestBalance,
  suggestPicks,
  type Modifier,
  type ModifierDisplay,
} from '@/features/seasonal-modifiers/planner';
const modifier = (id: string, netCost: number): Modifier => ({ id, netCost, category: 'skills' });
const costs = [-3, -2, -1, 0, 1, 2, 3];
const startingTotals = Array.from({ length: 13 }, (_, index) => index - 6);
function catalogsOfSize(size: number): Modifier[][] {
  if (size === 0) return [[]];
  return catalogsOfSize(size - 1).flatMap((catalog) =>
    costs.map((cost) => [...catalog, modifier(String(size), cost)])
  );
}
function subsetEffects(catalog: Modifier[]) {
  return catalog.reduce(
    (subsets, item) => [
      ...subsets,
      ...subsets.map(({ change, count }) => ({ change: change + item.netCost, count: count + 1 })),
    ],
    [{ change: 0, count: 0 }]
  );
}
function checkBalance(available: Modifier[], total: number, closest: number, count: number) {
  const context = `total ${total}, costs [${available.map((item) => item.netCost).join(', ')}]`;
  const result = suggestBalance(total, available);
  assert.equal(result.closest, closest, context);
  assert.equal(result.additions.length, count, context);
  assert.equal(new Set(result.additions.map((item) => item.id)).size, count, context);
  for (const item of result.additions) {
    assert.deepEqual(
      item,
      available.find(({ id }) => id === item.id),
      context
    );
  }
  if (Number.isFinite(closest)) {
    assert.equal(
      result.additions.reduce((sum, item) => sum + item.netCost, total),
      closest,
      context
    );
  }
}
describe('seasonal modifier balance', () => {
  it('distinguishes recoverable and impossible positive totals', () => {
    const available = [modifier('first', -10), modifier('second', -5), modifier('perk', 7)];
    expect(lowestNetCost(15, available)).toBe(0);
    expect(lowestNetCost(20, available)).toBe(5);
  });
  it('uses the fewest additions that reach zero across both sides', () => {
    const cost = modifier('cost', 2);
    const drawback = modifier('drawback', -6);
    const available = [
      modifier('other', -9),
      drawback,
      cost,
      modifier('one', 1),
      modifier('two', 1),
    ];
    expect(suggestBalance(4, available)).toEqual({ closest: 0, additions: [drawback, cost] });
  });
  it('suggests the closest within-budget total and keeps already better selections', () => {
    const closest = modifier('closest', -6);
    expect(suggestBalance(4, [closest, modifier('worse', -9)])).toEqual({
      closest: -2,
      additions: [closest],
    });
    expect(suggestBalance(-4, [modifier('cost', 7)])).toEqual({ closest: -4, additions: [] });
    expect(suggestBalance(0, [closest])).toEqual({ closest: 0, additions: [] });
  });
  it('spends leftover points on perks alone before mixing in drawbacks', () => {
    const [big, drawback, two, three] = [
      modifier('big', 6),
      modifier('drawback', -1),
      modifier('two', 2),
      modifier('three', 3),
    ];
    const one = modifier('one', 1);
    expect(suggestPicks(-6, [modifier('seven', 7), drawback, two, three, one]).additions).toEqual([
      two,
      three,
      one,
    ]);
    expect(suggestPicks(-5, [big, drawback])).toEqual({ closest: 0, additions: [big, drawback] });
  });
  it.each([0, 1, 2, 3, 4])('matches every subset for catalogs of %i modifiers', (size) => {
    for (const catalog of catalogsOfSize(size)) {
      const ranked = subsetEffects(catalog).sort(
        (a, b) => b.change - a.change || a.count - b.count
      );
      const reversed = catalog.toReversed();
      for (const total of startingTotals) {
        const best = ranked.find(({ change }) => total + change <= 0);
        const closest = best ? total + best.change : -Infinity;
        checkBalance(catalog, total, closest, best?.count ?? 0);
        checkBalance(reversed, total, closest, best?.count ?? 0);
      }
    }
  });
});
function exclusiveCatalog(costsById: number[], pairs: [number, number][]): Modifier[] {
  return costsById.map((cost, index) => ({
    ...modifier(String(index), cost),
    excludes: pairs
      .filter((pair) => pair.includes(index))
      .map(([a, b]) => String(a === index ? b : a)),
  }));
}
function validSubsets(catalog: Modifier[]): Modifier[][] {
  return Array.from({ length: 2 ** catalog.length }, (_, mask) =>
    catalog.filter((_item, index) => mask & (1 << index))
  ).filter((picks) => !conflictingPairs(picks).length);
}
describe('mutually exclusive modifiers', () => {
  // Deterministic pseudo-random catalogs, checked against every valid subset.
  const next = (
    (seed: number) => () =>
      (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
  )(7);
  const catalogs = Array.from({ length: 60 }, () => {
    const size = 2 + Math.floor(next() * 7);
    const all = Array.from({ length: size }, (_, a) =>
      Array.from({ length: a }, (__, b): [number, number] => [a, b])
    ).flat();
    return exclusiveCatalog(
      Array.from({ length: size }, () => Math.floor(next() * 11) - 5),
      all.filter(() => next() < 0.35)
    );
  });
  it('suggests the best compatible picks in every generated catalog', () => {
    for (const catalog of catalogs) {
      const subsets = validSubsets(catalog).map((picks) => ({
        change: picks.reduce((sum, item) => sum + item.netCost, 0),
        count: picks.length,
      }));
      for (const total of startingTotals.filter((value) => value !== 0)) {
        const [best] = subsets
          .filter(({ change }) => total + change <= 0)
          .sort((a, b) => b.change - a.change || a.count - b.count);
        checkBalance(catalog, total, best ? total + best.change : -Infinity, best?.count ?? 0);
        expect(conflictingPairs(suggestBalance(total, catalog).additions)).toEqual([]);
      }
      const lowest = Math.min(...subsets.map(({ change }) => change));
      expect(lowestNetCost(0, catalog)).toBe(lowest);
    }
  });
  it('does not count drawbacks that exclude each other or the new pick', () => {
    const catalog = exclusiveCatalog(
      [-8, -1, 4],
      [
        [0, 1],
        [0, 2],
      ]
    );
    expect(lowestNetCost(0, catalog)).toBe(-8);
    expect(lowestNetCostWith(catalog[2]!, 0, catalog)).toBe(3);
    expect(lowestNetCostWith(catalog[1]!, 5, catalog)).toBe(4);
  });
  it('reports each incompatible pair once', () => {
    const [a, b, c] = exclusiveCatalog([1, 2, 3], [[0, 2]]);
    expect(conflictingPairs([a!, b!, c!])).toEqual([[a, c]]);
  });
});
const shown = (id: string, name: string, effect: string, netCost = 1): ModifierDisplay => ({
  ...modifier(id, netCost),
  name,
  effect,
});
describe('displayed-text ordering and search', () => {
  it('sorts equal-cost entries by the displayed name using the UI locale', () => {
    const items = [shown('a', 'Zeit', ''), shown('b', 'Ärger', ''), shown('c', 'Adler', '')];
    const names = (locale: string) =>
      groupModifiers(items, 'low', locale)[0]!.entries.map((item) => item.name);
    expect(names('de')).toEqual(['Adler', 'Ärger', 'Zeit']);
    expect(names('sv')).toEqual(['Adler', 'Zeit', 'Ärger']);
  });
  it('matches the shown text case-insensitively, ignoring bold markers and typographic quotes', () => {
    const item = shown('a', 'Größe', 'Erfahrung **20 % schneller**, „Raid“ it\u2019s');
    expect(matchesSearch(item, 'GRÖSSE', 'Fertigkeiten', 'de')).toBe(false);
    expect(matchesSearch(item, '  größe ', 'Fertigkeiten', 'de')).toBe(true);
    expect(matchesSearch(item, '20 % schneller', 'Fertigkeiten', 'de')).toBe(true);
    expect(matchesSearch(item, "it's", 'Fertigkeiten', 'de')).toBe(true);
    expect(matchesSearch(item, 'fertig', 'Fertigkeiten', 'de')).toBe(true);
    expect(matchesSearch(item, '', 'Fertigkeiten', 'de')).toBe(true);
    expect(matchesSearch(item, 'Grösse', 'Fertigkeiten', 'de')).toBe(false);
  });
});
