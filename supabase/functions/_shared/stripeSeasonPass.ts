import { getStripeReferenceId, isFullRefund } from './stripeBilling.ts';
type Metadata = { type?: string; pass_attempt?: string };
type Checkout = {
  id?: string;
  mode?: string;
  payment_status?: string;
  payment_intent?: unknown;
  amount_total?: number;
  currency?: string;
  metadata?: Metadata;
};
type PassCharge = {
  payment_intent?: unknown;
  disputed?: boolean;
  paid?: boolean;
  metadata?: Metadata;
};
export type PassTransition = {
  p_attempt_id: string;
  p_state: 'processing' | 'paid' | 'failed' | 'revoked';
  p_session_id?: string;
  p_payment_id?: string;
  p_paid_at?: string;
};
type StripeGet = <T>(path: string) => Promise<T | null>;
type PassDependencies = {
  stripeGet: StripeGet;
  advance: (transition: PassTransition) => Promise<unknown>;
};
export async function handleSeasonPassCheckout(
  input: unknown,
  event: string,
  created: number,
  deps: PassDependencies
): Promise<boolean> {
  const session = input as Checkout | null;
  if (session?.metadata?.type !== 'season_pass') return false;
  const attempt = session.metadata.pass_attempt;
  if (!attempt || !session.id || session.mode !== 'payment') {
    throw new Error('Season pass Checkout is missing its reservation');
  }
  const identity = { p_attempt_id: attempt, p_session_id: session.id };
  if (event === 'checkout.session.expired' || event === 'checkout.session.async_payment_failed') {
    await deps.advance({ ...identity, p_state: 'failed' });
  } else if (session.payment_status === 'paid') {
    await fulfillPass(session, identity, created, deps);
  } else {
    await deps.advance({ ...identity, p_state: 'processing' });
  }
  return true;
}
async function fulfillPass(
  session: Checkout,
  identity: Pick<PassTransition, 'p_attempt_id' | 'p_session_id'>,
  created: number,
  { stripeGet, advance }: PassDependencies
) {
  const paymentId = requirePassPaymentId(session);
  const intent = await stripeGet<{ latest_charge?: PassCharge; status?: string }>(
    `/payment_intents/${encodeURIComponent(paymentId)}?expand[]=latest_charge`
  );
  const charge = intent?.latest_charge;
  if (!charge?.paid || intent?.status !== 'succeeded') {
    throw new Error('Season pass payment is not confirmed');
  }
  await advance({
    ...identity,
    p_state: charge.disputed || isFullRefund(charge) ? 'revoked' : 'paid',
    p_payment_id: paymentId,
    p_paid_at: new Date(created * 1000).toISOString(),
  });
}
function requirePassPaymentId(session: Checkout) {
  const paymentId = getStripeReferenceId(session.payment_intent);
  if (!paymentId || session.amount_total !== 1999 || session.currency !== 'usd') {
    throw new Error('Season pass payment does not match the configured USD price');
  }
  return paymentId;
}
export async function handleSeasonPassReversal(
  input: unknown,
  revokeReceipt: boolean,
  advance: (transition: PassTransition) => Promise<string | null>
): Promise<{ ownerId: string | null } | null> {
  const charge = input as PassCharge | null;
  // Stripe copies PaymentIntent metadata onto the created Charge. Read the
  // signed snapshot rather than adding a network dependency to legacy refunds.
  if (charge?.metadata?.type !== 'season_pass') return null;
  const transition = passRevocation(charge);
  if (revokeReceipt) {
    return { ownerId: await advance(transition) };
  }
  return { ownerId: null };
}
function passRevocation(charge: PassCharge): PassTransition {
  const paymentId = getStripeReferenceId(charge.payment_intent);
  const attempt = charge.metadata?.pass_attempt;
  if (!attempt || !paymentId) throw new Error('Season pass reversal is missing its reservation');
  return { p_attempt_id: attempt, p_state: 'revoked', p_payment_id: paymentId };
}
