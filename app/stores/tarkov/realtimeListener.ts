import { hasMaterializedProgress } from '@tarkovtracker/progress-contracts/modeProgress';
import { useToastI18n } from '@/composables/useToastI18n';
import { patchProgressState, type UserState } from '@/stores/progressState';
import { blockAccountRecoveryRetentionForOwner } from '@/stores/tarkov/accountRecovery';
import {
  noteRemoteProgressApplied,
  recordAcknowledgedModes,
} from '@/stores/tarkov/acknowledgedModes';
import { maybeNotifyApiUpdate } from '@/stores/tarkov/apiUpdateNotifier';
import { detectDataConflicts } from '@/stores/tarkov/conflictDetection';
import { deepEqual } from '@/stores/tarkov/deepEqual';
import {
  cloneStateSnapshot,
  progressStorageSerializer,
  setActiveProgressWritesBlocked,
} from '@/stores/tarkov/localStorage';
import { isAcknowledgedMetadataEcho } from '@/stores/tarkov/metadataEchoes';
import { liveUpdatesDegraded } from '@/stores/tarkov/progressLiveStatus';
import {
  coerceGameMode,
  hasRetainableModeProgress,
  mergePrestigeStartedAt,
  mergeProgressData,
  toProgressEpoch,
} from '@/stores/tarkov/progressMerge';
import { readWithProgressFreshness } from '@/stores/tarkov/progressPersistence';
import { hasUnsavedProgressChanges } from '@/stores/tarkov/progressSaveStatus';
import { saveSupersededProgressCopy } from '@/stores/tarkov/supersededProgress';
import {
  getLastLocalSyncTime,
  isLikelySelfOriginUpdate,
  SYNC_TIMELINE_SELF_ORIGIN_THRESHOLD_MS,
} from '@/stores/tarkov/syncTimeline';
import {
  hasPlaceholderTaskProgress,
  reconcileModeTaskIdentities,
  retainResolvedTaskIdentities,
  taskAliasesForMode,
} from '@/stores/tarkov/taskIdentityProgress';
import { useMetadataStore } from '@/stores/useMetadata';
import {
  getGameModeSeasonNumber,
  getTrackingGameMode,
  isGameMode,
  type GameMode,
} from '@/utils/constants';
import { logger } from '@/utils/logger';
import {
  createPendingStateTracker,
  type RemoteStateMerge,
  type WithRemoteSnapshot,
} from '@/utils/pendingState';
import {
  sanitizeGameEdition,
  sanitizeOwnedProgressData,
  sanitizeOwnedUserState,
  sanitizeTarkovUid,
} from '@/utils/progressSanitizers';
import {
  createChannelReleaseLatch,
  removeOwnedChannel,
  type OwnedRealtimeChannel,
  isRealtimeBackgroundSuspended,
  isRealtimeSuspended,
  subscribeRealtimeChannel,
} from '@/utils/realtime/channel';
import { startRealtimeRecovery } from '@/utils/realtime/recovery';
import { mergeTaskAvailability } from '@/utils/taskAvailabilityConfirmation';
import type { UserProgressData } from '@/types/progress';
import type { TaskIdAliases } from '@tarkovtracker/progress-contracts/taskIdAliases';
const SYNC_RESUME_DELAY_MS = 1000;
let stopLiveUpdates: (() => void) | null = null;
const stopProgressRecovery = (): void => {
  stopLiveUpdates?.();
  stopLiveUpdates = null;
  liveUpdatesDegraded.value = false;
};
const mayHaveUnacknowledgedLocalChanges = (): boolean =>
  (getRegisteredSyncController()?.hasPendingChanges?.() ?? true) || hasUnsavedProgressChanges();
type ResetRetention = 'not_needed' | 'retained' | 'blocked';
/** Keep unacknowledged edits export-only before a remote reset replaces them. */
const archiveProgressDisplacedByRemoteReset = (
  ownerId: string,
  mode: GameMode,
  local: UserState,
  remoteProgress: UserProgressData
): ResetRetention => {
  if (toProgressEpoch(remoteProgress) <= toProgressEpoch(local[mode])) return 'not_needed';
  if (!hasRetainableModeProgress(local[mode]) || !mayHaveUnacknowledgedLocalChanges()) {
    return 'not_needed';
  }
  return retainRemoteResetCopy(ownerId, mode, local) ? 'retained' : 'blocked';
};
const retainRemoteResetCopy = (ownerId: string, mode: GameMode, local: UserState) => {
  const seasonNumber = mode === 'seasonal' ? (local.seasonalSeasonNumber ?? null) : null;
  return saveSupersededProgressCopy(ownerId, mode, seasonNumber, cloneStateSnapshot(local[mode]));
};
export type SyncControllerHandle = {
  hasPendingChanges?: () => boolean;
  acknowledgeExternalSave?: (saved: UserState) => void;
  requireReconciliation?: () => void;
  captureRemoteMerge?: () => RemoteStateMerge;
  withSnapshot?: WithRemoteSnapshot;
  pause: () => void;
  resume: () => void;
};
type SyncControllerGetter = () => SyncControllerHandle | null;
type TarkovStoreLike = {
  $state: UserState;
  $patch(mutator: (state: UserState) => void): void;
  migrateStoryObjectiveIds(mode?: GameMode): { migrated: number; dropped: number };
};
type RealtimeModeProgress = {
  mode: GameMode;
  progress: UserProgressData;
  hasPrestigeLevel: boolean;
  updateTime: number;
  /** Server `updated_at` as received; identifies the row version in later reads. */
  version: string | null;
  progressTime: number;
  /** Raw candidates live only for this merge; applied and acknowledged state stay bounded. */
  taskAvailability: UserProgressData['taskAvailability'];
};
const reconcileRealtimeMode = (
  local: UserProgressData,
  remote: RealtimeModeProgress,
  reconcile: RemoteStateMerge,
  taskIdAliases: TaskIdAliases | null | undefined
): UserProgressData => {
  const { mode, progress } = remote;
  const localEpoch = toProgressEpoch(local);
  const remoteEpoch = toProgressEpoch(progress);
  const merged = mergeProgressData(local, progress, true);
  if (localEpoch === remoteEpoch) {
    // Editable scalars accept remote corrections; the three-way merge preserves pending edits.
    merged.level = progress.level;
    merged.prestigeLevel = resolveRemotePrestigeLevel(remote, merged.prestigeLevel);
    // The start time belongs to the level that was kept, which may not be the merge's maximum.
    merged.prestigeStartedAt = mergePrestigeStartedAt(local, progress, merged.prestigeLevel);
    merged.taskAvailability = mergeTaskAvailability(
      local.taskAvailability,
      remote.taskAvailability
    );
  }
  const aliases = taskAliasesForMode(taskIdAliases, mode);
  const resolved = reconcileModeTaskIdentities(
    merged,
    { ...progress, taskAvailability: remote.taskAvailability },
    local,
    aliases
  );
  const pending = reconcile({ [mode]: progress }, { [mode]: resolved }, localEpoch >= remoteEpoch)[
    mode
  ] as UserProgressData;
  return retainResolvedTaskIdentities(pending, resolved, aliases);
};
type LegacyProgressMetadata = {
  metadata_write_id?: string | null;
  current_game_mode?: string;
  game_edition?: number;
  tarkov_uid?: number | null;
  updated_at?: string | null;
};
let syncControllerGetter: SyncControllerGetter = () => null;
let realtimeChannel: OwnedRealtimeChannel | null = null;
const channelRelease = createChannelReleaseLatch();
/**
 * Bumped synchronously by every setup and teardown. A newer request supersedes an
 * older one before either request reaches its next await, so unrelated topics do
 * not wait behind a slow leave from the previous user.
 */
let listenerGeneration = 0;
let syncResumeTimer: ReturnType<typeof setTimeout> | null = null;
let pausedSyncController: SyncControllerHandle | null = null;
/**
 * Set when a remote reset could not be applied because the changes it displaces could not be
 * retained. Sync stays paused so those older changes cannot overwrite the reset in the cloud.
 */
let heldForUnretainedRemoteReset = false;
/** Reads and merges the current remote snapshot for the joined channel; rejects if unreadable. */
let activeSnapshotRefresh: (() => Promise<void>) | null = null;
/**
 * Merges the latest remote progress into pending local changes before a retry uploads them.
 * Without a listener nothing merges changes made elsewhere, so the retry must not upload.
 */
export const reconcileRemoteSnapshot = (): Promise<void> =>
  activeSnapshotRefresh
    ? activeSnapshotRefresh()
    : Promise.reject(new Error('Remote progress snapshot reader unavailable'));
export const registerSyncControllerGetter = (getter: SyncControllerGetter): void => {
  syncControllerGetter = getter;
};
export const getRegisteredSyncController = (): SyncControllerHandle | null =>
  syncControllerGetter();
const parseRealtimeUpdateTime = (value: unknown): number => {
  const parsed = typeof value === 'string' ? Date.parse(value) : Number.NaN;
  return Number.isNaN(parsed) ? Date.now() : parsed;
};
const isMaterializedActiveModeRow = (
  row: Record<string, unknown>
): row is Record<string, unknown> & { game_mode: GameMode } =>
  isGameMode(row.game_mode) &&
  row.season_number === getGameModeSeasonNumber(row.game_mode) &&
  hasMaterializedProgress(row.progress_data);
const parseProgressTime = (value: unknown): number => {
  const parsed = typeof value === 'string' ? Date.parse(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : 0;
};
const resolveRemotePrestigeLevel = (remote: RealtimeModeProgress, fallback: number): number =>
  remote.hasPrestigeLevel ? remote.progress.prestigeLevel : fallback;
type ModeProgressPayload = { new: unknown; snapshot?: true };
/**
 * PostgreSQL now() is transaction-stable. Realtime events may reflect an intermediate write
 * with the same timestamp as a later write that was missed. Only a committed snapshot can
 * establish a version safe to omit; a live event invalidates that cached version.
 */
const settledRowVersion = (snapshot: true | undefined, updatedAt: unknown): string | null =>
  snapshot === true && typeof updatedAt === 'string' ? updatedAt : null;
const parseRealtimeModeProgress = ({
  new: value,
  snapshot,
}: ModeProgressPayload): RealtimeModeProgress | null => {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (!isMaterializedActiveModeRow(row)) return null;
  const prestigeLevel = (row.progress_data as Partial<UserProgressData>).prestigeLevel;
  return {
    mode: row.game_mode,
    progress: sanitizeOwnedProgressData(row.progress_data),
    hasPrestigeLevel: Number.isFinite(prestigeLevel),
    taskAvailability: (row.progress_data as UserProgressData).taskAvailability,
    updateTime: parseRealtimeUpdateTime(row.updated_at),
    version: settledRowVersion(snapshot, row.updated_at),
    progressTime: parseProgressTime(row.progress_updated_at),
  };
};
const buildLegacyMetadataState = (
  remoteData: LegacyProgressMetadata,
  localState: UserState
): UserState => ({
  currentGameMode: remoteData.current_game_mode
    ? getTrackingGameMode(coerceGameMode(remoteData.current_game_mode))
    : localState.currentGameMode,
  gameEdition:
    remoteData.game_edition === undefined
      ? localState.gameEdition
      : sanitizeGameEdition(remoteData.game_edition),
  tarkovUid:
    remoteData.tarkov_uid === undefined
      ? localState.tarkovUid
      : sanitizeTarkovUid(remoteData.tarkov_uid),
  pvp: localState.pvp,
  pve: localState.pve,
  seasonal: localState.seasonal,
  seasonalSeasonNumber: localState.seasonalSeasonNumber,
});
const pauseRegisteredSyncController = (): void => {
  const controller = getRegisteredSyncController();
  if (!controller) return;
  controller.pause();
  pausedSyncController = controller;
};
const scheduleSyncResume = (): void => {
  if (syncResumeTimer) clearTimeout(syncResumeTimer);
  syncResumeTimer = setTimeout(() => {
    syncResumeTimer = null;
    if (heldForUnretainedRemoteReset) return;
    pausedSyncController?.resume();
    pausedSyncController = null;
  }, SYNC_RESUME_DELAY_MS);
};
/** Keeps the displaced local changes and the reset both unapplied until the next session. */
const holdUnretainedRemoteReset = (mode: GameMode, ownerId: string): void => {
  logger.error('[TarkovStore] Could not retain progress displaced by a remote reset', { mode });
  blockAccountRecoveryRetentionForOwner(ownerId);
  setActiveProgressWritesBlocked(true);
  heldForUnretainedRemoteReset = true;
  pauseRegisteredSyncController();
};
const notifyModeConflict = (
  conflicts: ReturnType<typeof detectDataConflicts>,
  apiUpdateHandled: boolean,
  updateTime: number,
  toastI18n: ReturnType<typeof useToastI18n>
): void => {
  if (conflicts.hasConflict && !apiUpdateHandled && !isLikelySelfOriginUpdate(updateTime)) {
    toastI18n.showProgressMerged(conflicts.conflictCount);
  }
};
const notifyAppliedModeUpdate = (
  mode: GameMode,
  retention: ResetRetention,
  conflicts: ReturnType<typeof detectDataConflicts>,
  apiUpdateHandled: boolean,
  updateTime: number,
  toastI18n: ReturnType<typeof useToastI18n>
): void => {
  if (retention === 'retained') {
    toastI18n.showRemoteResetRecovery(mode, 'retained');
    return;
  }
  notifyModeConflict(conflicts, apiUpdateHandled, updateTime, toastI18n);
};
const shouldIgnoreModeProgressUpdate = (
  mode: GameMode,
  updateTime: number,
  nextProgress: UserProgressData,
  localProgress: UserProgressData
): boolean => {
  const stateUnchanged = deepEqual(nextProgress, localProgress);
  if (!stateUnchanged) return false;
  if (isLikelySelfOriginUpdate(updateTime)) {
    logger.debug('[TarkovStore] Ignoring mode realtime update - likely self-origin', {
      mode,
      threshold: SYNC_TIMELINE_SELF_ORIGIN_THRESHOLD_MS,
    });
  } else {
    logger.debug('[TarkovStore] Mode realtime update matches local state; skipping patch', {
      mode,
    });
  }
  return true;
};
const shouldIgnoreLegacyMetadataUpdate = (
  updateTime: number,
  nextState: UserState,
  localState: UserState
): boolean => {
  if (!deepEqual(nextState, localState)) return false;
  if (isLikelySelfOriginUpdate(updateTime)) {
    logger.debug('[TarkovStore] Ignoring realtime update - likely self-origin', {
      threshold: SYNC_TIMELINE_SELF_ORIGIN_THRESHOLD_MS,
      timeSinceLastSync: updateTime - getLastLocalSyncTime(),
    });
  } else {
    logger.debug('[TarkovStore] Realtime update matches local state; skipping patch');
  }
  return true;
};
const isStillSignedInAs = (currentUserId: string): boolean => {
  const { $supabase } = useNuxtApp();
  return $supabase.user.loggedIn === true && $supabase.user.id === currentUserId;
};
const progressTopic = (userId: string) => `user_progress_${userId}`;
/**
 * Fails the snapshot read on any error that means data is missing.
 *
 * `PGRST116` is PostgREST's "no rows" for a `.single()` read: a user who has no
 * legacy `user_progress` row is a normal state, not a read failure.
 */
const assertSnapshotReadable = (
  metadataError: { code?: string } | null,
  modesError: { message: string } | null
): void => {
  if (modesError) throw modesError;
  if (metadataError && metadataError.code !== 'PGRST116') throw metadataError;
};
/**
 * Returns whether a setup still owns the current user and generation.
 *
 * Setup and teardown increment the generation synchronously, before awaiting
 * channel removal or subscription acknowledgement.
 */
const stillOwnsSetup = (currentUserId: string, generation: number): boolean =>
  generation === listenerGeneration && isStillSignedInAs(currentUserId);
/**
 * Releases a channel and records its leave until the topic is free to rejoin.
 *
 * `RealtimeClient.channel()` hands back the still-leaving channel until
 * `phx_leave` settles and `subscribe()` only rejoins a closed channel, so the
 * same-topic setup must wait for this promise. Different topics can continue
 * independently.
 */
const releaseProgressChannel = (owned: OwnedRealtimeChannel): Promise<boolean> => {
  if (realtimeChannel === owned) realtimeChannel = null;
  const removal = removeOwnedChannel(owned, 'TarkovStore');
  channelRelease.hold(owned, removal);
  return channelRelease.release(owned.topic);
};
/**
 * Releases the channel a new setup is replacing.
 *
 * A different user's topic can keep leaving in the background, but rejoining the
 * same topic has to wait for that leave to finish.
 *
 * @returns `false` when the topic this setup needs may still be occupied.
 */
const releasePreviousProgressChannel = async (
  previousChannel: OwnedRealtimeChannel,
  currentUserId: string
): Promise<boolean> => {
  realtimeChannel = null;
  const leftCleanly = releaseProgressChannel(previousChannel);
  if (previousChannel.topic !== progressTopic(currentUserId)) return true;
  return await leftCleanly;
};
const prepareProgressTopic = async (
  currentUserId: string,
  generation: number
): Promise<boolean> => {
  const previousChannel = realtimeChannel;
  if (previousChannel && !(await releasePreviousProgressChannel(previousChannel, currentUserId))) {
    return false;
  }
  if (!(await channelRelease.release(progressTopic(currentUserId)))) return false;
  return stillOwnsSetup(currentUserId, generation);
};
/** The signed-in user id this setup belongs to, or `null` when signed out. */
const resolveActiveUserId = (user: { id: string | null; loggedIn: boolean }): string | null =>
  user.loggedIn && user.id ? user.id : null;
/**
 * Publishes channel ownership so a newer setup can tear this channel down
 * instead of creating a duplicate subscription.
 *
 * Deliberately synchronous: it must run in the same segment as the `subscribe()`
 * call that follows. An await between the two would let a teardown remove or
 * replace this channel after it was published but before it joined, leaving an
 * orphaned subscription that later ownership checks can no longer clean up,
 * because `realtimeChannel` would already point at the newer owner.
 *
 * @returns `false` when this setup was superseded before it could publish; the
 *   caller still owns releasing `owned`.
 */
const claimProgressChannel = (
  owned: OwnedRealtimeChannel,
  currentUserId: string,
  generation: number
): boolean => {
  if (!stillOwnsSetup(currentUserId, generation)) return false;
  realtimeChannel = owned;
  return true;
};
const setupStillOwnsChannel = (
  owned: OwnedRealtimeChannel,
  currentUserId: string,
  generation: number
): boolean => stillOwnsSetup(currentUserId, generation) && realtimeChannel === owned;
/**
 * Starts listener setup immediately and lets the newest request win.
 *
 * A setup suspends only across a channel leave. The
 * generation check invalidates stale work at every asynchronous boundary while
 * the release latch only blocks a rejoin of the same topic.
 */
export function setupRealtimeListener(tarkovStore: TarkovStoreLike): Promise<void> {
  const generation = ++listenerGeneration;
  stopProgressRecovery();
  activeSnapshotRefresh = null;
  return runSetupRealtimeListener(tarkovStore, generation);
}
async function runSetupRealtimeListener(
  tarkovStore: TarkovStoreLike,
  generation: number
): Promise<void> {
  const { $supabase } = useNuxtApp();
  const metadataStore = useMetadataStore();
  const toastI18n = useToastI18n();
  const currentUserId = resolveActiveUserId($supabase.user);
  if (!currentUserId) return;
  if (!(await prepareProgressTopic(currentUserId, generation))) return;
  const fallbackTracker = createPendingStateTracker(() => tarkovStore.$state);
  const captureRemoteMerge = () =>
    getRegisteredSyncController()?.captureRemoteMerge?.() ?? fallbackTracker.capture();
  const latestModeUpdateTimes = new Map<GameMode, number>();
  const acceptModeUpdate = (mode: GameMode, updateTime: number): boolean => {
    const latestUpdateTime = latestModeUpdateTimes.get(mode);
    if (latestUpdateTime !== undefined && updateTime < latestUpdateTime) return false;
    latestModeUpdateTimes.set(mode, updateTime);
    return true;
  };
  /**
   * Row versions already merged into this listener's store. Reconnect reads omit them, so an
   * unchanged mode is not downloaded again.
   */
  const mergedVersions = new Map<GameMode, string>();
  const recordMergedVersion = ({ mode, version }: RealtimeModeProgress): void => {
    if (version === null) mergedVersions.delete(mode);
    else mergedVersions.set(mode, version);
  };
  let latestLegacyMetadataUpdateTime: number | undefined;
  const acceptLegacyMetadataUpdate = (updateTime: number): boolean => {
    if (
      latestLegacyMetadataUpdateTime !== undefined &&
      updateTime < latestLegacyMetadataUpdateTime
    ) {
      logger.debug('[TarkovStore] Ignoring out-of-order legacy metadata update', {
        latestUpdateTime: latestLegacyMetadataUpdateTime,
        updateTime,
      });
      return false;
    }
    latestLegacyMetadataUpdateTime = updateTime;
    return true;
  };
  const isCurrentRealtimeUser = () => stillOwnsSetup(currentUserId, generation);
  logger.debug('[TarkovStore] Setting up realtime listener for multi-device sync');
  const handleProgressChange = (
    payload: { new: unknown; old: unknown },
    reconcile?: RemoteStateMerge
  ) => {
    if (!isCurrentRealtimeUser()) return;
    const remoteData = payload.new as LegacyProgressMetadata;
    const updateTime = parseRealtimeUpdateTime(remoteData.updated_at);
    const localState = sanitizeOwnedUserState(tarkovStore.$state);
    const remoteState = buildLegacyMetadataState(remoteData, localState);
    const remoteMetadata = {
      currentGameMode: remoteState.currentGameMode,
      gameEdition: remoteState.gameEdition,
      tarkovUid: remoteState.tarkovUid,
    };
    // Even an acknowledged echo advances the watermark so older foreign metadata stays rejected.
    if (!acceptLegacyMetadataUpdate(updateTime)) return;
    // Retired writes must not reconcile, persist freshness, or patch the acknowledged state.
    if (isAcknowledgedMetadataEcho(remoteData.metadata_write_id, remoteMetadata)) return;
    const metadata = (reconcile ?? captureRemoteMerge())(remoteMetadata);
    const nextState = { ...localState, ...metadata } as UserState;
    progressStorageSerializer.acceptRemote({
      state: localState,
      userId: currentUserId,
      remote: remoteMetadata,
      next: nextState,
      updatedAtByMode: {},
      metadataTimestamp: updateTime,
    });
    noteRemoteProgressApplied({
      remote: remoteMetadata,
      applied: metadata,
      metadataWriteId: remoteData.metadata_write_id,
    });
    if (shouldIgnoreLegacyMetadataUpdate(updateTime, nextState, localState)) return;
    const isLikelySelfOrigin = isLikelySelfOriginUpdate(updateTime);
    logger.debug('[TarkovStore] Remote metadata update detected, applying changes', {
      isLikelySelfOrigin,
    });
    pauseRegisteredSyncController();
    patchProgressState(tarkovStore, nextState);
    scheduleSyncResume();
  };
  const applyModeProgressChange = (
    remote: RealtimeModeProgress,
    reconcile: RemoteStateMerge,
    taskIdAliases: TaskIdAliases | null | undefined
  ) => {
    const { mode, progress: remoteProgress, updateTime } = remote;
    if (!acceptOwnedModeUpdate(remote)) return;
    const localState = sanitizeOwnedUserState(tarkovStore.$state);
    const retention = archiveProgressDisplacedByRemoteReset(
      currentUserId,
      mode,
      localState,
      remoteProgress
    );
    if (retention === 'blocked') {
      holdUnretainedRemoteReset(mode, currentUserId);
      toastI18n.showRemoteResetRecovery(mode, 'blocked');
      return;
    }
    const nextProgress = reconcileRealtimeMode(localState[mode], remote, reconcile, taskIdAliases);
    progressStorageSerializer.acceptRemote({
      state: localState,
      userId: currentUserId,
      remote: { [mode]: remoteProgress },
      next: { [mode]: nextProgress },
      updatedAtByMode: {
        [mode]: remote.progressTime,
      },
    });
    // The server now holds this copy, so a later local revert to the old copy is still sent.
    recordAcknowledgedModes(currentUserId, { [mode]: remoteProgress });
    noteRemoteProgressApplied({
      remote: { [mode]: remoteProgress },
      applied: { [mode]: nextProgress },
    });
    recordMergedVersion(remote);
    if (shouldIgnoreModeProgressUpdate(mode, updateTime, nextProgress, localState[mode])) return;
    const conflicts = detectDataConflicts(localState[mode], remoteProgress);
    const apiUpdateHandled = maybeNotifyApiUpdate(
      mode,
      remoteProgress,
      metadataStore,
      updateTime,
      toastI18n
    );
    pauseRegisteredSyncController();
    tarkovStore.$patch((state) => {
      state[mode] = nextProgress;
    });
    // The merge is a union of both sides' objective ids, so a device that has not upgraded can
    // reintroduce ids the overlay retired. Reconcile the merged mode before sync resumes.
    tarkovStore.migrateStoryObjectiveIds(mode);
    scheduleSyncResume();
    notifyAppliedModeUpdate(mode, retention, conflicts, apiUpdateHandled, updateTime, toastI18n);
  };
  const acceptOwnedModeUpdate = ({ mode, updateTime }: RealtimeModeProgress): boolean =>
    isCurrentRealtimeUser() && acceptModeUpdate(mode, updateTime);
  const requiresTaskIdAliases = (remote: RealtimeModeProgress): boolean =>
    metadataStore.taskIdAliases === undefined &&
    (hasPlaceholderTaskProgress(remote.progress, remote.taskAvailability) ||
      hasPlaceholderTaskProgress(tarkovStore.$state[remote.mode]));
  const handleModeProgressChange = (
    payload: ModeProgressPayload,
    reconcile = captureRemoteMerge(),
    isCurrent = isCurrentRealtimeUser
  ): void | Promise<void> => {
    if (!isCurrent()) return;
    const remote = parseRealtimeModeProgress(payload);
    if (!remote) return;
    if (!requiresTaskIdAliases(remote))
      return applyModeProgressChange(remote, reconcile, metadataStore.taskIdAliases);
    return metadataStore.loadTaskIdAliases().then((aliases) => {
      if (isCurrent()) applyModeProgressChange(remote, reconcile, aliases);
    });
  };
  const client = $supabase.client;
  const topic = progressTopic(currentUserId);
  const createProgressChannel = () => {
    const channel = client.channel(topic, { config: { private: true } });
    const acceptsPayload = () =>
      channel === owned.channel && !replacing && !isRealtimeSuspended(client.realtime);
    return channel
      .on(
        'postgres_changes' as const,
        {
          event: 'INSERT',
          schema: 'public',
          table: 'user_progress',
          filter: `user_id=eq.${currentUserId}`,
        },
        (payload) => {
          if (acceptsPayload()) handleProgressChange(payload);
        }
      )
      .on(
        'postgres_changes' as const,
        {
          event: '*',
          schema: 'public',
          table: 'user_game_mode_progress',
          filter: `user_id=eq.${currentUserId}`,
        },
        (payload) => {
          if (!acceptsPayload()) return;
          const pending = handleModeProgressChange(payload, undefined, acceptsPayload);
          if (pending) {
            void pending.catch((error: unknown) => {
              if (!acceptsPayload()) return;
              logger.warn(
                '[TarkovStore] Could not load task identities for realtime progress',
                error
              );
              recovery.requestRefresh();
            });
          }
        }
      )
      .on(
        'postgres_changes' as const,
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'user_progress',
          filter: `user_id=eq.${currentUserId}`,
        },
        (payload) => {
          if (acceptsPayload()) handleProgressChange(payload);
        }
      );
  };
  let refreshGeneration = 0;
  // The refresh is stale once a newer reconnect starts, the user changes, or the
  // socket is suspended.
  const isBackgroundSuspended = () => isRealtimeBackgroundSuspended(client.realtime);
  const snapshotIsStale = (request: number): boolean =>
    !isCurrentRealtimeUser() || request !== refreshGeneration || isBackgroundSuspended();
  /** Stays set until an unfiltered read merges, even if a newer refresh supersedes the first one. */
  let fullReadNeeded = false;
  const mergedVersionFilters = (): string[] =>
    fullReadNeeded
      ? []
      : [...mergedVersions].map(
          ([mode, version]) => `game_mode.neq.${mode},updated_at.neq."${version}"`
        );
  const readProgressSnapshotRows = (signal: AbortSignal, omitted: string[]) =>
    Promise.all([
      client
        .from('user_progress')
        .select('current_game_mode,game_edition,tarkov_uid,updated_at')
        .abortSignal(signal)
        .eq('user_id', currentUserId)
        .single(),
      readWithProgressFreshness((includeFreshness) => {
        const query = client.from('user_game_mode_progress');
        const rows = includeFreshness
          ? query
              .select('game_mode,season_number,progress_data,updated_at,progress_updated_at')
              .abortSignal(signal)
              .eq('user_id', currentUserId)
          : query
              .select('game_mode,season_number,progress_data,updated_at')
              .abortSignal(signal)
              .eq('user_id', currentUserId);
        // Repeated `or` filters combine with AND, so each one leaves out a single merged row.
        for (const filter of omitted) rows.or(filter);
        return rows;
      }),
    ]);
  const snapshotRequests = new Set<AbortController>();
  // A failed fallback read must release the save controller's snapshot barrier.
  const readBoundedSnapshot = async (omitted: string[]) => {
    const abort = new AbortController();
    snapshotRequests.add(abort);
    const timeout = setTimeout(() => abort.abort(), 15_000);
    let rejectAbort: () => void;
    const cancelled = new Promise<never>((_resolve, reject) => {
      rejectAbort = () => reject(new Error('Progress snapshot cancelled or timed out'));
      abort.signal.addEventListener('abort', rejectAbort, { once: true });
    });
    try {
      return await Promise.race([readProgressSnapshotRows(abort.signal, omitted), cancelled]);
    } finally {
      abort.signal.removeEventListener('abort', rejectAbort!);
      clearTimeout(timeout);
      snapshotRequests.delete(abort);
    }
  };
  const applySnapshotMetadata = (metadataRow: unknown, reconcile: RemoteStateMerge) => {
    if (metadataRow) handleProgressChange({ new: metadataRow, old: null }, reconcile);
  };
  const applySnapshotModes = async (
    modeRows: { game_mode: string }[] | null,
    reconcile: RemoteStateMerge,
    request: number
  ) => {
    for (const row of modeRows ?? []) {
      const applied = handleModeProgressChange(
        { new: row, snapshot: true },
        reconcile,
        () => !snapshotIsStale(request)
      );
      if (applied) await applied;
    }
  };
  /** Resolves true only when this request's snapshot was merged. */
  const readSnapshot = async (reconcile: RemoteStateMerge, request: number): Promise<boolean> => {
    if (snapshotIsStale(request)) return false;
    const omitted = mergedVersionFilters();
    const [metadata, modes] = await readBoundedSnapshot(omitted);
    if (snapshotIsStale(request)) return false;
    assertSnapshotReadable(metadata.error, modes.error);
    applySnapshotMetadata(metadata.data, reconcile);
    await applySnapshotModes(modes.data, reconcile, request);
    if (snapshotIsStale(request)) return false;
    fullReadNeeded &&= omitted.length > 0;
    return true;
  };
  let latestRefresh: Promise<boolean> = Promise.resolve(false);
  const runSnapshotRefresh = (): Promise<boolean> => {
    const request = ++refreshGeneration;
    const read = (reconcile: RemoteStateMerge) => readSnapshot(reconcile, request);
    const controller = getRegisteredSyncController();
    latestRefresh = controller?.withSnapshot
      ? controller.withSnapshot(read)
      : read(captureRemoteMerge());
    return latestRefresh;
  };
  /**
   * A retry waits for any newer refresh that superseded its own, and rejects unless a snapshot
   * was merged (for example while the socket is suspended), so it never uploads unmerged state.
   */
  const mergeSnapshot = async (): Promise<void> => {
    let refresh = runSnapshotRefresh();
    let merged = await refresh;
    while (refresh !== latestRefresh) {
      refresh = latestRefresh;
      merged = await refresh;
    }
    if (!merged) throw new Error('Remote progress snapshot unavailable');
  };
  let owned = { channel: createProgressChannel(), client, topic } satisfies OwnedRealtimeChannel;
  let leaving: Promise<boolean> | undefined;
  let replacing = false;
  // Claim ownership and subscribe in one synchronous segment so teardown cannot
  // remove the channel between publishing it and starting the join.
  if (!claimProgressChannel(owned, currentUserId, generation)) {
    await releaseProgressChannel(owned);
    return;
  }
  // A retry follows an uncertain write, so it rereads every mode.
  activeSnapshotRefresh = () => {
    fullReadNeeded = true;
    return mergeSnapshot();
  };
  const recovery: ReturnType<typeof startRealtimeRecovery> = startRealtimeRecovery({
    refresh: mergeSnapshot,
    reconnect: async () => {
      replacing = true;
      if (!leaving) {
        leaving = removeOwnedChannel(owned, 'TarkovStore');
        channelRelease.hold(owned, leaving);
        const attempted = leaving;
        void attempted.then((clean) => {
          if (!clean && leaving === attempted) leaving = undefined;
        });
      }
      let timeout: ReturnType<typeof setTimeout>;
      const deadline = new Promise<boolean>((resolve) => {
        timeout = setTimeout(() => resolve(false), 15_000);
      });
      const clean = await Promise.race([leaving, deadline]).finally(() => clearTimeout(timeout));
      if (!setupStillOwnsChannel(owned, currentUserId, generation)) return;
      if (!clean) throw new Error('Closed progress channel has not left cleanly');
      owned = { channel: createProgressChannel(), client, topic };
      realtimeChannel = owned;
      leaving = undefined;
      replacing = false;
      subscribeOwnedChannel();
    },
    isCurrent: () => setupStillOwnsChannel(owned, currentUserId, generation),
    isSuspended: isBackgroundSuspended,
    onDegraded: (degraded) => {
      liveUpdatesDegraded.value = degraded;
    },
  });
  stopLiveUpdates = () => {
    recovery.stop();
    for (const request of snapshotRequests) request.abort();
  };
  const subscribeOwnedChannel = () => {
    const subscribing = owned;
    try {
      subscribeRealtimeChannel(client.realtime, subscribing.channel, (status, error) => {
        if (replacing || !setupStillOwnsChannel(subscribing, currentUserId, generation)) return;
        recovery.onStatus(status, error);
      });
    } catch (error) {
      recovery.onStatus('CLOSED', error instanceof Error ? error : new Error(String(error)));
    }
  };
  subscribeOwnedChannel();
}
/**
 * Removes the channel and stops its timers. Bumping the generation invalidates
 * setup work that is awaiting a leave or subscription acknowledgement.
 */
async function teardownProgressChannel(): Promise<void> {
  listenerGeneration += 1;
  stopProgressRecovery();
  activeSnapshotRefresh = null;
  if (realtimeChannel) {
    // Remove through the client that created the channel: `$supabase.client` is
    // replaced once background initialization completes.
    const owned = realtimeChannel;
    realtimeChannel = null;
    await releaseProgressChannel(owned);
    logger.debug('[TarkovStore] Cleaned up realtime listener');
  }
  if (syncResumeTimer) {
    clearTimeout(syncResumeTimer);
    syncResumeTimer = null;
  }
  heldForUnretainedRemoteReset = false;
  if (pausedSyncController) {
    pausedSyncController.resume();
    pausedSyncController = null;
  }
}
/**
 * Public teardown: removes the channel and cancels any setup still in flight.
 *
 * Bumping the generation before awaiting removal prevents a setup suspended
 * across an asynchronous boundary from recreating the channel afterwards.
 */
export async function cleanupRealtimeListener(): Promise<void> {
  await teardownProgressChannel();
}
