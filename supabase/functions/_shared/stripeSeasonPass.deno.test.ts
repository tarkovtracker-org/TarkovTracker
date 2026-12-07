import { assertEquals } from 'jsr:@std/assert@1.0.19';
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
      stripeGet: <T>() =>
        Promise.resolve({
          status: 'succeeded',
          latest_charge: { paid: true, refunded },
        } as T),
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
    transitions.map((t) => [t.p_state, t.p_payment_id]),
    [
      ['paid', 'pi_synthetic'],
      ['revoked', 'pi_synthetic'],
    ]
  );
});

Deno.test('pass refunds never enter the donation or subscription flow', async () => {
  const transitions: PassTransition[] = [];
  const deps = {
    stripeGet: <T>() => Promise.resolve({ metadata: session.metadata } as T),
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
