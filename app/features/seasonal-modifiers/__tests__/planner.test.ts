import { describe, expect, it } from 'vitest';
import {
  groupModifiers,
  lowestNetCost,
  matchesSearch,
  suggestBalance,
  type Modifier,
  type ModifierDisplay,
} from '@/features/seasonal-modifiers/planner';
const modifier = (id: string, netCost: number): Modifier => ({ id, netCost, category: 'skills' });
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
