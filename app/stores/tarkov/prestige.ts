import { defaultState, type UserProgressData } from '@/stores/progressState';
import { getNextProgressEpoch } from '@/stores/tarkov/progressMerge';
import { GAME_MODES, type GameMode } from '@/utils/constants';
import { getEditionStationDefault } from '@/utils/editionHelpers';
import { logger } from '@/utils/logger';
import { inferNewBeginningPrestigeLevel } from '@/utils/prestige';
import { sanitizePrestigeStartedAt } from '@/utils/progressSanitizers';
import {
  buildSkillKeyAliases,
  collapseSkillOffsets,
  resolveSkillKey as resolveSkillAliasKey,
  sumQuestSkillRewards,
} from '@/utils/skillHelpers';
import { effectiveStoryProgress } from '@/utils/storylineCompletion';
import { getCompletionFlags } from '@/utils/taskStatus';
import type {
  GameEdition,
  HideoutStation,
  PrestigeLevel,
  PrestigeStoryRequirement,
  SkillRequirement,
  StoryChapter,
  TarkovItem,
  Task,
  TaskObjective,
} from '@/types/tarkov';
const MAX_PRESTIGE_LEVEL = 6;
const PRESTIGE_PLAYER_LEVEL_REQUIREMENT = 47;
const PRESTIGE_MANUAL_ITEM_RULES: Partial<Record<number, string[]>> = {
  3: ['Ticket from Tarkov'],
  4: ['Ticket from Tarkov'],
  5: ['Ticket from Tarkov'],
};
// Upstream currently only emits `haveItem` for prestige item conditions, but the objective schema
// shares one item shape across these types. Matching all of them keeps a requirement row rendering
// if upstream ever switches the condition type.
const PRESTIGE_ITEM_CONDITION_TYPES = new Set([
  'findItem',
  'giveItem',
  'haveItem',
  'plantItem',
  'sellItem',
]);
export type PrestigeRunSummary = {
  completedHideoutModules: number;
  completedHideoutParts: number;
  completedObjectives: number;
  completedStoryChapters: number;
  completedTasks: number;
  failedTasks: number;
  firstActionAt: number | null;
  lastActionAt: number | null;
  level: number;
  prestigeLevel: number;
};
export type PrestigeRunRecord = {
  createdAt: string;
  id: string;
  mode: GameMode;
  prestigeFrom: number;
  prestigeTo: number;
  summary: PrestigeRunSummary;
};
export type UserPrestigeRunRow = {
  created_at?: string | null;
  id?: string | null;
  mode?: string | null;
  prestige_from?: number | null;
  prestige_to?: number | null;
  summary?: Record<string, unknown> | null;
};
export type PrestigeRequirementStatus = 'manual' | 'met' | 'unmet';
export type PrestigeRequirementKind =
  'hideoutStation' | 'item' | 'playerLevel' | 'skill' | 'storyChapter' | 'task';
export type PrestigeRequirementSource = 'overlay' | 'tarkov.dev' | 'wiki';
export type PrestigeRequirementTaskRole = 'collector' | 'newBeginning' | 'task';
export type PrestigeRequirementRow = {
  currentValue?: number | string | null;
  href?: string;
  id: string;
  kind: PrestigeRequirementKind;
  name: string;
  requiredValue?: number | string;
  source: PrestigeRequirementSource;
  status: PrestigeRequirementStatus;
  targetPrestige: number;
  taskRole?: PrestigeRequirementTaskRole;
  tracked: boolean;
};
type BuildPrestigeRequirementRowsOptions = {
  currentPrestigeLevel: number;
  edition?: Pick<GameEdition, 'defaultCultistCircleLevel' | 'defaultStashLevel'>;
  hideoutStations: HideoutStation[];
  prestigeLevels: PrestigeLevel[];
  modeProgress: UserProgressData;
  storyChapters: StoryChapter[];
  tasks: Task[];
};
type PrestigeRequirementSummary = {
  allTrackedMet: boolean;
  manualCount: number;
  trackedCount: number;
  trackedMetCount: number;
  unmetTrackedCount: number;
};
const isNewBeginningTask = (task: Pick<Task, 'id' | 'name' | 'wikiLink'>): boolean => {
  if (!task?.id) return false;
  if (inferNewBeginningPrestigeLevel(task) !== null) {
    return true;
  }
  return task.name === 'New Beginning';
};
const isTaskSuccessful = (modeData: UserProgressData, taskId: string): boolean => {
  const flags = getCompletionFlags(modeData.taskCompletions?.[taskId]);
  return flags.complete === true && flags.failed !== true;
};
const buildModeSkillLevels = (
  modeData: UserProgressData,
  tasks: Task[]
): Record<string, number> => {
  const skillAliases = buildSkillKeyAliases(tasks);
  const resolveSkillKey = (skillName: string): string =>
    resolveSkillAliasKey(skillName, skillAliases);
  const totals = sumQuestSkillRewards(tasks, (taskId) => isTaskSuccessful(modeData, taskId));
  const collapsedOffsets = collapseSkillOffsets(modeData.skillOffsets || {}, resolveSkillKey);
  collapsedOffsets.forEach((entry, skillName) => {
    totals[skillName] = (totals[skillName] || 0) + entry.offset;
  });
  return totals;
};
const buildHideoutStationLevels = (
  stations: HideoutStation[],
  hideoutModules: UserProgressData['hideoutModules'],
  edition?: Pick<GameEdition, 'defaultCultistCircleLevel' | 'defaultStashLevel'>
): Map<string, number> => {
  const stationLevels = new Map<string, number>();
  for (const station of stations) {
    const levels = station.levels ?? [];
    const editionLevel = getEditionStationDefault(station.normalizedName, levels.length, edition);
    let currentLevel = 0;
    for (const level of levels) {
      const isManualComplete = hideoutModules[level.id]?.complete === true;
      const isEditionComplete = editionLevel !== null && level.level <= editionLevel;
      if (isManualComplete || isEditionComplete) {
        currentLevel = Math.max(currentLevel, level.level);
      }
    }
    stationLevels.set(station.id, currentLevel);
  }
  return stationLevels;
};
const buildItemLabel = (count: number | undefined, name: string): string => {
  if (typeof count !== 'number' || !Number.isFinite(count) || count <= 0) {
    return name;
  }
  return `${new Intl.NumberFormat('en-US').format(Math.trunc(count))} ${name}`;
};
const findNewBeginningTaskForPrestige = (
  tasks: Task[],
  prestigeLevel: number
): Pick<Task, 'id' | 'name' | 'wikiLink'> | undefined => {
  return tasks.find((task) => {
    if (!isNewBeginningTask(task)) return false;
    const inferredLevel = inferNewBeginningPrestigeLevel(task);
    if (inferredLevel !== null) {
      return inferredLevel === prestigeLevel;
    }
    return task.name === 'New Beginning' && prestigeLevel <= 4;
  });
};
const getTaskSortOrder = (row: PrestigeRequirementRow): number => {
  if (row.kind !== 'task') return 0;
  if (row.taskRole === 'collector') return 1;
  if (row.taskRole === 'newBeginning') return 2;
  return 3;
};
const getRequirementSortOrder = (row: PrestigeRequirementRow): number => {
  switch (row.kind) {
    case 'playerLevel':
      return 10;
    case 'task':
      return 20 + getTaskSortOrder(row);
    case 'storyChapter':
      return 30;
    case 'skill':
      return 40;
    case 'hideoutStation':
      return 50;
    case 'item':
      return 60;
    default:
      return 70;
  }
};
const sortPrestigeRequirementRows = (rows: PrestigeRequirementRow[]): PrestigeRequirementRow[] => {
  return [...rows].sort((left, right) => {
    const orderDiff = getRequirementSortOrder(left) - getRequirementSortOrder(right);
    if (orderDiff !== 0) return orderDiff;
    return left.name.localeCompare(right.name);
  });
};
export const clampPrestigeLevel = (level: number): number => {
  return Math.max(0, Math.min(MAX_PRESTIGE_LEVEL, Math.trunc(level)));
};
export const getNextPrestigeLevel = (level: number): number | null => {
  const currentLevel = clampPrestigeLevel(level);
  if (currentLevel >= MAX_PRESTIGE_LEVEL) return null;
  return currentLevel + 1;
};
const toSafeInteger = (value: unknown, fallback = 0): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.trunc(value);
};
const collectTimestamp = (timestamps: number[], value: number | undefined) => {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    timestamps.push(Math.trunc(value));
  }
};
export const buildPrestigeRunSummary = (
  modeData: UserProgressData
): Record<string, number | null> => {
  const taskCompletions = Object.values(modeData.taskCompletions || {});
  const taskObjectives = Object.values(modeData.taskObjectives || {});
  const hideoutModules = Object.values(modeData.hideoutModules || {});
  const hideoutParts = Object.values(modeData.hideoutParts || {});
  const storyChapters = Object.values(modeData.storyChapters || {});
  const completedTasks = taskCompletions.reduce((count, completion) => {
    if (completion?.complete === true && completion?.failed !== true) {
      return count + 1;
    }
    return count;
  }, 0);
  const failedTasks = taskCompletions.reduce((count, completion) => {
    if (completion?.failed === true) {
      return count + 1;
    }
    return count;
  }, 0);
  const completedObjectives = taskObjectives.reduce((count, objective) => {
    if (objective?.complete === true) {
      return count + 1;
    }
    return count;
  }, 0);
  const completedHideoutModules = hideoutModules.reduce((count, module) => {
    if (module?.complete === true) {
      return count + 1;
    }
    return count;
  }, 0);
  const completedHideoutParts = hideoutParts.reduce((count, part) => {
    if (part?.complete === true) {
      return count + 1;
    }
    return count;
  }, 0);
  const completedStoryChapters = storyChapters.reduce((count, chapter) => {
    if (chapter?.complete === true) {
      return count + 1;
    }
    return count;
  }, 0);
  const timestamps: number[] = [];
  for (const completion of taskCompletions) {
    collectTimestamp(timestamps, completion?.timestamp);
  }
  for (const objective of taskObjectives) {
    collectTimestamp(timestamps, objective?.timestamp);
  }
  for (const module of hideoutModules) {
    collectTimestamp(timestamps, module?.timestamp);
  }
  for (const part of hideoutParts) {
    collectTimestamp(timestamps, part?.timestamp);
  }
  for (const chapter of storyChapters) {
    collectTimestamp(timestamps, chapter?.timestamp);
    for (const objective of Object.values(chapter?.objectives || {})) {
      collectTimestamp(timestamps, objective?.timestamp);
    }
  }
  const firstActionAt = timestamps.length > 0 ? Math.min(...timestamps) : null;
  const lastActionAt = timestamps.length > 0 ? Math.max(...timestamps) : null;
  return {
    completedHideoutModules,
    completedHideoutParts,
    completedObjectives,
    completedStoryChapters,
    completedTasks,
    failedTasks,
    firstActionAt,
    lastActionAt,
    level: modeData.level ?? 1,
    prestigeLevel: modeData.prestigeLevel ?? 0,
  };
};
/** Clock-skew allowance when a start time is entered or saved. */
export const PRESTIGE_START_FUTURE_ALLOWANCE_MS = 5 * 60_000;
export const isFuturePrestigeStart = (startedAt: number, now: number): boolean =>
  startedAt > now + PRESTIGE_START_FUTURE_ALLOWANCE_MS;
export type PrestigeArchiveStartError = 'future' | 'before_run';
/**
 * Why an in-game prestige time cannot start the next run, or null when it can. The next run
 * starts when the archived one ended, so it cannot be in the future or before that run started.
 */
export const prestigeArchiveStartError = (
  startedAt: number,
  archivedRunStartedAt: number | null,
  now: number
): PrestigeArchiveStartError | null => {
  if (isFuturePrestigeStart(startedAt, now)) return 'future';
  return archivedRunStartedAt !== null && startedAt < archivedRunStartedAt ? 'before_run' : null;
};
/**
 * The current run's start time, or null when unset, at prestige 0 (no run boundary), or not a
 * usable past moment. A future value (another device's clock running ahead) would hide the
 * current run's quests, so it reads as unset and the import preview asks for a cutoff instead.
 */
export const readPrestigeStartedAt = (
  modeData: UserProgressData | undefined,
  now = Date.now()
): number | null => {
  const startedAt = sanitizePrestigeStartedAt(modeData?.prestigeStartedAt);
  if (startedAt <= 0 || (modeData?.prestigeLevel ?? 0) <= 0) return null;
  return isFuturePrestigeStart(startedAt, now) ? null : startedAt;
};
/** Log-import cutoffs: each persistent mode's current prestige start, when one is stored. */
export const prestigeImportCutoffs = (
  state: Partial<Record<GameMode, UserProgressData | undefined>>
): Partial<Record<GameMode, number>> => {
  const cutoffs: Partial<Record<GameMode, number>> = {};
  for (const mode of [GAME_MODES.PVP, GAME_MODES.PVE]) {
    const startedAt = readPrestigeStartedAt(state[mode]);
    if (startedAt !== null) cutoffs[mode] = startedAt;
  }
  return cutoffs;
};
/** Next level for an archive: one step by default, or an explicit higher in-game level. */
export const resolveNextPrestige = (current: number, target?: number): number => {
  if (current >= MAX_PRESTIGE_LEVEL) throw new Error('Maximum prestige level reached.');
  const next = target === undefined ? current + 1 : clampPrestigeLevel(target);
  if (next <= current) throw new Error('Target prestige level must be above the current level.');
  return next;
};
export const buildPrestigeResetData = (
  modeData: UserProgressData,
  nextPrestigeLevel: number,
  startedAt = 0
): UserProgressData => ({
  ...structuredClone(defaultState.pvp),
  achievements: structuredClone(modeData.achievements ?? {}),
  displayName: modeData.displayName ?? null,
  pmcFaction: modeData.pmcFaction ?? 'USEC',
  prestigeLevel: clampPrestigeLevel(nextPrestigeLevel),
  prestigeStartedAt: sanitizePrestigeStartedAt(startedAt),
  progressEpoch: getNextProgressEpoch(modeData),
});
type PrestigeRowContext = {
  currentPlayerLevel: number;
  modeProgress: UserProgressData;
  prestigeId: string | null;
  skillLevels: Record<string, number>;
  stationLevels: Map<string, number>;
  targetPrestigeLevel: number;
};
type PrestigeConditionRowBuilder = (
  condition: TaskObjective,
  context: PrestigeRowContext
) => PrestigeRequirementRow | null;
type PrestigeRequirementTask = { id: string; name: string; wikiLink?: string };
type StoryProgress = UserProgressData['storyChapters'];
const getLevelStatus = (currentLevel: number, requiredLevel: number): PrestigeRequirementStatus =>
  currentLevel >= requiredLevel ? 'met' : 'unmet';
const buildPrestigeWarningPayload = (context: PrestigeRowContext) => ({
  prestigeId: context.prestigeId,
  targetPrestigeLevel: context.targetPrestigeLevel,
});
const buildPlayerLevelRow = (
  context: PrestigeRowContext,
  requiredLevel: number,
  source: PrestigeRequirementSource
): PrestigeRequirementRow => ({
  currentValue: context.currentPlayerLevel,
  id: `player-level:${context.targetPrestigeLevel}`,
  kind: 'playerLevel',
  name: 'Level',
  requiredValue: requiredLevel,
  source,
  status: getLevelStatus(context.currentPlayerLevel, requiredLevel),
  targetPrestige: context.targetPrestigeLevel,
  tracked: true,
});
const buildPlayerLevelConditionRow: PrestigeConditionRowBuilder = (condition, context) => {
  const apiRequiredLevel = toSafeInteger(condition.playerLevel, 0);
  if (apiRequiredLevel > 0) {
    return buildPlayerLevelRow(context, apiRequiredLevel, 'tarkov.dev');
  }
  logger.warn(
    '[Prestige] Missing player level requirement in prestige metadata, using wiki fallback',
    buildPrestigeWarningPayload(context)
  );
  return buildPlayerLevelRow(context, PRESTIGE_PLAYER_LEVEL_REQUIREMENT, 'wiki');
};
const getConditionTaskRole = (task: PrestigeRequirementTask): PrestigeRequirementTaskRole => {
  if (task.name === 'Collector') return 'collector';
  if (isNewBeginningTask(task)) return 'newBeginning';
  return 'task';
};
const buildTaskRow = (
  context: PrestigeRowContext,
  task: PrestigeRequirementTask,
  source: PrestigeRequirementSource,
  taskRole: PrestigeRequirementTaskRole
): PrestigeRequirementRow => {
  const isComplete = isTaskSuccessful(context.modeProgress, task.id);
  return {
    currentValue: isComplete ? 'complete' : 'incomplete',
    href: task.wikiLink,
    id: `task:${task.id}`,
    kind: 'task',
    name: task.name,
    source,
    status: isComplete ? 'met' : 'unmet',
    targetPrestige: context.targetPrestigeLevel,
    taskRole,
    tracked: true,
  };
};
const buildTaskConditionRow: PrestigeConditionRowBuilder = (condition, context) => {
  if (!condition.task?.id) return null;
  const task: PrestigeRequirementTask = {
    id: condition.task.id,
    name: condition.task.name || 'Task',
    wikiLink: condition.task.wikiLink,
  };
  return buildTaskRow(context, task, 'tarkov.dev', getConditionTaskRole(task));
};
const getPrestigeSkillKey = (skillLevel: SkillRequirement): string => {
  return getCanonicalSkillKey(skillLevel.name, skillLevel.skill?.id) || skillLevel.name;
};
const getCurrentSkillLevel = (context: PrestigeRowContext, skillKey: string): number => {
  return context.skillLevels[skillKey] || 0;
};
const buildSkillConditionRow: PrestigeConditionRowBuilder = (condition, context) => {
  const skillLevel = condition.skillLevel;
  if (!skillLevel?.name) return null;
  const requiredLevel = Math.max(0, skillLevel.level || 0);
  const skillKey = getPrestigeSkillKey(skillLevel);
  const currentLevel = getCurrentSkillLevel(context, skillKey);
  return {
    currentValue: currentLevel,
    id: `skill:${skillKey}:${requiredLevel}`,
    kind: 'skill',
    name: skillLevel.name,
    requiredValue: requiredLevel,
    source: 'tarkov.dev',
    status: getLevelStatus(currentLevel, requiredLevel),
    targetPrestige: context.targetPrestigeLevel,
    tracked: true,
  };
};
const getCurrentStationLevel = (context: PrestigeRowContext, stationId: string): number => {
  return context.stationLevels.get(stationId) ?? 0;
};
const buildHideoutStationConditionRow: PrestigeConditionRowBuilder = (condition, context) => {
  const station = condition.hideoutStation;
  if (!station?.id) return null;
  const requiredLevel = Math.max(0, toSafeInteger(condition.stationLevel, 0));
  const currentLevel = getCurrentStationLevel(context, station.id);
  return {
    currentValue: currentLevel,
    id: `hideout:${station.id}:${requiredLevel}`,
    kind: 'hideoutStation',
    name: station.name || 'Hideout Station',
    requiredValue: requiredLevel,
    source: 'tarkov.dev',
    status: getLevelStatus(currentLevel, requiredLevel),
    targetPrestige: context.targetPrestigeLevel,
    tracked: true,
  };
};
// Item rows describe the first accepted item only.
const getFirstConditionItem = (condition: TaskObjective): Partial<TarkovItem> => {
  return condition.items?.[0] ?? {};
};
const buildItemConditionRow: PrestigeConditionRowBuilder = (condition, context) => {
  const item = getFirstConditionItem(condition);
  const itemName = item.name || 'Item';
  const count = condition.count || 0;
  return {
    currentValue: null,
    href: item.wikiLink,
    id: `item:${itemName}:${count}`,
    kind: 'item',
    name: itemName,
    requiredValue: count,
    source: 'tarkov.dev',
    status: 'manual',
    targetPrestige: context.targetPrestigeLevel,
    tracked: false,
  };
};
const CONDITION_ROW_BUILDERS = new Map<string, PrestigeConditionRowBuilder>([
  ['playerLevel', buildPlayerLevelConditionRow],
  ['taskStatus', buildTaskConditionRow],
  ['skill', buildSkillConditionRow],
  ['hideoutStation', buildHideoutStationConditionRow],
]);
const getConditionRowBuilder = (type?: string): PrestigeConditionRowBuilder | undefined => {
  if (!type) return undefined;
  if (PRESTIGE_ITEM_CONDITION_TYPES.has(type)) return buildItemConditionRow;
  return CONDITION_ROW_BUILDERS.get(type);
};
const buildConditionRows = (
  conditions: TaskObjective[],
  context: PrestigeRowContext
): PrestigeRequirementRow[] => {
  const rows: PrestigeRequirementRow[] = [];
  for (const condition of conditions) {
    const row = getConditionRowBuilder(condition.type)?.(condition, context);
    if (row) rows.push(row);
  }
  return rows;
};
const buildFallbackPlayerLevelRows = (
  context: PrestigeRowContext,
  hasPlayerLevelRequirement: boolean
): PrestigeRequirementRow[] => {
  if (hasPlayerLevelRequirement) return [];
  logger.warn(
    '[Prestige] Prestige metadata missing player level condition, using wiki fallback',
    buildPrestigeWarningPayload(context)
  );
  return [buildPlayerLevelRow(context, PRESTIGE_PLAYER_LEVEL_REQUIREMENT, 'wiki')];
};
const buildOverlayNewBeginningRows = (
  tasks: Task[],
  context: PrestigeRowContext,
  hasNewBeginningRequirement: boolean
): PrestigeRequirementRow[] => {
  if (hasNewBeginningRequirement) return [];
  const newBeginningTask = findNewBeginningTaskForPrestige(tasks, context.targetPrestigeLevel);
  if (!newBeginningTask) return [];
  const task: PrestigeRequirementTask = {
    id: newBeginningTask.id,
    name: newBeginningTask.name || 'New Beginning',
    wikiLink: newBeginningTask.wikiLink,
  };
  return [buildTaskRow(context, task, 'overlay', 'newBeginning')];
};
const findStoryRequirementProgress = (
  requirement: PrestigeStoryRequirement,
  storyProgress: StoryProgress
): { complete?: boolean } | undefined => {
  const chapterProgress = storyProgress[requirement.storyChapter];
  if (requirement.type !== 'storyObjectiveStatus') return chapterProgress;
  return chapterProgress?.objectives?.[requirement.objective ?? ''];
};
const isStoryRequirementComplete = (
  requirement: PrestigeStoryRequirement,
  storyProgress: StoryProgress
): boolean => {
  if (requirement.unresolved === true) return false;
  return findStoryRequirementProgress(requirement, storyProgress)?.complete === true;
};
const getStoryRequirementName = (
  requirement: PrestigeStoryRequirement,
  chapter: StoryChapter | undefined
): string => {
  return requirement.name || chapter?.name || requirement.storyChapter;
};
const getStoryRequirementId = (requirement: PrestigeStoryRequirement): string => {
  return `story:${requirement.storyChapter}:${requirement.objective ?? 'chapter'}`;
};
const buildStoryRequirementRow = (
  requirement: PrestigeStoryRequirement,
  chapter: StoryChapter | undefined,
  isComplete: boolean,
  context: PrestigeRowContext
): PrestigeRequirementRow => ({
  currentValue: isComplete ? 'complete' : 'incomplete',
  href: chapter?.wikiLink,
  id: getStoryRequirementId(requirement),
  kind: 'storyChapter',
  name: getStoryRequirementName(requirement, chapter),
  source: 'overlay',
  status: isComplete ? 'met' : 'unmet',
  targetPrestige: context.targetPrestigeLevel,
  tracked: true,
});
const buildStoryRequirementRows = (
  prestige: PrestigeLevel | undefined,
  options: BuildPrestigeRequirementRowsOptions,
  context: PrestigeRowContext
): PrestigeRequirementRow[] => {
  const requirements = prestige?.storyRequirements ?? [];
  if (requirements.length === 0) return [];
  const storyProgress = effectiveStoryProgress(
    options.modeProgress.storyChapters,
    options.storyChapters
  );
  return requirements.map((requirement) => {
    const chapter = options.storyChapters.find((entry) => entry.id === requirement.storyChapter);
    const isComplete = isStoryRequirementComplete(requirement, storyProgress);
    return buildStoryRequirementRow(requirement, chapter, isComplete, context);
  });
};
const getManualItemNames = (
  prestige: PrestigeLevel | undefined,
  targetPrestigeLevel: number
): string[] => {
  // Manual item rules only cover prestige payloads that predate overlay story requirements.
  if (prestige?.storyRequirements !== undefined) return [];
  return PRESTIGE_MANUAL_ITEM_RULES[targetPrestigeLevel] ?? [];
};
const buildManualItemRows = (
  prestige: PrestigeLevel | undefined,
  context: PrestigeRowContext
): PrestigeRequirementRow[] => {
  return getManualItemNames(prestige, context.targetPrestigeLevel).map(
    (itemName): PrestigeRequirementRow => ({
      currentValue: null,
      id: `manual-item:${context.targetPrestigeLevel}:${itemName}`,
      kind: 'item',
      name: itemName,
      requiredValue: 1,
      source: 'wiki',
      status: 'manual',
      targetPrestige: context.targetPrestigeLevel,
      tracked: false,
    })
  );
};
const keepFirstRowPerId = (rows: PrestigeRequirementRow[]): PrestigeRequirementRow[] => {
  const rowIds = new Set<string>();
  return rows.filter((row) => {
    if (rowIds.has(row.id)) return false;
    rowIds.add(row.id);
    return true;
  });
};
const withItemLabel = (row: PrestigeRequirementRow): PrestigeRequirementRow => {
  if (row.kind !== 'item') return row;
  return {
    ...row,
    name: buildItemLabel(
      typeof row.requiredValue === 'number' ? row.requiredValue : undefined,
      row.name
    ),
  };
};
const buildPrestigeRowContext = (
  options: BuildPrestigeRequirementRowsOptions,
  prestige: PrestigeLevel | undefined,
  targetPrestigeLevel: number
): PrestigeRowContext => ({
  currentPlayerLevel: options.modeProgress.level ?? 1,
  modeProgress: options.modeProgress,
  prestigeId: prestige?.id ?? null,
  skillLevels: buildModeSkillLevels(options.modeProgress, options.tasks),
  stationLevels: buildHideoutStationLevels(
    options.hideoutStations,
    options.modeProgress.hideoutModules,
    options.edition
  ),
  targetPrestigeLevel,
});
export const buildPrestigeRequirementRows = (
  options: BuildPrestigeRequirementRowsOptions
): PrestigeRequirementRow[] => {
  const targetPrestigeLevel = getNextPrestigeLevel(options.currentPrestigeLevel);
  if (!targetPrestigeLevel) return [];
  const prestige = options.prestigeLevels.find(
    (entry) => entry.prestigeLevel === targetPrestigeLevel
  );
  const context = buildPrestigeRowContext(options, prestige, targetPrestigeLevel);
  const conditionRows = buildConditionRows(prestige?.conditions || [], context);
  // Read the flags before de-duplication so a repeated condition still counts.
  const hasPlayerLevelRequirement = conditionRows.some((row) => row.kind === 'playerLevel');
  const hasNewBeginningRequirement = conditionRows.some((row) => row.taskRole === 'newBeginning');
  const rows = keepFirstRowPerId([
    ...conditionRows,
    ...buildFallbackPlayerLevelRows(context, hasPlayerLevelRequirement),
    ...buildOverlayNewBeginningRows(options.tasks, context, hasNewBeginningRequirement),
    ...buildStoryRequirementRows(prestige, options, context),
    ...buildManualItemRows(prestige, context),
  ]);
  return sortPrestigeRequirementRows(rows).map(withItemLabel);
};
export const summarizePrestigeRequirementRows = (
  rows: PrestigeRequirementRow[]
): PrestigeRequirementSummary => {
  const trackedRows = rows.filter((row) => row.tracked);
  const trackedMetCount = trackedRows.filter((row) => row.status === 'met').length;
  const unmetTrackedCount = trackedRows.filter((row) => row.status === 'unmet').length;
  const manualCount = rows.filter((row) => row.status === 'manual').length;
  return {
    allTrackedMet: trackedRows.length > 0 && unmetTrackedCount === 0,
    manualCount,
    trackedCount: trackedRows.length,
    trackedMetCount,
    unmetTrackedCount,
  };
};
const parsePrestigeSummary = (value: unknown): PrestigeRunSummary => {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const toCount = (input: unknown): number => Math.max(0, toSafeInteger(input, 0));
  const toNullableTimestamp = (input: unknown): number | null => {
    if (typeof input !== 'number' || !Number.isFinite(input)) return null;
    const truncated = Math.trunc(input);
    return truncated > 0 ? truncated : null;
  };
  return {
    completedHideoutModules: toCount(raw.completedHideoutModules),
    completedHideoutParts: toCount(raw.completedHideoutParts),
    completedObjectives: toCount(raw.completedObjectives),
    completedStoryChapters: toCount(raw.completedStoryChapters),
    completedTasks: toCount(raw.completedTasks),
    failedTasks: toCount(raw.failedTasks),
    firstActionAt: toNullableTimestamp(raw.firstActionAt),
    lastActionAt: toNullableTimestamp(raw.lastActionAt),
    level: Math.max(1, toCount(raw.level)),
    prestigeLevel: clampPrestigeLevel(toCount(raw.prestigeLevel)),
  };
};
export const parsePrestigeRunRows = (
  rows: UserPrestigeRunRow[] | null | undefined
): PrestigeRunRecord[] => {
  if (!Array.isArray(rows)) return [];
  const parsed: PrestigeRunRecord[] = [];
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !row.id) continue;
    const mode = Object.values(GAME_MODES).includes(row.mode as GameMode)
      ? (row.mode as GameMode)
      : GAME_MODES.PVP;
    const createdAt =
      typeof row.created_at === 'string' ? row.created_at : new Date().toISOString();
    const prestigeFrom = clampPrestigeLevel(toSafeInteger(row.prestige_from, 0));
    const prestigeTo = Math.max(
      1,
      clampPrestigeLevel(toSafeInteger(row.prestige_to, prestigeFrom + 1))
    );
    parsed.push({
      createdAt,
      id: row.id,
      mode,
      prestigeFrom,
      prestigeTo,
      summary: parsePrestigeSummary(row.summary),
    });
  }
  return parsed.sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
};
