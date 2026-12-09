import Stripe from 'stripe';
import { adminSupabaseFetch, normalizeSupabaseUrl } from '@/server/utils/adminSupabase';
import { createLogger } from '@/server/utils/logger';
import { createSupporterCheckout } from '@/server/utils/stripeCheckoutDisclosure';
const logger = createLogger('StripeSeasonPass');
const SEASON = 2;
const CENTS = 1999;
const RETRY_WINDOW_MS = 23 * 60 * 60 * 1000;
type Attempt = {
  attempt_id: string;
  created_at: string;
  state: string;
  stripe_price_id: string;
  stripe_session_id: string | null;
};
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
  const priceId = config.stripeSeasonPassPrice;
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
  const attempt = await rpc<Attempt | null>('reserve_season_supporter_pass', {
    p_user_id: userId,
    p_season: SEASON,
    p_price_id: priceId,
  });
  if (!attempt?.attempt_id) {
    throw createError({ statusCode: 409, message: 'Season pass is not currently on sale' });
  }
  const stripe = new Stripe(config.stripeSecretKey);
  if (attempt.stripe_session_id && attempt.state === 'open') {
    return recoverOpenSession(stripe, rpc, attempt.attempt_id, attempt.stripe_session_id);
  }
  requireRetryableAttempt(attempt);
  const price = await stripeCall(() => stripe.prices.retrieve(attempt.stripe_price_id), true);
  verifyPassPrice(price);
  const checkout = await createPassSession(
    stripe,
    price.id,
    attempt.attempt_id,
    userId,
    config.public.appUrl || 'https://tarkovtracker.org'
  );
  const owner = await rpc<string | null>('advance_season_supporter_pass', {
    p_attempt_id: attempt.attempt_id,
    p_state: 'open',
    p_session_id: checkout.id,
  });
  if (!owner || !checkout.url) {
    throw createError({ statusCode: 409, message: 'Awaiting Stripe confirmation' });
  }
  return { url: checkout.url };
});
async function recoverOpenSession(
  stripe: Stripe,
  rpc: PassRpc,
  attemptId: string,
  sessionId: string
) {
  const session = await stripeCall(() => stripe.checkout.sessions.retrieve(sessionId));
  if (session.status === 'open' && session.url) return { url: session.url };
  if (session.status === 'expired') {
    await rpc('advance_season_supporter_pass', {
      p_attempt_id: attemptId,
      p_state: 'failed',
      p_session_id: session.id,
    });
    throw createError({
      statusCode: 409,
      message: 'Season pass checkout expired',
      data: { code: 'season_pass_checkout_expired' },
    });
  }
  throw createError({ statusCode: 409, message: 'Awaiting Stripe confirmation' });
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
function requireRetryableAttempt(attempt: Attempt) {
  if (
    attempt.state !== 'creating' ||
    Date.now() - Date.parse(attempt.created_at) >= RETRY_WINDOW_MS
  ) {
    throw createError({
      statusCode: 409,
      message: 'Season pass already owned or awaiting confirmation',
    });
  }
}
function verifyPassPrice(price: Stripe.Price) {
  if (
    [price.active, price.type, price.currency, price.unit_amount].join(':') !==
    `true:one_time:usd:${CENTS}`
  ) {
    throw createError({ statusCode: 503, message: 'Season pass price unavailable' });
  }
}
