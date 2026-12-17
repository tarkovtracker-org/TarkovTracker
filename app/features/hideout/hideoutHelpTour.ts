import type { HideoutPrimaryView } from '@/composables/useHideoutFiltering';
import type {
  HideoutLevel,
  SkillRequirement,
  StationLevelRequirement,
  TraderRequirement,
} from '@/types/tarkov';
/** Step indexes of the hideout help tour, in the order the tour shows them. */
export const HIDEOUT_HELP_STEP = {
  intro: 0,
  cardStatus: 1,
  requirement: 2,
  build: 3,
  locked: 4,
  prerequisites: 5,
  settingsButton: 6,
  settingsPanel: 7,
  maxed: 8,
  all: 9,
} as const;
/** States the demo station card of the hideout help tour can show. */
export type HideoutHelpDemoMode = 'available' | 'built' | 'locked' | 'maxed';
// Steps whose status tab is not set by the Available and Locked step ranges below.
const STEP_VIEWS: Partial<Record<number, HideoutPrimaryView>> = {
  [HIDEOUT_HELP_STEP.intro]: 'all',
  [HIDEOUT_HELP_STEP.maxed]: 'maxed',
};
/**
 * The status tab a tour step shows: All for the intro, Available through the build step, Locked
 * through the settings panel, Maxed for its step, and All after that.
 */
export const resolveHideoutHelpView = (stepIndex: number): HideoutPrimaryView => {
  const stepView = STEP_VIEWS[stepIndex];
  if (stepView) return stepView;
  if (stepIndex <= HIDEOUT_HELP_STEP.build) return 'available';
  if (stepIndex <= HIDEOUT_HELP_STEP.settingsPanel) return 'locked';
  return 'all';
};
const STEP_DEMO_MODES: Partial<Record<number, HideoutHelpDemoMode>> = {
  [HIDEOUT_HELP_STEP.prerequisites]: 'locked',
  [HIDEOUT_HELP_STEP.maxed]: 'maxed',
};
/** The demo card state of a tour step; the build step shows the built card after its demo build. */
export const resolveHideoutHelpDemoMode = (
  stepIndex: number,
  built: boolean
): HideoutHelpDemoMode => {
  if (stepIndex === HIDEOUT_HELP_STEP.build && built) return 'built';
  return STEP_DEMO_MODES[stepIndex] ?? 'available';
};
const DEMO_STEPS: ReadonlySet<number> = new Set([
  HIDEOUT_HELP_STEP.cardStatus,
  HIDEOUT_HELP_STEP.requirement,
  HIDEOUT_HELP_STEP.build,
  HIDEOUT_HELP_STEP.prerequisites,
]);
/** Whether a tour step points at the demo station card. */
export const isHideoutHelpDemoStep = (stepIndex: number): boolean => DEMO_STEPS.has(stepIndex);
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
