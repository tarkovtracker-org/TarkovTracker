import { defaultState, type UserState } from '@/stores/progressState';
import {
  acknowledgeHistoricalReconciliation,
  blockAccountRecoveryRetentionForOwner,
  preserveForeignActiveCopy,
} from '@/stores/tarkov/accountRecovery';
import {
  clearAcknowledgedModes,
  recordAcknowledgedMetadata,
  recordAcknowledgedModes,
} from '@/stores/tarkov/acknowledgedModes';
import { deepEqual } from '@/stores/tarkov/deepEqual';
import {
  clearActiveProgressStorage,
  cloneStateSnapshot,
  patchStoreState,
  persistActiveProgressValue,
  progressStorageSerializer,
  readPersistedProgressState,
  rebaseLiveProgressEdits,
  safeGetItem,
  sameSyncedProgress,
  setActiveProgressWritesBlocked,
  type PersistedProgressSnapshot,
} from '@/stores/tarkov/localStorage';
import {
  coerceGameMode,
  hasProgress,
  hasRetainableModeProgress,
  toProgressEpoch,
} from '@/stores/tarkov/progressMerge';
import {
  loadModeProgress,
  syncProgressState,
  type ModeProgressClient,
} from '@/stores/tarkov/progressPersistence';
import { getStoryProgressScore, resolveInitialSyncState } from '@/stores/tarkov/resetEngine';
import { saveSupersededProgressCopy } from '@/stores/tarkov/supersededProgress';
import { recordLocalSyncTime } from '@/stores/tarkov/syncTimeline';
import {
  canonicalAvailabilityCandidates,
  hasPlaceholderTaskProgress,
  reconcileUserTaskIdentities,
  taskAliasesForMode,
} from '@/stores/tarkov/taskIdentityProgress';
import { delay } from '@/utils/async';
import {
  ACTIVE_SEASON_NUMBER,
  GAME_MODES,
  GAME_MODE_VALUES,
  getTrackingGameMode,
  type GameMode,
} from '@/utils/constants';
import { logger } from '@/utils/logger';
import { isProgressPayloadTooLarge } from '@/utils/progressPayloadDiagnostics';
import {
  hasDeprecatedTarkovDevProfileData,
  sanitizeGameEdition,
  sanitizeOwnedUserState,
  sanitizeTarkovUid,
} from '@/utils/progressSanitizers';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import { mergeTaskAvailability, type ConfirmationMap } from '@/utils/taskAvailabilityConfirmation';
import { parseUserScopedStorage } from '@/utils/userScopedStorage';
import type { LocalIgnoredReason, UseToastI18nReturn } from '@/composables/useToastI18n';
import type { StartupOwnershipGuard } from '@/stores/tarkov/startupOwnership';
import type { UserProgressData } from '@/types/progress';
import type { SupabaseUser } from '@/types/supabase-plugin';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { TaskIdAliases } from '@tarkovtracker/progress-contracts/taskIdAliases';
const ISSUE_71_ACCOUNT_AGE_THRESHOLD_MS = 5000;
const LOAD_RETRY_COUNT = 3;
const LOAD_RETRY_DELAY_MS = 500;
const NO_ROWS_ERROR_CODE = 'PGRST116';
export type StartupLoadResult = {
  hadRemoteData: boolean;
  /** Baseline for retained intent: cloud defaults without any rows, or the state edits followed. */
  initialAcknowledgedState?: UserState;
  /** The player edited progress while the load ran; those edits still need an upload. */
  hasUnsavedEdits: boolean;
  /** Local progress was uploaded to an account with no cloud record. */
  migratedLocalState: boolean;
  needsRemoteCleanup: boolean;
  ok: boolean;
};
type ProgressStore = { $state: UserState; $patch(mutator: (state: UserState) => void): void };
export type StartupLoadContext = {
  store: ProgressStore;
  client: SupabaseClient;
  userId: string;
  account: Pick<SupabaseUser, 'createdAt' | 'providers'>;
  isCurrent: StartupOwnershipGuard;
  preservedSnapshots: readonly (PersistedProgressSnapshot | null)[];
  selectPreservedSnapshot: (ledger?: TaskIdAliases | null) => PersistedProgressSnapshot | null;
  notifyLocalIgnored: (reason: LocalIgnoredReason) => void;
  notifyRemoteResetRecovery: UseToastI18nReturn['showRemoteResetRecovery'];
  showLoadFailed: () => void;
  readTaskIdAliases: (
    needsAliases: () => boolean
  ) => TaskIdAliases | null | undefined | Promise<TaskIdAliases | null>;
};
type LocalStartupContext = StartupLoadContext & {
  preservedSnapshot: PersistedProgressSnapshot | null;
};
type StartupResolutionContext = StartupLoadContext & {
  edits: StartupEdits;
  taskIdAliases?: TaskIdAliases | null;
};
type UserProgressRow = {
  current_game_mode: string | null;
  game_edition: number | null;
  tarkov_uid: number | null;
  updated_at: string | null;
};
type QueryError = { code?: string; message?: string } | null;
type LocalMeta = {
  storedUserId: string | null;
  timestamp: number | null;
  metadataTimestamp?: number;
  modeTimestamps?: Partial<Record<GameMode, number>>;
} | null;
type LocalProgress = {
  meta: LocalMeta;
  state: UserState;
  hasProgress: boolean;
  shouldPersistSanitized: boolean;
  confirmationCandidates?: PersistedProgressSnapshot['confirmationCandidates'];
};
type ModeProgressResult = Awaited<ReturnType<typeof loadModeProgress>>;
type RemoteProgress = {
  row: UserProgressRow | null;
  modes: ModeProgressResult;
  state: UserState;
};
type Resolution = { state: UserState | null; needsRemoteCleanup: boolean; migrated?: boolean };
const FAILED: StartupLoadResult = {
  hadRemoteData: false,
  hasUnsavedEdits: false,
  migratedLocalState: false,
  needsRemoteCleanup: false,
  ok: false,
};
/** Thrown when a newer startup or auth change supersedes this one; never an active failure. */
class StartupSuperseded extends Error {}
const ensureCurrent = (ctx: StartupLoadContext): void => {
  if (!ctx.isCurrent()) throw new StartupSuperseded();
};
const assignProgress = (store: ProgressStore, next: UserState): void =>
  store.$patch((state) => {
    state.currentGameMode = getTrackingGameMode(next.currentGameMode);
    state.gameEdition = next.gameEdition;
    state.tarkovUid = next.tarkovUid;
    state.pvp = next.pvp;
    state.pve = next.pve;
    state.seasonal = next.seasonal;
  });
/**
 * The UI stays editable while startup awaits the cloud, but startup resolves the progress it
 * captured beforehand. Every accepted state goes through here so later edits are replayed onto
 * it, and the remaining difference from the accepted state is known to need an upload.
 */
const trackStartupEdits = (store: ProgressStore) => {
  let accepted = cloneStateSnapshot(store.$state);
  const rebase = (next: UserState): UserState =>
    rebaseLiveProgressEdits(next, accepted, store.$state);
  return {
    rebase,
    /** `apply` receives the state to store: `next` with any edits made since the last accept. */
    accept: (next: UserState, apply: (state: UserState) => void): UserState => {
      const state = rebase(next);
      apply(state);
      accepted = cloneStateSnapshot(next);
      return state;
    },
    /** Startup replaced the store with `local`; restore the edits held in `edited`. */
    replay: (local: UserState, edited: UserState): void => {
      const state = rebaseLiveProgressEdits(local, accepted, edited);
      accepted = cloneStateSnapshot(store.$state);
      if (!sameSyncedProgress(state, store.$state)) assignProgress(store, state);
    },
    acceptedState: (): UserState => cloneStateSnapshot(accepted),
    hasUnsaved: (): boolean => !sameSyncedProgress(accepted, store.$state),
  };
};
type StartupEdits = ReturnType<typeof trackStartupEdits>;
const resetStoreToDefault = (store: ProgressStore): void =>
  assignProgress(store, structuredClone(defaultState));
const readLocalMeta = (preserved: PersistedProgressSnapshot | null): LocalMeta => {
  if (preserved) {
    const { storedUserId, timestamp, metadataTimestamp, modeTimestamps } = preserved;
    return { storedUserId, timestamp, metadataTimestamp, modeTimestamps };
  }
  if (typeof window === 'undefined') return null;
  const raw = safeGetItem(STORAGE_KEYS.progress);
  if (!raw) return null;
  try {
    const parsed = parseUserScopedStorage<UserState>(raw);
    if (!parsed) return { storedUserId: null, timestamp: null };
    return {
      storedUserId: parsed._userId,
      timestamp: parsed._timestamp ?? null,
      metadataTimestamp: parsed._metadataTimestamp,
      modeTimestamps: parsed._modeTimestamps,
    };
  } catch {
    return null;
  }
};
/** Resets the serializer baseline; callers must do this before patching the persisted store. */
const adoptSnapshot = (
  local: LocalProgress,
  snapshot: PersistedProgressSnapshot,
  state: UserState
): LocalProgress => {
  progressStorageSerializer.reset(snapshot, true);
  return {
    ...local,
    state,
    confirmationCandidates: snapshot.confirmationCandidates,
    hasProgress: hasProgress(state),
    shouldPersistSanitized: local.shouldPersistSanitized || snapshot.hadDeprecatedProgressData,
  };
};
const patchIfChanged = (store: ProgressStore, state: UserState): void => {
  if (!deepEqual(state, store.$state)) patchStoreState(store, state);
};
const adoptPreservedSnapshot = (
  ctx: StartupLoadContext,
  local: LocalProgress,
  snapshot: PersistedProgressSnapshot
): LocalProgress => {
  const adopted = adoptSnapshot(local, snapshot, sanitizeOwnedUserState(snapshot.state));
  patchIfChanged(ctx.store, adopted.state);
  return adopted;
};
/** Guest progress or this user's own; the current user's scoped copy wins over a guest copy. */
const readAdoptablePersisted = (ctx: StartupLoadContext, storedUserId: string | null) => {
  if (storedUserId !== ctx.userId && storedUserId !== null) return null;
  const own = readPersistedProgressState(ctx.userId);
  return own ?? (storedUserId === null ? readPersistedProgressState(null) : null);
};
const adoptPersistedProgress = (ctx: StartupLoadContext, local: LocalProgress): LocalProgress => {
  if (local.hasProgress) return local;
  const persisted = readAdoptablePersisted(ctx, local.meta?.storedUserId ?? null);
  if (!persisted) return local;
  const adopted = adoptSnapshot(local, persisted, persisted.state);
  if (adopted.hasProgress) patchStoreState(ctx.store, adopted.state);
  return adopted;
};
/** Adopt the snapshot preserved across an auth handoff, else this user's persisted progress. */
const adoptStoredProgress = (ctx: LocalStartupContext, local: LocalProgress): LocalProgress =>
  ctx.preservedSnapshot
    ? adoptPreservedSnapshot(ctx, local, ctx.preservedSnapshot)
    : adoptPersistedProgress(ctx, local);
/** Returns false when another account's active copy could not be retained as its recovery copy. */
const discardForeignProgress = (ctx: StartupLoadContext, storedUserId: string | null): boolean => {
  if (!storedUserId || storedUserId === ctx.userId) return true;
  logger.warn('[TarkovStore] Local progress belongs to a different user; retaining it');
  if (!preserveForeignActiveCopy(ctx.userId)) {
    setActiveProgressWritesBlocked(true);
    return false;
  }
  setActiveProgressWritesBlocked(false);
  void clearActiveProgressStorage();
  resetStoreToDefault(ctx.store);
  ctx.notifyLocalIgnored('other_account');
  return true;
};
const discardUnpersistedProgress = (
  ctx: StartupLoadContext,
  local: LocalProgress
): LocalProgress => {
  if (!local.hasProgress || local.meta) return local;
  logger.warn('[TarkovStore] Local progress exists in memory without persistence; resetting');
  resetStoreToDefault(ctx.store);
  ctx.notifyLocalIgnored('unsaved');
  return { ...local, state: ctx.store.$state, hasProgress: hasProgress(ctx.store.$state) };
};
const resolveLocalProgress = (ctx: LocalStartupContext): LocalProgress | null => {
  const meta = readLocalMeta(ctx.preservedSnapshot);
  const shouldPersistSanitized = hasDeprecatedTarkovDevProfileData(ctx.store.$state);
  if (!discardForeignProgress(ctx, meta?.storedUserId ?? null)) return null;
  const state = sanitizeOwnedUserState(ctx.store.$state);
  patchIfChanged(ctx.store, state);
  const local = { meta, state, hasProgress: hasProgress(state), shouldPersistSanitized };
  return discardUnpersistedProgress(ctx, adoptStoredProgress(ctx, local));
};
const retryLoad = async <T>(
  ctx: StartupLoadContext,
  load: () => PromiseLike<T>,
  shouldRetry: (result: T) => boolean,
  retryLabel = 'Retry attempt'
): Promise<T> => {
  let result = await load();
  ensureCurrent(ctx);
  for (let attempt = 1; attempt < LOAD_RETRY_COUNT && shouldRetry(result); attempt++) {
    logger.debug(`[TarkovStore] ${retryLabel} ${attempt + 1}/${LOAD_RETRY_COUNT}`);
    await delay(LOAD_RETRY_DELAY_MS);
    ensureCurrent(ctx);
    result = await load();
    ensureCurrent(ctx);
  }
  return result;
};
const isRealError = (error: QueryError): boolean =>
  Boolean(error) && error?.code !== NO_ROWS_ERROR_CODE;
const hasError = (result: { error: unknown }): boolean => Boolean(result.error);
const selectAccountRow = (ctx: StartupLoadContext, columns: string) =>
  ctx.client.from('user_progress').select(columns).eq('user_id', ctx.userId).single();
/** Account metadata row; a missing row ("no rows") is retried to ride out signup races. */
const fetchAccountRow = async (ctx: StartupLoadContext) => {
  const result = await retryLoad(
    ctx,
    () => selectAccountRow(ctx, 'user_id,current_game_mode,game_edition,tarkov_uid,updated_at'),
    (row) => !row.data && !isRealError(row.error as QueryError)
  );
  const error = result.error as QueryError;
  logger.debug('[TarkovStore] Supabase query result:', {
    hasData: !!result.data,
    error: error?.code ?? null,
    errorMessage: error?.message ?? null,
  });
  return { row: result.data as unknown as UserProgressRow | null, error };
};
const fetchModeProgress = (ctx: StartupLoadContext) =>
  retryLoad(
    ctx,
    () => loadModeProgress(ctx.client as unknown as ModeProgressClient, ctx.userId, ctx.isCurrent),
    hasError,
    'Retrying normalized mode progress load'
  );
const toRemoteState = (
  row: UserProgressRow | null,
  modes: ModeProgressResult
): UserState | null => {
  if (!row && Object.keys(modes.data).length === 0) return null;
  return sanitizeOwnedUserState({
    currentGameMode: coerceGameMode(row?.current_game_mode),
    gameEdition: sanitizeGameEdition(row?.game_edition),
    tarkovUid: sanitizeTarkovUid(row?.tarkov_uid),
    ...modes.data,
    // Seasonal rows are only requested for the active season, so the loaded payload belongs to it.
    seasonalSeasonNumber: ACTIVE_SEASON_NUMBER,
  } as UserState);
};
/**
 * The loaded server copy is the sync baseline, so startup writes send only the modes they change.
 * A mode still holding deprecated data stays unacknowledged so its cleanup rewrite is sent.
 */
const acknowledgeRemoteModes = (
  userId: string,
  modes: ModeProgressResult,
  state: UserState | null
): void => {
  clearAcknowledgedModes();
  if (!state) return;
  const payloads = modes.data;
  const clean = GAME_MODE_VALUES.filter(
    (mode) => !hasDeprecatedTarkovDevProfileData(payloads[mode])
  );
  recordAcknowledgedModes(
    userId,
    Object.fromEntries(clean.map((mode) => [mode, state[mode]])),
    state
  );
};
/** Raw stored values: a missing or non-canonical row still gets its first normalizing write. */
const acknowledgeRemoteMetadata = (userId: string, row: UserProgressRow): void =>
  recordAcknowledgedMetadata(userId, {
    currentGameMode: row.current_game_mode,
    gameEdition: row.game_edition as UserState['gameEdition'] | null,
    tarkovUid: row.tarkov_uid,
  });
type RemoteLoad =
  { ok: false } | { ok: true; hadRemoteData: boolean; remote: RemoteProgress | null };
const loadRemoteProgress = async (ctx: StartupLoadContext): Promise<RemoteLoad> => {
  const account = await fetchAccountRow(ctx);
  if (isRealError(account.error)) {
    logger.error('[TarkovStore] Error loading data from Supabase:', account.error);
    return { ok: false };
  }
  const modes = await fetchModeProgress(ctx);
  if (modes.error) {
    logger.error('[TarkovStore] Could not load normalized mode progress', modes.error);
    return { ok: false };
  }
  const row = account.row;
  const state = toRemoteState(row, modes);
  acknowledgeRemoteModes(ctx.userId, modes, state);
  if (row) acknowledgeRemoteMetadata(ctx.userId, row);
  return { ok: true, hadRemoteData: Boolean(account.row), remote: state && { row, modes, state } };
};
const progressScore = (state: UserState): number =>
  GAME_MODE_VALUES.reduce((score, mode) => score + modeScore(state[mode]), 0);
const modeScore = (mode: UserProgressData | undefined): number => {
  if (!mode) return 0;
  const counted = [
    mode.taskCompletions,
    mode.taskObjectives,
    mode.hideoutModules,
    mode.hideoutParts,
  ];
  return (
    counted.reduce((sum, entries) => sum + Object.keys(entries || {}).length, 0) +
    getStoryProgressScore(mode) +
    (mode.level > 1 ? 1 : 0) +
    (mode.prestigeLevel || 0)
  );
};
const accountUpdatedAt = (row: UserProgressRow | null): number =>
  row?.updated_at ? Date.parse(row.updated_at) : 0;
/** Account metadata and normalized modes retain independent freshness, including unknown clocks. */
const remoteFreshness = ({ row, modes }: RemoteProgress) => {
  const updatedAt = accountUpdatedAt(row);
  const metadataUpdatedAt = Number.isFinite(updatedAt) ? updatedAt || null : null;
  return { metadataUpdatedAt, byMode: { ...modes.updatedAtByMode } };
};
const perMode = <T>(read: (mode: GameMode) => T): Record<GameMode, T> =>
  Object.fromEntries(GAME_MODE_VALUES.map((mode) => [mode, read(mode)])) as Record<GameMode, T>;
const acceptRemote = (
  ctx: StartupLoadContext,
  remote: RemoteProgress,
  state: UserState,
  next: UserState
): void => {
  const freshness = remoteFreshness(remote);
  progressStorageSerializer.acceptRemote({
    state,
    userId: ctx.userId,
    remote: remote.state,
    metadataTimestamp: freshness.metadataUpdatedAt ?? 0,
    next,
    updatedAtByMode: perMode((mode) => freshness.byMode[mode] ?? 0),
  });
};
const logStartupMerge = (local: UserState, remote: UserState): void =>
  logger.warn('[TarkovStore] Startup sync merged local and remote progress', {
    localPveEpoch: toProgressEpoch(local.pve),
    localPvpEpoch: toProgressEpoch(local.pvp),
    localSeasonalEpoch: toProgressEpoch(local.seasonal),
    localScore: progressScore(local),
    remotePveEpoch: toProgressEpoch(remote.pve),
    remotePvpEpoch: toProgressEpoch(remote.pvp),
    remoteSeasonalEpoch: toProgressEpoch(remote.seasonal),
    remoteScore: progressScore(remote),
  });
const upload = async (ctx: StartupLoadContext, state: UserState, failure: string) => {
  recordLocalSyncTime();
  const { error, tarkovUidConflict } = await syncProgressState(ctx.client, ctx.userId, state);
  ensureCurrent(ctx);
  if (tarkovUidConflict) state.tarkovUid = tarkovUidConflict.storedUid;
  if (isProgressPayloadTooLarge(error)) throw new Error(error.message);
  if (error) logger.error(failure, error);
  return !error;
};
/** Merge historical confirmations without retaining raw candidates in applied state. */
const mergeHistoricalConfirmations = (
  local: LocalProgress,
  remote: RemoteProgress,
  resolved: UserState,
  aliases?: TaskIdAliases | null
): UserState => {
  const payloads = remote.modes.data;
  for (const mode of GAME_MODE_VALUES) {
    if (toProgressEpoch(local.state[mode]) !== toProgressEpoch(remote.state[mode])) continue;
    if (taskAliasesForMode(aliases, mode)) continue;
    resolved[mode].taskAvailability = mergeTaskAvailability(
      local.confirmationCandidates?.[mode] ?? local.state[mode].taskAvailability,
      payloads[mode]?.taskAvailability
    );
  }
  return resolved;
};
const remoteConfirmationEvidence = (remote: RemoteProgress) =>
  perMode((mode) => remote.modes.data[mode]?.taskAvailability);
const resolveAgainstRemote = (
  local: LocalProgress,
  remote: RemoteProgress,
  taskIdAliases?: TaskIdAliases | null
): UserState => {
  const freshness = remoteFreshness(remote);
  const localTimestamp = local.meta?.timestamp ?? null;
  const resolved = resolveInitialSyncState(
    local.state,
    remote.state,
    local.meta?.metadataTimestamp ?? localTimestamp,
    freshness.metadataUpdatedAt,
    progressScore(local.state),
    progressScore(remote.state),
    {
      mergeModeSnapshots: {
        pvp: false,
        pve: false,
        seasonal: (freshness.byMode.seasonal ?? 0) > (freshness.metadataUpdatedAt ?? 0),
      },
      modeUpdatedAt: freshness.byMode,
      localModeTimestamps: perMode(
        (mode) => local.meta?.modeTimestamps?.[mode] ?? localTimestamp ?? 0
      ),
      taskIdAliases,
      localConfirmations: local.confirmationCandidates,
      remoteConfirmations: remoteConfirmationEvidence(remote),
    }
  );
  return mergeHistoricalConfirmations(local, remote, resolved, taskIdAliases);
};
const wasDisplacedByRemote = (
  mode: GameMode,
  local: UserState,
  remote: UserState,
  resolved: UserState
): boolean =>
  hasRetainableModeProgress(local[mode]) &&
  toProgressEpoch(remote[mode]) > toProgressEpoch(local[mode]) &&
  toProgressEpoch(resolved[mode]) === toProgressEpoch(remote[mode]);
const archiveModeCopy = (userId: string, local: UserState, mode: GameMode): boolean => {
  const seasonNumber = mode === GAME_MODES.SEASONAL ? (local.seasonalSeasonNumber ?? null) : null;
  if (saveSupersededProgressCopy(userId, mode, seasonNumber, cloneStateSnapshot(local[mode]))) {
    return true;
  }
  blockAccountRecoveryRetentionForOwner(userId);
  setActiveProgressWritesBlocked(true);
  logger.error('[TarkovStore] Could not retain progress displaced by a remote reset', { mode });
  return false;
};
/** Keep a copy of each displaced mode before applying any part of the remote reset. */
const archiveDisplacedProgress = (
  ctx: StartupLoadContext,
  local: UserState,
  remote: UserState,
  resolved: UserState
): GameMode[] | null => {
  const displaced = GAME_MODE_VALUES.filter((mode) =>
    wasDisplacedByRemote(mode, local, remote, resolved)
  );
  for (const mode of displaced) {
    if (archiveModeCopy(ctx.userId, local, mode)) continue;
    ctx.notifyRemoteResetRecovery(mode, 'blocked');
    return null;
  }
  return displaced;
};
const localModeConfirmationEvidence = (local: LocalProgress, mode: GameMode): ConfirmationMap =>
  local.confirmationCandidates?.[mode] ?? local.state[mode].taskAvailability ?? {};
const candidateClock = (confirmations: ConfirmationMap, taskId: string): number =>
  Object.hasOwn(confirmations, taskId) ? confirmations[taskId]!.timestamp : 0;
/** Missing keys are not deletions in the union RPC; use the existing clear-tombstone semantics. */
const evictedRemoteConfirmations = (
  local: ConfirmationMap,
  remote: ConfirmationMap,
  resolved: UserProgressData['taskAvailability']
): ConfirmationMap =>
  Object.fromEntries(
    Object.entries(remote)
      .filter(([taskId]) => !Object.hasOwn(resolved ?? {}, taskId))
      .map(([taskId, confirmation]) => [
        taskId,
        {
          requirements: '',
          timestamp: Math.max(confirmation.timestamp, candidateClock(local, taskId)),
        },
      ])
  );
const modeEvictionPass = (
  local: LocalProgress,
  remote: RemoteProgress,
  payload: UserProgressData | null | undefined,
  resolved: UserState,
  mode: GameMode,
  ledger?: TaskIdAliases | null
): UserProgressData | null => {
  if (toProgressEpoch(local.state[mode]) !== toProgressEpoch(remote.state[mode])) return null;
  const aliases = taskAliasesForMode(ledger, mode);
  const clears = evictedRemoteConfirmations(
    canonicalAvailabilityCandidates(localModeConfirmationEvidence(local, mode), aliases),
    canonicalAvailabilityCandidates(payload?.taskAvailability, aliases),
    resolved[mode].taskAvailability
  );
  return Object.keys(clears).length ? { ...resolved[mode], taskAvailability: clears } : null;
};
const startupEvictionPass = (
  local: LocalProgress,
  remote: RemoteProgress,
  resolved: UserState,
  aliases?: TaskIdAliases | null
): UserState | null => {
  const payloads = remote.modes.data;
  const cleared = cloneStateSnapshot(resolved);
  let needed = false;
  for (const mode of GAME_MODE_VALUES) {
    const progress = modeEvictionPass(local, remote, payloads[mode], resolved, mode, aliases);
    if (progress) {
      cleared[mode] = progress;
      needed = true;
    }
  }
  return needed ? cleared : null;
};
const uploadReconciledProgress = async (
  ctx: StartupLoadContext,
  evictions: UserState | null,
  resolved: UserState
): Promise<boolean> => {
  const failure = '[TarkovStore] Error syncing merged progress to Supabase:';
  if (evictions && !(await upload(ctx, evictions, failure))) return false;
  return upload(ctx, resolved, failure);
};
const remoteHadDeprecatedData = (remote: RemoteProgress): boolean =>
  hasDeprecatedTarkovDevProfileData(remote.modes.data);
const applyStartupMerge = (
  ctx: StartupResolutionContext,
  remote: RemoteProgress,
  resolved: UserState,
  displaced: GameMode[]
): UserState => {
  ensureCurrent(ctx);
  acknowledgeHistoricalReconciliation(ctx.userId);
  const state = ctx.edits.accept(resolved, (next) => {
    acceptRemote(ctx, remote, ctx.store.$state, next);
    if (!deepEqual(next, ctx.store.$state)) assignProgress(ctx.store, next);
  });
  for (const mode of displaced) ctx.notifyRemoteResetRecovery(mode, 'retained');
  return state;
};
/** Merge this user's own local progress with remote; upload when the result differs. */
const mergeWithRemote = async (
  ctx: StartupResolutionContext,
  local: LocalProgress,
  remote: RemoteProgress
): Promise<Resolution | null> => {
  const merged = resolveAgainstRemote(local, remote, ctx.taskIdAliases);
  const resolved = { ...merged, currentGameMode: getTrackingGameMode(merged.currentGameMode) };
  const displaced = archiveDisplacedProgress(ctx, local.state, remote.state, resolved);
  if (!displaced) return null;
  const evictions = startupEvictionPass(local, remote, resolved, ctx.taskIdAliases);
  let needsRemoteCleanup = remoteHadDeprecatedData(remote);
  if (deepEqual(resolved, remote.state) && !evictions) {
    logger.debug('[TarkovStore] Startup sync resolved to existing remote state');
  } else {
    logStartupMerge(local.state, remote.state);
    if (!(await uploadReconciledProgress(ctx, evictions, resolved))) return null;
    needsRemoteCleanup = false;
  }
  const state = applyStartupMerge(ctx, remote, resolved, displaced);
  return { state, needsRemoteCleanup };
};
const adoptRemote = (ctx: StartupResolutionContext, remote: RemoteProgress): Resolution => {
  logger.debug('[TarkovStore] Loading data from Supabase (user exists in DB)');
  const reconciled = reconcileUserTaskIdentities(
    remote.state,
    ctx.taskIdAliases,
    remoteConfirmationEvidence(remote)
  );
  const next = { ...reconciled, currentGameMode: getTrackingGameMode(reconciled.currentGameMode) };
  const applied = ctx.edits.accept(next, (accepted) => {
    acceptRemote(ctx, remote, ctx.store.$state, accepted);
    assignProgress(ctx.store, accepted);
  });
  return {
    state: applied,
    needsRemoteCleanup: remoteHadDeprecatedData(remote) || !deepEqual(next, remote.state),
  };
};
const hasLocalModeClock = (meta: LocalMeta): boolean =>
  GAME_MODE_VALUES.some((mode) => (meta?.modeTimestamps?.[mode] ?? 0) > 0);
const hasLocalProgressEdit = (local: LocalProgress): boolean =>
  local.hasProgress || hasLocalModeClock(local.meta) || (local.meta?.metadataTimestamp ?? 0) > 0;
const resolveWithRemote = async (
  ctx: StartupResolutionContext,
  local: LocalProgress,
  remote: RemoteProgress
): Promise<Resolution | null> => {
  const storedUserId = local.meta?.storedUserId ?? null;
  if (local.hasProgress && storedUserId === null) ctx.notifyLocalIgnored('guest');
  // Explicit clocks identify scalar and metadata edits even when every mode is at defaults.
  if (storedUserId === ctx.userId && hasLocalProgressEdit(local)) {
    return mergeWithRemote(ctx, local, remote);
  }
  return adoptRemote(ctx, remote);
};
/** No remote record, but persisted local progress exists: migrate it to Supabase. */
const uploadLocalProgress = async (
  ctx: StartupResolutionContext,
  local: LocalProgress
): Promise<Resolution | null> => {
  logger.debug('[TarkovStore] Migrating localStorage data to Supabase');
  const failure = '[TarkovStore] Error migrating local data to Supabase:';
  const next = reconcileUserTaskIdentities(
    local.state,
    ctx.taskIdAliases,
    local.confirmationCandidates
  );
  if (!(await upload(ctx, next, failure))) return null;
  const state = ctx.edits.accept(next, (accepted) => patchIfChanged(ctx.store, accepted));
  acknowledgeHistoricalReconciliation(ctx.userId);
  const serialized = progressStorageSerializer.serialize(state, ctx.userId, Date.now());
  await persistActiveProgressValue(serialized, true);
  ensureCurrent(ctx);
  logger.debug('[TarkovStore] Migration complete');
  return { state, needsRemoteCleanup: false, migrated: true };
};
/**
 * Issue #71: linking a second OAuth provider can race into a false "no data" read. A
 * multi-provider account with no progress must never be treated as new, or it would overwrite.
 */
const acceptNewUser = (ctx: StartupLoadContext): Resolution | null => {
  const createdAt = ctx.account.createdAt;
  const accountAgeMs = createdAt ? Date.now() - Date.parse(createdAt) : 0;
  const linkedProviders = ctx.account.providers || [];
  if (linkedProviders.length > 1) {
    logger.error(
      '[TarkovStore] SAFETY ABORT: Multi-provider account with no progress data (Issue #71)',
      {
        accountAgeMs,
        isRecentlyCreated: accountAgeMs < ISSUE_71_ACCOUNT_AGE_THRESHOLD_MS,
        linkedProviders,
        hasMultipleProviders: true,
        userId: ctx.userId,
      }
    );
    resetStoreToDefault(ctx.store);
    ctx.showLoadFailed();
    return null;
  }
  logger.debug('[TarkovStore] New user - no existing progress found', {
    accountAgeMs,
    linkedProviders,
  });
  return { state: null, needsRemoteCleanup: false };
};
const resolveStartupProgress = (
  ctx: StartupResolutionContext,
  local: LocalProgress,
  remote: RemoteProgress | null
): Promise<Resolution | null> | Resolution | null => {
  if (remote) return resolveWithRemote(ctx, local, remote);
  if (local.hasProgress && local.meta) return uploadLocalProgress(ctx, local);
  return acceptNewUser(ctx);
};
const persistLocalOwnership = async (
  ctx: StartupLoadContext,
  state: UserState,
  timestamp: number | null
) => {
  if (typeof window === 'undefined') return;
  const serialized = progressStorageSerializer.serialize(
    cloneStateSnapshot(sanitizeOwnedUserState(state)),
    ctx.userId,
    timestamp ?? Date.now()
  );
  if (!(await persistActiveProgressValue(serialized))) {
    logger.warn('[TarkovStore] Could not persist local ownership metadata');
  }
};
const needsOwnershipPersist = (local: LocalProgress, resolved: UserState | null): boolean => {
  if (!local.meta) return false;
  return local.shouldPersistSanitized || (local.meta.storedUserId === null && resolved !== null);
};
const localProgressForLedger = (ctx: StartupLoadContext, ledger?: TaskIdAliases | null) =>
  resolveLocalProgress({ ...ctx, preservedSnapshot: ctx.selectPreservedSnapshot(ledger) });
const prepareLocalStartup = (ctx: StartupLoadContext, ledger?: TaskIdAliases | null) => {
  ensureCurrent(ctx);
  const local = localProgressForLedger(ctx, ledger);
  if (local) progressStorageSerializer.retainBaseline(ctx.userId, local.state);
  return local;
};
/** Re-resolving the preserved snapshot patches the store, so edits are replayed onto it. */
const replayLocalForLedger = (ctx: StartupResolutionContext, ledger: TaskIdAliases) => {
  const edited = cloneStateSnapshot(ctx.store.$state);
  const local = localProgressForLedger(ctx, ledger);
  if (local) ctx.edits.replay(local.state, edited);
  return local;
};
const completeStartupAliasLookup = async (
  ctx: StartupResolutionContext,
  remote: RemoteProgress | null,
  initial: LocalProgress,
  known?: TaskIdAliases | null
) => {
  const ledger =
    known === undefined
      ? await ctx.readTaskIdAliases(() => needsAdoptedTaskAliases(initial, remote))
      : known;
  ensureCurrent(ctx);
  const replay = ledger && ledger !== known && ctx.preservedSnapshots.some(Boolean);
  return { ledger, local: replay ? replayLocalForLedger(ctx, ledger) : initial };
};
const persistStartupOwnership = async (
  ctx: StartupResolutionContext,
  local: LocalProgress,
  resolution: Resolution
) => {
  if (!needsOwnershipPersist(local, resolution.state)) return;
  const state = resolution.state ?? ctx.edits.rebase(local.state);
  await persistLocalOwnership(ctx, state, local.meta?.timestamp ?? null);
  ensureCurrent(ctx);
};
const describeUnsavedEdits = (edits: StartupEdits, resolution: Resolution) => {
  const hasUnsavedEdits = edits.hasUnsaved();
  if (resolution.state === null) {
    return { hasUnsavedEdits, initialAcknowledgedState: cloneStateSnapshot(defaultState) };
  }
  return {
    hasUnsavedEdits,
    initialAcknowledgedState: hasUnsavedEdits ? edits.acceptedState() : undefined,
  };
};
const loadStartupProgress = async (ctx: StartupLoadContext): Promise<StartupLoadResult> => {
  const lookup = ctx.readTaskIdAliases(() => needsPreservedTaskAliases(ctx));
  const initialLedger = lookup instanceof Promise ? await lookup : lookup;
  const initialLocal = prepareLocalStartup(ctx, initialLedger);
  if (!initialLocal) return FAILED;
  const edits = trackStartupEdits(ctx.store);
  const loaded = await loadRemoteProgress(ctx);
  if (!loaded.ok) return FAILED;
  const { ledger: taskIdAliases, local } = await completeStartupAliasLookup(
    { ...ctx, edits },
    loaded.remote,
    initialLocal,
    initialLedger
  );
  if (!local) return FAILED;
  const resolutionContext = { ...ctx, edits, taskIdAliases };
  const resolution = await resolveStartupProgress(resolutionContext, local, loaded.remote);
  if (!resolution) return FAILED;
  await persistStartupOwnership(resolutionContext, local, resolution);
  logger.debug('[TarkovStore] Initial load complete');
  return {
    hadRemoteData: loaded.hadRemoteData,
    ...describeUnsavedEdits(edits, resolution),
    migratedLocalState: resolution.migrated === true,
    needsRemoteCleanup: resolution.needsRemoteCleanup,
    ok: true,
  };
};
const needsPreservedTaskAliases = (ctx: StartupLoadContext): boolean =>
  ctx.preservedSnapshots.some((snapshot) =>
    GAME_MODE_VALUES.some((mode) =>
      hasPlaceholderTaskProgress(snapshot?.state[mode], snapshot?.confirmationCandidates?.[mode])
    )
  );
const needsAdoptedTaskAliases = (local: LocalProgress, remote: RemoteProgress | null): boolean =>
  GAME_MODE_VALUES.some(
    (mode) =>
      hasPlaceholderTaskProgress(local.state[mode], local.confirmationCandidates?.[mode]) ||
      hasPlaceholderTaskProgress(remote?.state[mode], remote?.modes.data[mode]?.taskAvailability)
  );
/**
 * Load, reconcile, and persist startup progress before sync starts, so an empty local state can
 * never overwrite server data. A superseded startup resolves as not-ok; callers re-check ownership.
 */
export async function loadInitialProgress(ctx: StartupLoadContext): Promise<StartupLoadResult> {
  try {
    return await loadStartupProgress(ctx);
  } catch (error) {
    if (error instanceof StartupSuperseded) return FAILED;
    throw error;
  }
}
