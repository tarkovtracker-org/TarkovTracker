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
vi.mock('stripe', () => ({
  default: class {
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
    expect(createSession.mock.calls.map((args) => args[1])).toEqual([
      { idempotencyKey: 'season-supporter-pass:fixture-attempt' },
      { idempotencyKey: 'season-supporter-pass:fixture-attempt' },
    ]);
  });
});
