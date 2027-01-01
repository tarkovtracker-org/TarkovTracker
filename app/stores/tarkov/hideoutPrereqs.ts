import { useToastI18n } from '@/composables/useToastI18n';
import { actions, type UserState } from '@/stores/progressState';
import { coerceGameMode } from '@/stores/tarkov/progressMerge';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { SPECIAL_STATIONS } from '@/utils/constants';
import {
  hasTraderRequirement,
  meetsTraderRequirement,
  traderRequirementValue,
} from '@/utils/hideoutTraderRequirements';
import { logger } from '@/utils/logger';
import {
  buildSkillKeyAliases,
  collapseSkillOffsets,
  getCanonicalSkillKey,
  resolveSkillKey,
} from '@/utils/skillHelpers';
import {
  effectiveTraderStanding,
  traderCatalogForMode,
  usesAutomaticTraderLoyalty,
} from '@/utils/traderProgress';
import type { UserProgressData } from '@/types/progress';
import type {
  GameEdition,
  HideoutStation,
  SkillLevelReward,
  Task,
  TraderRequirement,
} from '@/types/tarkov';
type TarkovStoreInstance = UserState & {
  $state: UserState;
  $patch(partialOrMutator: Partial<UserState> | ((state: UserState) => void)): void;
};
type HideoutModuleMeta = {
  id: string;
  stationId: string;
  level: number;
  stationLevelRequirements: HideoutStation['levels'][number]['stationLevelRequirements'];
  skillRequirements: HideoutStation['levels'][number]['skillRequirements'];
  traderRequirements: HideoutStation['levels'][number]['traderRequirements'];
  itemRequirementIds: string[];
};
const buildHideoutModuleMeta = (stations: HideoutStation[]): HideoutModuleMeta[] => {
  const modules: HideoutModuleMeta[] = [];
  for (const station of stations) {
    for (const level of station.levels ?? []) {
      modules.push({
        id: level.id,
        stationId: station.id,
        level: level.level ?? 0,
        stationLevelRequirements: level.stationLevelRequirements ?? [],
        skillRequirements: level.skillRequirements ?? [],
        traderRequirements: level.traderRequirements ?? [],
        itemRequirementIds: level.itemRequirements?.map((req) => req.id) ?? [],
      });
    }
  }
  return modules;
};
const getStationBaseLevel = (station: HideoutStation, edition: GameEdition | undefined) => {
  const maxLevel = station.levels?.length ?? 0;
  if (station.normalizedName === SPECIAL_STATIONS.STASH) {
    return Math.min(edition?.defaultStashLevel ?? 0, maxLevel);
  }
  if (station.normalizedName === SPECIAL_STATIONS.CULTIST_CIRCLE) {
    return Math.min(edition?.defaultCultistCircleLevel ?? 0, maxLevel);
  }
  return 0;
};
type HideoutCheckOptions = {
  requireStationLevels: boolean;
  requireSkillLevels: boolean;
  requireTraderLoyalty: boolean;
  skills: Record<string, number>;
  skillKeyAliases: ReadonlyMap<string, string>;
  traders: UserProgressData['traders'];
  savedTraders: UserProgressData['traders'];
  preserveUnresolvedTraderStanding: boolean;
};
const checkStationReqsMet = (
  module: HideoutModuleMeta,
  stationLevels: Map<string, number>,
  options: HideoutCheckOptions
): boolean => {
  if (!options.requireStationLevels) return true;
  return (
    module.stationLevelRequirements?.every((req) => {
      const requiredLevel = stationLevels.get(req.station.id) ?? 0;
      return requiredLevel >= req.level;
    }) ?? true
  );
};
const checkSkillReqsMet = (module: HideoutModuleMeta, options: HideoutCheckOptions): boolean => {
  if (!options.requireSkillLevels) return true;
  return (
    module.skillRequirements?.every((req) => {
      if (!req?.name || typeof req?.level !== 'number') return true;
      const canonicalKey = getCanonicalSkillKey(req.name, req.skill?.id) ?? req.name;
      const skillKey = resolveSkillKey(canonicalKey, options.skillKeyAliases);
      const playerSkillLevel = options.skills?.[skillKey] ?? 0;
      return playerSkillLevel >= req.level;
    }) ?? true
  );
};
const isUnresolvedStanding = (
  requirement: TraderRequirement,
  saved: UserProgressData['traders'][string] | undefined
) =>
  requirement.requirementType === 'reputation' ||
  usesAutomaticTraderLoyalty(saved) ||
  saved?.resumeOnEligibility === true;
const canRetainTraderRequirement = (
  requirement: TraderRequirement,
  options: HideoutCheckOptions
): boolean => {
  if (!hasTraderRequirement(requirement)) return true;
  const traderId = requirement.trader.id;
  // Never revoke saved upgrades based on a fallback while trader or edition data is missing.
  if (
    options.preserveUnresolvedTraderStanding &&
    isUnresolvedStanding(requirement, options.savedTraders[traderId])
  )
    return true;
  return meetsTraderRequirement(requirement, options.traders[traderId], true);
};
const checkTraderReqsMet = (module: HideoutModuleMeta, options: HideoutCheckOptions): boolean =>
  !options.requireTraderLoyalty ||
  module.traderRequirements.every((req) => canRetainTraderRequirement(req, options));
type TierValidationContext = {
  baseLevels: Map<string, number>;
  completedModuleIds: Set<string>;
  modulesByStation: Map<string, HideoutModuleMeta[]>;
  options: HideoutCheckOptions;
};
type TierValidationPass = TierValidationContext & { stationLevels: Map<string, number> };
type TierValidationState = { stationLevels: Map<string, number>; validModules: Set<string> };
type TierValidationRules = Pick<TierValidationContext, 'completedModuleIds' | 'options'> & {
  edition: GameEdition | undefined;
};
const isTierBuilt = (module: HideoutModuleMeta, pass: TierValidationPass): boolean =>
  pass.completedModuleIds.has(module.id) &&
  checkStationReqsMet(module, pass.stationLevels, pass.options) &&
  checkSkillReqsMet(module, pass.options) &&
  checkTraderReqsMet(module, pass.options);
// Negated so a tier whose level is not a number counts as an upgrade, as it always has.
const isUpgradeTier = (module: HideoutModuleMeta, baseLevel: number) =>
  !(module.level <= baseLevel);
/**
 * A station's tiers in level order, up to the first tier above the base level that is not
 * built. Tiers at or below the base level never stop the walk.
 */
const walkStationTiers = (
  stationId: string,
  baseLevel: number,
  pass: TierValidationPass
): HideoutModuleMeta[] => {
  const tiers = pass.modulesByStation.get(stationId) ?? [];
  const blockedAt = tiers.findIndex(
    (module) => isUpgradeTier(module, baseLevel) && !isTierBuilt(module, pass)
  );
  return blockedAt === -1 ? tiers : tiers.slice(0, blockedAt);
};
const resolveStationTiers = (stationId: string, pass: TierValidationPass) => {
  const baseLevel = pass.baseLevels.get(stationId) ?? 0;
  const walked = walkStationTiers(stationId, baseLevel, pass);
  const upgrades = walked.filter((module) => isUpgradeTier(module, baseLevel));
  return {
    level: upgrades[upgrades.length - 1]?.level ?? baseLevel,
    validModuleIds: walked
      .filter((module) => pass.completedModuleIds.has(module.id))
      .map((module) => module.id),
  };
};
const computeNextLevelsAndValidModules = (
  stations: HideoutStation[],
  pass: TierValidationPass
): TierValidationState => {
  const stationLevels = new Map(pass.baseLevels);
  const validModules = new Set<string>();
  for (const station of stations) {
    const tiers = resolveStationTiers(station.id, pass);
    stationLevels.set(station.id, tiers.level);
    tiers.validModuleIds.forEach((moduleId) => validModules.add(moduleId));
  }
  return { stationLevels, validModules };
};
const groupModulesByStation = (modules: HideoutModuleMeta[]): Map<string, HideoutModuleMeta[]> => {
  const modulesByStation = new Map<string, HideoutModuleMeta[]>();
  for (const module of modules) {
    const list = modulesByStation.get(module.stationId) ?? [];
    list.push(module);
    modulesByStation.set(module.stationId, list);
  }
  for (const list of modulesByStation.values()) list.sort((a, b) => a.level - b.level);
  return modulesByStation;
};
const isStableValidation = (current: TierValidationState, next: TierValidationState): boolean =>
  current.stationLevels.size === next.stationLevels.size &&
  Array.from(current.stationLevels.entries()).every(
    ([stationId, level]) => next.stationLevels.get(stationId) === level
  ) &&
  current.validModules.size === next.validModules.size &&
  Array.from(current.validModules).every((moduleId) => next.validModules.has(moduleId));
/** Station levels feed other stations' requirements, so passes repeat until nothing changes. */
const resolveValidHideoutModules = (
  modules: HideoutModuleMeta[],
  stations: HideoutStation[],
  rules: TierValidationRules
): TierValidationState => {
  const modulesByStation = groupModulesByStation(modules);
  const baseLevels = new Map<string, number>(
    stations.map((station) => [station.id, getStationBaseLevel(station, rules.edition)])
  );
  const context: TierValidationContext = {
    baseLevels,
    completedModuleIds: rules.completedModuleIds,
    modulesByStation,
    options: rules.options,
  };
  let state: TierValidationState = {
    stationLevels: new Map(baseLevels),
    validModules: new Set<string>(),
  };
  const maxIterations = Math.max(5, modules.length * 2);
  for (let iteration = 0; iteration < maxIterations; iteration++) {
    const next = computeNextLevelsAndValidModules(stations, {
      ...context,
      stationLevels: state.stationLevels,
    });
    const stable = isStableValidation(state, next);
    state = next;
    if (stable) return state;
  }
  logger.warn('[TarkovStore] Hideout validation hit iteration cap.', {
    iterations: maxIterations,
    maxIterations,
    validModulesCount: state.validModules.size,
    stationLevels: Object.fromEntries(state.stationLevels.entries()),
  });
  return state;
};
type SkillLevelEntry = readonly [skillKey: string, level: number];
/** Only successful quests (complete and not failed) grant their skill rewards. */
const grantsSkillRewards = (completion: UserProgressData['taskCompletions'][string] | undefined) =>
  Boolean(completion?.complete && !completion.failed);
const rewardSkillKey = (reward: SkillLevelReward | undefined): string | null =>
  getCanonicalSkillKey(reward?.name, reward?.skill?.id);
const rewardSkillLevels = (task: Task): SkillLevelEntry[] =>
  (task.finishRewards?.skillLevelReward ?? []).flatMap((reward) => {
    const skillKey = rewardSkillKey(reward);
    return skillKey ? [[skillKey, reward.level ?? 0] as const] : [];
  });
const sumSkillLevels = (entries: SkillLevelEntry[]): Record<string, number> => {
  const totals: Record<string, number> = {};
  for (const [skillKey, level] of entries) totals[skillKey] = (totals[skillKey] ?? 0) + level;
  return totals;
};
const computeTotalSkills = (
  currentData: UserProgressData,
  tasks: Task[],
  skillKeyAliases: ReadonlyMap<string, string>
): Record<string, number> => {
  const completions = currentData.taskCompletions ?? {};
  const rewards = tasks
    .filter((task) => grantsSkillRewards(completions[task.id]))
    .flatMap((task) => rewardSkillLevels(task));
  const offsets = collapseSkillOffsets(currentData.skillOffsets ?? {}, (skillName) =>
    resolveSkillKey(skillName, skillKeyAliases)
  );
  return sumSkillLevels([
    ...rewards,
    ...Array.from(offsets, ([skillKey, entry]) => [skillKey, entry.offset] as const),
  ]);
};
const collectCompletedModuleIds = (currentData: UserProgressData): Set<string> =>
  new Set(
    Object.entries(currentData.hideoutModules ?? {})
      .filter(([, state]) => state?.complete)
      .map(([moduleId]) => moduleId)
  );
const collectRemovedModules = (
  completedModuleIds: Set<string>,
  validModules: Set<string>
): Set<string> =>
  new Set([...completedModuleIds].filter((moduleId) => !validModules.has(moduleId)));
const collectModuleItemIds = (
  removedModules: Set<string>,
  modules: HideoutModuleMeta[]
): Set<string> => {
  const modulesById = new Map(modules.map((module) => [module.id, module]));
  return new Set(
    [...removedModules].flatMap((moduleId) => modulesById.get(moduleId)?.itemRequirementIds ?? [])
  );
};
const uncompleteModules = (
  store: TarkovStoreInstance,
  removedModules: Set<string>,
  modules: HideoutModuleMeta[]
): Set<string> => {
  for (const moduleId of removedModules) actions.setHideoutModuleUncomplete.call(store, moduleId);
  return collectModuleItemIds(removedModules, modules);
};
const resetHideoutPartItems = (store: TarkovStoreInstance, itemIds: Set<string>) => {
  if (!itemIds.size) return;
  store.$patch((state) => {
    const currentData = state[coerceGameMode(state.currentGameMode)];
    const hideoutParts =
      currentData.hideoutParts && typeof currentData.hideoutParts === 'object'
        ? currentData.hideoutParts
        : {};
    currentData.hideoutParts = hideoutParts;
    for (const itemId of itemIds) {
      const existing = hideoutParts[itemId];
      hideoutParts[itemId] = {
        ...(existing && typeof existing === 'object' ? existing : {}),
        complete: false,
      };
    }
  });
};
type HideoutEnforcementContext = {
  completedModuleIds: Set<string>;
  currentData: UserProgressData;
  metadataStore: ReturnType<typeof useMetadataStore>;
  mode: UserState['currentGameMode'];
  modules: HideoutModuleMeta[];
  options: Pick<
    HideoutCheckOptions,
    'requireSkillLevels' | 'requireStationLevels' | 'requireTraderLoyalty'
  >;
  stations: HideoutStation[];
};
const getHideoutRequirementOptions = (): HideoutEnforcementContext['options'] | null => {
  const preferences = usePreferencesStore();
  const options = {
    requireSkillLevels: preferences.getHideoutRequireSkillLevels,
    requireStationLevels: preferences.getHideoutRequireStationLevels,
    requireTraderLoyalty: preferences.getHideoutRequireTraderLoyalty,
  };
  return Object.values(options).some(Boolean) ? options : null;
};
type PlannedHideoutProgress = {
  moduleIds: readonly string[];
  questIds: readonly string[];
  traderLevels?: Readonly<Record<string, number>>;
};
export type BlockedHideoutTierDetail = {
  moduleId: string;
  stationId: string;
  stationName: string;
  level: number;
  missingStations: Array<{
    stationId: string;
    stationName: string;
    requiredLevel: number;
    currentLevel: number;
  }>;
  missingTraders: Array<{
    traderId: string;
    traderName: string;
    requirementType?: 'reputation';
    compareMethod?: TraderRequirement['compareMethod'];
    requiredLevel: number;
    currentLevel: number;
  }>;
  missingSkills: Array<{
    skillName: string;
    requiredLevel: number;
    currentLevel: number;
  }>;
};
const withPlannedProgress = (
  progress: UserProgressData,
  planned: PlannedHideoutProgress
): UserProgressData => {
  const nextTraders = { ...(progress.traders ?? {}) };
  if (planned.traderLevels) {
    for (const [traderId, level] of Object.entries(planned.traderLevels)) {
      nextTraders[traderId] = {
        ...(nextTraders[traderId] ?? {
          reputation: 0,
          reputationCheckpoint: { completedTaskIds: [], timestamp: 0 },
        }),
        level,
        automaticLoyalty: false,
        resumeOnEligibility: undefined,
      };
    }
  }
  return {
    ...progress,
    taskCompletions: {
      ...progress.taskCompletions,
      ...Object.fromEntries(planned.questIds.map((id) => [id, { complete: true, failed: false }])),
    },
    traders: nextTraders,
  };
};
const buildProgressEnforcementContext = (
  store: TarkovStoreInstance,
  metadataStore: ReturnType<typeof useMetadataStore>,
  stations: HideoutStation[],
  options: HideoutEnforcementContext['options'],
  planned?: PlannedHideoutProgress
): HideoutEnforcementContext | null => {
  const mode = coerceGameMode(store.currentGameMode);
  const progress = store[mode];
  const currentData = planned ? withPlannedProgress(progress, planned) : progress;
  const completedModuleIds = collectCompletedModuleIds(currentData);
  planned?.moduleIds.forEach((id) => completedModuleIds.add(id));
  if (!completedModuleIds.size) return null;
  const modules = buildHideoutModuleMeta(stations);
  if (!modules.length) return null;
  return { completedModuleIds, currentData, metadataStore, mode, modules, options, stations };
};
const buildHideoutEnforcementContext = (
  store: TarkovStoreInstance,
  planned?: PlannedHideoutProgress
): HideoutEnforcementContext | null => {
  const metadataStore = useMetadataStore();
  const stations = metadataStore.hideoutStations;
  if (!stations.length) return null;
  const options = getHideoutRequirementOptions();
  if (!options) return null;
  return buildProgressEnforcementContext(store, metadataStore, stations, options, planned);
};
export const notifyHideoutPrereqEnforcement = (removedCount: number) => {
  if (!removedCount || !import.meta.client) return;
  try {
    const toastI18n = useToastI18n();
    toastI18n.showHideoutUpdated(removedCount);
  } catch (error) {
    logger.warn('[TarkovStore] Could not show hideout enforcement toast:', error);
  }
};
const buildCheckOptions = (
  context: HideoutEnforcementContext,
  edition: GameEdition | undefined,
  preserveUnresolved: boolean
): HideoutCheckOptions => {
  const { currentData, metadataStore, mode, options } = context;
  const traderCatalog = traderCatalogForMode(metadataStore, mode);
  const skillKeyAliases = buildSkillKeyAliases(metadataStore.tasks);
  return {
    ...options,
    skills: computeTotalSkills(currentData, metadataStore.tasks, skillKeyAliases),
    skillKeyAliases,
    traders: options.requireTraderLoyalty
      ? effectiveTraderStanding(currentData, traderCatalog, edition)
      : {},
    savedTraders: currentData.traders,
    preserveUnresolvedTraderStanding: preserveUnresolved && !(traderCatalog && edition),
  };
};
const resolveValidationResult = (
  context: HideoutEnforcementContext,
  gameEdition: number,
  preserveUnresolved = false
) => {
  const { completedModuleIds, metadataStore, modules, stations } = context;
  const edition = metadataStore.editions.find((entry) => entry.value === gameEdition);
  const checkOptions = buildCheckOptions(context, edition, preserveUnresolved);
  const { validModules, stationLevels } = resolveValidHideoutModules(modules, stations, {
    completedModuleIds,
    edition,
    options: checkOptions,
  });
  return {
    checkOptions,
    removedModules: collectRemovedModules(completedModuleIds, validModules),
    stationLevels,
  };
};
const describeBlockedModule = (
  module: HideoutModuleMeta,
  stationName: string,
  stationsById: ReadonlyMap<string, HideoutStation>,
  tradersById: ReadonlyMap<string, string>,
  stationLevels: ReadonlyMap<string, number>,
  options: HideoutCheckOptions
): BlockedHideoutTierDetail => {
  const missingStations = options.requireStationLevels
    ? (module.stationLevelRequirements ?? [])
        .filter((req) => (stationLevels.get(req.station.id) ?? 0) < req.level)
        .map((req) => ({
          stationId: req.station.id,
          stationName: stationsById.get(req.station.id)?.name ?? req.station.name ?? req.station.id,
          requiredLevel: req.level,
          currentLevel: stationLevels.get(req.station.id) ?? 0,
        }))
    : [];
  const missingTraders = options.requireTraderLoyalty
    ? (module.traderRequirements ?? [])
        .filter((req) => !canRetainTraderRequirement(req, options))
        .map((req) => ({
          traderId: req.trader.id,
          traderName: tradersById.get(req.trader.id) ?? req.trader.name ?? req.trader.id,
          requiredLevel: req.value,
          currentLevel: traderRequirementValue(req, options.traders[req.trader.id]),
          ...(req.requirementType === 'reputation' && {
            requirementType: req.requirementType,
            compareMethod: req.compareMethod,
          }),
        }))
    : [];
  const missingSkills = options.requireSkillLevels
    ? (module.skillRequirements ?? [])
        .filter((req) => {
          if (!req?.name || typeof req?.level !== 'number') return false;
          const canonicalKey = getCanonicalSkillKey(req.name, req.skill?.id) ?? req.name;
          const skillKey = resolveSkillKey(canonicalKey, options.skillKeyAliases);
          return (options.skills?.[skillKey] ?? 0) < req.level;
        })
        .map((req) => {
          const canonicalKey = getCanonicalSkillKey(req.name, req.skill?.id) ?? req.name;
          const skillKey = resolveSkillKey(canonicalKey, options.skillKeyAliases);
          return {
            skillName: req.skill?.name ?? req.name,
            requiredLevel: req.level,
            currentLevel: options.skills?.[skillKey] ?? 0,
          };
        })
    : [];
  return {
    moduleId: module.id,
    stationId: module.stationId,
    stationName,
    level: module.level,
    missingStations,
    missingTraders,
    missingSkills,
  };
};
/** Checks setup candidates and returns structured unmet prerequisites for blocked tiers. */
export function describeBlockedHideoutTiers(
  store: TarkovStoreInstance,
  planned: PlannedHideoutProgress
): BlockedHideoutTierDetail[] {
  if (!planned.moduleIds.length) return [];
  const context = buildHideoutEnforcementContext(store, planned);
  if (!context) return [];
  const { checkOptions, removedModules, stationLevels } = resolveValidationResult(
    context,
    store.gameEdition
  );
  if (!removedModules.size) return [];
  const stationsById = new Map(context.stations.map((station) => [station.id, station]));
  const modulesById = new Map(context.modules.map((module) => [module.id, module]));
  const tradersById = new Map(
    (context.metadataStore.traders ?? []).map((trader) => [trader.id, trader.name])
  );
  return planned.moduleIds
    .filter((id) => removedModules.has(id))
    .map((id) => modulesById.get(id))
    .filter((module): module is HideoutModuleMeta => Boolean(module))
    .map((module) =>
      describeBlockedModule(
        module,
        stationsById.get(module.stationId)?.name ?? module.stationId,
        stationsById,
        tradersById,
        stationLevels,
        checkOptions
      )
    );
}
/** Checks setup candidates with the same rules used by persisted hideout progress. */
export function previewBlockedHideoutTiers(
  store: TarkovStoreInstance,
  planned: PlannedHideoutProgress
): string[] {
  return describeBlockedHideoutTiers(store, planned).map((detail) => detail.moduleId);
}
export function previewTraderLevel(store: TarkovStoreInstance, traderId: string, level: number) {
  const context = buildHideoutEnforcementContext(store, {
    moduleIds: [],
    questIds: [],
    traderLevels: { [traderId]: level },
  });
  return context
    ? resolveValidationResult(context, store.gameEdition, true).removedModules.size
    : 0;
}
export const enforceHideoutPrereqs = (store: TarkovStoreInstance): string[] => {
  const context = buildHideoutEnforcementContext(store);
  if (!context) return [];
  const { removedModules } = resolveValidationResult(context, store.gameEdition, true);
  if (!removedModules.size) return [];
  resetHideoutPartItems(store, uncompleteModules(store, removedModules, context.modules));
  return Array.from(removedModules);
};
