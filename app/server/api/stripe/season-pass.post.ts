import Stripe from 'stripe';
import { adminSupabaseFetch, normalizeSupabaseUrl } from '@/server/utils/adminSupabase';
import { createLogger } from '@/server/utils/logger';
import { createSupporterCheckout } from '@/server/utils/stripeCheckoutDisclosure';
const logger = createLogger('StripeSeasonPass');
const SEASON = 2;
const CENTS = 2000;
const HOUR_MS = 60 * 60 * 1000;
const RETRY_WINDOW_MS = 23 * HOUR_MS;
const RELEASE_WINDOW_MS = 24 * HOUR_MS;
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const MAX_SESSION_LIST_REQUESTS = 20;
type SessionTimeRange = { gte: number; lte: number };
type Attempt = {
  user_id: string;
  attempt_id: string;
  created_at: string;
  state: string;
  stripe_price_id: string;
  stripe_session_id: string | null;
};
type PassLookup = Attempt | { user_id: string | null; attempt_id: null };
type PassRpc = <T>(name: string, body: Record<string, unknown>) => Promise<T | null>;
async function stripeCall<T>(operation: () => Promise<T>, unavailable = false): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    logger.error('Stripe rejected a Season Pass request', { code });
    if (unavailable && code === 'resource_missing') {
      throw createError({ statusCode: 503, message: 'Season pass price unavailable' });
    }
    throw createError({ statusCode: 502, message: 'Could not reach Stripe Checkout' });
  }
}
export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event);
  const priceId = config.stripeCappedPassPrice;
  if (!config.public.seasonPassEnabled || !priceId) {
    throw createError({ statusCode: 404, message: 'Season pass unavailable' });
  }
  const userId = (event.context.auth as { user?: { id?: string } } | undefined)?.user?.id;
  if (!userId) throw createError({ statusCode: 401, message: 'Authentication required' });
  const database = normalizeSupabaseUrl(config.supabaseUrl);
  const serviceKey = config.supabaseServiceKey;
  if (!database || !serviceKey || !config.stripeSecretKey) {
    throw createError({ statusCode: 503, message: 'Season pass unavailable' });
  }
  const rpc: PassRpc = <T>(name: string, body: Record<string, unknown>) =>
    adminSupabaseFetch<T>(database, serviceKey, `/rest/v1/rpc/${name}`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  const stripe = new Stripe(config.stripeSecretKey, { timeout: 15_000, maxNetworkRetries: 1 });
  const { attempt, validatedPriceId } = await findOrReservePassAttempt(
    stripe,
    rpc,
    userId,
    priceId
  );
  if (!attempt?.attempt_id) {
    throw createError({ statusCode: 409, message: 'Season pass is not currently on sale' });
  }
  if (attempt.stripe_session_id && attempt.state === 'open') {
    const session = await retrievePassSession(stripe, attempt.stripe_session_id);
    return resumePassSession(rpc, attempt.attempt_id, userId, session);
  }
  return startPassCheckout(stripe, rpc, attempt, userId, {
    appUrl: config.public.appUrl || 'https://tarkovtracker.org',
    validatedPriceId,
  });
});
async function findOrReservePassAttempt(
  stripe: Stripe,
  rpc: PassRpc,
  userId: string,
  priceId: string
) {
  const existing = await reservePassAttempt(rpc, userId, null);
  if (existing?.user_id !== userId) return { attempt: null };
  if (existing.attempt_id !== null) return { attempt: existing };
  const validatedPriceId = await validatePassPrice(stripe, priceId);
  const attempt = await reservePassAttempt(rpc, userId, validatedPriceId);
  return { attempt, validatedPriceId };
}
function reservePassAttempt(rpc: PassRpc, userId: string, priceId: string | null) {
  return rpc<PassLookup>('reserve_capped_season_supporter_pass', {
    p_user_id: userId,
    p_season: SEASON,
    p_price_id: priceId,
  });
}
async function startPassCheckout(
  stripe: Stripe,
  rpc: PassRpc,
  attempt: Attempt,
  userId: string,
  { appUrl, validatedPriceId }: { appUrl: string; validatedPriceId?: string }
) {
  const createdAt = requireCreatingAttempt(attempt);
  if (Date.now() - createdAt >= RETRY_WINDOW_MS) {
    return recoverStaleAttempt(stripe, rpc, attempt, userId, createdAt);
  }
  // Another checkout may have reserved a different Price while the configured Price was validated.
  const priceId =
    validatedPriceId === attempt.stripe_price_id
      ? validatedPriceId
      : await validatePassPrice(stripe, attempt.stripe_price_id);
  // A price lookup started within the retry window may finish after the cutoff.
  if (Date.now() - createdAt >= RETRY_WINDOW_MS) {
    return recoverStaleAttempt(stripe, rpc, attempt, userId, createdAt);
  }
  const checkout = await createPassSession(stripe, priceId, attempt.attempt_id, userId, appUrl);
  return bindOpenSession(rpc, attempt.attempt_id, userId, checkout);
}
async function bindOpenSession(
  rpc: PassRpc,
  attemptId: string,
  userId: string,
  checkout: Stripe.Checkout.Session
) {
  const owner = await rpc<string | null>('advance_season_supporter_pass', {
    p_attempt_id: attemptId,
    p_state: 'open',
    p_session_id: checkout.id,
  });
  if (owner !== userId || !checkout.url) throw awaitingConfirmation();
  return { url: checkout.url };
}
async function recoverStaleAttempt(
  stripe: Stripe,
  rpc: PassRpc,
  attempt: Attempt,
  userId: string,
  createdAt: number
) {
  const scanStartedAt = Date.now();
  const created = {
    gte: Math.floor((createdAt - CLOCK_SKEW_MS) / 1000),
    lte: Math.floor(Math.min(scanStartedAt, createdAt + RELEASE_WINDOW_MS + CLOCK_SKEW_MS) / 1000),
  };
  const matches = await listPassSessions(stripe, attempt.attempt_id, created);
  if (matches.length > 1) throw awaitingConfirmation();
  if (matches[0]) return reconcileDiscoveredSession(stripe, rpc, attempt, userId, matches[0].id);
  // Let create calls already in flight at 23 hours settle before trusting an empty scan.
  if (scanStartedAt - createdAt < RELEASE_WINDOW_MS) throw awaitingConfirmation();
  return releaseStaleAttempt(stripe, rpc, attempt, userId);
}
async function listPassSessions(stripe: Stripe, attemptId: string, created: SessionTimeRange) {
  const matches: Stripe.Checkout.Session[] = [];
  const seenSessions = new Set<string>();
  const pending = [created];
  for (let requests = 0; pending.length > 0; requests++) {
    if (requests >= MAX_SESSION_LIST_REQUESTS) throw awaitingConfirmation();
    const range = pending.pop()!;
    const page = await stripeCall(() =>
      stripe.checkout.sessions.list({ created: range, limit: 100 }, { maxNetworkRetries: 0 })
    );
    if (page.has_more === true) {
      // Cursor pagination can omit rows if Stripe reorders them. Use only complete time slices.
      pending.push(...splitSessionRange(range));
      continue;
    }
    matches.push(...matchCompleteSessionSlice(page, seenSessions, attemptId));
  }
  return matches;
}
function splitSessionRange({ gte, lte }: SessionTimeRange): SessionTimeRange[] {
  if (gte >= lte) throw awaitingConfirmation();
  const midpoint = Math.floor((gte + lte) / 2);
  return [
    { gte, lte: midpoint },
    { gte: midpoint + 1, lte },
  ];
}
function matchCompleteSessionSlice(
  page: Stripe.ApiList<Stripe.Checkout.Session>,
  seenSessions: Set<string>,
  attemptId: string
) {
  if (page.has_more !== false) throw awaitingConfirmation();
  page.data.forEach(({ id }) => {
    if (!id || seenSessions.has(id)) throw awaitingConfirmation();
    seenSessions.add(id);
  });
  return page.data.filter((session) => session.metadata?.pass_attempt === attemptId);
}
async function releaseStaleAttempt(stripe: Stripe, rpc: PassRpc, attempt: Attempt, userId: string) {
  // The stored Price must be visible in this Stripe account and mode before we trust absence.
  const price = await stripeCall(() => stripe.prices.retrieve(attempt.stripe_price_id), true);
  if (price.id !== attempt.stripe_price_id) throw awaitingConfirmation();
  const owner = await rpc<string>('release_stale_season_supporter_pass', {
    p_attempt_id: attempt.attempt_id,
  });
  if (owner !== userId) throw awaitingConfirmation();
  throw checkoutExpired();
}
async function reconcileDiscoveredSession(
  stripe: Stripe,
  rpc: PassRpc,
  attempt: Attempt,
  userId: string,
  sessionId: string
) {
  const session = await retrievePassSession(stripe, sessionId);
  if (!matchesPassSession(session, attempt.attempt_id, userId)) throw awaitingConfirmation();
  if (session.status === 'open') return bindOpenSession(rpc, attempt.attempt_id, userId, session);
  if (session.status === 'complete') {
    await rpc('advance_season_supporter_pass', {
      p_attempt_id: attempt.attempt_id,
      p_state: 'processing',
      p_session_id: session.id,
    });
  }
  return resumePassSession(rpc, attempt.attempt_id, userId, session);
}
function matchesPassSession(session: Stripe.Checkout.Session, attemptId: string, userId: string) {
  const metadata = { type: 'season_pass', pass_attempt: attemptId, user_id: userId };
  return (
    session.mode === 'payment' &&
    session.client_reference_id === userId &&
    Object.entries(metadata).every(([key, value]) => session.metadata?.[key] === value)
  );
}
function retrievePassSession(stripe: Stripe, sessionId: string) {
  return stripeCall(() => stripe.checkout.sessions.retrieve(sessionId));
}
async function resumePassSession(
  rpc: PassRpc,
  attemptId: string,
  userId: string,
  session: Stripe.Checkout.Session
) {
  if (session.status === 'open' && session.url) return { url: session.url };
  if (session.status === 'expired')
    return releaseExpiredSession(rpc, attemptId, userId, session.id);
  throw awaitingConfirmation();
}
async function releaseExpiredSession(
  rpc: PassRpc,
  attemptId: string,
  userId: string,
  sessionId: string
) {
  const owner = await rpc<string>('advance_season_supporter_pass', {
    p_attempt_id: attemptId,
    p_state: 'failed',
    p_session_id: sessionId,
  });
  if (owner !== userId) throw awaitingConfirmation();
  throw checkoutExpired();
}
function requireCreatingAttempt(attempt: Attempt) {
  const createdAt = Date.parse(attempt.created_at);
  if (
    attempt.state !== 'creating' ||
    attempt.stripe_session_id ||
    !(createdAt <= Date.now() + CLOCK_SKEW_MS)
  ) {
    throw createError({
      statusCode: 409,
      message: 'Season pass already owned or awaiting confirmation',
    });
  }
  return createdAt;
}
function awaitingConfirmation() {
  return createError({ statusCode: 409, message: 'Awaiting Stripe confirmation' });
}
function checkoutExpired() {
  return createError({
    statusCode: 409,
    message: 'Season pass checkout expired',
    data: { code: 'season_pass_checkout_expired' },
  });
}
function createPassSession(
  stripe: Stripe,
  priceId: string,
  attemptId: string,
  userId: string,
  appUrl: string
) {
  const metadata = { type: 'season_pass', pass_attempt: attemptId, user_id: userId };
  return stripeCall(() =>
    createSupporterCheckout(
      stripe,
      {
        mode: 'payment',
        customer_creation: 'if_required',
        client_reference_id: userId,
        metadata,
        payment_intent_data: { metadata },
        line_items: [{ price: priceId, quantity: 1 }],
        adaptive_pricing: { enabled: false },
        success_url: `${appUrl}/supporter?pass=return`,
        cancel_url: `${appUrl}/supporter`,
      },
      { idempotencyKey: `season-supporter-pass:${attemptId}` }
    )
  );
}
async function validatePassPrice(stripe: Stripe, priceId: string) {
  const price = await stripeCall(() => stripe.prices.retrieve(priceId), true);
  if (
    price.id !== priceId ||
    [price.active, price.type, price.currency, price.unit_amount].join(':') !==
      `true:one_time:usd:${CENTS}`
  ) {
    throw createError({ statusCode: 503, message: 'Season pass price unavailable' });
  }
  return price.id;
}
