import { describe, expect, it } from 'vitest';
import { summarizeSupporterCheckouts } from './supporter-checkout-funnel.mjs';
const oneTime = {
  livemode: true,
  client_reference_id: 'account',
  metadata: { user_id: 'account', type: 'one_time', tier: 'supporter' },
  mode: 'payment',
  status: 'complete',
  payment_status: 'paid',
};
describe('supporter Checkout Session report', () => {
  it('counts paid and unpaid outcomes across an async iterator and excludes other sessions', async () => {
    async function* sessions() {
      yield oneTime;
      yield { ...oneTime, status: 'open', payment_status: 'unpaid' };
      yield { ...oneTime, status: 'expired', payment_status: 'unpaid' };
      yield { ...oneTime, payment_status: 'unpaid' };
      yield { ...oneTime, payment_status: 'no_payment_required' };
      yield { ...oneTime, client_reference_id: 'other' };
      yield { ...oneTime, metadata: {} };
      yield { ...oneTime, metadata: { type: 'season_pass', user_id: 'account' } };
      yield {
        ...oneTime,
        mode: 'subscription',
        metadata: { user_id: 'account', type: 'subscription', tier: 'scav', interval: 'monthly' },
      };
    }
    const result = await summarizeSupporterCheckouts(sessions());
    expect(result).toEqual({
      total: { created: 7, paid: 3, expired: 1, open: 1, completedUnpaid: 2, unknown: 0 },
      byOffer: {
        one_time: { created: 5, paid: 1, expired: 1, open: 1, completedUnpaid: 2, unknown: 0 },
        season_pass: { created: 1, paid: 1, expired: 0, open: 0, completedUnpaid: 0, unknown: 0 },
        'scav:monthly': {
          created: 1,
          paid: 1,
          expired: 0,
          open: 0,
          completedUnpaid: 0,
          unknown: 0,
        },
      },
    });
    expect(JSON.stringify(result)).not.toContain('account');
  });
  it('rejects sandbox data in the live report', async () => {
    await expect(summarizeSupporterCheckouts([{ ...oneTime, livemode: false }])).rejects.toThrow(
      'mode differs'
    );
  });
});
