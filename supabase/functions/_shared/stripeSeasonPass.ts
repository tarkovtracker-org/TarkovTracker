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
  customer?: unknown;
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
  advance: (transition: PassTransition) => Promise<void>;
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
  const paymentId = getStripeReferenceId(session.payment_intent);
  if (!paymentId || session.amount_total !== 1999 || session.currency !== 'usd') {
    throw new Error('Season pass payment does not match the configured USD price');
  }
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

export async function handleSeasonPassReversal(
  input: unknown,
  event: string,
  { stripeGet, advance }: PassDependencies
): Promise<boolean> {
  const charge = await resolveReversalCharge(input, event, stripeGet);
  if (charge?.customer && charge.metadata?.type !== 'season_pass') return false;
  const paymentId = getStripeReferenceId(charge?.payment_intent);
  if (!paymentId) return false;
  const intent = await stripeGet<{ metadata?: Metadata }>(
    `/payment_intents/${encodeURIComponent(paymentId)}`
  );
  if (!intent) throw new Error('Cannot classify Stripe reversal');
  if (intent.metadata?.type !== 'season_pass') return false;
  const attempt = intent.metadata.pass_attempt;
  if (!attempt) throw new Error('Season pass reversal is missing its reservation');
  if (event === 'charge.dispute.created' || isFullRefund(charge)) {
    await advance({ p_attempt_id: attempt, p_state: 'revoked', p_payment_id: paymentId });
  }
  return true;
}

async function resolveReversalCharge(input: unknown, event: string, stripeGet: StripeGet) {
  if (event === 'charge.refunded') return input as PassCharge | null;
  const chargeId = getStripeReferenceId((input as { charge?: unknown } | null)?.charge);
  if (!chargeId) return null;
  const charge = await stripeGet<PassCharge>(`/charges/${encodeURIComponent(chargeId)}`);
  if (!charge) throw new Error('Cannot retrieve disputed Stripe charge');
  return charge;
}
