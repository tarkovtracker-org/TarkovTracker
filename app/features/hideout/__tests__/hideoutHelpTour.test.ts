import { describe, expect, it } from 'vitest';
import {
  demoPrerequisiteRows,
  HIDEOUT_HELP_STEP,
  isHideoutHelpDemoStep,
  resolveHideoutHelpDemoMode,
  resolveHideoutHelpView,
} from '@/features/hideout/hideoutHelpTour';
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
const STEPS = Object.values(HIDEOUT_HELP_STEP);
describe('resolveHideoutHelpView', () => {
  it('shows All, then Available, Locked and Maxed as the tour advances', () => {
    expect(STEPS.map(resolveHideoutHelpView)).toEqual([
      'all',
      'available',
      'available',
      'available',
      'locked',
      'locked',
      'locked',
      'locked',
      'maxed',
      'all',
    ]);
  });
  it('keeps the step ranges for indexes outside the tour', () => {
    expect(resolveHideoutHelpView(-1)).toBe('available');
    expect(resolveHideoutHelpView(10)).toBe('all');
    expect(resolveHideoutHelpView(Number.NaN)).toBe('all');
  });
});
describe('resolveHideoutHelpDemoMode', () => {
  it('shows the built card only on the build step after the demo build', () => {
    expect(resolveHideoutHelpDemoMode(HIDEOUT_HELP_STEP.build, true)).toBe('built');
    expect(resolveHideoutHelpDemoMode(HIDEOUT_HELP_STEP.build, false)).toBe('available');
    expect(resolveHideoutHelpDemoMode(HIDEOUT_HELP_STEP.requirement, true)).toBe('available');
  });
  it('shows the locked and maxed cards on their steps and the available card elsewhere', () => {
    expect(STEPS.map((step) => resolveHideoutHelpDemoMode(step, true))).toEqual([
      'available',
      'available',
      'available',
      'built',
      'available',
      'locked',
      'available',
      'available',
      'maxed',
      'available',
    ]);
  });
});
describe('isHideoutHelpDemoStep', () => {
  it('points at the demo card on the card, requirement, build and prerequisite steps', () => {
    expect(STEPS.filter(isHideoutHelpDemoStep)).toEqual([
      HIDEOUT_HELP_STEP.cardStatus,
      HIDEOUT_HELP_STEP.requirement,
      HIDEOUT_HELP_STEP.build,
      HIDEOUT_HELP_STEP.prerequisites,
    ]);
    expect(isHideoutHelpDemoStep(-1)).toBe(false);
  });
});
