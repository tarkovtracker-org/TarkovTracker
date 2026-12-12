import { useToastI18n } from '@/composables/useToastI18n';
import { actions, type UserProgressData, type UserState } from '@/stores/progressState';
import { coerceGameMode } from '@/stores/tarkov/progressMerge';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { SPECIAL_STATIONS } from '@/utils/constants';
import { logger } from '@/utils/logger';
import {
  buildSkillKeyAliases,
  collapseSkillOffsets,
  getCanonicalSkillKey,
  resolveSkillKey,
} from '@/utils/skillHelpers';
import { compareRequirement, MAX_TRADER_LEVEL } from '@/utils/taskRequirements';
import type { GameEdition, HideoutStation, Task } from '@/types/tarkov';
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
  traders: Record<string, { level?: number }>;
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
const loyaltyLevels = Array.from({ length: MAX_TRADER_LEVEL }, (_, index) => index + 1);
const checkTraderReqsMet = (module: HideoutModuleMeta, options: HideoutCheckOptions): boolean => {
  if (!options.requireTraderLoyalty) return true;
  return (
    module.traderRequirements?.every((req) => {
      if (!req?.trader?.id || typeof req?.value !== 'number') return true;
      const playerTraderLevel = options.traders?.[req.trader.id]?.level ?? 1;
      // Building is permanent when loyalty increases past an upper-bound requirement.
      const compareMethod = req.compareMethod ?? '>=';
      return (
        compareRequirement(playerTraderLevel, compareMethod, req.value) ||
        loyaltyLevels.some(
          (level) =>
            level <= playerTraderLevel && compareRequirement(level, compareMethod, req.value)
        )
      );
    }) ?? true
  );
};
const computeNextLevelsAndValidModules = (
  stations: HideoutStation[],
  modulesByStation: Map<string, HideoutModuleMeta[]>,
  baseLevels: Map<string, number>,
  stationLevels: Map<string, number>,
  completedModuleIds: Set<string>,
  options: HideoutCheckOptions
): { nextLevels: Map<string, number>; nextValidModules: Set<string> } => {
  const nextLevels = new Map(baseLevels);
  const nextValidModules = new Set<string>();
  for (const station of stations) {
    const baseLevel = baseLevels.get(station.id) ?? 0;
    let currentLevel = baseLevel;
    const stationModules = modulesByStation.get(station.id) ?? [];
    for (const module of stationModules) {
      if (module.level <= baseLevel) {
        if (completedModuleIds.has(module.id)) {
          nextValidModules.add(module.id);
        }
        continue;
      }
      if (!completedModuleIds.has(module.id)) break;
      const stationReqsMet = checkStationReqsMet(module, stationLevels, options);
      const skillReqsMet = checkSkillReqsMet(module, options);
      const traderReqsMet = checkTraderReqsMet(module, options);
      if (stationReqsMet && skillReqsMet && traderReqsMet) {
        currentLevel = module.level;
        nextValidModules.add(module.id);
      } else {
        break;
      }
    }
    nextLevels.set(station.id, currentLevel);
  }
  return { nextLevels, nextValidModules };
};
const resolveValidHideoutModules = (
  modules: HideoutModuleMeta[],
  stations: HideoutStation[],
  completedModuleIds: Set<string>,
  edition: GameEdition | undefined,
  options: HideoutCheckOptions
): { validModules: Set<string>; stationLevels: Map<string, number> } => {
  const modulesByStation = new Map<string, HideoutModuleMeta[]>();
  for (const module of modules) {
    const list = modulesByStation.get(module.stationId) ?? [];
    list.push(module);
    modulesByStation.set(module.stationId, list);
  }
  for (const list of modulesByStation.values()) {
    list.sort((a, b) => a.level - b.level);
  }
  const baseLevels = new Map<string, number>();
  for (const station of stations) {
    baseLevels.set(station.id, getStationBaseLevel(station, edition));
  }
  let stationLevels = new Map(baseLevels);
  let validModules = new Set<string>();
  const maxIterations = Math.max(5, modules.length * 2);
  let iterations = 0;
  for (; iterations < maxIterations; iterations++) {
    const { nextLevels, nextValidModules } = computeNextLevelsAndValidModules(
      stations,
      modulesByStation,
      baseLevels,
      stationLevels,
      completedModuleIds,
      options
    );
    const levelsStable =
      stationLevels.size === nextLevels.size &&
      Array.from(stationLevels.entries()).every(
        ([stationId, level]) => nextLevels.get(stationId) === level
      );
    const modulesStable =
      validModules.size === nextValidModules.size &&
      Array.from(validModules).every((moduleId) => nextValidModules.has(moduleId));
    stationLevels = nextLevels;
    validModules = nextValidModules;
    if (levelsStable && modulesStable) break;
  }
  if (iterations >= maxIterations) {
    logger.warn('[TarkovStore] Hideout validation hit iteration cap.', {
      iterations,
      maxIterations,
      validModulesCount: validModules.size,
      stationLevels: Object.fromEntries(stationLevels.entries()),
    });
  }
  return { validModules, stationLevels };
};
const computeTotalSkills = (
  currentData: UserProgressData,
  tasks: Task[],
  skillKeyAliases: ReadonlyMap<string, string>
): Record<string, number> => {
  const result: Record<string, number> = {};
  const completions = currentData.taskCompletions ?? {};
  for (const task of tasks) {
    if (!completions[task.id]?.complete || completions[task.id]?.failed) continue;
    const skillRewards = task.finishRewards?.skillLevelReward ?? [];
    for (const reward of skillRewards) {
      const skillKey = getCanonicalSkillKey(reward?.name, reward?.skill?.id);
      if (!skillKey) continue;
      result[skillKey] = (result[skillKey] ?? 0) + (reward.level ?? 0);
    }
  }
  const offsets = currentData.skillOffsets ?? {};
  const collapsedOffsets = collapseSkillOffsets(offsets, (skillName) =>
    resolveSkillKey(skillName, skillKeyAliases)
  );
  collapsedOffsets.forEach((entry, skillKey) => {
    result[skillKey] = (result[skillKey] ?? 0) + entry.offset;
  });
  return result;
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
        ...(nextTraders[traderId] ?? { reputation: 0 }),
        level,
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
  const progress = store[coerceGameMode(store.currentGameMode)];
  const currentData = planned ? withPlannedProgress(progress, planned) : progress;
  const completedModuleIds = collectCompletedModuleIds(currentData);
  planned?.moduleIds.forEach((id) => completedModuleIds.add(id));
  if (!completedModuleIds.size) return null;
  const modules = buildHideoutModuleMeta(stations);
  if (!modules.length) return null;
  return { completedModuleIds, currentData, metadataStore, modules, options, stations };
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
const buildCheckOptions = (context: HideoutEnforcementContext): HideoutCheckOptions => {
  const { currentData, metadataStore, options } = context;
  const skillKeyAliases = buildSkillKeyAliases(metadataStore.tasks);
  return {
    ...options,
    skills: computeTotalSkills(currentData, metadataStore.tasks, skillKeyAliases),
    skillKeyAliases,
    traders: currentData.traders ?? {},
  };
};
const resolveValidationResult = (context: HideoutEnforcementContext, gameEdition: number) => {
  const { completedModuleIds, metadataStore, modules, stations } = context;
  const edition = metadataStore.editions.find((entry) => entry.value === gameEdition);
  const checkOptions = buildCheckOptions(context);
  const { validModules, stationLevels } = resolveValidHideoutModules(
    modules,
    stations,
    completedModuleIds,
    edition,
    checkOptions
  );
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
        .filter((req) => {
          if (!req?.trader?.id || typeof req?.value !== 'number') return false;
          const playerTraderLevel = options.traders?.[req.trader.id]?.level ?? 1;
          const compareMethod = req.compareMethod ?? '>=';
          return !(
            compareRequirement(playerTraderLevel, compareMethod, req.value) ||
            loyaltyLevels.some(
              (level) =>
                level <= playerTraderLevel && compareRequirement(level, compareMethod, req.value)
            )
          );
        })
        .map((req) => ({
          traderId: req.trader.id,
          traderName: tradersById.get(req.trader.id) ?? req.trader.name ?? req.trader.id,
          requiredLevel: req.value,
          currentLevel: options.traders?.[req.trader.id]?.level ?? 1,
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
  return context ? resolveValidationResult(context, store.gameEdition).removedModules.size : 0;
}
export const enforceHideoutPrereqs = (store: TarkovStoreInstance): string[] => {
  const context = buildHideoutEnforcementContext(store);
  if (!context) return [];
  const { removedModules } = resolveValidationResult(context, store.gameEdition);
  if (!removedModules.size) return [];
  resetHideoutPartItems(store, uncompleteModules(store, removedModules, context.modules));
  return Array.from(removedModules);
};
