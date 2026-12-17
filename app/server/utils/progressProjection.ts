/**
 * Pure projections of stored player progress into server API payloads: shared profile
 * sanitization, task failures derived from upstream fail conditions, and team member summaries.
 */
import {
  capApiTaskUpdates,
  type ApiTaskUpdateEntry,
} from '@tarkovtracker/progress-contracts/apiTaskUpdates';
import { sanitizeAchievements } from '@/utils/achievementProgress';
import {
  isRecord,
  sanitizeDisplayName,
  sanitizeFaction,
  sanitizeHideoutModuleMap,
  sanitizeNumberMap,
  sanitizeObjectiveProgressMap,
  sanitizeStoryChaptersMap,
  sanitizeTaskCompletionMap,
  sanitizeTraderMap,
  toFiniteNumber,
} from '@/utils/progressSanitizers';
import { effectiveStoryProgress } from '@/utils/storylineCompletion';
import { sanitizeTaskAvailabilityMap } from '@/utils/taskAvailabilityConfirmation';
import type { StoryChapter } from '@/types/tarkov';
import type { GameMode } from '@/utils/constants';
type JsonFailCondition = {
  type?: string | null;
  task?: string | null;
  status?: string[] | null;
};
export type JsonTaskFailureMetadata = {
  id?: string | null;
  failConditions?: JsonFailCondition[] | null;
};
export type TaskFailureSourcesMap = Record<string, string[]>;
type SanitizedTaskCompletion = {
  complete?: boolean;
  failed?: boolean;
  active?: boolean;
  manual?: boolean;
  timestamp?: number;
};
type SanitizedObjectiveProgress = {
  complete?: boolean;
  count?: number;
  timestamp?: number;
};
type SanitizedHideoutModule = {
  complete?: boolean;
  timestamp?: number;
};
type SanitizedTrader = {
  level: number;
  reputation: number;
};
type SanitizedApiUpdateMeta = {
  id: string;
  at: number;
  source: 'api';
  tasks?: ApiTaskUpdateEntry[];
  taskCount?: number;
};
export type SanitizedProgressData = Partial<{
  achievements: ReturnType<typeof sanitizeAchievements>;
  displayName: string;
  hideoutModules: Record<string, SanitizedHideoutModule>;
  hideoutParts: Record<string, SanitizedObjectiveProgress>;
  lastApiUpdate: SanitizedApiUpdateMeta;
  level: number;
  pmcFaction: 'BEAR' | 'USEC';
  prestigeLevel: number;
  skillOffsets: Record<string, number>;
  skills: Record<string, number>;
  storyChapters: Record<
    string,
    { complete?: boolean; objectives?: Record<string, { complete?: boolean; timestamp?: number }> }
  >;
  taskCompletions: Record<string, SanitizedTaskCompletion>;
  taskAvailability: Record<string, { requirements: string; timestamp: number }>;
  taskObjectives: Record<string, SanitizedObjectiveProgress>;
  traders: Record<string, SanitizedTrader>;
}>;
type ProgressWithTaskCompletions = SanitizedProgressData & {
  taskCompletions: Record<string, SanitizedTaskCompletion>;
};
/** Sanitized fields in response order; `null` marks a field the payload omits. */
type ProgressDraft = { [Key in keyof SanitizedProgressData]: SanitizedProgressData[Key] | null };
export type TeamMemberSummaryRow = {
  user_id: string;
  display_name?: unknown;
  level?: unknown;
  tasks_completed?: unknown;
};
export type TeamMemberProfile = {
  displayName: string | null;
  gameEdition: number;
  gameMode: GameMode;
  level: number | null;
  tasksCompleted: number | null;
};
const toCleanString = (value: unknown, maxLength = 128): string | null => {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  return trimmed.slice(0, maxLength);
};
const truncateAtLeast = (value: number | null, minimum: number): number | null =>
  value === null ? null : Math.max(minimum, Math.trunc(value));
const nonEmptyMap = <T extends object>(map: T): T | null =>
  Object.keys(map).length > 0 ? map : null;
const compactProgress = (draft: ProgressDraft): SanitizedProgressData =>
  Object.fromEntries(
    Object.entries(draft).filter(([, field]) => field !== null)
  ) as SanitizedProgressData;
// Only earned achievements belong on a shared profile. Unchecks exist for device sync.
function sharedAchievements(value: unknown): SanitizedProgressData {
  const earned = Object.entries(sanitizeAchievements(value)).filter(([, entry]) => entry.complete);
  return earned.length ? { achievements: Object.fromEntries(earned) } : {};
}
const sharedFaction = (value: unknown): 'BEAR' | 'USEC' | null =>
  value === 'BEAR' || value === 'USEC' ? sanitizeFaction(value) : null;
const sharedPrestigeLevel = (value: unknown): number | null => {
  const prestigeLevel = toFiniteNumber(value);
  return prestigeLevel === null ? null : Math.max(0, Math.min(6, Math.trunc(prestigeLevel)));
};
const cleanApiTaskUpdate = (task: unknown): unknown =>
  isRecord(task) ? { id: toCleanString(task.id, 128), state: task.state } : null;
const readApiUpdateIdentity = (
  value: Record<string, unknown>
): Pick<SanitizedApiUpdateMeta, 'id' | 'at' | 'source'> | null => {
  const id = toCleanString(value.id, 64);
  const at = toFiniteNumber(value.at);
  return id && at !== null && value.source === 'api'
    ? { id, at: Math.max(0, Math.trunc(at)), source: 'api' }
    : null;
};
const readApiTaskUpdates = (
  value: Record<string, unknown>
): Pick<SanitizedApiUpdateMeta, 'tasks' | 'taskCount'> => {
  const { tasks, taskCount } = capApiTaskUpdates(
    Array.isArray(value.tasks) ? value.tasks.map(cleanApiTaskUpdate) : [],
    value.taskCount
  );
  return {
    ...(tasks.length > 0 ? { tasks } : {}),
    ...(taskCount !== undefined ? { taskCount } : {}),
  };
};
const sanitizeApiUpdateMeta = (value: unknown): SanitizedApiUpdateMeta | null => {
  if (!isRecord(value)) {
    return null;
  }
  const identity = readApiUpdateIdentity(value);
  return identity ? { ...identity, ...readApiTaskUpdates(value) } : null;
};
export const sanitizeSharedProfileProgress = (
  value: unknown,
  options: { includeDisplayName: boolean }
): SanitizedProgressData | null => {
  if (!isRecord(value)) {
    return null;
  }
  return compactProgress({
    ...sharedAchievements(value.achievements),
    displayName: options.includeDisplayName ? sanitizeDisplayName(value.displayName) : null,
    level: truncateAtLeast(toFiniteNumber(value.level), 1),
    pmcFaction: sharedFaction(value.pmcFaction),
    taskCompletions: nonEmptyMap(sanitizeTaskCompletionMap(value.taskCompletions)),
    taskObjectives: nonEmptyMap(sanitizeObjectiveProgressMap(value.taskObjectives)),
    hideoutParts: nonEmptyMap(sanitizeObjectiveProgressMap(value.hideoutParts)),
    hideoutModules: nonEmptyMap(sanitizeHideoutModuleMap(value.hideoutModules)),
    traders: nonEmptyMap(sanitizeTraderMap(value.traders)),
    skills: nonEmptyMap(sanitizeNumberMap(value.skills)),
    skillOffsets: nonEmptyMap(sanitizeNumberMap(value.skillOffsets)),
    prestigeLevel: sharedPrestigeLevel(value.prestigeLevel),
    storyChapters: nonEmptyMap(sanitizeStoryChaptersMap(value.storyChapters)),
    taskAvailability: nonEmptyMap(sanitizeTaskAvailabilityMap(value.taskAvailability)),
    lastApiUpdate: sanitizeApiUpdateMeta(value.lastApiUpdate),
  });
};
/** Effective read model; backups continue exporting the unmodified recorded store. */
export const projectStoryReadModel = (
  data: SanitizedProgressData | null,
  chapters: StoryChapter[]
): SanitizedProgressData | null => {
  const storyChapters = effectiveStoryProgress(data?.storyChapters, chapters);
  return data || Object.keys(storyChapters).length ? { ...data, storyChapters } : data;
};
const normalizeStatusList = (statuses: unknown): string[] => {
  if (!Array.isArray(statuses)) {
    return [];
  }
  return statuses
    .filter((status): status is string => typeof status === 'string')
    .map((status) => status.toLowerCase());
};
const hasCompleteStatus = (statuses: unknown): boolean => {
  const normalizedStatuses = normalizeStatusList(statuses);
  return normalizedStatuses.includes('complete') || normalizedStatuses.includes('completed');
};
const isCompletionFailCondition = (
  condition: JsonFailCondition | null | undefined
): condition is JsonFailCondition =>
  condition?.type === 'taskStatus' && hasCompleteStatus(condition.status);
const readFailureSourceTaskIds = (failConditions: unknown): string[] => {
  const conditions: Array<JsonFailCondition | null | undefined> = Array.isArray(failConditions)
    ? failConditions
    : [];
  return conditions
    .filter(isCompletionFailCondition)
    .map((condition) => toCleanString(condition.task, 128))
    .filter((taskId): taskId is string => taskId !== null);
};
const readTaskFailureSources = (
  task: JsonTaskFailureMetadata
): { targetTaskId: string; sourceTaskIds: string[] } | null => {
  const targetTaskId = toCleanString(task?.id, 128);
  if (!targetTaskId) {
    return null;
  }
  const sourceTaskIds = readFailureSourceTaskIds(task.failConditions);
  return sourceTaskIds.length > 0 ? { targetTaskId, sourceTaskIds } : null;
};
const appendUnique = (existing: string[] | undefined, additions: string[]): string[] => [
  ...new Set([...(existing ?? []), ...additions]),
];
/** Maps each task to the tasks whose completion fails it, in upstream order without repeats. */
export const buildTaskFailureSourcesMap = (
  tasks: JsonTaskFailureMetadata[]
): TaskFailureSourcesMap => {
  const sourcesByTarget: TaskFailureSourcesMap = {};
  for (const sources of tasks.map(readTaskFailureSources)) {
    if (sources) {
      sourcesByTarget[sources.targetTaskId] = appendUnique(
        sourcesByTarget[sources.targetTaskId],
        sources.sourceTaskIds
      );
    }
  }
  return sourcesByTarget;
};
const getCompletionTimestamp = (
  completion: SanitizedTaskCompletion | undefined
): number | undefined =>
  typeof completion?.timestamp === 'number' ? completion.timestamp : undefined;
const isTaskSuccessfullyCompleted = (completion: SanitizedTaskCompletion | undefined): boolean =>
  completion?.complete === true && completion?.failed !== true;
// A completed target is kept unless both times are known and it finished at or after the source.
const keepsCompletedTarget = (
  target: SanitizedTaskCompletion,
  source: SanitizedTaskCompletion | undefined
): boolean => {
  const targetTimestamp = getCompletionTimestamp(target);
  const sourceTimestamp = getCompletionTimestamp(source);
  return (
    targetTimestamp === undefined ||
    sourceTimestamp === undefined ||
    targetTimestamp < sourceTimestamp
  );
};
const triggersTaskFailure = (
  target: SanitizedTaskCompletion | undefined,
  source: SanitizedTaskCompletion | undefined
): boolean =>
  isTaskSuccessfullyCompleted(source) &&
  !(target?.complete === true && keepsCompletedTarget(target, source));
// Reads the working map, so a failure derived earlier stops that task from failing later targets.
const findFailureTrigger = (
  target: SanitizedTaskCompletion | undefined,
  sourceTaskIds: string[],
  completions: Record<string, SanitizedTaskCompletion>
): SanitizedTaskCompletion | undefined => {
  if (target?.failed === true || !Array.isArray(sourceTaskIds)) {
    return undefined;
  }
  return sourceTaskIds
    .map((sourceTaskId) => completions[sourceTaskId])
    .find((source) => triggersTaskFailure(target, source));
};
const failTaskCompletion = (
  target: SanitizedTaskCompletion | undefined,
  trigger: SanitizedTaskCompletion
): SanitizedTaskCompletion => {
  const failed: SanitizedTaskCompletion = {
    ...target,
    complete: true,
    failed: true,
    active: false,
  };
  const triggerTimestamp = getCompletionTimestamp(trigger);
  if (failed.timestamp === undefined && triggerTimestamp !== undefined) {
    failed.timestamp = triggerTimestamp;
  }
  return failed;
};
const applyDerivedTaskFailures = (
  taskCompletions: Record<string, SanitizedTaskCompletion>,
  failureSourcesByTask: TaskFailureSourcesMap
): { changed: boolean; value: Record<string, SanitizedTaskCompletion> } => {
  let changed = false;
  const mergedTaskCompletions: Record<string, SanitizedTaskCompletion> = Object.fromEntries(
    Object.entries(taskCompletions).map(([taskId, completion]) => [taskId, { ...completion }])
  );
  for (const [targetTaskId, sourceTaskIds] of Object.entries(failureSourcesByTask)) {
    const targetCompletion = mergedTaskCompletions[targetTaskId];
    const trigger = findFailureTrigger(targetCompletion, sourceTaskIds, mergedTaskCompletions);
    if (trigger) {
      mergedTaskCompletions[targetTaskId] = failTaskCompletion(targetCompletion, trigger);
      changed = true;
    }
  }
  return { changed, value: mergedTaskCompletions };
};
export const hasTaskCompletions = (
  progressData: SanitizedProgressData | null
): progressData is ProgressWithTaskCompletions =>
  Object.keys(progressData?.taskCompletions ?? {}).length > 0;
/** Marks tasks failed by a completed fail-condition source; unchanged progress keeps its identity. */
export const applyTaskFailureSources = (
  progressData: ProgressWithTaskCompletions,
  failureSourcesByTask: TaskFailureSourcesMap | null
): SanitizedProgressData => {
  if (!failureSourcesByTask) {
    return progressData;
  }
  const { changed, value } = applyDerivedTaskFailures(
    progressData.taskCompletions,
    failureSourcesByTask
  );
  return changed ? { ...progressData, taskCompletions: value } : progressData;
};
const projectTeamMemberProfile = (
  row: TeamMemberSummaryRow,
  gameMode: GameMode,
  gameEdition: unknown
): TeamMemberProfile => ({
  displayName: toCleanString(row.display_name, 64),
  gameEdition: truncateAtLeast(toFiniteNumber(gameEdition), 1) ?? 1,
  gameMode,
  level: truncateAtLeast(toFiniteNumber(row.level), 1),
  tasksCompleted: truncateAtLeast(toFiniteNumber(row.tasks_completed), 0),
});
/** Keyed by member id; a later row for the same member replaces an earlier one. */
export const projectTeamMemberProfiles = (
  rows: TeamMemberSummaryRow[],
  gameMode: GameMode,
  editionsByUserId: ReadonlyMap<string, unknown>
): Record<string, TeamMemberProfile> => {
  const profiles: Record<string, TeamMemberProfile> = {};
  for (const row of rows) {
    profiles[row.user_id] = projectTeamMemberProfile(
      row,
      gameMode,
      editionsByUserId.get(row.user_id)
    );
  }
  return profiles;
};
