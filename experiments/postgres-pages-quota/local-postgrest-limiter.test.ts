import { describe, expect, it, vi } from 'vitest';
import {
  consumeSharedRateLimitWithReset,
  createSharedCacheHandle,
  type SharedRateLimitNamespace,
} from '@/server/utils/sharedEdgeStore';
import { createLocalPostgrestLimiter } from './local-postgrest-limiter';

const reset = '2026-12-21T09:00:00.000Z';
const opts = {
  origin: 'http://127.0.0.1:3000',
  authorization: 'Bearer lab-only-fixture',
  hmacKey: new Uint8Array(32).fill(7),
};
function checkNamespace(limiter: SharedRateLimitNamespace, key: string, onError = vi.fn()) {
  return consumeSharedRateLimitWithReset(
    { ...createSharedCacheHandle('https://example.invalid', limiter), cache: null },
    'progress-diagnostics-rate',
    key,
    10,
    60_000,
    onError
  );
}
describe('disposable PostgREST Pages quota transport', () => {
  it('preserves deny and reset, sends one credentialed pseudonymous RPC', async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json([{ allowed: false, remaining: 0, reset_at: reset }]));
    const limiter = await createLocalPostgrestLimiter({ ...opts, transport });
    const onError = vi.fn();
    const result = await checkNamespace(limiter, 'progress-diagnostics:ip:192.0.2.5', onError);
    expect(result).toEqual({ allowed: false, resetAt: Date.parse(reset) });
    expect(onError).not.toHaveBeenCalled();
    expect(transport).toHaveBeenCalledTimes(1);
    const [url, init] = transport.mock.calls[0]!;
    expect(String(url)).toBe('http://127.0.0.1:3000/rpc/consume_pages_quota');
    expect(init).toMatchObject({
      method: 'POST',
      redirect: 'error',
      signal: expect.any(AbortSignal),
    });
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toEqual({
      p_scope: 'progress-diagnostics-rate',
      p_subject_key: expect.stringMatching(/^[0-9a-f]{64}$/),
      p_limit: 10,
      p_window_seconds: 60,
    });
    expect(String(init?.body)).not.toContain('192.0.2.5');
  });

  it('reports ambiguous response to the facade before its local-only compatibility fallback', async () => {
    const transport = vi.fn<typeof fetch>().mockRejectedValue(new Error('sensitive fixture error'));
    const limiter = await createLocalPostgrestLimiter({ ...opts, transport });
    const onError = vi.fn();
    // A normal route can use the existing local fallback. A diagnostics route
    // also checks its error callback and therefore does not dispatch on failure.
    const result = await checkNamespace(limiter, 'diagnostics:ip:192.0.2.18', onError);
    expect(result.allowed).toBe(true);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]?.[0]?.error?.message).toBe('rate limiter responded 503');
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('rejects non-loopback targets and anomalous response without retry', async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json([{ allowed: false, remaining: 3, reset_at: reset }]));
    await expect(
      createLocalPostgrestLimiter({ ...opts, origin: 'https://example.invalid', transport })
    ).rejects.toThrow('loopback');
    expect(transport).not.toHaveBeenCalled();
    const local = await createLocalPostgrestLimiter({ ...opts, transport });
    const onError = vi.fn();
    await checkNamespace(local, 'diagnostics:ip:192.0.2.27', onError);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(transport).toHaveBeenCalledTimes(1);
  });
});
