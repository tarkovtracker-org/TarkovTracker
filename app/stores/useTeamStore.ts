import {
  hasMaterializedProgress,
  summarizeModeProgressData,
} from '@tarkovtracker/progress-contracts/modeProgress';
import { defineStore } from 'pinia';
import { useEdgeFunctions } from '@/composables/api/useEdgeFunctions';
import { useSupabaseListener } from '@/composables/supabase/useSupabaseListener';
import { useSafeToast } from '@/composables/useSafeToast';
import { actions, defaultState, getters, type UserState } from '@/stores/progressState';
import { replayProgressMetadataMigration } from '@/stores/tarkov/metadataStoreBridge';
import { taskAliasesForMode } from '@/stores/tarkov/taskIdentityProgress';
import {
  canShareMembersRead,
  departedTeammateIds,
  isActiveSeasonProgressEvent,
  isTrackedTeammate,
  localMemberProfile,
  localProfileMatches,
  shouldThrottleMembersRefresh,
  signedInUserId,
  teammateIdsFor,
  teammateProfileAcceptsMode,
  type LocalProgressSnapshot,
} from '@/stores/team/membership';
import { useMetadataStore } from '@/stores/useMetadata';
import { getTeamIdFromState, useSystemStoreWithSupabase } from '@/stores/useSystemStore';
import { useTarkovStore } from '@/stores/useTarkov';
import { getCurrentGameMode } from '@/stores/utils/gameMode';
import { GAME_MODES, getGameModeSeasonNumber, isGameMode, type GameMode } from '@/utils/constants';
import { sanitizeDisplayName } from '@/utils/displayName';
import { getErrorStatus } from '@/utils/errorDiagnostics';
import { logger } from '@/utils/logger';
import { sanitizeTeammateProgressData } from '@/utils/progressSanitizers';
import {
  createChannelReleaseLatch,
  logChannelSubscribeFailure,
  removeOwnedChannel,
  type OwnedRealtimeChannel,
  type SupabaseRealtimeChannel,
  isRealtimeSuspended,
  subscribeRealtimeChannel,
} from '@/utils/realtime/channel';
import {
  hasRecordedTaskPlaceholders,
  projectRecordedTaskProgress,
} from '@/utils/taskIdentityReadModel';
import { isUuid } from '@/utils/uuid';
import type { MemberProfile, TeamGetters, TeamState } from '@/types/tarkov';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Store } from 'pinia';
/**
 * Helper to extract team ID from system store for the current game mode
 * Reads directly from state to avoid getter reactivity issues
 */
function getTeamIdFromSystemStore(
  systemStore: ReturnType<typeof useSystemStoreWithSupabase>['systemStore']
): string | null {
  return getTeamIdFromState(systemStore.$state, getCurrentGameMode());
}
/**
 * Team store definition with getters for team info and members
 */
export const useTeamStore = defineStore<string, TeamState, TeamGetters>('team', {
  state: (): TeamState => ({
    id: null,
    owner: null,
    joinCode: null,
    ownerOnlyExpiresAt: null,
    members: [],
    membersTeamId: null,
    memberProfiles: {},
  }),
  getters: {
    teamOwner(state) {
      return state?.owner || null;
    },
    isOwner(state) {
      const { $supabase } = useNuxtApp();
      const owner = state.owner;
      return owner === $supabase.user?.id;
    },
    /**
     * Get the invite code for team joining
     */
    inviteCode(state) {
      // fall back to raw join_code (supabase column) in case mapping misses
      const rawJoinCode = (state as unknown as { join_code?: string | null }).join_code;
      return state?.joinCode || rawJoinCode || null;
    },
    teamMembers(state) {
      return state?.members || [];
    },
    teammates(state) {
      const currentMembers = state?.members;
      const { $supabase } = useNuxtApp();
      const currentUID = $supabase.user?.id;
      if (currentMembers && currentUID) {
        return currentMembers.filter((member) => member !== currentUID);
      }
      return [];
    },
  },
});
// Type for the team store instance to avoid circular reference
interface TeamStoreInstance {
  teamStore: ReturnType<typeof useTeamStore>;
  isSubscribed: Ref<boolean>;
  cleanup: () => void;
}
const logTeammateModeProgressHydrationFailure = (error: unknown, teammateId: string): void => {
  logger.warn('[TeammateStore] Failed to hydrate mode progress:', {
    error,
    teammateId,
  });
};
export const buildMemberProgressFilter = (
  members: string[] | null | undefined
): string | undefined => {
  const memberIds = Array.from(new Set((members ?? []).filter(isUuid)));
  return memberIds.length > 0 ? `user_id=in.(${memberIds.join(',')})` : undefined;
};
export type TeammateIdentity = {
  currentGameMode: GameMode;
  gameEdition: number;
};
export const resolveTeammateIdentity = (
  profile: MemberProfile | undefined,
  fallbackMode: GameMode
): TeammateIdentity => {
  const identity: TeammateIdentity = {
    currentGameMode: fallbackMode,
    gameEdition: defaultState.gameEdition,
  };
  if (!profile) return identity;
  identity.currentGameMode = profile.gameMode ?? fallbackMode;
  identity.gameEdition = profile.gameEdition ?? defaultState.gameEdition;
  return identity;
};
/**
 * Consecutive non-subscribed statuses tolerated before the built-in rejoin loop
 * is stopped. Realtime backs off to one rejoin every 10s and never gives up,
 * which would hammer the server indefinitely if the private-channel
 * authorization policy rejects the join.
 */
const MAX_CHANNEL_ERRORS = 5;
/** Delay before a single recovery attempt after the rejoin loop is stopped. */
const CHANNEL_RETRY_DELAY_MS = 60_000;
const teammateProgressEventApplies = (
  teamStore: ReturnType<typeof useTeamStore>,
  viewerId: string | null | undefined,
  data: Record<string, unknown>,
  userId: string | null
): userId is string => {
  if (!isTrackedTeammate(teamStore.members, viewerId, userId)) return false;
  if (!isActiveSeasonProgressEvent(data)) return false;
  return hasMaterializedProgress(data.progress_data);
};
/**
 * Applies a teammate's normalized progress event to the shared team profiles.
 *
 * Extracted from the channel binding so the filtering rules stay testable and
 * the store factory stays within its size budget.
 */
/** No-op outside the browser: the app is SPA-only but stores are unit-tested in isolation. */
const dispatchTeammateProgressEvent = (data: Record<string, unknown>): void => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('teammate-mode-progress', { detail: data }));
};
const readMemberProfile = (
  teamStore: ReturnType<typeof useTeamStore>,
  userId: string
): MemberProfile | undefined => teamStore.memberProfiles?.[userId];
const updateTeammateProfileSummary = (
  teamStore: ReturnType<typeof useTeamStore>,
  userId: string,
  mode: GameMode,
  progress: unknown
) => {
  const existingProfile = readMemberProfile(teamStore, userId);
  if (!teammateProfileAcceptsMode(existingProfile, mode)) return;
  const summary = summarizeModeProgressData(progress);
  teamStore.$patch((state) => {
    state.memberProfiles = {
      ...state.memberProfiles,
      [userId]: {
        displayName: summary.display_name,
        gameEdition: existingProfile?.gameEdition ?? 1,
        gameMode: mode,
        level: summary.level,
        tasksCompleted: summary.tasks_completed,
      },
    };
  });
};
export const applyTeammateProgressEvent = (
  teamStore: ReturnType<typeof useTeamStore>,
  viewerId: string | null | undefined,
  data: Record<string, unknown>
): void => {
  const userId = typeof data.user_id === 'string' ? data.user_id : null;
  if (!teammateProgressEventApplies(teamStore, viewerId, data, userId)) return;
  const mode = data.game_mode as GameMode;
  const aliases = taskAliasesForMode(useMetadataStore().taskIdAliases, mode);
  const progress = projectRecordedTaskProgress(data.progress_data, aliases);
  updateTeammateProfileSummary(teamStore, userId, mode, progress);
  dispatchTeammateProgressEvent(data);
};
type OwnedTeamChannel = OwnedRealtimeChannel & { client: SupabaseClient };
export type TeamChannelDeps = {
  /** Resolved per call: the plugin replaces the client during initialization. */
  getClient: () => SupabaseClient;
  getTeamId: () => string | null;
  getMembers: () => string[] | undefined;
  applyProgress: (data: Record<string, unknown>) => void;
  refreshMembers: (force?: boolean) => Promise<boolean>;
};
export type TeamChannelController = {
  /** Leaves the channel and waits for the leave to settle. */
  cleanup: () => Promise<void>;
  /** Refreshes members, then rebuilds the channel only if its bindings changed. */
  refresh: () => Promise<void>;
  /** Permanently stops the controller: no further setup or retry can run. */
  dispose: () => Promise<void>;
};
/**
 * Owns the lifetime of the single private `team:<id>` Realtime channel.
 *
 * Kept outside the store factory so the channel state machine is isolated from
 * store concerns and can be reasoned about on its own.
 */
export const createTeamChannelController = (deps: TeamChannelDeps): TeamChannelController => {
  // `shallowRef`: a Realtime channel owns a socket, timers, and internal state
  // that must not be wrapped in a deep reactive proxy. It also keeps the
  // identity check in `handleStatus` meaningful.
  const channel = shallowRef<OwnedRealtimeChannel | null>(null);
  let version = 0;
  /** Team/filter of the channel that reported `SUBSCRIBED`, not merely created. */
  let joinedTeamId: string | null = null;
  let joinedFilter: string | undefined;
  let errorCount = 0;
  let retryTimeout: ReturnType<typeof setTimeout> | null = null;
  const release = createChannelReleaseLatch();
  let disposed = false;
  const previouslyJoined = new WeakSet<OwnedRealtimeChannel>();
  let hydrationTeam: string | null = null;
  const dispatchHydration = (teamId: string | null) => {
    if (!teamId || hydrationTeam !== teamId) return;
    hydrationTeam = null;
    if (typeof window !== 'undefined')
      window.dispatchEvent(new Event('teammate-progress-reconnected'));
  };
  const transferHydration = (teamId: string) => {
    // Retained teammate stores need the missed snapshot even if the winning
    // membership refresh moved us to another team while reconnect was pending.
    if (hydrationTeam !== null) hydrationTeam = teamId;
  };
  const reconcileRejoin = async (teamId: string) => {
    hydrationTeam = teamId;
    try {
      await refresh();
    } catch (error) {
      logger.warn('[TeamStore] Reconnect member refresh failed', error);
    }
  };
  const clearRetry = () => {
    if (retryTimeout === null) return;
    clearTimeout(retryTimeout);
    retryTimeout = null;
  };
  const cleanup = async (): Promise<void> => {
    clearRetry();
    const owned = channel.value;
    channel.value = null;
    joinedTeamId = null;
    joinedFilter = undefined;
    errorCount = 0;
    if (!owned) return;
    release.hold(owned, removeOwnedChannel(owned, 'TeamStore'));
    await release.release(owned.topic);
  };
  const retryRecoveryLeave = async (
    retryVersion: number,
    owned: OwnedRealtimeChannel | null
  ): Promise<boolean> => {
    if (!owned || (await release.release(owned.topic))) return canBuild(retryVersion);
    if (!canBuild(retryVersion)) return false;
    const removal = removeOwnedChannel(owned, 'TeamStore');
    release.hold(owned, removal);
    return await removal;
  };
  const recover = async (retryVersion: number, owned: OwnedRealtimeChannel | null) => {
    if (!canBuild(retryVersion)) return;
    try {
      if (await retryRecoveryLeave(retryVersion, owned)) await refreshForRequest(retryVersion);
    } catch (error) {
      logger.warn('[TeamStore] Channel recovery failed', error);
    }
    if (!channel.value && deps.getTeamId()) queueRecovery(retryVersion, owned);
  };
  const queueRecovery = (retryVersion: number, owned: OwnedRealtimeChannel | null) => {
    if (!canBuild(retryVersion)) return;
    retryTimeout = setTimeout(() => {
      retryTimeout = null;
      void recover(retryVersion, owned);
    }, CHANNEL_RETRY_DELAY_MS);
  };
  const scheduleRecovery = () => {
    const owned = channel.value;
    const retryVersion = ++version;
    void cleanup().then(() => queueRecovery(retryVersion, owned));
  };
  const recordStatusFailure = (status: string, error?: Error) => {
    const failed = logChannelSubscribeFailure('TeamStore', status, error, {
      attempts: errorCount + 1,
      teamId: joinedTeamId,
    });
    if (!failed) return;
    errorCount += 1;
    if (errorCount < MAX_CHANNEL_ERRORS) return;
    scheduleRecovery();
  };
  /** A deliberately suspended socket is disconnected by design, not a join failure. */
  const isTransportSuspended = (owned: OwnedTeamChannel): boolean => {
    const { realtime } = owned.client;
    return Boolean(realtime) && isRealtimeSuspended(realtime);
  };
  const handleJoined = (
    owned: OwnedRealtimeChannel,
    teamId: string,
    filter: string | undefined
  ) => {
    joinedTeamId = teamId;
    joinedFilter = filter;
    errorCount = 0;
    if (previouslyJoined.has(owned)) {
      void reconcileRejoin(teamId);
      return;
    }
    previouslyJoined.add(owned);
    dispatchHydration(teamId);
  };
  /**
   * Drop the joined binding on failure and rebuild a terminally closed channel.
   *
   * Recovery can replace the owned channel before it rejoins, so the
   * missed-progress refresh is carried across that replacement.
   */
  const handleLostChannel = (
    owned: OwnedRealtimeChannel,
    teamId: string,
    status: string,
    error?: Error
  ) => {
    if (previouslyJoined.has(owned)) hydrationTeam = teamId;
    joinedTeamId = null;
    joinedFilter = undefined;
    if (status === 'CLOSED') scheduleRecovery();
    else recordStatusFailure(status, error);
  };
  /**
   * Reacts to every subscribe status rather than only `SUBSCRIBED`.
   *
   * The channel is private, so a rejected `realtime.messages` authorization
   * check surfaces here as `CHANNEL_ERROR`. Without this the failure is
   * invisible while Realtime rejoins forever. The binding is recorded as joined
   * only here, so a join that silently no-ops is never mistaken for a live one.
   */
  const handleStatus = (
    owned: OwnedTeamChannel,
    teamId: string,
    filter: string | undefined,
    status: string,
    error?: Error
  ) => {
    if (channel.value !== owned) return;
    if (isTransportSuspended(owned)) {
      previouslyJoined.add(owned);
      return;
    }
    if (status === 'SUBSCRIBED') handleJoined(owned, teamId, filter);
    else handleLostChannel(owned, teamId, status, error);
  };
  const bindProgress = (source: SupabaseRealtimeChannel, filter: string): SupabaseRealtimeChannel =>
    source.on(
      'postgres_changes',
      { event: '*', filter, schema: 'public', table: 'user_game_mode_progress' },
      (payload) => {
        if (payload.eventType === 'DELETE') return;
        deps.applyProgress(payload.new as Record<string, unknown>);
      }
    );
  const teamTopic = (teamId: string) => `team:${teamId}`;
  const buildChannel = (teamId: string, progressFilter: string | undefined) => {
    const client = deps.getClient();
    const topic = teamTopic(teamId);
    let next = client.channel(topic, { config: { private: true } }).on(
      'postgres_changes',
      {
        event: '*',
        filter: `team_id=eq.${teamId}`,
        schema: 'public',
        table: 'team_memberships',
      },
      () => void refresh()
    );
    if (progressFilter) next = bindProgress(next, progressFilter);
    const owned: OwnedTeamChannel = { channel: next, client, topic };
    channel.value = owned;
    if (client.realtime && isRealtimeSuspended(client.realtime)) previouslyJoined.add(owned);
    subscribeRealtimeChannel(client.realtime, next, (status, error) =>
      handleStatus(owned, teamId, progressFilter, status, error)
    );
  };
  const canBuild = (setupVersion: number): boolean => !disposed && setupVersion === version;
  const setup = async (setupVersion: number): Promise<void> => {
    const teamId = deps.getTeamId();
    await cleanup();
    if (!teamId) return;
    // `removeChannel` only tears the channel down on an `ok` leave, so an
    // unclean leave keeps `team:<id>` occupied and any rejoin would never join.
    // The latch is shared, so an overlapping setup waits on the same leave.
    if (!(await release.release(teamTopic(teamId)))) return;
    if (!canBuild(setupVersion)) return;
    transferHydration(teamId);
    buildChannel(teamId, buildMemberProgressFilter(deps.getMembers()));
  };
  const isCurrentBinding = (teamId: string): boolean =>
    channel.value !== null &&
    joinedTeamId === teamId &&
    joinedFilter === buildMemberProgressFilter(deps.getMembers());
  /** Resolves the team to rebind to, tearing the channel down when there is none. */
  const resolveTargetTeam = async (): Promise<string | null> => {
    const teamId = deps.getTeamId();
    if (teamId) return teamId;
    hydrationTeam = null;
    await cleanup();
    return null;
  };
  /**
   * Membership events fire on every member's client. Rejoining a channel that
   * already carries the right bindings would churn Realtime connections for no
   * benefit, so only rebuild when the topic or progress filter changed.
   */
  const needsRebuild = (teamId: string | null): boolean =>
    teamId !== null && !isCurrentBinding(teamId);
  const isStale = (requestVersion: number): boolean => disposed || requestVersion !== version;
  const shouldContinue = async (requestVersion: number): Promise<boolean> =>
    !isStale(requestVersion) && (await resolveTargetTeam()) !== null;
  /**
   * Refreshes membership on behalf of a still-current request.
   *
   * @returns `false` when the request was superseded or the membership read
   *   failed, in which case the channel must be left alone.
   */
  const refreshMembersForRequest = async (requestVersion: number): Promise<boolean> => {
    if (!(await shouldContinue(requestVersion))) return false;
    if (!(await deps.refreshMembers(true))) return false;
    return await shouldContinue(requestVersion);
  };
  /**
   * Hydrates an unchanged binding instead of rebuilding it. Only the winning
   * refresh may do so: an older reconnect request may have been superseded by a
   * membership event.
   *
   * @returns `true` when the existing channel already carries the right bindings.
   */
  const reuseCurrentBinding = (): boolean => {
    if (needsRebuild(deps.getTeamId())) return false;
    dispatchHydration(joinedTeamId);
    return true;
  };
  const refreshForRequest = async (requestVersion: number): Promise<void> => {
    if (!(await refreshMembersForRequest(requestVersion))) return;
    if (reuseCurrentBinding()) return;
    await setup(requestVersion);
  };
  const refresh = (): Promise<void> => refreshForRequest(++version);
  return {
    cleanup,
    dispose: () => {
      disposed = true;
      hydrationTeam = null;
      version += 1;
      clearRetry();
      return cleanup();
    },
    refresh,
  };
};
// Singleton instance to prevent multiple listener setups
let teamStoreInstance: TeamStoreInstance | null = null;
export function useTeamStoreWithSupabase(): TeamStoreInstance {
  // Return cached instance if it exists
  if (teamStoreInstance) {
    return teamStoreInstance;
  }
  const { systemStore } = useSystemStoreWithSupabase();
  const tarkovStore = useTarkovStore();
  const teamStore = useTeamStore();
  const { $supabase } = useNuxtApp();
  const listenerScope = effectScope(true);
  let lastMembersRefreshAt = 0;
  let latestMembersRequestVersion = 0;
  let disposed = false;
  let authSessionVersion = 0;
  type MembersRead = { teamId: string; result: Promise<boolean> };
  let latestMembersRead: MembersRead | null = null;
  let initialTeamRefresh: Promise<void> | null = null;
  // Successful reads fence delayed snapshots, including reads that cancel the warning.
  let authoritativeDeadlineTeamId: string | null = null;
  let authoritativeOwnerTeamId: string | null = null;
  type RefreshContext = {
    teamId: string;
    userId: string;
    sessionVersion: number;
    queued: boolean;
  };
  /** The roster read in flight; refreshes for the same team share it. */
  type MembersRefresh = { request: Promise<boolean>; context: RefreshContext };
  let membersRefresh: MembersRefresh | null = null;
  const invalidateRefresh = () => {
    authSessionVersion += 1;
    authoritativeDeadlineTeamId = null;
    authoritativeOwnerTeamId = null;
    latestMembersRequestVersion += 1;
    membersRefresh = null;
    latestMembersRead = null;
    initialTeamRefresh = null;
    lastMembersRefreshAt = 0;
  };
  listenerScope.run(() => {
    watch(() => [$supabase.user?.id, $supabase.user?.loggedIn], invalidateRefresh, {
      flush: 'sync',
    });
  });
  // Computed reference to the team document based on system store
  const teamFilter = computed(() => {
    const currentSystemStateTeam = getTeamIdFromSystemStore(systemStore);
    return $supabase.user?.loggedIn &&
      currentSystemStateTeam &&
      typeof currentSystemStateTeam === 'string'
      ? `id=eq.${currentSystemStateTeam}`
      : undefined;
  });
  // A failed listener fetch for an intermediate team must still end the previous fence.
  // Clear synchronously, before the newly selected team's refresh can establish its fence.
  listenerScope.run(() => {
    watch(
      teamFilter,
      () => {
        authoritativeDeadlineTeamId = null;
        authoritativeOwnerTeamId = null;
      },
      { flush: 'sync' }
    );
  });
  const snapshotDeadline = (data: Record<string, unknown>): Partial<TeamState> => {
    if (data.id === authoritativeDeadlineTeamId) return {};
    authoritativeDeadlineTeamId = null;
    authoritativeOwnerTeamId = null;
    const deadline = data.owner_only_expires_at;
    return { ownerOnlyExpiresAt: typeof deadline === 'string' ? deadline : null };
  };
  const snapshotOwner = (data: Record<string, unknown>): Partial<TeamState> => {
    if (data.id === authoritativeOwnerTeamId) return {};
    const owner = data.owner_id;
    return typeof owner === 'string' || owner === null ? { owner } : {};
  };
  // Custom data handler that transforms DB data before patching to store
  const handleTeamData = (data: Record<string, unknown> | null, refreshRoster: boolean) => {
    if (disposed) return;
    if (data) {
      // Transform database fields to client fields BEFORE patching
      const transformed: Partial<TeamState> & {
        owner_id?: string | null;
        join_code?: string | null;
      } = {
        ...data,
      };
      // Seed a new team's warning from its fetched row if the independent read fails. Once a
      // deadline or owner refresh succeeds, snapshots cannot replace the supplied field.
      // A team without a supplied deadline never inherits the previous team's warning.
      delete transformed.ownerOnlyExpiresAt;
      delete transformed.owner;
      Object.assign(transformed, snapshotDeadline(data), snapshotOwner(data));
      // Map join_code to joinCode
      if ('join_code' in data && typeof data.join_code === 'string') {
        transformed.joinCode = data.join_code;
      } else if ('join_code' in data && data.join_code === null) {
        transformed.joinCode = null;
      }
      teamStore.$patch(transformed as Partial<TeamState>);
      if (refreshRoster) void refreshMembers(true);
    } else {
      invalidateRefresh();
      teamStore.$reset();
      teamStore.$patch((state) => {
        state.members = [];
      });
    }
  };
  type TeamRow = Record<string, unknown> | null;
  const readOwnerOnlyDeadline = async (teamId: string): Promise<TeamRow | undefined> => {
    // Memberships are published even when teams is not. Read the same authorized row shape as
    // the team listener so pre-migration schemas with no deadline column remain compatible.
    try {
      const { data, error } = await $supabase.client
        .from('teams')
        .select('*')
        .eq('id', teamId)
        .maybeSingle();
      if (error) throw error;
      return (data as TeamRow) ?? null;
    } catch (error) {
      logger.warn('[TeamStore] Failed to refresh team deadline:', error);
      return undefined;
    }
  };
  const sessionIsCurrent = (context: RefreshContext) =>
    !disposed &&
    context.sessionVersion === authSessionVersion &&
    $supabase.user?.loggedIn &&
    $supabase.user?.id === context.userId;
  const refreshIsCurrent = (context: RefreshContext, requestVersion: number) =>
    sessionIsCurrent(context) &&
    requestVersion === latestMembersRequestVersion &&
    getTeamIdFromSystemStore(systemStore) === context.teamId;
  const applyOwnerOnlyDeadline = (row: TeamRow | undefined, teamId: string) => {
    if (row === undefined) return;
    authoritativeDeadlineTeamId = teamId;
    const deadline = row?.owner_only_expires_at;
    const owner = row?.owner_id;
    teamStore.$patch((state) => {
      state.ownerOnlyExpiresAt = typeof deadline === 'string' ? deadline : null;
      // Ownership transfers also arrive only as membership role events. Keep the warning's
      // owner check in step with the same authorized row instead of a stale team snapshot.
      if (typeof owner === 'string' || owner === null) {
        state.owner = owner;
        authoritativeOwnerTeamId = teamId;
      }
    });
  };
  const readMembers = async (teamId: string, force: boolean) => {
    try {
      return await useEdgeFunctions().getTeamMembers(teamId, force);
    } catch (error) {
      const status = getErrorStatus(error);
      if (status === 401 || status === 403) {
        logger.debug('[TeamStore] Skipping team member refresh due auth/membership status:', {
          status,
        });
      } else {
        logger.warn('[TeamStore] Failed to load team members:', error);
      }
      return null;
    }
  };
  const runRefresh = async (context: RefreshContext, force: boolean): Promise<boolean> => {
    context.queued = false;
    const requestVersion = ++latestMembersRequestVersion;
    // Neither endpoint's failure prevents the other read. Apply one current pair only after
    // both settle; an event during either read queues a fresh authoritative pair for all waiters.
    const [members, deadline] = await Promise.all([
      readMembers(context.teamId, force),
      readOwnerOnlyDeadline(context.teamId),
    ]);
    if (!refreshIsCurrent(context, requestVersion)) return false;
    if (context.queued) return runRefresh(context, true);
    applyOwnerOnlyDeadline(deadline, context.teamId);
    if (!members) return false;
    teamStore.$patch((state) => {
      state.members = members.members || [];
      state.membersTeamId = context.teamId;
      state.memberProfiles = members.profiles || {};
    });
    return true;
  };
  const clearMemberState = () => {
    teamStore.$patch((state) => {
      state.members = [];
      state.membersTeamId = null;
      state.memberProfiles = {};
    });
  };
  /** The viewer a roster refresh runs for; a signed-out viewer has no roster. */
  const resolveRefreshUser = (): string | null => {
    if (disposed) return null;
    const userId = signedInUserId($supabase.user);
    if (!userId) clearMemberState();
    return userId;
  };
  /** Joins the read already running for the selected team, and forgets one for another team. */
  const joinMembersRefresh = (force: boolean): Promise<boolean> | null => {
    const inFlight = membersRefresh;
    if (!inFlight) return null;
    if (!canShareMembersRead(inFlight.context.teamId, getTeamIdFromSystemStore(systemStore))) {
      membersRefresh = null;
      return null;
    }
    // A forced refresh makes the shared read fetch a fresh pair before it applies.
    if (force) inFlight.context.queued = true;
    return inFlight.request;
  };
  const startMembersRefresh = (teamId: string, userId: string, force: boolean) => {
    const context: RefreshContext = {
      teamId,
      userId,
      sessionVersion: authSessionVersion,
      queued: false,
    };
    const request = runRefresh(context, force);
    latestMembersRead = { teamId, result: request };
    membersRefresh = { request, context };
    return request;
  };
  /** Without a selected team there is no roster to show, and the team channel is left. */
  const leaveTeamRoster = (): Promise<void> => {
    clearMemberState();
    return teamChannel.cleanup();
  };
  /**
   * What a refresh waits on: the shared read, a new read, or leaving the team channel.
   * `null` when a recent read throttles an unforced refresh.
   */
  const pendingMembersRefresh = (userId: string, force: boolean): Promise<unknown> | null => {
    const joined = joinMembersRefresh(force);
    if (joined) return joined;
    if (shouldThrottleMembersRefresh(force, lastMembersRefreshAt, Date.now())) return null;
    const teamId = getTeamIdFromSystemStore(systemStore);
    if (!teamId) return leaveTeamRoster();
    return startMembersRefresh(teamId, userId, force);
  };
  /** Ends the read once it settles, unless a newer read already replaced it. */
  const settleMembersRefresh = (pending: Promise<unknown>) => {
    if (membersRefresh?.request !== pending) return;
    lastMembersRefreshAt = Date.now();
    membersRefresh = null;
  };
  const refreshMembers = async (force = false): Promise<boolean> => {
    const userId = resolveRefreshUser();
    const pending = userId ? pendingMembersRefresh(userId, force) : null;
    if (!pending) return false;
    try {
      // Only a roster read reports success; leaving the channel resolves without a result.
      return (await pending) === true;
    } finally {
      settleMembersRefresh(pending);
    }
  };
  const teamChannel = createTeamChannelController({
    applyProgress: (data) => applyTeammateProgressEvent(teamStore, $supabase.user?.id, data),
    getClient: () => $supabase.client,
    getMembers: () => teamStore.members,
    getTeamId: () => getTeamIdFromSystemStore(systemStore),
    refreshMembers,
  });
  const failedLatestMembersRead = async (teamId: string): Promise<MembersRead | null> => {
    const read = latestMembersRead;
    if (read?.teamId !== teamId) return null;
    const succeeded = await read.result;
    if (read !== latestMembersRead) return failedLatestMembersRead(teamId);
    return succeeded ? null : read;
  };
  const recoverInitialRoster = async (teamId: string, initialRefresh: Promise<void>) => {
    await initialRefresh;
    // Membership events can supersede channel setup while the roster read is pending.
    const failed = await failedLatestMembersRead(teamId);
    if (failed !== latestMembersRead || initialRefresh !== initialTeamRefresh) return;
    if (failed?.teamId === getTeamIdFromSystemStore(systemStore)) await teamChannel.refresh();
  };
  const handleInitialTeamData = (data: Record<string, unknown> | null) => {
    handleTeamData(data, false);
    const initialRefresh = initialTeamRefresh;
    if (typeof data?.id === 'string' && initialRefresh) {
      void recoverInitialRoster(data.id, initialRefresh);
    }
  };
  // Setup Supabase listener with custom onData handler
  // Mapping and deadline freshness belong to our handler, not the listener's generic patch.
  const listenerState = listenerScope.run(() =>
    useSupabaseListener({
      store: teamStore,
      table: 'teams',
      patchStore: false,
      filter: teamFilter,
      storeId: 'team',
      onData: (data) => handleTeamData(data, true),
      // The team channel's filter watcher already starts the initial roster read.
      onInitialData: handleInitialTeamData,
      scope: listenerScope,
    })
  );
  if (!listenerState) throw new Error('Failed to create team realtime listener');
  const { cleanup: teamListenerCleanup, isSubscribed } = listenerState;
  listenerScope.run(() => {
    watch(
      teamFilter,
      () => {
        initialTeamRefresh = teamChannel.refresh();
      },
      { immediate: true }
    );
  });
  const localProgressSnapshot = computed(() => {
    const mode = tarkovStore.$state.currentGameMode || GAME_MODES.PVP;
    const modeState = (tarkovStore.$state as unknown as Record<string, unknown>)[mode] as {
      displayName?: string | null;
      level?: number | null;
      taskCompletions?: Record<string, { complete?: boolean; failed?: boolean }>;
    } | null;
    const completed = modeState?.taskCompletions
      ? Object.values(modeState.taskCompletions).filter((t) => t?.complete).length
      : 0;
    return {
      mode,
      displayName: sanitizeDisplayName(modeState?.displayName),
      gameEdition: tarkovStore.$state.gameEdition,
      level: modeState?.level ?? null,
      tasksCompleted: completed,
    };
  });
  /** The viewer's member id while they belong to a team. */
  const teamViewerId = (): string | null | undefined => {
    if (!getTeamIdFromSystemStore(systemStore)) return null;
    return $supabase.user?.id;
  };
  /** Keeps the viewer's own roster card in step with their local progress. */
  const mirrorLocalProgress = (snapshot: LocalProgressSnapshot) => {
    const viewerId = teamViewerId();
    if (!viewerId) return;
    if (localProfileMatches(readMemberProfile(teamStore, viewerId), snapshot)) return;
    teamStore.$patch((state) => {
      state.memberProfiles = {
        ...teamStore.memberProfiles,
        [viewerId]: localMemberProfile(snapshot),
      } as Record<string, MemberProfile>;
    });
  };
  listenerScope.run(() => {
    watch(() => localProgressSnapshot.value, mirrorLocalProgress);
  });
  // Watch for filter changes handled by useSupabaseListener
  const instance: TeamStoreInstance = {
    teamStore,
    isSubscribed,
    cleanup: () => {
      disposed = true;
      invalidateRefresh();
      teamListenerCleanup();
      void teamChannel.dispose();
      listenerScope.stop();
      if (teamStoreInstance === instance) teamStoreInstance = null;
    },
  };
  // Cache the instance for singleton pattern
  teamStoreInstance = instance;
  return instance;
}
/**
 * Composable for managing teammate stores dynamically
 */
export function useTeammateStores() {
  const { teamStore } = useTeamStoreWithSupabase();
  const metadata = useMetadataStore();
  const { $supabase } = useNuxtApp();
  const teammateStores = ref<Record<string, Store<string, UserState>>>({});
  const teammateUnsubscribes = ref<Record<string, () => void>>({});
  const toast = useSafeToast();
  // Track pending retry timeouts for cleanup
  const pendingRetryTimeout = ref<ReturnType<typeof setTimeout> | null>(null);
  /** Detaches a departed teammate's listeners, then drops its store. */
  const removeTeammateStore = (teammateId: string) => {
    const unsubscribe = teammateUnsubscribes.value[teammateId];
    if (unsubscribe) {
      unsubscribe();
      const { [teammateId]: _removed, ...rest } = teammateUnsubscribes.value;
      teammateUnsubscribes.value = rest;
    }
    const { [teammateId]: _storeRemoved, ...restStores } = teammateStores.value;
    teammateStores.value = restStores as typeof teammateStores.value;
  };
  /** Creates a new teammate's store, or refreshes a retained store's mode and edition. */
  const syncTeammateStore = (teammateId: string) => {
    const store = teammateStores.value[teammateId];
    if (!store) {
      createTeammateStore(teammateId);
      return;
    }
    const memberProfile = readMemberProfile(teamStore, teammateId);
    store.$patch((state) => {
      Object.assign(state, resolveTeammateIdentity(memberProfile, getCurrentGameMode()));
    });
  };
  const createMissingTeammateStore = (teammateId: string) => {
    if (!teammateStores.value[teammateId]) createTeammateStore(teammateId);
  };
  const retryTeammateStores = (teammateIds: string[]) => {
    pendingRetryTimeout.value = null;
    try {
      teammateIds.forEach(createMissingTeammateStore);
      toast?.add({ title: 'Teammate data loaded on retry', color: 'primary' });
    } catch (e) {
      logger.error('Retry failed for teammate stores:', e);
      toast?.add({ title: 'Could not load teammate data', color: 'error' });
    }
  };
  const scheduleTeammateStoreRetry = (error: unknown, teammateIds: string[]) => {
    logger.error('Error managing teammate stores:', error);
    toast?.add({ title: 'Failed to load teammate data. Retrying…', color: 'warning' });
    // Clear any existing retry timeout before setting a new one
    if (pendingRetryTimeout.value) clearTimeout(pendingRetryTimeout.value);
    // Basic retry once after a short delay for transient issues
    pendingRetryTimeout.value = setTimeout(() => retryTeammateStores(teammateIds), 1500);
  };
  /** Mirrors the roster: drops departed teammates, then creates or refreshes the rest. */
  const reconcileTeammateStores = (members: string[] | null | undefined) => {
    const teammateIds = teammateIdsFor(members, $supabase.user?.id);
    departedTeammateIds(Object.keys(teammateStores.value), teammateIds).forEach(
      removeTeammateStore
    );
    try {
      teammateIds.forEach(syncTeammateStore);
    } catch (error) {
      scheduleTeammateStoreRetry(error, teammateIds);
    }
  };
  // Watch team state changes to manage teammate stores
  watch(
    [() => teamStore.members, () => teamStore.memberProfiles],
    async ([members]) => {
      await nextTick();
      reconcileTeammateStores(members);
    },
    {
      immediate: true,
    }
  );
  // Create a store for a specific teammate
  const createTeammateStore = (teammateId: string) => {
    try {
      // Define the teammate store
      const storeDefinition = defineStore(`teammate-${teammateId}`, {
        state: () => structuredClone(defaultState),
        getters: getters,
        actions: actions,
      });
      const storeInstance = storeDefinition();
      teammateStores.value[teammateId] = storeInstance;
      let hydrationActive = true;
      const isHydrationActive = () =>
        hydrationActive && teammateStores.value[teammateId] === storeInstance;
      const memberProfile = teamStore.memberProfiles?.[teammateId];
      storeInstance.$patch((state) => {
        Object.assign(state, resolveTeammateIdentity(memberProfile, getCurrentGameMode()));
      });
      const appliedModes = new Set<GameMode>();
      const progressWithPlaceholders = new Map<GameMode, unknown>();
      const projectProgressData = (mode: GameMode, progress: unknown) => {
        const aliases = taskAliasesForMode(metadata.taskIdAliases, mode);
        const projected = projectRecordedTaskProgress(progress, aliases);
        storeInstance.$patch((state) => {
          state[mode] = {
            ...defaultState[mode],
            ...sanitizeTeammateProgressData(projected),
          };
        });
        if (projected !== progress && readMemberProfile(teamStore, teammateId)?.gameMode === mode) {
          updateTeammateProfileSummary(teamStore, teammateId, mode, projected);
        }
      };
      const applyProgressData = (mode: GameMode, progress: unknown, authoritative = false) => {
        if (!isHydrationActive()) return;
        if (authoritative || hasMaterializedProgress(progress)) appliedModes.add(mode);
        if (hasRecordedTaskPlaceholders(progress)) progressWithPlaceholders.set(mode, progress);
        else progressWithPlaceholders.delete(mode);
        projectProgressData(mode, progress);
      };
      const stopAliasProjection = watch(
        () => metadata.taskIdAliases,
        () =>
          progressWithPlaceholders.forEach((progress, mode) => projectProgressData(mode, progress))
      );
      const applyModeProgress = (
        row: Record<string, unknown>,
        authoritative = false
      ): GameMode | null => {
        const mode = row.game_mode;
        if (!isGameMode(mode)) return null;
        const expectedSeason = getGameModeSeasonNumber(mode);
        if (row.season_number !== expectedSeason) return null;
        // Visibility can create a row without progress. Keep the last usable
        // snapshot, even after a live event.
        if (!hasMaterializedProgress(row.progress_data)) return null;
        applyProgressData(mode, row.progress_data, authoritative);
        return mode;
      };
      const applyModeProgressRows = (rows: Array<Record<string, unknown>> | null | undefined) => {
        rows?.forEach((row) => {
          if (!isHydrationActive()) return;
          if (isGameMode(row.game_mode) && appliedModes.has(row.game_mode)) return;
          applyModeProgress(row);
        });
      };
      const replayHydratedProgressMetadata = () => {
        if (!isHydrationActive()) return;
        replayProgressMetadataMigration();
      };
      let hydrationRequest = 0;
      const hydrationIsStale = (request: number): boolean =>
        !isHydrationActive() || request !== hydrationRequest;
      /** Reads normalized rows, reporting failures without changing existing progress. */
      const readTeammateProgressRows = async (request: number) => {
        const modeRows = await $supabase.client
          .from('user_game_mode_progress')
          .select('game_mode,season_number,progress_data')
          .eq('user_id', teammateId);
        if (hydrationIsStale(request)) return null;
        if (modeRows.error) {
          logTeammateModeProgressHydrationFailure(modeRows.error, teammateId);
          return null;
        }
        return modeRows.data;
      };
      const hydrateModeProgress = async () => {
        const request = ++hydrationRequest;
        appliedModes.clear();
        try {
          const rows = await readTeammateProgressRows(request);
          if (!rows || hydrationIsStale(request)) return;
          applyModeProgressRows(rows);
          replayHydratedProgressMetadata();
        } catch (error) {
          logTeammateModeProgressHydrationFailure(error, teammateId);
        }
      };
      const handleModeProgress = (event: Event) => {
        const data = (event as CustomEvent<Record<string, unknown>>).detail;
        if (data?.user_id !== teammateId) return;
        applyModeProgress(data, true);
      };
      if (typeof window !== 'undefined') {
        window.addEventListener('teammate-mode-progress', handleModeProgress);
        window.addEventListener('teammate-progress-reconnected', hydrateModeProgress);
      }
      teammateUnsubscribes.value[teammateId] = () => {
        hydrationActive = false;
        stopAliasProjection();
        if (typeof window !== 'undefined') {
          window.removeEventListener('teammate-mode-progress', handleModeProgress);
          window.removeEventListener('teammate-progress-reconnected', hydrateModeProgress);
        }
      };
      void hydrateModeProgress();
    } catch (error) {
      logger.error(`Error creating store for teammate ${teammateId}:`, error);
    }
  };
  // Cleanup all teammate stores
  const cleanup = () => {
    // Clear any pending retry timeout
    if (pendingRetryTimeout.value) {
      clearTimeout(pendingRetryTimeout.value);
      pendingRetryTimeout.value = null;
    }
    Object.values(teammateUnsubscribes.value).forEach((unsubscribe) => {
      if (unsubscribe) unsubscribe();
    });
    teammateUnsubscribes.value = {};
    teammateStores.value = {};
  };
  // The only consumer (`useProgressStore`) destructures `teammateStores` alone,
  // so bind teardown to the owning scope instead of relying on a caller to run
  // it; otherwise the `teammate-mode-progress` listeners outlive the store.
  onScopeDispose(cleanup);
  return {
    teammateStores,
    teammateUnsubscribes,
    cleanup,
  };
}
