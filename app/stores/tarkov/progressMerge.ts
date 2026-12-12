import {
  capApiTaskUpdates,
  isApiTaskUpdateEntry,
} from '@tarkovtracker/progress-contracts/apiTaskUpdates';
import { hasMaterializedProgress } from '@tarkovtracker/progress-contracts/modeProgress';
import {
  defaultState,
  type ApiTaskUpdate,
  type ApiUpdateMeta,
  type UserProgressData,
  type UserState,
} from '@/stores/progressState';
import { deepEqual } from '@/stores/tarkov/deepEqual';
import { GAME_MODES, type GameMode } from '@/utils/constants';
import { logger } from '@/utils/logger';
import {
  stripLegacyXpOffset,
  sanitizeManualActivityEpoch,
  sanitizeManualActivityHistory,
  sanitizeOwnedProgressData,
  sanitizePrestigeStartedAt,
} from '@/utils/progressSanitizers';
import { mergeTaskAvailability } from '@/utils/taskAvailabilityConfirmation';
import type { ManualActivityEntry, TaskCompletion, TraderProgress } from '@/types/progress';
import type { RawTaskCompletion } from '@/utils/taskStatus';
const API_UPDATE_HISTORY_LIMIT = 50;
type CountableEntry = { count?: number; complete?: boolean; timestamp?: number };
type StoryChapterEntry = UserProgressData['storyChapters'][string];
type StoryObjectiveEntry = NonNullable<StoryChapterEntry['objectives']>[string];
type TimestampedCompletionEntry = { complete?: boolean; timestamp?: number };
export const coerceGameMode = (mode?: string | null): GameMode => {
  return Object.values(GAME_MODES).includes(mode as GameMode) ? (mode as GameMode) : GAME_MODES.PVP;
};
const RESET_CLOCK_KEYS = new Set(['progressEpoch', 'manualActivityEpoch']);
const DEFAULT_MODE_PROGRESS = defaultState.pvp as unknown as Record<string, unknown>;
/** True when a mode differs from default progress in anything but its reset clocks. */
export const hasRetainableModeProgress = (modeData: UserProgressData | undefined): boolean =>
  hasMaterializedProgress(modeData) &&
  Object.entries(modeData as UserProgressData).some(
    ([key, value]) => !RESET_CLOCK_KEYS.has(key) && !deepEqual(value, DEFAULT_MODE_PROGRESS[key])
  );
export const hasProgress = (data: unknown): boolean => {
  const state = data as UserState;
  if (!state) return false;
  return [state.pvp, state.pve, state.seasonal].some(modeHasData);
};
const PROGRESS_MAP_KEYS = [
  'taskCompletions',
  'taskObjectives',
  'hideoutParts',
  'hideoutModules',
  'achievements',
  'storyChapters',
  'taskAvailability',
] as const;
const hasEntries = (value: object | undefined): boolean => Object.keys(value ?? {}).length > 0;
const hasCounterProgress = (mode: UserProgressData): boolean =>
  [
    mode.level > 1,
    (mode.prestigeLevel ?? 0) > 0,
    (mode.progressEpoch ?? 0) > 0,
    (mode.manualActivityHistory?.length ?? 0) > 0,
    sanitizeManualActivityEpoch(mode.manualActivityEpoch) > 0,
  ].some(Boolean);
/** Any tracked value, including a confirmation-only map, makes a mode worth syncing and adopting. */
const modeHasData = (mode: UserProgressData | undefined): boolean =>
  Boolean(mode) &&
  (hasCounterProgress(mode!) || PROGRESS_MAP_KEYS.some((key) => hasEntries(mode![key])));
export const buildUpsertPayload = (
  userId: string,
  state: UserState,
  partial?: Partial<{
    pvp_data: UserProgressData;
    pve_data: UserProgressData;
    seasonal_data: UserProgressData;
  }>
) => ({
  user_id: userId,
  current_game_mode: state.currentGameMode || GAME_MODES.PVP,
  game_edition: state.gameEdition || defaultState.gameEdition,
  tarkov_uid: state.tarkovUid ?? null,
  pvp_data: sanitizeOwnedProgressData(partial?.pvp_data ?? state.pvp ?? defaultState.pvp),
  pve_data: sanitizeOwnedProgressData(partial?.pve_data ?? state.pve ?? defaultState.pve),
  seasonal_data: sanitizeOwnedProgressData(
    partial?.seasonal_data ?? state.seasonal ?? defaultState.seasonal
  ),
});
export const toProgressEpoch = (modeData: UserProgressData | undefined): number => {
  if (
    !modeData ||
    typeof modeData.progressEpoch !== 'number' ||
    !Number.isFinite(modeData.progressEpoch)
  ) {
    return 0;
  }
  return Math.max(0, Math.trunc(modeData.progressEpoch));
};
// Contract: progressEpoch is bumped ONLY by a full progress reset/prestige wipe
// (resetOnlineProfile, performReset, buildPrestigeResetData). mergeProgressData
// treats a higher epoch as an authoritative win and discards the losing side's
// data, including storyChapters. Bumping it for a non-wiping change (e.g. a
// prestige-level-only edit) silently loses the other device's storyline progress.
export const getNextProgressEpoch = (modeData: UserProgressData | undefined): number => {
  return Math.min(2147483647, toProgressEpoch(modeData) + 1);
};
const countStoryChapters = (chapters: UserProgressData['storyChapters'] | undefined): number =>
  chapters ? Object.keys(chapters).length : 0;
const warnDroppedStoryChapters = (
  winner: 'local' | 'remote',
  dropped: UserProgressData['storyChapters'] | undefined,
  kept: UserProgressData['storyChapters'] | undefined,
  localEpoch: number,
  remoteEpoch: number
): void => {
  const droppedCount = countStoryChapters(dropped);
  if (droppedCount === 0) return;
  logger.warn('[progressMerge] epoch early-return dropped non-empty storyChapters', {
    winner,
    droppedStoryChapters: droppedCount,
    keptStoryChapters: countStoryChapters(kept),
    localEpoch,
    remoteEpoch,
  });
};
const mergeTimestampedCompletion = <T extends TimestampedCompletionEntry>(
  local: T | undefined,
  remote: T | undefined
): T | undefined => {
  if (!local && !remote) return undefined;
  if (!local) return { ...remote } as T;
  if (!remote) return { ...local } as T;
  const localTs = local.timestamp ?? 0;
  const remoteTs = remote.timestamp ?? 0;
  const newer = remoteTs >= localTs ? remote : local;
  const older = newer === remote ? local : remote;
  const merged: TimestampedCompletionEntry = {};
  if (typeof newer.complete === 'boolean') {
    merged.complete = newer.complete;
  } else if (typeof older.complete === 'boolean') {
    merged.complete = older.complete;
  }
  const latestTimestamp = Math.max(localTs, remoteTs);
  if (latestTimestamp > 0) {
    merged.timestamp = latestTimestamp;
  }
  return merged as T;
};
export const mergeStoryChapterProgress = (
  local: UserProgressData['storyChapters'] | undefined,
  remote: UserProgressData['storyChapters'] | undefined
): UserProgressData['storyChapters'] => {
  const allChapterIds = new Set([...Object.keys(local || {}), ...Object.keys(remote || {})]);
  const merged: UserProgressData['storyChapters'] = {};
  for (const chapterId of allChapterIds) {
    const localChapter = local?.[chapterId];
    const remoteChapter = remote?.[chapterId];
    const mergedChapter = mergeTimestampedCompletion<StoryChapterEntry>(
      localChapter,
      remoteChapter
    );
    if (!mergedChapter) continue;
    const allObjectiveIds = new Set([
      ...Object.keys(localChapter?.objectives || {}),
      ...Object.keys(remoteChapter?.objectives || {}),
    ]);
    if (allObjectiveIds.size > 0) {
      const mergedObjectives: NonNullable<StoryChapterEntry['objectives']> = {};
      for (const objectiveId of allObjectiveIds) {
        const mergedObjective = mergeTimestampedCompletion<StoryObjectiveEntry>(
          localChapter?.objectives?.[objectiveId],
          remoteChapter?.objectives?.[objectiveId]
        );
        if (mergedObjective) {
          mergedObjectives[objectiveId] = mergedObjective;
        }
      }
      mergedChapter.objectives = mergedObjectives;
    }
    merged[chapterId] = mergedChapter;
  }
  return merged;
};
export const mergeCompletionMap = <T extends TimestampedCompletionEntry>(
  local: Record<string, T> | undefined,
  remote: Record<string, T> | undefined
): Record<string, T> => {
  const allModuleIds = new Set([...Object.keys(local || {}), ...Object.keys(remote || {})]);
  const merged: Record<string, T> = {};
  for (const moduleId of allModuleIds) {
    const resolved = mergeTimestampedCompletion<T>(local?.[moduleId], remote?.[moduleId]);
    if (resolved) {
      merged[moduleId] = resolved;
    }
  }
  return merged;
};
const mergeCountableObjects = <T extends Record<string, CountableEntry>>(
  local: T | undefined,
  remote: T | undefined,
  preferNewerCount = false
): T => {
  const merged = { ...local, ...remote } as T;
  for (const id of Object.keys(merged)) {
    const l = local?.[id];
    const r = remote?.[id];
    if (l && r) {
      const localTs = l.timestamp ?? 0;
      const remoteTs = r.timestamp ?? 0;
      const newer = remoteTs >= localTs ? r : l;
      const older = newer === r ? l : r;
      const newerHasComplete = typeof newer.complete === 'boolean';
      const olderHasComplete = typeof older.complete === 'boolean';
      merged[id as keyof T] = {
        complete: newerHasComplete ? newer.complete : olderHasComplete ? older.complete : false,
        count: preferNewerCount
          ? (newer.count ?? older.count ?? 0)
          : Math.max(l.count || 0, r.count || 0),
        timestamp: Math.max(localTs, remoteTs) || undefined,
      } as T[keyof T];
    }
  }
  return merged;
};
const normalizeTaskCompletionEntry = (
  completion: RawTaskCompletion
): TaskCompletion | undefined => {
  if (completion === null || completion === undefined) return undefined;
  if (typeof completion === 'boolean') {
    return { complete: completion, failed: false };
  }
  const normalized: TaskCompletion = {
    complete: completion.complete === true,
    failed: completion.failed === true,
  };
  if (typeof completion.active === 'boolean') {
    normalized.active = completion.active;
  }
  if (typeof completion.timestamp === 'number') {
    normalized.timestamp = completion.timestamp;
  }
  if (typeof completion.manual === 'boolean') {
    normalized.manual = completion.manual;
  }
  if (typeof completion.eftCompletedAt === 'number') {
    normalized.eftCompletedAt = completion.eftCompletedAt;
  }
  return normalized;
};
export const normalizeTaskCompletionsMap = (
  taskCompletions: Record<string, RawTaskCompletion> | undefined
): number => {
  if (!taskCompletions) return 0;
  let migrated = 0;
  for (const [taskId, completion] of Object.entries(taskCompletions)) {
    if (typeof completion !== 'boolean') continue;
    const normalized = normalizeTaskCompletionEntry(completion);
    if (!normalized) continue;
    taskCompletions[taskId] = normalized;
    migrated += 1;
  }
  return migrated;
};
export const normalizeApiTaskUpdates = (updates: ApiUpdateMeta['tasks']): ApiTaskUpdate[] =>
  Array.isArray(updates) ? updates.filter(isApiTaskUpdateEntry) : [];
export const normalizeApiUpdateMetaEntry = (value: unknown): ApiUpdateMeta | null => {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<ApiUpdateMeta>;
  if (
    candidate.source !== 'api' ||
    typeof candidate.id !== 'string' ||
    !candidate.id ||
    typeof candidate.at !== 'number' ||
    !Number.isFinite(candidate.at)
  ) {
    return null;
  }
  const { tasks, taskCount } = capApiTaskUpdates(candidate.tasks, candidate.taskCount);
  return {
    at: candidate.at,
    id: candidate.id,
    source: 'api',
    ...(tasks.length ? { tasks } : {}),
    ...(taskCount !== undefined ? { taskCount } : {}),
  };
};
/** Newer entry wins (ties favor `incoming`); the same entry keeps its largest known `taskCount`. */
const pickApiUpdate = (current: ApiUpdateMeta, incoming: ApiUpdateMeta): ApiUpdateMeta => {
  if (current.id !== incoming.id || current.at !== incoming.at) {
    return incoming.at >= current.at ? incoming : current;
  }
  const taskCount = Math.max(current.taskCount ?? 0, incoming.taskCount ?? 0);
  return normalizeApiUpdateMetaEntry({ ...incoming, taskCount }) ?? incoming;
};
const normalizeApiUpdateHistoryEntries = (value: unknown): ApiUpdateMeta[] => {
  if (!Array.isArray(value)) return [];
  const deduped = new Map<string, ApiUpdateMeta>();
  for (const entry of value) {
    const normalized = normalizeApiUpdateMetaEntry(entry);
    if (!normalized) continue;
    const existing = deduped.get(normalized.id);
    deduped.set(normalized.id, existing ? pickApiUpdate(existing, normalized) : normalized);
  }
  return Array.from(deduped.values())
    .sort((a, b) => b.at - a.at)
    .slice(0, API_UPDATE_HISTORY_LIMIT);
};
const buildApiUpdateHistory = (data: UserProgressData | undefined): ApiUpdateMeta[] => {
  if (!data) return [];
  const history = normalizeApiUpdateHistoryEntries(data.apiUpdateHistory);
  const latest = normalizeApiUpdateMetaEntry(data.lastApiUpdate);
  if (!latest || history.some((entry) => entry.id === latest.id)) {
    return history;
  }
  return normalizeApiUpdateHistoryEntries([latest, ...history]);
};
const mergeApiUpdateHistory = (
  local: UserProgressData | undefined,
  remote: UserProgressData | undefined
): ApiUpdateMeta[] => {
  return normalizeApiUpdateHistoryEntries([
    ...buildApiUpdateHistory(local),
    ...buildApiUpdateHistory(remote),
  ]);
};
const manualActivityEntries = (data: UserProgressData | undefined): ManualActivityEntry[] =>
  Array.isArray(data?.manualActivityHistory) ? data.manualActivityHistory : [];
const manualActivityEpoch = (data: UserProgressData | undefined): number =>
  sanitizeManualActivityEpoch(data?.manualActivityEpoch);
/** A clear advances only the history epoch; stale devices cannot restore cleared rows. */
export const mergeManualActivityHistory = (
  local: UserProgressData | undefined,
  remote: UserProgressData | undefined
): Pick<UserProgressData, 'manualActivityHistory' | 'manualActivityEpoch'> => {
  const localEpoch = manualActivityEpoch(local);
  const remoteEpoch = manualActivityEpoch(remote);
  const epoch = Math.max(localEpoch, remoteEpoch);
  return {
    manualActivityEpoch: epoch,
    manualActivityHistory: sanitizeManualActivityHistory([
      ...(localEpoch === epoch ? manualActivityEntries(local) : []),
      ...(remoteEpoch === epoch ? manualActivityEntries(remote) : []),
    ]),
  };
};
/**
 * An equal-time nonterminal legacy entry retains a known flag. A newer entry must not inherit the older entry's flag: a terminal entry
 * clears it, and an open entry leaves acceptance unknown.
 */
const reconcileInheritedActive = (
  merged: TaskCompletion,
  base: TaskCompletion,
  sameTimestamp: boolean
): void => {
  if (typeof base.active === 'boolean' || typeof merged.active !== 'boolean') return;
  if (base.complete === true || base.failed === true) merged.active = false;
  else if (!sameTimestamp) delete merged.active;
};
type ReputationCheckpoint = NonNullable<TraderProgress['reputationCheckpoint']>;
const sameManualCorrection = (left: ReputationCheckpoint, right: ReputationCheckpoint) =>
  left.manual &&
  right.manual &&
  left.timestamp === right.timestamp &&
  left.observedAt === right.observedAt &&
  left.resumedTracking?.at === right.resumedTracking?.at &&
  left.questRewardTracking === right.questRewardTracking;
const unionQuestIds = (left: string[] = [], right: string[] = []) =>
  [...new Set([...left, ...right])].sort();
const mergeRecoveredQuestIds = (left: ReputationCheckpoint, right: ReputationCheckpoint) => {
  const excluded = unionQuestIds(left.excludedHistoricalTaskIds, right.excludedHistoricalTaskIds);
  return {
    ...left,
    completedTaskIds: unionQuestIds(left.completedTaskIds, right.completedTaskIds),
    ...(excluded.length ? { excludedHistoricalTaskIds: excluded } : {}),
    ...(left.resumedTracking
      ? {
          resumedTracking: {
            at: left.resumedTracking.at,
            completedTaskIds: unionQuestIds(
              left.resumedTracking.completedTaskIds,
              right.resumedTracking?.completedTaskIds
            ),
          },
        }
      : {}),
  };
};
const mergeEftCompletionTime = (local: TaskCompletion, remote: TaskCompletion) => {
  const eftCompletedAt = Math.min(
    local.eftCompletedAt ?? Infinity,
    remote.eftCompletedAt ?? Infinity
  );
  return Number.isFinite(eftCompletedAt) ? { eftCompletedAt } : {};
};
const newerCheckpoint = (local: ReputationCheckpoint, remote: ReputationCheckpoint) => {
  const manualDifference = Number(Boolean(local.manual)) - Number(Boolean(remote.manual));
  return (manualDifference || local.timestamp - remote.timestamp) > 0;
};
const newestTraderCorrection = (local: TraderProgress, remote: TraderProgress) => {
  const left = local.reputationCheckpoint;
  const right = remote.reputationCheckpoint;
  if (!left) return remote;
  if (!right) return local;
  return newerCheckpoint(left, right) ? local : remote;
};
const legacyTraderReputation = (local: TraderProgress, remote: TraderProgress) =>
  Math.max(local.reputation || 0, remote.reputation || 0);
const traderReputationFields = ({ reputation, reputationCheckpoint }: TraderProgress) =>
  reputationCheckpoint ? { reputation, reputationCheckpoint } : { reputation };
const mergeTraderObservations = (local: TraderProgress, remote: TraderProgress) => {
  const left = local.reputationCheckpoint;
  const right = remote.reputationCheckpoint;
  if (left && right && local.reputation === remote.reputation && sameManualCorrection(left, right))
    return {
      reputation: local.reputation,
      reputationCheckpoint: mergeRecoveredQuestIds(left, right),
    };
  const chosen = newestTraderCorrection(local, remote);
  return chosen.reputationCheckpoint
    ? traderReputationFields(chosen)
    : { reputation: legacyTraderReputation(local, remote) };
};
const hasOnlyLoyaltyEdit = ({ reputationCheckpoint }: TraderProgress) =>
  reputationCheckpoint?.timestamp === 0 &&
  !reputationCheckpoint.manual &&
  reputationCheckpoint.completedTaskIds.length === 0;
const mergeTraderReputation = (local: TraderProgress, remote: TraderProgress) => {
  if (hasOnlyLoyaltyEdit(local)) return traderReputationFields(remote);
  if (hasOnlyLoyaltyEdit(remote)) return traderReputationFields(local);
  return mergeTraderObservations(local, remote);
};
const mergeTraderLoyalty = (local: TraderProgress, remote: TraderProgress) => {
  const localTime = local.loyaltyUpdatedAt ?? -1;
  const remoteTime = remote.loyaltyUpdatedAt ?? -1;
  if (Math.max(localTime, remoteTime) < 0)
    return {
      level: Math.max(local.level || 1, remote.level || 1),
      ...(local.automaticLoyalty && remote.automaticLoyalty ? { automaticLoyalty: true } : {}),
    };
  const { level, automaticLoyalty, loyaltyUpdatedAt, resumeOnEligibility } =
    localTime > remoteTime ? local : remote;
  return { level, automaticLoyalty, loyaltyUpdatedAt, resumeOnEligibility };
};
/**
 * A start time belongs to one prestige level, so only a side at the merged level can supply it.
 * At that level a set time wins over an unset one: an unset 0 is also every copy's default (guest
 * data, offline devices), so it must not erase a real start time.
 */
export const mergePrestigeStartedAt = (
  local: UserProgressData,
  remote: UserProgressData,
  prestigeLevel: number
): number =>
  [remote, local]
    .filter((side) => (side.prestigeLevel || 0) === prestigeLevel)
    .map((side) => sanitizePrestigeStartedAt(side.prestigeStartedAt))
    .find((time) => time > 0) ?? 0;
export function mergeProgressData(
  local: UserProgressData | undefined,
  remote: UserProgressData | undefined,
  preferNewerCount = false
): UserProgressData {
  local = local ? stripLegacyXpOffset(local) : local;
  remote = remote ? stripLegacyXpOffset(remote) : remote;
  if (!local && !remote) return {} as UserProgressData;
  if (!local) return structuredClone(remote!);
  if (!remote) return structuredClone(local);
  const localEpoch = toProgressEpoch(local);
  const remoteEpoch = toProgressEpoch(remote);
  if (remoteEpoch > localEpoch) {
    warnDroppedStoryChapters(
      'remote',
      local.storyChapters,
      remote.storyChapters,
      localEpoch,
      remoteEpoch
    );
    return { ...structuredClone(remote), progressEpoch: remoteEpoch };
  }
  if (localEpoch > remoteEpoch) {
    warnDroppedStoryChapters(
      'local',
      remote.storyChapters,
      local.storyChapters,
      localEpoch,
      remoteEpoch
    );
    return { ...structuredClone(local), progressEpoch: localEpoch };
  }
  const mergeTaskCompletion = (
    localComp: RawTaskCompletion,
    remoteComp: RawTaskCompletion
  ): TaskCompletion | undefined => {
    const normalizedLocal = normalizeTaskCompletionEntry(localComp);
    const normalizedRemote = normalizeTaskCompletionEntry(remoteComp);
    if (!normalizedLocal) return normalizedRemote;
    if (!normalizedRemote) return normalizedLocal;
    const localTs = normalizedLocal.timestamp ?? 0;
    const remoteTs = normalizedRemote.timestamp ?? 0;
    const base = remoteTs >= localTs ? normalizedRemote : normalizedLocal;
    const other = remoteTs >= localTs ? normalizedLocal : normalizedRemote;
    const merged = { ...other, ...base };
    reconcileInheritedActive(merged, base, localTs === remoteTs);
    const newerExplicitlySetsFalse =
      Object.prototype.hasOwnProperty.call(base, 'complete') && base.complete === false;
    if ((normalizedLocal.complete || normalizedRemote.complete) && !newerExplicitlySetsFalse) {
      merged.complete = true;
    }
    merged.timestamp = Math.max(localTs, remoteTs);
    return { ...merged, ...mergeEftCompletionTime(normalizedLocal, normalizedRemote) };
  };
  const resolveApiUpdate = (
    localUpdate?: ApiUpdateMeta,
    remoteUpdate?: ApiUpdateMeta
  ): ApiUpdateMeta | undefined => {
    const normalizedLocal = normalizeApiUpdateMetaEntry(localUpdate);
    const normalizedRemote = normalizeApiUpdateMetaEntry(remoteUpdate);
    if (!normalizedLocal) return normalizedRemote ?? undefined;
    if (!normalizedRemote) return normalizedLocal;
    return pickApiUpdate(normalizedLocal, normalizedRemote);
  };
  const mergedPrestigeLevel = Math.max(local.prestigeLevel || 0, remote.prestigeLevel || 0);
  const mergedState: UserProgressData = {
    ...local,
    ...remote,
    progressEpoch: localEpoch,
    level: Math.max(local.level || 1, remote.level || 1),
    prestigeLevel: mergedPrestigeLevel,
    prestigeStartedAt: mergePrestigeStartedAt(local, remote, mergedPrestigeLevel),
    displayName: remote.displayName || local.displayName,
    pmcFaction: remote.pmcFaction || local.pmcFaction,
    lastApiUpdate: resolveApiUpdate(local.lastApiUpdate, remote.lastApiUpdate),
    apiUpdateHistory: mergeApiUpdateHistory(local, remote),
    ...mergeManualActivityHistory(local, remote),
    taskCompletions: (() => {
      const allKeys = new Set([
        ...Object.keys(local.taskCompletions || {}),
        ...Object.keys(remote.taskCompletions || {}),
      ]);
      const merged: UserProgressData['taskCompletions'] = {};
      for (const id of allKeys) {
        const resolved = mergeTaskCompletion(
          local.taskCompletions?.[id],
          remote.taskCompletions?.[id]
        );
        if (resolved) {
          merged[id] = resolved;
        }
      }
      return merged;
    })(),
    taskObjectives: mergeCountableObjects(
      local.taskObjectives,
      remote.taskObjectives,
      preferNewerCount
    ),
    achievements: mergeCompletionMap(local.achievements, remote.achievements),
    hideoutModules: mergeCompletionMap(local.hideoutModules, remote.hideoutModules),
    hideoutParts: mergeCountableObjects(local.hideoutParts, remote.hideoutParts, preferNewerCount),
    storyChapters: mergeStoryChapterProgress(local.storyChapters, remote.storyChapters),
    taskAvailability: mergeTaskAvailability(local.taskAvailability, remote.taskAvailability),
    traders: {
      ...local.traders,
      ...remote.traders,
      ...Object.fromEntries(
        Object.entries({ ...local.traders, ...remote.traders }).map(([traderId, trader]) => {
          const localTrader = local.traders?.[traderId];
          const remoteTrader = remote.traders?.[traderId];
          if (localTrader && remoteTrader) {
            return [
              traderId,
              {
                ...mergeTraderLoyalty(localTrader, remoteTrader),
                ...mergeTraderReputation(localTrader, remoteTrader),
              },
            ];
          }
          return [traderId, trader];
        })
      ),
    },
    skills: {
      ...local.skills,
      ...remote.skills,
      ...Object.fromEntries(
        Object.entries({ ...local.skills, ...remote.skills }).map(([skillName, skillLevel]) => {
          const localSkill = local.skills?.[skillName];
          const remoteSkill = remote.skills?.[skillName];
          if (localSkill !== undefined && remoteSkill !== undefined) {
            return [skillName, Math.max(localSkill, remoteSkill)];
          }
          return [skillName, skillLevel];
        })
      ),
    },
    skillOffsets: {
      ...local.skillOffsets,
      ...remote.skillOffsets,
    },
  };
  return Object.fromEntries(
    Object.entries(mergedState).filter(([, value]) => value !== undefined)
  ) as UserProgressData;
}
/**
 * Merges two copies of one mode where `preferred` is the newer copy: unions progress like
 * `mergeProgressData`, but takes single-value fields from `preferred` so its deletions stick.
 */
export const mergePreferringSingleValues = (
  other: UserProgressData,
  preferred: UserProgressData
): UserProgressData => ({
  ...mergeProgressData(other, preferred, true),
  level: preferred.level,
  displayName: preferred.displayName,
  pmcFaction: preferred.pmcFaction,
  skillOffsets: preferred.skillOffsets,
});
