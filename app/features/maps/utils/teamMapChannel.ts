import { logger } from '@/utils/logger';
import {
  createChannelReleaseLatch,
  isRealtimeSuspended,
  logChannelSubscribeFailure,
  removeOwnedChannel,
  subscribeRealtimeChannel,
  type OwnedRealtimeChannel,
} from '@/utils/realtime/channel';
import type { SupabaseClient } from '@supabase/supabase-js';
export type TeamMapChannelState = 'idle' | 'connecting' | 'connected' | 'locked' | 'error';
export type TeamMapEvent = 'position' | 'clear' | 'sync';
type TeamMapClient = Pick<SupabaseClient, 'channel' | 'removeChannel' | 'realtime'>;
type OwnedTeamMapChannel = OwnedRealtimeChannel & { client: TeamMapClient };
interface TeamMapChannelDeps {
  getClient: () => TeamMapClient;
  /** The topic this account may use now, or `null` when nobody in the team supports. */
  readTopic: () => Promise<string | null>;
  onState: (state: TeamMapChannelState) => void;
  /** Runs on every join, including the SDK's own rejoins after a lost connection. */
  onJoined: () => void;
  onEvent: (event: TeamMapEvent, payload: unknown) => void;
}
const LABEL = 'TeamMapPositions';
const EVENTS: readonly TeamMapEvent[] = ['position', 'clear', 'sync'];
const RETRY_DELAY_MS = 30_000;
/**
 * Owns the one private broadcast channel a team's screenshot positions travel on.
 *
 * The server names the topic after the team and its exact roster, and only while a member
 * supports, so every refresh asks for it again instead of building it here.
 */
export function createTeamMapChannel(deps: TeamMapChannelDeps) {
  const release = createChannelReleaseLatch();
  let owned: OwnedTeamMapChannel | null = null;
  /** Channels whose leave has not been confirmed, by topic. */
  const left = new Map<string, OwnedTeamMapChannel>();
  let joined = false;
  let refused = false;
  let version = 0;
  // Keep only a reader so a retry rechecks sharing consent, roster and expiry.
  let pendingSend: (() => void) | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  const clearRetry = () => {
    clearTimeout(retryTimer);
    retryTimer = undefined;
  };
  const retryLater = () => {
    clearRetry();
    retryTimer = setTimeout(() => void refresh(), RETRY_DELAY_MS);
  };
  const remove = (leaving: OwnedTeamMapChannel) => {
    const { topic } = leaving;
    left.set(topic, leaving);
    const removal = removeOwnedChannel(leaving, LABEL);
    release.hold(leaving, removal);
    void removal.then((leftCleanly) => {
      if (leftCleanly && left.get(topic) === leaving) left.delete(topic);
    });
  };
  const leave = () => {
    pendingSend = undefined;
    clearRetry();
    // Disowned first: removing a channel can report it closed before the call returns.
    const leaving = owned;
    owned = null;
    joined = false;
    if (leaving) remove(leaving);
  };
  /** A failed leave keeps its topic occupied, so it has to be left again before the next try. */
  const leaveAgain = (topic: string) => {
    const stuck = left.get(topic);
    if (stuck) remove(stuck);
    fail();
  };
  const fail = () => {
    leave();
    deps.onState('error');
    retryLater();
  };
  const handleJoined = () => {
    pendingSend = undefined;
    clearRetry();
    joined = true;
    refused = false;
    deps.onState('connected');
    deps.onJoined();
  };
  /**
   * The SDK keeps rejoining the same topic, which stays refused once the roster changed.
   *
   * Only the status is logged: the server's own text can name the topic, and with it the team.
   */
  const handleLost = (status: string) => {
    joined = false;
    logChannelSubscribeFailure(LABEL, status, undefined, {});
    if (status === 'CLOSED') return fail();
    refused = true;
    deps.onState('error');
    retryLater();
  };
  const handleStatus = (source: OwnedTeamMapChannel, status: string) => {
    if (owned !== source) return;
    if (status === 'SUBSCRIBED') return handleJoined();
    if (isRealtimeSuspended(source.client.realtime)) joined = false;
    else handleLost(status);
  };
  const join = (topic: string) => {
    const client = deps.getClient();
    const channel = client.channel(topic, { config: { private: true } });
    const next: OwnedTeamMapChannel = { channel, client, topic };
    for (const event of EVENTS) {
      channel.on('broadcast', { event }, ({ payload }) => {
        if (owned === next) deps.onEvent(event, payload);
      });
    }
    owned = next;
    refused = false;
    subscribeRealtimeChannel(client.realtime, channel, (status) => handleStatus(next, status));
  };
  const switchTo = async (topic: string, request: number) => {
    leave();
    deps.onState('connecting');
    const free = await release.release(topic);
    if (request !== version) return;
    if (free) join(topic);
    else leaveAgain(topic);
  };
  /** @returns `true` when the channel already carried this topic and stays on it. */
  const applyTopic = async (topic: string | null, request: number): Promise<boolean> => {
    if (!topic) {
      leave();
      deps.onState('locked');
      return false;
    }
    if (owned?.topic === topic && !refused) {
      const deliver = pendingSend;
      pendingSend = undefined;
      deliver?.();
      return true;
    }
    await switchTo(topic, request);
    return false;
  };
  const keepAfterFailedRead = (error: unknown) => {
    logger.warn(`[${LABEL}] Could not read the team topic`, error);
    if (joined) retryLater();
    else fail();
  };
  /** @returns `true` when the server just confirmed the topic this channel is already on. */
  async function refresh(): Promise<boolean> {
    clearRetry();
    const request = ++version;
    try {
      const topic = await deps.readTopic();
      return request === version && (await applyTopic(topic, request));
    } catch (error) {
      if (request === version) keepAfterFailedRead(error);
      return false;
    }
  }
  /** @returns `false` when disconnected, which drops the message: `onJoined` has to make up for it. */
  const send = (event: TeamMapEvent, payload: Record<string, unknown>): boolean => {
    if (!owned || !joined) return false;
    void owned.channel.send({ type: 'broadcast', event, payload });
    return true;
  };
  return {
    /** The topic this channel is on, so a caller can check who it reaches before sending. */
    topic: () => owned?.topic ?? null,
    refresh,
    /** For a changed roster: nothing may reach the previous topic while the new one is read. */
    restart: () => {
      leave();
      deps.onState('connecting');
      return refresh();
    },
    /**
     * Sends only after the server confirmed the topic, because Realtime keeps letting a removed
     * teammate read the previous one. A moved channel sends on joining instead.
     */
    sendConfirmed: async (event: TeamMapEvent, read: () => Record<string, unknown> | null) => {
      if (!joined) return;
      pendingSend = () => {
        const payload = read();
        if (payload) send(event, payload);
      };
      await refresh();
    },
    stop: () => {
      version += 1;
      leave();
      deps.onState('idle');
    },
    send,
  };
}
