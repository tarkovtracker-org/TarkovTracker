// Framework imports
// Library imports
import { logger } from '@/utils/logger';
import {
  createChannelReleaseLatch,
  logChannelSubscribeFailure,
  removeOwnedChannel,
  type OwnedRealtimeChannel,
  isRealtimeSuspended,
  subscribeRealtimeChannel,
} from '@/utils/realtime/channel';
import { clearStaleState, resetStore, safePatchStore } from '@/utils/storeHelpers';
import type { RemoteStateMerge, WithRemoteSnapshot } from '@/utils/pendingState';
import type { PostgrestError, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import type { StateTree, Store } from 'pinia';
// Local imports
export interface SupabaseListenerConfig<
  TStoreState extends StateTree = StateTree,
  TData extends Record<string, unknown> = Record<string, unknown>,
> {
  store: Store<string, TStoreState>;
  table: string;
  filter?: string | Ref<string | undefined> | ComputedRef<string | undefined>;
  primaryKey?: string; // Defaults to 'id' or 'user_id'
  storeId?: string;
  onData?: (data: TData | null) => void;
  /** Overrides onData for the first read after selecting a filter. */
  onInitialData?: (data: TData | null) => void;
  patchStore?: boolean;
  /** Optional sync controller to pause during remote updates */
  syncController?: {
    pause: () => void;
    resume: () => void;
    hasPendingChanges?: () => boolean;
    captureRemoteMerge?: () => RemoteStateMerge;
    withSnapshot?: WithRemoteSnapshot;
  };
  scope?: ListenerScope;
}
interface SupabaseListenerReturn {
  isSubscribed: Ref<boolean>;
  hasInitiallyLoaded: Ref<boolean>;
  loadError: Ref<PostgrestError | null>;
  cleanup: () => void;
  fetchData: () => Promise<void>;
}
type ListenerScope = { run<T>(fn: () => T): T | undefined };
interface QueryBuilderWithAbortSignal<TData extends Record<string, unknown>> {
  abortSignal?: (signal: AbortSignal) => PromiseLike<{
    data: TData | null;
    error: PostgrestError | null;
  }>;
  then: PromiseLike<{
    data: TData | null;
    error: PostgrestError | null;
  }>['then'];
}
const VUE_REACTIVITY_SETTLE_MS = 100;
const runFilterWatch = (
  scope: ListenerScope | undefined,
  watchFilter: () => () => void
): (() => void) | undefined => (scope ? scope.run(watchFilter) : watchFilter());
const registerComponentCleanup = (scope: ListenerScope | undefined, cleanup: () => void): void => {
  if (scope) {
    scope.run(() => onScopeDispose(cleanup));
    return;
  }
  if (getCurrentInstance()) {
    onUnmounted(cleanup);
  }
};
/** The row a realtime change leaves behind; a delete leaves none. */
const realtimeRow = <TData>(
  payload: RealtimePostgresChangesPayload<Record<string, unknown>>
): TData | null => (payload.eventType === 'DELETE' ? null : (payload.new as TData));
const isAbortError = (error: unknown): boolean => {
  if (error instanceof Error && error.name === 'AbortError') {
    return true;
  }
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    return error.name === 'AbortError' || error.name === 'TimeoutError';
  }
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
};
/**
 * Creates a Supabase realtime listener that automatically manages subscriptions
 * and syncs data with a Pinia store. Supports reactive filter refs for auth changes.
 */
export function useSupabaseListener<
  TStoreState extends StateTree = StateTree,
  TData extends Record<string, unknown> = Record<string, unknown>,
>({
  store,
  table,
  filter,
  storeId,
  onData,
  onInitialData,
  patchStore = true,
  syncController,
  scope,
}: SupabaseListenerConfig<TStoreState, TData>): SupabaseListenerReturn {
  const { $supabase } = useNuxtApp();
  // `shallowRef`: a Realtime channel owns a socket, timers, and internal state
  // that must not be wrapped in a deep reactive proxy.
  const channel = shallowRef<OwnedRealtimeChannel | null>(null);
  const channelRelease = createChannelReleaseLatch();
  const isSubscribed = ref(false);
  const hasInitiallyLoaded = ref(false);
  const loadError = ref<PostgrestError | null>(null);
  const storeIdForLogging = storeId || store.$id;
  let activeFetchController: AbortController | null = null;
  let latestFetchVersion = 0;
  let cleanupVersion = 0;
  let pendingSyncResumeTimeout: ReturnType<typeof setTimeout> | null = null;
  // Helper to get current filter value (supports both string and ref)
  const getFilterValue = (): string | undefined => unref(filter);
  const parseFilter = (currentFilter = '') => {
    const [column, value] = currentFilter.split('=eq.');
    if (column && value) return { column, value };
    if (currentFilter) {
      logger.error(`[${storeIdForLogging}] Invalid filter format. Expected 'col=eq.val'`);
    }
    hasInitiallyLoaded.value = true;
    return null;
  };
  const applyFetchedData = (data: TData | null, notify = onData) => {
    if (patchStore) {
      if (data) {
        safePatchStore(store, data as Partial<TStoreState>);
        clearStaleState(store, data);
      } else {
        resetStore(store);
      }
    }
    notify?.(data);
  };
  const reconcileData = (data: TData | null, reconcile?: RemoteStateMerge): TData | null => {
    if (!reconcile) return data;
    if (data) return reconcile(data) as TData;
    // A deleted/missing row clears acknowledged fields, but must not erase
    // local edits that are still waiting for upload.
    const cleared = Object.fromEntries(Object.keys(store.$state).map((key) => [key, undefined]));
    const merged = reconcile(cleared);
    return Object.values(merged).some((value) => value !== undefined) ? (merged as TData) : null;
  };
  const captureRemoteMerge = () => syncController?.captureRemoteMerge?.();
  const hasPendingSaves = (): boolean => syncController?.hasPendingChanges?.() === true;
  /**
   * A reconnect must not replace state that still belongs to an outbound save,
   * including edits saved while this request was in flight. A reconciled read
   * merges instead of replacing, so it is always safe to apply.
   */
  const wouldClobberPendingSaves = (
    reconnecting: boolean,
    reconcile: RemoteStateMerge | undefined,
    pendingBeforeRead: boolean
  ): boolean => reconnecting && !reconcile && (pendingBeforeRead || hasPendingSaves());
  /** Supersedes any in-flight read and returns the controller for this one. */
  const beginFetch = (): AbortController => {
    activeFetchController?.abort();
    const controller = new AbortController();
    activeFetchController = controller;
    return controller;
  };
  const endFetch = (controller: AbortController): void => {
    if (activeFetchController === controller) activeFetchController = null;
  };
  const runSingleRowQuery = async (
    filterQuery: { column: string; value: string },
    signal: AbortSignal
  ): Promise<{ data: TData | null; error: PostgrestError | null }> => {
    const queryBuilder = $supabase.client
      .from(table)
      .select('*')
      .eq(filterQuery.column, filterQuery.value)
      .single() as QueryBuilderWithAbortSignal<TData>;
    return typeof queryBuilder.abortSignal === 'function'
      ? await queryBuilder.abortSignal(signal)
      : await queryBuilder;
  };
  /**
   * `PGRST116` is PostgREST's "no rows": a missing row is a valid state that the
   * caller applies as a reset, not a read failure.
   *
   * @returns `true` when the read failed and must not be applied.
   */
  const reportFetchError = (error: PostgrestError): boolean => {
    if (error.code === 'PGRST116') return false;
    logger.error(`[${storeIdForLogging}] Error fetching initial data:`, error);
    loadError.value = error;
    hasInitiallyLoaded.value = true;
    return true;
  };
  const applyFetchResult = (
    result: { data: TData | null; error: PostgrestError | null },
    context: {
      pendingBeforeRead: boolean;
      reconcile?: RemoteStateMerge;
      reconnecting: boolean;
      notify: typeof onData;
    }
  ): void => {
    if (result.error && reportFetchError(result.error)) return;
    if (
      wouldClobberPendingSaves(context.reconnecting, context.reconcile, context.pendingBeforeRead)
    ) {
      hasInitiallyLoaded.value = true;
      return;
    }
    applyFetchedData(reconcileData(result.data, context.reconcile), context.notify);
    hasInitiallyLoaded.value = true;
  };
  const reportFetchFailure = (error: unknown, signal: AbortSignal): void => {
    // An aborted request was superseded on purpose; there is nothing to report.
    if (signal.aborted || isAbortError(error)) return;
    logger.error(`[${storeIdForLogging}] Error fetching initial data:`, error);
    hasInitiallyLoaded.value = true;
  };
  // Initial fetch
  const fetchData = async (
    reconnecting: boolean,
    reconcile: RemoteStateMerge | undefined,
    notify: typeof onData
  ) => {
    const pendingBeforeRead = hasPendingSaves();
    const fetchVersion = ++latestFetchVersion;
    const fetchController = beginFetch();
    loadError.value = null;
    const filterQuery = parseFilter(getFilterValue());
    if (!filterQuery) return;
    try {
      const result = await runSingleRowQuery(filterQuery, fetchController.signal);
      // A newer request superseded this one, so its response is no longer current.
      if (fetchVersion !== latestFetchVersion) return;
      applyFetchResult(result, { pendingBeforeRead, reconcile, reconnecting, notify });
    } catch (error) {
      reportFetchFailure(error, fetchController.signal);
    } finally {
      endFetch(fetchController);
    }
  };
  const readData = (reconnecting = false, notify = onData) => {
    const version = cleanupVersion;
    const read = (reconcile = captureRemoteMerge()) =>
      version === cleanupVersion ? fetchData(reconnecting, reconcile, notify) : Promise.resolve();
    return syncController?.withSnapshot ? syncController.withSnapshot(read) : read();
  };
  /** A realtime row is newer than any read still in flight, so that read must not apply. */
  const supersedeActiveFetch = () => {
    latestFetchVersion += 1;
    activeFetchController?.abort();
  };
  /** Applies a realtime row unless it would replace local edits still waiting for upload. */
  const applyRealtimeChange = (
    payload: RealtimePostgresChangesPayload<Record<string, unknown>>
  ) => {
    const reconcile = captureRemoteMerge();
    if (!reconcile && syncController?.hasPendingChanges?.()) {
      hasInitiallyLoaded.value = true;
      return;
    }
    applyFetchedData(reconcileData(realtimeRow<TData>(payload), reconcile));
    hasInitiallyLoaded.value = true;
    loadError.value = null;
  };
  /** Resumes sync once Vue has settled the latest realtime update of a live subscription. */
  const scheduleSyncResume = (subscriptionVersion: number) => {
    if (subscriptionVersion !== cleanupVersion) return;
    if (pendingSyncResumeTimeout) clearTimeout(pendingSyncResumeTimeout);
    pendingSyncResumeTimeout = setTimeout(() => {
      pendingSyncResumeTimeout = null;
      if (subscriptionVersion === cleanupVersion) syncController?.resume();
    }, VUE_REACTIVITY_SETTLE_MS);
  };
  const listenerTopic = (currentFilter: string) => `public:${table}:${currentFilter}`;
  const createSubscription = () => {
    const currentFilter = getFilterValue();
    if (channel.value) return;
    if (!currentFilter) return;
    const subscriptionVersion = cleanupVersion;
    const client = $supabase.client;
    const suspended = () => Boolean(client.realtime && isRealtimeSuspended(client.realtime));
    let needsSnapshot = suspended();
    const nextChannel = client
      .channel(listenerTopic(currentFilter), { config: { private: true } })
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: table,
          filter: currentFilter,
        },
        (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
          if (subscriptionVersion !== cleanupVersion) return;
          supersedeActiveFetch();
          syncController?.pause();
          try {
            // Pausing can dispose this listener, which must then drop the row.
            if (subscriptionVersion === cleanupVersion) applyRealtimeChange(payload);
          } finally {
            scheduleSyncResume(subscriptionVersion);
          }
        }
      );
    subscribeRealtimeChannel(client.realtime, nextChannel, (status, error) => {
      // Cleanup can start while the join is still pending; a disposed channel
      // must not flip `isSubscribed` back on or log for a listener that is gone.
      if (subscriptionVersion !== cleanupVersion) return;
      if (suspended()) {
        isSubscribed.value = false;
        needsSnapshot = true;
        return;
      }
      isSubscribed.value = status === 'SUBSCRIBED';
      if (isSubscribed.value) {
        if (needsSnapshot) void readData(true);
        needsSnapshot = true;
      }
      logChannelSubscribeFailure(storeIdForLogging, status, error, { table });
    });
    channel.value = { channel: nextChannel, client, topic: listenerTopic(currentFilter) };
  };
  /**
   * Subscribes immediately unless a previous channel is still leaving.
   *
   * Staying synchronous in the common case preserves the channel being available
   * as soon as the listener is created; the deferred branch only runs when the
   * same topic could still be occupied.
   */
  /**
   * Subscribes immediately unless a previous channel is still leaving.
   *
   * `RealtimeClient.channel()` returns the existing channel until its
   * `phx_leave` settles and `subscribe()` only rejoins a closed channel, so
   * filter transitions such as A -> undefined -> A must wait. Staying
   * synchronous otherwise keeps the channel available as soon as the listener is
   * created.
   */
  const setupSubscription = (): void => {
    const currentFilter = getFilterValue();
    if (!currentFilter) return;
    const topic = listenerTopic(currentFilter);
    // Subscribe immediately unless this exact topic is still leaving, so the
    // channel is available as soon as the listener is created.
    if (!channelRelease.isHolding(topic)) {
      createSubscription();
      return;
    }
    const setupVersion = cleanupVersion;
    void channelRelease.release(topic).then((leftCleanly) => {
      // An unclean leave keeps the topic occupied, so rejoining would return a
      // channel that never joins. The latch is retained for the next attempt.
      if (!leftCleanly || setupVersion !== cleanupVersion) return;
      createSubscription();
    });
  };
  const cleanup = () => {
    cleanupVersion += 1;
    if (pendingSyncResumeTimeout) {
      clearTimeout(pendingSyncResumeTimeout);
      pendingSyncResumeTimeout = null;
    }
    syncController?.resume();
    latestFetchVersion += 1;
    activeFetchController?.abort();
    activeFetchController = null;
    const channelToRemove = channel.value;
    channel.value = null;
    if (channelToRemove) {
      channelRelease.hold(channelToRemove, removeOwnedChannel(channelToRemove, storeIdForLogging));
      isSubscribed.value = false;
      // Note: Don't reset hasInitiallyLoaded here - it should persist as long as store has data
      // This prevents showing loading spinner when navigating back to a page
    }
  };
  // Watch for filter changes - supports both static strings and reactive refs
  const filterSource = isRef(filter) ? filter : () => filter;
  const watchFilter = () =>
    watch(
      filterSource,
      (newFilter) => {
        cleanup();
        if (!newFilter) {
          if (patchStore) {
            resetStore(store);
          }
          if (onData) onData(null);
          hasInitiallyLoaded.value = true;
          return;
        }
        hasInitiallyLoaded.value = false;
        readData(false, onInitialData ?? onData);
        setupSubscription();
      },
      { immediate: true }
    );
  const stopFilterWatch = runFilterWatch(scope, watchFilter);
  // If used inside a component, clean up on unmount; otherwise caller must clean up manually.
  registerComponentCleanup(scope, cleanup);
  return {
    isSubscribed,
    hasInitiallyLoaded,
    loadError,
    cleanup: () => {
      stopFilterWatch?.();
      cleanup();
    },
    fetchData: readData,
  };
}
