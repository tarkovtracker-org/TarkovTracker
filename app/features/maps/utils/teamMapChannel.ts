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
  let left: OwnedTeamMapChannel | null = null;
  let joined = false;
  let refused = false;
  let version = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  const clearRetry = () => {
    clearTimeout(retryTimer);
    retryTimer = undefined;
  };
  const retryLater = () => {
    clearRetry();
    retryTimer = setTimeout(() => void refresh(), RETRY_DELAY_MS);
  };
  const leave = () => {
    clearRetry();
    if (owned) {
      left = owned;
      release.hold(left, removeOwnedChannel(left, LABEL));
    }
    owned = null;
    joined = false;
  };
  /** A failed leave keeps its topic occupied, so it has to be left again before the next try. */
  const leaveAgain = (topic: string) => {
    if (left?.topic === topic) release.hold(left, removeOwnedChannel(left, LABEL));
    fail();
  };
  const fail = () => {
    leave();
    deps.onState('error');
    retryLater();
  };
  const handleJoined = () => {
    clearRetry();
    joined = true;
    refused = false;
    deps.onState('connected');
    deps.onJoined();
  };
  /** The SDK keeps rejoining the same topic, which stays refused once the roster changed. */
  const handleLost = (status: string, error: Error | undefined) => {
    joined = false;
    logChannelSubscribeFailure(LABEL, status, error, {});
    if (status === 'CLOSED') return fail();
    refused = true;
    deps.onState('error');
    retryLater();
  };
  const handleStatus = (source: OwnedTeamMapChannel, status: string, error?: Error) => {
    if (owned !== source) return;
    if (status === 'SUBSCRIBED') return handleJoined();
    if (isRealtimeSuspended(source.client.realtime)) joined = false;
    else handleLost(status, error);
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
    subscribeRealtimeChannel(client.realtime, channel, (status, error) =>
      handleStatus(next, status, error)
    );
  };
  const switchTo = async (topic: string, request: number) => {
    leave();
    deps.onState('connecting');
    const free = await release.release(topic);
    if (request !== version) return;
    if (free) join(topic);
    else leaveAgain(topic);
  };
  const applyTopic = async (topic: string | null, request: number) => {
    if (!topic) {
      leave();
      deps.onState('locked');
      return;
    }
    if (owned?.topic !== topic || refused) await switchTo(topic, request);
  };
  async function refresh(): Promise<void> {
    clearRetry();
    const request = ++version;
    try {
      const topic = await deps.readTopic();
      if (request === version) await applyTopic(topic, request);
    } catch (error) {
      if (request !== version) return;
      logger.warn(`[${LABEL}] Could not read the team topic`, error);
      if (joined) retryLater();
      else fail();
    }
  }
  return {
    refresh,
    /** For a changed roster: nothing may reach the previous topic while the new one is read. */
    restart: () => {
      leave();
      deps.onState('connecting');
      return refresh();
    },
    stop: () => {
      version += 1;
      leave();
      deps.onState('idle');
    },
    /** Dropped while disconnected: joining sends the current position again anyway. */
    send: (event: TeamMapEvent, payload: Record<string, unknown>) => {
      if (owned && joined) void owned.channel.send({ type: 'broadcast', event, payload });
    },
  };
}
