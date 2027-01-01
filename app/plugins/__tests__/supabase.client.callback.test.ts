// @vitest-environment happy-dom
// Runs the real Supabase client: it refreshes stored sessions before exchanging a code, which a
// mocked client cannot show.
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toRaw } from 'vue';
import type { SupabasePlugin } from '@/types/supabase-plugin';
import '@supabase/supabase-js';
const { loggerMock } = vi.hoisted(() => ({
  loggerMock: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
mockNuxtImport('useRuntimeConfig', () => () => ({
  public: { supabaseAnonKey: 'test-anon-key', supabaseUrl: 'https://test.supabase.co' },
}));
vi.mock('@/utils/logger', () => ({ logger: loggerMock }));
const STORAGE_KEY = 'sb-test-auth-token';
const CALLBACK_PATHS = [
  '/auth/callback?code=oauth-code',
  '/settings?discord_linked=1&code=oauth-code',
];
const createSession = (userId: string, secondsLeft: number) => {
  const expiresAt = Math.floor(Date.now() / 1000) + secondsLeft;
  return {
    access_token: `header.${btoa(JSON.stringify({ exp: expiresAt, sub: userId }))}.signature`,
    refresh_token: `refresh-${userId}`,
    token_type: 'bearer',
    expires_in: secondsLeft,
    expires_at: expiresAt,
    user: { id: userId, aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' },
  };
};
type StoredSession = ReturnType<typeof createSession>;
const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
const authError = (code: string) => jsonResponse({ code, message: code }, 400);
const storeSession = (session: StoredSession) =>
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
const storedUserId = () =>
  (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as StoredSession | null)?.user.id;
type SdkAuth = {
  _notifyAllSubscribers: (event: string, session: unknown, broadcast: boolean) => Promise<void>;
};
/** Delivers an event the way the SDK does when another tab or popup signs in. */
const announceFromAnotherTab = async (supabase: SupabasePlugin, session: StoredSession) => {
  // The plugin provides a stub until the real client has loaded.
  const auth = await vi.waitFor(() => {
    const client = toRaw(supabase.client).auth as unknown as SdkAuth;
    expect(client._notifyAllSubscribers).toBeTypeOf('function');
    return client;
  });
  await auth._notifyAllSubscribers('SIGNED_IN', session, false);
};
describe('OAuth code callback with the real Supabase client', () => {
  const refresh = vi.fn<() => Promise<Response>>();
  const exchange = vi.fn<() => Promise<Response>>();
  const startPlugin = async (path: string): Promise<SupabasePlugin> => {
    window.history.replaceState(null, '', path);
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.(
      {} as Parameters<NonNullable<typeof plugin.setup>>[0]
    )) as unknown as { provide: { supabase: SupabasePlugin } };
    return result.provide.supabase;
  };
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    localStorage.setItem(`${STORAGE_KEY}-code-verifier`, JSON.stringify('verifier'));
    exchange
      .mockReset()
      .mockImplementation(async () => jsonResponse(createSession('callback-user', 3600)));
    refresh.mockReset();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => (String(url).includes('grant_type=pkce') ? exchange() : refresh()))
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
  });
  it.each(CALLBACK_PATHS)(
    'signs in on %s while the stored session cannot refresh',
    async (path) => {
      refresh.mockReturnValue(new Promise(() => {}));
      storeSession(createSession('previous-user', -60));
      const supabase = await startPlugin(path);
      void supabase.ready().catch(() => undefined);
      await vi.waitFor(() => expect(supabase.user.id).toBe('callback-user'));
      expect(refresh).not.toHaveBeenCalled();
      expect(storedUserId()).toBe('callback-user');
    }
  );
  it('keeps the code verifier when the stored session was revoked', async () => {
    refresh.mockImplementation(async () => authError('refresh_token_not_found'));
    storeSession(createSession('previous-user', -60));
    const supabase = await startPlugin(CALLBACK_PATHS[0]!);
    await supabase.ready();
    expect(supabase.user.id).toBe('callback-user');
  });
  it('accepts a later sign-in after the code exchange fails', async () => {
    exchange.mockImplementation(async () => authError('flow_state_expired'));
    storeSession(createSession('previous-user', 3600));
    const supabase = await startPlugin(CALLBACK_PATHS[1]!);
    await announceFromAnotherTab(supabase, createSession('previous-user', 3600));
    expect(supabase.user.loggedIn).toBe(false);
    await expect(supabase.ready()).rejects.toMatchObject({ message: 'flow_state_expired' });
    expect(storedUserId()).toBe('previous-user');
    const { data } = await toRaw(supabase.client).auth.getSession();
    expect(data.session?.user.id).toBe('previous-user');
    await announceFromAnotherTab(supabase, createSession('popup-user', 3600));
    expect(supabase.user.id).toBe('popup-user');
  });
});
