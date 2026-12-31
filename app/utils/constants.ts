// Special hideout stations with edition-based default levels
// Uses normalizedName for language-independent, stable identification
export const SPECIAL_STATIONS = {
  STASH: 'stash',
  CULTIST_CIRCLE: 'cultist-circle',
} as const;
// PMC faction values
export const PMC_FACTIONS = ['USEC', 'BEAR'] as const;
const DEFAULT_PMC_FACTION = 'USEC' as const;
export type PMCFaction = (typeof PMC_FACTIONS)[number]; // "USEC" | "BEAR"
// Helper to normalize and validate PMC faction input
export function normalizePMCFaction(input: string | undefined | null): PMCFaction {
  if (!input) return DEFAULT_PMC_FACTION;
  const upper = input.toUpperCase();
  return PMC_FACTIONS.includes(upper as PMCFaction) ? (upper as PMCFaction) : DEFAULT_PMC_FACTION;
}
// Map internal game modes to API game modes
// Internal modes remain stable even when upstream endpoint slugs change.
export const GAME_MODES = {
  PVP: 'pvp',
  PVE: 'pve',
  SEASONAL: 'seasonal',
} as const;
export type GameMode = (typeof GAME_MODES)[keyof typeof GAME_MODES];
export const GAME_MODE_VALUES = Object.values(GAME_MODES) as GameMode[];
// Between seasons, remove Seasonal here; the modifier planner and Seasonal teams still use GAME_MODES.
export const TRACKING_GAME_MODES: readonly GameMode[] = [
  GAME_MODES.PVP,
  GAME_MODES.PVE,
  GAME_MODES.SEASONAL,
];
export const getTrackingGameMode = (mode: GameMode): GameMode =>
  TRACKING_GAME_MODES.includes(mode) ? mode : GAME_MODES.PVP;
export const API_TOKEN_PREFIXES = {
  [GAME_MODES.PVP]: 'PVP_',
  [GAME_MODES.PVE]: 'PVE_',
  [GAME_MODES.SEASONAL]: 'SZN_',
} as const satisfies Record<GameMode, string>;
export interface SeasonWindow {
  readonly number: number;
  /** Exact UTC launch time; null until it is officially announced. */
  readonly startsAt: string | null;
  /** Exact UTC end time; null until it is officially announced. */
  readonly endsAt: string | null;
}
export const ACTIVE_SEASON: SeasonWindow = {
  number: 2,
  // Servers closed for the 1.4.0.0 update at this instant, so no Season 2 event can precede it.
  startsAt: '2026-12-26T07:00:00.000Z',
  // The in-game season countdown runs out at this instant.
  endsAt: '2027-06-30T09:00:00.000Z',
};
export const ACTIVE_SEASON_NUMBER = ACTIVE_SEASON.number;
export const ACTIVE_SEASON_UI = {
  nameKey: 'game_settings.untar_control',
  name: 'UNTAR Control',
  icon: `/img/game-modes/seasonal.png?v=${ACTIVE_SEASON_NUMBER}`,
  color: 'info',
  active: 'bg-info-800 text-info-50 inset-ring inset-ring-info-400/60 enabled:hover:bg-info-700',
  inactive:
    'text-info-300 light:text-info-800 enabled:hover:bg-info-950/50 light:enabled:hover:bg-info-100',
  accent: 'text-info-200 light:text-info-800',
  highlight:
    'bg-info-900/50 light:bg-info-100 inset-ring inset-ring-info-400/50 enabled:hover:bg-info-800/60 light:enabled:hover:bg-info-200',
  control: 'bg-info-950/90 text-info-100 light:bg-info-50 light:text-info-900',
  emblem:
    'bg-[url(/img/game-modes/untar-control.svg)] bg-size-[auto_140%] bg-position-[right_-1rem_center] bg-no-repeat',
  glow: 'drop-shadow-sm drop-shadow-info-400/60',
  focus: 'focus:ring-info-400',
} as const;
export const GAME_MODE_UI = {
  [GAME_MODES.PVP]: { color: 'pvp', icon: '/img/game-modes/pvp.png' },
  [GAME_MODES.PVE]: { color: 'pve', icon: '/img/game-modes/pve.png' },
  [GAME_MODES.SEASONAL]: ACTIVE_SEASON_UI,
} as const satisfies Record<GameMode, { color: 'pvp' | 'pve' | 'info'; icon: string }>;
export const API_GAME_MODES = {
  [GAME_MODES.PVP]: 'regular',
  [GAME_MODES.PVE]: 'pve',
  [GAME_MODES.SEASONAL]: 'pvp-season',
} as const;
export interface GameModeOption {
  labelKey: string;
  value: GameMode;
  icon: string;
  descriptionKey: string;
}
export const GAME_MODE_OPTIONS: GameModeOption[] = [
  {
    labelKey: 'common.pvp',
    value: GAME_MODES.PVP,
    icon: 'mdi-sword-cross',
    descriptionKey: 'common.pvp_description',
  },
  {
    labelKey: 'common.pve',
    value: GAME_MODES.PVE,
    icon: 'mdi-account-group',
    descriptionKey: 'common.pve_description',
  },
  {
    labelKey: 'common.seasonal_pvp',
    value: GAME_MODES.SEASONAL,
    icon: 'mdi-calendar-star',
    descriptionKey: 'common.seasonal_pvp_description',
  },
];
export const getGameModeLabel = (mode: GameMode): string =>
  GAME_MODE_OPTIONS.find((option) => option.value === mode)?.labelKey ?? 'common.pvp';
export const getGameModeSeasonNumber = (mode: GameMode): number =>
  mode === GAME_MODES.SEASONAL ? ACTIVE_SEASON_NUMBER : 0;
export const isGameMode = (value: unknown): value is GameMode =>
  typeof value === 'string' && GAME_MODE_VALUES.includes(value as GameMode);
export const TASK_STATE = {
  LOCKED: 'LOCKED',
  AVAILABLE: 'AVAILABLE',
  ACTIVE: 'ACTIVE',
  COMPLETE: 'COMPLETE',
  FAILED: 'FAILED',
} as const;
export type TaskState = (typeof TASK_STATE)[keyof typeof TASK_STATE];
// Currency item IDs to exclude from quest item tracking
// These represent in-game currencies that are always obtainable and don't need to be tracked
export const CURRENCY_ITEM_IDS = [
  '5696686a4bdc2da3298b456a', // Dollars (USD)
  '5449016a4bdc2d6f028b456f', // Roubles (RUB)
  '569668774bdc2da2298b4568', // Euros (EUR)
] as const;
export type CurrencyItemId = (typeof CURRENCY_ITEM_IDS)[number];
const CURRENCY_SYMBOLS = {
  '5449016a4bdc2d6f028b456f': '₽',
  '5696686a4bdc2da3298b456a': '$',
  '569668774bdc2da2298b4568': '€',
} as const satisfies Record<CurrencyItemId, string>;
export const isCurrencyItemId = (itemId: string): itemId is CurrencyItemId =>
  CURRENCY_ITEM_IDS.includes(itemId as CurrencyItemId);
export const getCurrencySymbol = (itemId: string): string | null =>
  isCurrencyItemId(itemId) ? CURRENCY_SYMBOLS[itemId] : null;
// API Language Configuration
export const API_SUPPORTED_LANGUAGES = [
  'cs', // Czech
  'de', // German
  'en', // English
  'es', // Spanish
  'fr', // French
  'hu', // Hungarian
  'it', // Italian
  'ja', // Japanese
  'ko', // Korean
  'pl', // Polish
  'pt', // Portuguese
  'ro', // Romanian
  'ru', // Russian
  'sk', // Slovak
  'tr', // Turkish
  'zh', // Chinese
] as const;
// Mapping from frontend locale to API language code
// Used when the API doesn't support the specific locale
export const LOCALE_TO_API_MAPPING: Record<string, string> = {
  uk: 'en', // Ukrainian -> English (Not supported by API)
};
// Mapping from tarkov.dev map names to static data keys (fallback when normalizedName is absent)
export const MAP_NAME_MAPPING: Record<string, string> = {
  'night factory': 'factory',
  'the lab': 'lab',
  'the lab (dark)': 'lab',
  'ground zero 21+': 'groundzero',
  'ground zero tutorial': 'groundzero',
  'the labyrinth': 'labyrinth',
  terminal: 'terminal',
};
// Mapping from tarkov.dev normalizedName to static data keys (locale-independent, preferred)
export const MAP_NORMALIZED_NAME_MAPPING: Record<string, string> = {
  'night-factory': 'factory',
  'the-lab': 'lab',
  'the-lab-dark': 'lab',
  'ground-zero': 'groundzero',
  'ground-zero-21': 'groundzero',
  'ground-zero-tutorial': 'groundzero',
  'the-labyrinth': 'labyrinth',
  'streets-of-tarkov': 'streetsoftarkov',
};
// API Permissions
export const API_PERMISSIONS: Record<string, { title: string; description: string }> = {
  GP: {
    title: 'Get Progression',
    description:
      'Allows access to read your progression information, ' +
      'including your TarkovTracker display name, quest progress, hideout progress. ' +
      "Data access is restricted by the token's game mode.",
  },
  TP: {
    title: 'Get Team Progression',
    description:
      "Allows access to read a virtual copy of your team's progress, " +
      'including display names, quest, and hideout progress. ' +
      "Data access is restricted by the token's game mode.",
  },
  WP: {
    title: 'Write Progression',
    description:
      'Allows access to update your TarkovTracker progress data on your behalf. ' +
      "Updates are restricted by the token's game mode.",
  },
};
// Limits and configuration constants
export const LIMITS = {
  // Maximum characters for display name
  DISPLAY_NAME_MAX_LENGTH: 15,
  // Maximum team members (sync with Supabase edge function)
  TEAM_MAX_MEMBERS: 5,
  // Random name generation default length
  RANDOM_NAME_LENGTH: 6,
  MAX_SKILL_LEVEL: 51,
  // Maximum player level in Tarkov
  GAME_MAX_LEVEL: 79,
} as const;
export const MAX_SKILL_LEVEL = LIMITS.MAX_SKILL_LEVEL;
// Traders that don't have traditional loyalty levels (LL1-4)
// Uses normalizedName for language-independent, stable identification
export const TRADERS_WITHOUT_LOYALTY_LEVELS = [
  'fence',
  'lightkeeper',
  'btr-driver',
  'mr-kerman',
  'taran',
  'voevoda',
  'radio-station',
] as const;
// Traders with non-standard or no reputation tracking (hide rep input entirely)
export const TRADERS_WITHOUT_REPUTATION = [
  'lightkeeper',
  'btr-driver',
  'mr-kerman',
  'taran',
  'voevoda',
  'radio-station',
] as const;
export const TASK_ID_REGISTRY = {
  GETTING_ACQUAINTED: '625d700cc48e6c62a440fab5',
  CUT_DOWN_TO_THE_ROOT: '6a76466e752258ce02073d07',
  PRESERVE_A_VALUABLE_PIECE: '6a885ad91006f9d30a0ed61b',
  A_HELPING_HAND: '6752f6d83038f7df520c83e8',
  EASY_MONEY_PART_1: '66058cb22cee99303f1ba067',
  EASY_MONEY_PART_1_PVP: '66058cb22cee99303f1ba067',
  EASY_MONEY_PART_1_PVE: '6834145ebc1f443d7603c8a7',
  HOT_WHEELS: '673f4e956f1b89c7bc0f56ef',
} as const;
type TraderUnlockTaskConfig = string | Partial<Record<GameMode, string>>;
// Traders that require a specific task to unlock
const TRADER_UNLOCK_TASKS: Record<string, TraderUnlockTaskConfig> = {
  lightkeeper: TASK_ID_REGISTRY.GETTING_ACQUAINTED,
  'btr-driver': TASK_ID_REGISTRY.A_HELPING_HAND,
  ref: {
    [GAME_MODES.PVP]: TASK_ID_REGISTRY.EASY_MONEY_PART_1_PVP,
    [GAME_MODES.PVE]: TASK_ID_REGISTRY.EASY_MONEY_PART_1_PVE,
    [GAME_MODES.SEASONAL]: TASK_ID_REGISTRY.EASY_MONEY_PART_1_PVP,
  },
} as const;
export function resolveTraderUnlockTaskIds(
  traderName: string | undefined,
  gameMode: GameMode
): string[] {
  if (!traderName) return [];
  const config = TRADER_UNLOCK_TASKS[traderName];
  if (!config) return [];
  if (typeof config === 'string') return [config];
  const modeSpecificId = config[gameMode];
  if (modeSpecificId) return [modeSpecificId];
  return Object.values(config).filter((value): value is string => typeof value === 'string');
}
/** Explicit task IDs trusted for trader-unlock recovery in this mode, independent of catalog presence. */
export const configuredTraderUnlockTaskIds = (gameMode: GameMode): string[] =>
  Object.values(TRADER_UNLOCK_TASKS).flatMap((config) => {
    // Recovery never borrows another mode's ID when a mode-specific gate is unconfigured.
    const id = typeof config === 'string' ? config : config[gameMode];
    return id ? [id] : [];
  });
// Trader display order (matches in-game order)
// Uses normalizedName for language-independent, stable identification
export const TRADER_ORDER = [
  'prapor',
  'therapist',
  'fence',
  'skier',
  'peacekeeper',
  'mechanic',
  'ragman',
  'jaeger',
  'lightkeeper',
  'btr-driver',
  'ref',
  'mr-kerman', // Arena trader
  'taran', // Arena trader
  'voevoda', // Arena trader
  'radio-station', // Radio operator
] as const;
export const HOT_WHEELS_TASK_ID = TASK_ID_REGISTRY.HOT_WHEELS;
export const MANUAL_FAIL_TASK_IDS: readonly string[] = [HOT_WHEELS_TASK_ID];
// Skill display order (matches in-game character screen order)
const SKILL_ORDER_ID = [
  'Endurance',
  'Strength',
  'Vitality',
  'Health',
  'StressResistance',
  'Metabolism',
  'Immunity',
  'Perception',
  'Intellect',
  'Attention',
  'Charisma',
  'Pistol',
  'Revolver',
  'SMG',
  'Assault',
  'Shotgun',
  'Sniper',
  'LMG',
  'HMG',
  'Launcher',
  'AttachedLauncher',
  'Throwing',
  'Melee',
  'DMR',
  'AimDrills',
  'TroubleShooting',
  'Surgery',
  'CovertMovement',
  'Search',
  'MagDrills',
  'LightVests',
  'HeavyVests',
  'WeaponTreatment',
  'Crafting',
  'HideoutManagement',
] as const;
type SkillOrderId = (typeof SKILL_ORDER_ID)[number];
// In-game character screen skill groups, in display order. Unknown skills fall into 'other'.
export const SKILL_CATEGORY_ORDER = ['physical', 'mental', 'combat', 'practical', 'other'] as const;
export type SkillCategory = (typeof SKILL_CATEGORY_ORDER)[number];
const SKILL_CATEGORY_BY_ID: Record<SkillOrderId, SkillCategory> = {
  Endurance: 'physical',
  Strength: 'physical',
  Vitality: 'physical',
  Health: 'physical',
  StressResistance: 'physical',
  Metabolism: 'physical',
  Immunity: 'physical',
  Perception: 'mental',
  Intellect: 'mental',
  Attention: 'mental',
  Charisma: 'mental',
  Pistol: 'combat',
  Revolver: 'combat',
  SMG: 'combat',
  Assault: 'combat',
  Shotgun: 'combat',
  Sniper: 'combat',
  LMG: 'combat',
  HMG: 'combat',
  Launcher: 'combat',
  AttachedLauncher: 'combat',
  Throwing: 'combat',
  Melee: 'combat',
  DMR: 'combat',
  AimDrills: 'combat',
  TroubleShooting: 'combat',
  Surgery: 'practical',
  CovertMovement: 'practical',
  Search: 'practical',
  MagDrills: 'practical',
  LightVests: 'practical',
  HeavyVests: 'practical',
  WeaponTreatment: 'practical',
  Crafting: 'practical',
  HideoutManagement: 'practical',
};
export function getSkillCategory(skill: { id?: string; key?: string }): SkillCategory {
  const skillId = skill.id ?? skill.key;
  if (!skillId || !Object.hasOwn(SKILL_CATEGORY_BY_ID, skillId)) return 'other';
  return SKILL_CATEGORY_BY_ID[skillId as SkillOrderId];
}
export const SKILL_SORT_MODES = ['priority', 'ingame'] as const;
export type SkillSortMode = (typeof SKILL_SORT_MODES)[number];
// Sort skills by in-game order
// Skills not in SKILL_ORDER_ID are placed at the end, sorted alphabetically
export function sortSkillsByGameOrder<T extends { name: string; id?: string; key?: string }>(
  skills: T[]
): T[] {
  return [...skills].sort((a, b) => {
    const aId = a.id ?? a.key;
    const bId = b.id ?? b.key;
    const aIndex = aId ? SKILL_ORDER_ID.indexOf(aId as (typeof SKILL_ORDER_ID)[number]) : -1;
    const bIndex = bId ? SKILL_ORDER_ID.indexOf(bId as (typeof SKILL_ORDER_ID)[number]) : -1;
    if (aIndex === -1 && bIndex === -1) return a.name.localeCompare(b.name);
    if (aIndex === -1) return 1;
    if (bIndex === -1) return -1;
    return aIndex - bIndex;
  });
}
// Sort traders by in-game order using normalizedName
// Traders not in TRADER_ORDER are placed at the end, sorted alphabetically
export function sortTradersByGameOrder<T extends { name: string; normalizedName?: string }>(
  traders: T[]
): T[] {
  return [...traders].sort((a, b) => {
    const aIndex = TRADER_ORDER.indexOf(a.normalizedName as (typeof TRADER_ORDER)[number]);
    const bIndex = TRADER_ORDER.indexOf(b.normalizedName as (typeof TRADER_ORDER)[number]);
    // Traders not in the order list go to the end, sorted alphabetically
    if (aIndex === -1 && bIndex === -1) return a.name.localeCompare(b.name);
    if (aIndex === -1) return 1;
    if (bIndex === -1) return -1;
    return aIndex - bIndex;
  });
}
export const TRADER_SORT_MODES = ['default', 'progress', 'level'] as const;
export type TraderSortMode = (typeof TRADER_SORT_MODES)[number];
export const TRADER_SORT_DIRECTIONS = ['asc', 'desc'] as const;
export type TraderSortDirection = (typeof TRADER_SORT_DIRECTIONS)[number];
export function sortTraderStats<
  T extends {
    id: string;
    name: string;
    normalizedName?: string;
    percentage: number;
    completedTasks: number;
  },
>(
  traders: T[],
  mode: TraderSortMode,
  direction: TraderSortDirection,
  getTraderLevel: (traderId: string) => number,
  getTraderReputation: (traderId: string) => number
): T[] {
  if (mode === 'default') {
    return sortTradersByGameOrder(traders);
  }
  const dirMul = direction === 'desc' ? -1 : 1;
  return [...traders].sort((a, b) => {
    let cmp: number;
    if (mode === 'progress') {
      cmp = a.percentage - b.percentage;
      if (cmp === 0) cmp = a.completedTasks - b.completedTasks;
    } else {
      cmp = getTraderLevel(a.id) - getTraderLevel(b.id);
      if (cmp === 0) cmp = getTraderReputation(a.id) - getTraderReputation(b.id);
    }
    if (cmp === 0) {
      const aIdx = TRADER_ORDER.indexOf(a.normalizedName as (typeof TRADER_ORDER)[number]);
      const bIdx = TRADER_ORDER.indexOf(b.normalizedName as (typeof TRADER_ORDER)[number]);
      if (aIdx === -1 && bIdx === -1) return a.name.localeCompare(b.name);
      if (aIdx === -1) return 1;
      if (bIdx === -1) return -1;
      return aIdx - bIdx;
    }
    return cmp * dirMul;
  });
}
// Map display order (matches typical task progression)
// Uses static map keys from maps.json for stable identification
const MAP_ORDER = [
  'groundzero', // Starting map
  'customs', // Early game, lots of early quests
  'woods', // Early-mid game
  'factory', // Early tasks but optional
  'shoreline', // Mid-game health resort quests
  'interchange', // Mid-game mall quests
  'reserve', // Mid-game military base
  'lighthouse', // Mid-late game
  'streetsoftarkov', // Late game
  'lab', // End game, requires access card
  'labyrinth', // Very end game
  'terminal', // Newest/end game content
] as const;
// Sort maps by task progression order
// Maps not in MAP_ORDER are placed at the end, sorted alphabetically
export function sortMapsByGameOrder<T extends { id: string; name: string }>(
  maps: T[],
  mapKeyLookup: (map: T) => string
): T[] {
  return [...maps].sort((a, b) => {
    const aKey = mapKeyLookup(a);
    const bKey = mapKeyLookup(b);
    const aIndex = MAP_ORDER.indexOf(aKey as (typeof MAP_ORDER)[number]);
    const bIndex = MAP_ORDER.indexOf(bKey as (typeof MAP_ORDER)[number]);
    // Maps not in the order list go to the end, sorted alphabetically
    if (aIndex === -1 && bIndex === -1) return a.name.localeCompare(b.name);
    if (aIndex === -1) return 1;
    if (bIndex === -1) return -1;
    return aIndex - bIndex;
  });
}
