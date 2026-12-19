// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const { rpc, getPrice, createSession, getSession, listSessions } = vi.hoisted(() => ({
  rpc: vi.fn(),
  getPrice: vi.fn(),
  createSession: vi.fn(),
  getSession: vi.fn(),
  listSessions: vi.fn(),
}));
vi.mock('@/server/utils/adminSupabase', () => ({
  adminSupabaseFetch: rpc,
  normalizeSupabaseUrl: (url: string) => url,
}));
class MockStripeIdempotencyError extends Error {}
vi.mock('stripe', () => ({
  default: class {
    static errors = { StripeIdempotencyError: MockStripeIdempotencyError };
    prices = { retrieve: getPrice };
    checkout = { sessions: { create: createSession, retrieve: getSession, list: listSessions } };
  },
}));
const config = {
  stripeCappedPassPrice: 'price_test_pass',
  supabaseUrl: 'https://db.example.test',
  supabaseServiceKey: 'fixture-credential',
  stripeSecretKey: 'fixture-stripe',
  public: { seasonPassEnabled: true, appUrl: 'https://tracker.example.test' },
};
mockNuxtImport('useRuntimeConfig', () => () => config);
const attempt = {
  user_id: 'fixture-user',
  attempt_id: 'fixture-attempt',
  created_at: new Date().toISOString(),
  state: 'creating',
  stripe_price_id: 'price_test_pass',
  stripe_session_id: null,
};
const validPrice = { active: true, type: 'one_time', unit_amount: 2000, currency: 'usd' };
const event = { context: { auth: { user: { id: 'fixture-user' } } } };
const hourMs = 60 * 60 * 1000;
const openSession = {
  id: 'cs_original',
  status: 'open',
  mode: 'payment',
  url: 'https://checkout.example.test',
  client_reference_id: 'fixture-user',
  metadata: { type: 'season_pass', pass_attempt: attempt.attempt_id, user_id: 'fixture-user' },
};
const abandonedAttempt = {
  ...attempt,
  created_at: new Date(Date.parse(attempt.created_at) - 21 * 24 * hourMs).toISOString(),
};
const expiredCheckout = {
  statusCode: 409,
  data: { code: 'season_pass_checkout_expired' },
};
function expectLastRpc(name: string, body: Record<string, unknown>) {
  expect(rpc).toHaveBeenLastCalledWith(
    config.supabaseUrl,
    config.supabaseServiceKey,
    `/rest/v1/rpc/${name}`,
    { method: 'POST', body: JSON.stringify(body) }
  );
}
describe('season pass Stripe checkout', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    config.stripeCappedPassPrice = attempt.stripe_price_id;
    config.public.seasonPassEnabled = true;
    vi.stubGlobal('defineEventHandler', (handler: unknown) => handler);
  });
  afterEach(() => vi.restoreAllMocks());
  async function checkout(input: unknown = event) {
    const { default: handler } = await import('@/server/api/stripe/season-pass.post');
    return handler(input as Parameters<typeof handler>[0]);
  }
  it('does not contact Stripe while sales are disabled', async () => {
    config.public.seasonPassEnabled = false;
    await expect(checkout()).rejects.toMatchObject({ statusCode: 404 });
    expect(rpc).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
    expect(listSessions).not.toHaveBeenCalled();
  });
  it('requires a signed-in account', async () => {
    await expect(checkout({ context: {} })).rejects.toMatchObject({ statusCode: 401 });
    expect(rpc).not.toHaveBeenCalled();
  });
  it.each([null, { user_id: null, attempt_id: null }])(
    'rejects an ineligible buyer without a Stripe read for %j',
    async (unavailable) => {
      rpc.mockResolvedValue(unavailable);
      getPrice.mockRejectedValue(new Error('Stripe unavailable'));
      await expect(checkout()).rejects.toMatchObject({ statusCode: 409 });
      expect(getPrice).not.toHaveBeenCalled();
      expect(createSession).not.toHaveBeenCalled();
      expect(rpc).toHaveBeenCalledOnce();
    }
  );
  it('reuses an existing chargeable session even if its Price is unavailable', async () => {
    rpc.mockResolvedValue({ ...attempt, state: 'open', stripe_session_id: 'cs_fixture' });
    config.stripeCappedPassPrice = 'price_changed';
    getPrice.mockRejectedValue({ code: 'resource_missing' });
    getSession.mockResolvedValue({
      id: 'cs_fixture',
      status: 'open',
      url: 'https://checkout.example.test',
    });
    await expect(checkout()).resolves.toEqual({ url: 'https://checkout.example.test' });
    expectLastRpc('reserve_capped_season_supporter_pass', {
      p_user_id: 'fixture-user',
      p_season: 2,
      p_price_id: null,
    });
    expect(getPrice).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
  });
  it('releases an expired checkout and tells the buyer to retry', async () => {
    rpc
      .mockResolvedValueOnce({ ...attempt, state: 'open', stripe_session_id: 'cs_expired' })
      .mockResolvedValueOnce('fixture-user');
    getSession.mockResolvedValue({ id: 'cs_expired', status: 'expired', url: null });
    await expect(checkout()).rejects.toMatchObject({
      statusCode: 409,
      data: { code: 'season_pass_checkout_expired' },
    });
    expect(rpc).toHaveBeenLastCalledWith(
      config.supabaseUrl,
      config.supabaseServiceKey,
      '/rest/v1/rpc/advance_season_supporter_pass',
      {
        method: 'POST',
        body: JSON.stringify({
          p_attempt_id: attempt.attempt_id,
          p_state: 'failed',
          p_session_id: 'cs_expired',
        }),
      }
    );
    expect(createSession).not.toHaveBeenCalled();
  });
  it('keeps a completed checkout reserved until settlement', async () => {
    rpc.mockResolvedValue({ ...attempt, state: 'open', stripe_session_id: 'cs_complete' });
    getSession.mockResolvedValue({ id: 'cs_complete', status: 'complete', url: null });
    await expect(checkout()).rejects.toMatchObject({
      statusCode: 409,
      message: 'Awaiting Stripe confirmation',
    });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(createSession).not.toHaveBeenCalled();
  });
  it('recovers the original checkout from complete, non-overlapping time slices', async () => {
    rpc.mockResolvedValueOnce(abandonedAttempt).mockResolvedValueOnce('fixture-user');
    const unrelatedSession = {
      id: 'cs_other',
      metadata: { ...openSession.metadata, pass_attempt: 'other-attempt' },
    };
    listSessions
      .mockResolvedValueOnce({ data: [unrelatedSession], has_more: true })
      .mockResolvedValueOnce({ data: [unrelatedSession], has_more: false })
      .mockResolvedValueOnce({ data: [openSession], has_more: false });
    getSession.mockResolvedValue(openSession);
    await expect(checkout()).resolves.toEqual({ url: openSession.url });
    const reservedAt = Date.parse(abandonedAttempt.created_at);
    const oldest = Math.floor((reservedAt - 5 * 60 * 1000) / 1000);
    const newest = Math.floor((reservedAt + 24 * hourMs + 5 * 60 * 1000) / 1000);
    const midpoint = Math.floor((oldest + newest) / 2);
    expect(listSessions.mock.calls).toEqual([
      [{ created: { gte: oldest, lte: newest }, limit: 100 }, { maxNetworkRetries: 0 }],
      [{ created: { gte: midpoint + 1, lte: newest }, limit: 100 }, { maxNetworkRetries: 0 }],
      [{ created: { gte: oldest, lte: midpoint }, limit: 100 }, { maxNetworkRetries: 0 }],
    ]);
    expectLastRpc('advance_season_supporter_pass', {
      p_attempt_id: attempt.attempt_id,
      p_state: 'open',
      p_session_id: openSession.id,
    });
    expect(createSession).not.toHaveBeenCalled();
  });
  it.each([
    ['expired', 'failed', expiredCheckout],
    ['complete', 'processing', { statusCode: 409, message: 'Awaiting Stripe confirmation' }],
  ])(
    'reconciles the original %s checkout without creating a replacement',
    async (status, state, error) => {
      rpc.mockResolvedValueOnce(abandonedAttempt).mockResolvedValueOnce('fixture-user');
      listSessions.mockResolvedValue({ data: [openSession], has_more: false });
      getSession.mockResolvedValue({ ...openSession, status, url: null, payment_status: 'unpaid' });
      await expect(checkout()).rejects.toMatchObject(error);
      expectLastRpc('advance_season_supporter_pass', {
        p_attempt_id: attempt.attempt_id,
        p_state: state,
        p_session_id: openSession.id,
      });
      expect(createSession).not.toHaveBeenCalled();
    }
  );
  it('releases a stale attempt after both halves of a split range contain no match', async () => {
    rpc.mockResolvedValueOnce(abandonedAttempt).mockResolvedValueOnce('fixture-user');
    listSessions
      .mockResolvedValueOnce({ data: [{ id: 'cs_other', metadata: {} }], has_more: true })
      .mockResolvedValueOnce({ data: [{ id: 'cs_other', metadata: {} }], has_more: false })
      .mockResolvedValueOnce({ data: [], has_more: false });
    getPrice.mockResolvedValue({ id: abandonedAttempt.stripe_price_id, active: false });
    await expect(checkout()).rejects.toMatchObject(expiredCheckout);
    expect(listSessions).toHaveBeenCalledTimes(3);
    expect(getPrice).toHaveBeenCalledWith(abandonedAttempt.stripe_price_id);
    expectLastRpc('release_stale_season_supporter_pass', { p_attempt_id: attempt.attempt_id });
    expect(createSession).not.toHaveBeenCalled();
  });
  it('keeps the reservation when a session appears in disjoint time slices', async () => {
    rpc.mockResolvedValueOnce(abandonedAttempt).mockResolvedValueOnce('fixture-user');
    const unrelatedSession = { id: 'cs_unrelated', metadata: {} };
    listSessions
      .mockResolvedValueOnce({ data: [unrelatedSession], has_more: true })
      .mockResolvedValueOnce({ data: [unrelatedSession], has_more: false })
      .mockResolvedValueOnce({ data: [unrelatedSession], has_more: false });
    getPrice.mockResolvedValue({ id: abandonedAttempt.stripe_price_id });
    await expect(checkout()).rejects.toMatchObject({
      statusCode: 409,
      message: 'Awaiting Stripe confirmation',
    });
    expect(listSessions).toHaveBeenCalledTimes(3);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(createSession).not.toHaveBeenCalled();
  });
  it('keeps the reservation when the scan reaches its request limit with slices left to check', async () => {
    rpc.mockResolvedValueOnce(abandonedAttempt).mockResolvedValueOnce('fixture-user');
    listSessions.mockImplementation(async ({ created: { gte, lte } }) => ({
      data: [{ id: `cs_unrelated_${listSessions.mock.calls.length}`, metadata: {} }],
      has_more: lte - gte > 3600,
    }));
    getPrice.mockResolvedValue({ id: abandonedAttempt.stripe_price_id });
    await expect(checkout()).rejects.toMatchObject({
      statusCode: 409,
      message: 'Awaiting Stripe confirmation',
    });
    expect(listSessions).toHaveBeenCalledTimes(20);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(createSession).not.toHaveBeenCalled();
  });
  it('keeps the reservation if a single second still contains more results', async () => {
    rpc.mockResolvedValueOnce(abandonedAttempt).mockResolvedValueOnce('fixture-user');
    listSessions.mockImplementation(async () => ({
      data: [{ id: `cs_unrelated_${listSessions.mock.calls.length}`, metadata: {} }],
      has_more: true,
    }));
    await expect(checkout()).rejects.toMatchObject({
      statusCode: 409,
      message: 'Awaiting Stripe confirmation',
    });
    const lastRange = listSessions.mock.lastCall![0].created;
    expect(lastRange.gte).toBe(lastRange.lte);
    expect(listSessions.mock.calls.length).toBeLessThan(20);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(createSession).not.toHaveBeenCalled();
  });
  it('does not release an empty scan started before the 24-hour cutoff', async () => {
    const cutoff = Date.parse(attempt.created_at) + 24 * hourMs;
    const now = vi.spyOn(Date, 'now').mockReturnValue(cutoff - 1);
    rpc.mockResolvedValueOnce(attempt).mockResolvedValueOnce('fixture-user');
    listSessions.mockImplementation(async () => {
      now.mockReturnValue(cutoff);
      return { data: [], has_more: false };
    });
    getPrice.mockResolvedValue({ id: attempt.stripe_price_id });
    await expect(checkout()).rejects.toMatchObject({
      statusCode: 409,
      message: 'Awaiting Stripe confirmation',
    });
    expect(listSessions).toHaveBeenCalledTimes(1);
    expect(listSessions.mock.lastCall![0].created.lte).toBe(Math.floor((cutoff - 1) / 1000));
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(createSession).not.toHaveBeenCalled();
  });
  it.each([
    ['open', null],
    ['open', 'different-owner'],
    ['empty', null],
  ])(
    'does not return a checkout or claim expiry if the %s reservation changed concurrently (%s)',
    async (discovery, updatedOwner) => {
      rpc.mockResolvedValueOnce(abandonedAttempt).mockResolvedValueOnce(updatedOwner);
      listSessions.mockResolvedValue({
        data: discovery === 'open' ? [openSession] : [],
        has_more: false,
      });
      getSession.mockResolvedValue(openSession);
      getPrice.mockResolvedValue({ id: abandonedAttempt.stripe_price_id });
      await expect(checkout()).rejects.toMatchObject({
        statusCode: 409,
        message: 'Awaiting Stripe confirmation',
      });
      expect(rpc).toHaveBeenCalledTimes(2);
      expect(createSession).not.toHaveBeenCalled();
    }
  );
  it('keeps the reservation when the original price is missing from the Stripe account', async () => {
    rpc.mockResolvedValue(abandonedAttempt);
    listSessions.mockResolvedValue({ data: [], has_more: false });
    getPrice.mockRejectedValue({ code: 'resource_missing' });
    await expect(checkout()).rejects.toMatchObject({ statusCode: 503 });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(createSession).not.toHaveBeenCalled();
  });
  it('keeps the reservation if a later time slice fails even when a match was found', async () => {
    rpc.mockResolvedValue(abandonedAttempt);
    listSessions
      .mockResolvedValueOnce({ data: [openSession], has_more: true })
      .mockResolvedValueOnce({ data: [openSession], has_more: false })
      .mockRejectedValueOnce(new Error('Stripe list timed out'));
    await expect(checkout()).rejects.toMatchObject({ statusCode: 502 });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(getSession).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
  });
  it.each([
    { data: [], has_more: undefined },
    { data: [openSession, { ...openSession, id: 'cs_duplicate' }], has_more: false },
  ])('keeps the reservation when pagination or matching is ambiguous (%o)', async (page) => {
    rpc.mockResolvedValue(abandonedAttempt);
    listSessions.mockResolvedValue(page);
    await expect(checkout()).rejects.toMatchObject({
      statusCode: 409,
      message: 'Awaiting Stripe confirmation',
    });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(createSession).not.toHaveBeenCalled();
  });
  it('keeps an attempt reserved when the matching metadata is attributed to a different owner', async () => {
    rpc.mockResolvedValue(abandonedAttempt);
    listSessions.mockResolvedValue({ data: [openSession], has_more: false });
    getSession.mockResolvedValue({
      ...openSession,
      metadata: { ...openSession.metadata, user_id: 'different-owner' },
    });
    await expect(checkout()).rejects.toMatchObject({
      statusCode: 409,
      message: 'Awaiting Stripe confirmation',
    });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(createSession).not.toHaveBeenCalled();
  });
  it('stops creating on the 23-hour cutoff even when price validation was already in flight', async () => {
    const cutoff = Date.parse(attempt.created_at) + 23 * hourMs;
    const now = vi.spyOn(Date, 'now').mockReturnValue(cutoff - 1);
    rpc.mockResolvedValue(attempt);
    getPrice.mockImplementation(async () => {
      now.mockReturnValue(cutoff);
      return {
        id: attempt.stripe_price_id,
        active: true,
        type: 'one_time',
        unit_amount: 2000,
        currency: 'usd',
      };
    });
    listSessions.mockResolvedValue({ data: [], has_more: false });
    createSession.mockResolvedValue(openSession);
    await expect(checkout()).rejects.toMatchObject({
      statusCode: 409,
      message: 'Awaiting Stripe confirmation',
    });
    expect(listSessions).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(createSession).not.toHaveBeenCalled();
  });
  it('keeps attempts with invalid timestamps reserved', async () => {
    rpc.mockResolvedValue({ ...attempt, created_at: 'unknown' });
    getPrice.mockResolvedValue({
      id: attempt.stripe_price_id,
      active: true,
      type: 'one_time',
      unit_amount: 2000,
      currency: 'usd',
    });
    createSession.mockResolvedValue(openSession);
    await expect(checkout()).rejects.toMatchObject({ statusCode: 409 });
    expect(listSessions).not.toHaveBeenCalled();
    expect(getPrice).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
  });
  it('rejects an incorrectly configured price before creating a session', async () => {
    rpc.mockResolvedValue(attempt);
    getPrice.mockResolvedValue({
      active: true,
      type: 'one_time',
      unit_amount: 999,
      currency: 'usd',
    });
    await expect(checkout()).rejects.toMatchObject({ statusCode: 503 });
    expect(createSession).not.toHaveBeenCalled();
  });
  it('leaves a new attempt unreserved until the configured Price is corrected and validated', async () => {
    const invalidPriceId = 'price_incorrect';
    config.stripeCappedPassPrice = invalidPriceId;
    let reserved: typeof attempt | null = null;
    rpc.mockImplementation(async (_db, _key, path, options) => {
      if (!path.endsWith('reserve_capped_season_supporter_pass')) return 'fixture-user';
      const { p_price_id: priceId } = JSON.parse(options.body);
      if (priceId && !reserved) reserved = { ...attempt, stripe_price_id: priceId };
      return reserved ?? { user_id: attempt.user_id, attempt_id: null };
    });
    getPrice.mockImplementation(async (id: string) => ({
      ...validPrice,
      id,
      unit_amount: id === invalidPriceId ? 999 : 2000,
    }));
    createSession.mockResolvedValue(openSession);
    await expect(checkout()).rejects.toMatchObject({ statusCode: 503 });
    expect(reserved).toBeNull();
    expect(createSession).not.toHaveBeenCalled();
    config.stripeCappedPassPrice = attempt.stripe_price_id;
    await expect(checkout()).resolves.toEqual({ url: openSession.url });
    expect(reserved).toEqual(attempt);
    expect(getPrice.mock.calls).toEqual([[invalidPriceId], [attempt.stripe_price_id]]);
    expect(createSession).toHaveBeenCalledTimes(1);
  });
  it('revalidates and uses the stored Price when a different attempt wins the reservation race', async () => {
    const existingPriceId = 'price_winner';
    rpc
      .mockResolvedValueOnce({ user_id: attempt.user_id, attempt_id: null })
      .mockResolvedValueOnce({ ...attempt, stripe_price_id: existingPriceId })
      .mockResolvedValueOnce('fixture-user');
    getPrice.mockImplementation(async (id: string) => ({ ...validPrice, id }));
    createSession.mockResolvedValue(openSession);
    await expect(checkout()).resolves.toEqual({ url: openSession.url });
    expect(getPrice.mock.calls).toEqual([[attempt.stripe_price_id], [existingPriceId]]);
    expect(createSession.mock.calls[0]).toMatchObject([
      { line_items: [{ price: existingPriceId, quantity: 1 }] },
      { idempotencyKey: `season-supporter-pass:${attempt.attempt_id}` },
    ]);
  });
  it('distinguishes a missing price from a temporary Stripe failure', async () => {
    rpc.mockResolvedValue(attempt);
    getPrice.mockRejectedValueOnce({ code: 'resource_missing' });
    await expect(checkout()).rejects.toMatchObject({ statusCode: 503 });
    getPrice.mockRejectedValueOnce(new Error('temporary network failure'));
    await expect(checkout()).rejects.toMatchObject({ statusCode: 502 });
    expect(createSession).not.toHaveBeenCalled();
  });
  it('uses the database reservation as the Stripe retry key', async () => {
    rpc.mockImplementation((_url, _key, path) =>
      Promise.resolve(
        path.endsWith('reserve_capped_season_supporter_pass') ? attempt : 'fixture-user'
      )
    );
    getPrice.mockResolvedValue({
      id: 'price_test_pass',
      active: true,
      type: 'one_time',
      unit_amount: 2000,
      currency: 'usd',
    });
    createSession.mockResolvedValue({ id: 'cs_fixture', url: 'https://checkout.example.test' });
    await Promise.all([checkout(), checkout()]);
    expect(createSession).toHaveBeenCalledTimes(2);
    const [first, retry] = createSession.mock.calls;
    expect(retry).toEqual(first);
    expect(first).toMatchObject([
      {
        custom_text: {
          submit: {
            message: expect.stringContaining(
              '[Refund and cancellation terms](https://tarkovtracker.org/terms-of-service#refunds)'
            ),
          },
        },
      },
      { idempotencyKey: 'season-supporter-pass:fixture-attempt' },
    ]);
  });
  it('reuses the same key and original inputs for a Checkout created before disclosure', async () => {
    rpc.mockImplementation((_url, _key, path) =>
      Promise.resolve(
        path.endsWith('reserve_capped_season_supporter_pass') ? attempt : 'fixture-user'
      )
    );
    getPrice.mockResolvedValue({
      id: 'price_test_pass',
      active: true,
      type: 'one_time',
      unit_amount: 2000,
      currency: 'usd',
    });
    createSession
      .mockRejectedValueOnce(new MockStripeIdempotencyError())
      .mockResolvedValueOnce({ id: 'cs_fixture', url: 'https://checkout.example.test' });
    await expect(checkout()).resolves.toEqual({ url: 'https://checkout.example.test' });
    expect(createSession).toHaveBeenCalledTimes(2);
    const [{ custom_text, ...params }, options] = createSession.mock.calls[0]!;
    expect(custom_text).toBeDefined();
    expect(options).toEqual({ idempotencyKey: 'season-supporter-pass:fixture-attempt' });
    expect(createSession.mock.calls[1]).toEqual([params, options]);
  });
});
