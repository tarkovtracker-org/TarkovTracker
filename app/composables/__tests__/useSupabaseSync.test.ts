// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import type { Store } from 'pinia';
const { from, loggerMock, supabaseContext, upsert } = vi.hoisted(() => {
  const hoistedLoggerMock = {
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  };
  const hoistedUpsert = vi.fn();
  const hoistedFrom = vi.fn(() => ({ upsert: hoistedUpsert }));
  const hoistedSupabaseContext = {
    client: { from: hoistedFrom },
    user: {
      id: 'user-1',
      loggedIn: true,
    },
  };
  return {
    from: hoistedFrom,
    loggerMock: hoistedLoggerMock,
    supabaseContext: hoistedSupabaseContext,
    upsert: hoistedUpsert,
  };
});
mockNuxtImport('useNuxtApp', () => () => ({
  $supabase: supabaseContext,
}));
vi.mock('@/utils/logger', () => ({
  logger: loggerMock,
}));
type MockStore<TState extends object> = Store<string, TState> & {
  notifySubscriber: () => void;
};
const createMockStore = <TState extends object>(storeState: TState): MockStore<TState> => {
  let subscriber: ((mutation: unknown, state: TState) => void) | null = null;
  return {
    $id: 'mock-store',
    $state: storeState,
    $subscribe: vi.fn((callback: (mutation: unknown, state: TState) => void) => {
      subscriber = callback;
      return () => {
        subscriber = null;
      };
    }),
    notifySubscriber: () => {
      subscriber?.({}, storeState);
    },
  } as unknown as MockStore<TState>;
};
const flushSync = async (debounceMs: number) => {
  await Promise.resolve();
  await vi.advanceTimersByTimeAsync(debounceMs + 1);
};
describe('useSupabaseSync', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    upsert.mockResolvedValue({ error: null });
    supabaseContext.user.id = 'user-1';
    supabaseContext.user.loggedIn = true;
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it('saves retained preferences from a stale payload after all seven retired columns are rejected', async () => {
    const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
    const columns = [
      'hideout_sort_ready_first',
      'hideout_collapse_completed',
      'task_card_density',
      'show_task_ids',
      'show_not_required_labels',
      'enable_holiday_effects',
      'neededitems_style',
    ];
    const payload = {
      user_id: 'user-1',
      streamer_mode: true,
      ...Object.fromEntries(columns.map((column) => [column, 'synthetic-legacy'])),
    };
    upsert.mockImplementation(async (candidate: Record<string, unknown>) => {
      const missing = columns.find((column) => column in candidate);
      return missing
        ? {
            error: {
              code: 'PGRST204',
              message: `Could not find the '${missing}' column of 'user_preferences' in the schema cache`,
            },
          }
        : { error: null };
    });
    const store = createMockStore({ streamerMode: true });
    const sync = useSupabaseSync({ store, table: 'user_preferences', transform: () => payload });
    await sync.syncToSupabase();
    expect(upsert).toHaveBeenCalledTimes(columns.length + 1);
    expect(upsert).toHaveBeenLastCalledWith({ user_id: 'user-1', streamer_mode: true });
    expect(sync.hasPendingChanges!()).toBe(false);
    expect(payload).toHaveProperty(columns[0]!);
    expect(store.$state).toEqual({ streamerMode: true });
    sync.cleanup();
  });
  it.each([
    ['a quoted message', { code: '42703', message: 'column "legacy_column" does not exist' }],
    ['bare details', { message: 'failed', details: 'column legacy_column does not exist' }],
    [
      'a schema cache hint',
      { code: 'PGRST204', hint: "Could not find the 'legacy_column' column" },
    ],
  ])('drops a missing column named in %s', async (_source, error) => {
    const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
    upsert.mockImplementation(async (candidate: Record<string, unknown>) =>
      'legacy_column' in candidate ? { error } : { error: null }
    );
    const store = createMockStore({ value: 1 });
    const sync = useSupabaseSync({
      store,
      table: 'test_table',
      transform: () => ({ user_id: 'user-1', value: 1, legacy_column: true }),
    });
    await sync.syncToSupabase();
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert).toHaveBeenLastCalledWith({ user_id: 'user-1', value: 1 });
    expect(sync.hasPendingChanges!()).toBe(false);
    sync.cleanup();
  });
  it('prefers the schema cache column name over a later pattern', async () => {
    const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
    const error = {
      code: 'PGRST204',
      message: "Could not find the 'first' column of 'test_table' in the schema cache",
      details: 'column second does not exist',
    };
    upsert.mockImplementation(async (candidate: Record<string, unknown>) =>
      'first' in candidate ? { error } : { error: null }
    );
    const store = createMockStore({ value: 1 });
    const sync = useSupabaseSync({
      store,
      table: 'test_table',
      transform: () => ({ user_id: 'user-1', first: 1, second: 2 }),
    });
    await sync.syncToSupabase();
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert).toHaveBeenLastCalledWith({ user_id: 'user-1', second: 2 });
    sync.cleanup();
  });
  it.each([
    ['a column the payload lacks', "Could not find the 'ghost' column of 'test_table'"],
    ['no column name', 'schema cache is stale'],
  ])('reports a missing-column failure naming %s without retrying', async (_case, message) => {
    const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
    upsert.mockResolvedValue({ error: { code: 'PGRST204', message } });
    const store = createMockStore({ value: 1 });
    const sync = useSupabaseSync({
      store,
      table: 'test_table',
      transform: () => ({ user_id: 'user-1', value: 1 }),
    });
    await sync.syncToSupabase();
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(sync.hasPendingChanges!()).toBe(true);
    expect(loggerMock.error).toHaveBeenCalledWith('[Sync] Error syncing to test_table:', {
      code: 'PGRST204',
      details: null,
      hint: null,
      message,
    });
    sync.cleanup();
  });
  it.each(['realtime', 'snapshot'])(
    'persists a revert to an earlier upload after a %s observation',
    async (observation) => {
      const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
      const store = createMockStore({ count: 5 });
      const sync = useSupabaseSync({ store, table: 'test_table' });
      await sync.syncToSupabase();
      if (observation === 'realtime') {
        Object.assign(store.$state, sync.captureRemoteMerge!()({ count: 8 }));
      } else {
        await sync.withSnapshot!(async (reconcile) => {
          Object.assign(store.$state, reconcile({ count: 8 }));
        });
      }
      expect(store.$state.count).toBe(8);
      store.$state.count = 5;
      store.notifySubscriber();
      await sync.syncToSupabase();
      expect(upsert).toHaveBeenCalledTimes(2);
      expect(upsert).toHaveBeenLastCalledWith({ count: 5, user_id: 'user-1' });
      expect(sync.hasPendingChanges!()).toBe(false);
      sync.cleanup();
    }
  );
  it('invalidates an external-save hash when a pending snapshot is finally applied', async () => {
    const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
    const store = createMockStore({ reset: 5, other: 5 });
    const sync = useSupabaseSync({ store, table: 'test_table' });
    await sync.syncToSupabase();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const snapshot = sync.withSnapshot!(async (reconcile) => {
      await gate;
      Object.assign(store.$state, reconcile({ other: 8 }));
    });
    await Promise.resolve();
    store.$state.reset = 0;
    sync.acknowledgeExternalSave!({ reset: 0, other: 5 });
    release();
    await snapshot;
    store.$state.other = 5;
    store.notifySubscriber();
    await sync.syncToSupabase();
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert).toHaveBeenLastCalledWith({ reset: 0, other: 5, user_id: 'user-1' });
    sync.cleanup();
  });
  it.each(['paused', 'signed-out', 'disposed'])(
    'does not transform a gated %s save',
    async (gate) => {
      const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
      const transform = vi.fn((state) => state);
      const sync = useSupabaseSync({
        store: createMockStore({ value: 1 }),
        table: 'test_table',
        transform,
      });
      if (gate === 'paused') sync.pause();
      if (gate === 'signed-out') supabaseContext.user.loggedIn = false;
      if (gate === 'disposed') sync.cleanup();
      await sync.syncToSupabase();
      expect(transform).not.toHaveBeenCalled();
      expect(upsert).not.toHaveBeenCalled();
      sync.cleanup();
    }
  );
  it.each(['resolved-error', 'rejected-error'])(
    'retains a failed initial imperative save: %s',
    async (failure) => {
      const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
      if (failure === 'resolved-error')
        upsert.mockResolvedValueOnce({ error: { message: 'offline' } });
      else upsert.mockRejectedValueOnce(new Error('offline'));
      const sync = useSupabaseSync({
        store: createMockStore({ history: ['entry'] }),
        table: 'test_table',
      });
      expect(await sync.syncToSupabase()).toBeNull();
      expect(sync.hasPendingChanges!()).toBe(true);
      expect(await sync.syncToSupabase()).toEqual({ history: ['entry'] });
      expect(upsert).toHaveBeenCalledTimes(2);
      expect(sync.hasPendingChanges!()).toBe(false);
      sync.cleanup();
    }
  );
  it('merges only pending paths and protects edits saved during a snapshot read', async () => {
    const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
    const store = createMockStore({ pvp: { name: 'old', count: 5 }, pve: { name: 'old' } });
    const sync = useSupabaseSync({ store, table: 'test_table' });
    store.$state.pvp.count = 0;
    store.notifySubscriber();
    const reconcile = sync.captureRemoteMerge!();
    await sync.syncToSupabase();
    expect(sync.hasPendingChanges!()).toBe(false);
    const remote = { pvp: { name: 'remote', count: 5 }, pve: { name: 'other device' } };
    const result = reconcile(remote);
    expect(result).toEqual({ pvp: { name: 'remote', count: 0 }, pve: { name: 'other device' } });
    Object.assign(store.$state, result);
    // The saved zero remains acknowledged after the stale snapshot: a later
    // remote change must not be mistaken for a conflict with a pending edit.
    expect(sync.captureRemoteMerge!()({ pvp: { name: 'remote', count: 3 } })).toEqual({
      pvp: { name: 'remote', count: 3 },
    });
    // Applying one remote value must not make it a permanent local override.
    expect(sync.captureRemoteMerge!()({ pve: { name: 'newer remote' } })).toEqual({
      pve: { name: 'newer remote' },
    });
    sync.cleanup();
  });
  it('does not regress remote fields when a prior save finishes after reconciliation', async () => {
    const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
    let finish!: (result: { error: null }) => void;
    upsert.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    const store = createMockStore({ pvp: { count: 5, name: 'old' } });
    const sync = useSupabaseSync({ store, table: 'test_table' });
    store.$state.pvp.count = 0;
    store.notifySubscriber();
    const saving = sync.syncToSupabase();
    expect(upsert).toHaveBeenCalledOnce();
    Object.assign(store.$state, sync.captureRemoteMerge!()({ pvp: { count: 5, name: 'remote' } }));
    expect(store.$state.pvp).toEqual({ count: 0, name: 'remote' });
    finish({ error: null });
    await saving;
    const newer = sync.captureRemoteMerge!()({ pvp: { count: 3, name: 'newer remote' } });
    expect(newer).toEqual({ pvp: { count: 3, name: 'newer remote' } });
    sync.cleanup();
  });
  it('reads snapshots after saves and holds newer edits until reconciliation finishes', async () => {
    const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
    let finishSave!: (result: { error: null }) => void;
    let finishRead!: () => void;
    upsert.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishSave = resolve;
        })
    );
    const store = createMockStore({ count: 5, name: 'old' });
    const sync = useSupabaseSync({ store, table: 'test_table', debounceMs: 10 });
    store.$state.count = 0;
    store.notifySubscriber();
    const saving = sync.syncToSupabase();
    const read = vi.fn(async (reconcile) => {
      await new Promise<void>((resolve) => {
        finishRead = resolve;
      });
      Object.assign(store.$state, reconcile({ count: 3, name: 'old' }));
    });
    const snapshot = sync.withSnapshot!(read);
    await flushSync(0);
    expect(read).not.toHaveBeenCalled();
    finishSave({ error: null });
    await saving;
    await flushSync(0);
    expect(read).toHaveBeenCalledOnce();
    store.$state.name = 'pending local';
    store.notifySubscriber();
    sync.resume(); // A live-event resume cannot release the snapshot barrier.
    await flushSync(10);
    expect(upsert).toHaveBeenCalledOnce();
    finishRead();
    await snapshot;
    expect(store.$state).toEqual({ count: 3, name: 'pending local' });
    await flushSync(10);
    expect(upsert).toHaveBeenLastCalledWith({ count: 3, name: 'pending local', user_id: 'user-1' });
    sync.cleanup();
  });
  it('retains a domain-merged pending edit after the deferred save fails', async () => {
    const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
    const store = createMockStore({ mode: { count: 5, name: 'old' } });
    const sync = useSupabaseSync({ store, table: 'test_table', debounceMs: 10 });
    await sync.withSnapshot!(async (reconcile) => {
      store.$state.mode.count = 0;
      store.notifySubscriber();
      Object.assign(
        store.$state,
        reconcile({ mode: { count: 3, name: 'remote' } }, { mode: { count: 0, name: 'remote' } })
      );
    });
    upsert.mockResolvedValueOnce({ error: { code: '42501', message: 'write denied' } });
    await flushSync(10);
    expect(upsert).toHaveBeenCalledOnce();
    expect(sync.hasPendingChanges!()).toBe(true);
    Object.assign(store.$state, sync.captureRemoteMerge!()({ mode: { count: 4, name: 'newer' } }));
    expect(store.$state.mode).toEqual({ count: 0, name: 'newer' });
    await sync.syncToSupabase();
    expect(sync.hasPendingChanges!()).toBe(false);
    expect(sync.captureRemoteMerge!()({ mode: { count: 6, name: 'latest' } })).toEqual({
      mode: { count: 6, name: 'latest' },
    });
    sync.cleanup();
  });
  it('releases the snapshot barrier after a failed read', async () => {
    const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
    const store = createMockStore({ count: 0 });
    const sync = useSupabaseSync({ store, table: 'test_table', debounceMs: 10 });
    await expect(
      sync.withSnapshot!(async () => {
        throw new Error('read failed');
      })
    ).rejects.toThrow('read failed');
    store.$state.count = 1;
    store.notifySubscriber();
    await flushSync(10);
    expect(upsert).toHaveBeenCalledWith({ count: 1, user_id: 'user-1' });
    sync.cleanup();
  });
  it('queues resumed saves behind an in-flight write', async () => {
    const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
    let finishFirst!: (result: { error: null }) => void;
    upsert.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishFirst = resolve;
        })
    );
    const store = createMockStore({ value: 1 });
    const sync = useSupabaseSync({ store, table: 'test_table', debounceMs: 10 });
    const first = sync.syncToSupabase();
    store.$state.value = 2;
    store.notifySubscriber();
    sync.pause();
    sync.resume();
    await flushSync(10);
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert.mock.calls[0]?.[0]).toMatchObject({ value: 1 });
    finishFirst({ error: null });
    await first;
    await flushSync(0);
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert.mock.calls[1]?.[0]).toMatchObject({ value: 2 });
    expect(sync.hasPendingChanges?.()).toBe(false);
    sync.cleanup();
  });
  it('retains pending local edits across a remote reconciliation pause', async () => {
    const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
    const state = { local: 1, remote: 0 };
    const store = createMockStore(state);
    const sync = useSupabaseSync({ store, table: 'user_progress', debounceMs: 5 });
    store.notifySubscriber();
    expect(sync.hasPendingChanges?.()).toBe(true);
    sync.pause();
    state.remote = 2;
    store.notifySubscriber();
    await flushSync(5);
    expect(upsert).not.toHaveBeenCalled();
    sync.resume();
    await flushSync(5);
    expect(upsert).toHaveBeenCalledWith({ local: 1, remote: 2, user_id: 'user-1' });
    expect(sync.hasPendingChanges?.()).toBe(false);
    sync.cleanup();
  });
  it('saves an edit first made during a pause even when its debounce expires while paused', async () => {
    const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
    const state = { count: 0 };
    const store = createMockStore(state);
    const sync = useSupabaseSync({ store, table: 'user_progress', debounceMs: 5 });
    sync.pause();
    state.count = 3;
    store.notifySubscriber();
    await flushSync(5);
    expect(upsert).not.toHaveBeenCalled();
    expect(sync.hasPendingChanges?.()).toBe(true);
    sync.resume();
    await flushSync(5);
    expect(upsert).toHaveBeenCalledWith({ count: 3, user_id: 'user-1' });
    expect(sync.hasPendingChanges?.()).toBe(false);
    sync.cleanup();
  });
  it('syncs transformed data when store state contains non-cloneable references', async () => {
    const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
    const storeState = reactive({
      safeValue: 1,
      unsafeRef: window,
    });
    const store = createMockStore(storeState);
    const sync = useSupabaseSync({
      store,
      table: 'user_progress',
      debounceMs: 5,
      transform: (state: Record<string, unknown>) => ({
        safe_value: state.safeValue,
      }),
    });
    storeState.safeValue = 2;
    store.notifySubscriber();
    await flushSync(5);
    expect(from).toHaveBeenCalledWith('user_progress');
    expect(upsert).toHaveBeenCalledWith({
      safe_value: 2,
      user_id: 'user-1',
    });
    expect(loggerMock.warn).not.toHaveBeenCalled();
    sync.cleanup();
  });
  it('does not mutate store state while adding user_id to payload', async () => {
    const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
    const storeState = reactive<{ count: number; user_id?: string }>({
      count: 0,
    });
    const store = createMockStore(storeState);
    const sync = useSupabaseSync({
      store,
      table: 'user_preferences',
      debounceMs: 5,
    });
    storeState.count = 3;
    store.notifySubscriber();
    await flushSync(5);
    expect(storeState.user_id).toBeUndefined();
    expect(from).toHaveBeenCalledWith('user_preferences');
    expect(upsert).toHaveBeenCalledWith({
      count: 3,
      user_id: 'user-1',
    });
    sync.cleanup();
  });
  describe('cloud save status and bounded retries', () => {
    const RETRY_DELAYS = [10, 20] as const;
    const createRetryingSync = async (
      onSaveStatusChange = vi.fn(),
      reconcileBeforeRetry?: () => Promise<void>
    ) => {
      const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
      const store = createMockStore({ count: 0 });
      const sync = useSupabaseSync({
        store,
        table: 'user_progress',
        debounceMs: 5,
        retryDelaysMs: RETRY_DELAYS,
        reconcileBeforeRetry,
        onSaveStatusChange,
      });
      return { store, sync, onSaveStatusChange };
    };
    it('reports the first actual failure after reconciliation without scheduled retries', async () => {
      const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
      const store = createMockStore({ count: 0 });
      const sync = useSupabaseSync({
        store,
        table: 'user_progress',
        reconcileBeforeRetry: vi.fn(),
      });
      store.$state.count = 1;
      store.notifySubscriber();
      sync.requireReconciliation!();
      const reports = () =>
        loggerMock.error.mock.calls.filter(([tag]) => tag === '[monitor] sync_failed');
      expect(reports()).toEqual([]);
      upsert.mockResolvedValue({ error: { message: 'boom' } });
      await sync.retryNow();
      expect(reports()).toEqual([['[monitor] sync_failed', { cause: 'unknown' }]]);
      sync.cleanup();
    });
    it('marks changes pending until the cloud acknowledges them', async () => {
      const { store, sync, onSaveStatusChange } = await createRetryingSync();
      store.$state.count = 1;
      store.notifySubscriber();
      expect(sync.saveStatus.value.state).toBe('pending');
      await flushSync(5);
      expect(sync.saveStatus.value).toEqual({
        state: 'idle',
        failure: null,
        retryAttempt: 0,
        nextRetryAt: null,
      });
      const states = onSaveStatusChange.mock.calls.map(([status]) => status.state);
      expect(states).toEqual(['pending', 'saving', 'idle']);
      sync.cleanup();
    });
    it('retries on a bounded schedule and keeps changes pending after exhaustion', async () => {
      upsert.mockResolvedValue({ error: { message: 'Progress sync rate limit exceeded' } });
      const { store, sync } = await createRetryingSync();
      store.$state.count = 1;
      store.notifySubscriber();
      await flushSync(5);
      expect(upsert).toHaveBeenCalledTimes(1);
      expect(sync.saveStatus.value).toMatchObject({
        state: 'retry_scheduled',
        failure: 'rate_limited',
        retryAttempt: 1,
      });
      await vi.advanceTimersByTimeAsync(RETRY_DELAYS[0]);
      expect(upsert).toHaveBeenCalledTimes(2);
      expect(sync.saveStatus.value).toMatchObject({ state: 'retry_scheduled', retryAttempt: 2 });
      await vi.advanceTimersByTimeAsync(RETRY_DELAYS[1]);
      expect(upsert).toHaveBeenCalledTimes(3);
      expect(sync.saveStatus.value).toMatchObject({ state: 'failed', failure: 'rate_limited' });
      expect(sync.hasPendingChanges!()).toBe(true);
      // Exhaustion does not keep retrying in the background.
      await vi.advanceTimersByTimeAsync(1000);
      expect(upsert).toHaveBeenCalledTimes(3);
      sync.cleanup();
    });
    it('offers a manual retry after exhaustion that acknowledges the changes', async () => {
      upsert.mockResolvedValue({ error: { message: 'boom' } });
      const { store, sync } = await createRetryingSync();
      store.$state.count = 2;
      store.notifySubscriber();
      await flushSync(5);
      await vi.advanceTimersByTimeAsync(RETRY_DELAYS[0] + RETRY_DELAYS[1]);
      expect(sync.saveStatus.value).toMatchObject({ state: 'failed', failure: 'unknown' });
      expect(
        loggerMock.error.mock.calls.filter(([tag]) => tag === '[monitor] sync_failed')
      ).toEqual([['[monitor] sync_failed', { cause: 'unknown' }]]);
      upsert.mockResolvedValue({ error: null });
      await expect(sync.retryNow()).resolves.toBe(true);
      expect(upsert).toHaveBeenLastCalledWith({ count: 2, user_id: 'user-1' });
      expect(sync.saveStatus.value.state).toBe('idle');
      expect(sync.hasPendingChanges!()).toBe(false);
      sync.cleanup();
    });
    it.each(['before retry', 'during reconciliation'])(
      'defers a manual retry when sync pauses %s and saves on resume',
      async (pauseAt) => {
        const reconcile = vi.fn(async () => {
          if (pauseAt === 'during reconciliation') sync.pause();
        });
        const { store, sync } = await createRetryingSync(vi.fn(), reconcile);
        store.$state.count = 4;
        store.notifySubscriber();
        if (pauseAt === 'before retry') sync.pause();
        await expect(sync.retryNow()).resolves.toBe('deferred');
        expect(upsert).not.toHaveBeenCalled();
        expect(sync.saveStatus.value.state).toBe('pending');
        sync.resume();
        await flushSync(5);
        expect(upsert).toHaveBeenCalledExactlyOnceWith({ count: 4, user_id: 'user-1' });
        expect(sync.saveStatus.value.state).toBe('idle');
        sync.cleanup();
      }
    );
    it('restarts the retry budget after a manual retry fails again', async () => {
      upsert.mockResolvedValue({ error: { message: 'boom' } });
      const { store, sync } = await createRetryingSync();
      store.$state.count = 3;
      store.notifySubscriber();
      await flushSync(5);
      await vi.advanceTimersByTimeAsync(RETRY_DELAYS[0] + RETRY_DELAYS[1]);
      await expect(sync.retryNow()).resolves.toBe(false);
      expect(sync.saveStatus.value).toMatchObject({ state: 'retry_scheduled', retryAttempt: 1 });
      sync.cleanup();
    });
    it('classifies a thrown network error while offline', async () => {
      const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      upsert.mockRejectedValue(new TypeError('Failed to fetch'));
      const { store, sync } = await createRetryingSync();
      store.$state.count = 4;
      store.notifySubscriber();
      await flushSync(5);
      expect(sync.saveStatus.value).toMatchObject({ state: 'retry_scheduled', failure: 'offline' });
      onLine.mockRestore();
      sync.cleanup();
    });
    it('retries pending changes when connectivity returns', async () => {
      upsert.mockResolvedValueOnce({ error: { message: 'Failed to fetch' } });
      const { store, sync } = await createRetryingSync();
      store.$state.count = 5;
      store.notifySubscriber();
      await flushSync(5);
      expect(sync.saveStatus.value.state).toBe('retry_scheduled');
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(0);
      expect(upsert).toHaveBeenCalledTimes(2);
      expect(sync.saveStatus.value.state).toBe('idle');
      sync.cleanup();
    });
    it('merges the remote snapshot before a reconnect retry uploads', async () => {
      upsert.mockResolvedValueOnce({ error: { message: 'Failed to fetch' } });
      const order: string[] = [];
      const reconcile = vi.fn(async () => {
        order.push('reconcile');
      });
      upsert.mockImplementation(async () => {
        order.push('upload');
        return { error: null };
      });
      const { store, sync } = await createRetryingSync(vi.fn(), reconcile);
      store.$state.count = 7;
      store.notifySubscriber();
      await flushSync(5);
      order.length = 0;
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(0);
      expect(order).toEqual(['reconcile', 'upload']);
      expect(sync.saveStatus.value.state).toBe('idle');
      sync.cleanup();
    });
    it('does not upload a scheduled retry when the remote snapshot cannot be read', async () => {
      upsert.mockResolvedValue({ error: { message: 'boom' } });
      const reconcile = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
      const { store, sync } = await createRetryingSync(vi.fn(), reconcile);
      store.$state.count = 8;
      store.notifySubscriber();
      await flushSync(5);
      expect(upsert).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(RETRY_DELAYS[0]);
      expect(reconcile).toHaveBeenCalledTimes(1);
      expect(upsert).toHaveBeenCalledTimes(1);
      expect(sync.saveStatus.value).toMatchObject({ state: 'retry_scheduled', retryAttempt: 2 });
      expect(sync.hasPendingChanges!()).toBe(true);
      sync.cleanup();
    });
    it('uploads edits made after a failed save only through the reconciled retry', async () => {
      const order: string[] = [];
      const reconcile = vi.fn(async () => {
        order.push('reconcile');
      });
      upsert.mockImplementation(async (payload) => {
        order.push(`upload:${(payload as { count: number }).count}`);
        return order.length === 1 ? { error: { message: 'Failed to fetch' } } : { error: null };
      });
      const { store, sync } = await createRetryingSync(vi.fn(), reconcile);
      store.$state.count = 1;
      store.notifySubscriber();
      await flushSync(5);
      store.$state.count = 2;
      store.notifySubscriber();
      await vi.advanceTimersByTimeAsync(5);
      expect(order).toEqual(['upload:1']);
      await vi.advanceTimersByTimeAsync(RETRY_DELAYS[0]);
      expect(order).toEqual(['upload:1', 'reconcile', 'upload:2']);
      expect(sync.saveStatus.value.state).toBe('idle');
      sync.cleanup();
    });
    it.each([
      [new TypeError('Failed to fetch'), 'offline'],
      [new Error('Not authenticated'), 'auth'],
    ])('retains the exhausted failure cause after a new edit: %s', async (error, cause) => {
      upsert.mockResolvedValue({ error });
      const { store, sync } = await createRetryingSync(
        vi.fn(),
        vi.fn(async () => {})
      );
      store.$state.count = 1;
      store.notifySubscriber();
      await flushSync(5);
      await vi.advanceTimersByTimeAsync(RETRY_DELAYS[0] + RETRY_DELAYS[1]);
      expect(sync.saveStatus.value).toMatchObject({ state: 'failed', failure: cause });
      store.$state.count = 2;
      store.notifySubscriber();
      expect(sync.saveStatus.value).toMatchObject({ state: 'retry_scheduled', failure: cause });
      sync.cleanup();
    });
    it('restarts a reconciled schedule when an edit follows exhaustion', async () => {
      upsert.mockResolvedValue({ error: { message: 'boom' } });
      const reconcile = vi.fn(async () => {});
      const { store, sync } = await createRetryingSync(vi.fn(), reconcile);
      store.$state.count = 1;
      store.notifySubscriber();
      await flushSync(5);
      await vi.advanceTimersByTimeAsync(RETRY_DELAYS[0] + RETRY_DELAYS[1]);
      expect(sync.saveStatus.value.state).toBe('failed');
      expect(upsert).toHaveBeenCalledTimes(3);
      store.$state.count = 2;
      store.notifySubscriber();
      expect(sync.saveStatus.value).toMatchObject({ state: 'retry_scheduled', retryAttempt: 1 });
      await vi.advanceTimersByTimeAsync(5);
      expect(upsert).toHaveBeenCalledTimes(3);
      await vi.advanceTimersByTimeAsync(RETRY_DELAYS[0]);
      expect(reconcile).toHaveBeenCalledTimes(3);
      expect(upsert).toHaveBeenLastCalledWith({ count: 2, user_id: 'user-1' });
      sync.cleanup();
    });
    it('stays bounded when each reconciled retry reads through a snapshot', async () => {
      upsert.mockResolvedValue({ error: { message: 'boom' } });
      let snapshotRead: (() => Promise<void>) | null = null;
      const { store, sync } = await createRetryingSync(vi.fn(), () => snapshotRead!());
      snapshotRead = () => sync.withSnapshot!(async () => {});
      store.$state.count = 1;
      store.notifySubscriber();
      await flushSync(5);
      await vi.advanceTimersByTimeAsync(1000);
      expect(upsert).toHaveBeenCalledTimes(3);
      expect(sync.saveStatus.value.state).toBe('failed');
      sync.cleanup();
    });
    it('re-arms a reconciled retry that finished while sync was paused', async () => {
      upsert.mockResolvedValueOnce({ error: { message: 'boom' } });
      const reconcile = vi.fn(async () => {});
      const { store, sync } = await createRetryingSync(vi.fn(), reconcile);
      store.$state.count = 1;
      store.notifySubscriber();
      await flushSync(5);
      sync.pause();
      await vi.advanceTimersByTimeAsync(RETRY_DELAYS[0]);
      expect(reconcile).toHaveBeenCalledTimes(1);
      expect(upsert).toHaveBeenCalledTimes(1);
      sync.resume();
      expect(sync.saveStatus.value.state).toBe('retry_scheduled');
      await vi.advanceTimersByTimeAsync(RETRY_DELAYS[1]);
      expect(upsert).toHaveBeenCalledTimes(2);
      expect(sync.saveStatus.value.state).toBe('idle');
      sync.cleanup();
    });
    it('reconciles an edit made while the recovering retry was in flight', async () => {
      let finishRetry: (value: { error: null }) => void = () => {};
      upsert
        .mockResolvedValueOnce({ error: { message: 'boom' } })
        .mockImplementationOnce(() => new Promise((resolve) => (finishRetry = resolve)));
      const reconcile = vi.fn(async () => {});
      const { store, sync } = await createRetryingSync(vi.fn(), reconcile);
      store.$state.count = 1;
      store.notifySubscriber();
      await flushSync(5);
      await vi.advanceTimersByTimeAsync(RETRY_DELAYS[0]);
      expect(upsert).toHaveBeenCalledTimes(2);
      store.$state.count = 2;
      store.notifySubscriber();
      finishRetry({ error: null });
      await vi.advanceTimersByTimeAsync(5);
      // The follow-up waits for its own reconciled retry instead of a direct upload.
      expect(upsert).toHaveBeenCalledTimes(2);
      expect(reconcile).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(RETRY_DELAYS[0]);
      expect(reconcile).toHaveBeenCalledTimes(2);
      expect(upsert).toHaveBeenCalledTimes(3);
      expect(upsert).toHaveBeenLastCalledWith({ count: 2, user_id: 'user-1' });
      expect(sync.saveStatus.value.state).toBe('idle');
      sync.cleanup();
    });
    it('gates imperative saves until a required reconciliation succeeds', async () => {
      const reconcile = vi
        .fn()
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValue(undefined);
      const { store, sync } = await createRetryingSync(vi.fn(), reconcile);
      store.$state.count = 3;
      store.notifySubscriber();
      sync.requireReconciliation!();
      await expect(sync.syncToSupabase()).resolves.toBeNull();
      expect(upsert).not.toHaveBeenCalled();
      expect(sync.hasPendingChanges!()).toBe(true);
      await expect(sync.retryNow()).resolves.toBe(true);
      expect(reconcile).toHaveBeenCalledTimes(2);
      expect(upsert).toHaveBeenLastCalledWith({ count: 3, user_id: 'user-1' });
      sync.cleanup();
    });
    it('rejects detached imperative snapshots while reconciliation is required', async () => {
      const reconcile = vi.fn(async () => {});
      const { store, sync } = await createRetryingSync(vi.fn(), reconcile);
      store.$state.count = 3;
      sync.requireReconciliation!();
      await expect(sync.syncToSupabase({ count: 9 })).resolves.toBeNull();
      expect(reconcile).not.toHaveBeenCalled();
      expect(upsert).not.toHaveBeenCalled();
      expect(store.$state.count).toBe(3);
      expect(sync.hasPendingChanges!()).toBe(true);
      await sync.syncToSupabase();
      expect(reconcile).toHaveBeenCalledOnce();
      expect(upsert).toHaveBeenLastCalledWith({ count: 3, user_id: 'user-1' });
      sync.cleanup();
    });
    it('drops queued stale payloads and does not acknowledge an in-flight save after the gate changes', async () => {
      let release!: (result: { error: null }) => void;
      upsert.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = resolve;
          })
      );
      const reconcile = vi.fn(async () => {});
      const { store, sync } = await createRetryingSync(vi.fn(), reconcile);
      store.$state.count = 1;
      const first = sync.syncToSupabase();
      store.$state.count = 2;
      const queued = sync.syncToSupabase();
      sync.requireReconciliation!();
      release({ error: null });
      await Promise.all([first, queued]);
      expect(upsert).toHaveBeenCalledTimes(1);
      expect(sync.hasPendingChanges!()).toBe(true);
      store.$state.count = 4;
      await sync.retryNow();
      expect(reconcile).toHaveBeenCalledOnce();
      expect(upsert).toHaveBeenLastCalledWith({ count: 4, user_id: 'user-1' });
      sync.cleanup();
    });
    it('reconciles after pause/resume even when an external acknowledgement arrives', async () => {
      const { store, sync } = await createRetryingSync(vi.fn(), () => readSnapshot());
      const readSnapshot = () =>
        sync.withSnapshot!(async () => {
          store.$state.count = 7;
        });
      sync.pause();
      sync.requireReconciliation!();
      sync.acknowledgeExternalSave!({ count: 0 });
      expect(sync.hasPendingChanges!()).toBe(true);
      sync.resume();
      await vi.advanceTimersByTimeAsync(RETRY_DELAYS[0]);
      expect(upsert).toHaveBeenLastCalledWith({ count: 7, user_id: 'user-1' });
      expect(sync.hasPendingChanges!()).toBe(false);
      sync.cleanup();
    });
    it('fails closed without a reader for a required reconciliation', async () => {
      const { useSupabaseSync } = await import('@/composables/supabase/useSupabaseSync');
      const store = createMockStore({ count: 3 });
      const sync = useSupabaseSync({ store, table: 'test_table' });
      sync.requireReconciliation!();
      await expect(sync.syncToSupabase()).resolves.toBeNull();
      expect(upsert).not.toHaveBeenCalled();
      expect(sync.hasPendingChanges!()).toBe(true);
      sync.cleanup();
    });
    it('does not let an older snapshot clear a newer reconciliation requirement', async () => {
      let finishRead!: () => void;
      const reconcile = vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise<void>((resolve) => {
              finishRead = resolve;
            })
        )
        .mockResolvedValue(undefined);
      const { sync } = await createRetryingSync(vi.fn(), reconcile);
      sync.requireReconciliation!();
      const saving = sync.syncToSupabase();
      expect(reconcile).toHaveBeenCalledOnce();
      sync.requireReconciliation!();
      finishRead();
      await saving;
      expect(reconcile).toHaveBeenCalledTimes(2);
      expect(upsert).toHaveBeenCalledOnce();
      sync.cleanup();
    });
    it('retains pending recovery when the only in-flight save completes after the gate opens', async () => {
      let release!: (result: { error: null }) => void;
      upsert.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = resolve;
          })
      );
      const { store, sync } = await createRetryingSync(
        vi.fn(),
        vi.fn(async () => {})
      );
      store.$state.count = 3;
      const saving = sync.syncToSupabase();
      sync.requireReconciliation!();
      release({ error: null });
      await saving;
      expect(sync.hasPendingChanges!()).toBe(true);
      sync.cleanup();
    });
    it('never revives pre-reconciliation queued payloads after a fast reader closes the gate', async () => {
      let release!: (result: { error: null }) => void;
      upsert.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = resolve;
          })
      );
      const reconcile = vi.fn(async () => {});
      const { store, sync } = await createRetryingSync(vi.fn(), reconcile);
      store.$state.count = 1;
      const first = sync.syncToSupabase();
      store.$state.count = 2;
      const queued = sync.syncToSupabase();
      sync.requireReconciliation!();
      store.$state.count = 3;
      const latest = sync.retryNow();
      await Promise.resolve();
      await Promise.resolve();
      release({ error: null });
      await Promise.all([first, queued, latest]);
      expect(upsert).toHaveBeenCalledTimes(2);
      expect(upsert).toHaveBeenLastCalledWith({ count: 3, user_id: 'user-1' });
      sync.cleanup();
    });
    it('blocks the transport abort retry when external reconciliation becomes required', async () => {
      upsert.mockResolvedValueOnce({ error: { message: 'AbortError' } });
      const reconcile = vi.fn().mockRejectedValue(new Error('offline'));
      const { store, sync } = await createRetryingSync(vi.fn(), reconcile);
      store.$state.count = 3;
      const saving = sync.syncToSupabase();
      await Promise.resolve();
      sync.requireReconciliation!();
      await vi.advanceTimersByTimeAsync(150);
      await saving;
      expect(upsert).toHaveBeenCalledOnce();
      expect(sync.hasPendingChanges!()).toBe(true);
      sync.cleanup();
    });
    it('does not revive an aborted payload when a fast reconciliation finishes during its retry delay', async () => {
      upsert.mockResolvedValueOnce({ error: { message: 'AbortError' } });
      const { store, sync } = await createRetryingSync(
        vi.fn(),
        vi.fn(async () => {})
      );
      store.$state.count = 1;
      const first = sync.syncToSupabase();
      await Promise.resolve();
      sync.requireReconciliation!();
      store.$state.count = 9;
      const latest = sync.retryNow();
      await vi.advanceTimersByTimeAsync(150);
      await Promise.all([first, latest]);
      expect(upsert).toHaveBeenCalledTimes(2);
      expect(upsert).toHaveBeenLastCalledWith({ count: 9, user_id: 'user-1' });
      sync.cleanup();
    });
    it('acknowledges a state saved outside the controller without uploading it again', async () => {
      const { store, sync } = await createRetryingSync();
      store.$state.count = 3;
      store.notifySubscriber();
      expect(sync.saveStatus.value.state).toBe('pending');
      sync.acknowledgeExternalSave!({ count: 3 });
      expect(sync.saveStatus.value.state).toBe('idle');
      expect(sync.hasPendingChanges!()).toBe(false);
      await flushSync(5);
      expect(upsert).not.toHaveBeenCalled();
      sync.cleanup();
    });
    it('keeps an edit that differs from the externally saved state pending', async () => {
      const { store, sync } = await createRetryingSync();
      store.$state.count = 4;
      store.notifySubscriber();
      sync.acknowledgeExternalSave!({ count: 3 });
      expect(sync.hasPendingChanges!()).toBe(true);
      await flushSync(5);
      expect(upsert).toHaveBeenCalledWith({ count: 4, user_id: 'user-1' });
      sync.cleanup();
    });
    it('stops scheduled retries after cleanup', async () => {
      upsert.mockResolvedValue({ error: { message: 'boom' } });
      const { store, sync } = await createRetryingSync();
      store.$state.count = 6;
      store.notifySubscriber();
      await flushSync(5);
      sync.cleanup();
      await vi.advanceTimersByTimeAsync(1000);
      expect(upsert).toHaveBeenCalledTimes(1);
      await expect(sync.retryNow()).resolves.toBe(false);
    });
  });
  describe('classifyCloudSaveFailure', () => {
    it.each([
      [{ message: 'Progress sync rate limit exceeded' }, 'rate_limited'],
      [{ message: 'Not authenticated' }, 'auth'],
      [new TypeError('Failed to fetch'), 'offline'],
      [{ message: 'relation missing' }, 'unknown'],
      [null, 'unknown'],
    ])('classifies %o as %s', async (error, expected) => {
      const { classifyCloudSaveFailure } = await import('@/composables/supabase/useSupabaseSync');
      expect(classifyCloudSaveFailure(error)).toBe(expected);
    });
  });
});
