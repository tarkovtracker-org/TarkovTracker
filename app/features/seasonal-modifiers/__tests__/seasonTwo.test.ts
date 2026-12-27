import { describe, expect, it } from 'vitest';
import { liveModifierIds } from '@/features/seasonal-modifiers/modifierIds';
import { seasonTwoModifiers, seasonTwoRules } from '@/features/seasonal-modifiers/seasonTwo';
import type { SeasonalPerk } from '@/types/tarkov';
const { exhaustion, marathon_runner: marathon, prodigy, smart_pmcs: rule } = liveModifierIds;
const perk = (id: string, name: string, points: number | null, excludes: string[] = []) =>
  ({
    id,
    type: points === null ? 'common' : 'personal',
    name,
    description: 'Skill progression speed is increased by 20%',
    points,
    mutuallyExclusiveSeasonalPerkIds: excludes,
    effects: [],
  }) satisfies SeasonalPerk;
const catalog = [
  perk(rule, 'Smart PMCs', null),
  perk(prodigy, 'Prodigy', -3),
  perk(exhaustion, 'Exhaustion', 4, [marathon]),
  perk(marathon, 'Marathon Runner', -5),
];
describe('live Season 2 catalog', () => {
  it('separates rules from picks and turns points into costs', () => {
    expect(seasonTwoRules(catalog)).toEqual([
      { id: rule, name: 'Smart PMCs', effect: 'Skill progression speed is increased by 20%' },
    ]);
    const modifiers = seasonTwoModifiers(catalog);
    expect(modifiers.map((item) => item.netCost)).toEqual([3, -4, 5]);
    expect(modifiers[0]).toMatchObject({
      id: prodigy,
      category: 'skills',
      effect: 'Skill progression speed is increased by **20%**',
    });
  });
  it('applies an exclusion that upstream lists on one modifier to both', () => {
    const [free, exhausted, runner] = seasonTwoModifiers(catalog);
    expect(free).toMatchObject({ excludes: [], conflicts: [] });
    expect(exhausted).toMatchObject({ excludes: [marathon], conflicts: ['Marathon Runner'] });
    expect(runner).toMatchObject({ excludes: [exhaustion], conflicts: ['Exhaustion'] });
  });
  it('lists an unmapped modifier under general', () => {
    const [item] = seasonTwoModifiers([perk('6b0000000000000000000001', 'New', 2)]);
    expect(item).toMatchObject({ category: 'general', netCost: -2 });
  });
});
