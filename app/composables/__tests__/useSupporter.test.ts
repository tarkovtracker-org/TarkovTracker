// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, reactive } from 'vue';
import { resolveSupportBanner } from '@/features/dashboard/supportBanner';
import { createDeferred } from '#tests/test-helpers/createDeferred';
const userState = reactive({
  id: 'user-1',
  loggedIn: true,
});
const mockMaybeSingle = vi.fn();
const createdChannels: Array<{
  name: string;
  on: ReturnType<typeof vi.fn>;
  subscribe: ReturnType<typeof vi.fn>;
}> = [];
const mockChannel = vi.fn();
const mockFetch = vi.fn();
const mockRemoveChannel = vi.fn();
const mockSupabase = {
  client: {
    auth: {
      getSession: vi.fn(),
      refreshSession: vi.fn(),
    },
    channel: mockChannel,
    from: vi.fn((table: string) => {
      const selection = {
        select: vi.fn(() => selection),
        eq: vi.fn(() => selection),
        maybeSingle: mockMaybeSingle,
      };
      if (table !== 'supporter_account_status') {
        throw new Error('Unexpected supporter table: ' + table);
      }
      return selection;
    }),
    removeChannel: mockRemoveChannel,
  },
  user: userState,
};
vi.mock('@/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
}));
mockNuxtImport('useNuxtApp', () => () => ({
  $supabase: mockSupabase,
  $i18n: { t: (key: string) => key },
}));
describe('useSupporter', () => {
  beforeEach(async () => {
    vi.resetModules();
    userState.id = 'user-1';
    userState.loggedIn = true;
    vi.stubGlobal('$fetch', mockFetch);
    mockMaybeSingle.mockReset();
    mockChannel.mockReset();
    mockFetch.mockReset();
    mockRemoveChannel.mockReset();
    mockSupabase.client.auth.getSession.mockReset();
    mockSupabase.client.auth.refreshSession.mockReset();
    mockSupabase.client.from.mockClear();
    createdChannels.length = 0;
    const { useSupporter } = await import('@/composables/useSupporter');
    useSupporter().reset();
  });
  const mountLivePage = async () => {
    const { useSupporterRealtime } = await import('@/composables/useSupporter');
    return mount({
      setup() {
        useSupporterRealtime();
        return () => null;
      },
    });
  };
  const fakeChannel = () => ({ on: vi.fn().mockReturnThis(), subscribe: vi.fn().mockReturnThis() });
  it('shares one pending join across overlapping pages and retains the badge on exit', async () => {
    const { useSupporter } = await import('@/composables/useSupporter');
    const supporter = useSupporter();
    const live = fakeChannel();
    mockChannel.mockReturnValue(live);
    mockMaybeSingle.mockResolvedValue({
      data: { pass_paid_at: '2026-12-01', pass_expires_at: null },
      error: null,
    });
    await supporter.fetchStatus(userState.id);
    const first = await mountLivePage();
    const second = await mountLivePage();
    await flushPromises();
    expect(mockChannel).toHaveBeenCalledOnce();
    expect(supporter.badgeLabel.value).toBe('Timmy');
    first.unmount();
    expect(mockRemoveChannel).not.toHaveBeenCalled();
    live.subscribe.mock.calls[0]![0]('SUBSCRIBED');
    await flushPromises();
    second.unmount();
    expect(mockRemoveChannel).toHaveBeenCalledExactlyOnceWith(live);
    expect(supporter.badgeLabel.value).toBe('Timmy');
    live.on.mock.calls[0]![2]();
    expect(mockMaybeSingle).toHaveBeenCalledTimes(2);
  });
  it('holds purchase controls until the page refresh replaces cached non-ownership', async () => {
    const { useSupporter } = await import('@/composables/useSupporter');
    const supporter = useSupporter();
    const live = fakeChannel();
    mockChannel.mockReturnValue(live);
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    await supporter.fetchStatus(userState.id);
    const page = await mountLivePage();
    await flushPromises();
    expect(supporter.hasCurrentStatus.value).toBe(true);
    expect(supporter.checkoutPending.value).toBe(true);
    mockMaybeSingle.mockResolvedValueOnce({ data: { season_pass_state: 'paid' }, error: null });
    live.subscribe.mock.calls[0]![0]('SUBSCRIBED');
    await flushPromises();
    expect(supporter.seasonPassStatus.value).toBe('paid');
    expect(supporter.checkoutPending.value).toBe(false);
    page.unmount();
  });
  it.each([false, true])(
    'keeps a checkout read after page exit unless reset: %s',
    async (reset) => {
      const { useSupporter } = await import('@/composables/useSupporter');
      const supporter = useSupporter();
      mockChannel.mockReturnValue(fakeChannel());
      const page = await mountLivePage();
      await flushPromises();
      const pending = createDeferred<{ data: { pass_paid_at: string }; error: null }>();
      mockMaybeSingle.mockReturnValueOnce(pending.promise);
      const read = supporter.fetchStatus(userState.id);
      page.unmount();
      if (reset) supporter.reset();
      pending.resolve({ data: { pass_paid_at: '2026-12-01' }, error: null });
      await expect(read).resolves.toBe(!reset);
      expect(supporter.badgeLabel.value).toBe(reset ? null : 'Timmy');
      expect(supporter.checkoutPending.value).toBe(false);
    }
  );
  it('drops late joins and change notifications on account switch and logout', async () => {
    const first = fakeChannel();
    const second = fakeChannel();
    mockChannel.mockReturnValueOnce(first).mockReturnValueOnce(second);
    userState.loggedIn = false;
    const page = await mountLivePage();
    await flushPromises();
    expect(mockChannel).not.toHaveBeenCalled();
    userState.loggedIn = true;
    await flushPromises();
    userState.id = 'user-2';
    await flushPromises();
    expect(mockChannel.mock.calls).toEqual([
      ['supporters:user-1', { config: { private: true } }],
      ['supporters:user-2', { config: { private: true } }],
    ]);
    first.subscribe.mock.calls[0]![0]('SUBSCRIBED');
    userState.loggedIn = false;
    await flushPromises();
    second.subscribe.mock.calls[0]![0]('CHANNEL_ERROR');
    second.on.mock.calls[1]![2]();
    page.unmount();
    expect(mockRemoveChannel.mock.calls).toEqual([[first], [second]]);
    expect(mockMaybeSingle).not.toHaveBeenCalled();
  });
  it('does not rejoin or fall back after leaving during pending topic release', async () => {
    const leaving = createDeferred<string>();
    mockRemoveChannel.mockReturnValueOnce(leaving.promise);
    mockChannel.mockReturnValue(fakeChannel());
    const first = await mountLivePage();
    await flushPromises();
    first.unmount();
    const next = await mountLivePage();
    await flushPromises();
    next.unmount();
    leaving.resolve('ok');
    await flushPromises();
    expect(mockChannel).toHaveBeenCalledOnce();
    expect(mockMaybeSingle).not.toHaveBeenCalled();
  });
  it('refreshes by read when an unclean leave prevents a new join', async () => {
    mockRemoveChannel.mockResolvedValueOnce('error');
    mockChannel.mockReturnValue(fakeChannel());
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
    const first = await mountLivePage();
    await flushPromises();
    first.unmount();
    const next = await mountLivePage();
    await flushPromises();
    expect(mockChannel).toHaveBeenCalledOnce();
    expect(mockMaybeSingle).toHaveBeenCalledOnce();
    next.unmount();
  });
  const startInitialSubscription = async () => {
    const nextChannel = { on: vi.fn(), subscribe: vi.fn() };
    nextChannel.on.mockReturnValue(nextChannel);
    nextChannel.subscribe.mockReturnValue(nextChannel);
    mockChannel.mockReturnValue(nextChannel);
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
    const { useSupporter } = await import('@/composables/useSupporter');
    const supporter = useSupporter();
    const subscribing = supporter.subscribe('user-1');
    await vi.waitFor(() => expect(nextChannel.subscribe).toHaveBeenCalled());
    return {
      supporter,
      subscribing,
      nextChannel,
      status: nextChannel.subscribe.mock.calls[0]?.[0],
    };
  };
  it('projects pass-only Timmy access without creating a billing subscription', async () => {
    const { useSupporter } = await import('@/composables/useSupporter');
    const status = useSupporter();
    mockMaybeSingle.mockResolvedValue({
      data: { pass_paid_at: '2026-12-22T12:00:00Z', pass_expires_at: null, christmas_2026: true },
      error: null,
    });
    await status.fetchStatus('user-1');
    expect(status.activeTier.value).toBe('timmy');
    expect(status.billingSubscription.value).toBeNull();
    expect(status.isActiveSubscriber.value).toBe(false);
    expect(status.hasHolidayBadge.value).toBe(true);
    userState.id = 'user-2';
    expect(status.activeTier.value).toBeNull();
    expect(status.hasHolidayBadge.value).toBe(false);
  });
  it('catches a payment between joining and Postgres change delivery', async () => {
    const { supporter, subscribing, status, nextChannel } = await startInitialSubscription();
    status('SUBSCRIBED');
    await subscribing;
    expect(supporter.activeTier.value).toBeNull();
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        pass_paid_at: '2026-12-17T00:00:00Z',
        pass_expires_at: null,
        season_pass_state: 'paid',
      },
      error: null,
    });
    const ready = nextChannel.on.mock.calls.find(([event]) => event === 'system');
    ready?.[2]({ extension: 'postgres_changes', status: 'ok' });
    await vi.waitFor(() => expect(supporter.activeTier.value).toBe('timmy'));
  });
  it('reads one account row and refreshes for delayed payment, an extension, and a refund', async () => {
    const { supporter, subscribing, status, nextChannel } = await startInitialSubscription();
    status('SUBSCRIBED');
    await expect(subscribing).resolves.toBe(true);
    expect(mockSupabase.client.from).toHaveBeenCalledExactlyOnceWith('supporter_account_status');
    const notification = nextChannel.on.mock.calls.find(
      (call) => call[1].table === 'season_pass_notifications'
    );
    expect(notification?.[1]).toMatchObject({ filter: 'user_id=eq.user-1' });
    const pass = { pass_paid_at: '2026-12-07T00:00:00Z', pass_expires_at: '2099-01-01T00:00:00Z' };
    mockMaybeSingle.mockResolvedValueOnce({
      data: { ...pass, season_pass_state: 'paid' },
      error: null,
    });
    notification?.[2]();
    await vi.waitFor(() => expect(supporter.activeTier.value).toBe('timmy'));
    mockMaybeSingle.mockResolvedValueOnce({
      data: { ...pass, pass_expires_at: '2099-02-01T00:00:00Z', season_pass_state: 'paid' },
      error: null,
    });
    notification?.[2]();
    await vi.waitFor(() =>
      expect(supporter.activeSeasonPass.value?.expiresAt).toBe('2099-02-01T00:00:00Z')
    );
    mockMaybeSingle.mockResolvedValueOnce({ data: { season_pass_state: 'revoked' }, error: null });
    notification?.[2]();
    await vi.waitFor(() => expect(supporter.seasonPassStatus.value).toBe('revoked'));
    expect(supporter.activeTier.value).toBeNull();
    expect(mockMaybeSingle).toHaveBeenCalledTimes(4);
    supporter.unsubscribe();
  });
  it('expires a pass locally without another account request', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T00:00:00Z'));
    const scope = effectScope();
    try {
      const { useSupporter } = await import('@/composables/useSupporter');
      const supporter = scope.run(() => useSupporter())!;
      mockMaybeSingle.mockResolvedValue({
        data: {
          pass_paid_at: '2026-12-10T00:00:00Z',
          pass_expires_at: '2026-12-11T00:00:01Z',
          season_pass_state: 'paid',
        },
        error: null,
      });
      await expect(supporter.fetchStatus('user-1')).resolves.toBe(true);
      expect(supporter.activeTier.value).toBe('timmy');
      await vi.advanceTimersByTimeAsync(1000);
      expect(supporter.activeTier.value).toBeNull();
      expect(supporter.seasonPassStatus.value).toBe('paid');
      expect(mockMaybeSingle).toHaveBeenCalledOnce();
    } finally {
      scope.stop();
      vi.useRealTimers();
    }
  });
  it('translates the expired pass checkout instead of showing the fetch error', async () => {
    mockSupabase.client.auth.getSession.mockResolvedValue({
      data: { session: { access_token: 'fixture-access-token' } },
      error: null,
    });
    mockFetch.mockRejectedValue(
      Object.assign(new Error('HTTP 409'), {
        data: { data: { code: 'season_pass_checkout_expired' } },
      })
    );
    const { useSupporter } = await import('@/composables/useSupporter');
    const supporter = useSupporter();
    await expect(supporter.createSeasonPassCheckout()).resolves.toBeNull();
    expect(supporter.error.value).toBe('page.supporter.season_pass_checkout_expired');
    expect(supporter.checkoutPending.value).toBe(false);
  });
  it('removes cached pass access when the pass read fails', async () => {
    const { useSupporter } = await import('@/composables/useSupporter');
    const supporter = useSupporter();
    mockMaybeSingle.mockResolvedValueOnce({
      data: { pass_paid_at: '2026-12-07T00:00:00Z', pass_expires_at: '2099-01-01T00:00:00Z' },
      error: null,
    });
    expect(await supporter.fetchStatus('user-1')).toBe(true);
    expect(supporter.activeTier.value).toBe('timmy');
    expect(mockSupabase.client.from).toHaveBeenCalledWith('supporter_account_status');
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: { message: 'Unavailable' } });
    expect(await supporter.fetchStatus('user-1')).toBe(false);
    expect(supporter.activeTier.value).toBeNull();
    expect(supporter.error.value).toBe('Unavailable');
  });
  it('keeps past-due billing management separate from projected prepaid access', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-09T00:00:00Z'));
    const scope = effectScope();
    try {
      const { useSupporter } = await import('@/composables/useSupporter');
      const status = scope.run(() => useSupporter())!;
      mockMaybeSingle.mockResolvedValue({
        data: {
          type: 'subscription',
          status: 'past_due',
          tier: 'chad',
          stripe_subscription_id: 'sub_past_due',
          has_ever_supported: true,
          started_at: '2026-01-01T00:00:00Z',
          expires_at: '2026-10-08T00:00:00Z',
          one_time_tier: 'scav',
          one_time_remaining_seconds: 30 * 86400,
        },
        error: null,
      });
      await status.fetchStatus('user-1');
      expect(mockSupabase.client.from).toHaveBeenCalledWith('supporter_account_status');
      expect(status.supporter.value).toMatchObject({ type: 'one_time', tier: 'scav' });
      expect(status.isActiveSubscriber.value).toBe(false);
      expect(status.isSubscribed.value).toBe(true);
      expect(status.billingSubscription.value).toMatchObject({
        type: 'subscription',
        status: 'past_due',
        tier: 'chad',
        stripeSubscriptionId: 'sub_past_due',
      });
      vi.setSystemTime(new Date('2026-11-08T00:00:00Z'));
      await vi.advanceTimersByTimeAsync(1000);
      expect(status.activeTier.value).toBe('supporter');
      expect(status.isSubscribed.value).toBe(true);
      status.reset();
      expect(status.billingSubscription.value).toBeNull();
      expect(status.isSubscribed.value).toBe(false);
    } finally {
      scope.stop();
      vi.useRealTimers();
    }
  });
  it.each(['expired', 'cancelled'] as const)(
    'allows a new subscription after the recorded subscription is %s',
    async (subscriptionStatus) => {
      const { useSupporter } = await import('@/composables/useSupporter');
      const status = useSupporter();
      mockMaybeSingle.mockResolvedValue({
        data: {
          type: 'subscription',
          status: subscriptionStatus,
          tier: 'chad',
          stripe_subscription_id: 'sub_ended',
          has_ever_supported: true,
          started_at: '2026-01-01T00:00:00Z',
          expires_at: '2026-01-01T00:00:00Z',
        },
        error: null,
      });
      await status.fetchStatus('user-1');
      expect(status.isSubscribed.value).toBe(false);
      expect(status.billingSubscription.value?.stripeSubscriptionId).toBe('sub_ended');
    }
  );
  it('updates the badge tier and active subscription when loaded access expires', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-07T00:00:00Z'));
    const scope = effectScope();
    try {
      const { useSupporter } = await import('@/composables/useSupporter');
      const status = scope.run(() => useSupporter())!;
      mockMaybeSingle.mockResolvedValue({
        data: {
          status: 'active',
          type: 'subscription',
          tier: 'scav',
          has_ever_supported: true,
          started_at: '2026-01-01T00:00:00Z',
          expires_at: '2026-10-07T00:00:01Z',
        },
        error: null,
      });
      await status.fetchStatus('user-1');
      expect(status.activeTier.value).toBe('scav');
      expect(status.isActiveSubscriber.value).toBe(true);
      await vi.advanceTimersByTimeAsync(1000);
      expect(status.activeTier.value).toBe('supporter');
      expect(status.isActiveSubscriber.value).toBe(false);
    } finally {
      scope.stop();
      vi.useRealTimers();
    }
  });
  it('refreshes status after the first join and each rejoin to close the read/join gap', async () => {
    const { supporter, subscribing, status } = await startInitialSubscription();
    expect(mockMaybeSingle).not.toHaveBeenCalled();
    const concurrent = supporter.subscribe('user-1');
    status('SUBSCRIBED');
    await expect(concurrent).resolves.toBe(true);
    await expect(subscribing).resolves.toBe(true);
    expect(mockMaybeSingle).toHaveBeenCalledOnce();
    status('SUBSCRIBED');
    expect(mockMaybeSingle).toHaveBeenCalledTimes(2);
    supporter.unsubscribe();
  });
  it('loads supporter status while a join is deferred and refreshes once it subscribes', async () => {
    vi.useFakeTimers();
    const { installRealtimeVisibility } = await import('@/utils/realtime/channel');
    const { useSupporter } = await import('@/composables/useSupporter');
    const supporter = useSupporter();
    const channel = { on: vi.fn(), subscribe: vi.fn() };
    channel.on.mockReturnValue(channel);
    mockChannel.mockReturnValue(channel);
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
    const transport = {
      connect: vi.fn(),
      disconnect: vi.fn(),
      getChannels: () => [channel],
      setAuth: vi.fn(),
    } as unknown as Parameters<typeof installRealtimeVisibility>[0];
    Object.assign(mockSupabase.client, { realtime: transport });
    const page = Object.assign(new EventTarget(), {
      visibilityState: 'hidden' as DocumentVisibilityState,
    });
    const dispose = installRealtimeVisibility(
      transport,
      async () => ({ accessToken: 'user-token', isCurrent: () => true }),
      page
    );
    try {
      await vi.advanceTimersByTimeAsync(60_000);
      const completed = vi.fn();
      void supporter.subscribe('user-1').then(completed);
      await vi.advanceTimersByTimeAsync(0);
      expect(completed).toHaveBeenCalledWith(true);
      expect(mockMaybeSingle).toHaveBeenCalledOnce();
      expect(channel.subscribe).not.toHaveBeenCalled();
      page.visibilityState = 'visible';
      page.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
      expect(channel.subscribe).toHaveBeenCalledOnce();
      channel.subscribe.mock.calls[0]![0]('SUBSCRIBED');
      expect(mockMaybeSingle).toHaveBeenCalledTimes(2);
    } finally {
      dispose();
      supporter.unsubscribe();
      Reflect.deleteProperty(mockSupabase.client, 'realtime');
      vi.useRealTimers();
    }
  });
  it.each([true, false])(
    'settles initialization from a superseding refresh (success: %s)',
    async (success) => {
      const { supporter, subscribing, status, nextChannel } = await startInitialSubscription();
      const initial = createDeferred<{ data: null; error: null }>();
      const replacement = createDeferred<{ data: null; error: { message: string } | null }>();
      mockMaybeSingle.mockReturnValueOnce(initial.promise).mockReturnValueOnce(replacement.promise);
      const settled = vi.fn();
      void subscribing.then(settled);
      status('SUBSCRIBED');
      nextChannel.on.mock.calls[0]?.[2]();
      initial.resolve({ data: null, error: null });
      await initial.promise;
      await Promise.resolve();
      expect(settled).not.toHaveBeenCalled();
      replacement.resolve({ data: null, error: success ? null : { message: 'offline' } });
      await expect(subscribing).resolves.toBe(success);
      expect(mockMaybeSingle).toHaveBeenCalledTimes(2);
      supporter.unsubscribe();
    }
  );
  it('reports a successful initial status read despite an unrelated checkout failure', async () => {
    const { supporter, subscribing, status } = await startInitialSubscription();
    const initial = createDeferred<{ data: null; error: null }>();
    mockMaybeSingle.mockReturnValueOnce(initial.promise);
    mockSupabase.client.auth.getSession.mockResolvedValue({
      data: { session: { access_token: 'test-token' } },
    });
    mockFetch.mockRejectedValueOnce(new Error('checkout failed'));
    status('SUBSCRIBED');
    await expect(supporter.createCheckout({ mode: 'payment' })).resolves.toBeNull();
    expect(supporter.error.value).toBe('checkout failed');
    initial.resolve({ data: null, error: null });
    await expect(subscribing).resolves.toBe(true);
    supporter.unsubscribe();
  });
  it('loads once when the initial join fails and ignores disposed channel callbacks', async () => {
    const { supporter, subscribing, nextChannel, status } = await startInitialSubscription();
    status('CHANNEL_ERROR');
    await expect(subscribing).resolves.toBe(true);
    status('TIMED_OUT');
    expect(mockMaybeSingle).toHaveBeenCalledOnce();
    status('SUBSCRIBED');
    expect(mockMaybeSingle).toHaveBeenCalledTimes(2);
    supporter.unsubscribe();
    status('SUBSCRIBED');
    nextChannel.on.mock.calls[0]?.[2]();
    expect(mockMaybeSingle).toHaveBeenCalledTimes(2);
  });
  it('settles an initial read waiter when its session is reset before joining', async () => {
    const { supporter, subscribing } = await startInitialSubscription();
    supporter.reset();
    await expect(subscribing).resolves.toBe(false);
    expect(mockMaybeSingle).not.toHaveBeenCalled();
  });
  it('reports a failed initial read and retries on the same channel', async () => {
    const nextChannel = { on: vi.fn(), subscribe: vi.fn() };
    nextChannel.on.mockReturnValue(nextChannel);
    nextChannel.subscribe.mockImplementation((callback) => {
      callback('SUBSCRIBED');
      return nextChannel;
    });
    mockChannel.mockReturnValue(nextChannel);
    mockMaybeSingle
      .mockResolvedValueOnce({ data: null, error: { message: 'offline' } })
      .mockResolvedValue({ data: null, error: null });
    const { useSupporter } = await import('@/composables/useSupporter');
    const supporter = useSupporter();
    await expect(supporter.subscribe('user-1')).resolves.toBe(false);
    await expect(supporter.subscribe('user-1')).resolves.toBe(true);
    await expect(supporter.subscribe('user-1')).resolves.toBe(true);
    expect(mockMaybeSingle).toHaveBeenCalledTimes(2);
    expect(mockChannel).toHaveBeenCalledOnce();
    supporter.unsubscribe();
  });
  it('hides the support banner after a rejected refresh clears a successful status read', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    const { useSupporter } = await import('@/composables/useSupporter');
    const supporter = useSupporter();
    const banner = () =>
      resolveSupportBanner({
        userId: userState.id,
        loadedUserId: supporter.loadedUserId.value,
        supporter: supporter.supporter.value,
        createdAt: null,
        completedTasks: 20,
        dismissedAt: null,
      });
    await expect(supporter.fetchStatus('user-1')).resolves.toBe(true);
    expect(banner()).toBe('new');
    mockMaybeSingle.mockRejectedValueOnce(new Error('offline'));
    await expect(supporter.fetchStatus('user-1')).resolves.toBe(false);
    expect(supporter.supporter.value).toBeNull();
    expect(supporter.loadedUserId.value).toBeNull();
    expect(banner()).toBeNull();
  });
  it('does not let a stale rejected refresh clear a newer successful status read', async () => {
    const stale = createDeferred<{ data: null; error: null }>();
    mockMaybeSingle.mockReturnValueOnce(stale.promise).mockResolvedValueOnce({
      data: {
        expires_at: '2030-01-01T00:00:00.000Z',
        has_ever_supported: true,
        started_at: '2026-01-01T00:00:00.000Z',
        status: 'active',
        tier: 'chad',
        type: 'subscription',
      },
      error: null,
    });
    const { useSupporter } = await import('@/composables/useSupporter');
    const supporter = useSupporter();
    const staleRequest = supporter.fetchStatus('user-1');
    await expect(supporter.fetchStatus('user-1')).resolves.toBe(true);
    stale.reject(new Error('offline'));
    await expect(staleRequest).resolves.toBe(false);
    expect(supporter.loadedUserId.value).toBe('user-1');
    expect(supporter.supporter.value?.tier).toBe('chad');
    expect(supporter.error.value).toBeNull();
    expect(supporter.loading.value).toBe(false);
  });
  it('clears the loaded marker when a refresh throws after a successful read', async () => {
    const { supporter, subscribing, status, nextChannel } = await startInitialSubscription();
    status('SUBSCRIBED');
    await expect(subscribing).resolves.toBe(true);
    expect(supporter.loadedUserId.value).toBe('user-1');
    mockMaybeSingle.mockRejectedValueOnce(new Error('offline'));
    nextChannel.on.mock.calls[0]?.[2]();
    await vi.waitFor(() => expect(supporter.loadedUserId.value).toBeNull());
    supporter.unsubscribe();
  });
  it('loads persisted prepaid expiry while keeping the existing billing plan manageable', async () => {
    mockMaybeSingle.mockResolvedValue({
      data: {
        tier: 'chad',
        status: 'past_due',
        type: 'subscription',
        has_ever_supported: true,
        expires_at: '2020-01-01T00:00:00Z',
        started_at: '2020-01-01T00:00:00Z',
        stripe_subscription_id: 'sub_persisted',
        one_time_tier: 'scav',
        one_time_remaining_seconds: null,
        one_time_expires_at: '2030-01-01T00:00:00Z',
      },
      error: null,
    });
    const { useSupporter } = await import('@/composables/useSupporter');
    const supporter = useSupporter();
    await supporter.fetchStatus('user-1');
    expect(supporter.supporter.value).toMatchObject({
      type: 'one_time',
      tier: 'scav',
      expiresAt: '2030-01-01T00:00:00Z',
    });
    expect(supporter.billingSubscription.value?.stripeSubscriptionId).toBe('sub_persisted');
    expect(supporter.isSubscribed.value).toBe(true);
  });
  it('does not apply a stale status response after reset', async () => {
    const deferred = createDeferred<{
      data: {
        expires_at: string;
        has_ever_supported: boolean;
        started_at: string;
        status: 'active';
        tier: 'chad';
        type: 'subscription';
      };
      error: null;
    }>();
    mockMaybeSingle.mockReturnValue(deferred.promise);
    const { useSupporter } = await import('@/composables/useSupporter');
    const supporter = useSupporter();
    const fetchPromise = supporter.fetchStatus('user-1');
    expect(mockMaybeSingle).toHaveBeenCalledTimes(1);
    userState.loggedIn = false;
    userState.id = '';
    supporter.reset();
    deferred.resolve({
      data: {
        expires_at: '2030-01-01T00:00:00.000Z',
        has_ever_supported: true,
        started_at: '2026-01-01T00:00:00.000Z',
        status: 'active',
        tier: 'chad',
        type: 'subscription',
      },
      error: null,
    });
    await fetchPromise;
    expect(supporter.supporter.value).toBeNull();
    expect(supporter.loading.value).toBe(false);
  });
  it('keeps concurrent subscriptions single-channel and removes every created channel', async () => {
    const removalDeferred = createDeferred<string>();
    mockChannel.mockImplementation((name: string) => {
      const nextChannel = {
        name,
        on: vi.fn(),
        subscribe: vi.fn(),
      };
      nextChannel.on.mockReturnValue(nextChannel);
      nextChannel.subscribe.mockImplementation((callback) => {
        callback?.('SUBSCRIBED');
        return nextChannel;
      });
      createdChannels.push(nextChannel);
      return nextChannel;
    });
    mockRemoveChannel
      .mockImplementationOnce(() => removalDeferred.promise)
      .mockRejectedValueOnce(new Error('remove failed'));
    const { useSupporter } = await import('@/composables/useSupporter');
    const supporter = useSupporter();
    userState.id = 'user-0';
    await supporter.subscribe('user-0');
    userState.id = 'user-1';
    const firstSubscription = supporter.subscribe('user-1');
    const secondSubscription = supporter.subscribe('user-1');
    await Promise.resolve();
    await Promise.resolve();
    expect(createdChannels).toHaveLength(2);
    expect(createdChannels.map(({ name }) => name)).toEqual([
      'supporters:user-0',
      'supporters:user-1',
    ]);
    removalDeferred.resolve('ok');
    await Promise.all([firstSubscription, secondSubscription]);
    supporter.unsubscribe();
    await Promise.resolve();
    await Promise.resolve();
    expect(mockRemoveChannel).toHaveBeenCalledTimes(2);
    expect(new Set(mockRemoveChannel.mock.calls.map(([removedChannel]) => removedChannel))).toEqual(
      new Set(createdChannels)
    );
  });
  it('blocks overlapping requests across checkout controls', async () => {
    mockSupabase.client.auth.getSession.mockResolvedValue({
      data: { session: { access_token: 'token' } },
      error: null,
    });
    const response = createDeferred<{ url: string }>();
    mockFetch.mockReturnValue(response.promise);
    const { useSupporter } = await import('@/composables/useSupporter');
    const first = useSupporter().createCheckout({ mode: 'subscription', tier: 'scav' });
    const otherControl = useSupporter();
    const pending = otherControl.checkoutPending?.value;
    const overlapping = otherControl.createCheckout({ mode: 'payment', amount: 5 });
    response.resolve({ url: 'https://checkout.test' });
    await expect(overlapping).resolves.toBeNull();
    await expect(first).resolves.toBe('https://checkout.test');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(pending).toBe(true);
    expect(otherControl.checkoutPending.value).toBe(false);
  });
  it.each([0, 23 * 60 * 60 * 1000])('reuses the attempt ID on retry after %d ms', async (delay) => {
    mockSupabase.client.auth.getSession.mockResolvedValue({
      data: { session: { access_token: 'token' } },
      error: null,
    });
    mockFetch
      .mockRejectedValueOnce(new Error('Connection lost'))
      .mockResolvedValue({ url: 'https://checkout.test' });
    const { useSupporter } = await import('@/composables/useSupporter');
    const supporter = useSupporter();
    const params = { mode: 'payment', amount: 5 } as const;
    await expect(supporter.createCheckout(params)).resolves.toBeNull();
    const retryAt = Date.now() + delay;
    const clock = vi.spyOn(Date, 'now').mockReturnValue(retryAt);
    try {
      await expect(supporter.createCheckout(params)).resolves.toBe('https://checkout.test');
    } finally {
      clock.mockRestore();
    }
    await expect(supporter.createCheckout(params)).resolves.toBe('https://checkout.test');
    const ids = mockFetch.mock.calls.map(([, options]) => options.body.checkoutAttemptId);
    expect(ids[0]).toEqual(expect.any(String));
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });
  it('reports checkout requests and outcomes to GA4 only with active consent', async () => {
    const { useAnalyticsConsent } = await import('@/composables/useAnalyticsConsent');
    const { googleAnalyticsReady } = await import('@/composables/useSupporterFunnelAnalytics');
    const { useSupporter } = await import('@/composables/useSupporter');
    const { accept, decline, reset } = useAnalyticsConsent();
    const track = vi.fn();
    window.gtag = track;
    googleAnalyticsReady.value = true;
    mockSupabase.client.auth.getSession.mockResolvedValue({
      data: { session: { access_token: 'token' } },
      error: null,
    });
    mockFetch.mockResolvedValueOnce({ url: 'https://checkout.test' });
    mockFetch.mockRejectedValueOnce(new Error('Connection lost'));
    mockFetch.mockResolvedValueOnce({ url: 'https://checkout.test' });
    const checkout = useSupporter();
    const params = { mode: 'payment', amount: 5 } as const;
    try {
      decline();
      await expect(checkout.createCheckout(params)).resolves.toBe('https://checkout.test');
      expect(track).not.toHaveBeenCalled();
      accept();
      await expect(checkout.createCheckout(params)).resolves.toBeNull();
      await expect(checkout.createCheckout(params)).resolves.toBe('https://checkout.test');
      expect(track.mock.calls).toEqual([
        ['event', 'support_checkout_request', { offer_type: 'one_time' }],
        ['event', 'support_checkout_error', { offer_type: 'one_time' }],
        ['event', 'support_checkout_request', { offer_type: 'one_time' }],
        ['event', 'support_checkout_created', { offer_type: 'one_time' }],
      ]);
    } finally {
      googleAnalyticsReady.value = false;
      delete window.gtag;
      reset();
    }
  });
  it('keeps a retry keyed while auth state hydrates and gives a changed selection a new key', async () => {
    mockSupabase.client.auth.getSession.mockResolvedValue({
      data: { session: { access_token: 'token' } },
      error: null,
    });
    mockFetch.mockRejectedValue(new Error('Connection lost'));
    const { useSupporter } = await import('@/composables/useSupporter');
    const supporter = useSupporter();
    userState.id = '';
    await supporter.createCheckout({ mode: 'payment', amount: 5 });
    userState.id = 'user-1';
    await supporter.createCheckout({ mode: 'payment', amount: 5 });
    await supporter.createCheckout({ mode: 'payment', amount: 10 });
    const [first, retry, changed] = mockFetch.mock.calls.map(
      ([, options]) => options.body.checkoutAttemptId
    );
    expect(first).toEqual(expect.any(String));
    expect(retry).toBe(first);
    expect(changed).not.toBe(first);
  });
  it('releases checkout on auth reset and ignores the previous request finishing', async () => {
    mockSupabase.client.auth.getSession.mockResolvedValue({
      data: { session: { access_token: 'token' } },
      error: null,
    });
    const stale = createDeferred<{ url: string }>();
    const current = createDeferred<{ url: string }>();
    mockFetch.mockReturnValueOnce(stale.promise).mockReturnValueOnce(current.promise);
    const { useSupporter } = await import('@/composables/useSupporter');
    const supporter = useSupporter();
    const params = { mode: 'payment', amount: 5 } as const;
    const first = supporter.createCheckout(params);
    await vi.waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
    const firstSignal = mockFetch.mock.calls[0]?.[1].signal;
    supporter.reset();
    const unlocked = !supporter.checkoutPending.value;
    userState.id = 'user-2';
    const second = supporter.createCheckout(params);
    stale.resolve({ url: 'https://checkout.test/old' });
    const oldUrl = await first;
    const currentPending = supporter.checkoutPending.value;
    current.resolve({ url: 'https://checkout.test/new' });
    expect(unlocked).toBe(true);
    expect(firstSignal.aborted).toBe(true);
    expect(oldUrl).toBeNull();
    expect(currentPending).toBe(true);
    await expect(second).resolves.toBe('https://checkout.test/new');
    expect(supporter.checkoutPending.value).toBe(false);
  });
  it('refreshes auth before creating a checkout session when no cached token exists', async () => {
    mockFetch.mockResolvedValue({ url: 'https://checkout.test' });
    mockSupabase.client.auth.getSession.mockResolvedValue({
      data: { session: null },
      error: null,
    });
    mockSupabase.client.auth.refreshSession.mockResolvedValue({
      data: { session: { access_token: 'refreshed-token' } },
      error: null,
    });
    const { useSupporter } = await import('@/composables/useSupporter');
    const supporter = useSupporter();
    await expect(supporter.createCheckout({ mode: 'payment' })).resolves.toBe(
      'https://checkout.test'
    );
    expect(mockFetch).toHaveBeenCalledWith('/api/stripe/checkout', {
      body: { mode: 'payment', checkoutAttemptId: expect.any(String) },
      headers: { Authorization: 'Bearer refreshed-token' },
      method: 'POST',
      signal: expect.any(AbortSignal),
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
});
