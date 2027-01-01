// eslint-disable-next-line import-x/order
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import { hasSupabaseAuthSessionHint } from '@/utils/clientStorage';
import { rememberSuccessfulSignIn, takeRedirectSignIn } from '@/utils/lastUsedSignIn';
import { logger } from '@/utils/logger';
import {
  buildPreviewStubClient,
  createPreviewTestUser,
  isPreviewTestAccountActive,
  resetPreviewTestDb,
  setPreviewTestAccountActive,
  signedOutPreviewUser,
} from '@/utils/previewTestAccount';
import { installRealtimeVisibility, isRealtimeSuspended } from '@/utils/realtime/channel';
import { shouldUseOfflineSupabaseFallback } from '@/utils/runtimeConfig';
import {
  createOwnerFencedAuthStorage,
  SupabaseSessionChangedError,
  supabaseAuthStorageKey,
  SupabaseCallbackPendingError,
  type SupabaseCallbackPendingPhase,
} from '@/utils/supabaseAuth';
import { hydrateUserFromSession, type HydratableUser } from '@/utils/userHydration';
/**
 * `signed_out_locally`: this browser's session ended, but the server did not confirm
 * revocation (for example while offline), so other sessions may remain active.
 */
type SupabaseSignOutOutcome = 'signed_out' | 'signed_out_locally';
type OAuthProvider = 'twitch' | 'discord' | 'google' | 'github';
type SupabaseUser = Required<HydratableUser>;
type OAuthCallbackCode = { code: string; flowId?: string };
/**
 * How long app start-up waits for the initial session read before continuing.
 * The read is not cancelled; it hydrates the session whenever it completes.
 */
const SESSION_BOOT_BUDGET_MS = 8000;
/**
 * Waits for the initial session read without letting it block app start-up.
 *
 * The read keeps running past the budget and still hydrates the session when it
 * completes, so a slow network delays sign-in state instead of preventing the
 * app from mounting. All callers that depend on readiness use the same budget.
 */
const sessionFromResult = (result: {
  data?: { session?: Session | null } | null;
}): Session | null => result.data?.session ?? null;
const supportsChannelRemoval = (
  client: SupabaseClient | null
): client is SupabaseClient & { removeAllChannels: () => Promise<unknown> } =>
  client !== null && typeof client.removeAllChannels === 'function';
const awaitWithSessionBudget = async <T>(
  operation: () => Promise<T>,
  fallback: () => T,
  timeoutMessage: string
): Promise<T> => {
  const operationResult = Promise.resolve().then(operation);
  let budgetTimeout: ReturnType<typeof setTimeout> | undefined;
  const budgetElapsed = new Promise<T>((resolve) => {
    budgetTimeout = setTimeout(() => {
      logger.warn(timeoutMessage);
      resolve(fallback());
    }, SESSION_BOOT_BUDGET_MS);
  });
  try {
    return await Promise.race([operationResult, budgetElapsed]);
  } finally {
    if (budgetTimeout !== undefined) clearTimeout(budgetTimeout);
  }
};
const awaitSessionWithinBudget = async (read: () => Promise<Session | null>): Promise<void> => {
  await awaitWithSessionBudget(
    () =>
      read().catch((error: unknown) => {
        logger.error('[Supabase] Initial session read failed', error);
        return null;
      }),
    () => null,
    '[Supabase] Initial session read exceeded the start-up budget; continuing'
  );
};
const createSupabaseUserState = () =>
  reactive<SupabaseUser>({
    id: null,
    loggedIn: false,
    email: null,
    avatarUrl: null,
    lastLoginAt: null,
    createdAt: null,
    provider: null,
    providers: null,
  });
const OAUTH_CALLBACK_PATH = '/auth/callback';
const rememberRedirectProvider = (session: Session | null): void => {
  if (!session || window.location.pathname !== OAUTH_CALLBACK_PATH) return;
  const provider = takeRedirectSignIn();
  if (provider) rememberSuccessfulSignIn(provider);
};
const OAUTH_HASH_TOKEN_KEYS = ['access_token', 'refresh_token', 'error'] as const;
const currentSearchParams = () => new URLSearchParams(window.location.search || '');
const isOAuthCodeCallback = (params: URLSearchParams): boolean =>
  window.location.pathname === OAUTH_CALLBACK_PATH ||
  (window.location.pathname === '/settings' && params.get('discord_linked') === '1');
const readOAuthCallbackCode = (): OAuthCallbackCode | null => {
  const searchParams = currentSearchParams();
  if (!isOAuthCodeCallback(searchParams)) {
    return null;
  }
  const code = searchParams.get('code');
  return code ? { code, flowId: searchParams.get('sb_flow_id') || undefined } : null;
};
const clearOAuthCallbackCode = () => {
  const url = new URL(window.location.href);
  url.searchParams.delete('code');
  url.searchParams.delete('sb_flow_id');
  window.history.replaceState(window.history.state, '', url.toString());
};
const currentHashParams = (): URLSearchParams => {
  const rawHash = window.location.hash.replace(/^#/, '').replace(/^\?/, '');
  return new URLSearchParams(rawHash);
};
const hasHashCallbackTokens = (): boolean => {
  const hashParams = currentHashParams();
  return OAUTH_HASH_TOKEN_KEYS.some((key) => hashParams.has(key));
};
const hasOAuthCallbackParams = (): boolean => {
  return (
    Boolean(readOAuthCallbackCode()) ||
    currentSearchParams().has('error') ||
    hasHashCallbackTokens()
  );
};
const buildStubBuilder = () => {
  const result = Promise.resolve({ data: null, error: null });
  const proxy = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === 'then') {
          return result.then.bind(result);
        }
        if (prop === 'catch') {
          return result.catch.bind(result);
        }
        if (prop === 'finally') {
          return result.finally.bind(result);
        }
        return () => proxy;
      },
    }
  );
  return proxy;
};
const buildStubChannel = () => {
  return {
    on() {
      return this;
    },
    subscribe(_callback?: (status: string) => void) {
      return this;
    },
    async unsubscribe() {
      return 'ok';
    },
  };
};
const buildStubClient = (): SupabaseClient => {
  return {
    from(table: string) {
      logger.debug(`[Supabase Stub] from('${table}') called in offline mode`);
      return buildStubBuilder();
    },
    channel(channelName: string) {
      logger.debug(`[Supabase Stub] channel('${channelName}') called in offline mode`);
      return buildStubChannel();
    },
    async rpc(fnName: string) {
      logger.debug(`[Supabase Stub] rpc('${fnName}') called in offline mode`);
      return { data: null, error: null };
    },
    removeChannel() {
      logger.debug('[Supabase Stub] removeChannel called in offline mode');
    },
    removeAllChannels() {
      logger.debug('[Supabase Stub] removeAllChannels called in offline mode');
    },
    functions: {
      async invoke(fnName: string) {
        logger.debug(`[Supabase Stub] functions.invoke('${fnName}') called in offline mode`);
        return { data: null, error: null };
      },
    },
    auth: {
      async getSession() {
        logger.debug('[Supabase Stub] auth.getSession called in offline mode');
        return { data: { session: null }, error: null };
      },
      async getUser() {
        logger.debug('[Supabase Stub] auth.getUser called in offline mode');
        return { data: { user: null }, error: null };
      },
      async exchangeCodeForSession() {
        logger.debug('[Supabase Stub] auth.exchangeCodeForSession called in offline mode');
        return {
          data: { session: null },
          error: new Error('OAuth not available in offline mode'),
        };
      },
      onAuthStateChange() {
        logger.debug('[Supabase Stub] auth.onAuthStateChange called in offline mode');
        return { data: { subscription: { unsubscribe() {} } } };
      },
      async signInWithOAuth() {
        logger.debug('[Supabase Stub] auth.signInWithOAuth called in offline mode');
        return {
          data: { provider: '', url: null },
          error: new Error('OAuth not available in offline mode'),
        };
      },
      async signOut() {
        logger.debug('[Supabase Stub] auth.signOut called in offline mode');
        return { error: null };
      },
    },
  } as unknown as SupabaseClient;
};
const buildStub = (allowPreviewAccount = false) => {
  const stubUser = createSupabaseUserState();
  const previewActive = ref(allowPreviewAccount && isPreviewTestAccountActive());
  if (previewActive.value) Object.assign(stubUser, createPreviewTestUser());
  const baseClient = buildStubClient();
  const endPreviewSession = (): void => {
    setPreviewTestAccountActive(false);
    previewActive.value = false;
    Object.assign(stubUser, signedOutPreviewUser());
  };
  return {
    client: allowPreviewAccount
      ? buildPreviewStubClient(baseClient, () => previewActive.value)
      : baseClient,
    user: stubUser,
    isOfflineMode: true,
    isPreviewTestAccount: previewActive,
    canStartGuestProgress: true,
    sessionHydrated: true,
    signInAsPreviewAccount: async (): Promise<void> => {
      setPreviewTestAccountActive(true);
      previewActive.value = true;
      Object.assign(stubUser, createPreviewTestUser());
    },
    resetPreviewAccountData: (): void => resetPreviewTestDb(),
    signInWithOAuth: async (
      _provider: OAuthProvider,
      _options?: { skipBrowserRedirect?: boolean; redirectTo?: string }
    ) => {
      logger.error('[Supabase] Offline OAuth sign-in attempted', {
        provider: _provider,
        options: _options,
      });
      throw new Error('Supabase not configured - login unavailable in offline mode');
    },
    signOut: async (
      _expectedUserId?: string,
      _scope?: 'global' | 'local'
    ): Promise<SupabaseSignOutOutcome> => {
      endPreviewSession();
      return 'signed_out';
    },
    signOutThisDevice: async (_expectedUserId: string): Promise<void> => {
      endPreviewSession();
    },
    ready: async (): Promise<Session | null> => null,
  };
};
const MISSING_CONFIG_MESSAGE = '[Supabase] Missing SUPABASE_URL or SUPABASE_ANON_KEY';
const readConfigText = (value: unknown): string => String(value || '').trim();
/**
 * Without Supabase config, development and preview deployments run on the offline stub;
 * anywhere else start-up fails.
 */
const provideOfflineSupabase = () => {
  const allowOfflineFallback = shouldUseOfflineSupabaseFallback({
    hostname: import.meta.client ? window.location.hostname : undefined,
    isProduction: import.meta.env.PROD,
  });
  if (!allowOfflineFallback) {
    logger.error(MISSING_CONFIG_MESSAGE);
    throw new Error(MISSING_CONFIG_MESSAGE);
  }
  logger.warn(
    `${MISSING_CONFIG_MESSAGE}. Running in offline mode${
      import.meta.env.PROD ? ' for this preview deployment' : ' for development'
    }. Set SUPABASE_URL and SUPABASE_ANON_KEY to enable auth and sync.`
  );
  const stub = buildStub(true);
  return { provide: { supabase: reactive(stub) } };
};
/** The session's access token, only while the session belongs to `ownerId`. */
const readOwnedAccessToken = (session: Session | null, ownerId: string | null): string | null => {
  if (!session?.access_token || session.user.id !== ownerId) return null;
  return session.access_token;
};
export default defineNuxtPlugin({
  name: 'supabase',
  async setup() {
    const runtimeConfig = useRuntimeConfig();
    const supabaseUrl = readConfigText(runtimeConfig.public.supabaseUrl);
    const supabaseKey = readConfigText(runtimeConfig.public.supabaseAnonKey);
    if (!supabaseUrl || !supabaseKey) {
      return provideOfflineSupabase();
    }
    const user = createSupabaseUserState();
    const stub = buildStub();
    let authStorage: ReturnType<typeof createOwnerFencedAuthStorage> | null = null;
    let clientCreationPromise: Promise<SupabaseClient> | null = null;
    let initPromise: Promise<void> | null = null;
    let readySessionPromise: Promise<Session | null> | null = null;
    let supabaseClient: SupabaseClient | null = null;
    let currentSession: Session | null = null;
    const sessionHydrated = ref(false);
    // Bumped on every SIGNED_OUT event so a slow session read that resolves
    // after sign-out cannot re-hydrate the pre-sign-out session.
    let authInvalidationToken = 0;
    let oauthCallbackCode = readOAuthCallbackCode();
    /** True until the callback code's exchange settles, whether it succeeds or fails. */
    let oauthExchangePending = oauthCallbackCode !== null;
    const hasCodeQueryParam = currentSearchParams().has('code');
    const readStoredSessionHint = (): boolean | null => {
      try {
        return hasSupabaseAuthSessionHint();
      } catch (error) {
        logger.warn('[Supabase] Could not inspect localStorage for session hint', error);
      }
      return null;
    };
    const isAuthCallback = hasOAuthCallbackParams();
    const storedSessionHint = isAuthCallback ? null : readStoredSessionHint();
    const hydrateFromSession = (session: { user?: User } | null, definitive = true) => {
      if (!definitive) return;
      currentSession = session as Session | null;
      hydrateUserFromSession(user, session?.user ?? null);
      sessionHydrated.value = true;
      if (session && window.location.hash.includes('access_token')) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        logger.debug('[Supabase] Cleaned OAuth hash from URL');
      }
    };
    let removeChannelsPromise: Promise<void> | null = null;
    /** Set while `signOut()` is responsible for removing channels. */
    let signOutOwnsChannelTeardown = false;
    /**
     * Removes every Realtime channel, coalescing concurrent callers.
     *
     * Explicit `signOut()` and the `SIGNED_OUT` auth event both reach this, so
     * without coalescing a single sign-out tears channels down twice.
     */
    const removeAllRealtimeChannels = async () => {
      const client = supabaseClient;
      if (!supportsChannelRemoval(client)) return;
      removeChannelsPromise ??= (async () => {
        try {
          await client.removeAllChannels();
        } catch (error) {
          logger.warn('[Supabase] Failed to remove realtime channels after sign-out', error);
        }
      })();
      const pendingRemoval = removeChannelsPromise;
      try {
        await pendingRemoval;
      } finally {
        if (removeChannelsPromise === pendingRemoval) removeChannelsPromise = null;
      }
    };
    const handleAuthStateChange = (event: string, session: Session | null) => {
      if (event === 'SIGNED_OUT') {
        // Invalidate any session read already in flight so a late resolution
        // cannot re-hydrate the signed-out session. Covers explicit sign-out and
        // externally delivered events (expiry, other tabs, server revocation).
        authInvalidationToken += 1;
      }
      // A null INITIAL_SESSION notification may follow a failed SDK read; require a
      // successful read or an explicit sign-out before treating it as known guest state.
      hydrateFromSession(session, session !== null || event === 'SIGNED_OUT');
      resumeRealtimeWhenAuthenticated(session);
      if (event !== 'SIGNED_OUT') return;
      // `signOut()` tears channels down itself. Scheduling a second removal here
      // could tear down channels recreated right after sign-out, so skip it.
      if (signOutOwnsChannelTeardown) return;
      setTimeout(() => {
        void removeAllRealtimeChannels();
      }, 0);
    };
    const resumeRealtimeWhenAuthenticated = (session: Session | null) => {
      const transport = supabaseClient?.realtime;
      if (session?.access_token && transport && isRealtimeSuspended(transport)) transport.connect();
    };
    const readRealtimeSession = async (client: SupabaseClient) => {
      const version = authInvalidationToken;
      const ownerId = user.id;
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      const accessToken = readOwnedAccessToken(data.session, ownerId);
      if (!accessToken) return null;
      return {
        accessToken,
        isCurrent: () => version === authInvalidationToken && ownerId === user.id,
      };
    };
    const createSupabaseClient = async (): Promise<SupabaseClient> => {
      try {
        const { createClient } = await import('@supabase/supabase-js');
        const authStorageKey = supabaseAuthStorageKey(supabaseUrl);
        const fencedStorage = createOwnerFencedAuthStorage(authStorageKey);
        if (oauthExchangePending) fencedStorage.hideStoredSession();
        const client = createClient(supabaseUrl, supabaseKey, {
          auth: {
            detectSessionInUrl: !hasCodeQueryParam,
            flowType: 'pkce',
            storage: fencedStorage.storage,
            storageKey: authStorageKey,
          },
          // Browsers throttle timers in hidden tabs, which drops heartbeats and then the socket.
          realtime: { worker: typeof Worker === 'function' },
        });
        authStorage = fencedStorage;
        if (client.realtime) {
          const disposeVisibility = installRealtimeVisibility(client.realtime, () =>
            readRealtimeSession(client)
          );
          if (import.meta.hot) import.meta.hot.dispose(disposeVisibility);
        }
        supabaseClient = client;
        api.client = client;
        client.auth.onAuthStateChange((event, session) => {
          // Another tab may announce the previous session before the code is exchanged.
          if (oauthExchangePending && event !== 'SIGNED_OUT') return;
          handleAuthStateChange(event, session);
        });
        return client;
      } catch (error) {
        logger.error('[Supabase] Failed to initialize client', error);
        throw error;
      }
    };
    const hydrateInitialSession = async (client: SupabaseClient): Promise<void> => {
      const tokenAtReadStart = authInvalidationToken;
      try {
        const sessionResult = await client.auth.getSession();
        if (authInvalidationToken !== tokenAtReadStart) {
          // A sign-out happened while this read was in flight. Hydrating its
          // (pre-sign-out) result would revive the signed-out session.
          logger.debug('[Supabase] Discarding initial session read invalidated by sign-out');
          return;
        }
        if (sessionResult.error) {
          // A failed read is not the same as "signed out"; hydrating null here
          // would sign a valid user out of the UI.
          logger.warn('[Supabase] Initial session read returned an error', sessionResult.error);
          return;
        }
        hydrateFromSession(sessionFromResult(sessionResult));
      } catch (error) {
        logger.error('[Supabase] Failed to read initial session', error);
        throw error;
      }
    };
    const ensureClientCreated = (): Promise<SupabaseClient> => {
      clientCreationPromise ??= createSupabaseClient().catch((error: unknown) => {
        clientCreationPromise = null;
        throw error;
      });
      return clientCreationPromise;
    };
    const ensureClientInitialized = async (): Promise<void> => {
      if (supabaseClient && !initPromise) return;
      initPromise ??= ensureClientCreated()
        .then(hydrateInitialSession)
        .finally(() => {
          initPromise = null;
        });
      const pending = initPromise;
      await awaitWithSessionBudget(
        () => pending,
        () => undefined,
        '[Supabase] Client initialization exceeded the start-up budget; continuing'
      );
    };
    const initializeClientInBackground = () => {
      const startup = oauthCallbackCode ? ensureClientCreated() : ensureClientInitialized();
      void startup.catch(() => {});
    };
    const readReadySession = async (client: SupabaseClient): Promise<Session | null> => {
      readySessionPromise ??= (async () => {
        const tokenAtReadStart = authInvalidationToken;
        try {
          const sessionResult = await client.auth.getSession();
          if (authInvalidationToken !== tokenAtReadStart) {
            // A sign-out happened while this read was in flight. Return the
            // current (signed-out) session instead of reviving the old one.
            logger.debug('[Supabase] Discarding ready session read invalidated by sign-out');
            return currentSession;
          }
          if (sessionResult.error) {
            // A failed read is not the same as "signed out". Keep the last known
            // session instead of hydrating null and signing the user out.
            logger.warn('[Supabase] Ready session read returned an error', sessionResult.error);
            return currentSession;
          }
          const session = sessionFromResult(sessionResult);
          hydrateFromSession(session);
          return session;
        } catch (error) {
          logger.error('[Supabase] Failed to read ready session', error);
          throw error;
        }
      })();
      const sessionPromise = readySessionPromise;
      try {
        await sessionPromise;
      } finally {
        if (readySessionPromise === sessionPromise) readySessionPromise = null;
      }
      return currentSession;
    };
    let oauthExchangePromise: Promise<void> | null = null;
    const exchangeOAuthCode = async ({ code, flowId }: OAuthCallbackCode) => {
      if (!supabaseClient) {
        throw new Error('Supabase client unavailable');
      }
      const result = await supabaseClient.auth.exchangeCodeForSession(
        code,
        flowId ? { flowId } : undefined
      );
      if (result.error) {
        throw result.error;
      }
      hydrateFromSession(result.data.session);
      resumeRealtimeWhenAuthenticated(result.data.session);
      clearOAuthCallbackCode();
      rememberRedirectProvider(result.data.session);
    };
    const refreshFromStoredSession = async (): Promise<Session | null> => {
      if (!supabaseClient) {
        return null;
      }
      return readReadySession(supabaseClient);
    };
    const consumeOAuthCallbackCode = async (): Promise<void> => {
      if (!oauthCallbackCode) return;
      oauthExchangePromise ??= exchangeOAuthCode(oauthCallbackCode)
        .then(() => {
          oauthCallbackCode = null;
        })
        .finally(() => {
          oauthExchangePending = false;
          authStorage?.revealStoredSession();
        });
      await oauthExchangePromise;
    };
    const ready = async (): Promise<Session | null> => {
      let pendingPhase: SupabaseCallbackPendingPhase = 'client_init';
      const session = await awaitWithSessionBudget(
        async () => {
          if (!oauthCallbackCode) {
            await ensureClientInitialized();
            return refreshFromStoredSession();
          }
          await ensureClientCreated();
          pendingPhase = 'code_exchange';
          await consumeOAuthCallbackCode();
          return currentSession;
        },
        () => currentSession,
        '[Supabase] Session readiness exceeded the start-up budget; continuing'
      );
      if (oauthCallbackCode) throw new SupabaseCallbackPendingError(pendingPhase);
      return session;
    };
    const signInWithOAuth = async (
      provider: OAuthProvider,
      options?: { skipBrowserRedirect?: boolean; redirectTo?: string }
    ) => {
      await ensureClientInitialized();
      if (!supabaseClient) {
        throw new Error('Supabase client unavailable');
      }
      const { data, error } = await supabaseClient.auth.signInWithOAuth({
        provider,
        options: {
          skipBrowserRedirect: options?.skipBrowserRedirect,
          redirectTo: options?.redirectTo || window.location.origin,
        },
      });
      if (error) throw error;
      return data;
    };
    /** The owner's session has ended in this tab once hydration no longer names it. */
    const endedLocally = (ownerId: string | null): boolean =>
      ownerId !== null && user.id !== ownerId;
    const assertSignOutOwner = (expectedUserId?: string): void => {
      if (expectedUserId && user.id !== expectedUserId) throw new SupabaseSessionChangedError();
    };
    const withSignOutFence = <T>(
      ownerId: string | null,
      operation: () => Promise<T>
    ): Promise<T> =>
      ownerId && authStorage ? authStorage.withOwnerFence(ownerId, operation) : operation();
    const runSdkSignOut = async (
      client: SupabaseClient,
      scope: 'global' | 'local',
      ownerId: string | null
    ): Promise<SupabaseSignOutOutcome> => {
      signOutOwnsChannelTeardown = true;
      try {
        const { error } = await client.auth.signOut({ scope });
        // The SDK clears this browser's session even when the server cannot be reached.
        if (error && !endedLocally(ownerId)) throw error;
        await removeAllRealtimeChannels();
        if (!error) return 'signed_out';
        logger.warn('[Supabase] Server sign-out was not confirmed; signed out locally', error);
        return 'signed_out_locally';
      } finally {
        signOutOwnsChannelTeardown = false;
      }
    };
    /**
     * Signs out the session owned by `expectedUserId` (default: the hydrated user). The owner
     * fence makes the SDK refuse to revoke or clear any other account's stored session.
     */
    const signOut = async (
      expectedUserId?: string,
      scope: 'global' | 'local' = 'global'
    ): Promise<SupabaseSignOutOutcome> => {
      await ensureClientInitialized();
      const client = supabaseClient;
      if (!client) {
        logger.debug('[Supabase] signOut skipped because client is not initialized');
        return 'signed_out';
      }
      assertSignOutOwner(expectedUserId);
      const ownerId = expectedUserId ?? user.id;
      return await withSignOutFence(ownerId, () => runSdkSignOut(client, scope, ownerId));
    };
    const clearFencedSessionLocally = async (client: SupabaseClient): Promise<void> => {
      authStorage?.removeFencedSession();
      signOutOwnsChannelTeardown = true;
      try {
        // With the stored session gone, this makes no request; it clears SDK state and
        // emits SIGNED_OUT to this and other tabs.
        const { error } = await client.auth.signOut({ scope: 'local' });
        if (error) logger.warn('[Supabase] Local sign-out cleanup reported an error', error);
        await removeAllRealtimeChannels();
      } finally {
        signOutOwnsChannelTeardown = false;
      }
    };
    /**
     * Explicit fallback when the server cannot be reached to end the session: removes only
     * this browser's copy of `expectedUserId`'s session. The server session is not revoked.
     */
    const signOutThisDevice = async (expectedUserId: string): Promise<void> => {
      await ensureClientInitialized();
      const client = supabaseClient;
      if (!client) return;
      assertSignOutOwner(expectedUserId);
      try {
        await withSignOutFence(expectedUserId, () => clearFencedSessionLocally(client));
      } finally {
        // Hydrate whatever is stored now if the removed session is still displayed.
        if (user.id === expectedUserId) {
          await refreshFromStoredSession().catch((error: unknown) => {
            logger.warn('[Supabase] Could not re-read the session after local sign-out', error);
          });
        }
      }
    };
    const api = reactive({
      client: stub.client,
      user,
      isOfflineMode: false,
      canStartGuestProgress: storedSessionHint === false,
      sessionHydrated,
      signInWithOAuth,
      signOut,
      signOutThisDevice,
      ready,
    });
    const startClient = async () => {
      // OAuth code exchange remains owned by the callback flow and ready().
      if (!oauthCallbackCode && (isAuthCallback || storedSessionHint === true)) {
        return awaitSessionWithinBudget(ready);
      }
      initializeClientInBackground();
    };
    await startClient();
    return {
      provide: {
        supabase: api,
      },
    };
  },
});
