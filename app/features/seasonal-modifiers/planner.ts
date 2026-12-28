export const modifierCategories = [
  'skills',
  'hideout',
  'raid_combat',
  'movement_stamina',
  'health_provisions',
  'traders_economy',
  'gear_goals',
  'general',
] as const;
export type ModifierCategory = (typeof modifierCategories)[number];
export interface Modifier {
  id: string;
  category: ModifierCategory;
  netCost: number;
  /** IDs that cannot be picked together with this modifier. Always listed on both sides. */
  excludes?: readonly string[];
}
export interface PreviousModifier {
  netCost: number;
  effect: string;
}
export interface ModifierDisplay extends Modifier {
  name: string;
  effect: string;
  /** Names of the modifiers this one cannot be combined with. */
  conflicts?: string[];
  /** Read-only Season 1 entry. */
  archived?: boolean;
  /** Same cost and effect as in Season 1. */
  unchanged?: boolean;
  /** Season 1 version of a returning modifier that was rebalanced. */
  previous?: PreviousModifier;
}
export type ModifierOrder = 'category' | 'low' | 'high';
export const netCostOf = (items: readonly Modifier[]) =>
  items.reduce((sum, item) => sum + item.netCost, 0);
const isExcludedBy = (item: Modifier, other: Modifier) =>
  other.excludes?.includes(item.id) ?? false;
const isCompatibleWith = (item: Modifier) => (other: Modifier) =>
  other.id !== item.id && !isExcludedBy(other, item);
/** Lowest total the remaining compatible drawbacks can still reach. */
export function lowestNetCost(total: number, available: readonly Modifier[]): number {
  return total + Math.min(...collectBalances(available.filter((item) => item.netCost < 0)).keys());
}
/** Lowest total still reachable once `item` is picked as well. */
export const lowestNetCostWith = (item: Modifier, total: number, available: readonly Modifier[]) =>
  lowestNetCost(total + item.netCost, available.filter(isCompatibleWith(item)));
/** Every pair of picks that cannot be combined, each pair once. */
export const conflictingPairs = <T extends Modifier>(picked: readonly T[]): [T, T][] =>
  picked.flatMap((item, index) =>
    picked
      .slice(index + 1)
      .filter((other) => isExcludedBy(other, item))
      .map((other): [T, T] => [item, other])
  );
/** Reachable net cost change mapped to the fewest picks that produce it. */
type Balances<T> = Map<number, T[]>;
function keepFewest<T>(balances: Balances<T>, change: number, picks: T[]) {
  if ((balances.get(change)?.length ?? Infinity) > picks.length) balances.set(change, picks);
}
function combine<T>(left: Balances<T>, right: Balances<T>): Balances<T> {
  const combined: Balances<T> = new Map();
  for (const [change, picks] of left) {
    for (const [added, others] of right) {
      keepFewest(combined, change + added, [...picks, ...others]);
    }
  }
  return combined;
}
function freeBalances<T extends Modifier>(items: readonly T[]): Balances<T> {
  const balances: Balances<T> = new Map([[0, []]]);
  for (const item of items) {
    for (const [change, picks] of [...balances]) {
      keepFewest(balances, change + item.netCost, [...picks, item]);
    }
  }
  return balances;
}
function conflictGroup<T extends Modifier>(start: T, items: readonly T[]): Set<T> {
  const group = new Set([start]);
  for (const member of group) {
    for (const item of items) if (isExcludedBy(item, member)) group.add(item);
  }
  return group;
}
// Either skip the modifier with the most conflicts, or pick it and drop everything it excludes.
// Both branches fall apart into small groups, so this stays fast without trying every subset.
function groupBalances<T extends Modifier>(group: readonly T[]): Balances<T> {
  const conflictCount = (item: T) => group.filter((other) => isExcludedBy(other, item)).length;
  const pivot = group.reduce((most, item) =>
    conflictCount(item) > conflictCount(most) ? item : most
  );
  const balances = collectBalances(group.filter((item) => item !== pivot));
  for (const [change, picks] of collectBalances(group.filter(isCompatibleWith(pivot)))) {
    keepFewest(balances, change + pivot.netCost, [pivot, ...picks]);
  }
  return balances;
}
function collectBalances<T extends Modifier>(available: readonly T[]): Balances<T> {
  const free: T[] = [];
  const groups: T[][] = [];
  const remaining = new Set(available);
  for (const item of remaining) {
    const group = conflictGroup(item, available);
    group.forEach((member) => remaining.delete(member));
    if (group.size === 1) free.push(item);
    else groups.push([...group]);
  }
  return groups.map(groupBalances<T>).reduce(combine, freeBalances(free));
}
export function suggestBalance<T extends Modifier>(total: number, available: readonly T[]) {
  let closest = total <= 0 ? total : -Infinity;
  let additions: T[] = [];
  if (total === 0) return { closest, additions };
  for (const [change, picks] of collectBalances(available)) {
    const result = total + change;
    if (result <= 0 && result > closest) {
      closest = result;
      additions = picks;
    }
  }
  return { closest, additions };
}
// Unspent points should buy perks; only mix in drawbacks when perks alone cannot reach zero.
export function suggestPicks<T extends Modifier>(total: number, available: readonly T[]) {
  if (total < 0) {
    const perks = suggestBalance(
      total,
      available.filter((item) => item.netCost > 0)
    );
    if (perks.closest === 0) return perks;
  }
  return suggestBalance(total, available);
}
export function groupModifiers(items: ModifierDisplay[], order: ModifierOrder, locale?: string) {
  if (order === 'category') {
    return modifierCategories.map((key) => ({
      key,
      entries: items.filter((item) => item.category === key),
    }));
  }
  const values = [...new Set(items.map((item) => Math.abs(item.netCost)))];
  values.sort((a, b) => (order === 'low' ? a - b : b - a));
  return values.map((value) => ({
    key: value,
    entries: items
      .filter((item) => Math.abs(item.netCost) === value)
      .sort((a, b) => a.name.localeCompare(b.name, locale)),
  }));
}
const normalizeSearch = (value: string, locale: string) =>
  value.toLocaleLowerCase(locale).replaceAll('**', '').replaceAll('\u2019', "'");
export function matchesSearch(
  item: ModifierDisplay,
  term: string,
  categoryLabel: string,
  locale: string
) {
  const needle = normalizeSearch(term.trim(), locale);
  return [item.name, item.effect, categoryLabel].some((text) =>
    normalizeSearch(text, locale).includes(needle)
  );
}
