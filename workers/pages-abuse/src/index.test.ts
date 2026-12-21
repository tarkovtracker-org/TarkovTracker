import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import worker from './index';
import {
  consumeSharedRateLimitWithReset,
  createSharedCacheHandle,
} from '@/server/utils/sharedEdgeStore';
const fixture = (success = true) => {
  const limiter = () => ({ limit: vi.fn().mockResolvedValue({ success }) });
  const env = { PROFILE: limiter(), TEAM: limiter(), NAMES: limiter() };
  const fetch = vi.fn((request: Request) => worker.fetch(request, env));
  const durable = vi.fn(async () => Response.json({ allowed: false, resetAt: 1234 }));
  const namespace = { idFromName: vi.fn(), get: () => ({ fetch: durable }) };
  const event = { context: { cloudflare: { env: { PAGES_ABUSE: { fetch } } } } };
  const handle = createSharedCacheHandle(undefined, namespace, event);
  const onError = vi.fn();
  const consume = (prefix: string, key: string, limit = 120, windowMs = 60_000) =>
    consumeSharedRateLimitWithReset(handle, prefix, key, limit, windowMs, onError);
  return { consume, durable, env, fetch, onError, namespace };
};
describe('private Pages abuse service', () => {
  it.each([
    ['shared-profile-rate', 'shared-profile:ip:client', 'PROFILE'],
    ['team-members-rate', 'team-members:ip:client', 'TEAM'],
    ['tarkov-dev-account-names-rate', 'names:ip:client', 'NAMES'],
  ] as const)('uses only the %s IP bucket for both outcomes', async (prefix, key, bucket) => {
    for (const allowed of [true, false]) {
      const { consume, durable, env } = fixture(allowed);
      expect(await consume(prefix, key)).toEqual({ allowed, resetAt: null });
      expect(env[bucket].limit).toHaveBeenCalledExactlyOnceWith({ key });
      expect(durable).not.toHaveBeenCalled();
    }
  });
  it.each([
    ['shared-profile-rate', 'shared-profile:requester:user:target:pvp', 120, 60_000],
    ['team-members-rate', 'team-members:user:team:id', 120, 60_000],
    ['shared-profile-rate', 'shared-profile:ip:test', 119, 60_000],
    ['team-members-rate', 'team-members:ip:test', 121, 60_000],
    ['tarkov-dev-account-names-rate', 'names:ip:test', 20, 60_000],
    ['tarkov-dev-account-names-hourly-rate', 'names:ip:test', 100, 3_600_000],
    ['shared-profile-rate', 'shared-profile:ip:test', 120, 3_600_000],
    ['progress-logs-rate', 'names:ip:test', 120, 60_000],
  ] as const)('preserves DO policy for %s / %s / %i / %i', async (prefix, key, limit, windowMs) => {
    const { consume, durable, fetch, namespace } = fixture();
    expect(await consume(prefix, key, limit, windowMs)).toEqual({ allowed: false, resetAt: 1234 });
    expect(fetch).not.toHaveBeenCalled();
    expect(namespace.idFromName).toHaveBeenCalledWith(`${prefix}:${key}`);
    expect(durable).toHaveBeenCalledWith(
      'https://rate-limit',
      expect.objectContaining({
        body: JSON.stringify({ limit, windowSec: windowMs / 1000 }),
      })
    );
  });
  it.each(['rejected', 'invalid', 'unavailable'])('falls back on %s responses', async (failure) => {
    const { consume, fetch, onError, durable } = fixture();
    if (failure === 'rejected') fetch.mockRejectedValueOnce(new Error('unavailable'));
    if (failure === 'invalid') fetch.mockResolvedValueOnce(Response.json({ success: 'false' }));
    if (failure === 'unavailable') fetch.mockResolvedValueOnce(new Response(null, { status: 503 }));
    expect(await consume('team-members-rate', 'team-members:ip:test')).toEqual({
      allowed: false,
      resetAt: 1234,
    });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(durable).toHaveBeenCalledTimes(1);
  });
  it('rejects unsupported service requests without spending allowance', async () => {
    const { env, fetch } = fixture();
    expect((await fetch(new Request('https://pages-abuse/team'))).status).toBe(404);
    expect((await fetch(new Request('https://pages-abuse/other', { method: 'POST' }))).status).toBe(
      404
    );
    expect((await fetch(new Request('https://pages-abuse/team', { method: 'POST' }))).status).toBe(
      400
    );
    expect(env.TEAM.limit).not.toHaveBeenCalled();
  });
  it('keeps native bindings private and distinct from api-gateway', () => {
    const config = readFileSync('workers/pages-abuse/wrangler.toml', 'utf8');
    expect(config).toContain('workers_dev = false');
    expect(config).toContain('preview_urls = false');
    expect(config).not.toMatch(/^routes?\s*=/m);
    expect([...config.matchAll(/namespace_id = "(\d+)"/g)].map((m) => m[1])).toEqual([
      '1002',
      '1003',
      '1004',
    ]);
    expect(config.match(/limit = 120, period = 60/g)).toHaveLength(3);
  });
});
