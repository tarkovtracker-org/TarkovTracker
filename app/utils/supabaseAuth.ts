import { logger } from '@/utils/logger';
import { hydrateUserFromSession, type HydratableUser } from '@/utils/userHydration';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
const pendingRefreshes = new WeakMap<object, Promise<Session | null>>();
type SupabaseAuthClient = Partial<Pick<SupabaseClient['auth'], 'refreshSession'>>;
type RefreshSession = NonNullable<SupabaseAuthClient['refreshSession']>;
/**
 * Resolves the client's `refreshSession`, bound to its auth object.
 *
 * The offline fallback client has no auth methods, so callers get `null` instead
 * of a `TypeError`. Binding keeps the supabase-js receiver intact.
 */
const getRefreshSession = (client: { auth: SupabaseAuthClient }): RefreshSession | null => {
  const refreshSession = client.auth?.refreshSession;
  return typeof refreshSession === 'function'
    ? (refreshSession.bind(client.auth) as RefreshSession)
    : null;
};
const requestRefresh = async (refreshSession: RefreshSession): Promise<Session | null> => {
  try {
    const { data, error } = await refreshSession();
    if (error) throw error;
    return data.session;
  } catch (error) {
    logger.warn('[SupabaseAuth] Session refresh failed:', error);
    throw error;
  }
};
const clearPendingRefresh = (clientKey: object, refresh: Promise<Session | null>): void => {
  if (pendingRefreshes.get(clientKey) === refresh) pendingRefreshes.delete(clientKey);
};
/**
 * Refreshes the Supabase session, coalescing concurrent callers per client so a
 * burst of protected requests cannot trigger a refresh storm.
 */
export const refreshSupabaseSession = async (client: {
  auth: SupabaseAuthClient;
}): Promise<Session | null> => {
  const refreshSession = getRefreshSession(client);
  if (!refreshSession) return null;
  const clientKey = client as object;
  const pending = pendingRefreshes.get(clientKey);
  if (pending) return pending;
  const refresh = requestRefresh(refreshSession);
  pendingRefreshes.set(clientKey, refresh);
  try {
    return await refresh;
  } finally {
    clearPendingRefresh(clientKey, refresh);
  }
};
const getAccessToken = (session: Session | null): string | null => session?.access_token ?? null;
export const getOrRefreshSupabaseAccessToken = async (
  client: Pick<SupabaseClient, 'auth'>
): Promise<string | null> => {
  const { data } = await client.auth.getSession();
  const token = getAccessToken(data.session);
  if (token) return token;
  const refreshed = await refreshSupabaseSession(client).catch(() => null);
  return getAccessToken(refreshed);
};
/**
 * Owner fence for the persisted Supabase auth session.
 *
 * Supabase re-reads the stored session inside `auth.signOut()`, so checking the owner before
 * the call leaves a window where another tab can store a different account's session. The
 * fence runs the check inside the SDK's own storage reads and removals: while an owner is
 * fenced, reading or removing a session stored for any other account throws, so the SDK can
 * neither revoke nor clear that session.
 */
export class SupabaseSessionChangedError extends Error {
  constructor() {
    super('Supabase session changed before sign-out');
    this.name = 'SupabaseSessionChangedError';
  }
}
/** Name-based so the check survives duplicated module instances (tests, HMR). */
export const isSupabaseSessionChangedError = (error: unknown): boolean =>
  error instanceof Error && error.name === 'SupabaseSessionChangedError';
type AuthStorage = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};
/** Matches the key `@supabase/supabase-js` derives by default, so existing sessions survive. */
export const supabaseAuthStorageKey = (supabaseUrl: string): string =>
  `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;
const createMemoryStorage = (): AuthStorage => {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
};
/**
 * Keeps a readable persisted session authoritative even when writes fail (for example a full
 * quota). A session that cannot be persisted lives in memory, and the stale persisted copy is
 * removed so a later load cannot resurrect it; removal errors propagate so sign-out fails closed.
 * A session another tab persists afterwards replaces the memory copy, as shared storage would,
 * so the owner fence still sees it and the memory copy cannot resurface after that removal.
 */
const createWriteTolerantStorage = (persistent: Storage): AuthStorage => {
  const unsaved = createMemoryStorage();
  return {
    getItem: (key) => {
      const stored = persistent.getItem(key);
      if (stored === null) return unsaved.getItem(key);
      unsaved.removeItem(key);
      return stored;
    },
    setItem: (key, value) => {
      try {
        persistent.setItem(key, value);
        unsaved.removeItem(key);
      } catch {
        unsaved.setItem(key, value);
        persistent.removeItem(key);
      }
    },
    removeItem: (key) => {
      unsaved.removeItem(key);
      persistent.removeItem(key);
    },
  };
};
/** Browser storage whenever it can be read; memory only when access itself is blocked. */
const resolveBrowserStorage = (): AuthStorage => {
  try {
    const persistent = window.localStorage;
    persistent.getItem('__tt_auth_storage_probe__');
    return createWriteTolerantStorage(persistent);
  } catch {
    return createMemoryStorage();
  }
};
const storedSessionOwner = (raw: string | null): string | null => {
  if (!raw) return null;
  try {
    const id = (JSON.parse(raw) as { user?: { id?: unknown } } | null)?.user?.id;
    return typeof id === 'string' && id ? id : null;
  } catch {
    return null;
  }
};
export const createOwnerFencedAuthStorage = (
  storageKey: string,
  base: AuthStorage = resolveBrowserStorage()
) => {
  let fencedOwner: string | null = null;
  let fenceDepth = 0;
  let storedSessionHidden = false;
  const assertFencedOwner = (): void => {
    if (!fencedOwner) return;
    const owner = storedSessionOwner(base.getItem(storageKey));
    if (owner && owner !== fencedOwner) throw new SupabaseSessionChangedError();
  };
  const storage: AuthStorage = {
    getItem: (key) => {
      if (key !== storageKey) return base.getItem(key);
      assertFencedOwner();
      return storedSessionHidden ? null : base.getItem(key);
    },
    setItem: (key, value) => {
      if (key === storageKey) storedSessionHidden = false;
      base.setItem(key, value);
    },
    removeItem: (key) => {
      if (key === storageKey) assertFencedOwner();
      base.removeItem(key);
    },
  };
  /** Runs `operation` while only `ownerId`'s stored session may be read or removed. */
  const withOwnerFence = async <T>(ownerId: string, operation: () => Promise<T>): Promise<T> => {
    if (fencedOwner && fencedOwner !== ownerId) throw new SupabaseSessionChangedError();
    fencedOwner = ownerId;
    fenceDepth += 1;
    try {
      return await operation();
    } finally {
      fenceDepth -= 1;
      if (fenceDepth === 0) fencedOwner = null;
    }
  };
  /** Synchronously clears the fenced owner's stored session without contacting the server. */
  const removeFencedSession = (): void => {
    if (!fencedOwner) throw new Error('Auth session removal requires an owner fence');
    storage.removeItem(storageKey);
  };
  /**
   * Keeps the stored session from the SDK until a new one is saved or it is revealed. The SDK
   * refreshes an expired stored session before it exchanges an OAuth code, so a stalled refresh
   * would block the sign-in, and a rejected one would delete the code's PKCE verifier.
   */
  const hideStoredSession = (): void => {
    storedSessionHidden = true;
  };
  const revealStoredSession = (): void => {
    storedSessionHidden = false;
  };
  return {
    storage,
    withOwnerFence,
    removeFencedSession,
    hideStoredSession,
    revealStoredSession,
  };
};
export type SupabaseCallbackPendingPhase = 'client_init' | 'code_exchange';
export class SupabaseCallbackPendingError extends Error {
  readonly phase?: SupabaseCallbackPendingPhase;
  constructor(phase?: SupabaseCallbackPendingPhase) {
    super('OAuth callback is still pending');
    this.name = 'SupabaseCallbackPendingError';
    this.phase = phase;
  }
}
type SupabaseGuardContext = {
  ready: () => Promise<unknown>;
  user: HydratableUser;
};
export async function ensureSupabaseReadyForRoute(
  supabase: SupabaseGuardContext,
  routeName: string
): Promise<'ready' | 'callback_pending' | 'failed'> {
  try {
    await supabase.ready();
    return 'ready';
  } catch (error) {
    if (error instanceof SupabaseCallbackPendingError) return 'callback_pending';
    hydrateUserFromSession(supabase.user, null);
    logger.error(`${routeName}: Supabase bootstrap failed`, error);
    return 'failed';
  }
}
export const handleSupabaseReadinessFailure = (readiness: 'callback_pending' | 'failed') =>
  readiness === 'callback_pending' ? abortNavigation() : navigateTo('/login');
