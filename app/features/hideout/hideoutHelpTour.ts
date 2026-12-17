import type {
  HideoutLevel,
  SkillRequirement,
  StationLevelRequirement,
  TraderRequirement,
} from '@/types/tarkov';
/** States the demo station card of the hideout help tour can show. */
export type HideoutHelpDemoMode = 'available' | 'built' | 'locked' | 'maxed';
/** One prerequisite line of the demo card: an icon and a message with two named values. */
type DemoPrerequisiteRow = {
  key: string;
  icon: string;
  keypath: string;
  levelSlot: 'level' | 'loyaltylevel';
  level: number;
  nameSlot: 'skillname' | 'stationname' | 'tradername';
  name: string;
};
const stationRow = (requirement: StationLevelRequirement): DemoPrerequisiteRow => ({
  key: `station:${requirement.id}`,
  icon: 'i-mdi-home',
  keypath: 'page.hideout.stationcard.requirements.station',
  levelSlot: 'level',
  level: requirement.level,
  nameSlot: 'stationname',
  name: requirement.station.name,
});
const skillRow = (requirement: SkillRequirement): DemoPrerequisiteRow => ({
  key: `skill:${requirement.id}`,
  icon: 'i-mdi-star',
  keypath: 'page.hideout.stationcard.requirements.skill',
  levelSlot: 'level',
  level: requirement.level,
  nameSlot: 'skillname',
  name: requirement.name,
});
const traderRow = (requirement: TraderRequirement): DemoPrerequisiteRow => ({
  key: `trader:${requirement.id}`,
  icon: 'i-mdi-account-tie',
  keypath: 'page.hideout.stationcard.requirements.trader',
  levelSlot: 'loyaltylevel',
  level: requirement.value,
  nameSlot: 'tradername',
  name: requirement.trader.name,
});
/** Station, then skill, then trader prerequisites of a level, in the order the demo card lists them. */
export const demoPrerequisiteRows = (level: HideoutLevel): DemoPrerequisiteRow[] => [
  ...level.stationLevelRequirements.map(stationRow),
  ...level.skillRequirements.map(skillRow),
  ...level.traderRequirements.map(traderRow),
];
