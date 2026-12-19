// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabasePlugin } from '@/types/supabase-plugin';
import { createDeferred } from '#tests/test-helpers/createDeferred';
type RealtimeSessionReader = () => Promise<{
  accessToken: string;
  isCurrent: () => boolean;
} | null>;
type AuthCallback = (event: string, session: unknown) => void;
const runtimeConfig = vi.hoisted(() => ({
  public: {
    supabaseAnonKey: 'test-anon-key' as unknown,
    supabaseUrl: 'https://test.supabase.co' as unknown,
  },
}));
const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  hasSupabaseAuthSessionHint: vi.fn(() => false),
  installRealtimeVisibility: vi.fn((_transport: unknown, _read: RealtimeSessionReader) => () => {}),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
  offlineFallback: vi.fn(() => true),
}));
mockNuxtImport('useRuntimeConfig', () => () => runtimeConfig);
vi.mock('@supabase/supabase-js', () => ({ createClient: mocks.createClient }));
vi.mock('@/utils/runtimeConfig', () => ({
  shouldUseOfflineSupabaseFallback: mocks.offlineFallback,
}));
vi.mock('@/utils/logger', () => ({ logger: mocks.logger }));
vi.mock('@/utils/clientStorage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/clientStorage')>()),
  hasSupabaseAuthSessionHint: mocks.hasSupabaseAuthSessionHint,
}));
vi.mock('@/utils/realtime/channel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/realtime/channel')>()),
  installRealtimeVisibility: mocks.installRealtimeVisibility,
}));
const MISSING_CONFIG = '[Supabase] Missing SUPABASE_URL or SUPABASE_ANON_KEY';
const offlineNotice = (target: string) =>
  `${MISSING_CONFIG}. Running in offline mode for ${target}. Set SUPABASE_URL and SUPABASE_ANON_KEY to enable auth and sync.`;
const createSession = (userId: string, accessToken: string | null = `token-${userId}`) => ({
  access_token: accessToken ?? undefined,
  user: { app_metadata: {}, id: userId, user_metadata: {} },
});
let authCallback: AuthCallback | null = null;
const installClient = (getSession: ReturnType<typeof vi.fn>) => {
  mocks.createClient.mockReturnValue({
    auth: {
      getSession,
      onAuthStateChange: vi.fn((callback: AuthCallback) => {
        authCallback = callback;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
    realtime: { connect: vi.fn(), setAuth: vi.fn() },
    removeAllChannels: vi.fn().mockResolvedValue([]),
  });
};
const startPlugin = async () => {
  const plugin = (await import('@/plugins/supabase.client')).default;
  let resolved = false;
  const setup = Promise.resolve(
    plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])
  ).then((value) => {
    resolved = true;
    return (value as { provide: { supabase: SupabasePlugin } } | undefined)?.provide.supabase;
  });
  // Tests that expect a rejection attach their handler after the flush.
  setup.catch(() => undefined);
  await flushPromises();
  await flushPromises();
  return { isResolved: () => resolved, setup };
};
describe('supabase plugin start-up', () => {
  beforeEach(() => {
    vi.resetModules();
    authCallback = null;
    runtimeConfig.public.supabaseAnonKey = 'test-anon-key';
    runtimeConfig.public.supabaseUrl = 'https://test.supabase.co';
    mocks.offlineFallback.mockReturnValue(true);
    mocks.hasSupabaseAuthSessionHint.mockReturnValue(false);
    window.history.replaceState(null, '', '/');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    window.history.replaceState(null, '', '/');
  });
  it.each([
    ['a missing URL', '', 'test-anon-key'],
    ['a missing key', 'https://test.supabase.co', ''],
    ['blank values', '  ', '  '],
    ['undefined values', undefined, undefined],
  ])('runs offline for development with %s', async (_label, supabaseUrl, supabaseAnonKey) => {
    runtimeConfig.public.supabaseUrl = supabaseUrl;
    runtimeConfig.public.supabaseAnonKey = supabaseAnonKey;
    const supabase = await (await startPlugin()).setup;
    expect(supabase?.isOfflineMode).toBe(true);
    expect(supabase?.canStartGuestProgress).toBe(true);
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.offlineFallback).toHaveBeenCalledWith({
      hostname: window.location.hostname,
      isProduction: false,
    });
    expect(mocks.logger.warn).toHaveBeenCalledWith(offlineNotice('development'));
    expect(mocks.logger.error).not.toHaveBeenCalled();
  });
  it('names preview deployments in the production offline notice', async () => {
    vi.stubEnv('PROD', true);
    runtimeConfig.public.supabaseUrl = '';
    const supabase = await (await startPlugin()).setup;
    expect(supabase?.isOfflineMode).toBe(true);
    expect(mocks.offlineFallback).toHaveBeenCalledWith({
      hostname: window.location.hostname,
      isProduction: true,
    });
    expect(mocks.logger.warn).toHaveBeenCalledWith(offlineNotice('this preview deployment'));
  });
  it('exposes preview sign-in only on the allowed offline fallback', async () => {
    runtimeConfig.public.supabaseUrl = '';
    const offline = await (await startPlugin()).setup;
    expect(offline?.user.loggedIn).toBe(false);
    try {
      expect(offline?.signInAsPreviewAccount).toBeTypeOf('function');
      await offline?.signInAsPreviewAccount?.();
      expect(offline?.user.loggedIn).toBe(true);
      runtimeConfig.public.supabaseUrl = 'https://test.supabase.co';
      installClient(vi.fn().mockResolvedValue({ data: { session: null }, error: null }));
      const configured = await (await startPlugin()).setup;
      expect(configured?.user.loggedIn).toBe(false);
      expect(configured?.signInAsPreviewAccount).toBeUndefined();
      expect(configured?.resetPreviewAccountData).toBeUndefined();
    } finally {
      await offline?.signOut();
    }
  });
  it('logs and throws when the offline fallback is not allowed', async () => {
    mocks.offlineFallback.mockReturnValue(false);
    runtimeConfig.public.supabaseAnonKey = '';
    const { setup } = await startPlugin();
    await expect(setup).rejects.toThrow(new Error(MISSING_CONFIG));
    expect(mocks.logger.error).toHaveBeenCalledWith(MISSING_CONFIG);
    expect(mocks.logger.warn).not.toHaveBeenCalled();
  });
  it('trims the configured URL and key', async () => {
    runtimeConfig.public.supabaseUrl = '  https://test.supabase.co  ';
    runtimeConfig.public.supabaseAnonKey = '  test-anon-key  ';
    installClient(vi.fn().mockResolvedValue({ data: { session: null }, error: null }));
    await (
      await startPlugin()
    ).setup;
    await flushPromises();
    expect(mocks.createClient).toHaveBeenCalledWith(
      'https://test.supabase.co',
      'test-anon-key',
      expect.any(Object)
    );
  });
  it.each([
    ['an OAuth error query', '/auth/callback?error=access_denied'],
    ['an OAuth hash token', '/#access_token=hash-token'],
    ['an OAuth hash error', '/#error=server_error'],
  ])('waits for the session with %s without reading the session hint', async (_label, url) => {
    window.history.replaceState(null, '', url);
    const session = createDeferred<{ data: { session: null }; error: null }>();
    installClient(vi.fn(() => session.promise));
    const { isResolved, setup } = await startPlugin();
    expect(isResolved()).toBe(false);
    session.resolve({ data: { session: null }, error: null });
    await expect(setup).resolves.toMatchObject({ canStartGuestProgress: false });
    expect(mocks.hasSupabaseAuthSessionHint).not.toHaveBeenCalled();
  });
  it('waits for the session when a stored session hint exists', async () => {
    mocks.hasSupabaseAuthSessionHint.mockReturnValue(true);
    const session = createDeferred<{ data: { session: null }; error: null }>();
    installClient(vi.fn(() => session.promise));
    const { isResolved, setup } = await startPlugin();
    expect(isResolved()).toBe(false);
    session.resolve({ data: { session: null }, error: null });
    await expect(setup).resolves.toMatchObject({
      sessionHydrated: true,
      canStartGuestProgress: false,
    });
    expect(mocks.hasSupabaseAuthSessionHint).toHaveBeenCalledTimes(1);
  });
  it('initializes in the background without callback parameters or a session hint', async () => {
    const session = createDeferred<{ data: { session: null }; error: null }>();
    installClient(vi.fn(() => session.promise));
    const { isResolved, setup } = await startPlugin();
    expect(isResolved()).toBe(true);
    await expect(setup).resolves.toMatchObject({
      sessionHydrated: false,
      canStartGuestProgress: true,
    });
    expect(mocks.hasSupabaseAuthSessionHint).toHaveBeenCalledTimes(1);
    session.resolve({ data: { session: null }, error: null });
  });
  it('still hydrates a session that appears after guest startup', async () => {
    const session = createDeferred<{
      data: { session: ReturnType<typeof createSession> };
      error: null;
    }>();
    installClient(vi.fn(() => session.promise));
    const supabase = await (await startPlugin()).setup;
    expect(supabase).toMatchObject({ canStartGuestProgress: true, sessionHydrated: false });
    session.resolve({ data: { session: createSession('late-user') }, error: null });
    await flushPromises();
    expect(supabase).toMatchObject({ sessionHydrated: true, user: { id: 'late-user' } });
  });
  it('initializes in the background when the session hint cannot be read', async () => {
    const error = new Error('storage denied');
    mocks.hasSupabaseAuthSessionHint.mockImplementation(() => {
      throw error;
    });
    installClient(vi.fn(() => new Promise(() => {})));
    const { isResolved, setup } = await startPlugin();
    expect(isResolved()).toBe(true);
    await expect(setup).resolves.toMatchObject({ canStartGuestProgress: false });
    expect(mocks.logger.warn).toHaveBeenCalledWith(
      '[Supabase] Could not inspect localStorage for session hint',
      error
    );
  });
  it.each([
    ['the OAuth callback path', '/auth/callback?code=oauth-code'],
    ['a Discord link return', '/settings?discord_linked=1&code=oauth-code'],
  ])(
    'exchanges an OAuth code from %s in the background without reading the session hint',
    async (_label, url) => {
      window.history.replaceState(null, '', url);
      installClient(vi.fn(() => new Promise(() => {})));
      const { isResolved, setup } = await startPlugin();
      expect(isResolved()).toBe(true);
      await expect(setup).resolves.toMatchObject({ canStartGuestProgress: false });
      expect(mocks.hasSupabaseAuthSessionHint).not.toHaveBeenCalled();
    }
  );
});
describe('supabase plugin realtime session reader', () => {
  beforeEach(() => {
    vi.resetModules();
    authCallback = null;
    runtimeConfig.public.supabaseAnonKey = 'test-anon-key';
    runtimeConfig.public.supabaseUrl = 'https://test.supabase.co';
    mocks.hasSupabaseAuthSessionHint.mockReturnValue(true);
    window.history.replaceState(null, '', '/');
  });
  const startSignedIn = async (getSession: ReturnType<typeof vi.fn>) => {
    installClient(getSession);
    const supabase = await (await startPlugin()).setup;
    const readSession = mocks.installRealtimeVisibility.mock.calls[0]?.[1];
    if (!readSession) throw new Error('Expected a realtime session reader');
    return { readSession, supabase };
  };
  it('returns the owner session token while the owner stays signed in', async () => {
    const getSession = vi
      .fn()
      .mockResolvedValue({ data: { session: createSession('user-1') }, error: null });
    const { readSession, supabase } = await startSignedIn(getSession);
    expect(supabase?.user.id).toBe('user-1');
    const session = await readSession();
    expect(session?.accessToken).toBe('token-user-1');
    expect(session?.isCurrent()).toBe(true);
    authCallback?.('SIGNED_IN', createSession('user-2'));
    expect(supabase?.user.id).toBe('user-2');
    expect(session?.isCurrent()).toBe(false);
  });
  it('stops being current after a sign-out event', async () => {
    const getSession = vi
      .fn()
      .mockResolvedValue({ data: { session: createSession('user-1') }, error: null });
    const { readSession } = await startSignedIn(getSession);
    const session = await readSession();
    authCallback?.('SIGNED_OUT', null);
    authCallback?.('SIGNED_IN', createSession('user-1'));
    expect(session?.isCurrent()).toBe(false);
  });
  const signedInAsUser1 = () =>
    vi.fn().mockResolvedValue({ data: { session: createSession('user-1') }, error: null });
  it.each([
    ['no session', null],
    ['a session without an access token', createSession('user-1', null)],
    ['an empty access token', createSession('user-1', '')],
    ['another account session', createSession('user-2')],
  ])('returns null for %s', async (_label, readResult) => {
    const getSession = signedInAsUser1();
    const { readSession, supabase } = await startSignedIn(getSession);
    expect(supabase?.user.id).toBe('user-1');
    getSession.mockResolvedValue({ data: { session: readResult }, error: null });
    await expect(readSession()).resolves.toBeNull();
    expect(supabase?.user.id).toBe('user-1');
  });
  it('rejects with a session read error', async () => {
    const error = new Error('read failed');
    const getSession = signedInAsUser1();
    const { readSession } = await startSignedIn(getSession);
    getSession.mockResolvedValue({ data: { session: null }, error });
    await expect(readSession()).rejects.toBe(error);
  });
});
