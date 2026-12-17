import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@/server/utils/logger', () => ({
  createLogger: () => ({ error: vi.fn(), warn: vi.fn() }),
}));
const fetchMock = vi.fn();
const HOSTNAME = 'tarkovtracker.org';
const withPrototype = (prototype: object, own: object) =>
  Object.assign(Object.create(prototype) as object, own);
describe('verifyTurnstileToken siteverify payload shape', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const verify = async (payload: unknown, allowedHostnames = [HOSTNAME]) => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => payload });
    const { verifyTurnstileToken } = await import('@/server/utils/turnstile');
    return verifyTurnstileToken({ secretKey: 'secret', token: 'token', allowedHostnames });
  };
  it.each([
    { label: 'without optional fields', payload: { success: true }, allowed: [] },
    {
      label: 'with a hostname',
      payload: { success: true, hostname: HOSTNAME },
      allowed: [HOSTNAME],
    },
    {
      label: 'with string error codes',
      payload: { success: true, hostname: HOSTNAME, 'error-codes': ['x'] },
      allowed: [HOSTNAME],
    },
    {
      label: 'with empty error codes',
      payload: { success: true, hostname: HOSTNAME, 'error-codes': [] },
      allowed: [HOSTNAME],
    },
    {
      label: 'with unknown fields',
      payload: { success: true, hostname: HOSTNAME, action: 7, cdata: null },
      allowed: [HOSTNAME],
    },
  ])('accepts a successful payload $label', async ({ payload, allowed }) => {
    await expect(verify(payload, allowed)).resolves.toEqual({ ok: true });
  });
  it.each([
    ['an array', Object.assign([], { success: true, hostname: HOSTNAME })],
    ['a function', Object.assign(() => undefined, { success: true, hostname: HOSTNAME })],
    ['a string', 'success'],
    ['a number', 1],
    ['a non-boolean success', { success: 'true', hostname: HOSTNAME }],
    ['an undefined success', { success: undefined, hostname: HOSTNAME }],
    ['a non-string hostname', { success: true, hostname: [HOSTNAME] }],
    ['an undefined hostname', { success: true, hostname: undefined }],
    ['non-array error codes', { success: true, hostname: HOSTNAME, 'error-codes': 'x' }],
    ['mixed error codes', { success: true, hostname: HOSTNAME, 'error-codes': ['x', 1] }],
    ['an inherited invalid field', withPrototype({ hostname: 42 }, { success: true })],
  ])('rejects a payload that is %s as an invalid token', async (_label, payload) => {
    await expect(verify(payload, [])).resolves.toEqual({ ok: false, reason: 'invalid-token' });
  });
  it('checks the hostname only after the payload shape is valid', async () => {
    await expect(verify({ success: true, hostname: 'evil.test' })).resolves.toEqual({
      ok: false,
      reason: 'hostname-mismatch',
    });
    await expect(
      verify({ success: true, hostname: 'evil.test', 'error-codes': [false] })
    ).resolves.toEqual({ ok: false, reason: 'invalid-token' });
  });
});
