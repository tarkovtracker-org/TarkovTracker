// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import type { H3Event } from 'h3';
const { admin, request, read } = vi.hoisted(() => ({
  admin: vi.fn(),
  request: vi.fn(),
  read: vi.fn(),
}));
mockNuxtImport('useRuntimeConfig', () => () => ({
  supabaseUrl: 'https://example.invalid',
  supabaseServiceKey: 'fake',
}));
vi.mock('h3', async (importOriginal) => ({
  ...(await importOriginal<typeof import('h3')>()),
  readBody: read,
  setResponseHeader: vi.fn(),
}));
vi.mock('@/server/utils/adminSupabase', () => ({
  adminSupabaseFetch: request,
  getIsAdmin: admin,
  normalizeSupabaseUrl: (url: string) => url,
}));
const body = {
  action: 'extend',
  user: '00000000-0000-4000-8000-000000000712',
  previous: '2027-12-19T00:00:00Z',
  days: 30,
  reason: 'Season delayed',
};
async function invoke(payload: object, actor = 'admin') {
  read.mockResolvedValue(payload);
  const { default: handler } = await import('@/server/api/admin/season-pass.post');
  return handler({ context: { auth: { user: { id: actor } } } } as unknown as H3Event);
}
describe('season pass admin route', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    admin.mockResolvedValue(true);
  });
  it('requires a signed in admin', async () => {
    await expect(invoke(body, '')).rejects.toMatchObject({ statusCode: 401 });
    admin.mockResolvedValue(false);
    await expect(invoke({ action: 'list' })).rejects.toMatchObject({ statusCode: 403 });
    expect(request).not.toHaveBeenCalled();
  });
  it.each([
    { user: 'bad' },
    { action: 'bad' },
    { days: 0 },
    { days: 1.5 },
    { days: 366 },
    { reason: ' ' },
    { reason: 12 },
    { previous: 'invalid' },
  ])('refuses invalid inputs %o', async (change) => {
    await expect(invoke({ ...body, ...change })).rejects.toMatchObject({ statusCode: 400 });
    expect(request).not.toHaveBeenCalled();
  });
  it('returns the review queue', async () => {
    request.mockResolvedValue([]);
    await expect(invoke({ action: 'list' })).resolves.toEqual([]);
  });
  it('uses the authenticated actor and handles stale updates', async () => {
    request.mockResolvedValueOnce(null).mockResolvedValueOnce('2028-01-18');
    await expect(invoke(body)).rejects.toMatchObject({ statusCode: 409 });
    await expect(invoke({ ...body, actor: 'other' })).resolves.toEqual({ cap: '2028-01-18' });
    expect(JSON.parse(request.mock.calls[1]![3].body)).toEqual({
      p_actor: 'admin',
      p_user: body.user,
      p_previous: body.previous,
      p_days: 30,
      p_reason: body.reason,
    });
  });
});
