// @vitest-environment node
import { readFileSync } from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import * as billing from './stripeBilling.ts';
import * as retention from './stripeRetention.ts';
import * as oneTime from './stripeOneTime.ts';
import * as tiers from './stripeTier.ts';
import * as seasonPass from './stripeSeasonPass.ts';
import * as deletionBilling from './account-deletion-billing.ts';
type Row = Record<string, unknown>;
const userId = '0bcd1234-1234-1234-1234-123456789abc';
const contributionAt = '2026-09-01T12:00:00.000Z';
const charge = {
  id: 'ch_new',
  status: 'succeeded',
  amount: 100,
  amount_refunded: 100,
  refunded: true,
  disputed: false,
  payment_intent: 'pi_new',
  created: Math.floor(new Date(contributionAt).getTime() / 1000),
};
const priorCharge = { ...charge, id: 'ch_prior', amount_refunded: 0, refunded: false };
const passCharge = {
  ...charge,
  id: 'ch_pass',
  payment_intent: 'pi_pass',
  metadata: { type: 'season_pass', pass_attempt: 'pass_attempt', user_id: userId },
};
const passRevocation = {
  p_attempt_id: 'pass_attempt',
  p_state: 'revoked',
  p_payment_id: 'pi_pass',
};
const source = readFileSync(new URL('../stripe-webhook/index.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(
  `${source}\nexport const dispatchForTest = (event: StripeEvent) => processingClient.run(fencedClient(event.id, 'test_claim'), () => dispatchEvent(event));`,
  {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }
).outputText;
function createHarness(
  initial: Row,
  resources: Record<string, unknown>,
  options: {
    discord?: boolean;
    grant?: (tier: string) => Promise<void>;
    remove?: () => Promise<void>;
    removeSupporter?: (id: string) => Promise<void>;
    entitlementError?: () => string | undefined;
    readError?: string;
    fulfillmentError?: string;
    refundError?: string;
    refundResult?: Row;
    entitlementResult?: Row;
    billingEntitlementResult?: Row;
    passOwner?: string | null;
    fulfillmentReplay?: boolean;
    writeResult?: Row;
  } = {}
) {
  let row: Row = { ...initial };
  const writes: Row[] = [];
  const fulfillmentCalls: Row[] = [];
  const refundCalls: Row[] = [];
  const passTransitions: Row[] = [];
  let passState = 'paid';
  const denials: Array<{ name: string; params: Row }> = [];
  const roles = new Set<string>();
  const roleGrants: Array<{ id: string; tier: string }> = [];
  const info = vi.fn();
  const from = (table: string) => {
    let values: Row | null = null;
    let filters: Array<[string, unknown]> = [];
    let action = 'read';
    const result = () => {
      if (table === 'discord_account_links' && options.discord) {
        const link: Row = { discord_user_id: 'discord_1', user_id: userId };
        const matches = filters.every(([key, value]) => link[key] === value);
        return { data: matches ? link : null, error: null };
      }
      if (
        !['supporters', 'supporter_entitlements', 'supporter_billing_entitlements'].includes(table)
      )
        return { data: null, error: null };
      if (options.readError) return { data: null, error: { message: options.readError } };
      const entitlementError = table === 'supporter_entitlements' && options.entitlementError?.();
      if (entitlementError) return { data: null, error: { message: entitlementError } };
      if (filters.some(([key, value]) => row[key] !== value)) return { data: null, error: null };
      if (values) {
        writes.push(values);
        row = {
          ...row,
          ...values,
          updated_at: `revision_${writes.length}`,
          ...options.writeResult,
        };
      }
      const projections: Record<string, Row | undefined> = {
        supporter_entitlements: options.entitlementResult,
        supporter_billing_entitlements: options.billingEntitlementResult,
      };
      return { data: { ...row, ...projections[table] }, error: null };
    };
    const builder = {
      select: () => builder,
      eq: (key: string, value: unknown) => {
        filters.push([key, value]);
        return builder;
      },
      update: (record: Row) => {
        values = record;
        action = 'update';
        return builder;
      },
      upsert: (record: Row) => {
        values = record;
        action = 'upsert';
        filters = [];
        return builder;
      },
      maybeSingle: () => Promise.resolve(result()),
      single: () => Promise.resolve(result()),
      then: (resolve: (value: unknown) => void) => {
        const value = result();
        resolve(action === 'update' ? { ...value, data: value.data ? [value.data] : [] } : value);
      },
    };
    return builder;
  };
  const fetch = vi.fn((url: string) => {
    const path = url.replace('https://api.stripe.com/v1', '');
    if (!(path in resources)) return Promise.resolve(new Response('unavailable', { status: 503 }));
    return Promise.resolve(new Response(JSON.stringify(resources[path]), { status: 200 }));
  });
  const exports: { dispatchForTest?: (event: unknown) => Promise<void> } = {};
  runInNewContext(compiled, {
    exports,
    require: (name: string) => {
      if (name === 'node:async_hooks') return { AsyncLocalStorage };
      if (name.startsWith('npm:')) {
        return {
          createClient: () => ({
            from,
            rpc: (name: string, params: Row) => {
              if (name === 'record_account_billing_subscription')
                return Promise.resolve({ data: null, error: null });
              if (name === 'advance_season_supporter_pass') {
                passTransitions.push(params);
                const matches =
                  params.p_attempt_id === 'pass_attempt' &&
                  params.p_state === 'revoked' &&
                  params.p_payment_id === passCharge.payment_intent &&
                  (!params.p_session_id || params.p_session_id === 'cs_pass');
                if (!matches) return Promise.resolve({ data: null, error: null });
                passState = 'revoked';
                return Promise.resolve({
                  data: options.passOwner === undefined ? userId : options.passOwner,
                  error: null,
                });
              }
              if (name === 'refund_one_time_supporter') {
                refundCalls.push(params);
                if (options.refundError)
                  return Promise.resolve({ data: null, error: { message: options.refundError } });
                row = { ...row, ...options.refundResult };
                return Promise.resolve({ data: row, error: null });
              }
              if (name === 'fulfill_one_time_supporter') {
                fulfillmentCalls.push(params);
                if (options.fulfillmentError)
                  return Promise.resolve({
                    data: null,
                    error: { message: options.fulfillmentError },
                  });
                if (options.fulfillmentReplay)
                  return Promise.resolve({ data: { ...row }, error: null });
                const record = params.p_record as Row;
                const live =
                  row.type === 'subscription' &&
                  ['active', 'past_due'].includes(String(row.status));
                row = {
                  ...row,
                  ...record,
                  has_ever_supported: true,
                  retention_history_verified: true,
                  status: live ? row.status : 'active',
                  type: live ? 'subscription' : 'one_time',
                  last_contribution_at: params.p_paid_at,
                  updated_at: `revision_${writes.length + 1}`,
                };
                writes.push({ ...row });
                return Promise.resolve({ data: { ...row }, error: null });
              }
              if (
                ['disqualify_supporter_customer', 'disqualify_supporter_account'].includes(name)
              ) {
                denials.push({ name, params });
                if (
                  row.user_id === params.p_user_id ||
                  row.stripe_customer_id === params.p_customer_id
                )
                  row = { ...row, supporter_disqualified_at: '2026-09-29T12:00:00Z' };
                return Promise.resolve({ error: null });
              }
              throw new Error(`Unexpected RPC ${name}`);
            },
            auth: {
              admin: {
                getUserById: () =>
                  Promise.resolve({ data: { user: { id: userId, identities: [] } }, error: null }),
              },
            },
          }),
        };
      }
      if (name.endsWith('stripeBilling.ts')) return billing;
      if (name.endsWith('stripeRetention.ts')) return retention;
      if (name.endsWith('stripeOneTime.ts')) return oneTime;
      if (name.endsWith('stripeTier.ts')) return tiers;
      if (name.endsWith('stripeSeasonPass.ts')) return seasonPass;
      if (name.endsWith('account-deletion-billing.ts')) return deletionBilling;
      if (name.endsWith('cors.ts')) return {};
      return {
        isDiscordNotInGuildError: (error: unknown) =>
          error instanceof Error && error.name === 'DiscordNotInGuildError',
        removeAllTierRoles: async () => {
          await options.remove?.();
          roles.delete('tier');
        },
        removeSupporterRole: async (id: string) => {
          await options.removeSupporter?.(id);
          roles.delete('supporter');
        },
        syncLinkedAccountRole: async () => {},
        syncRolesForSupporter: async (id: string, tier: string) => {
          await options.grant?.(tier);
          roleGrants.push({ id, tier });
          roles.add('supporter');
          if (tier !== 'supporter') roles.add('tier');
          else roles.delete('tier');
        },
      };
    },
    Deno: { env: { get: () => 'test' }, serve: () => {} },
    fetch,
    URLSearchParams,
    Response,
    console: { info, warn: () => {}, error: () => {} },
  });
  return {
    dispatch: (type: string, object: unknown, created = Math.floor(Date.now() / 1000)) =>
      exports.dispatchForTest!({ created, id: 'evt_1', type, data: { object } }),
    current: () => row,
    info,
    writes,
    fulfillmentCalls,
    refundCalls,
    passTransitions,
    passState: () => passState,
    denials,
    fetch,
    roles,
    roleGrants,
  };
}
const supporter = {
  user_id: userId,
  stripe_customer_id: 'cus_1',
  stripe_subscription_id: null,
  tier: 'supporter',
  type: 'one_time',
  status: 'expired',
  has_ever_supported: true,
  retention_history_verified: true,
  last_contribution_at: contributionAt,
  updated_at: 'revision_0',
};
const subscription = {
  id: 'sub_1',
  customer: 'cus_1',
  status: 'active',
  latest_invoice: 'in_new',
  metadata: { user_id: userId, tier: 'chad' },
};
function resourcesForPayments() {
  return {
    '/payment_intents/pi_new': { latest_charge: 'ch_new' },
    '/charges/ch_new': charge,
    '/charges?customer=cus_1&limit=100': { data: [charge, priorCharge], has_more: false },
    '/invoices/in_new': { id: 'in_new', amount_paid: 100, charge: 'ch_new', subscription: 'sub_1' },
    '/subscriptions/sub_1': subscription,
  };
}
const session = {
  id: 'cs_new',
  mode: 'payment',
  payment_status: 'paid',
  customer: 'cus_1',
  payment_intent: 'pi_new',
  client_reference_id: userId,
  metadata: { tier: 'chad' },
  created: 1789992000,
};
const invoice = { id: 'in_new', subscription: 'sub_1', amount_paid: 100 };
describe('payment-specific webhook fulfillment', () => {
  it.each(['checkout.session.completed', 'invoice.paid', 'customer.subscription.updated'])(
    'preserves old valid history without granting the refunded newer tier for %s',
    async (type) => {
      const harness = createHarness(supporter, resourcesForPayments());
      const object =
        type === 'checkout.session.completed'
          ? session
          : type === 'invoice.paid'
            ? invoice
            : subscription;
      await harness.dispatch(type, object);
      expect(harness.current()).toMatchObject({
        tier: 'supporter',
        status: 'expired',
        has_ever_supported: true,
        last_contribution_at: contributionAt,
      });
      expect(harness.writes).toHaveLength(1);
      expect(harness.roles.has('tier')).toBe(false);
    }
  );
  it('checks a subscription checkout own invoice even when other customer history is valid', async () => {
    const harness = createHarness(supporter, resourcesForPayments());
    await harness.dispatch('checkout.session.completed', {
      ...session,
      mode: 'subscription',
      subscription: 'sub_1',
      invoice: 'in_new',
    });
    expect(harness.current()).toMatchObject({
      tier: 'supporter',
      status: 'expired',
      has_ever_supported: true,
    });
    expect(harness.writes).toHaveLength(1);
  });
  it.each(['checkout.session.completed', 'invoice.paid'])(
    'leaves a newer active valid subscription intact for delayed reversed %s',
    async (type) => {
      const resources: Record<string, unknown> = resourcesForPayments();
      resources['/subscriptions/sub_live'] = {
        ...subscription,
        id: 'sub_live',
        latest_invoice: 'in_live',
      };
      resources['/invoices/in_live'] = { id: 'in_live', amount_paid: 100, charge: 'ch_prior' };
      resources['/charges/ch_prior'] = priorCharge;
      const harness = createHarness(
        {
          ...supporter,
          stripe_subscription_id: 'sub_live',
          type: 'subscription',
          status: 'active',
          tier: 'timmy',
        },
        resources
      );
      await harness.dispatch(type, type === 'invoice.paid' ? invoice : session);
      expect(harness.current()).toMatchObject({
        stripe_subscription_id: 'sub_live',
        tier: 'timmy',
        status: 'active',
        last_contribution_at: contributionAt,
      });
      expect(harness.writes).toHaveLength(0);
    }
  );
  it('does not revoke a newer paid renewal of the same subscription for a delayed reversed invoice', async () => {
    const resources: Record<string, unknown> = resourcesForPayments();
    resources['/subscriptions/sub_1'] = { ...subscription, latest_invoice: 'in_live' };
    resources['/invoices/in_live'] = { id: 'in_live', amount_paid: 100, charge: 'ch_prior' };
    resources['/charges/ch_prior'] = priorCharge;
    const harness = createHarness(
      {
        ...supporter,
        stripe_subscription_id: 'sub_1',
        type: 'subscription',
        status: 'active',
        tier: 'timmy',
      },
      resources
    );
    await harness.dispatch('invoice.paid', invoice);
    expect(harness.writes).toHaveLength(0);
    expect(harness.current().tier).toBe('timmy');
  });
  it.each(['checkout.session.completed', 'invoice.paid', 'customer.subscription.updated'])(
    'retries unknown payment evidence for %s without writes',
    async (type) => {
      const resources: Record<string, unknown> = resourcesForPayments();
      delete resources['/charges/ch_new'];
      const harness = createHarness(supporter, resources);
      const object =
        type === 'checkout.session.completed'
          ? session
          : type === 'invoice.paid'
            ? invoice
            : subscription;
      await expect(harness.dispatch(type, object)).rejects.toThrow('Unable to verify');
      expect(harness.writes).toHaveLength(0);
    }
  );
  it('grants a partially refunded new payment using its own PaymentIntent without a customer', async () => {
    const resources = resourcesForPayments();
    resources['/charges/ch_new'] = { ...charge, refunded: false, amount_refunded: 20 };
    const harness = createHarness({ ...supporter, stripe_customer_id: null }, resources);
    await harness.dispatch('checkout.session.completed', { ...session, customer: null });
    expect(harness.current()).toMatchObject({
      tier: 'chad',
      status: 'active',
      has_ever_supported: true,
    });
    expect(harness.fetch.mock.calls.some(([url]) => url.includes('/charges?'))).toBe(false);
  });
  it.each(['checkout.session.completed', 'checkout.session.async_payment_succeeded'])(
    'fulfills %s with stable payment identity and successful event date, not checkout creation',
    async (type) => {
      const resources = resourcesForPayments();
      resources['/charges/ch_new'] = { ...priorCharge, id: 'ch_new' };
      const harness = createHarness(supporter, resources);
      const paidAt = Date.parse('2026-10-07T01:00:00Z') / 1000;
      await harness.dispatch(type, { ...session, amount_total: 400 }, paidAt);
      expect(harness.fulfillmentCalls).toEqual([
        {
          p_payment_id: 'pi_new',
          p_paid_at: '2026-10-07T01:00:00.000Z',
          p_record: {
            user_id: userId,
            tier: 'chad',
            stripe_customer_id: 'cus_1',
            discord_user_id: null,
            amount_total: 400,
          },
        },
      ]);
    }
  );
  it('preserves the successful event date on a late delivery from before the cutoff', async () => {
    const resources = resourcesForPayments();
    resources['/charges/ch_new'] = { ...priorCharge, id: 'ch_new' };
    const harness = createHarness(supporter, resources);
    await harness.dispatch(
      'checkout.session.completed',
      { ...session, amount_total: 400 },
      Date.parse('2026-10-06T23:59:59Z') / 1000
    );
    expect(harness.fulfillmentCalls[0]?.p_paid_at).toBe('2026-10-06T23:59:59.000Z');
  });
  it('does not write when the existing supporter lookup fails', async () => {
    const harness = createHarness(supporter, resourcesForPayments(), { readError: 'offline' });
    await expect(harness.dispatch('checkout.session.completed', session)).rejects.toThrow(
      'Lookup by user_id failed'
    );
    expect(harness.writes).toEqual([]);
    expect(harness.fulfillmentCalls).toEqual([]);
  });
  it.each(['active', 'expired'])(
    'keeps only the base Discord role on an expired %s receipt replay',
    async (status) => {
      const harness = createHarness(
        {
          ...supporter,
          status,
          tier: 'chad',
          expires_at: '2026-10-07T00:00:00Z',
          discord_user_id: 'discord_1',
        },
        {
          ...resourcesForPayments(),
          '/charges/ch_new': { ...charge, amount_refunded: 0, refunded: false },
        },
        { discord: true, fulfillmentReplay: true }
      );
      harness.roles.add('tier');
      await harness.dispatch('checkout.session.completed', session);
      expect(harness.writes).toHaveLength(0);
      expect(harness.roles).toEqual(new Set(['supporter']));
    }
  );
  it('removes the paid tier when access expires while Discord applies a replay grant', async () => {
    const harness = createHarness(
      {
        ...supporter,
        status: 'active',
        tier: 'chad',
        expires_at: new Date(Date.now() + 60000).toISOString(),
        discord_user_id: 'discord_1',
      },
      {
        ...resourcesForPayments(),
        '/charges/ch_new': { ...charge, amount_refunded: 0, refunded: false },
      },
      {
        discord: true,
        fulfillmentReplay: true,
        grant: () => {
          harness.current().expires_at = '2026-10-07T00:00:00Z';
          return Promise.resolve();
        },
      }
    );
    await harness.dispatch('checkout.session.completed', session);
    expect(harness.roles).toEqual(new Set(['supporter']));
  });
  it('propagates failed atomic fulfillment for retry without a fallback upsert', async () => {
    const resources = resourcesForPayments();
    resources['/charges/ch_new'] = { ...priorCharge, id: 'ch_new' };
    const harness = createHarness(supporter, resources, {
      fulfillmentError: 'database unavailable',
    });
    await expect(
      harness.dispatch('checkout.session.completed', { ...session, amount_total: 400 })
    ).rejects.toThrow('One-time fulfillment failed');
    expect(harness.writes).toEqual([]);
  });
});
describe('webhook Discord chargeback fencing', () => {
  it.each([null, 'cus_pass', 'cus_1'])(
    'revokes a disputed pass and disqualifies its account with Stripe customer %s',
    async (customer) => {
      const harness = createHarness(
        { ...supporter, one_time_tier: 'scav' },
        { '/charges/ch_pass': { ...passCharge, customer } },
        { discord: true }
      );
      harness.roles.add('supporter');
      harness.roles.add('tier');
      await harness.dispatch('charge.dispute.created', { charge: 'ch_pass', customer });
      expect(harness.passTransitions).toEqual([passRevocation]);
      expect(harness.denials).toContainEqual({
        name: customer ? 'disqualify_supporter_customer' : 'disqualify_supporter_account',
        params: customer
          ? { p_user_id: userId, p_customer_id: customer }
          : { p_user_id: userId, p_charge_id: 'ch_pass' },
      });
      expect(harness.current()).toMatchObject({
        has_ever_supported: false,
        one_time_tier: null,
        supporter_disqualified_at: expect.any(String),
      });
      expect(harness.roles.size).toBe(0);
    }
  );
  it('retries pass-only chargeback cleanup after Discord fails, including an already revoked pass', async () => {
    const remove = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('Discord unavailable'));
    const harness = createHarness(
      {},
      {
        '/charges/ch_pass': {
          ...passCharge,
          metadata: { type: 'season_pass', pass_attempt: 'pass_attempt' },
        },
      },
      { discord: true, remove }
    );
    harness.roles.add('supporter');
    harness.roles.add('tier');
    const dispute = { charge: 'ch_pass' };
    await expect(harness.dispatch('charge.dispute.created', dispute)).rejects.toThrow(
      'Discord unavailable'
    );
    expect(harness.passTransitions).toEqual([passRevocation]);
    expect(harness.passState()).toBe('revoked');
    expect(harness.denials[0]).toEqual({
      name: 'disqualify_supporter_account',
      params: { p_charge_id: 'ch_pass', p_user_id: userId },
    });
    await harness.dispatch('charge.dispute.created', dispute);
    expect(harness.passTransitions).toEqual([passRevocation, passRevocation]);
    expect(harness.passState()).toBe('revoked');
    expect(harness.denials).toEqual([harness.denials[0], harness.denials[0]]);
    expect(harness.roles.size).toBe(0);
  });
  it('persists the receipt and attributed account denial before the matched customer role cleanup', async () => {
    const remove = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('Discord unavailable'));
    const harness = createHarness(
      { ...supporter, one_time_tier: 'scav' },
      { '/charges/ch_pass': { ...passCharge, customer: 'cus_1' } },
      { discord: true, remove }
    );
    const dispute = { charge: 'ch_pass', customer: 'cus_1' };
    await expect(harness.dispatch('charge.dispute.created', dispute)).rejects.toThrow(
      'Discord unavailable'
    );
    expect(harness.passState()).toBe('revoked');
    expect(harness.denials).toContainEqual({
      name: 'disqualify_supporter_customer',
      params: { p_customer_id: 'cus_1', p_user_id: userId },
    });
    expect(harness.current()).toMatchObject({ has_ever_supported: false, one_time_tier: null });
    await harness.dispatch('charge.dispute.created', dispute);
    expect(harness.passTransitions).toEqual([passRevocation, passRevocation]);
    expect(harness.passState()).toBe('revoked');
  });
  it('leaves billing and the pass intact when a full pass refund references a different payment', async () => {
    const harness = createHarness(supporter, {});
    await harness.dispatch('charge.refunded', {
      ...passCharge,
      payment_intent: 'pi_unrelated',
      customer: 'cus_1',
    });
    expect(harness.passTransitions).toEqual([{ ...passRevocation, p_payment_id: 'pi_unrelated' }]);
    expect(harness.passState()).toBe('paid');
    expect(harness.denials).toEqual([]);
    expect(harness.writes).toEqual([]);
  });
  it('uses charge attribution when a disputed pass attempt no longer transitions', async () => {
    const harness = createHarness(
      supporter,
      { '/charges/ch_pass': passCharge },
      { passOwner: null }
    );
    await harness.dispatch('charge.dispute.created', { charge: 'ch_pass' });
    expect(harness.passTransitions).toEqual([passRevocation]);
    expect(harness.denials).toEqual([
      {
        name: 'disqualify_supporter_account',
        params: { p_charge_id: 'ch_pass', p_user_id: userId },
      },
    ]);
    expect(harness.current().has_ever_supported).toBe(false);
  });
  it.each(['checkout.session.completed', 'customer.subscription.updated'])(
    'finishes without roles when chargeback completes during %s role grant',
    async (type) => {
      let startGrant!: () => void;
      let resumeGrant!: () => void;
      const started = new Promise<void>((resolve) => {
        startGrant = resolve;
      });
      const resume = new Promise<void>((resolve) => {
        resumeGrant = resolve;
      });
      const resources: Record<string, unknown> = resourcesForPayments();
      resources['/charges/ch_new'] = {
        ...priorCharge,
        id: 'ch_new',
        customer: 'cus_1',
        metadata: { user_id: userId },
      };
      const harness = createHarness(supporter, resources, {
        discord: true,
        grant: async () => {
          startGrant();
          await resume;
        },
      });
      const pending = harness.dispatch(
        type,
        type === 'checkout.session.completed' ? session : subscription
      );
      await started;
      await harness.dispatch('charge.dispute.created', { charge: 'ch_new', customer: 'cus_1' });
      expect(harness.roles.size).toBe(0);
      resumeGrant();
      await pending;
      expect(harness.roles.size).toBe(0);
      expect(harness.current().has_ever_supported).toBe(false);
    }
  );
  it('retries a chargeback after Discord removal fails', async () => {
    const resources: Record<string, unknown> = resourcesForPayments();
    resources['/charges/ch_new'] = { ...charge, customer: 'cus_1', metadata: { user_id: userId } };
    const harness = createHarness(supporter, resources, {
      discord: true,
      remove: () => Promise.reject(new Error('Discord unavailable')),
    });
    await expect(
      harness.dispatch('charge.dispute.created', { charge: 'ch_new', customer: 'cus_1' })
    ).rejects.toThrow('Discord unavailable');
    expect(harness.current().has_ever_supported).toBe(false);
  });
  it('acknowledges a chargeback for an absent Discord guild member', async () => {
    const resources: Record<string, unknown> = resourcesForPayments();
    resources['/charges/ch_new'] = { ...charge, customer: 'cus_1', metadata: { user_id: userId } };
    const harness = createHarness(supporter, resources, {
      discord: true,
      remove: () => {
        const error = new Error('not in guild');
        error.name = 'DiscordNotInGuildError';
        return Promise.reject(error);
      },
    });
    await expect(
      harness.dispatch('charge.dispute.created', { charge: 'ch_new', customer: 'cus_1' })
    ).resolves.toBeUndefined();
    expect(harness.current().has_ever_supported).toBe(false);
  });
});
describe('independent one-time credit after subscription end', () => {
  it.each(['customer.subscription.deleted', 'customer.subscription.updated'])(
    'syncs the database-restored entitlement after %s',
    async (type) => {
      const expiry = new Date(Date.now() + 86400000).toISOString();
      const resources = {
        ...resourcesForPayments(),
        '/subscriptions/sub_1': { ...subscription, status: 'canceled' },
      };
      const harness = createHarness(
        {
          ...supporter,
          type: 'subscription',
          status: 'active',
          tier: 'chad',
          stripe_subscription_id: 'sub_1',
          discord_user_id: 'discord_1',
          one_time_tier: 'scav',
          one_time_expires_at: null,
          one_time_remaining: '1 day',
        },
        resources,
        {
          discord: true,
          writeResult: {
            type: 'one_time',
            status: 'active',
            tier: 'scav',
            expires_at: expiry,
            stripe_subscription_id: null,
          },
        }
      );
      harness.roles.add('supporter');
      await harness.dispatch(type, subscription);
      expect(harness.roles).toEqual(new Set(['supporter', 'tier']));
      expect(harness.current()).toMatchObject({
        type: 'one_time',
        status: 'active',
        tier: 'scav',
        expires_at: expiry,
      });
    }
  );
});
describe('subscription grace contribution fence', () => {
  it.each(['customer.subscription.updated', 'invoice.payment_failed'])(
    'keeps the sole fully refunded supporter cancelled without roles after %s',
    async (type) => {
      const resources: Record<string, unknown> = resourcesForPayments();
      resources['/charges?customer=cus_1&limit=100'] = { data: [charge], has_more: false };
      const harness = createHarness(
        {
          ...supporter,
          type: 'subscription',
          status: 'active',
          tier: 'chad',
          stripe_subscription_id: 'sub_1',
        },
        resources,
        { discord: true }
      );
      harness.roles.add('supporter');
      harness.roles.add('tier');
      await harness.dispatch('charge.refunded', {
        ...charge,
        customer: 'cus_1',
        invoice: 'in_new',
      });
      expect(harness.current()).toMatchObject({
        status: 'cancelled',
        has_ever_supported: false,
        retention_history_verified: true,
      });
      expect(harness.roles.size).toBe(0);
      resources['/subscriptions/sub_1'] = {
        ...subscription,
        status: 'past_due',
        latest_invoice: 'in_failed',
      };
      await harness.dispatch(
        type,
        type === 'invoice.payment_failed'
          ? { id: 'in_failed', subscription: 'sub_1', amount_paid: 0 }
          : subscription
      );
      expect(harness.current()).toMatchObject({
        status: 'cancelled',
        tier: 'supporter',
        has_ever_supported: false,
        stripe_subscription_id: 'sub_1',
      });
      expect(harness.roles.size).toBe(0);
      expect(new Date(String(harness.current().expires_at)).getTime()).toBeLessThanOrEqual(
        Date.now()
      );
    }
  );
  it.each(['customer.subscription.updated', 'invoice.payment_failed'])(
    'preserves previously paid subscription grace after %s even with an unpaid latest invoice',
    async (type) => {
      const resources: Record<string, unknown> = resourcesForPayments();
      resources['/subscriptions/sub_1'] = {
        ...subscription,
        status: 'past_due',
        latest_invoice: 'in_failed',
      };
      const harness = createHarness(
        {
          ...supporter,
          type: 'subscription',
          status: 'active',
          tier: 'timmy',
          stripe_subscription_id: 'sub_1',
        },
        resources,
        { discord: true }
      );
      await harness.dispatch(
        type,
        type === 'invoice.payment_failed'
          ? { id: 'in_failed', subscription: 'sub_1', amount_paid: 0 }
          : subscription
      );
      expect(harness.current()).toMatchObject({
        status: 'past_due',
        tier: 'timmy',
        has_ever_supported: true,
        stripe_subscription_id: 'sub_1',
      });
      expect(new Date(String(harness.current().expires_at)).getTime()).toBeGreaterThan(Date.now());
      expect(harness.roles.has('tier')).toBe(true);
      expect(harness.roles.has('supporter')).toBe(true);
      expect(harness.fetch.mock.calls.some(([url]) => url.includes('/invoices/in_failed'))).toBe(
        false
      );
    }
  );
  it('holds revoked grace without a subscription-specific paid event', async () => {
    const resources: Record<string, unknown> = resourcesForPayments();
    resources['/subscriptions/sub_1'] = {
      ...subscription,
      status: 'past_due',
      latest_invoice: 'in_failed',
    };
    delete resources['/charges?customer=cus_1&limit=100'];
    const harness = createHarness(
      { ...supporter, status: 'cancelled', has_ever_supported: false },
      resources,
      { discord: true }
    );
    await harness.dispatch('customer.subscription.updated', subscription);
    expect(harness.writes).toHaveLength(0);
    expect(harness.roles.size).toBe(0);
  });
  it('holds grace when a previously paid subscription episode is missing', async () => {
    const resources: Record<string, unknown> = resourcesForPayments();
    resources['/subscriptions/sub_1'] = {
      ...subscription,
      status: 'past_due',
      latest_invoice: 'in_failed',
    };
    resources['/charges?customer=cus_1&limit=100'] = { data: [], has_more: false };
    const harness = createHarness({ ...supporter, has_ever_supported: undefined }, resources, {
      discord: true,
    });
    await harness.dispatch('customer.subscription.updated', subscription);
    expect(harness.current()).toMatchObject({ status: 'expired', has_ever_supported: undefined });
    expect(harness.writes).toHaveLength(0);
    expect(harness.roles.size).toBe(0);
  });
});
describe('webhook Discord full-refund fencing', () => {
  const linkedSubscription = {
    ...supporter,
    tier: 'chad',
    type: 'subscription',
    status: 'active',
    stripe_subscription_id: 'sub_1',
  };
  const refundResources = {
    '/invoices/in_new': { subscription: 'sub_1' },
    '/charges?customer=cus_1&limit=100': { data: [charge], has_more: false },
  };
  const refundedInvoice = { ...charge, customer: 'cus_1', invoice: 'in_new' };
  const effectivePass = {
    type: 'one_time',
    status: 'active',
    tier: 'timmy',
    expires_at: '2100-01-01T00:00:00Z',
    has_ever_supported: true,
  };
  it('retries a final refund that dropped paid roles but failed to remove the base role', async () => {
    const removeSupporter = vi
      .fn<(id: string) => Promise<void>>()
      .mockRejectedValueOnce(new Error('Discord unavailable'));
    const harness = createHarness(linkedSubscription, refundResources, {
      discord: true,
      removeSupporter,
    });
    harness.roles.add('tier');
    harness.roles.add('supporter');
    await expect(harness.dispatch('charge.refunded', refundedInvoice)).rejects.toThrow(
      'Discord unavailable'
    );
    expect(harness.roles).toEqual(new Set(['supporter']));
    await harness.dispatch('charge.refunded', refundedInvoice);
    expect(harness.roles.size).toBe(0);
  });
  it('removes roles from a persisted Discord account without granting paid pass roles to it', async () => {
    const removeSupporter = vi.fn<(id: string) => Promise<void>>();
    const harness = createHarness(
      { ...linkedSubscription, discord_user_id: 'old_discord' },
      refundResources,
      {
        discord: false,
        entitlementResult: effectivePass,
        removeSupporter,
      }
    );
    harness.roles.add('tier');
    harness.roles.add('supporter');
    await harness.dispatch('charge.refunded', refundedInvoice);
    expect(harness.roleGrants).toEqual([]);
    expect(removeSupporter).toHaveBeenCalledWith('old_discord');
    expect(harness.roles.size).toBe(0);
  });
  it('replaces a late Timmy grant with the latest Scav tier once the pass is refunded', async () => {
    const projection = { ...effectivePass };
    const resources = {
      ...resourcesForPayments(),
      '/charges/ch_new': { ...priorCharge, id: 'ch_new' },
    };
    const harness = createHarness(linkedSubscription, resources, {
      discord: true,
      entitlementResult: projection,
      grant: (tier) => {
        if (tier === 'timmy') projection.tier = 'scav';
        return Promise.resolve();
      },
    });
    await harness.dispatch('customer.subscription.updated', subscription);
    expect(harness.roleGrants).toEqual([
      { id: 'discord_1', tier: 'timmy' },
      { id: 'discord_1', tier: 'scav' },
    ]);
  });
  const failedSubscription = {
    ...session,
    mode: 'subscription',
    subscription: 'sub_1',
    payment_status: 'unpaid',
  };
  it.each([
    [null, 'no subscription'],
    ['sub_unrelated', 'subscription mismatch'],
  ])('logs why a delayed failure was ignored for subscription %s', async (subscription, reason) => {
    const harness = createHarness(linkedSubscription, {});
    await harness.dispatch('checkout.session.async_payment_failed', {
      ...failedSubscription,
      subscription,
    });
    expect(harness.info).toHaveBeenCalledExactlyOnceWith(
      '[stripe-webhook] Ignored checkout.session.async_payment_failed',
      { reason }
    );
    expect(harness.writes).toEqual([]);
  });
  it('retries a correlated delayed failure after expiration without rewriting billing', async () => {
    const unavailableOnce = vi
      .fn<() => string | undefined>()
      .mockReturnValueOnce('database unavailable');
    const harness = createHarness(
      linkedSubscription,
      {},
      {
        discord: true,
        entitlementError: unavailableOnce,
        entitlementResult: effectivePass,
      }
    );
    await expect(
      harness.dispatch('checkout.session.async_payment_failed', failedSubscription)
    ).rejects.toThrow('database unavailable');
    expect(harness.current().status).toBe('expired');
    const writes = harness.writes.length;
    await harness.dispatch('checkout.session.async_payment_failed', failedSubscription);
    expect(harness.writes).toHaveLength(writes);
    expect(harness.roleGrants).toEqual([{ id: 'discord_1', tier: 'timmy' }]);
  });
  it('does not expire a newer contribution on redelivery of an old delayed failure', async () => {
    const unavailableOnce = vi
      .fn<() => string | undefined>()
      .mockReturnValueOnce('database unavailable');
    const harness = createHarness(
      linkedSubscription,
      {},
      {
        discord: true,
        entitlementError: unavailableOnce,
        entitlementResult: effectivePass,
      }
    );
    await expect(
      harness.dispatch('checkout.session.async_payment_failed', failedSubscription)
    ).rejects.toThrow('database unavailable');
    const writes = harness.writes.length;
    Object.assign(harness.current(), {
      status: 'active',
      last_contribution_at: new Date((session.created + 60) * 1000).toISOString(),
    });
    await harness.dispatch('checkout.session.async_payment_failed', failedSubscription);
    expect(harness.writes).toHaveLength(writes);
    expect(harness.current().status).toBe('active');
  });
  it('retries Discord after a subscription deletion has cleared the current subscription ID', async () => {
    const unavailableOnce = vi
      .fn<() => string | undefined>()
      .mockReturnValueOnce('database unavailable');
    const harness = createHarness(
      linkedSubscription,
      {
        '/subscriptions/sub_1': { ...subscription, status: 'canceled' },
      },
      {
        discord: true,
        entitlementError: unavailableOnce,
        entitlementResult: effectivePass,
      }
    );
    await expect(harness.dispatch('customer.subscription.deleted', subscription)).rejects.toThrow(
      'database unavailable'
    );
    expect(harness.current()).toMatchObject({ status: 'expired', stripe_subscription_id: null });
    const writes = harness.writes.length;
    await harness.dispatch('customer.subscription.deleted', subscription);
    expect(harness.writes).toHaveLength(writes);
    expect(harness.roleGrants).toEqual([{ id: 'discord_1', tier: 'timmy' }]);
  });
  it.each([false, true])(
    'keeps pass refunds separate from billing, including full refund=%s',
    async (refunded) => {
      const harness = createHarness(supporter, {});
      await harness.dispatch('charge.refunded', {
        ...passCharge,
        refunded,
        amount_refunded: refunded ? 100 : 10,
        customer: 'cus_1',
      });
      expect(harness.passTransitions).toEqual(refunded ? [passRevocation] : []);
      expect(harness.denials).toEqual([]);
      expect(harness.refundCalls).toEqual([]);
      expect(harness.writes).toEqual([]);
      expect(harness.fetch).not.toHaveBeenCalled();
    }
  );
  it('keeps a paid pass on Discord after refunding the only subscription payment without banked credit', async () => {
    const grant = vi.fn<(tier: string) => Promise<void>>();
    const harness = createHarness(
      {
        ...supporter,
        tier: 'chad',
        type: 'subscription',
        status: 'active',
        stripe_subscription_id: 'sub_1',
      },
      {
        '/invoices/in_new': { subscription: 'sub_1' },
        '/charges?customer=cus_1&limit=100': { data: [charge], has_more: false },
      },
      {
        discord: true,
        grant,
        entitlementResult: {
          type: 'one_time',
          status: 'active',
          tier: 'timmy',
          expires_at: '2100-01-01T00:00:00Z',
          has_ever_supported: true,
        },
      }
    );
    await harness.dispatch('charge.refunded', { ...charge, customer: 'cus_1', invoice: 'in_new' });
    expect(harness.current()).toMatchObject({
      status: 'cancelled',
      tier: 'supporter',
      has_ever_supported: false,
    });
    expect(grant).toHaveBeenCalledWith('timmy');
    expect(harness.roles).toEqual(new Set(['supporter', 'tier']));
  });
  it('preserves prior paid credit when a later one-time checkout for the same customer fails', async () => {
    const earlier = {
      ...supporter,
      tier: 'chad',
      type: 'one_time',
      status: 'active',
      one_time_tier: 'chad',
      expires_at: '2100-01-01T00:00:00Z',
    };
    const harness = createHarness(earlier, {}, { discord: true });
    const failed = { ...session, payment_status: 'unpaid' };
    expect(Date.parse(earlier.last_contribution_at)).toBeLessThan(failed.created * 1000);
    await harness.dispatch('checkout.session.async_payment_failed', failed);
    await harness.dispatch('checkout.session.async_payment_failed', failed);
    expect(harness.current()).toMatchObject(earlier);
    expect(harness.writes).toEqual([]);
    expect(harness.roleGrants).toEqual([]);
  });
  it.each(['checkout.session.completed', 'customer.subscription.updated'])(
    'finishes without roles when a sole refund completes during %s role grant',
    async (type) => {
      let startGrant!: () => void;
      let resumeGrant!: () => void;
      const started = new Promise<void>((resolve) => {
        startGrant = resolve;
      });
      const resume = new Promise<void>((resolve) => {
        resumeGrant = resolve;
      });
      const resources: Record<string, unknown> = resourcesForPayments();
      resources['/charges/ch_new'] = { ...priorCharge, id: 'ch_new' };
      const harness = createHarness(supporter, resources, {
        discord: true,
        grant: async () => {
          startGrant();
          await resume;
        },
      });
      const pending = harness.dispatch(
        type,
        type === 'checkout.session.completed' ? session : subscription
      );
      await started;
      resources['/charges/ch_new'] = charge;
      resources['/charges?customer=cus_1&limit=100'] = { data: [charge], has_more: false };
      await harness.dispatch('charge.refunded', {
        ...charge,
        customer: 'cus_1',
        invoice: 'in_new',
      });
      expect(harness.roles.size).toBe(0);
      resumeGrant();
      await pending;
      expect(harness.roles.size).toBe(0);
      expect(harness.current()).toMatchObject({ status: 'cancelled', has_ever_supported: false });
    }
  );
});
describe('stored subscription grace preservation', () => {
  it.each(['checkout.session.completed', 'invoice.paid'])(
    'leaves bounded paid grace untouched after delayed refunded %s with an unpaid latest invoice',
    async (type) => {
      const resources: Record<string, unknown> = resourcesForPayments();
      resources['/subscriptions/sub_1'] = {
        ...subscription,
        status: 'past_due',
        latest_invoice: 'in_failed',
      };
      resources['/invoices/in_failed'] = { id: 'in_failed', amount_paid: 0 };
      const expiresAt = new Date(Date.now() + 2 * 86400000).toISOString();
      const harness = createHarness(
        {
          ...supporter,
          type: 'subscription',
          status: 'past_due',
          tier: 'timmy',
          stripe_subscription_id: 'sub_1',
          expires_at: expiresAt,
        },
        resources,
        { discord: true }
      );
      harness.roles.add('tier');
      harness.roles.add('supporter');
      await harness.dispatch(type, type === 'invoice.paid' ? invoice : session);
      expect(harness.current()).toMatchObject({
        status: 'past_due',
        tier: 'timmy',
        stripe_subscription_id: 'sub_1',
        expires_at: expiresAt,
        has_ever_supported: true,
        last_contribution_at: contributionAt,
      });
      expect(harness.writes).toHaveLength(0);
      expect([...harness.roles].sort()).toEqual(['supporter', 'tier']);
      expect(harness.fetch.mock.calls.some(([url]) => url.includes('/invoices/in_failed'))).toBe(
        false
      );
    }
  );
  it.each(['customer.subscription.updated', 'invoice.payment_failed'])(
    'does not grant new unpaid subscription grace from prior one-time support for %s',
    async (type) => {
      const resources: Record<string, unknown> = resourcesForPayments();
      resources['/subscriptions/sub_1'] = {
        ...subscription,
        status: 'past_due',
        latest_invoice: 'in_failed',
      };
      const harness = createHarness(supporter, resources, { discord: true });
      harness.roles.add('supporter');
      await harness.dispatch(
        type,
        type === 'invoice.payment_failed'
          ? { id: 'in_failed', subscription: 'sub_1' }
          : subscription
      );
      expect(harness.current()).toMatchObject({
        status: 'expired',
        type: 'one_time',
        tier: 'supporter',
        stripe_subscription_id: null,
        has_ever_supported: true,
        last_contribution_at: contributionAt,
      });
      expect(harness.writes).toHaveLength(0);
      expect([...harness.roles]).toEqual(['supporter']);
    }
  );
  it('keeps an expired same-episode grace deadline instead of issuing another window', async () => {
    const resources: Record<string, unknown> = resourcesForPayments();
    resources['/subscriptions/sub_1'] = {
      ...subscription,
      status: 'past_due',
      latest_invoice: 'in_failed',
    };
    const expiresAt = new Date(Date.now() - 86400000).toISOString();
    const harness = createHarness(
      {
        ...supporter,
        type: 'subscription',
        status: 'expired',
        tier: 'supporter',
        stripe_subscription_id: 'sub_1',
        expires_at: expiresAt,
      },
      resources,
      { discord: true }
    );
    await harness.dispatch('customer.subscription.updated', subscription);
    expect(harness.current()).toMatchObject({
      status: 'past_due',
      type: 'subscription',
      stripe_subscription_id: 'sub_1',
      tier: 'supporter',
      expires_at: expiresAt,
    });
    expect(harness.roles.has('tier')).toBe(false);
  });
  it.each([null, 'invalid', '2099-01-01T00:00:00Z'])(
    'holds expired episodes without a bounded existing deadline (%s)',
    async (expires_at) => {
      const resources: Record<string, unknown> = resourcesForPayments();
      resources['/subscriptions/sub_1'] = {
        ...subscription,
        status: 'past_due',
        latest_invoice: 'in_failed',
      };
      const harness = createHarness(
        {
          ...supporter,
          type: 'subscription',
          status: 'expired',
          stripe_subscription_id: 'sub_1',
          expires_at,
        },
        resources,
        { discord: true }
      );
      await harness.dispatch('customer.subscription.updated', subscription);
      expect(harness.writes).toHaveLength(0);
      expect(harness.roles.size).toBe(0);
    }
  );
});
describe('rejected guest checkout retained history', () => {
  it.each([true, false])(
    'preserves existing support history %s without granting a refunded guest payment',
    async (has_ever_supported) => {
      const harness = createHarness(
        {
          ...supporter,
          stripe_customer_id: null,
          has_ever_supported,
          retention_history_verified: false,
          status: 'active',
          tier: 'chad',
        },
        resourcesForPayments(),
        { discord: true }
      );
      harness.roles.add('tier');
      if (has_ever_supported) harness.roles.add('supporter');
      await harness.dispatch('checkout.session.completed', { ...session, customer: null });
      expect(harness.current()).toMatchObject({
        status: has_ever_supported ? 'expired' : 'cancelled',
        tier: 'supporter',
        has_ever_supported,
        retention_history_verified: false,
        last_contribution_at: contributionAt,
      });
      expect(harness.roles.has('tier')).toBe(false);
      expect(harness.roles.has('supporter')).toBe(has_ever_supported);
      expect(harness.fetch.mock.calls.some(([url]) => url.includes('/charges?'))).toBe(false);
    }
  );
  it('holds missing guest history instead of inventing revoked or verified evidence', async () => {
    const harness = createHarness(
      {
        ...supporter,
        stripe_customer_id: null,
        has_ever_supported: undefined,
        retention_history_verified: false,
      },
      resourcesForPayments()
    );
    await expect(
      harness.dispatch('checkout.session.completed', { ...session, customer: null })
    ).rejects.toThrow('Unable to verify preserved');
    expect(harness.writes).toHaveLength(0);
  });
  it('still removes all support for a disqualified guest regardless of retained history', async () => {
    const harness = createHarness(
      {
        ...supporter,
        stripe_customer_id: null,
        supporter_disqualified_at: '2026-09-29T12:00:00Z',
      },
      resourcesForPayments(),
      { discord: true }
    );
    harness.roles.add('supporter');
    harness.roles.add('tier');
    await harness.dispatch('checkout.session.completed', { ...session, customer: null });
    expect(harness.current()).toMatchObject({ status: 'cancelled', has_ever_supported: false });
    expect(harness.roles.size).toBe(0);
  });
});
describe('one-time refunds during a subscription', () => {
  const subscribed = {
    ...supporter,
    type: 'subscription',
    status: 'active',
    tier: 'chad',
    stripe_subscription_id: 'sub_1',
    one_time_tier: 'scav',
    one_time_remaining: '60 days',
  };
  it('routes the payment refund to the bank RPC while preserving subscription access', async () => {
    const harness = createHarness(subscribed, {}, { discord: true });
    await harness.dispatch('charge.refunded', { ...charge, customer: 'cus_1', invoice: null });
    expect(harness.refundCalls).toEqual([
      { p_payment_id: 'pi_new', p_user_id: userId, p_paid_at: contributionAt, p_amount: 100 },
    ]);
    expect(harness.current()).toMatchObject({
      type: 'subscription',
      status: 'active',
      tier: 'chad',
      stripe_subscription_id: 'sub_1',
      one_time_tier: 'scav',
      one_time_remaining: '60 days',
    });
    expect(
      harness.writes.every((write) => !('status' in write) && !('one_time_remaining' in write))
    ).toBe(true);
    expect(harness.roles).toEqual(new Set(['supporter', 'tier']));
  });
  it.each([0, 1])(
    'preserves paid bank and Discord roles when the current invoice is refunded with %s other Stripe contributions',
    async (count) => {
      const harness = createHarness(
        subscribed,
        {
          '/invoices/in_new': { subscription: 'sub_1' },
          '/charges?customer=cus_1&limit=100': {
            data: count ? [priorCharge] : [charge],
            has_more: false,
          },
        },
        {
          discord: true,
          writeResult: {
            type: 'one_time',
            status: 'active',
            tier: 'scav',
            expires_at: '2100-01-01T00:00:00Z',
            one_time_expires_at: '2100-01-01T00:00:00Z',
            one_time_remaining: null,
          },
        }
      );
      await harness.dispatch('charge.refunded', {
        ...charge,
        customer: 'cus_1',
        invoice: 'in_new',
      });
      expect(harness.writes[0]).toMatchObject({ has_ever_supported: true });
      expect(harness.writes[0]).not.toHaveProperty('one_time_tier');
      expect(harness.writes[0]).not.toHaveProperty('one_time_remaining');
      expect(harness.current()).toMatchObject({ one_time_tier: 'scav', has_ever_supported: true });
      expect(harness.roles).toEqual(new Set(['supporter', 'tier']));
    }
  );
  it('preserves running credit when a different subscription checkout is rejected', async () => {
    const running = {
      ...subscribed,
      type: 'one_time',
      stripe_subscription_id: null,
      one_time_remaining: null,
      tier: 'scav',
      expires_at: '2100-01-01T00:00:00Z',
      one_time_expires_at: '2100-01-01T00:00:00Z',
    };
    const harness = createHarness(running, resourcesForPayments(), { discord: true });
    await harness.dispatch('checkout.session.completed', {
      ...session,
      mode: 'subscription',
      subscription: 'sub_1',
      invoice: 'in_new',
    });
    expect(harness.current()).toMatchObject({ ...running, updated_at: expect.any(String) });
    expect(harness.current().has_ever_supported).toBe(true);
    expect(harness.roles).toEqual(new Set(['supporter', 'tier']));
  });
  it('preserves only projected unspent credit when a subscription invoice is refunded after grace', async () => {
    const resumedExpiry = new Date(Date.now() + 50 * 86400000).toISOString();
    const harness = createHarness(
      {
        ...subscribed,
        status: 'past_due',
        expires_at: new Date(Date.now() - 10 * 86400000).toISOString(),
      },
      {
        '/invoices/in_new': { subscription: 'sub_1' },
        '/charges?customer=cus_1&limit=100': { data: [charge, priorCharge], has_more: false },
      },
      {
        entitlementResult: {
          type: 'one_time',
          status: 'active',
          tier: 'timmy',
          expires_at: '2100-01-01T00:00:00Z',
        },
        billingEntitlementResult: {
          type: 'one_time',
          status: 'active',
          tier: 'scav',
          expires_at: resumedExpiry,
        },
      }
    );
    await harness.dispatch('charge.refunded', { ...charge, customer: 'cus_1', invoice: 'in_new' });
    expect(harness.current()).toMatchObject({
      type: 'one_time',
      status: 'active',
      tier: 'scav',
      expires_at: resumedExpiry,
      one_time_remaining: null,
      one_time_expires_at: resumedExpiry,
    });
  });
  it('preserves a pre-grace entitlement snapshot delivered after the grace deadline', async () => {
    const deadline = new Date(Date.now() - 1).toISOString();
    const harness = createHarness(
      { ...subscribed, status: 'past_due', expires_at: deadline },
      {
        '/invoices/in_new': { subscription: 'sub_1' },
        '/charges?customer=cus_1&limit=100': { data: [charge, priorCharge], has_more: false },
      },
      {
        billingEntitlementResult: {
          type: 'subscription',
          status: 'past_due',
          expires_at: deadline,
        },
      }
    );
    await harness.dispatch('charge.refunded', { ...charge, customer: 'cus_1', invoice: 'in_new' });
    expect(harness.writes[0]).toMatchObject({ subscription_ended_at: deadline });
    expect(harness.writes[0]).not.toHaveProperty('one_time_tier');
    expect(harness.writes[0]).not.toHaveProperty('one_time_remaining');
  });
  it('leaves spent projected credit cleanup to the original database deadline', async () => {
    const deadline = new Date(Date.now() - 61 * 86400000).toISOString();
    const harness = createHarness(
      {
        ...subscribed,
        status: 'past_due',
        expires_at: deadline,
      },
      {
        '/invoices/in_new': { subscription: 'sub_1' },
        '/charges?customer=cus_1&limit=100': { data: [charge, priorCharge], has_more: false },
      }
    );
    await harness.dispatch('charge.refunded', { ...charge, customer: 'cus_1', invoice: 'in_new' });
    expect(harness.writes[0]).toMatchObject({
      status: 'expired',
      subscription_ended_at: deadline,
      has_ever_supported: true,
    });
    expect(Date.parse(String(harness.writes[0].subscription_ended_at))).toBeLessThan(
      Date.now() - 60 * 86400000
    );
    expect(harness.writes[0]).not.toHaveProperty('one_time_remaining');
  });
  it('clears independent credit and Discord roles for a chargeback', async () => {
    const resources = {
      ...resourcesForPayments(),
      '/charges/ch_new': { ...charge, customer: 'cus_1', metadata: { user_id: userId } },
    };
    const harness = createHarness(
      {
        ...subscribed,
        one_time_remaining: null,
        one_time_legacy_tier: 'scav',
        one_time_legacy_unlimited: true,
      },
      resources,
      { discord: true }
    );
    harness.roles.add('supporter');
    harness.roles.add('tier');
    await harness.dispatch('charge.dispute.created', { charge: 'ch_new', customer: 'cus_1' });
    expect(harness.current()).toMatchObject({
      one_time_tier: null,
      one_time_legacy_tier: null,
      one_time_legacy_unlimited: false,
      one_time_remaining: null,
      one_time_expires_at: null,
      has_ever_supported: false,
    });
    expect(harness.roles.size).toBe(0);
  });
  it('uses ordinary revocation for an untouched pre-migration row instead of calling the bank refund RPC', async () => {
    const harness = createHarness(
      { ...supporter, type: 'one_time', status: 'active', tier: 'scav', one_time_tier: null },
      {
        '/charges?customer=cus_1&limit=100': { data: [charge], has_more: false },
      }
    );
    await harness.dispatch('charge.refunded', { ...charge, customer: 'cus_1', invoice: null });
    expect(harness.refundCalls).toEqual([]);
    expect(harness.current()).toMatchObject({
      status: 'cancelled',
      has_ever_supported: false,
      tier: 'supporter',
    });
  });
  it('routes resumed one-time credit through the same receipt-aware refund', async () => {
    const running = {
      ...subscribed,
      type: 'one_time',
      stripe_subscription_id: null,
      one_time_remaining: null,
      one_time_expires_at: '2026-11-01T00:00:00Z',
    };
    const harness = createHarness(running, {});
    await harness.dispatch('charge.refunded', { ...charge, customer: 'cus_1', invoice: null });
    expect(harness.refundCalls).toHaveLength(1);
    expect(harness.writes).toEqual([]);
  });
  it.each([0, 1])(
    'preserves verified contribution history after credit exhaustion with %s other payments',
    async (count) => {
      const harness = createHarness(
        { ...subscribed, type: 'one_time', stripe_subscription_id: null },
        {
          '/charges?customer=cus_1&limit=100': {
            data: count ? [priorCharge] : [charge],
            has_more: false,
          },
        },
        {
          refundResult: {
            one_time_tier: null,
            one_time_expires_at: null,
            one_time_remaining: null,
            status: 'expired',
            tier: 'supporter',
          },
        }
      );
      await harness.dispatch('charge.refunded', { ...charge, customer: 'cus_1', invoice: null });
      expect(harness.current().has_ever_supported).toBe(count > 0);
      expect(harness.current().status).toBe(count ? 'expired' : 'cancelled');
    }
  );
  it('defers exhausted credit history revocation when Stripe history is unavailable', async () => {
    const harness = createHarness(
      { ...subscribed, type: 'one_time', stripe_subscription_id: null },
      {},
      { refundResult: { one_time_tier: null, one_time_remaining: null } }
    );
    await expect(
      harness.dispatch('charge.refunded', { ...charge, customer: 'cus_1', invoice: null })
    ).rejects.toThrow('Unable to verify refunded credit contribution history');
    expect(harness.current().has_ever_supported).toBe(true);
    expect(harness.writes).toEqual([]);
  });
  it('preserves running credit after a refund of an ended subscription invoice', async () => {
    const harness = createHarness(
      { ...subscribed, type: 'one_time', stripe_subscription_id: null },
      { '/invoices/in_old': { subscription: 'sub_old' } }
    );
    await harness.dispatch('charge.refunded', { ...charge, customer: 'cus_1', invoice: 'in_old' });
    expect(harness.refundCalls).toEqual([]);
    expect(harness.writes).toEqual([]);
  });
  it('preserves a subscription that starts before exhausted refund history is reconciled', async () => {
    const harness = createHarness(
      { ...subscribed, type: 'one_time', stripe_subscription_id: null },
      {},
      {
        refundResult: {
          type: 'subscription',
          status: 'active',
          stripe_subscription_id: 'sub_new',
          one_time_tier: null,
        },
      }
    );
    await harness.dispatch('charge.refunded', { ...charge, customer: 'cus_1', invoice: null });
    expect(harness.current().status).toBe('active');
    expect(harness.writes).toEqual([]);
  });
  it('defers the event if bank refund persistence fails', async () => {
    const harness = createHarness(subscribed, {}, { refundError: 'offline' });
    await expect(
      harness.dispatch('charge.refunded', { ...charge, customer: 'cus_1', invoice: null })
    ).rejects.toThrow('Failed to refund banked payment: offline');
    expect(harness.current()).toMatchObject(subscribed);
    expect(harness.writes).toEqual([]);
  });
  it('leaves the bank intact for partial refunds', async () => {
    const harness = createHarness(subscribed, {});
    await harness.dispatch('charge.refunded', {
      ...charge,
      customer: 'cus_1',
      amount_refunded: 20,
      refunded: false,
    });
    expect(harness.refundCalls).toEqual([]);
  });
});
describe('pre-ledger lifetime refunds', () => {
  const legacy = {
    ...supporter,
    type: 'subscription',
    status: 'active',
    tier: 'chad',
    stripe_subscription_id: 'sub_1',
    one_time_tier: 'chad',
    one_time_remaining: null,
    one_time_legacy_unlimited: true,
  };
  it.each(['subscription', 'one_time'])(
    'preserves original unknown lifetime history for a modern refund of %s credit',
    async (type) => {
      const harness = createHarness(
        {
          ...legacy,
          type,
          stripe_subscription_id: type === 'subscription' ? 'sub_1' : null,
          one_time_legacy_tier: 'scav',
        },
        {}
      );
      await harness.dispatch('charge.refunded', {
        ...charge,
        customer: 'cus_1',
        invoice: null,
        created: Date.parse('2026-10-07T12:00:00Z') / 1000,
      });
      expect(harness.refundCalls).toHaveLength(1);
      expect(harness.refundCalls[0]).not.toHaveProperty('p_legacy_tier');
      expect(harness.current()).toMatchObject({
        one_time_legacy_tier: 'scav',
        one_time_legacy_unlimited: true,
        has_ever_supported: true,
      });
      expect(harness.fetch).not.toHaveBeenCalled();
    }
  );
  it.each(['subscription', 'one_time'])(
    'passes only verified lifetime payment tier for %s credit',
    async (type) => {
      const harness = createHarness(
        { ...legacy, type, stripe_subscription_id: type === 'subscription' ? 'sub_1' : null },
        {
          '/charges?customer=cus_1&limit=100': {
            data: [charge, { ...priorCharge, payment_intent: 'pi_kept' }],
            has_more: false,
          },
          '/checkout/sessions?payment_intent=pi_kept&limit=100': {
            data: [{ metadata: { tier: 'scav' } }],
            has_more: false,
          },
        }
      );
      await harness.dispatch('charge.refunded', { ...charge, customer: 'cus_1', invoice: null });
      expect(harness.refundCalls[0]).toMatchObject({ p_legacy_tier: 'scav' });
    }
  );
  it.each(['subscription', 'one_time'])(
    'clears %s legacy credit when no lifetime payment remains',
    async (type) => {
      const harness = createHarness(
        { ...legacy, type, stripe_subscription_id: type === 'subscription' ? 'sub_1' : null },
        {
          '/charges?customer=cus_1&limit=100': { data: [charge], has_more: false },
        }
      );
      await harness.dispatch('charge.refunded', { ...charge, customer: 'cus_1', invoice: null });
      expect(harness.refundCalls[0]).toMatchObject({ p_legacy_tier: null });
    }
  );
  it.each(['subscription', 'one_time'])(
    'defers %s legacy refunds when history is unavailable',
    async (type) => {
      const harness = createHarness(
        { ...legacy, type, stripe_subscription_id: type === 'subscription' ? 'sub_1' : null },
        {}
      );
      await expect(
        harness.dispatch('charge.refunded', { ...charge, customer: 'cus_1', invoice: null })
      ).rejects.toThrow('Unable to verify legacy payment history');
      expect(harness.refundCalls).toEqual([]);
      expect(harness.writes).toEqual([]);
    }
  );
  it.each(['subscription', 'one_time'])(
    'requires complete checkout evidence for %s legacy credit',
    async (type) => {
      const harness = createHarness(
        { ...legacy, type, stripe_subscription_id: type === 'subscription' ? 'sub_1' : null },
        {
          '/charges?customer=cus_1&limit=100': { data: [priorCharge], has_more: false },
        }
      );
      await expect(
        harness.dispatch('charge.refunded', { ...charge, customer: 'cus_1', invoice: null })
      ).rejects.toThrow('Unable to verify legacy checkout tier');
      expect(harness.refundCalls).toEqual([]);
    }
  );
});
