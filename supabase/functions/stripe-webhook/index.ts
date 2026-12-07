import { createClient } from 'npm:@supabase/supabase-js@2';
import { AsyncLocalStorage } from 'node:async_hooks';
import { corsHeadersFor } from '../_shared/cors.ts';
import {
  isDiscordNotInGuildError,
  removeAllTierRoles,
  removeSupporterRole,
  syncLinkedAccountRole,
  syncRolesForSupporter,
} from '../_shared/discord.ts';
import {
  getInvoiceSubscriptionId,
  getStripeReferenceId,
  getSubscriptionUserId,
  isFullRefund,
  shouldActivateCheckoutSession,
} from '../_shared/stripeBilling.ts';
import {
  checkoutContributionDate,
  confirmSubscriptionExpiration,
  hasPaidStripeSubscriptionEpisode,
  isPreservedStripeSubscriptionGrace,
  getStripeBillingUserId,
  isSupporterDisqualified,
  supporterDisqualificationDate,
  supporterRevocationEvidence,
  withVerifiedStripeContribution,
  isRetainedStripeContribution,
  invoiceContributionDate,
  subscriptionEndDate,
  subscriptionEndEvidence,
  subscriptionGraceDate,
  stripeCheckoutPaymentCount,
  stripeInvoicePaymentCount,
  withFreshStripeRoleGrant,
} from '../_shared/stripeRetention.ts';
import {
  handleSeasonPassCheckout,
  handleSeasonPassReversal,
  type PassTransition,
} from '../_shared/stripeSeasonPass.ts';
import { oneTimePaymentDate } from '../_shared/stripeOneTime.ts';
import { cancelDeletedUserSubscription } from '../_shared/account-deletion-billing.ts';
import {
  getTierPriceConfig,
  isSupporterTier,
  SUPPORTER_TIERS,
  resolveSubscriptionTier,
} from '../_shared/stripeTier.ts';
const STRIPE_WEBHOOK_SECRET = Deno.env.get('STRIPE_WEBHOOK_SECRET') || '';
const STRIPE_SECRET_KEY = Deno.env.get('STRIPE_SECRET_KEY') || '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const GRACE_PERIOD_DAYS = 7;
const STRIPE_API_VERSION = '2024-06-20';
const STRIPE_API_BASE = 'https://api.stripe.com/v1';
type StripeSubscription = {
  customer?: unknown;
  ended_at?: unknown;
  current_period_end?: unknown;
  latest_invoice?: unknown;
  id: string;
  items?: { data?: Array<{ price?: { id?: string } }> };
  metadata?: Record<string, string>;
  status?: string;
};
const { missing: missingTierPriceEnvVars, priceIdsByTier: TIER_PRICE_IDS } = getTierPriceConfig(
  (name) => Deno.env.get(name)
);
const missingRequiredEnvVars = [
  !SUPABASE_URL ? 'SUPABASE_URL' : null,
  !SUPABASE_SERVICE_ROLE_KEY ? 'SUPABASE_SERVICE_ROLE_KEY' : null,
  !STRIPE_WEBHOOK_SECRET ? 'STRIPE_WEBHOOK_SECRET' : null,
  !STRIPE_SECRET_KEY ? 'STRIPE_SECRET_KEY' : null,
  ...missingTierPriceEnvVars,
].filter((name): name is string => Boolean(name));
if (missingRequiredEnvVars.length > 0) {
  throw new Error(
    `[stripe-webhook] Missing required env vars: ${missingRequiredEnvVars.join(', ')}`
  );
}
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  global: { headers: { 'x-supporter-credit-version': '1' } },
  auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
});
const processingClient = new AsyncLocalStorage<typeof supabase>();
function eventClient(): typeof supabase {
  const client = processingClient.getStore();
  if (!client) throw new Error('Stripe processing requires a fenced client');
  return client;
}
/**
 * PermanentError is thrown when an event cannot be processed and Stripe should
 * NOT retry (e.g., malformed payload, missing supporter row that will never
 * appear). Stripe retries 5xx up to ~16 times over 72h — for permanent errors
 * we acknowledge with 200 to stop the retry storm and log for ops review.
 */
class PermanentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermanentError';
  }
}
/**
 * Verify Stripe webhook signature using Web Crypto API (no stripe npm dependency).
 */
async function verifyStripeSignature(
  payload: string,
  sigHeader: string,
  secret: string
): Promise<boolean> {
  const parts = sigHeader.split(',').map((part) => part.split('=', 2));
  const timestamp = parts.find(([key]) => key === 't')?.[1];
  const signatures = parts.filter(([key]) => key === 'v1').map(([, value]) => value);
  if (!timestamp || signatures.length === 0) return false;
  // Reject signatures whose timestamp is older than 5 minutes OR set in the future
  // (negative age means the signed timestamp is in the future, which Stripe never produces).
  const age = Math.floor(Date.now() / 1000) - Number(timestamp);
  if (age > 300 || age < -30) return false;
  const signedPayload = `${timestamp}.${payload}`;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signedPayload));
  const expectedBytes = new Uint8Array(sig);
  return signatures.some((signature) => {
    const signatureBytes = hexToBytes(signature);
    if (!signatureBytes || signatureBytes.length !== expectedBytes.length) return false;
    let mismatch = 0;
    for (let i = 0; i < expectedBytes.length; i += 1) {
      mismatch |= expectedBytes[i] ^ signatureBytes[i];
    }
    return mismatch === 0;
  });
}
function hexToBytes(hex: string): Uint8Array | null {
  if (typeof hex !== 'string' || hex.length === 0 || hex.length % 2 !== 0) return null;
  if (!/^[0-9a-fA-F]+$/.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}
/**
 * Receipt is distinct from completion. The database serializes claims and
 * fences billing writes using the request-specific client headers below.
 */
type EventClaim = { outcome: string; token?: string };
async function claimEvent(eventId: string, eventType: string): Promise<EventClaim> {
  const { data, error } = await supabase.rpc('claim_stripe_event', {
    p_event_id: eventId,
    p_event_type: eventType,
  });
  if (error) throw new Error(`Event claim failed: ${error.message}`);
  return data as EventClaim;
}
async function finishEvent(
  eventId: string,
  token: string,
  outcome: 'completed' | 'retryable' | 'terminal'
): Promise<void> {
  const { data, error } = await supabase.rpc('finish_stripe_event', {
    p_event_id: eventId,
    p_claim_token: token,
    p_outcome: outcome,
  });
  if (error || data !== true) throw new Error('Stripe event completion was not recorded');
}
function fencedClient(eventId: string, token: string): typeof supabase {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
    global: {
      headers: {
        'x-stripe-event-id': eventId,
        'x-stripe-claim-token': token,
        'x-supporter-credit-version': '1',
      },
    },
  });
}
/**
 * Extract Discord user ID from Supabase auth identities.
 * Prefer identity_data.provider_id (Discord snowflake) and fall back to
 * identity_data.sub. Avoid identity.id, which can be the Supabase row UUID
 * depending on auth client version, not the Discord-side user id.
 */
async function getDiscordUserId(userId: string): Promise<string | null> {
  const { data: linkedAccount, error: linkedAccountError } = await eventClient()
    .from('discord_account_links')
    .select('discord_user_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (linkedAccount?.discord_user_id) return linkedAccount.discord_user_id;
  if (linkedAccountError) {
    console.warn('[stripe-webhook] Discord link lookup failed:', {
      userId,
      error: linkedAccountError,
    });
  }
  const { data } = await eventClient().auth.admin.getUserById(userId);
  if (!data?.user?.identities) return null;
  const discordIdentity = data.user.identities.find((i) => i.provider === 'discord');
  if (!discordIdentity) return null;
  const providerId = discordIdentity.identity_data?.provider_id;
  if (typeof providerId === 'string' && providerId) return providerId;
  const sub = discordIdentity.identity_data?.sub;
  if (typeof sub === 'string' && sub) return sub;
  return null;
}
/**
 * Prefer live Discord identity (discord_account_links / auth.identities) over
 * the denormalized supporters.discord_user_id column so users who link Discord
 * after checkout still get role updates on portal/refund/cancel events.
 */
// deno-lint-ignore no-explicit-any
async function resolveDiscordUserIdForSupporter(supporter: any): Promise<string | null> {
  const userId = typeof supporter?.user_id === 'string' ? supporter.user_id : null;
  if (!userId) return null;
  const persisted =
    typeof supporter.discord_user_id === 'string' && supporter.discord_user_id
      ? supporter.discord_user_id
      : null;
  const resolved = await getDiscordUserId(userId);
  if (!resolved) return persisted;
  if (supporter.discord_user_id !== resolved) {
    const { error } = await eventClient()
      .from('supporters')
      .update({ discord_user_id: resolved })
      .eq('user_id', userId);
    if (error) {
      console.warn('[stripe-webhook] Failed to backfill supporters.discord_user_id:', {
        userId,
        error,
      });
    } else {
      supporter.discord_user_id = resolved;
    }
  }
  return resolved;
}
function resolveTier(metadata: Record<string, string> | null | undefined): string {
  return isSupporterTier(metadata?.tier) ? metadata.tier : 'supporter';
}
/**
 * Wrap a Discord role sync call so failures don't break the payment path.
 *
 * Policy: Discord role sync is treated as eventual consistency. A Discord
 * outage or 5xx must NOT cause the whole Stripe webhook to retry, because
 * Stripe would replay the payment event repeatedly and risk duplicate side
 * effects. Operators can reconcile drift via admin role-sync tooling.
 */
async function safeDiscordCall(
  label: string,
  context: Record<string, unknown>,
  fn: () => Promise<unknown>
): Promise<void> {
  try {
    await fn();
  } catch (err) {
    console.error(`[stripe-webhook] Discord ${label} failed:`, { ...context, err });
  }
}
/**
 * Activate (or re-activate) a supporter from a completed/cleared checkout
 * session. Shared by checkout.session.completed and async_payment_succeeded.
 *
 * When an active subscriber makes a one-time payment, the subscription fields
 * are preserved — only tier is upgraded if the new tier outranks the current.
 */
async function activateSupporterWithVerifiedContribution(
  // deno-lint-ignore no-explicit-any
  session: any,
  source: string,
  paidAt: string
): Promise<void> {
  const existing = session.client_reference_id
    ? await findSupporterBy('user_id', session.client_reference_id)
    : null;
  const customerId = getStripeReferenceId(session.customer) || existing?.stripe_customer_id;
  await withVerifiedStripeContribution(
    () => stripeCheckoutPaymentCount(session, stripeGet),
    () => activateSupporterFromSession(session, source, paidAt),
    () => rejectPaymentGrant(existing, customerId, 'paid checkout without valid contribution'),
    existing
  );
}
/** Historical support never authorizes fulfillment of a different, reversed payment. */
async function rejectPaymentGrant(
  supporter: SupporterRow | null,
  customerId: string | null,
  reason: string,
  preserveLiveSubscription = true
): Promise<void> {
  if (!supporter) return;
  if (isSupporterDisqualified(supporter)) {
    await revokeSupporter(supporter, true, reason);
    return;
  }
  await rejectEligiblePaymentGrant(supporter, customerId, reason, preserveLiveSubscription);
}
async function rejectEligiblePaymentGrant(
  supporter: SupporterRow,
  customerId: string | null,
  reason: string,
  preserveLiveSubscription: boolean
): Promise<void> {
  if (preserveLiveSubscription && (await hasVerifiedLiveSubscription(supporter))) return;
  const count = await getRejectedPaymentHistoryCount(customerId, supporter);
  if (count === null) throw new Error('Unable to verify preserved Stripe contribution history');
  await revokeSupporter(supporter, count === 0, reason, !customerId);
}
/** A guest payment supplies no customer-wide evidence for erasing retained support. */
async function getRejectedPaymentHistoryCount(
  customerId: string | null,
  supporter: SupporterRow
): Promise<number | null> {
  if (customerId) return await getCustomerPaymentCount(customerId, '');
  if (supporter.has_ever_supported === true) return 1;
  if (supporter.has_ever_supported === false) return 0;
  return null;
}
async function hasVerifiedLiveSubscription(supporter: SupporterRow): Promise<boolean> {
  if (!canVerifyLiveSubscription(supporter)) return false;
  const subscription = await fetchLatestSubscription(supporter.stripe_subscription_id);
  if (!hasSubscriptionAccess(subscription)) return false;
  if (isPreservedStripeSubscriptionGrace(supporter, subscription, new Date(), GRACE_PERIOD_DAYS)) {
    return true;
  }
  return await hasVerifiedCurrentSubscriptionPayment(subscription);
}
async function hasVerifiedCurrentSubscriptionPayment(
  subscription: StripeSubscription
): Promise<boolean> {
  const count = await getSubscriptionPaymentCount(subscription);
  if (count === null) throw new Error('Unable to verify current subscription payment');
  return count > 0;
}
function canVerifyLiveSubscription(
  supporter: SupporterRow
): supporter is SupporterRow & { stripe_subscription_id: string } {
  return (
    Boolean(supporter.stripe_subscription_id) && ['active', 'past_due'].includes(supporter.status)
  );
}
async function activateSupporterFromSession(
  // deno-lint-ignore no-explicit-any
  session: any,
  source: string,
  paidAt: string
): Promise<void> {
  const userId = session.client_reference_id;
  if (!userId) throw new PermanentError(`${source} without client_reference_id`);
  const discordUserId = await getDiscordUserId(userId);
  if (session.mode === 'payment') {
    await fulfillOneTimeSupporter(session, paidAt, discordUserId, source);
    return;
  }
  const subscription = await verifiedCheckoutSubscription(session, source, userId);
  if (!subscription) return;
  await activateSubscriptionSupporter(session, subscription, userId, discordUserId, source);
}
async function verifiedCheckoutSubscription(
  // deno-lint-ignore no-explicit-any
  session: any,
  source: string,
  userId: string
): Promise<StripeSubscription | null> {
  const subscriptionId = getStripeReferenceId(session.subscription);
  if (!subscriptionId) throw new PermanentError(`${source} subscription without subscription id`);
  const subscription = await fetchLatestSubscription(subscriptionId);
  if (!['active', 'trialing'].includes(String(subscription.status))) return null;
  if (!(await verifyCheckoutSubscriptionPayment(subscription, userId))) return null;
  return subscription;
}
async function activateSubscriptionSupporter(
  // deno-lint-ignore no-explicit-any
  session: any,
  subscription: StripeSubscription,
  userId: string,
  discordUserId: string | null,
  source: string
): Promise<void> {
  if (await cancelDeletedUserSubscription(eventClient(), userId, subscription, STRIPE_SECRET_KEY))
    return;
  await recordBillingSubscription(userId, subscription.id);
  const existing = await findSupporterBy('user_id', userId);
  const tier = resolveSubscriptionTier(subscription, resolveTier(session.metadata), TIER_PRICE_IDS);
  const record = {
    user_id: userId,
    tier,
    status: 'active',
    type: 'subscription',
    stripe_customer_id: checkoutCustomerId(subscription, session, existing),
    stripe_subscription_id: subscription.id,
    has_ever_supported: true,
    retention_history_verified: true,
    last_contribution_at: checkoutContributionDate(session, new Date()),
    discord_user_id: discordUserId,
    amount_total: session.amount_total || 0,
    started_at: existing?.started_at ?? new Date().toISOString(),
    expires_at: null,
    updated_at: new Date().toISOString(),
  };
  const activated = await upsertSubscriptionSupporter(record, userId, subscription);
  if (!activated) return;
  await syncActivatedSupporterRoles(activated, { userId, discordUserId, source });
  console.info(
    `[stripe-webhook] Supporter activated (${source}): ${userId} tier=${tier} type=subscription`
  );
}
function checkoutCustomerId(
  subscription: StripeSubscription,
  // deno-lint-ignore no-explicit-any
  session: any,
  existing: SupporterRow | null
): string | null {
  return (
    [
      getStripeReferenceId(subscription.customer),
      getStripeReferenceId(session.customer),
      existing?.stripe_customer_id,
    ].find(Boolean) ?? null
  );
}
async function upsertSubscriptionSupporter(
  record: Record<string, unknown>,
  userId: string,
  subscription: StripeSubscription
) {
  const { data, error } = await eventClient()
    .from('supporters')
    .upsert(record, { onConflict: 'user_id' })
    .select('*')
    .single();
  if (error) {
    if (
      error.code === '23503' &&
      (await cancelDeletedUserSubscription(eventClient(), userId, subscription, STRIPE_SECRET_KEY))
    )
      return null;
    throw new Error(`Failed to upsert supporter for ${userId}: ${error.message}`);
  }
  return data;
}
async function recordBillingSubscription(userId: string, subscriptionId: string): Promise<void> {
  const { error } = await eventClient().rpc('record_account_billing_subscription', {
    p_user_id: userId,
    p_subscription_id: subscriptionId,
  });
  if (error) throw new Error(`Unable to retain subscription identity: ${error.message}`);
}
async function fulfillOneTimeSupporter(
  // deno-lint-ignore no-explicit-any
  session: any,
  paidAt: string,
  discordUserId: string | null,
  source: string
): Promise<void> {
  const paymentId = requireOneTimePaymentId(session.payment_intent);
  const { data: activated, error } = await eventClient().rpc('fulfill_one_time_supporter', {
    p_payment_id: paymentId,
    p_paid_at: paidAt,
    p_record: oneTimeSupporterRecord(session, discordUserId),
  });
  const supporter = requireFulfilledSupporter(activated, error);
  await syncActivatedSupporterRoles(supporter, {
    userId: supporter.user_id,
    discordUserId: supporter.discord_user_id,
    source,
  });
}
function requireOneTimePaymentId(reference: unknown): string {
  const id = getStripeReferenceId(reference);
  if (!id) throw new Error('Paid one-time checkout has no PaymentIntent ID');
  return id;
}
function oneTimeSupporterRecord(
  // deno-lint-ignore no-explicit-any
  session: any,
  discordUserId: string | null
) {
  return {
    user_id: session.client_reference_id,
    tier: resolveTier(session.metadata),
    stripe_customer_id: getStripeReferenceId(session.customer),
    discord_user_id: discordUserId,
    amount_total: session.amount_total || 0,
  };
}
function requireFulfilledSupporter(
  supporter: SupporterRow | null,
  error: { message: string } | null
): SupporterRow {
  if (error) throw new Error(`One-time fulfillment failed: ${error.message}`);
  if (!supporter) throw new Error('One-time fulfillment failed: missing supporter row');
  return supporter;
}
async function verifyCheckoutSubscriptionPayment(
  subscription: StripeSubscription,
  userId: string
): Promise<boolean> {
  const count = await getSubscriptionPaymentCount(subscription);
  if (count === null) throw new Error('Unable to verify current checkout subscription payment');
  if (count > 0) return true;
  await rejectPaymentGrant(
    await findSupporterBy('user_id', userId),
    getStripeReferenceId(subscription.customer),
    'checkout subscription without valid latest payment'
  );
  return false;
}
type SupporterRow = NonNullable<Awaited<ReturnType<typeof findSupporterBy>>>;
type CheckoutRoleContext = {
  userId: string;
  discordUserId: string | null;
  source: string;
};
async function syncActivatedSupporterRoles(
  supporter: SupporterRow,
  context: CheckoutRoleContext
): Promise<void> {
  if (isSupporterDisqualified(supporter)) {
    await revokeSupporter(supporter, true, 'disqualified checkout');
    return;
  }
  const { userId, discordUserId, source } = context;
  if (!discordUserId) return;
  await withFreshStripeRoleGrant(
    () => findFreshRoleSupporter(userId),
    async () => {
      await safeDiscordCall(`linked role sync (${source})`, { userId, discordUserId }, () =>
        syncLinkedAccountRole(discordUserId)
      );
      await syncCurrentCheckoutRoles(userId, discordUserId, source);
      await removeExpiredCheckoutTier(userId, discordUserId, source);
    },
    () => removeDeniedStripeRoles(discordUserId)
  );
}
async function syncCurrentCheckoutRoles(
  userId: string,
  discordUserId: string,
  source: string
): Promise<void> {
  const current = await findFreshRoleSupporter(userId);
  if (!current || current.has_ever_supported === false || isSupporterDisqualified(current)) {
    await removeDeniedStripeRoles(discordUserId);
    return;
  }
  const tier = currentCheckoutRoleTier(current);
  await safeDiscordCall(`role sync (${source})`, { userId, discordUserId, tier }, () =>
    syncRolesForSupporter(discordUserId, tier, true)
  );
}
async function removeExpiredCheckoutTier(
  userId: string,
  discordUserId: string,
  source: string
): Promise<void> {
  const current = await findFreshRoleSupporter(userId);
  if (!current || currentCheckoutRoleTier(current) !== 'supporter') return;
  // Expiry can pass while Discord is processing the first grant. Never grant
  // another paid role after the outer chargeback guard has completed.
  await safeDiscordCall(`expired tier removal (${source})`, { userId, discordUserId }, () =>
    removeAllTierRoles(discordUserId)
  );
}
function currentCheckoutRoleTier(supporter: SupporterRow): string {
  if (!['active', 'past_due'].includes(supporter.status)) return 'supporter';
  const expiry = supporter.expires_at ?? (supporter.status === 'active' ? '9999-01-01' : '');
  return Date.parse(expiry) > Date.now() ? supporter.tier : 'supporter';
}
/**
 * Look up a supporter by an exact column match. Returns null if not found
 * (caller decides whether that's permanent or expected).
 */
async function findSupporterBy(
  column: 'stripe_subscription_id' | 'stripe_customer_id' | 'user_id',
  value: string
) {
  const { data, error } = await eventClient()
    .from('supporters')
    .select('*')
    .eq(column, value)
    .maybeSingle();
  if (error) {
    throw new Error(`Lookup by ${column} failed: ${error.message}`);
  }
  return data;
}
// deno-lint-ignore no-explicit-any
async function handleCheckoutCompleted(session: any, created: number): Promise<void> {
  if (session?.mode !== 'payment' && session?.mode !== 'subscription') {
    throw new PermanentError('checkout.session.completed with invalid mode');
  }
  if (!shouldActivateCheckoutSession(session)) {
    console.info(
      `[stripe-webhook] Payment not yet paid, deferring: ${session.client_reference_id}`
    );
    return;
  }
  await activateSupporterWithVerifiedContribution(
    session,
    'checkout.session.completed',
    oneTimePaymentDate(created)
  );
}
// deno-lint-ignore no-explicit-any
async function handleAsyncPaymentSucceeded(session: any, created: number): Promise<void> {
  await activateSupporterWithVerifiedContribution(
    session,
    'async_payment_succeeded',
    oneTimePaymentDate(created)
  );
}
// deno-lint-ignore no-explicit-any
async function handleSubscriptionUpdated(subscription: any): Promise<void> {
  const subscriptionId = getStripeReferenceId(subscription);
  if (!subscriptionId) return;
  const latestSubscription = await fetchLatestSubscription(subscriptionId);
  await reconcileSubscriptionWithVerifiedHistory(latestSubscription);
}
async function fetchLatestSubscription(subscriptionId: string): Promise<StripeSubscription> {
  const subscription = await stripeGet<StripeSubscription>(
    `/subscriptions/${encodeURIComponent(subscriptionId)}`
  );
  if (!subscription) {
    throw new Error(`Unable to retrieve Stripe subscription ${subscriptionId}`);
  }
  return subscription;
}
async function reconcileSubscriptionWithVerifiedHistory(
  subscription: StripeSubscription,
  contributionDate: string | null = null
): Promise<void> {
  const supporter = await findSubscriptionSupporter(subscription);
  if (!(await retainSubscriptionIdentity(subscription, supporter))) return;
  if (isSupporterDisqualified(supporter)) {
    await revokeSupporter(supporter, true, 'disqualified subscription');
    return;
  }
  await reconcileEligibleSubscription(subscription, supporter, contributionDate);
}
async function retainSubscriptionIdentity(
  subscription: StripeSubscription,
  supporter: SupporterRow | null
): Promise<boolean> {
  const userId = subscriptionBillingUserId(subscription, supporter);
  if (!userId) return true;
  if (await cancelDeletedUserSubscription(eventClient(), userId, subscription, STRIPE_SECRET_KEY))
    return false;
  await recordBillingSubscription(userId, subscription.id);
  return true;
}
function subscriptionBillingUserId(
  subscription: StripeSubscription,
  supporter: SupporterRow | null
): string | null {
  return supporter?.user_id || getSubscriptionUserId(subscription);
}
async function reconcileEligibleSubscription(
  subscription: StripeSubscription,
  supporter: Awaited<ReturnType<typeof findSubscriptionSupporter>>,
  contributionDate: string | null
): Promise<void> {
  if (!canReconcileSubscription(supporter, subscription.id)) return;
  if (subscription.status === 'past_due') {
    await reconcileSubscriptionGrace(subscription, supporter, contributionDate);
    return;
  }
  if (!['active', 'trialing'].includes(String(subscription.status))) {
    await reconcileSubscription(
      subscription,
      supporter,
      contributionDate,
      Boolean(contributionDate)
    );
    return;
  }
  await withVerifiedStripeContribution(
    () => getSubscriptionPaymentCount(subscription),
    () => reconcileSubscription(subscription, supporter, contributionDate, true),
    () =>
      rejectPaymentGrant(
        supporter,
        getStripeReferenceId(subscription.customer) || supporter?.stripe_customer_id || null,
        'subscription without valid latest payment',
        false
      )
  );
}
/** An unpaid renewal may preserve paid grace, but cannot restore revoked support. */
async function reconcileSubscriptionGrace(
  subscription: StripeSubscription,
  supporter: SupporterRow | null,
  contributionDate: string | null
): Promise<void> {
  const paidEpisode = hasPaidStripeSubscriptionEpisode(
    supporter,
    subscription.id,
    new Date(),
    GRACE_PERIOD_DAYS
  );
  if (!contributionDate && !paidEpisode) return;
  await reconcileSubscription(subscription, supporter, contributionDate, Boolean(contributionDate));
}
function canReconcileSubscription(
  supporter: { stripe_subscription_id?: string | null; status?: string } | null,
  subscriptionId: string
): boolean {
  if (!supporter) return true;
  return (
    !supporter.stripe_subscription_id ||
    supporter.stripe_subscription_id === subscriptionId ||
    !['active', 'past_due'].includes(String(supporter.status))
  );
}
async function getSubscriptionPaymentCount(
  subscription: StripeSubscription
): Promise<number | null> {
  return await stripeInvoicePaymentCount(subscription.latest_invoice, stripeGet);
}
async function findSubscriptionSupporter(subscription: StripeSubscription) {
  let supporter = await findSupporterBy('stripe_subscription_id', subscription.id);
  const metadataUserId = getSubscriptionUserId(subscription);
  if (!supporter && metadataUserId) {
    supporter = await findSupporterBy('user_id', metadataUserId);
  }
  return supporter;
}
async function reconcileSubscription(
  subscription: StripeSubscription,
  supporter: Awaited<ReturnType<typeof findSubscriptionSupporter>>,
  contributionDate: string | null,
  verifiedHistory: boolean
): Promise<void> {
  const metadataUserId = getSubscriptionUserId(subscription);
  const userId = supporter?.user_id || metadataUserId;
  if (!userId) return;
  if (
    supporter?.type === 'subscription' &&
    supporter.stripe_subscription_id &&
    supporter.stripe_subscription_id !== subscription.id &&
    ['active', 'past_due'].includes(supporter.status)
  ) {
    return;
  }
  const newTier = resolveSubscriptionTier(subscription, supporter?.tier, TIER_PRICE_IDS);
  const isActive = ['active', 'trialing'].includes(subscription.status ?? '');
  const isPastDue = subscription.status === 'past_due';
  if (!isActive && !isPastDue && !contributionDate && supporter?.type === 'one_time') return;
  const now = new Date();
  let status = 'active';
  let expiresAt: string | null = null;
  if (isPastDue) {
    status = 'past_due';
    expiresAt = subscriptionGraceDate(supporter, subscription.id, now, GRACE_PERIOD_DAYS);
    // Preserve the existing Stripe plan after grace; access expires independently.
  } else if (!isActive) {
    status = 'expired';
    expiresAt = subscriptionEndDate(subscription, now);
  }
  const endedAt = subscriptionEndEvidence(subscription, status, now, expiresAt);
  const entitlementTier = isActive
    ? newTier
    : status === 'past_due'
      ? supporter?.tier || newTier
      : 'supporter';
  const hasEverSupported = supporter?.has_ever_supported === true || verifiedHistory;
  const discordUserId = await getDiscordUserId(userId);
  const reconciled = await upsertSubscriptionSupporter(
    {
      user_id: userId,
      tier: entitlementTier,
      status,
      type: 'subscription',
      stripe_customer_id:
        getStripeReferenceId(subscription.customer) || supporter?.stripe_customer_id || null,
      stripe_subscription_id: subscription.id,
      has_ever_supported: hasEverSupported,
      ...(verifiedHistory ? { retention_history_verified: true } : {}),
      ...(contributionDate ? { last_contribution_at: contributionDate } : {}),
      ...(endedAt ? { subscription_ended_at: endedAt } : {}),
      discord_user_id: discordUserId || supporter?.discord_user_id || null,
      amount_total: supporter?.amount_total || 0,
      started_at: supporter?.started_at || new Date().toISOString(),
      expires_at: expiresAt,
      updated_at: new Date().toISOString(),
    },
    userId,
    subscription
  );
  if (!reconciled) return;
  await syncReconciledSubscriptionRoles(reconciled, supporter, {
    userId,
    discordUserId,
  });
}
type SubscriptionRoleContext = {
  userId: string;
  discordUserId: string | null;
};
async function resolveSubscriptionDiscordUserId(
  supporter: SupporterRow | null,
  userId: string,
  discordUserId: string | null
): Promise<string | null> {
  if (discordUserId) return discordUserId;
  if (!supporter) return null;
  return await resolveDiscordUserIdForSupporter({ ...supporter, user_id: userId });
}
async function syncReconciledSubscriptionRoles(
  reconciled: SupporterRow,
  previous: SupporterRow | null,
  context: SubscriptionRoleContext
): Promise<void> {
  if (isSupporterDisqualified(reconciled)) {
    await revokeSupporter(reconciled, true, 'disqualified subscription write');
    return;
  }
  const discordUserId = await resolveSubscriptionDiscordUserId(
    previous,
    context.userId,
    context.discordUserId
  );
  if (!discordUserId) return;
  await withFreshStripeRoleGrant(
    () => findFreshRoleSupporter(context.userId),
    async () => {
      await syncCurrentCheckoutRoles(context.userId, discordUserId, 'subscription reconciled');
      await removeExpiredCheckoutTier(context.userId, discordUserId, 'subscription reconciled');
    },
    () => removeDeniedStripeRoles(discordUserId)
  );
}
async function findFreshRoleSupporter(userId: string): Promise<SupporterRow | null> {
  const { data, error } = await eventClient()
    .from('supporter_entitlements')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error(`Unable to read current supporter entitlement: ${error.message}`);
  return data;
}
/** Chargeback denial must retry failed removals; an absent guild member has no roles. */
async function removeDeniedStripeRoles(discordUserId: string): Promise<void> {
  try {
    await removeAllTierRoles(discordUserId);
    await removeSupporterRole(discordUserId);
  } catch (error) {
    if (!isDiscordNotInGuildError(error)) throw error;
  }
}
// deno-lint-ignore no-explicit-any
async function handleSubscriptionDeleted(subscription: any): Promise<void> {
  const currentSubscription = await fetchLatestSubscription(subscription.id);
  const supporter = await retainedDeletedSupporter(currentSubscription);
  if (!supporter) return;
  if (hasSubscriptionAccess(currentSubscription)) return;
  if (!(await expireDeletedSubscription(supporter, currentSubscription))) return;
  const current = await findSupporterBy('user_id', supporter.user_id);
  if (current)
    await syncReconciledSubscriptionRoles(current, supporter, {
      userId: supporter.user_id,
      discordUserId: null,
    });
  console.info(`[stripe-webhook] Subscription expired: ${supporter.user_id}`);
}
async function retainedDeletedSupporter(
  subscription: StripeSubscription
): Promise<SupporterRow | null> {
  const supporter = await findSupporterBy('stripe_subscription_id', subscription.id);
  return (await retainSubscriptionIdentity(subscription, supporter)) ? supporter : null;
}
function hasSubscriptionAccess(subscription: StripeSubscription): boolean {
  return ['active', 'trialing', 'past_due'].includes(String(subscription.status));
}
async function expireDeletedSubscription(
  supporter: SupporterRow,
  subscription: StripeSubscription
): Promise<boolean> {
  const now = new Date();
  const endedAt = subscriptionEndDate(subscription, now, supporter.expires_at);
  const { data: updated, error } = await eventClient()
    .from('supporters')
    .update({
      status: 'expired',
      tier: 'supporter',
      expires_at: endedAt,
      subscription_ended_at: endedAt,
      stripe_subscription_id: null,
      updated_at: now.toISOString(),
    })
    .eq('user_id', supporter.user_id)
    .eq('stripe_subscription_id', subscription.id)
    .eq('updated_at', supporter.updated_at)
    .select('user_id');
  if (error)
    throw new Error(`Failed to expire subscription for ${supporter.user_id}: ${error.message}`);
  return await confirmSubscriptionExpiration(
    Boolean(updated?.length),
    () => findSupporterBy('user_id', supporter.user_id),
    subscription.id
  );
}
// deno-lint-ignore no-explicit-any
async function handleInvoicePaymentFailed(invoice: any): Promise<void> {
  const subscriptionId = getInvoiceSubscriptionId(invoice);
  if (!subscriptionId) return;
  await reconcileSubscriptionWithVerifiedHistory(await fetchLatestSubscription(subscriptionId));
}
// deno-lint-ignore no-explicit-any
async function handleInvoicePaid(invoice: any): Promise<void> {
  const subscriptionId = getInvoiceSubscriptionId(invoice);
  if (!subscriptionId) return;
  const subscription = await fetchLatestSubscription(subscriptionId);
  const supporter = await findSubscriptionSupporter(subscription);
  await withVerifiedStripeContribution(
    () => stripeInvoicePaymentCount(invoice, stripeGet),
    () =>
      reconcileSubscriptionWithVerifiedHistory(
        subscription,
        invoiceContributionDate(invoice, new Date())
      ),
    () =>
      rejectPaymentGrant(
        supporter,
        getStripeReferenceId(subscription.customer) || supporter?.stripe_customer_id || null,
        'paid invoice without valid contribution'
      ),
    supporter
  );
}
/**
 * Authenticated GET against the Stripe REST API. Returns parsed JSON, or null
 * on HTTP error (caller decides how to fall back).
 */
async function stripeGet<T>(path: string): Promise<T | null> {
  if (!STRIPE_SECRET_KEY) return null;
  try {
    const resp = await fetch(`${STRIPE_API_BASE}${path}`, {
      headers: {
        Authorization: `Bearer ${STRIPE_SECRET_KEY}`,
        'Stripe-Version': STRIPE_API_VERSION,
      },
    });
    if (!resp.ok) {
      const body = await resp.text();
      console.error(
        `[stripe-webhook] Stripe GET ${path} failed (${resp.status}): ${body.slice(0, 500)}`
      );
      return null;
    }
    return (await resp.json()) as T;
  } catch (err) {
    console.error(`[stripe-webhook] Stripe GET ${path} threw:`, err);
    return null;
  }
}
/**
 * Count remaining valid, unreversed charges for a Stripe customer. Returns null on transient
 * failures (missing key, Stripe unreachable, non-OK response) so callers can
 * defer destructive actions instead of assuming a single-payment history.
 */
type StripeChargePage = {
  data: Array<
    Parameters<typeof isRetainedStripeContribution>[0] & {
      created?: number;
      invoice?: unknown;
      payment_intent?: unknown;
    }
  >;
  has_more: boolean;
};
type ChargeHistoryPageState = {
  customerId: string;
  excludedChargeId: string;
  pagesLeft: number;
  count: number;
  startingAfter?: string;
};
async function getCustomerPaymentCount(
  customerId: string,
  excludedChargeId: string
): Promise<number | null> {
  return await countCustomerChargePages({ customerId, excludedChargeId, pagesLeft: 5, count: 0 });
}
async function fetchCustomerChargePage(
  state: ChargeHistoryPageState
): Promise<StripeChargePage | null> {
  if (!STRIPE_SECRET_KEY) {
    console.warn('[stripe-webhook] STRIPE_SECRET_KEY missing; cannot determine charge history.');
    return null;
  }
  const params = new URLSearchParams({ customer: state.customerId, limit: '100' });
  if (state.startingAfter) params.set('starting_after', state.startingAfter);
  return await stripeGet<StripeChargePage>(`/charges?${params.toString()}`);
}
function isCompleteChargePage(page: StripeChargePage): boolean {
  return !page.has_more || page.data.length === 0;
}
async function countCustomerChargePages(state: ChargeHistoryPageState): Promise<number | null> {
  const page = await fetchCustomerChargePage(state);
  if (!page) return null;
  const count =
    state.count +
    page.data.filter((charge) => isRetainedStripeContribution(charge, state.excludedChargeId))
      .length;
  if (isCompleteChargePage(page)) return count;
  if (state.pagesLeft === 1) return null;
  return await countCustomerChargePages({
    ...state,
    count,
    pagesLeft: state.pagesLeft - 1,
    startingAfter: page.data[page.data.length - 1].id,
  });
}
/**
 * Resolve the subscription ID that a charge belongs to (via its invoice).
 *
 * Return values:
 * - string: the subscription ID the charge belongs to
 * - null: the charge has no invoice (definitively not a subscription charge)
 * - undefined: Stripe API failed; caller must treat as indeterminate
 */
// deno-lint-ignore no-explicit-any
async function resolveChargeSubscription(charge: any): Promise<string | null | undefined> {
  // Stripe webhook payloads sometimes include `invoice` as a string ID.
  const invoiceId = typeof charge?.invoice === 'string' ? charge.invoice : null;
  // No invoice means this is a direct charge (one-time), not subscription-related.
  if (!invoiceId) return null;
  const invoice = await stripeGet<unknown>(`/invoices/${encodeURIComponent(invoiceId)}`);
  // API failure: return undefined so caller knows lookup was indeterminate.
  if (invoice === null) return undefined;
  return getInvoiceSubscriptionId(invoice);
}
// deno-lint-ignore no-explicit-any
async function handleAsyncPaymentFailed(session: any): Promise<void> {
  const userId = session.client_reference_id;
  if (!userId) {
    throw new PermanentError('async_payment_failed without client_reference_id');
  }
  console.warn(
    `[stripe-webhook] Async payment failed (ACH/delayed): user=${userId} session=${session.id}`
  );
  const supporter = await findSupporterBy('user_id', userId);
  // Nothing to revert. Activation is deferred for delayed payments, so the
  // expected state when a delayed payment fails is no supporter row at all.
  if (!supporter || supporter.status !== 'active') return;
  // Correlation guard: only revert the active supporter row if its Stripe
  // identifiers match this failed session. Without this guard, an existing
  // active supporter starting an unrelated delayed checkout (e.g., a renewal
  // attempt or a separate one-time purchase) that fails would wipe out the
  // active row even though its underlying payment is still good.
  const sessionSubscriptionId =
    typeof session.subscription === 'string' ? session.subscription : null;
  const sessionCustomerId = typeof session.customer === 'string' ? session.customer : null;
  const matchesSubscription = Boolean(
    sessionSubscriptionId && supporter.stripe_subscription_id === sessionSubscriptionId
  );
  const matchesOneTime = Boolean(
    !sessionSubscriptionId &&
    supporter.type === 'one_time' &&
    sessionCustomerId &&
    supporter.stripe_customer_id === sessionCustomerId
  );
  if (!matchesSubscription && !matchesOneTime) {
    console.info(
      `[stripe-webhook] async_payment_failed for ${userId} session=${session.id} does not correlate with active supporter row (sub=${supporter.stripe_subscription_id} customer=${supporter.stripe_customer_id} type=${supporter.type}); leaving row untouched`
    );
    return;
  }
  const { error } = await eventClient()
    .from('supporters')
    .update({ status: 'expired', expires_at: new Date().toISOString() })
    .eq('user_id', userId);
  if (error) {
    throw new Error(`Failed to expire async-failed supporter for ${userId}: ${error.message}`);
  }
  const discordUserId = await resolveDiscordUserIdForSupporter(supporter);
  if (discordUserId) {
    await safeDiscordCall(
      'remove tier roles (async payment failed)',
      { userId, discordUserId },
      () => removeAllTierRoles(discordUserId)
    );
  }
}
const clearedOneTimeCredit = {
  one_time_tier: null,
  one_time_expires_at: null,
  one_time_remaining: null,
  one_time_legacy_tier: null,
  one_time_legacy_unlimited: false,
};
async function preservedCreditRevocationUpdates(
  supporter: SupporterRow,
  preserveCredit: boolean
): Promise<Record<string, unknown>> {
  if (!preserveCredit) return {};
  const current = await findFreshRoleSupporter(supporter.user_id);
  if (!current) throw new Error('Unable to read independent credit before revocation');
  return preservedCreditAccess(current);
}
function preservedCreditAccess(current: SupporterRow): Record<string, unknown> {
  if (current.type === 'one_time')
    return {
      type: 'one_time',
      status: current.status,
      tier: current.tier,
      expires_at: current.expires_at,
      one_time_expires_at: current.expires_at,
      one_time_remaining: null,
    };
  // The response may cross grace expiry. Preserve its original anchor and let
  // the row-locked trigger resume or exhaust independent credit at that deadline.
  if (current.expires_at && Date.parse(current.expires_at) <= Date.now())
    return { subscription_ended_at: current.expires_at };
  return { subscription_ended_at: new Date().toISOString() };
}
async function syncRetainedCreditRoles(supporter: SupporterRow): Promise<void> {
  const current = await findSupporterBy('user_id', supporter.user_id);
  if (current)
    await syncReconciledSubscriptionRoles(current, supporter, {
      userId: supporter.user_id,
      discordUserId: null,
    });
}
async function syncRevokedSupporterRoles(
  supporter: SupporterRow,
  fullRevoke: boolean,
  reason: string,
  disqualifiedAt: string | null,
  preserveCredit: boolean
): Promise<void> {
  if (preserveCredit) {
    await syncRetainedCreditRoles(supporter);
    return;
  }
  await removeRevokedSupporterRoles(supporter, fullRevoke, reason, disqualifiedAt);
}
async function removeRevokedSupporterRoles(
  supporter: SupporterRow,
  fullRevoke: boolean,
  reason: string,
  disqualifiedAt: string | null
): Promise<void> {
  const discordUserId = await resolveDiscordUserIdForSupporter(supporter);
  if (!discordUserId) return;
  if (disqualifiedAt) {
    await removeDeniedStripeRoles(discordUserId);
    return;
  }
  await safeDiscordCall(
    `remove tier roles (${reason})`,
    { userId: supporter.user_id, discordUserId },
    () => removeAllTierRoles(discordUserId)
  );
  if (fullRevoke) {
    await safeDiscordCall(
      `remove supporter role (${reason})`,
      { userId: supporter.user_id, discordUserId },
      () => removeSupporterRole(discordUserId)
    );
  }
}
/**
 * Revoke supporter access following a refund or chargeback.
 * - fullRevoke=true clears has_ever_supported and removes the base Supporter
 *   role (chargeback or refund with no remaining valid payment).
 * - fullRevoke=false keeps the base Supporter role and only drops tier roles
 *   (long-time supporter refunding latest charge). Independently paid credit
 *   preserves its effective access, history, and roles for ordinary revocations.
 *
 * Uses an optimistic lock on `updated_at` so concurrent webhook events
 * (e.g., refund + new checkout arriving in parallel) can't flip-flop state.
 */
async function revokeSupporter(
  // deno-lint-ignore no-explicit-any
  supporter: any,
  fullRevoke: boolean,
  reason: string,
  preserveHistoryVerification = false
): Promise<void> {
  const disqualifiedAt = supporterDisqualificationDate(
    supporter.supporter_disqualified_at ?? null,
    reason === 'chargeback',
    new Date()
  );
  const preserveCredit = !disqualifiedAt && Boolean(supporter.one_time_tier);
  const creditUpdates = await preservedCreditRevocationUpdates(supporter, preserveCredit);
  const history = {
    ...supporterRevocationEvidence(fullRevoke && !preserveCredit, disqualifiedAt),
    ...(preserveHistoryVerification
      ? { retention_history_verified: supporter.retention_history_verified }
      : {}),
  };
  fullRevoke = !history.has_ever_supported;
  const updates = fullRevoke
    ? {
        status: 'cancelled',
        has_ever_supported: false,
        tier: 'supporter',
        expires_at: new Date().toISOString(),
      }
    : {
        status: 'expired',
        tier: 'supporter',
        expires_at: new Date().toISOString(),
      };
  const { data, error } = await eventClient()
    .from('supporters')
    .update({
      ...updates,
      ...history,
      ...creditUpdates,
      ...(disqualifiedAt ? clearedOneTimeCredit : {}),
      updated_at: new Date().toISOString(),
    })
    .eq('user_id', supporter.user_id)
    .eq('updated_at', supporter.updated_at)
    .select('user_id')
    .maybeSingle();
  if (error) {
    throw new Error(`Failed to revoke supporter for ${supporter.user_id}: ${error.message}`);
  }
  if (!data) {
    // Row was modified between our read and write — re-read and let Stripe
    // retry if state still warrants revocation. Treat as transient.
    throw new Error(`Supporter row for ${supporter.user_id} changed during ${reason}; will retry`);
  }
  await syncRevokedSupporterRoles(supporter, fullRevoke, reason, disqualifiedAt, preserveCredit);
}
// deno-lint-ignore no-explicit-any
async function handleChargeRefunded(charge: any): Promise<void> {
  if (!isFullRefund(charge)) {
    console.info(`[stripe-webhook] Partial refund for charge ${charge?.id}; keeping entitlement`);
    return;
  }
  const customerId = typeof charge?.customer === 'string' ? charge.customer : null;
  if (!customerId) return;
  const supporter = await findSupporterBy('stripe_customer_id', customerId);
  if (!supporter) {
    // Stripe webhook ordering is not guaranteed: a refund can arrive before
    // checkout.session.completed activates the supporter row. If we ack the
    // refund here, the activation event would later create the row as if no
    // refund happened. Throw transient so the idempotency claim rolls back
    // and Stripe retries; either the row eventually exists and gets revoked,
    // or Stripe gives up after its retry window (~3 days) without ever
    // creating an unrevoked supporter row.
    throw new Error(
      `charge.refunded for customer=${customerId} charge=${charge.id} has no supporter row yet; deferring`
    );
  }
  if (await refundRunningOneTimePayment(supporter, charge)) return;
  // Determine if the refunded charge is tied to the active subscription.
  // If the supporter has an active subscription and this charge belongs to a
  // different payment (one-time, old invoice, etc.), skip revocation to avoid
  // breaking a valid subscription.
  const liveSubscriptionStatuses = ['active', 'past_due'];
  if (supporter.stripe_subscription_id && liveSubscriptionStatuses.includes(supporter.status)) {
    const chargeSubscription = await resolveChargeSubscription(charge);
    // undefined = Stripe API failed; throw so Stripe retries rather than
    // permanently skipping revocation for a real subscription refund.
    if (chargeSubscription === undefined) {
      throw new Error(
        `Unable to resolve subscription for charge ${charge.id}; deferring refund handling`
      );
    }
    if (chargeSubscription !== supporter.stripe_subscription_id) {
      await refundUnrelatedSubscriptionPayment(supporter, charge, chargeSubscription);
      return;
    }
  }
  const paymentCount = await getCustomerPaymentCount(customerId, charge.id);
  if (paymentCount === null) {
    // Transient Stripe failure: defer revocation rather than risk wiping
    // has_ever_supported on a long-time supporter. Throw so Stripe retries.
    throw new Error(
      `Unable to determine payment count for ${supporter.user_id}; deferring refund revocation`
    );
  }
  const fullRevoke = paymentCount === 0;
  await revokeSupporter(supporter, fullRevoke, fullRevoke ? 'refund (first)' : 'refund (partial)');
  console.info(
    `[stripe-webhook] ${fullRevoke ? 'Full' : 'Partial'} revoke on refund: ${supporter.user_id}`
  );
}
const hasRunningOneTimeCredit = (supporter: SupporterRow): boolean =>
  supporter.type === 'one_time' && Boolean(supporter.one_time_tier);
const needsRefundedCreditHistory = (supporter: SupporterRow | null): supporter is SupporterRow =>
  supporter !== null && supporter.type === 'one_time' && !supporter.one_time_tier;
// deno-lint-ignore no-explicit-any
async function refundRunningOneTimePayment(supporter: SupporterRow, charge: any): Promise<boolean> {
  if (!hasRunningOneTimeCredit(supporter)) return false;
  const subscriptionId = await resolveChargeSubscription(charge);
  if (subscriptionId === undefined) throw new Error('Unable to resolve refunded credit payment');
  if (subscriptionId !== null) return true;
  await refundBankedPayment(supporter, charge);
  await reconcileRefundedCreditHistory(supporter, charge.id);
  return true;
}
async function reconcileRefundedCreditHistory(
  supporter: SupporterRow,
  chargeId: string
): Promise<void> {
  const current = await findSupporterBy('user_id', supporter.user_id);
  if (!needsRefundedCreditHistory(current)) return;
  const count = await getCustomerPaymentCount(supporter.stripe_customer_id!, chargeId);
  if (count === null) throw new Error('Unable to verify refunded credit contribution history');
  if (count === 0) await revokeSupporter(current, true, 'refund (first)');
}
async function refundUnrelatedSubscriptionPayment(
  supporter: SupporterRow,
  // deno-lint-ignore no-explicit-any
  charge: any,
  subscriptionId: string | null
): Promise<void> {
  if (subscriptionId === null) await refundBankedPayment(supporter, charge);
  console.info(
    `[stripe-webhook] Refund for charge ${charge.id} is not tied to active subscription ` +
      `${supporter.stripe_subscription_id} for ${supporter.user_id}; skipping revocation`
  );
}
type LegacyCharge = StripeChargePage['data'][number];
const isLegacyOneTimeCharge = (charge: LegacyCharge, excluded: string): boolean =>
  isRetainedStripeContribution(charge, excluded) &&
  !charge.invoice &&
  Number(charge.created) < Date.parse('2026-10-07T00:00:00Z') / 1000;
async function legacyChargeTier(charge: LegacyCharge): Promise<string> {
  const id = requireOneTimePaymentId(charge.payment_intent);
  const page = await stripeGet<{
    data: Array<{ metadata?: Record<string, string> }>;
    has_more: boolean;
  }>(`/checkout/sessions?payment_intent=${encodeURIComponent(id)}&limit=100`);
  if (!page || page.has_more !== false) throw new Error('Unable to verify legacy checkout tier');
  const session = page.data[0];
  if (!session) throw new Error('Legacy payment has no checkout evidence');
  return resolveTier(session.metadata);
}
const assertLegacyHistoryContinuation = (page: StripeChargePage, pagesLeft: number): void => {
  if (pagesLeft === 1 || page.data.length === 0)
    throw new Error('Legacy payment history is incomplete');
};
async function collectLegacyTiers(state: ChargeHistoryPageState): Promise<string[]> {
  const page = await fetchCustomerChargePage(state);
  if (!page) throw new Error('Unable to verify legacy payment history');
  if (typeof page.has_more !== 'boolean') throw new Error('Legacy payment history is incomplete');
  const tiers = await Promise.all(
    page.data
      .filter((charge) => isLegacyOneTimeCharge(charge, state.excludedChargeId))
      .map(legacyChargeTier)
  );
  if (!page.has_more) return tiers;
  assertLegacyHistoryContinuation(page, state.pagesLeft);
  return [
    ...tiers,
    ...(await collectLegacyTiers({
      ...state,
      pagesLeft: state.pagesLeft - 1,
      startingAfter: page.data.at(-1)!.id,
    })),
  ];
}
async function verifiedLegacyRefundTier(
  supporter: SupporterRow,
  // deno-lint-ignore no-explicit-any
  charge: any
): Promise<{ p_legacy_tier?: string | null }> {
  if (supporter.one_time_legacy_unlimited !== true) return {};
  if (oneTimePaymentDate(charge.created) >= '2026-10-07T00:00:00.000Z') return {};
  const tiers = await collectLegacyTiers({
    customerId: supporter.stripe_customer_id!,
    excludedChargeId: charge.id,
    pagesLeft: 5,
    count: 0,
  });
  const tier = [...SUPPORTER_TIERS].reverse().find((value) => tiers.includes(value)) ?? null;
  return { p_legacy_tier: tier };
}
// deno-lint-ignore no-explicit-any
async function refundBankedPayment(supporter: SupporterRow, charge: any): Promise<void> {
  const paymentId = requireOneTimePaymentId(charge.payment_intent);
  const legacy = await verifiedLegacyRefundTier(supporter, charge);
  const { error } = await eventClient().rpc('refund_one_time_supporter', {
    p_payment_id: paymentId,
    p_user_id: supporter.user_id,
    p_paid_at: oneTimePaymentDate(charge.created),
    p_amount: charge.amount,
    ...legacy,
  });
  if (error) throw new Error(`Failed to refund banked payment: ${error.message}`);
  await syncRetainedCreditRoles(supporter);
}
/**
 * Resolve the customer for a dispute. `dispute.charge` is a charge ID string
 * (Stripe webhooks send unexpanded refs), and disputes don't always carry a
 * top-level customer field, so fetch the charge directly when needed.
 */
// deno-lint-ignore no-explicit-any
async function resolveDisputeCustomerId(dispute: any): Promise<string | null> {
  if (typeof dispute?.customer === 'string' && dispute.customer) return dispute.customer;
  const chargeId = typeof dispute?.charge === 'string' ? dispute.charge : null;
  if (!chargeId) return null;
  const charge = await stripeGet<{ customer?: string | null }>(
    `/charges/${encodeURIComponent(chargeId)}`
  );
  if (!charge)
    throw new Error(`Unable to retrieve disputed charge ${chargeId}; deferring chargeback`);
  return typeof charge.customer === 'string' && charge.customer ? charge.customer : null;
}
type StripePaymentAttribution = {
  metadata?: Record<string, string>;
  payment_intent?: unknown;
};
async function resolveDisputedChargeUserId(dispute: { charge?: unknown }): Promise<string | null> {
  const chargeId = getStripeReferenceId(dispute.charge);
  if (!chargeId) return null;
  const charge = await stripeGet<StripePaymentAttribution>(
    `/charges/${encodeURIComponent(chargeId)}`
  );
  if (!charge)
    throw new Error(`Unable to retrieve charge attribution ${chargeId}; deferring chargeback`);
  const userId = getStripeBillingUserId(getSubscriptionUserId(charge));
  if (userId) return userId;
  return await resolvePaymentIntentUserId(charge.payment_intent);
}
async function resolvePaymentIntentUserId(reference: unknown): Promise<string | null> {
  const paymentIntentId = getStripeReferenceId(reference);
  if (!paymentIntentId) return null;
  const intent = await stripeGet<StripePaymentAttribution>(
    `/payment_intents/${encodeURIComponent(paymentIntentId)}`
  );
  if (!intent)
    throw new Error(
      `Unable to retrieve payment attribution ${paymentIntentId}; deferring chargeback`
    );
  return getStripeBillingUserId(getSubscriptionUserId(intent));
}
function getCheckoutBillingUserId(session: {
  client_reference_id?: unknown;
  metadata?: Record<string, string>;
}): string | null {
  return (
    getStripeBillingUserId(session.client_reference_id) ??
    getStripeBillingUserId(getSubscriptionUserId(session))
  );
}
async function resolveCustomerCheckoutUserId(customerId: string): Promise<string | null> {
  const params = new URLSearchParams({ customer: customerId, limit: '100' });
  const sessions = await stripeGet<{
    data: Array<{ client_reference_id?: unknown; metadata?: Record<string, string> }>;
  }>(`/checkout/sessions?${params.toString()}`);
  if (!sessions)
    throw new Error(`Unable to retrieve checkout attribution ${customerId}; deferring chargeback`);
  return sessions.data.map(getCheckoutBillingUserId).find((userId) => userId !== null) ?? null;
}
async function resolveDisputeUserId(
  dispute: { charge?: unknown },
  customerId: string
): Promise<string | null> {
  const userId = await resolveDisputedChargeUserId(dispute);
  if (userId) return userId;
  return await resolveCustomerCheckoutUserId(customerId);
}
async function recordCustomerDisqualification(
  customerId: string,
  userId: string | null
): Promise<void> {
  const { error } = await eventClient().rpc('disqualify_supporter_customer', {
    p_customer_id: customerId,
    p_user_id: userId,
  });
  if (error)
    throw new Error(`Failed to disqualify Stripe customer ${customerId}: ${error.message}`);
}
// deno-lint-ignore no-explicit-any
async function handleChargeDisputeCreated(dispute: any): Promise<void> {
  const customerId = await resolveDisputeCustomerId(dispute);
  if (!customerId) return await handleCustomerlessChargeback(dispute);
  await recordCustomerDisqualification(customerId, null);
  const supporter = await findSupporterBy('stripe_customer_id', customerId);
  if (supporter) await revokeSupporter(supporter, true, 'chargeback');
  const userId = await resolveDisputeUserId(dispute, customerId);
  await recordCustomerDisqualification(customerId, userId);
  await revokeAttributedChargeback(userId);
  console.warn(`[stripe-webhook] Disqualified Stripe customer on chargeback: ${customerId}`);
}
async function handleCustomerlessChargeback(dispute: { charge?: unknown }): Promise<void> {
  const userId = await resolveDisputedChargeUserId(dispute);
  const chargeId = getStripeReferenceId(dispute.charge);
  if (!userId || !chargeId) return;
  const { error } = await eventClient().rpc('disqualify_supporter_account', {
    p_user_id: userId,
    p_charge_id: chargeId,
  });
  if (error) throw new Error(`Failed to disqualify account ${userId}: ${error.message}`);
  await revokeAttributedChargeback(userId);
}
async function revokeAttributedChargeback(userId: string | null): Promise<void> {
  if (!userId) return;
  const supporter = await findSupporterBy('user_id', userId);
  if (supporter) await revokeSupporter(supporter, true, 'chargeback');
}
type StripeEvent = { id: string; type: string; created: number; data: { object: unknown } };
async function advanceSeasonPass(transition: PassTransition): Promise<void> {
  const { error } = await eventClient().rpc('advance_season_supporter_pass', transition);
  if (error) throw new Error('Unable to update the season pass receipt');
}

async function dispatchEvent(event: StripeEvent): Promise<void> {
  const passDeps = { stripeGet, advance: advanceSeasonPass };
  if (event.type.startsWith('checkout.session.')) {
    if (await handleSeasonPassCheckout(event.data.object, event.type, event.created, passDeps))
      return;
  }
  if (
    event.type === 'charge.dispute.created' &&
    (await isKnownBillingCustomer(event.data.object))
  ) {
    return handleChargeDisputeCreated(event.data.object);
  }
  if (event.type === 'charge.refunded' || event.type === 'charge.dispute.created') {
    if (await handleSeasonPassReversal(event.data.object, event.type, passDeps)) return;
  }
  return dispatchSupporterEvent(event);
}

// Pass Checkout never attaches to an existing billing customer. Keep the
// legacy early chargeback denial even if the later Stripe charge read fails.
async function isKnownBillingCustomer(dispute: unknown): Promise<boolean> {
  const customer = getStripeReferenceId((dispute as { customer?: unknown } | null)?.customer);
  return customer !== null && Boolean(await findSupporterBy('stripe_customer_id', customer));
}

function dispatchSupporterEvent(event: StripeEvent): Promise<void> {
  switch (event.type) {
    case 'checkout.session.completed':
      return handleCheckoutCompleted(event.data.object, event.created);
    case 'checkout.session.async_payment_succeeded':
      return handleAsyncPaymentSucceeded(event.data.object, event.created);
    case 'checkout.session.async_payment_failed':
      return handleAsyncPaymentFailed(event.data.object);
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
      return handleSubscriptionUpdated(event.data.object);
    case 'customer.subscription.deleted':
      return handleSubscriptionDeleted(event.data.object);
    case 'invoice.payment_failed':
      return handleInvoicePaymentFailed(event.data.object);
    case 'invoice.paid':
      return handleInvoicePaid(event.data.object);
    case 'charge.refunded':
      return handleChargeRefunded(event.data.object);
    case 'charge.dispute.created':
      return handleChargeDisputeCreated(event.data.object);
    default:
      console.info(`[stripe-webhook] Unhandled event: ${event.type}`);
      return Promise.resolve();
  }
}
function jsonResponse(body: unknown, status: number, req: Request): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeadersFor(req), 'Content-Type': 'application/json' },
  });
}
async function deliverEvent(event: StripeEvent, req: Request): Promise<Response> {
  let claim: EventClaim;
  try {
    claim = await claimEvent(event.id, event.type);
  } catch (err) {
    console.error('[stripe-webhook] Event claim transient failure, retrying:', err);
    return jsonResponse({ error: 'Event claim failed' }, 500, req);
  }
  return await respondToClaim(event, claim, req);
}
async function respondToClaim(
  event: StripeEvent,
  claim: EventClaim,
  req: Request
): Promise<Response> {
  if (['completed', 'terminal'].includes(claim.outcome)) {
    return jsonResponse({ received: true, duplicate: true }, 200, req);
  }
  if (claim.outcome !== 'claimed' || !claim.token) {
    console.warn('[stripe-webhook] Event not available for processing:', {
      eventId: event.id,
      outcome: claim.outcome,
    });
    return jsonResponse({ error: 'Event awaiting recovery', outcome: claim.outcome }, 503, req);
  }
  return await processClaimedEvent(event, claim.token, req);
}
async function processClaimedEvent(
  event: StripeEvent,
  token: string,
  req: Request
): Promise<Response> {
  try {
    await processingClient.run(fencedClient(event.id, token), () => dispatchEvent(event));
    await finishEvent(event.id, token, 'completed');
  } catch (err) {
    return await respondToFailure(event, token, err, req);
  }
  return jsonResponse({ received: true }, 200, req);
}
async function respondToFailure(
  event: StripeEvent,
  token: string,
  err: unknown,
  req: Request
): Promise<Response> {
  const outcome = err instanceof PermanentError ? 'terminal' : 'retryable';
  try {
    await finishEvent(event.id, token, outcome);
  } catch (completionError) {
    // A later delivery can reclaim the expired lease even if this request
    // cannot persist its failure outcome. Never delete the receipt.
    console.error('[stripe-webhook] Failed to persist event outcome:', completionError);
    return jsonResponse({ error: 'Event outcome not recorded' }, 500, req);
  }
  if (err instanceof PermanentError) {
    console.error(`[stripe-webhook] Permanent failure for ${event.type}:`, err.message);
    return jsonResponse({ received: true, error: 'permanent' }, 200, req);
  }
  console.error(`[stripe-webhook] Transient failure for ${event.type}:`, err);
  return jsonResponse({ error: 'Processing failed' }, 500, req);
}
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeadersFor(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, req);
  }
  const body = await req.text();
  const sigHeader = req.headers.get('stripe-signature') || '';
  const valid = await verifyStripeSignature(body, sigHeader, STRIPE_WEBHOOK_SECRET);
  if (!valid) {
    console.warn('[stripe-webhook] Invalid signature');
    return jsonResponse({ error: 'Invalid signature' }, 401, req);
  }
  let event: StripeEvent;
  try {
    event = JSON.parse(body);
  } catch (err) {
    console.warn('[stripe-webhook] Invalid JSON payload:', err);
    return jsonResponse({ error: 'Invalid JSON' }, 400, req);
  }
  if (!event?.id || !event?.type) {
    console.warn('[stripe-webhook] Missing event id/type');
    return jsonResponse({ error: 'Malformed event' }, 400, req);
  }
  return await deliverEvent(event, req);
});
