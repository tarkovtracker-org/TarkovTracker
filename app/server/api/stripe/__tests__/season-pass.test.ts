// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const { rpc, getPrice, createSession, getSession } = vi.hoisted(() => ({
  rpc: vi.fn(),
  getPrice: vi.fn(),
  createSession: vi.fn(),
  getSession: vi.fn(),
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
    checkout = { sessions: { create: createSession, retrieve: getSession } };
  },
}));
const config = {
  stripeSeasonPassPrice: 'price_test_pass',
  supabaseUrl: 'https://db.example.test',
  supabaseServiceKey: 'fixture-credential',
  stripeSecretKey: 'fixture-stripe',
  public: { seasonPassEnabled: true, appUrl: 'https://tracker.example.test' },
};
mockNuxtImport('useRuntimeConfig', () => () => config);
const attempt = {
  attempt_id: 'fixture-attempt',
  created_at: new Date().toISOString(),
  state: 'creating',
  stripe_price_id: 'price_test_pass',
  stripe_session_id: null,
};
const event = { context: { auth: { user: { id: 'fixture-user' } } } };
describe('season pass Stripe checkout', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    config.public.seasonPassEnabled = true;
    vi.stubGlobal('defineEventHandler', (handler: unknown) => handler);
  });
  async function checkout(input: unknown = event) {
    const { default: handler } = await import('@/server/api/stripe/season-pass.post');
    return handler(input as Parameters<typeof handler>[0]);
  }
  it('does not contact Stripe while sales are disabled', async () => {
    config.public.seasonPassEnabled = false;
    await expect(checkout()).rejects.toMatchObject({ statusCode: 404 });
    expect(rpc).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
  });
  it('requires a signed-in account', async () => {
    await expect(checkout({ context: {} })).rejects.toMatchObject({ statusCode: 401 });
    expect(rpc).not.toHaveBeenCalled();
  });
  it('reuses the existing chargeable session', async () => {
    rpc.mockResolvedValue({ ...attempt, state: 'open', stripe_session_id: 'cs_fixture' });
    getSession.mockResolvedValue({
      id: 'cs_fixture',
      status: 'open',
      url: 'https://checkout.example.test',
    });
    await expect(checkout()).resolves.toEqual({ url: 'https://checkout.example.test' });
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
      Promise.resolve(path.endsWith('reserve_season_supporter_pass') ? attempt : 'fixture-user')
    );
    getPrice.mockResolvedValue({
      id: 'price_test_pass',
      active: true,
      type: 'one_time',
      unit_amount: 1999,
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
      Promise.resolve(path.endsWith('reserve_season_supporter_pass') ? attempt : 'fixture-user')
    );
    getPrice.mockResolvedValue({
      id: 'price_test_pass',
      active: true,
      type: 'one_time',
      unit_amount: 1999,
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
