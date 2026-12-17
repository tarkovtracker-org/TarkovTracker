import { afterEach, describe, expect, it, vi } from 'vitest';
import { lookupSupabaseAuthUser, normalizeAuthSupabaseUrl } from '@/server/utils/supabaseAuthUser';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const request = {
  authHeader: 'Bearer token-123',
  supabaseAnonKey: 'anon-key',
  supabaseUrl: 'https://project.supabase.co',
  timeoutMessage: 'Timed out while validating auth token',
  timeoutMs: 1000,
};
const stubFetch = (response: Response | Promise<Response>) => {
  const fetchMock = vi.fn(() => response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};
describe('normalizeAuthSupabaseUrl', () => {
  it.each(['localhost', '127.0.0.1', '[::1]'])('allows HTTP on %s only in development', (host) => {
    const origin = `http://${host}:54321`;
    expect(normalizeAuthSupabaseUrl(origin + '/?local=true#test', true)).toBe(origin);
    expect(normalizeAuthSupabaseUrl(origin, false)).toBe('');
  });
  it.each([
    'http://localhost.example.com',
    'http://localhost@example.org',
    'http://user@localhost',
  ])('rejects %s even in development', (url) => {
    expect(normalizeAuthSupabaseUrl(url, true)).toBe('');
  });
});
describe('lookupSupabaseAuthUser', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('normalizes the configured URL before appending the Auth path', async () => {
    const fetchMock = stubFetch(new Response('{}'));
    await lookupSupabaseAuthUser({
      ...request,
      supabaseUrl: 'https://project.supabase.co/base////?extra=true#fragment',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://project.supabase.co/base/auth/v1/user',
      expect.anything()
    );
  });
  it.each(['', 'invalid', 'http://project.supabase.co'])(
    'rejects invalid Supabase URL %s without fetching',
    async (supabaseUrl) => {
      const fetchMock = stubFetch(new Response('{}'));
      await expect(lookupSupabaseAuthUser({ ...request, supabaseUrl })).rejects.toMatchObject({
        statusCode: 500,
      });
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );
  it('sends the bearer token and anon key to the Supabase Auth user endpoint', async () => {
    const fetchMock = stubFetch(new Response(JSON.stringify({ id: USER_ID }), { status: 200 }));
    await expect(lookupSupabaseAuthUser(request)).resolves.toEqual({
      ok: true,
      status: 200,
      userId: USER_ID,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://project.supabase.co/auth/v1/user',
      expect.objectContaining({
        headers: { Authorization: 'Bearer token-123', apikey: 'anon-key' },
      })
    );
  });
  it('returns no user and the status when Supabase Auth rejects the token', async () => {
    stubFetch(new Response('{"msg":"invalid JWT"}', { status: 401 }));
    await expect(lookupSupabaseAuthUser(request)).resolves.toEqual({
      ok: false,
      status: 401,
      userId: null,
    });
  });
  it('returns no user when the returned id is missing or not a UUID', async () => {
    stubFetch(new Response(JSON.stringify({ id: 'not-a-uuid' }), { status: 200 }));
    await expect(lookupSupabaseAuthUser(request)).resolves.toMatchObject({ userId: null });
    stubFetch(new Response(JSON.stringify({}), { status: 200 }));
    await expect(lookupSupabaseAuthUser(request)).resolves.toMatchObject({ userId: null });
  });
  it('throws a 504 when Supabase Auth does not answer in time', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () =>
              reject(new DOMException('aborted', 'AbortError'))
            );
          })
      )
    );
    await expect(lookupSupabaseAuthUser({ ...request, timeoutMs: 5 })).rejects.toMatchObject({
      statusCode: 504,
      statusMessage: 'Timed out while validating auth token',
    });
  });
});
