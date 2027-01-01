import type { TaskIdAliases } from '@tarkovtracker/progress-contracts/taskIdAliases';
import type { _GettersTree, StateTree } from 'pinia';
/**
 * Type definitions for Tarkov data structures
 * This file defines the structure for:
 * - Task completion tracking
 * - Hideout module progress
 * - Game objectives and quest data
 */
// Core Tarkov Data Types
/**
 * Represents a game edition in Escape from Tarkov.
 * Each edition provides different starting bonuses and default levels.
 */
export interface GameEdition {
  /** Unique identifier for the game edition */
  id: string;
  /** Numeric value representing the edition tier (higher = better edition) */
  value: number;
  /** Display name of the edition (e.g., "Standard", "Edge of Darkness") */
  title: string;
  /** Default stash level granted by this edition */
  defaultStashLevel: number;
  /** Default Cultist Circle hideout level granted by this edition */
  defaultCultistCircleLevel: number;
  /** Starting reputation granted by this edition, keyed by the trader's normalized name */
  traderRepBonus: Record<string, number>;
  /** Task IDs that are exclusive to this edition (only available to this edition) */
  exclusiveTaskIds?: string[];
  /** Task IDs that are excluded from this edition (not available to this edition) */
  excludedTaskIds?: string[];
}
export interface ItemCategory {
  id: string;
  name: string;
  normalizedName?: string;
}
export interface TarkovItem {
  id: string;
  shortName?: string;
  name?: string;
  normalizedName?: string;
  link?: string;
  wikiLink?: string;
  image512pxLink?: string;
  image8xLink?: string;
  gridImageLink?: string;
  baseImageLink?: string;
  iconLink?: string;
  backgroundColor?: string;
  types?: string[];
  category?: ItemCategory;
  categories?: ItemCategory[];
  containsItems?: Array<{
    item: TarkovItem;
    count: number;
  }>;
  properties?: {
    defaultPreset?: TarkovItem;
    [key: string]: unknown;
  };
}
export interface ItemRequirement {
  id: string;
  item: TarkovItem;
  count: number;
  quantity: number;
  foundInRaid?: boolean;
  attributes?: Array<{
    type: string;
    name: string;
    value: string;
  }>;
}
export interface StationLevelRequirement {
  id: string;
  station: { id: string; name: string };
  level: number;
}
export interface Skill {
  id: string;
  name: string;
  imageLink?: string;
}
export interface SkillRequirement {
  id: string;
  name: string;
  level: number;
  skill?: Skill;
}
export type RequirementComparison = '>=' | '>' | '<=' | '<' | '=' | '==' | '!=';
export type NormalizedTraderRequirement =
  | {
      id: string;
      requirementType: 'level' | 'reputation';
      compareMethod: RequirementComparison;
      value: number;
      trader: { id: string; name: string };
    }
  | {
      id: string;
      requirementType: 'unknown';
      reason: 'shape' | 'type' | 'comparison' | 'value' | 'trader';
    };
export interface TraderRequirement {
  id: string;
  trader: { id: string; name: string };
  value: number;
  requirementType?: 'level' | 'reputation';
  compareMethod?: RequirementComparison;
}
/**
 * A task's declared prestige gate. Adapted upstream references carry `id`; overlay-injected tasks
 * keep the declared reference verbatim, which names a level instead. Readers must not assume `id`.
 */
export interface TaskPrestigeReference {
  id?: string;
  name?: string;
  prestigeLevel?: number;
}
/**
 * A gate the source declared but that could not be interpreted. Absence of an optional gate is
 * never a diagnostic, so these values keep a malformed explicit gate distinguishable from no gate.
 */
export type TaskRequirementDiagnostic = 'prestige_reference' | 'task_requirement';
/**
 * Best-effort counter derivation attached server-side from the overlay's progressionCounters
 * registry. `distinctTaskCompletions`: the number of completed tasks in `taskIds`.
 * `taskGroupCompletions`: the number of settled `groups`.
 */
export type TaskCounterDerivation =
  | { type: 'distinctTaskCompletions'; taskIds: string[] }
  | { type: 'taskGroupCompletions'; groups: TaskCounterGroup[] };
/**
 * Tasks the game credits as one: a list counts once every member is completed, `anyOf` once any
 * member is (faction variants a player can only ever complete one of).
 */
export type TaskCounterGroup = string[] | { anyOf: string[] };
export type TaskProgressionPool = {
  traderId: string;
  loyaltyLevel: number;
  verification: 'verified' | 'unresolved';
  coverage: 'complete' | 'partial';
  derivation: TaskCounterDerivation;
};
export type TaskOtherRequirement =
  | {
      type: 'globalVariable';
      id: string;
      variableId: string;
      compareMethod: RequirementComparison;
      value: number;
      counter?: TaskCounterDerivation;
      taskPool?: TaskProgressionPool;
    }
  | { type: 'dialogue'; id: string; traders: string[] }
  /** Overlay story gate: met only when the player completed that storyline objective. */
  | {
      type: 'storyObjective';
      id: string;
      storyChapter: { id: string; name?: string };
      objective: { id: string; name?: string };
    }
  /** Unsupported or malformed gate; `upstreamType` keeps the original upstream discriminator. */
  | { type: 'unknown'; upstreamType?: string };
export interface TaskTraderLevelRequirement {
  id: string;
  trader: { id: string; name: string };
  level: number;
  requirementType?: 'level' | 'reputation';
  compareMethod?: RequirementComparison;
}
export interface Craft {
  taskUnlock?: { id: string; name?: string } | null;
  unlockState?: 'unknown' | 'task';
  id: string;
  duration: number;
  requiredItems: ItemRequirement[];
  requiredQuestItems?: (Pick<ItemRequirement, 'item' | 'count' | 'quantity'> & {
    consumed: boolean;
  })[];
  rewardItems: ItemRequirement[];
  /** Upstream's list was missing or partly unreadable, so the one above understates it. */
  inputsUnreadable?: true;
  questInputsUnreadable?: true;
}
export interface HideoutLevel {
  id: string;
  level: number;
  description?: string;
  constructionTime: number;
  itemRequirements: ItemRequirement[];
  stationLevelRequirements: StationLevelRequirement[];
  skillRequirements: SkillRequirement[];
  traderRequirements: TraderRequirement[];
  crafts: Craft[];
}
export interface HideoutStation {
  id: string;
  name: string;
  normalizedName?: string;
  imageLink?: string;
  levels: HideoutLevel[];
}
export interface HideoutModule extends HideoutLevel {
  stationId: string;
  predecessors: string[];
  successors: string[];
  parents: string[];
  children: string[];
}
export interface TaskObjective {
  id: string;
  description?: string;
  location?: { id: string; name?: string };
  maps?: { id: string; name?: string }[];
  requiredKeys?: TarkovItem[][];
  zones?: Array<{
    map?: { id: string };
    outline?: Array<{ x: number; y: number; z: number }>;
    position?: { x: number; y: number; z: number };
    top?: number;
    bottom?: number;
  }>;
  possibleLocations?: Array<{
    map?: { id: string };
    positions?: Array<{ x: number; y: number; z: number }>;
  }>;
  /** The primary item this objective refers to */
  item?: TarkovItem;
  /** All accepted items for this objective (TaskObjectiveItem.items) */
  items?: TarkovItem[];
  /** Optional item used only for map/UI markers or visual overrides */
  markerItem?: TarkovItem;
  /** Item that counts for quest completion/requirements */
  questItem?: TarkovItem;
  /** Verified quest-inventory item with no confirmed objective-to-template mapping. */
  questInventoryOnly?: boolean;
  count?: number;
  type?: string;
  foundInRaid?: boolean;
  x?: number;
  y?: number;
  optional?: boolean;
  playerLevel?: number;
  skillLevel?: SkillRequirement;
  hideoutStation?: { id: string; name?: string };
  stationLevel?: number;
  taskId?: string;
  task?: { id: string; name?: string; wikiLink?: string };
  status?: string[];
  /** All items that must be contained */
  containsAll?: TarkovItem[];
  /** Item categories that a weapon build must include. */
  containsCategory?: string[];
  /** Any of these items can be used */
  useAny?: TarkovItem[];
  /** Accepted weapons; legacy catalogs may supply a scalar reference. */
  usingWeapon?: ObjectiveEquipment;
  /** Weapon mods that must be equipped */
  usingWeaponMods?: ObjectiveEquipment;
  /** Items that must be worn */
  wearing?: ObjectiveEquipment;
  /** Items that must not be worn */
  notWearing?: ObjectiveEquipment;
}
/** Source equipment lists/groups, also accepting legacy scalar references. Keep group boundaries. */
export type ObjectiveEquipment = TarkovItem | (TarkovItem | TarkovItem[])[];
export interface TaskRequirement {
  task: { id: string; name?: string };
  status?: string[];
}
export interface TraderStandingReward {
  trader: { id: string; name: string };
  standing: number;
}
export interface ItemReward {
  count: number;
  item: TarkovItem;
}
export interface OfferUnlockReward {
  id: string;
  trader: { id: string; name: string };
  level: number;
  item: TarkovItem;
}
export interface SkillLevelReward {
  name: string;
  level: number;
  skill?: Skill;
}
export interface TraderUnlock {
  id: string;
  name: string;
}
export interface FinishRewards {
  traderStanding?: TraderStandingReward[];
  items?: ItemReward[];
  offerUnlock?: OfferUnlockReward[];
  skillLevelReward?: SkillLevelReward[];
  traderUnlock?: TraderUnlock;
}
export interface RequiredKeyGroup {
  keys: TarkovItem[];
  maps?: { id: string; name?: string }[];
  optional?: boolean;
  anyOf?: boolean;
}
/** The client's `tierAccessory`: 0 is "Essential Tasks", 1-4 are "Loyalty Level 1-4". */
export type TraderTaskGroup = 0 | 1 | 2 | 3 | 4;
export interface Task {
  id: string;
  tarkovDataId?: number;
  name?: string;
  kappaRequired?: boolean;
  lightkeeperRequired?: boolean;
  experience?: number;
  map?: { id: string; name?: string };
  trader?: { id: string; name?: string; normalizedName?: string; imageLink?: string };
  objectives?: TaskObjective[];
  taskRequirements?: TaskRequirement[];
  otherRequirements?: TaskOtherRequirement[];
  storyUnlocks?: Array<{ id: string; name: string }>;
  /** In-game trader task-list group from the overlay; absent when unknown. Never a gate. */
  traderTaskGroup?: TraderTaskGroup;
  minPlayerLevel?: number;
  /**
   * Upstream in-game delay, in seconds, between the prerequisites completing and the task being
   * offered. Present only when positive. Displayed as static information; never a gate or timer.
   */
  availableDelaySecondsMin?: number;
  availableDelaySecondsMax?: number;
  requiredPrestige?: TaskPrestigeReference;
  /**
   * Declared gates dropped because they could not be interpreted. The evaluator turns each one
   * into an unknown blocker so a malformed gate cannot pass as a genuinely absent optional gate.
   */
  requirementDiagnostics?: TaskRequirementDiagnostic[];
  failedRequirements?: TaskRequirement[];
  normalizedTraderRequirements?: NormalizedTraderRequirement[];
  traderLevelRequirements?: TaskTraderLevelRequirement[];
  traderRequirements?: TraderRequirement[];
  factionName?: string;
  startRewards?: FinishRewards;
  finishRewards?: FinishRewards;
  failConditions?: TaskObjective[];
  failureOutcome?: FinishRewards;
  traderIcon?: string;
  predecessors?: string[];
  successors?: string[];
  parents?: string[];
  children?: string[];
  neededBy?: string[];
  type?: string;
  wikiLink?: string;
  requiredKeys?: RequiredKeyGroup[];
  alternatives?: string[];
  /** Flag indicating the task is disabled or removed from standard gameplay */
  disabled?: boolean;
}
/**
 * 3D position coordinates used for map locations
 */
export interface MapPosition {
  x: number;
  y: number;
  z: number;
}
/** A transit location on the source map; `map` identifies its destination. */
export interface MapTransit {
  id: string;
  description: string;
  map: string;
  position?: MapPosition;
  top?: number;
  bottom?: number;
}
export interface MapSpawn {
  zoneName?: string;
  position: MapPosition;
  sides?: string[];
  categories?: string[];
}
/**
 * Extraction point on a map
 */
export interface MapExtract {
  /** Upstream transfer cost; static JSON uses an item ID, adapted payloads may embed the item. */
  transferItem?: { item: string | { id: string; name?: string }; count: number };
  id: string;
  name: string;
  /** Faction that can use this extract: 'pmc', 'scav', 'shared', or null */
  faction?: 'pmc' | 'scav' | 'shared' | null;
  /** Position on the map */
  position?: MapPosition;
  /** Top boundary for multi-floor extracts */
  top?: number;
  /** Bottom boundary for multi-floor extracts */
  bottom?: number;
  /** i18n key for tracker-supplied extracts, which have no upstream localized name */
  nameKey?: string;
}
interface MapArtworkAttribution {
  name: string;
  url: string;
}
export interface MapSvgConfig {
  file: string;
  floors: string[];
  defaultFloor: string;
  coordinateRotation: number;
  transform?: [number, number, number, number];
  bounds: [[number, number], [number, number]];
  /** Separate bounds for SVG overlay (if different from marker bounds) */
  svgBounds?: [[number, number], [number, number]];
  /** Whether lower floors should remain visible when a higher floor is selected */
  stackFloors?: boolean;
  minZoom?: number;
  maxZoom?: number;
  attribution?: MapArtworkAttribution;
  /** Alternate basemap and optional floor overlays calibrated to this drawing's projection. */
  satellite?: Pick<MapTileConfig, 'tilePath' | 'tileSize' | 'floorTilePaths'> & {
    attribution: MapArtworkAttribution;
  };
}
export interface MapFloorGroup {
  labelKey: string;
  floors: string[];
  defaultFloor: string;
}
export interface MapTileConfig {
  tilePath: string;
  tileFallbacks?: string[];
  coordinateRotation: number;
  transform?: [number, number, number, number];
  bounds: [[number, number], [number, number]];
  minZoom?: number;
  maxZoom?: number;
  tileSize?: number;
  floors?: string[];
  defaultFloor?: string;
  floorTilePaths?: Record<string, string>;
  floorGroups?: MapFloorGroup[];
  elevationKey?: string;
  attribution?: MapArtworkAttribution;
}
export interface MapBossSpawnLocation {
  name: string;
  /** Location probability given this spawn entry. */
  chance?: number;
  positions: MapPosition[];
}
export interface MapBossSpawn {
  name: string;
  /** Probability for this spawn entry, expressed as a fraction. */
  chance: number;
  locations: MapBossSpawnLocation[];
  mapName?: string;
}
/** A dangerous area; upstream sends `minefield`, `sniper` and `hazard`. */
export interface MapHazard {
  id?: string;
  hazardType?: string;
  position?: MapPosition;
  outline?: MapPosition[];
  top?: number;
  bottom?: number;
}
export interface MapSwitch {
  id: string;
  /** Translated name; an untranslated one is an internal scene name players must not see. */
  name?: string;
  activates?: Array<{ operation?: string; switch?: string }>;
  position?: MapPosition;
  top?: number;
  bottom?: number;
}
export interface MapLock {
  id?: string;
  lockType?: string;
  /** Item ID of the key. */
  key?: string;
  needsPower?: boolean;
  position?: MapPosition;
  top?: number;
  bottom?: number;
}
export interface TarkovMap {
  id: string;
  name: string;
  /** EFT location identifier emitted in client logs. */
  nameId?: string;
  scenePath?: string;
  normalizedName?: string;
  mergedIds?: string[];
  /** Raid length in minutes for the catalog's game mode. */
  raidDuration?: number;
  spawns?: MapSpawn[];
  bossSpawns?: MapBossSpawn[];
  /** Extraction points available on this map */
  extracts?: MapExtract[];
  transits?: MapTransit[];
  hazards?: MapHazard[];
  switches?: MapSwitch[];
  locks?: MapLock[];
  /** Whether the map is unavailable for display */
  unavailable?: boolean;
  svg?: string | MapSvgConfig;
  tile?: MapTileConfig;
}
export interface TraderLoyaltyLevel {
  id: string;
  level: number;
  requiredPlayerLevel: number;
  requiredReputation: number;
  requiredCommerce: number;
  payRate?: number;
}
export interface Trader {
  id: string;
  name: string;
  normalizedName?: string;
  imageLink?: string;
  levels?: TraderLoyaltyLevel[];
}
/**
 * Player level data with XP thresholds
 * Note: exp values are converted to cumulative totals by the metadata store
 * API returns per-level increments, but we store cumulative values for calculations
 */
export interface PlayerLevel {
  level: number; // Level number (1-79)
  exp: number; // Cumulative XP required to reach this level (transformed from API)
  levelBadgeImageLink: string;
}
export interface SeasonalPerk {
  id: string;
  type: string;
  name: string;
  description: string;
  points: number | null;
  mutuallyExclusiveSeasonalPerkIds?: string[];
  effects: Array<{
    effectId: string;
    itemFilter?: {
      allowedItems: string[];
      excludedItems: string[];
      allowedCategories: string[];
      excludedCategories: string[];
    };
    [key: string]: unknown;
  }>;
}
export interface PrestigeStoryRequirement {
  type: 'storyChapterStatus' | 'storyObjectiveStatus';
  storyChapter: string;
  objective?: string;
  name: string;
  status: string[];
  unresolved?: boolean;
}
// Prestige System Types
export interface PrestigeLevel {
  storyRequirements?: PrestigeStoryRequirement[];
  id: string;
  level: number; // 0-6
  name?: string;
  prestigeLevel?: number;
  imageLink?: string;
  iconLink?: string;
  conditions?: TaskObjective[];
  rewards?: unknown;
  transferSettings?: unknown[];
}
export interface TarkovPrestigeQueryResult {
  prestige: PrestigeLevel[];
}
/** Explicit unlock placement supplied by the overlay, never inferred from objective wording. */
export interface StoryObjectiveUnlock {
  type: 'achievement' | 'barter' | 'map' | 'quest' | 'trader' | 'other';
  id?: string;
  name: string;
  note?: string;
}
export interface StoryObjective {
  id: string;
  /** Producer-declared tutorial baseline, shared by all modes and never persisted on render. */
  completionPolicy?: 'tutorial';
  order: number;
  type: 'main' | 'optional';
  description: string;
  notes?: string | null;
  mutuallyExclusiveWith?: string[];
  /**
   * Client sub-quest the objective belongs to. Overlay releases before v1.93 omit it on curated
   * chapters, so treat it as optional and never key persisted progress on it.
   */
  sourceQuestId?: string;
  /** Raw optional layout parent in the same chapter/subquest; never a completion prerequisite. */
  parentObjectiveId?: string;
  /** `client/ending_list` id of the branch this objective belongs to, when the overlay tags one. */
  endingId?: string;
  possibleLocations?: TaskObjective['possibleLocations'];
  /** Client objective completions required for this marker's visibility. */
  /** Null records malformed gate evidence. Omitted means no declared gate. */
  visibilityConditionIds?: string[] | null;
  unlocks?: StoryObjectiveUnlock[];
}
/**
 * Ending branch a chapter can resolve into, restated by the overlay so the branch set is visible
 * without scanning objectives. `objectiveCount` is 0 when the pinned capture holds no
 * objective-level evidence for the branch, which is not proof that the branch has no objectives.
 */
export interface StoryChapterEnding {
  id: string;
  systemName: string;
  gateQuestId: string;
  objectiveCount: number;
  resolvedInReference: boolean;
}
/**
 * How much of a chapter the overlay's pinned client capture resolved. `partial` means the objective
 * list is a projection of that capture, so a missing objective is not evidence that none exists.
 */
export interface StoryReferenceCoverage {
  referencedSubquests: number;
  resolvedSubquests: number;
  missingObjectiveTexts?: number;
  partial: boolean;
}
export interface StoryRewards {
  description: string;
}
export interface StoryChapter {
  id: string;
  name: string;
  normalizedName: string;
  wikiLink: string;
  order: number;
  autoStart?: boolean;
  chapterRequirements?: Array<{ id: string; name: string }>;
  mapUnlocks?: Array<{ id: string; name: string }>;
  traderUnlocks?: Array<{ id: string; name: string }>;
  questUnlocks?: Array<{ id: string; name: string }>;
  description?: string | null;
  notes?: string | null;
  objectives?: { [objectiveId: string]: StoryObjective };
  rewards?: StoryRewards | null;
  /** Story quest the chapter maps to; source traceability only. */
  chapterQuestId?: string;
  referenceCoverage?: StoryReferenceCoverage;
  endings?: StoryChapterEnding[];
  /**
   * Unordered pairs of sub-quest IDs that cannot both be *completed*. Partial objective progress on
   * both quests stays legal, so these must never be expanded into objective exclusions.
   */
  mutuallyExclusiveQuestPairs?: Array<[string, string]>;
}
export interface MemberProfile {
  displayName: string | null;
  gameEdition?: number;
  gameMode?: import('@/utils/constants').GameMode;
  level: number | null;
  tasksCompleted: number | null;
}
// Query Result Types
export interface TarkovDataQueryResult {
  tasks: Task[];
  maps: TarkovMap[];
  traders: Trader[];
  playerLevels?: PlayerLevel[];
}
export interface TarkovBootstrapQueryResult {
  playerLevels: PlayerLevel[];
}
export interface TarkovTasksCoreQueryResult {
  tasks: Task[];
  maps: TarkovMap[];
  traders: Trader[];
  taskIdAliases?: TaskIdAliases;
}
export interface TarkovMapSpawnsQueryResult {
  maps: Array<Pick<TarkovMap, 'id' | 'name' | 'spawns'>>;
}
export interface TarkovTaskObjectivesQueryResult {
  tasks: Array<Pick<Task, 'id' | 'objectives' | 'failConditions'>>;
}
export interface TarkovTaskRewardsQueryResult {
  tasks: Array<Pick<Task, 'id' | 'startRewards' | 'finishRewards' | 'failureOutcome'>>;
}
export interface TarkovHideoutQueryResult {
  hideoutStations: HideoutStation[];
}
export interface TarkovItemsQueryResult {
  items: TarkovItem[];
}
// Needed Items Types
export interface NeededItemBase {
  id: string;
  item: TarkovItem;
  count: number;
  foundInRaid?: boolean;
}
export interface NeededItemTaskObjective extends NeededItemBase {
  needType: 'taskObjective';
  taskId: string;
  teamId?: string | null;
  type?: string;
  markerItem?: TarkovItem;
  /**
   * All items accepted for an "any of these" objective (e.g. "hand over any
   * found-in-raid medicine item"). Present only when the objective accepts more
   * than one item. The primary `item` remains the canonical item used for
   * grouping, keying, and progress; `acceptedItems` is display-only metadata so
   * the UI can show that alternatives are allowed.
   */
  acceptedItems?: TarkovItem[];
  /**
   * Objective this need was derived from, when `id` is synthetic rather than a
   * real objective id (e.g. one need per `containsAll` weapon-build mod). Set
   * only on derived needs; use it for lookups keyed by real objective ids, such
   * as `objectiveCompletions`, while `id` stays the progress key.
   */
  sourceObjectiveId?: string;
  /**
   * Set by Needed Items when the user hid the task but a teammate still needs
   * the objective: the card shows only teammates' needs and adds nothing to
   * the user's own counts or Smart Fill targets.
   */
  hiddenForSelf?: boolean;
}
export interface NeededItemHideoutModule extends NeededItemBase {
  needType: 'hideoutModule';
  hideoutModule: HideoutModule;
}
export type GroupedItemInfo = Pick<
  TarkovItem,
  'id' | 'iconLink' | 'image512pxLink' | 'wikiLink' | 'link' | 'backgroundColor'
> & {
  /** Item display name (required - items without names are filtered out during grouping) */
  name: string;
};
/**
 * Grouped needed item aggregating all requirements for a single item
 * across tasks and hideout modules.
 *
 * Counter field naming conventions:
 * - "Fir" = "Found in Raid" - items that must be found in raid for the requirement
 * - "Current" = player's current progress toward that specific requirement category
 */
export interface GroupedNeededItem {
  item: GroupedItemInfo;
  /** Total count of this item required for tasks with Found in Raid requirement */
  taskFir: number;
  /** Player's current progress toward task FIR requirements */
  taskFirCurrent: number;
  /** Total count of this item required for tasks without FIR requirement */
  taskNonFir: number;
  /** Player's current progress toward task non-FIR requirements */
  taskNonFirCurrent: number;
  /** Total count of this item required for hideout modules with FIR requirement */
  hideoutFir: number;
  /** Player's current progress toward hideout FIR requirements */
  hideoutFirCurrent: number;
  /** Total count of this item required for hideout modules without FIR requirement */
  hideoutNonFir: number;
  /** Player's current progress toward hideout non-FIR requirements */
  hideoutNonFirCurrent: number;
  /** Grand total of this item required (sum of taskFir + taskNonFir + hideoutFir + hideoutNonFir) */
  readonly total: number;
  /** Aggregate current progress (sum of all *Current fields) */
  readonly currentCount: number;
}
// Lookup Types
export interface ObjectiveMapInfo {
  objectiveID: string;
  mapID: string;
  x?: number;
  y?: number;
}
export interface ObjectiveGPSInfo {
  objectiveID: string;
  x?: number;
  y?: number;
}
export interface StaticMapData {
  [key: string]: {
    /** Whether the map is unavailable for display (e.g., unreleased maps) */
    unavailable?: boolean;
    svg?: MapSvgConfig;
    tile?: MapTileConfig;
    extractsAdd?: MapExtract[];
  };
}
// Store Types
export interface SystemState extends StateTree {
  user_id?: string | null;
  team?: string | null;
  // Keep raw team_id from Supabase for backwards/compat and reactivity
  team_id?: string | null;
  // Game-mode-specific team IDs
  pvp_team_id?: string | null;
  pve_team_id?: string | null;
  seasonal_team_id?: string | null;
  // Admin status
  is_admin?: boolean;
}
export interface SystemGetters extends _GettersTree<SystemState> {
  userTeam: (state: SystemState) => string | null;
  isAdmin: (state: SystemState) => boolean;
}
export interface TeamState extends StateTree {
  id?: string | null;
  owner?: string | null;
  joinCode?: string | null;
  ownerOnlyExpiresAt?: string | null;
  members?: string[];
  /** The team `members` was read for. It trails the selected team until its roster is read. */
  membersTeamId?: string | null;
  memberProfiles?: Record<string, MemberProfile>;
}
export interface TeamGetters extends _GettersTree<TeamState> {
  teamOwner: (state: TeamState) => string | null;
  isOwner: (state: TeamState) => boolean;
  inviteCode: (state: TeamState) => string | null;
  teamMembers: (state: TeamState) => string[];
  teammates: (state: TeamState) => string[];
}
