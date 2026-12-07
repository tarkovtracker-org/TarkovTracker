import { assertEquals, assertRejects } from 'jsr:@std/assert@1.0.19';
import {
  handleSeasonPassCheckout,
  handleSeasonPassReversal,
  type PassTransition,
} from './stripeSeasonPass.ts';
const session = {
  id: 'cs_synthetic',
  mode: 'payment',
  amount_total: 1999,
  currency: 'usd',
  payment_intent: 'pi_synthetic',
  metadata: { type: 'season_pass', pass_attempt: 'synthetic-attempt' },
};
Deno.test('delayed checkout cannot grant before Stripe confirms payment', async () => {
  const transitions: PassTransition[] = [];
  const deps = {
    stripeGet: () => Promise.reject(new Error('Should not fetch an unpaid intent')),
    advance: (transition: PassTransition) => Promise.resolve(void transitions.push(transition)),
  };
  assertEquals(
    await handleSeasonPassCheckout(session, 'checkout.session.completed', 100, deps),
    true
  );
  assertEquals(
    transitions.map((t) => t.p_state),
    ['processing']
  );
});
Deno.test('verified success or an already refunded charge writes the correct state', async () => {
  const transitions: PassTransition[] = [];
  for (const refunded of [false, true]) {
    const deps = {
      stripeGet: <T>(path: string) => {
        assertEquals(path, '/payment_intents/pi_synthetic?expand[]=latest_charge');
        return Promise.resolve({
          status: 'succeeded',
          latest_charge: { paid: true, refunded },
        } as T);
      },
      advance: (transition: PassTransition) => Promise.resolve(void transitions.push(transition)),
    };
    await handleSeasonPassCheckout(
      { ...session, payment_status: 'paid' },
      'checkout.session.async_payment_succeeded',
      100,
      deps
    );
  }
  assertEquals(
    transitions,
    (['paid', 'revoked'] as const).map((state) => ({
      p_state: state,
      p_attempt_id: 'synthetic-attempt',
      p_session_id: 'cs_synthetic',
      p_payment_id: 'pi_synthetic',
      p_paid_at: '1970-01-01T00:01:40.000Z',
    }))
  );
});
Deno.test('pass refunds never enter the donation or subscription flow', async () => {
  const transitions: PassTransition[] = [];
  const deps = {
    stripeGet: () => Promise.reject(new Error('Refund uses the signed Charge, not an API read')),
    advance: (transition: PassTransition) => Promise.resolve(void transitions.push(transition)),
  };
  const event = 'charge.refunded';
  const charge = { payment_intent: session.payment_intent, metadata: session.metadata };
  assertEquals(await handleSeasonPassReversal({ ...charge, refunded: false }, event, deps), true);
  assertEquals(await handleSeasonPassReversal({ ...charge, refunded: true }, event, deps), true);
  assertEquals(
    transitions.map((t) => t.p_state),
    ['revoked']
  );
});
Deno.test('a paid session cannot grant while the Stripe intent is processing', async () => {
  await assertRejects(
    () =>
      handleSeasonPassCheckout({ ...session, payment_status: 'paid' }, 'checkout.session.completed', 100, {
        stripeGet: <T>() => Promise.resolve({ status: 'processing' } as T),
        advance: () => Promise.reject(new Error('Must not advance')),
      }),
    Error,
    'Season pass payment is not confirmed'
  );
});
Deno.test('dispute uses the linked Stripe charge and revokes the linked pass', async () => {
  const transitions: PassTransition[] = [];
  assertEquals(
    await handleSeasonPassReversal({ charge: 'ch_pass' }, 'charge.dispute.created', {
      stripeGet: <T>(path: string) => {
        assertEquals(path, '/charges/ch_pass');
        return Promise.resolve({
          payment_intent: session.payment_intent,
          metadata: session.metadata,
        } as T);
      },
      advance: (transition) => Promise.resolve(void transitions.push(transition)),
    }),
    true
  );
  assertEquals(transitions, [
    { p_attempt_id: 'synthetic-attempt', p_state: 'revoked', p_payment_id: 'pi_synthetic' },
  ]);
});
