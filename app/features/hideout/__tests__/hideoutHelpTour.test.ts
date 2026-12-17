import { describe, expect, it } from 'vitest';
import { demoPrerequisiteRows } from '@/features/hideout/hideoutHelpTour';
import type { HideoutLevel } from '@/types/tarkov';
const level = (overrides: Partial<HideoutLevel> = {}): HideoutLevel => ({
  constructionTime: 0,
  crafts: [],
  id: 'level',
  itemRequirements: [],
  level: 2,
  skillRequirements: [],
  stationLevelRequirements: [],
  traderRequirements: [],
  ...overrides,
});
describe('demoPrerequisiteRows', () => {
  it('lists station, then skill, then trader prerequisites with their message values', () => {
    const rows = demoPrerequisiteRows(
      level({
        skillRequirements: [{ id: 'crafting', level: 3, name: 'Crafting' }],
        stationLevelRequirements: [
          { id: 'generator', level: 2, station: { id: 'generator', name: 'Generator' } },
          { id: 'vents', level: 1, station: { id: 'vents', name: 'Vents' } },
        ],
        traderRequirements: [
          { id: 'mechanic', trader: { id: 'mechanic', name: 'Mechanic' }, value: 4 },
        ],
      })
    );
    expect(rows).toEqual([
      {
        icon: 'i-mdi-home',
        key: 'station:generator',
        keypath: 'page.hideout.stationcard.requirements.station',
        level: 2,
        levelSlot: 'level',
        name: 'Generator',
        nameSlot: 'stationname',
      },
      {
        icon: 'i-mdi-home',
        key: 'station:vents',
        keypath: 'page.hideout.stationcard.requirements.station',
        level: 1,
        levelSlot: 'level',
        name: 'Vents',
        nameSlot: 'stationname',
      },
      {
        icon: 'i-mdi-star',
        key: 'skill:crafting',
        keypath: 'page.hideout.stationcard.requirements.skill',
        level: 3,
        levelSlot: 'level',
        name: 'Crafting',
        nameSlot: 'skillname',
      },
      {
        icon: 'i-mdi-account-tie',
        key: 'trader:mechanic',
        keypath: 'page.hideout.stationcard.requirements.trader',
        level: 4,
        levelSlot: 'loyaltylevel',
        name: 'Mechanic',
        nameSlot: 'tradername',
      },
    ]);
  });
  it('keeps rows of different kinds apart when their requirement ids match', () => {
    const rows = demoPrerequisiteRows(
      level({
        skillRequirements: [{ id: 'shared', level: 1, name: 'Endurance' }],
        stationLevelRequirements: [{ id: 'shared', level: 1, station: { id: 'gym', name: 'Gym' } }],
      })
    );
    expect(rows.map((row) => row.key)).toEqual(['station:shared', 'skill:shared']);
  });
  it('returns no rows for a level without prerequisites', () => {
    expect(demoPrerequisiteRows(level())).toEqual([]);
  });
});
