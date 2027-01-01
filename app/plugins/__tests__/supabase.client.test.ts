// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readLastUsedSignIn, stageRedirectSignIn } from '@/utils/lastUsedSignIn';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import type { SupabasePlugin } from '@/types/supabase-plugin';
import { createDeferred } from '#tests/test-helpers/createDeferred';
const runtimeConfig = {
  public: {
    supabaseAnonKey: 'test-anon-key',
    supabaseUrl: 'https://test.supabase.co',
  },
};
const { loggerMock, mockCreateClient, offlineFallbackMock } = vi.hoisted(() => ({
  loggerMock: {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
  mockCreateClient: vi.fn(),
  offlineFallbackMock: vi.fn(() => true),
}));
mockNuxtImport('useRuntimeConfig', () => () => runtimeConfig);
vi.mock('@supabase/supabase-js', () => ({
  createClient: mockCreateClient,
}));
vi.mock('@/utils/runtimeConfig', () => ({
  shouldUseOfflineSupabaseFallback: offlineFallbackMock,
}));
vi.mock('@/utils/logger', () => ({
  logger: loggerMock,
}));
type MockAuthStateChangeCallback = (
  event: string,
  session: { user?: { id?: string } } | null
) => void;
type SupabasePluginProvide = {
  provide: {
    supabase: SupabasePlugin;
  };
};
// flushPlugin calls flushPromises twice to drain nested microtasks/promises from plugin lifecycle work.
const flushPlugin = async () => {
  await flushPromises();
  await flushPromises();
};
const stubAuthSubscription = () => ({
  data: {
    subscription: {
      unsubscribe: vi.fn(),
    },
  },
});
const mockAuthClient = (auth: Record<string, unknown>) => {
  mockCreateClient.mockReturnValue({
    auth: {
      onAuthStateChange: vi.fn(() => stubAuthSubscription()),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
      ...auth,
    },
  });
};
const createSession = (userId: string | null) => {
  if (!userId) {
    return null;
  }
  return {
    user: {
      app_metadata: {},
      id: userId,
      user_metadata: {},
    },
  };
};
const createClientMock = (initialUserId: string) => {
  let authStateChangeCallback: MockAuthStateChangeCallback | null = null;
  const signInWithOAuth = vi.fn().mockResolvedValue({
    data: {
      provider: 'github',
      url: null,
    },
    error: null,
  });
  const signOut = vi.fn().mockResolvedValue({ error: null });
  const getSession = vi.fn().mockResolvedValue({
    data: { session: createSession(initialUserId) },
  });
  const removeAllChannels = vi.fn().mockResolvedValue([]);
  mockCreateClient.mockReturnValue({
    removeAllChannels,
    realtime: {
      connect: vi.fn(),
      disconnect: vi.fn().mockResolvedValue(undefined),
      getChannels: vi.fn(() => []),
    },
    auth: {
      getSession,
      onAuthStateChange: vi.fn((callback: MockAuthStateChangeCallback) => {
        authStateChangeCallback = callback;
        return stubAuthSubscription();
      }),
      signInWithOAuth,
      signOut,
    },
  });
  return {
    getAuthStateChangeCallback: () => authStateChangeCallback,
    getSession,
    removeAllChannels,
    signInWithOAuth,
    signOut,
  };
};
const sessionChanged = { name: 'SupabaseSessionChangedError' };
type CreatedAuthOptions = {
  storage: { getItem: (key: string) => string | null };
  storageKey: string;
};
const createdAuthOptions = (): CreatedAuthOptions =>
  (mockCreateClient.mock.calls.at(-1)?.[2] as { auth: CreatedAuthOptions }).auth;
describe('supabase plugin', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    offlineFallbackMock.mockReturnValue(true);
    runtimeConfig.public.supabaseAnonKey = 'test-anon-key';
    runtimeConfig.public.supabaseUrl = 'https://test.supabase.co';
    localStorage.setItem('sb-test-auth-token', 'token');
    localStorage.setItem(STORAGE_KEYS.progress, 'progress-state');
    localStorage.setItem(STORAGE_KEYS.preferences, 'preferences-state');
  });
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  it('waits for stored-session hydration before setup resolves', async () => {
    const sessionDeferred = createDeferred<{
      data: { session: ReturnType<typeof createSession> };
    }>();
    mockAuthClient({
      getSession: vi.fn(() => sessionDeferred.promise),
    });
    const plugin = (await import('@/plugins/supabase.client')).default;
    let resolved = false;
    const setupPromise = Promise.resolve(
      plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])
    ).then((value) => {
      resolved = true;
      return value;
    });
    await flushPlugin();
    expect(resolved).toBe(false);
    sessionDeferred.resolve({
      data: {
        session: createSession('user-1'),
      },
    });
    const result = (await setupPromise) as SupabasePluginProvide | undefined;
    expect(result?.provide.supabase.sessionHydrated).toBe(true);
    expect(result?.provide.supabase.user.id).toBe('user-1');
    expect(result?.provide.supabase.user.loggedIn).toBe(true);
    expect(mockCreateClient).toHaveBeenCalledWith(
      'https://test.supabase.co',
      'test-anon-key',
      expect.objectContaining({
        auth: expect.objectContaining({
          detectSessionInUrl: true,
          flowType: 'pkce',
          storageKey: 'sb-test-auth-token',
        }),
      })
    );
  });
  it('keeps a confirmed account on inconclusive null events but honors explicit sign-out', async () => {
    const { getAuthStateChangeCallback } = createClientMock('known-owner');
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0]);
    const supabase = result?.provide?.supabase;
    if (!supabase) throw new Error('Supabase provider was not installed');
    const authEvent = getAuthStateChangeCallback();
    expect(authEvent).not.toBeNull();
    expect(supabase.user.id).toBe('known-owner');
    authEvent!('INITIAL_SESSION', null);
    expect(supabase.user.id).toBe('known-owner');
    expect(supabase.user.loggedIn).toBe(true);
    expect(supabase.sessionHydrated).toBe(true);
    authEvent!('SIGNED_OUT', null);
    expect(supabase.user.id).toBeNull();
    expect(supabase.user.loggedIn).toBe(false);
    expect(supabase.sessionHydrated).toBe(true);
  });
  it('bounds readiness and auth actions when the initial session read never settles', async () => {
    vi.useFakeTimers();
    try {
      const getSession = vi.fn(
        () => new Promise<{ data: { session: ReturnType<typeof createSession> } }>(() => {})
      );
      const signInWithOAuth = vi.fn().mockResolvedValue({
        data: { provider: 'github', url: null },
        error: null,
      });
      mockAuthClient({ getSession, signInWithOAuth });
      const plugin = (await import('@/plugins/supabase.client')).default;
      const setupPromise = plugin.setup?.(
        {} as Parameters<NonNullable<typeof plugin.setup>>[0]
      ) as Promise<SupabasePluginProvide | undefined>;
      await flushPlugin();
      await vi.advanceTimersByTimeAsync(8000);
      const result = await setupPromise;
      const readyPromise = result?.provide.supabase.ready();
      const signInPromise = result?.provide.supabase.signInWithOAuth('github', {
        skipBrowserRedirect: true,
      });
      await vi.advanceTimersByTimeAsync(8000);
      await expect(readyPromise).resolves.toBeNull();
      expect(result?.provide.supabase.sessionHydrated).toBe(false);
      await expect(signInPromise).resolves.toEqual({ provider: 'github', url: null });
      expect(getSession).toHaveBeenCalledTimes(2);
      expect(signInWithOAuth).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
  it('does not re-hydrate the signed-out session when a slow initial read resolves late', async () => {
    vi.useFakeTimers();
    try {
      const sessionDeferred = createDeferred<{
        data: { session: ReturnType<typeof createSession> };
        error: null;
      }>();
      const authStateChangeCallbacks: MockAuthStateChangeCallback[] = [];
      const captureAuthStateChange = (callback: MockAuthStateChangeCallback) => {
        authStateChangeCallbacks.push(callback);
        return stubAuthSubscription();
      };
      const signOut = vi.fn().mockResolvedValue({ error: null });
      const removeAllChannels = vi.fn().mockResolvedValue([]);
      mockCreateClient.mockReturnValue({
        removeAllChannels,
        auth: {
          getSession: vi.fn(() => sessionDeferred.promise),
          onAuthStateChange: vi.fn(captureAuthStateChange),
          signInWithOAuth: vi.fn(),
          signOut,
        },
      });
      const plugin = (await import('@/plugins/supabase.client')).default;
      const setupPromise = plugin.setup?.(
        {} as Parameters<NonNullable<typeof plugin.setup>>[0]
      ) as Promise<SupabasePluginProvide | undefined>;
      await flushPlugin();
      // The stored-session path awaits readiness; let the boot budget elapse so
      // setup resolves while the initial getSession() is still in flight.
      await vi.advanceTimersByTimeAsync(8000);
      const result = await setupPromise;
      const supabase = result?.provide.supabase;
      expect(supabase?.user.loggedIn).toBe(false);
      // Sign out while the initial read is still pending. signOut awaits client
      // init, which is still bounded by the boot budget, so advance past it.
      const signOutPromise = supabase?.signOut();
      await vi.advanceTimersByTimeAsync(8000);
      await signOutPromise;
      expect(signOut).toHaveBeenCalledTimes(1);
      authStateChangeCallbacks.forEach((callback) => callback('SIGNED_OUT', null));
      // The slow read now resolves with the pre-sign-out session.
      sessionDeferred.resolve({ data: { session: createSession('user-1') }, error: null });
      await flushPlugin();
      expect(supabase?.user.loggedIn).toBe(false);
      expect(supabase?.user.id).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
  it('discards a late read after an externally delivered SIGNED_OUT event', async () => {
    vi.useFakeTimers();
    try {
      const sessionDeferred = createDeferred<{
        data: { session: ReturnType<typeof createSession> };
        error: null;
      }>();
      const authStateChangeCallbacks: MockAuthStateChangeCallback[] = [];
      const captureAuthStateChange = (callback: MockAuthStateChangeCallback) => {
        authStateChangeCallbacks.push(callback);
        return stubAuthSubscription();
      };
      const removeAllChannels = vi.fn().mockResolvedValue([]);
      mockCreateClient.mockReturnValue({
        removeAllChannels,
        auth: {
          getSession: vi.fn(() => sessionDeferred.promise),
          onAuthStateChange: vi.fn(captureAuthStateChange),
          signInWithOAuth: vi.fn(),
          signOut: vi.fn().mockResolvedValue({ error: null }),
        },
      });
      const plugin = (await import('@/plugins/supabase.client')).default;
      const setupPromise = plugin.setup?.(
        {} as Parameters<NonNullable<typeof plugin.setup>>[0]
      ) as Promise<SupabasePluginProvide | undefined>;
      await flushPlugin();
      await vi.advanceTimersByTimeAsync(8000);
      const result = await setupPromise;
      const supabase = result?.provide.supabase;
      expect(supabase?.user.loggedIn).toBe(false);
      // An externally delivered sign-out (expiry, another tab, revocation)
      // arrives while the initial read is still pending. signOut() is not called.
      authStateChangeCallbacks.forEach((callback) => callback('SIGNED_OUT', null));
      sessionDeferred.resolve({ data: { session: createSession('user-1') }, error: null });
      await flushPlugin();
      expect(supabase?.user.loggedIn).toBe(false);
      expect(supabase?.user.id).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
  it('recovers a pending callback after delayed client creation', async () => {
    vi.useFakeTimers();
    const moduleReady = createDeferred<undefined>();
    const session = createSession('linked-user');
    const getSession = vi.fn().mockResolvedValue({ data: { session }, error: null });
    const exchangeCodeForSession = vi.fn().mockResolvedValue({
      data: { session },
      error: null,
    });
    vi.doMock('@supabase/supabase-js', async () => {
      await moduleReady.promise;
      return { createClient: mockCreateClient };
    });
    try {
      window.history.replaceState(null, '', '/settings?discord_linked=1&code=delayed-code');
      mockAuthClient({ getSession, exchangeCodeForSession });
      const plugin = (await import('@/plugins/supabase.client')).default;
      const result = (await plugin.setup?.(
        {} as Parameters<NonNullable<typeof plugin.setup>>[0]
      )) as unknown as SupabasePluginProvide;
      await flushPlugin();
      const timedOut = result.provide.supabase.ready().then(
        () => null,
        (error: unknown) => error
      );
      await vi.advanceTimersByTimeAsync(8000);
      expect(await timedOut).toMatchObject({
        name: 'SupabaseCallbackPendingError',
        phase: 'client_init',
      });
      expect(window.location.search).toBe('?discord_linked=1&code=delayed-code');
      moduleReady.resolve(undefined);
      await flushPlugin();
      expect(getSession).not.toHaveBeenCalled();
      expect(result.provide.supabase.user.id).toBe('linked-user');
      await result.provide.supabase.ready();
      expect(getSession).toHaveBeenCalledTimes(1);
      expect(exchangeCodeForSession).toHaveBeenCalledTimes(1);
      expect(result.provide.supabase.user.id).toBe('linked-user');
      expect(window.location.search).toBe('?discord_linked=1');
    } finally {
      moduleReady.resolve(undefined);
      vi.doMock('@supabase/supabase-js', () => ({ createClient: mockCreateClient }));
      window.history.replaceState(null, '', '/');
      vi.useRealTimers();
    }
  });
  it.each(['/auth/callback?code=oauth-code', '/settings?discord_linked=1&code=oauth-code'])(
    'authenticates without waiting for a stalled stored session on %s',
    async (path) => {
      vi.useFakeTimers();
      try {
        window.history.replaceState(null, '', path);
        const getSession = vi.fn(() => new Promise(() => {}));
        const session = createSession('callback-user');
        const exchangeCodeForSession = vi
          .fn()
          .mockResolvedValue({ data: { session }, error: null });
        mockAuthClient({ getSession, exchangeCodeForSession });
        const plugin = (await import('@/plugins/supabase.client')).default;
        const result = (await plugin.setup?.(
          {} as Parameters<NonNullable<typeof plugin.setup>>[0]
        )) as unknown as SupabasePluginProvide;
        const ready = result.provide.supabase.ready();
        await flushPlugin();
        expect(exchangeCodeForSession).toHaveBeenCalledTimes(1);
        expect(getSession).not.toHaveBeenCalled();
        expect(result.provide.supabase.user.id).toBe('callback-user');
        await expect(ready).resolves.toEqual(session);
      } finally {
        window.history.replaceState(null, '', '/');
        vi.useRealTimers();
      }
    }
  );
  it.each([
    ['/auth/callback', '?redirect=%2Ftasks', ''],
    ['/settings', '?discord_linked=1', '#account'],
  ])('exchanges an oauth callback code on %s when ready is called', async (path, query, hash) => {
    localStorage.removeItem('sb-test-auth-token');
    localStorage.removeItem(STORAGE_KEYS.lastUsedSignIn);
    stageRedirectSignIn('github');
    window.history.replaceState(null, '', '/');
    try {
      window.history.replaceState(
        null,
        '',
        `${path}${query}&code=oauth-code&sb_flow_id=flow-id${hash}`
      );
      const exchangeCodeForSession = vi.fn().mockResolvedValue({
        data: { session: createSession('user-code') },
        error: null,
      });
      const getSession = vi.fn().mockResolvedValue({
        data: { session: createSession('user-refreshed') },
        error: null,
      });
      mockAuthClient({
        exchangeCodeForSession,
        getSession,
      });
      const plugin = (await import('@/plugins/supabase.client')).default;
      const result = (await plugin.setup?.(
        {} as Parameters<NonNullable<typeof plugin.setup>>[0]
      )) as SupabasePluginProvide | undefined;
      await flushPlugin();
      expect(result?.provide.supabase.user.loggedIn).toBe(false);
      await result?.provide.supabase.ready();
      expect(exchangeCodeForSession).toHaveBeenCalledTimes(1);
      expect(exchangeCodeForSession).toHaveBeenCalledWith('oauth-code', { flowId: 'flow-id' });
      expect(result?.provide.supabase.user.id).toBe('user-code');
      expect(result?.provide.supabase.user.loggedIn).toBe(true);
      expect(readLastUsedSignIn()).toBe(path === '/auth/callback' ? 'github' : null);
      expect(window.location.pathname).toBe(path);
      expect(window.location.search).toBe(query);
      expect(window.location.hash).toBe(hash);
      await result?.provide.supabase.ready();
      expect(getSession).toHaveBeenCalledTimes(1);
      expect(result?.provide.supabase.user.id).toBe('user-refreshed');
      vi.resetModules();
      const reloadedPlugin = (await import('@/plugins/supabase.client')).default;
      const reloadedResult = (await reloadedPlugin.setup?.(
        {} as Parameters<NonNullable<typeof reloadedPlugin.setup>>[0]
      )) as SupabasePluginProvide | undefined;
      await flushPlugin();
      expect(exchangeCodeForSession).toHaveBeenCalledTimes(1);
      expect(reloadedResult?.provide.supabase.user.id).toBe('user-refreshed');
      expect(mockCreateClient).toHaveBeenCalledTimes(2);
      expect(mockCreateClient).toHaveBeenCalledWith(
        'https://test.supabase.co',
        'test-anon-key',
        expect.objectContaining({
          auth: expect.objectContaining({
            detectSessionInUrl: false,
            flowType: 'pkce',
            storageKey: 'sb-test-auth-token',
          }),
        })
      );
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });
  it.each(['/auth/callback?code=expired-code', '/settings?discord_linked=1&code=expired-code'])(
    'keeps a failed callback exchange visible to every readiness caller on %s',
    async (path) => {
      localStorage.removeItem('sb-test-auth-token');
      window.history.replaceState(null, '', '/');
      localStorage.removeItem(STORAGE_KEYS.lastUsedSignIn);
      stageRedirectSignIn('google');
      try {
        window.history.replaceState(null, '', path);
        const exchangeError = new Error('invalid_grant');
        const exchangeCodeForSession = vi.fn().mockResolvedValue({
          data: { session: null },
          error: exchangeError,
        });
        const staleSession = createSession('stale-user');
        const getSession = vi
          .fn()
          .mockResolvedValue({ data: { session: staleSession }, error: null });
        mockAuthClient({
          exchangeCodeForSession,
          getSession,
          onAuthStateChange: (callback: MockAuthStateChangeCallback) => {
            callback('SIGNED_IN', staleSession);
            callback('INITIAL_SESSION', staleSession);
            return stubAuthSubscription();
          },
        });
        const plugin = (await import('@/plugins/supabase.client')).default;
        const result = (await plugin.setup?.(
          {} as Parameters<NonNullable<typeof plugin.setup>>[0]
        )) as SupabasePluginProvide | undefined;
        await flushPlugin();
        await expect(result?.provide.supabase.ready()).rejects.toBe(exchangeError);
        expect(window.location.search).toBe(path.slice(path.indexOf('?')));
        expect(result?.provide.supabase.user.loggedIn).toBe(false);
        await expect(result?.provide.supabase.ready()).rejects.toBe(exchangeError);
        expect(readLastUsedSignIn()).toBeNull();
        expect(getSession).not.toHaveBeenCalled();
        expect(exchangeCodeForSession).toHaveBeenCalledTimes(1);
        expect(result?.provide.supabase.user.loggedIn).toBe(false);
      } finally {
        sessionStorage.removeItem(STORAGE_KEYS.redirectSignInCandidate);
        window.history.replaceState(null, '', '/');
      }
    }
  );
  it('does not treat a callback readiness timeout as a consumed code', async () => {
    vi.useFakeTimers();
    const exchange = createDeferred<{
      data: { session: ReturnType<typeof createSession> };
      error: null;
    }>();
    try {
      window.history.replaceState(null, '', '/settings?discord_linked=1&code=pending-code#account');
      const exchangeCodeForSession = vi.fn(() => exchange.promise);
      mockAuthClient({
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        exchangeCodeForSession,
      });
      const plugin = (await import('@/plugins/supabase.client')).default;
      const result = (await plugin.setup?.(
        {} as Parameters<NonNullable<typeof plugin.setup>>[0]
      )) as unknown as SupabasePluginProvide;
      await flushPlugin();
      const timedOut = result.provide.supabase.ready().then(
        () => null,
        (error: unknown) => error
      );
      await vi.advanceTimersByTimeAsync(8000);
      expect(await timedOut).toMatchObject({
        name: 'SupabaseCallbackPendingError',
        message: 'OAuth callback is still pending',
        phase: 'code_exchange',
      });
      expect(window.location.search).toBe('?discord_linked=1&code=pending-code');
      const retry = result.provide.supabase.ready();
      exchange.resolve({ data: { session: createSession('linked-user') }, error: null });
      await retry;
      expect(exchangeCodeForSession).toHaveBeenCalledTimes(1);
      expect(result.provide.supabase.user.id).toBe('linked-user');
      expect(window.location.search).toBe('?discord_linked=1');
      expect(window.location.hash).toBe('#account');
    } finally {
      exchange.resolve({ data: { session: null }, error: null });
      window.history.replaceState(null, '', '/');
      vi.useRealTimers();
    }
  });
  it.each([
    '/team?team=team-1&code=invite-code',
    '/team?team=team-1&code=invite-code&teamMode=pve',
    '/settings?code=invite-code',
    '/settings?discord_linked=0&code=invite-code',
    '/tasks?discord_linked=1&code=invite-code',
  ])('ignores an unrelated code on %s', async (path) => {
    localStorage.removeItem('sb-test-auth-token');
    window.history.replaceState(null, '', '/');
    try {
      window.history.replaceState(null, '', path);
      const exchangeCodeForSession = vi.fn();
      const getSession = vi.fn().mockResolvedValue({ data: { session: null }, error: null });
      mockAuthClient({
        exchangeCodeForSession,
        getSession,
      });
      const plugin = (await import('@/plugins/supabase.client')).default;
      const result = (await plugin.setup?.(
        {} as Parameters<NonNullable<typeof plugin.setup>>[0]
      )) as SupabasePluginProvide | undefined;
      await flushPlugin();
      await result?.provide.supabase.ready();
      expect(exchangeCodeForSession).not.toHaveBeenCalled();
      expect(mockCreateClient).toHaveBeenCalledWith(
        'https://test.supabase.co',
        'test-anon-key',
        expect.objectContaining({
          auth: expect.objectContaining({
            detectSessionInUrl: false,
            flowType: 'pkce',
            storageKey: 'sb-test-auth-token',
          }),
        })
      );
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });
  it('initializes auth listeners in background without a stored session', async () => {
    localStorage.removeItem('sb-test-auth-token');
    const sessionDeferred = createDeferred<{
      data: { session: ReturnType<typeof createSession> };
    }>();
    let authStateChangeCallback: MockAuthStateChangeCallback | null = null;
    mockAuthClient({
      getSession: vi.fn(() => sessionDeferred.promise),
      onAuthStateChange: vi.fn((callback: MockAuthStateChangeCallback) => {
        authStateChangeCallback = callback;
        return stubAuthSubscription();
      }),
    });
    const plugin = (await import('@/plugins/supabase.client')).default;
    let resolved = false;
    const setupPromise = Promise.resolve(
      plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])
    ).then((value) => {
      resolved = true;
      return value;
    });
    await flushPlugin();
    expect(resolved).toBe(true);
    expect(mockCreateClient).toHaveBeenCalledTimes(1);
    const result = (await setupPromise) as SupabasePluginProvide | undefined;
    expect(result?.provide.supabase.user.loggedIn).toBe(false);
    sessionDeferred.resolve({
      data: {
        session: createSession(null),
      },
    });
    await flushPlugin();
    const callback = authStateChangeCallback as MockAuthStateChangeCallback | null;
    expect(typeof callback).toBe('function');
    if (typeof callback !== 'function') {
      throw new Error('Expected auth state change callback');
    }
    callback('SIGNED_IN', createSession('user-2'));
    await flushPlugin();
    expect(result?.provide.supabase.user.id).toBe('user-2');
    expect(result?.provide.supabase.user.loggedIn).toBe(true);
  });
  it('preserves scoped local state during auth user switches', async () => {
    const { getAuthStateChangeCallback, signInWithOAuth } = createClientMock('user-1');
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])) as
      SupabasePluginProvide | undefined;
    await flushPlugin();
    await result?.provide.supabase.ready();
    await result?.provide.supabase.signInWithOAuth('github', {
      skipBrowserRedirect: true,
    });
    const authStateChangeCallback =
      getAuthStateChangeCallback() as MockAuthStateChangeCallback | null;
    expect(typeof authStateChangeCallback).toBe('function');
    expect(signInWithOAuth).toHaveBeenCalledTimes(1);
    if (typeof authStateChangeCallback !== 'function') {
      throw new Error('Expected auth state change callback');
    }
    authStateChangeCallback('SIGNED_IN', createSession('user-2'));
    await flushPlugin();
    expect(localStorage.getItem(STORAGE_KEYS.progress)).toBe('progress-state');
    expect(localStorage.getItem(STORAGE_KEYS.preferences)).toBe('preferences-state');
  });
  it('rehydrates the user when ready is called after a later session write', async () => {
    localStorage.removeItem('sb-test-auth-token');
    const getSession = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          session: createSession(null),
        },
      })
      .mockResolvedValueOnce({
        data: {
          session: createSession('user-3'),
        },
      });
    mockAuthClient({ getSession });
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])) as
      SupabasePluginProvide | undefined;
    await flushPlugin();
    expect(result?.provide.supabase.user.loggedIn).toBe(false);
    const session = await result?.provide.supabase.ready();
    expect(getSession).toHaveBeenCalledTimes(2);
    expect(session?.user.id).toBe('user-3');
    expect(result?.provide.supabase.user.id).toBe('user-3');
    expect(result?.provide.supabase.user.loggedIn).toBe(true);
  });
  it('deduplicates concurrent ready session reads and logs failures', async () => {
    localStorage.removeItem('sb-test-auth-token');
    const sessionDeferred = createDeferred<{
      data: { session: ReturnType<typeof createSession> };
    }>();
    const getSession = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          session: createSession('user-1'),
        },
      })
      .mockReturnValue(sessionDeferred.promise);
    mockCreateClient.mockReturnValue({
      auth: {
        getSession,
        onAuthStateChange: vi.fn(() => ({
          data: {
            subscription: {
              unsubscribe: vi.fn(),
            },
          },
        })),
        signInWithOAuth: vi.fn(),
        signOut: vi.fn(),
      },
    });
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])) as
      SupabasePluginProvide | undefined;
    await flushPlugin();
    const firstReady = result?.provide.supabase.ready();
    const secondReady = result?.provide.supabase.ready();
    await flushPlugin();
    expect(getSession).toHaveBeenCalledTimes(2);
    sessionDeferred.resolve({
      data: {
        session: createSession('user-1'),
      },
    });
    await Promise.all([firstReady, secondReady]);
    expect(result?.provide.supabase.user.id).toBe('user-1');
    const readyError = new Error('ready session failed');
    getSession.mockRejectedValueOnce(readyError);
    await expect(result?.provide.supabase.ready()).rejects.toBe(readyError);
    expect(loggerMock.error).toHaveBeenCalledWith(
      '[Supabase] Failed to read ready session',
      readyError
    );
  });
  it('preserves scoped local state after signOut', async () => {
    const { getAuthStateChangeCallback, removeAllChannels, signOut } = createClientMock('user-1');
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])) as
      SupabasePluginProvide | undefined;
    await flushPlugin();
    await result?.provide.supabase.ready();
    await result?.provide.supabase.signOut();
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(removeAllChannels).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(STORAGE_KEYS.progress)).toBe('progress-state');
    expect(localStorage.getItem(STORAGE_KEYS.preferences)).toBe('preferences-state');
    getAuthStateChangeCallback()?.('SIGNED_OUT', null);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(removeAllChannels).toHaveBeenCalledTimes(2);
  });
  it('uses the requested local scope only when the current session still belongs to the deleted owner', async () => {
    const { signOut, getSession } = createClientMock('user-1');
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])) as
      SupabasePluginProvide | undefined;
    await flushPlugin();
    getSession.mockResolvedValueOnce({ data: { session: createSession('user-1') }, error: null });
    await result?.provide.supabase.signOut('user-1', 'local');
    expect(signOut).toHaveBeenCalledOnce();
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
  it('does not sign out a new account that arrives before sign-out starts', async () => {
    const { getAuthStateChangeCallback, removeAllChannels, signOut } = createClientMock('user-1');
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])) as
      SupabasePluginProvide | undefined;
    await flushPlugin();
    getAuthStateChangeCallback()?.('SIGNED_IN', createSession('user-2'));
    await expect(result?.provide.supabase.signOut('user-1')).rejects.toMatchObject(sessionChanged);
    expect(signOut).not.toHaveBeenCalled();
    expect(removeAllChannels).not.toHaveBeenCalled();
    expect(result?.provide.supabase.user.id).toBe('user-2');
  });
  it('fences the SDK session read so another account stored mid-sign-out is never revoked', async () => {
    const { removeAllChannels, signOut } = createClientMock('user-1');
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])) as
      SupabasePluginProvide | undefined;
    await flushPlugin();
    const authOptions = createdAuthOptions();
    const foreignSession = JSON.stringify(createSession('user-2'));
    signOut.mockImplementationOnce(async () => {
      // Another tab stores user-2 after the plugin's owner check but before the SDK reads it.
      localStorage.setItem(authOptions.storageKey, foreignSession);
      authOptions.storage.getItem(authOptions.storageKey);
      return { error: null };
    });
    await expect(result?.provide.supabase.signOut('user-1')).rejects.toMatchObject(sessionChanged);
    expect(localStorage.getItem(authOptions.storageKey)).toBe(foreignSession);
    expect(removeAllChannels).not.toHaveBeenCalled();
  });
  it('reports a local-only sign-out when the SDK cleared the session but revocation failed', async () => {
    const { getAuthStateChangeCallback, removeAllChannels, signOut } = createClientMock('user-1');
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])) as
      SupabasePluginProvide | undefined;
    await flushPlugin();
    await result?.provide.supabase.ready();
    signOut.mockImplementationOnce(async () => {
      getAuthStateChangeCallback()?.('SIGNED_OUT', null);
      return { error: new Error('Failed to fetch') };
    });
    await expect(result?.provide.supabase.signOut('user-1')).resolves.toBe('signed_out_locally');
    expect(signOut).toHaveBeenCalledWith({ scope: 'global' });
    expect(removeAllChannels).toHaveBeenCalledOnce();
    expect(result?.provide.supabase.user.loggedIn).toBe(false);
  });
  it('removes only the owner session on an explicit device-only sign-out', async () => {
    const { getAuthStateChangeCallback, signOut } = createClientMock('user-1');
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])) as
      SupabasePluginProvide | undefined;
    await flushPlugin();
    await result?.provide.supabase.ready();
    const authOptions = createdAuthOptions();
    localStorage.setItem(authOptions.storageKey, JSON.stringify(createSession('user-1')));
    signOut.mockImplementationOnce(async () => {
      expect(authOptions.storage.getItem(authOptions.storageKey)).toBeNull();
      getAuthStateChangeCallback()?.('SIGNED_OUT', null);
      return { error: null };
    });
    await result?.provide.supabase.signOutThisDevice('user-1');
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(localStorage.getItem(authOptions.storageKey)).toBeNull();
    expect(result?.provide.supabase.user.loggedIn).toBe(false);
  });
  it('keeps another account session when a device-only sign-out finds it stored', async () => {
    const { getSession, signOut } = createClientMock('user-1');
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])) as
      SupabasePluginProvide | undefined;
    await flushPlugin();
    await result?.provide.supabase.ready();
    const authOptions = createdAuthOptions();
    const foreignSession = JSON.stringify(createSession('user-2'));
    localStorage.setItem(authOptions.storageKey, foreignSession);
    getSession.mockResolvedValue({ data: { session: createSession('user-2') }, error: null });
    await expect(result?.provide.supabase.signOutThisDevice('user-1')).rejects.toMatchObject(
      sessionChanged
    );
    expect(signOut).not.toHaveBeenCalled();
    expect(localStorage.getItem(authOptions.storageKey)).toBe(foreignSession);
    expect(result?.provide.supabase.user.id).toBe('user-2');
  });
  it('uses global sign-out by default and propagates a revocation error without local fallback', async () => {
    const { removeAllChannels, signOut } = createClientMock('user-1');
    const offlineError = new Error('Failed to fetch');
    signOut.mockResolvedValueOnce({ error: offlineError });
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])) as
      SupabasePluginProvide | undefined;
    await flushPlugin();
    await expect(result?.provide.supabase.signOut()).rejects.toBe(offlineError);
    expect(signOut).toHaveBeenCalledOnce();
    expect(signOut).toHaveBeenCalledWith({ scope: 'global' });
    expect(removeAllChannels).not.toHaveBeenCalled();
  });
  it('rejects when the SDK could not end a session that is still active', async () => {
    const { removeAllChannels, signOut } = createClientMock('user-1');
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])) as
      SupabasePluginProvide | undefined;
    await flushPlugin();
    await result?.provide.supabase.ready();
    const refreshError = new Error('refresh failed while offline');
    signOut.mockResolvedValueOnce({ error: refreshError });
    await expect(result?.provide.supabase.signOut('user-1')).rejects.toBe(refreshError);
    expect(removeAllChannels).not.toHaveBeenCalled();
    expect(result?.provide.supabase.user.id).toBe('user-1');
  });
  it('logs realtime cleanup failures after signOut without rejecting', async () => {
    const cleanupError = new Error('realtime cleanup failed');
    const { removeAllChannels, signOut } = createClientMock('user-1');
    removeAllChannels.mockRejectedValue(cleanupError);
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])) as
      SupabasePluginProvide | undefined;
    await flushPlugin();
    await expect(result?.provide.supabase.signOut()).resolves.toBe('signed_out');
    expect(loggerMock.warn).toHaveBeenCalledWith(
      '[Supabase] Failed to remove realtime channels after sign-out',
      cleanupError
    );
    expect(removeAllChannels).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledTimes(1);
  });
  it('shares client initialization between concurrent ready and oauth calls', async () => {
    localStorage.removeItem('sb-test-auth-token');
    const sessionDeferred = createDeferred<{
      data: { session: ReturnType<typeof createSession> };
    }>();
    const signInWithOAuth = vi.fn().mockResolvedValue({
      data: { provider: 'github', url: null },
      error: null,
    });
    mockAuthClient({
      getSession: vi.fn(() => sessionDeferred.promise),
      signInWithOAuth,
    });
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])) as
      SupabasePluginProvide | undefined;
    const readyPromise = result?.provide.supabase.ready();
    const signInPromise = result?.provide.supabase.signInWithOAuth('github', {
      skipBrowserRedirect: true,
    });
    await flushPlugin();
    expect(mockCreateClient).toHaveBeenCalledTimes(1);
    sessionDeferred.resolve({ data: { session: null } });
    await expect(readyPromise).resolves.toBeNull();
    await expect(signInPromise).resolves.toEqual({ provider: 'github', url: null });
    expect(signInWithOAuth).toHaveBeenCalledTimes(1);
  });
  it('provides an offline stub when supabase config is missing', async () => {
    localStorage.removeItem('sb-test-auth-token');
    runtimeConfig.public.supabaseUrl = '';
    runtimeConfig.public.supabaseAnonKey = '';
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])) as
      SupabasePluginProvide | undefined;
    const supabase = result?.provide.supabase;
    expect(supabase?.isOfflineMode).toBe(true);
    expect(supabase?.user.loggedIn).toBe(false);
    expect(mockCreateClient).not.toHaveBeenCalled();
    const stubClient = supabase?.client as unknown as {
      from: (table: string) => { select?: () => unknown };
      channel: (name: string) => { subscribe: () => unknown; unsubscribe: () => Promise<string> };
      rpc: (fn: string) => Promise<{ data: null; error: null }>;
      auth: {
        getSession: () => Promise<{ data: { session: null }; error: null }>;
        getUser: () => Promise<{ data: { user: null }; error: null }>;
        exchangeCodeForSession: () => Promise<{ error: Error }>;
      };
    };
    expect(typeof stubClient.from('teams').select).toBe('function');
    const channel = stubClient.channel('team:1');
    expect(channel.subscribe()).toBe(channel);
    await expect(channel.unsubscribe()).resolves.toBe('ok');
    await expect(stubClient.rpc('noop')).resolves.toEqual({ data: null, error: null });
    await expect(stubClient.auth.getSession()).resolves.toEqual({
      data: { session: null },
      error: null,
    });
    await expect(stubClient.auth.getUser()).resolves.toEqual({
      data: { user: null },
      error: null,
    });
    const exchangeResult = await stubClient.auth.exchangeCodeForSession();
    expect(exchangeResult.error).toBeInstanceOf(Error);
    const fullClient = stubClient as unknown as {
      removeChannel: () => void;
      removeAllChannels: () => void;
      functions: { invoke: (fn: string) => Promise<{ data: null; error: null }> };
      auth: { signOut: () => Promise<{ error: null }>; onAuthStateChange: () => unknown };
    };
    expect(() => fullClient.removeChannel()).not.toThrow();
    expect(() => fullClient.removeAllChannels()).not.toThrow();
    await expect(fullClient.functions.invoke('noop')).resolves.toEqual({ data: null, error: null });
    await expect(fullClient.auth.signOut()).resolves.toEqual({ error: null });
    expect(fullClient.auth.onAuthStateChange()).toBeDefined();
    await expect(supabase?.ready()).resolves.toBeNull();
    await expect(supabase?.signOut()).resolves.toBe('signed_out');
    await expect(supabase?.signInWithOAuth('github')).rejects.toThrow(
      'Supabase not configured - login unavailable in offline mode'
    );
  });
  it('shares a single exchange across concurrent ready callers', async () => {
    localStorage.removeItem('sb-test-auth-token');
    window.history.replaceState(null, '', '/');
    try {
      window.history.replaceState(null, '', '/auth/callback?code=oauth-code');
      const exchangeDeferred = createDeferred<{
        data: { session: ReturnType<typeof createSession> };
        error: null;
      }>();
      const exchangeCodeForSession = vi.fn(() => exchangeDeferred.promise);
      const getSession = vi.fn().mockResolvedValue({ data: { session: null }, error: null });
      mockAuthClient({
        exchangeCodeForSession,
        getSession,
      });
      const plugin = (await import('@/plugins/supabase.client')).default;
      const result = (await plugin.setup?.(
        {} as Parameters<NonNullable<typeof plugin.setup>>[0]
      )) as SupabasePluginProvide | undefined;
      await flushPlugin();
      const first = result?.provide.supabase.ready();
      const second = result?.provide.supabase.ready();
      exchangeDeferred.resolve({
        data: { session: createSession('user-code') },
        error: null,
      });
      await Promise.all([first, second]);
      expect(exchangeCodeForSession).toHaveBeenCalledTimes(1);
      expect(result?.provide.supabase.user.id).toBe('user-code');
      expect(result?.provide.supabase.user.loggedIn).toBe(true);
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });
  it('throws when config is missing and offline fallback is disallowed', async () => {
    runtimeConfig.public.supabaseUrl = '';
    runtimeConfig.public.supabaseAnonKey = '';
    offlineFallbackMock.mockReturnValue(false);
    const plugin = (await import('@/plugins/supabase.client')).default;
    await expect(
      plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])
    ).rejects.toThrow('Missing SUPABASE_URL or SUPABASE_ANON_KEY');
    expect(mockCreateClient).not.toHaveBeenCalled();
  });
  it('hydrates from a hash-token callback and cleans the OAuth hash', async () => {
    localStorage.removeItem('sb-test-auth-token');
    window.history.replaceState(null, '', '/');
    try {
      window.history.replaceState(null, '', '/#access_token=abc&refresh_token=def');
      mockAuthClient({
        getSession: vi.fn().mockResolvedValue({
          data: { session: createSession('user-hash') },
          error: null,
        }),
      });
      const plugin = (await import('@/plugins/supabase.client')).default;
      const result = (await plugin.setup?.(
        {} as Parameters<NonNullable<typeof plugin.setup>>[0]
      )) as SupabasePluginProvide | undefined;
      await flushPlugin();
      expect(result?.provide.supabase.user.id).toBe('user-hash');
      expect(result?.provide.supabase.user.loggedIn).toBe(true);
      expect(window.location.hash).toBe('');
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });
  it('rejects signInWithOAuth when the client returns an error', async () => {
    const oauthError = new Error('oauth_denied');
    mockAuthClient({
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      signInWithOAuth: vi.fn().mockResolvedValue({ data: null, error: oauthError }),
    });
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])) as
      SupabasePluginProvide | undefined;
    await flushPlugin();
    await expect(result?.provide.supabase.signInWithOAuth('github')).rejects.toThrow(
      'oauth_denied'
    );
  });
  it('rejects signOut when the client returns an error', async () => {
    const signOutError = new Error('signout_failed');
    mockAuthClient({
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      signOut: vi.fn().mockResolvedValue({ error: signOutError }),
    });
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])) as
      SupabasePluginProvide | undefined;
    await flushPlugin();
    await result?.provide.supabase.ready();
    await expect(result?.provide.supabase.signOut()).rejects.toThrow('signout_failed');
  });
  it('rejects ready when client initialization fails', async () => {
    const initError = new Error('create client failed');
    localStorage.removeItem('sb-test-auth-token');
    mockCreateClient.mockImplementation(() => {
      throw initError;
    });
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])) as
      SupabasePluginProvide | undefined;
    await expect(result?.provide.supabase.ready()).rejects.toThrow('create client failed');
    expect(loggerMock.error).toHaveBeenCalledWith(
      '[Supabase] Failed to initialize client',
      initError
    );
  });
  it('logs and rejects initial session read failures', async () => {
    const sessionError = new Error('initial session read failed');
    localStorage.removeItem('sb-test-auth-token');
    mockAuthClient({
      getSession: vi.fn().mockRejectedValue(sessionError),
    });
    const plugin = (await import('@/plugins/supabase.client')).default;
    const result = (await plugin.setup?.({} as Parameters<NonNullable<typeof plugin.setup>>[0])) as
      SupabasePluginProvide | undefined;
    await expect(result?.provide.supabase.ready()).rejects.toBe(sessionError);
    expect(loggerMock.error).toHaveBeenCalledWith(
      '[Supabase] Failed to read initial session',
      sessionError
    );
  });
});
