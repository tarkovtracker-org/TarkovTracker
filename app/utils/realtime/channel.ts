import { logger } from '@/utils/logger';
import type {
  RealtimeChannel,
  SupabaseClient,
  REALTIME_SUBSCRIBE_STATES,
} from '@supabase/supabase-js';
/**
 * The channel type `SupabaseClient.channel()` actually returns.
 *
 * It is structurally distinct from the re-exported `RealtimeChannel` type, so
 * deriving it from the client keeps call sites assignable without a cast.
 */
export type SupabaseRealtimeChannel = ReturnType<SupabaseClient['channel']>;
/**
 * A Realtime channel paired with the client that created it.
 *
 * `$supabase.client` starts as an offline stub and is replaced once background
 * initialization completes. Resolving the client lazily at teardown time can
 * therefore hand the channel to a client that never owned it, so the owner is
 * captured when the channel is created.
 */
export type OwnedRealtimeChannel = {
  channel: SupabaseRealtimeChannel;
  client: Pick<SupabaseClient, 'removeChannel'>;
  /** Topic the channel was created with; leaves are tracked per topic. */
  topic: string;
};
/**
 * Tracks in-flight channel leaves so a topic is not rejoined before it is free.
 *
 * `RealtimeClient` keys channels by topic, so only a rejoin of a leaving topic
 * has to wait; joining a different topic proceeds immediately. Leaves are tracked
 * per topic because several can be in flight at once. A failed leave keeps its
 * entry so later attempts still decline that topic instead of binding to one that
 * is still occupied.
 */
export const createChannelReleaseLatch = () => {
  const pending = new Map<string, Promise<boolean>>();
  return {
    hold: (owned: OwnedRealtimeChannel, removal: Promise<boolean>): void => {
      const { topic } = owned;
      pending.set(topic, removal);
      // Drop the entry once a clean leave settles, so topics that are never
      // rejoined do not accumulate. Failed leaves are retained on purpose.
      void removal.then(
        (leftCleanly) => {
          if (leftCleanly && pending.get(topic) === removal) pending.delete(topic);
        },
        () => undefined
      );
    },
    /** Synchronous check so callers can skip an await when nothing is leaving. */
    isHolding: (topic: string): boolean => pending.has(topic),
    /** @returns `true` when `topic` is free to join. */
    release: async (topic: string): Promise<boolean> => {
      const inFlight = pending.get(topic);
      if (!inFlight) return true;
      const leftCleanly = await inFlight;
      if (leftCleanly && pending.get(topic) === inFlight) pending.delete(topic);
      return leftCleanly;
    },
  };
};
/** The offline stub resolves with no status; treat that as a clean leave. */
const isCleanLeave = (status: string | undefined): boolean =>
  status === undefined || status === 'ok';
/**
 * Leaves a Realtime channel and waits for the leave to complete.
 *
 * Awaiting is required for correctness when the same topic may be rejoined:
 * `RealtimeClient.channel()` returns the existing channel until its `phx_leave`
 * round-trip settles, and `RealtimeChannel.subscribe()` only rejoins a channel
 * that is already closed. Rejoining too early yields a channel that never joins
 * and never reports an error.
 *
 * @param owned - Channel and its creating client, or `null` for a no-op.
 * @param label - Log prefix identifying the caller.
 * @returns `false` when the topic may still be occupied, so callers can avoid
 *   treating a rejoin as successful. `removeChannel` only tears the channel down
 *   on an `ok` leave, and an `error` reply never closes it.
 */
export const removeOwnedChannel = async (
  owned: OwnedRealtimeChannel | null,
  label: string
): Promise<boolean> => {
  if (!owned) return true;
  try {
    const status = await owned.client.removeChannel(owned.channel as unknown as RealtimeChannel);
    if (isCleanLeave(status)) return true;
    logger.warn(`[${label}] Realtime channel did not leave cleanly:`, { status });
    return false;
  } catch (error) {
    logger.warn(`[${label}] Failed to remove realtime channel:`, error);
    return false;
  }
};
/** Statuses that do not indicate a subscription problem. */
const HEALTHY_CHANNEL_STATUSES = new Set(['SUBSCRIBED', 'CLOSED']);
const describeChannelError = (error: Error | undefined): string | null => error?.message ?? null;
/**
 * `CLOSED` is the expected terminal status while a channel is leaving, but an
 * initial join that reports it has failed, so the caller decides how to read it.
 */
const isHealthyChannelStatus = (status: string, treatClosedAsFailure: boolean): boolean => {
  if (!HEALTHY_CHANNEL_STATUSES.has(status)) return false;
  return !(status === 'CLOSED' && treatClosedAsFailure);
};
/**
 * Logs any subscribe status that is neither a successful join nor the expected
 * terminal status while leaving.
 *
 * Channels that silently fail to join are otherwise invisible: Realtime keeps
 * rejoining forever without surfacing the reason.
 *
 * @returns `true` when the status indicates a failure.
 */
export const logChannelSubscribeFailure = (
  label: string,
  status: string,
  error: Error | undefined,
  context: Record<string, unknown>,
  options?: { treatClosedAsFailure?: boolean }
): boolean => {
  if (isHealthyChannelStatus(status, options?.treatClosedAsFailure === true)) return false;
  logger.warn(`[${label}] Realtime channel is not subscribed:`, {
    ...context,
    error: describeChannelError(error),
    status,
  });
  return true;
};
const REALTIME_BACKGROUND_GRACE_MS = 60_000;
/** Long enough for a raid played over the tab, short enough to drop a forgotten one. */
const REALTIME_HELD_GRACE_MS = 60 * 60_000;
const REALTIME_RESUME_RETRY_MS = 1_000;
let backgroundHolds = 0;
/**
 * Keeps the shared socket open for longer while the tab is hidden.
 *
 * For features whose teammates still need an answer from this tab while the game covers it.
 *
 * @returns Releases the hold; calling it again does nothing.
 */
export const holdRealtimeInBackground = (): (() => void) => {
  let held = true;
  backgroundHolds += 1;
  return () => {
    if (held) backgroundHolds -= 1;
    held = false;
  };
};
type RealtimeTransport = Pick<SupabaseClient['realtime'], 'connect' | 'disconnect' | 'getChannels'>;
type RealtimeSession = { accessToken: string; isCurrent: () => boolean };
type SubscribeCallback = (status: `${REALTIME_SUBSCRIBE_STATES}`, error?: Error) => void;
type SuspendedTransport = {
  isHidden: () => boolean;
  joins: WeakMap<SupabaseRealtimeChannel, SubscribeCallback | undefined>;
};
const suspendedTransports = new WeakMap<RealtimeTransport, SuspendedTransport>();
export const isRealtimeSuspended = (transport: RealtimeTransport): boolean =>
  suspendedTransports.has(toRaw(transport));
export const isRealtimeBackgroundSuspended = (transport: RealtimeTransport): boolean =>
  suspendedTransports.get(toRaw(transport))?.isHidden() ?? false;
/** Delay new joins until resume can give Phoenix an authenticated join payload. */
export const subscribeRealtimeChannel = (
  transport: RealtimeTransport,
  channel: SupabaseRealtimeChannel,
  callback?: SubscribeCallback
): boolean => {
  // Consumers can get the SDK client through Nuxt's reactive injection.
  const pending = suspendedTransports.get(toRaw(transport))?.joins;
  if (pending) {
    pending.set(toRaw(channel), callback);
    transport.connect();
    return false;
  }
  channel.subscribe(callback);
  return true;
};
const subscribeDeferredChannel = (
  channel: SupabaseRealtimeChannel,
  callback?: SubscribeCallback
) => {
  try {
    channel.subscribe(callback);
  } catch (cause) {
    const error = cause instanceof Error ? cause : new Error(String(cause));
    logger.warn('[Realtime] Deferred channel could not subscribe', error);
    try {
      callback?.('CLOSED', error);
    } catch (callbackError) {
      logger.warn('[Realtime] Deferred channel failure callback threw', callbackError);
    }
  }
};
/** Keep channel ownership intact while closing the shared socket in background tabs. */
export const installRealtimeVisibility = (
  inputTransport: RealtimeTransport & Pick<SupabaseClient['realtime'], 'setAuth'>,
  readSession: () => Promise<RealtimeSession | null>,
  page: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'> = document
): (() => void) => {
  const transport = toRaw(inputTransport);
  const originalConnect = transport.connect;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let leaving: Promise<unknown> | null = null;
  let disposed = false;
  let generation = 0;
  let resuming: { version: number; retry: boolean } | undefined;
  // A newer visibility transition, a hidden tab, or teardown invalidates a
  // resume that was queued behind an in-flight disconnect.
  const resumeIsStale = (version: number): boolean =>
    disposed || version !== generation || page.visibilityState === 'hidden';
  const reconnect = () => {
    const pending = suspendedTransports.get(transport)?.joins;
    const channels = transport.getChannels();
    if (channels.length) originalConnect.call(transport);
    suspendedTransports.delete(transport);
    for (const channel of channels) {
      if (pending?.has(channel)) subscribeDeferredChannel(channel, pending.get(channel));
    }
  };
  const authenticateAndReconnect = async (version: number) => {
    const session = await readSession();
    if (!session?.isCurrent() || resumeIsStale(version)) return;
    await transport.setAuth(session.accessToken);
    if (session.isCurrent() && !resumeIsStale(version)) reconnect();
  };
  const resume = async (version: number) => {
    await leaving?.catch(() => undefined);
    if (resumeIsStale(version)) return;
    // The SDK opens the socket while its own token lookup runs. A channel can
    // rejoin with the project key before that lookup returns a user token.
    await authenticateAndReconnect(version);
  };
  const requestResume = (allowRetry = true) => {
    if (resumeIsStale(generation)) return;
    if (resuming?.version === generation) {
      resuming.retry = true;
      return;
    }
    clearTimeout(retryTimer);
    const attempt = { version: generation, retry: false };
    resuming = attempt;
    void resume(attempt.version)
      .catch((error: unknown) => {
        logger.warn('[Realtime] Could not resume background transport', error);
        if (allowRetry && !resumeIsStale(attempt.version)) {
          retryTimer = setTimeout(() => requestResume(false), REALTIME_RESUME_RETRY_MS);
        }
      })
      .finally(() => {
        if (resuming !== attempt) return;
        resuming = undefined;
        if (attempt.retry && suspendedTransports.has(transport)) requestResume();
      });
  };
  const connect = () => {
    if (suspendedTransports.has(transport)) {
      requestResume();
      return;
    }
    if (!disposed) originalConnect.call(transport);
  };
  transport.connect = connect;
  const suspend = () => {
    timer = undefined;
    if (disposed || page.visibilityState !== 'hidden') return;
    generation += 1;
    suspendedTransports.set(transport, {
      isHidden: () => page.visibilityState === 'hidden',
      joins: new WeakMap(),
    });
    const pending = Promise.resolve().then(() => transport.disconnect());
    leaving = pending;
    void pending
      .catch((error: unknown) => logger.warn('[Realtime] Background disconnect failed', error))
      .finally(() => {
        if (leaving === pending) leaving = null;
      });
  };
  /** Holds come and go while the tab is hidden, so they are read again every minute. */
  const suspendWhenDue = (hiddenAt: number) => {
    timer = setTimeout(() => {
      const held = backgroundHolds > 0 && Date.now() - hiddenAt < REALTIME_HELD_GRACE_MS;
      if (held) suspendWhenDue(hiddenAt);
      else suspend();
    }, REALTIME_BACKGROUND_GRACE_MS);
  };
  const resumeIfSuspended = () => {
    if (suspendedTransports.has(transport)) requestResume();
  };
  const visibilityChanged = () => {
    clearTimeout(timer);
    if (page.visibilityState === 'hidden') {
      generation += 1;
      clearTimeout(retryTimer);
      if (!suspendedTransports.has(transport)) suspendWhenDue(Date.now());
      return;
    }
    resumeIfSuspended();
  };
  page.addEventListener('visibilitychange', visibilityChanged);
  window.addEventListener('online', resumeIfSuspended);
  visibilityChanged();
  return () => {
    disposed = true;
    generation += 1;
    clearTimeout(timer);
    clearTimeout(retryTimer);
    page.removeEventListener('visibilitychange', visibilityChanged);
    window.removeEventListener('online', resumeIfSuspended);
    suspendedTransports.delete(transport);
    transport.connect = originalConnect;
  };
};
