import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  consumeSharedRateLimitWithReset,
  createSharedCacheHandle,
  getRateLimiterBinding,
} from '@/server/utils/sharedEdgeStore';

const app = 'https://preview-pr-999.tarkovtrackernuxt.pages.dev';
const db = 'https://abcdefghijklmnopqrst.supabase.co';
const reset = '2026-12-21T09:00:00Z';
const stub = { fetch: vi.fn() };
const durable = { idFromName: (name: string) => name, get: () => stub };
const options = {
  API_GATEWAY_LIMITER: durable,
  APP_URL: app,
  SUPABASE_URL: db,
  PAGES_QUOTA_STAGE_MODE: 'postgres-preview',
  PAGES_QUOTA_STAGE_APP_ORIGIN: app,
  PAGES_QUOTA_STAGE_DB_ORIGIN: db,
  PAGES_QUOTA_STAGE_ROLE_TOKEN: 'fixture-role-token',
  PAGES_QUOTA_STAGE_API_KEY: 'fixture-api-key',
  PAGES_QUOTA_STAGE_HMAC_HEX: '01'.repeat(32),
};
const event = (env: Record<string, unknown>) => ({ context: { cloudflare: { env } } });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('Pages staging quota selection', () => {
  it('keeps the production Durable Object as authority even if staging secrets exist', () => {
    expect(getRateLimiterBinding(event({ API_GATEWAY_LIMITER: durable }))).toBe(durable);
    expect(getRateLimiterBinding(event({ ...options, APP_URL: 'https://tarkovtracker.org' }))).toBe(
      durable
    );
    expect(getRateLimiterBinding(event({ ...options, PAGES_QUOTA_STAGE_MODE: 'off' }))).toBe(
      durable
    );
  });

  it('fails explicit preview opt-in rather than silently falling back to a live binding', () => {
    expect(() =>
      getRateLimiterBinding(
        event({
          ...options,
          SUPABASE_URL: 'https://knptqelvsodccnoehmbj.supabase.co',
          PAGES_QUOTA_STAGE_DB_ORIGIN: 'https://knptqelvsodccnoehmbj.supabase.co',
        })
      )
    ).toThrow('Pages quota preview configuration is invalid');
    expect(() =>
      getRateLimiterBinding(
        event({
          ...options,
          PAGES_QUOTA_STAGE_HMAC_HEX: 'not-a-key',
        })
      )
    ).toThrow('Pages quota preview configuration is invalid');
    expect(() =>
      getRateLimiterBinding(
        event({
          ...options,
          PAGES_QUOTA_STAGE_APP_ORIGIN: 'https://invalid.example',
        })
      )
    ).toThrow('Pages quota preview configuration is invalid');
    expect(stub.fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['shared-profile-rate', 'shared-profile:requester:fixture:some-profile:pvp', 120, 60_000],
    ['team-members-rate', 'team-members:user:fixture-team:fixture-user', 120, 60_000],
    ['tarkov-dev-account-names-rate', 'names:ip:192.0.2.5', 20, 60_000],
    ['tarkov-dev-account-names-hourly-rate', 'names:ip:192.0.2.5', 100, 3_600_000],
    ['tarkov-dev-profile-rate', 'profile:ip:192.0.2.5', 5, 60_000],
    ['tarkov-dev-profile-verification-rate', 'profile:ip:192.0.2.5', 5, 60_000],
    ['tarkov-dev-profile-hourly-rate', 'profile:ip:192.0.2.5', 20, 3_600_000],
    ['tarkov-verify-rate', 'tarkov-verify:ip:192.0.2.5', 10, 60_000],
    ['progress-diagnostics-rate', 'progress-diagnostics:ip:192.0.2.5', 10, 60_000],
  ] as const)(
    'preserves the configured bucket for %s',
    async (scope, identity, limit, windowMs) => {
      const transport = vi
        .fn<typeof fetch>()
        .mockResolvedValue(Response.json([{ allowed: false, remaining: 0, reset_at: reset }]));
      vi.stubGlobal('fetch', transport);
      const binding = getRateLimiterBinding(event(options));
      const handle = createSharedCacheHandle(app, binding);
      expect(
        await consumeSharedRateLimitWithReset(handle, scope, identity, limit, windowMs)
      ).toEqual({
        allowed: false,
        resetAt: Date.parse(reset),
      });
      expect(transport).toHaveBeenCalledTimes(1);
      const [url, init] = transport.mock.calls[0]!;
      expect(String(url)).toBe(`${db}/rest/v1/rpc/consume_pages_quota`);
      const headers = new Headers(init?.headers);
      expect(headers.get('authorization')).toBe('Bearer fixture-role-token');
      expect(headers.get('apikey')).toBe('fixture-api-key');
      expect(JSON.parse(String(init?.body))).toEqual({
        p_scope: scope,
        p_subject_key: expect.stringMatching(/^[0-9a-f]{64}$/),
        p_limit: limit,
        p_window_seconds: windowMs / 1000,
      });
      expect(String(init?.body)).not.toContain(identity);
      expect(stub.fetch).not.toHaveBeenCalled();
    }
  );

  it('never consumes against the live counter after a potentially committed staging RPC', async () => {
    const transport = vi.fn<typeof fetch>().mockRejectedValue(new Error('connection lost'));
    vi.stubGlobal('fetch', transport);
    const handle = createSharedCacheHandle(app, getRateLimiterBinding(event(options)));
    const onError = vi.fn();
    await consumeSharedRateLimitWithReset(
      handle,
      'progress-diagnostics-rate',
      'fixture:failure',
      10,
      60_000,
      onError
    );
    expect(transport).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]?.[0]).toMatchObject({ key: '[redacted]' });
    expect(stub.fetch).not.toHaveBeenCalled();
  });
});
