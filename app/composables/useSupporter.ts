import {
  useSupporterActivity,
  useSupporterEntitlement,
  useSupporterClock,
} from '@/composables/useSupporterActivity';
import {
  useSupporterFunnelAnalytics,
  type SupporterCheckoutSelection,
} from '@/composables/useSupporterFunnelAnalytics';
import { seasonPassWarning } from '@/features/supporter/seasonPassDeadline';
import { logger } from '@/utils/logger';
import {
  createChannelReleaseLatch,
  logChannelSubscribeFailure,
  removeOwnedChannel,
  type OwnedRealtimeChannel,
  subscribeRealtimeChannel,
} from '@/utils/realtime/channel';
import { getOrRefreshSupabaseAccessToken } from '@/utils/supabaseAuth';
import type { SupabaseClient } from '@supabase/supabase-js';
export interface SupporterStatus {
  tier: 'supporter' | 'scav' | 'timmy' | 'chad';
  status: 'active' | 'past_due' | 'expired' | 'cancelled';
  type: 'one_time' | 'subscription';
  hasEverSupported: boolean;
  expiresAt: string | null;
  startedAt: string;
  oneTimeTier?: string | null;
  oneTimeRemainingSeconds?: number | null;
  oneTimeExpiresAt?: string | null;
  stripeSubscriptionId?: string | null;
}
type SeasonPassStatus = 'creating' | 'open' | 'processing' | 'paid' | 'failed' | 'revoked';
interface SupporterBillingRow {
  tier: SupporterStatus['tier'];
  status: SupporterStatus['status'];
  type: SupporterStatus['type'];
  has_ever_supported: boolean;
  expires_at: string | null;
  started_at: string;
  one_time_tier: string | null;
  one_time_remaining_seconds: number | null;
  one_time_expires_at: string | null;
  stripe_subscription_id: string | null;
}
type SupporterAccountRow = (SupporterBillingRow | { [K in keyof SupporterBillingRow]: null }) & {
  pass_capped: boolean | null;
  pass_cap_at: string | null;
  pass_paid_at: string | null;
  pass_expires_at: string | null;
  season_pass_state: SeasonPassStatus | null;
  christmas_2026: boolean;
};
function readBillingStatus(data: SupporterAccountRow | null): SupporterStatus | null {
  if (!data?.tier) return null;
  return {
    tier: data.tier,
    status: data.status,
    type: data.type,
    hasEverSupported: data.has_ever_supported === true,
    expiresAt: data.expires_at,
    startedAt: data.started_at,
    oneTimeTier: data.one_time_tier,
    oneTimeRemainingSeconds: data.one_time_remaining_seconds,
    oneTimeExpiresAt: data.one_time_expires_at,
    stripeSubscriptionId: data.stripe_subscription_id,
  };
}
// Module-scoped reactive state: useSupporter() is a singleton-style composable
// (similar to Pinia stores) so all components observe the same supporter status
// without re-fetching. Per-call refs would defeat the purpose of the realtime channel.
const supporterState = ref<SupporterStatus | null>(null);
const seasonPassState = ref<{ userId: string; expiresAt: string | null; startedAt: string } | null>(
  null
);
const capState = ref<string | null>(null);
const legacyPass = ref(false);
const holidayState = ref(false);
const seasonPassStatusState = ref<SeasonPassStatus | null>(null);
const loading = ref(false);
const error = ref<string | null>(null);
const checkoutRequest = shallowRef<AbortController | null>(null);
// Retain the badge across navigation, but don't offer checkout against a stale snapshot.
const pageRefreshPending = ref(false);
const checkoutPending = computed(() => pageRefreshPending.value || checkoutRequest.value !== null);
const CHECKOUT_RETRY_WINDOW_MS = 24 * 60 * 60 * 1000;
let checkoutAttempt: { scope: string; id: string; expiresAt: number } | null = null;
function getCheckoutAttemptId(scope: string) {
  const now = Date.now();
  if (checkoutAttempt?.scope === scope && checkoutAttempt.expiresAt > now) {
    return checkoutAttempt.id;
  }
  const id = crypto.randomUUID();
  checkoutAttempt = { scope, id, expiresAt: now + CHECKOUT_RETRY_WINDOW_MS };
  return id;
}
function finishCheckout(url: string | null, signal: AbortSignal) {
  if (signal.aborted) return null;
  if (url) checkoutAttempt = null;
  return url;
}
function reportSupporterRequestError(message: string, signal?: AbortSignal) {
  if (!signal?.aborted) error.value = message;
}
function supporterRequestErrorMessage(cause: unknown, translate: (key: string) => string) {
  const code = (cause as { data?: { data?: { code?: unknown } } } | null)?.data?.data?.code;
  if (code === 'season_pass_checkout_expired') {
    return translate('page.supporter.season_pass_checkout_expired');
  }
  return cause instanceof Error ? cause.message : 'Request failed';
}
let channel: OwnedRealtimeChannel | null = null;
const channelRelease = createChannelReleaseLatch();
let channelUserId: string | null = null;
let statusRequestVersion = 0;
let subscriptionRequestVersion = 0;
const statusLoadedForUserId = ref<string | null>(null);
let initialRead: {
  userId: string;
  promise: Promise<boolean>;
  resolve: (success: boolean) => void;
} | null = null;
function prefersBillingAccess(
  billing: SupporterStatus | null,
  passExpiry: string | null,
  isActive: boolean
) {
  if (!billing || !isActive) return false;
  if (billing.tier === 'chad') return true;
  if (billing.tier !== 'timmy') return false;
  return (
    billing.expiresAt === null ||
    (passExpiry !== null && Date.parse(billing.expiresAt) >= Date.parse(passExpiry))
  );
}
// Nuxt can mount the incoming page before the outgoing page is disposed.
// Only the last owner of the current account may release its channel.
let livePages: { userId: string; count: number } | null = null;
export function useSupporterRealtime() {
  const { $supabase } = useNuxtApp();
  const supporter = useSupporter();
  const account = () => ($supabase.user?.loggedIn ? $supabase.user.id : null);
  const join = async (userId: string) => {
    try {
      return await supporter.subscribe(userId);
    } catch (cause) {
      logger.warn('[Supporter] Live status unavailable', cause);
      return false;
    }
  };
  const start = async (owner: NonNullable<typeof livePages>) => {
    pageRefreshPending.value = true;
    try {
      const loaded = await join(owner.userId);
      if (loaded || livePages !== owner) return;
      // A failed leave can prevent a join before any read was started.
      await supporter.fetchStatus(owner.userId);
    } finally {
      if (livePages === owner) pageRefreshPending.value = false;
    }
  };
  const acquire = (userId: string) => {
    if (livePages?.userId !== userId) {
      livePages = { userId, count: 0 };
      void start(livePages);
    }
    const owner = livePages;
    owner.count += 1;
    return () => {
      owner.count -= 1;
      if (owner !== livePages || owner.count > 0) return;
      livePages = null;
      pageRefreshPending.value = false;
      supporter.unsubscribe();
    };
  };
  // Run after application initialization has reset the previous session.
  onMounted(() => {
    watch(
      account,
      (userId, _, onCleanup) => {
        if (userId) onCleanup(acquire(userId));
      },
      { immediate: true, flush: 'post' }
    );
  });
}
export function useSupporter() {
  const { $supabase, $i18n } = useNuxtApp();
  const { track } = useSupporterFunnelAnalytics();
  const isCurrentUser = (userId: string) =>
    $supabase?.user?.id === userId && $supabase.user.loggedIn !== false;
  const isCurrentStatusRequest = (userId: string, requestVersion: number) =>
    requestVersion === statusRequestVersion && isCurrentUser(userId);
  const hasCurrentStatus = computed(
    () => !!statusLoadedForUserId.value && isCurrentUser(statusLoadedForUserId.value)
  );
  const billingState = computed(() => (hasCurrentStatus.value ? supporterState.value : null));
  const seasonPassStatus = computed(() =>
    hasCurrentStatus.value ? seasonPassStatusState.value : null
  );
  const now = useSupporterClock();
  const billingAccess = useSupporterEntitlement(billingState, now);
  const passExpiry = computed(() => Date.parse(seasonPassState.value?.expiresAt ?? ''));
  const activeSeasonPass = computed(() => {
    if (!hasCurrentStatus.value || passExpiry.value <= now.value.getTime()) return null;
    return seasonPassState.value;
  });
  const hasBillingAccess = useSupporterActivity(billingAccess, now);
  const effectiveState = computed<SupporterStatus | null>(() => {
    const pass = activeSeasonPass.value;
    const billing = billingAccess.value;
    if (!pass || prefersBillingAccess(billing, pass.expiresAt, hasBillingAccess.value))
      return billing;
    return { ...pass, tier: 'timmy', status: 'active', type: 'one_time', hasEverSupported: true };
  });
  const isActiveStatus = useSupporterActivity(effectiveState, now);
  const isSupporter = computed(() => effectiveState.value?.hasEverSupported === true);
  const isActiveSubscriber = computed(
    () => billingAccess.value?.type === 'subscription' && hasBillingAccess.value
  );
  const billingSubscription = computed(() =>
    billingState.value?.type === 'subscription' ? billingState.value : null
  );
  const isSubscribed = computed(
    () =>
      Boolean(billingSubscription.value?.stripeSubscriptionId) &&
      ['active', 'past_due'].includes(billingSubscription.value!.status)
  );
  const activeTier = computed(() => {
    if (isActiveStatus.value) {
      return effectiveState.value!.tier;
    }
    if (billingState.value?.hasEverSupported) return 'supporter';
    return null;
  });
  const badgeLabel = computed(() => {
    const tier = activeTier.value;
    if (!tier) return null;
    if (tier === 'supporter') return 'Supporter';
    return tier.charAt(0).toUpperCase() + tier.slice(1);
  });
  const finishStatusRequest = (userId: string, requestVersion: number, success: boolean) => {
    if (!isCurrentStatusRequest(userId, requestVersion)) return;
    loading.value = false;
    if (initialRead?.userId !== userId) return;
    initialRead.resolve(success);
    initialRead = null;
  };
  async function fetchStatus(userId: string): Promise<boolean> {
    if (!userId || !isCurrentUser(userId)) return false;
    const requestVersion = ++statusRequestVersion;
    loading.value = true;
    error.value = null;
    let success = false;
    try {
      success = await loadAccountStatus(userId, requestVersion);
      return success;
    } catch (err: unknown) {
      handleStatusFailure(userId, requestVersion, err);
      return false;
    } finally {
      finishStatusRequest(userId, requestVersion, success);
    }
  }
  function handleStatusFailure(userId: string, requestVersion: number, err: unknown) {
    if (!isCurrentStatusRequest(userId, requestVersion)) return;
    logger.error('Failed to fetch supporter status', { userId, err });
    error.value = (err as { message?: string })?.message ?? 'Failed to load supporter status';
    statusLoadedForUserId.value = null;
    supporterState.value = null;
    seasonPassState.value = null;
    seasonPassStatusState.value = null;
    capState.value = null;
    legacyPass.value = false;
    holidayState.value = false;
  }
  function applyAccountStatus(userId: string, data: SupporterAccountRow | null) {
    supporterState.value = readBillingStatus(data);
    seasonPassState.value = data?.pass_paid_at
      ? { userId, expiresAt: data.pass_expires_at, startedAt: data.pass_paid_at }
      : null;
    seasonPassStatusState.value = data && data.season_pass_state;
    capState.value = data?.pass_cap_at ?? null;
    legacyPass.value = data?.pass_capped === false && data.season_pass_state !== 'failed';
    holidayState.value = data?.christmas_2026 === true;
    statusLoadedForUserId.value = userId;
  }
  async function loadAccountStatus(userId: string, requestVersion: number) {
    const { data, error: err } = await $supabase.client
      // Keep billing details raw; effective access is projected separately above.
      .from('supporter_account_status')
      .select(
        'tier, status, type, has_ever_supported, expires_at, started_at, one_time_tier, one_time_remaining_seconds, one_time_expires_at, stripe_subscription_id, pass_paid_at, pass_expires_at, season_pass_state, christmas_2026, pass_capped, pass_cap_at'
      )
      .eq('user_id', userId)
      .maybeSingle<SupporterAccountRow>();
    if (!isCurrentStatusRequest(userId, requestVersion)) return false;
    if (err) throw err;
    applyAccountStatus(userId, data);
    return true;
  }
  function subscribeToSupporterChanges(
    client: SupabaseClient,
    topic: string,
    userId: string,
    requestVersion: number
  ) {
    let initialReadStarted = false;
    const refresh = () => {
      if (requestVersion !== subscriptionRequestVersion) return;
      void fetchStatus(userId);
    };
    const nextChannel = client.channel(topic, { config: { private: true } });
    for (const table of ['supporters', 'season_pass_notifications']) {
      nextChannel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: `user_id=eq.${userId}` },
        refresh
      );
    }
    // A channel can join before Postgres changes are streaming. Catch up on that gap.
    nextChannel.on('system', {}, ({ extension, status }) => {
      if (initialReadStarted && extension === 'postgres_changes' && status === 'ok') refresh();
    });
    const readStatus = () => {
      initialReadStarted = true;
      void fetchStatus(userId);
    };
    const joinedImmediately = subscribeRealtimeChannel(
      client.realtime,
      nextChannel,
      (status, err) => {
        if (requestVersion !== subscriptionRequestVersion) return;
        logChannelSubscribeFailure('Supporter', status, err, { userId });
        // Subscribe reports either a join or a failure. Read once even if the initial join fails.
        if (status !== 'SUBSCRIBED' && initialReadStarted) return;
        readStatus();
      }
    );
    if (!joinedImmediately) readStatus();
    return nextChannel;
  }
  async function subscribe(userId: string): Promise<boolean> {
    if (!$supabase || !userId) return false;
    if (channel && channelUserId === userId) {
      if (statusLoadedForUserId.value === userId) return true;
      return initialRead?.promise ?? fetchStatus(userId);
    }
    initialRead?.resolve(false);
    initialRead = null;
    const requestVersion = ++subscriptionRequestVersion;
    const previousChannel = channel;
    channel = null;
    channelUserId = null;
    if (previousChannel) {
      channelRelease.hold(previousChannel, removeOwnedChannel(previousChannel, 'Supporter'));
    }
    const topic = `supporters:${userId}`;
    // Resubscribing to the same user reuses the topic, so its leave has to finish
    // first; an unclean leave declines the topic entirely.
    if (!(await channelRelease.release(topic))) return false;
    if (requestVersion !== subscriptionRequestVersion) return false;
    if ($supabase.user?.loggedIn === false || $supabase.user?.id !== userId) return false;
    if (channel || channelUserId) return false;
    const client = $supabase.client;
    let resolveInitial!: (success: boolean) => void;
    const promise = new Promise<boolean>((resolve) => {
      resolveInitial = resolve;
    });
    initialRead = { userId, promise, resolve: resolveInitial };
    channel = {
      channel: subscribeToSupporterChanges(client, topic, userId, requestVersion),
      client,
      topic,
    };
    channelUserId = userId;
    return promise;
  }
  function unsubscribe() {
    // Stop channel callbacks, not same-session reads (including checkout returns).
    subscriptionRequestVersion += 1;
    initialRead?.resolve(false);
    initialRead = null;
    const channelToRemove = channel;
    channel = null;
    channelUserId = null;
    if (channelToRemove) {
      channelRelease.hold(channelToRemove, removeOwnedChannel(channelToRemove, 'Supporter'));
    }
  }
  function reset() {
    unsubscribe();
    statusRequestVersion += 1;
    loading.value = false;
    statusLoadedForUserId.value = null;
    supporterState.value = null;
    seasonPassState.value = null;
    seasonPassStatusState.value = null;
    capState.value = null;
    legacyPass.value = false;
    holidayState.value = false;
    error.value = null;
    checkoutRequest.value?.abort();
    checkoutRequest.value = null;
    checkoutAttempt = null;
  }
  async function createCheckout(params: SupporterCheckoutSelection): Promise<string | null> {
    if (checkoutRequest.value) return null;
    const request = new AbortController();
    checkoutRequest.value = request;
    const offer =
      params.mode === 'payment'
        ? ({ offer_type: 'one_time' } as const)
        : ({
            offer_type: 'subscription',
            tier: params.tier,
            billing_interval: params.interval,
          } as const);
    try {
      const { mode, tier, interval, amount } = params;
      const scope = JSON.stringify([mode, tier, interval, amount]);
      track('support_checkout_request', offer);
      const result = await postWithAuth<{ url: string }>(
        '/api/stripe/checkout',
        { ...params, checkoutAttemptId: getCheckoutAttemptId(scope) },
        request.signal
      );
      if (!request.signal.aborted) {
        track(result?.url ? 'support_checkout_created' : 'support_checkout_error', offer);
      }
      return finishCheckout(result?.url ?? null, request.signal);
    } finally {
      if (checkoutRequest.value === request) checkoutRequest.value = null;
    }
  }
  async function createSeasonPassCheckout(): Promise<string | null> {
    if (checkoutRequest.value) return null;
    const request = new AbortController();
    checkoutRequest.value = request;
    const offer = { offer_type: 'season_pass' } as const;
    try {
      track('support_checkout_request', offer);
      const result = await postWithAuth<{ url: string }>(
        '/api/stripe/season-pass',
        {},
        request.signal
      );
      if (!request.signal.aborted) {
        track(result?.url ? 'support_checkout_created' : 'support_checkout_error', offer);
      }
      return request.signal.aborted ? null : (result?.url ?? null);
    } finally {
      if (checkoutRequest.value === request) checkoutRequest.value = null;
    }
  }
  async function openBillingPortal(returnUrl?: string): Promise<string | null> {
    return postWithAuth<{ url: string }>('/api/stripe/portal', returnUrl ? { returnUrl } : {}).then(
      (r) => r?.url ?? null
    );
  }
  async function postWithAuth<T>(
    path: string,
    body: Record<string, unknown>,
    signal?: AbortSignal
  ): Promise<T | null> {
    if (!$supabase) {
      reportSupporterRequestError('Supabase client not available', signal);
      return null;
    }
    try {
      // Stripe endpoints require authentication: the server reads the user id
      // from the session, not the request body, so we must forward the
      // bearer token. Refresh once if the cached session is missing/stale.
      const token = await getOrRefreshSupabaseAccessToken($supabase.client);
      if (!token) {
        const message = 'You must be signed in to support TarkovTracker.';
        reportSupporterRequestError(message, signal);
        return null;
      }
      const result = await $fetch(path, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body,
        signal,
      });
      return result as T;
    } catch (e: unknown) {
      const message = supporterRequestErrorMessage(e, (key) => $i18n.t(key));
      reportSupporterRequestError(message, signal);
      logger.error('Supporter request failed', { path, error: e });
      return null;
    }
  }
  return {
    supporter: effectiveState,
    loading,
    loadedUserId: readonly(statusLoadedForUserId),
    error,
    isSupporter,
    isActiveStatus,
    isActiveSubscriber,
    isSubscribed,
    billingSubscription,
    activeTier,
    badgeLabel,
    fetchStatus,
    subscribe,
    unsubscribe,
    reset,
    checkoutPending,
    createCheckout,
    createSeasonPassCheckout,
    activeSeasonPass,
    hasLegacyPass: computed(() => hasCurrentStatus.value && legacyPass.value),
    passWarning: computed(() =>
      seasonPassWarning(activeSeasonPass.value, capState.value, now.value.getTime())
    ),
    hasHolidayBadge: computed(() => hasCurrentStatus.value && holidayState.value),
    seasonPassStatus,
    hasCurrentStatus,
    openBillingPortal,
  };
}
