import { StorageSerializers, useIntervalFn, useStorage } from '@vueuse/core';
import {
  createTeamMapChannel,
  type TeamMapChannelState,
} from '@/features/maps/utils/teamMapChannel';
import {
  createTeamClearMessage,
  createTeamPositionMessage,
  isTeamPositionExpired,
  isTeamPositionStale,
  parseTeamClearMessage,
  parseTeamPositionMessage,
  teamPositionColor,
  teamPositionPlacement,
  type TeamMapPoint,
  type TeamPositionColor,
  type TeamPositionPlacement,
} from '@/features/maps/utils/teamMapPosition';
import { getTeamIdFromState, useSystemStore } from '@/stores/useSystemStore';
import { useTeamStore } from '@/stores/useTeamStore';
import { getCurrentGameMode } from '@/stores/utils/gameMode';
import { holdRealtimeInBackground } from '@/utils/realtime/channel';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
const CLOCK_INTERVAL_MS = 15_000;
/** Answers everyone who asked in this window with one message. */
const SYNC_REPLY_DELAY_MS = 1_000;
const key = Symbol('app-team-map-positions');
export interface TeamMapMember {
  id: string;
  name: string | null;
  color: TeamPositionColor;
  placement: TeamPositionPlacement;
  /** Latest shared position, or `null` when there is none recent enough to show. */
  point: TeamMapPoint | null;
  ageMs: number;
  stale: boolean;
}
type OwnPosition = Pick<RaidPositionSession, 'position' | 'confirmedMapId' | 'scopedMapId'> & {
  readWhileHidden: () => () => void;
};
/** When each member's current membership began. Leaving and rejoining gives a new value. */
type Memberships = Readonly<Record<string, string>>;
/** What the server answers: a topic, and the memberships it was named after. */
interface TeamMapAccess {
  topic: string;
  members: Memberships;
}
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
function readTeamMapAccess(data: unknown): TeamMapAccess | null {
  const { topic, members } = (data ?? {}) as Partial<Record<keyof TeamMapAccess, unknown>>;
  if (typeof topic !== 'string' || !isRecord(members)) return null;
  // One membership without a join time could not be compared, so none of the answer is used.
  const complete = Object.values(members).every((since) => typeof since === 'string');
  return complete ? { topic, members: members as Memberships } : null;
}
/**
 * The server's latest answer about who is in the team, kept only for the account and team it was
 * read for. Answers that arrive out of order are dropped.
 */
function useMemberships(scope: TeamScope) {
  const latest = shallowRef<{ scope: string; members: Memberships } | null>(null);
  let requests = 0;
  return {
    current: computed(() =>
      latest.value && latest.value.scope === scope.scope.value ? latest.value.members : null
    ),
    /** Call before asking the server; hand the answer to the returned function. */
    expect: () => {
      const request = ++requests;
      const askedFor = scope.scope.value;
      return (access: TeamMapAccess | null) => {
        if (request !== requests) return;
        latest.value = access && askedFor ? { scope: askedFor, members: access.members } : null;
      };
    },
  };
}
/** Which account and team this tab is acting for, and who is in it. */
function useTeamScope() {
  const supabase = useNuxtApp().$supabase;
  const system = useSystemStore();
  const team = useTeamStore();
  const userId = computed(() => supabase?.user.id ?? null);
  const teamId = computed(() => getTeamIdFromState(system.$state, getCurrentGameMode()));
  const roster = computed(() => team.members ?? []);
  const teammates = computed(() => roster.value.filter((id) => id !== userId.value));
  const scope = computed(() => {
    if (!userId.value || !teamId.value) return null;
    return teammates.value.length ? `${userId.value}:${teamId.value}` : null;
  });
  const nameFor = (id: string) => team.memberProfiles?.[id]?.displayName || null;
  return { nameFor, roster, scope, supabase, teamId, teammates, userId };
}
type TeamScope = ReturnType<typeof useTeamScope>;
/** Owner envelope, so removing this account's data from the device removes the choice as well. */
interface SavedSharing {
  _userId: string;
  /** `paused` is saved, so a change of members is never undone without a new choice. */
  data: { teamId: string; joined: Memberships; since: number; paused?: boolean };
}
/**
 * The player's choice to share, which covers one team and the memberships it had at that moment.
 *
 * It ends when the player's own membership ends, so rejoining asks again. Someone who joins later,
 * or leaves and returns, pauses sharing until the player turns it on again. The choice also starts
 * with the next screenshot, so a capture from before it is never sent.
 */
function useSharingChoice(scope: TeamScope, memberships: ComputedRef<Memberships | null>) {
  const saved = useStorage<SavedSharing | null>(STORAGE_KEYS.teamPositionSharing, null, undefined, {
    serializer: StorageSerializers.object,
  });
  const forThisTeam = () => {
    const choice = saved.value;
    if (!scope.scope.value || choice?._userId !== scope.userId.value) return null;
    return choice?.data?.teamId === scope.teamId.value && isRecord(choice.data.joined)
      ? choice.data
      : null;
  };
  const accepted = computed(() => {
    const choice = forThisTeam();
    const known = memberships.value;
    const self = scope.userId.value ?? '';
    return choice && (!known || choice.joined[self] === known[self]) ? choice : null;
  });
  const coversMembers = (members: Memberships) =>
    Object.entries(members).every(([id, since]) => accepted.value?.joined[id] === since);
  /**
   * The teammates on screen pause sharing as soon as they change, while the old topic can still
   * carry the withdrawal. The server's memberships catch changes the screen has not shown.
   */
  const coversEveryone = computed(
    () =>
      scope.teammates.value.every((id) => accepted.value?.joined[id] !== undefined) &&
      (!memberships.value || coversMembers(memberships.value))
  );
  const paused = computed(
    () => accepted.value !== null && (accepted.value.paused === true || !coversEveryone.value)
  );
  function savePause() {
    const choice = saved.value;
    if (!choice || choice.data.paused) return;
    saved.value = { ...choice, data: { ...choice.data, paused: true } };
    // Storage skips an assignment made while it applies another tab's write, so assign once more.
    setTimeout(() => {
      if (saved.value?.data.paused) saved.value = { ...saved.value };
    });
  }
  // Once someone uncovered has been seen, their leaving again must not resume sharing. A choice
  // written while already paused, here or in another tab, is paused too.
  watch(
    [paused, saved],
    ([isPaused]) => {
      if (isPaused) savePause();
    },
    { immediate: true, flush: 'sync' }
  );
  /**
   * Consent names the people on screen with the server's memberships, so it is refused until both
   * list the same people.
   */
  const ready = computed(() => {
    const known = memberships.value;
    if (!known) return false;
    const shown = scope.roster.value;
    const named = Object.keys(known);
    return named.length === shown.length && named.every((id) => shown.includes(id));
  });
  const setSharing = (enabled: boolean) => {
    const [userId, teamId] = [scope.userId.value, scope.teamId.value];
    if (!enabled) {
      saved.value = null;
      return;
    }
    if (!ready.value || !userId || !teamId) return;
    const joined = Object.fromEntries(
      scope.roster.value.map((id) => [id, memberships.value![id]!])
    );
    saved.value = { _userId: userId, data: { teamId, joined, since: Date.now() } };
  };
  return {
    coversMembers,
    covers: (point: TeamMapPoint) =>
      accepted.value !== null && point.capturedAt >= accepted.value.since,
    paused,
    ready,
    setSharing,
    sharing: computed(() => accepted.value !== null && !paused.value),
  };
}
/** The player's own latest screenshot position, once it is known which map it belongs to. */
function useOwnPoint(raid: OwnPosition) {
  const mapId = computed(() => raid.confirmedMapId?.value ?? raid.scopedMapId?.value ?? null);
  return computed<TeamMapPoint | null>(() => {
    const position = raid.position.value;
    return position && mapId.value ? { ...position, mapId: mapId.value } : null;
  });
}
function useReceivedPositions(scope: TeamScope) {
  const received = shallowRef<Record<string, TeamMapPoint>>({});
  const time = ref(Date.now());
  const tick = () => {
    time.value = Date.now();
  };
  const clock = useIntervalFn(tick, CLOCK_INTERVAL_MS, { immediate: false });
  const forget = (id: string) => {
    const { [id]: _removed, ...rest } = received.value;
    received.value = rest;
  };
  const visiblePoint = (id: string) => {
    const point = received.value[id];
    return point && !isTeamPositionExpired(point, time.value) ? point : null;
  };
  const members = computed<TeamMapMember[]>(() =>
    scope.teammates.value.map((id, index) => {
      const point = visiblePoint(id);
      return {
        id,
        name: scope.nameFor(id),
        color: teamPositionColor(scope.roster.value, id),
        placement: teamPositionPlacement(index),
        point,
        ageMs: point ? Math.max(0, time.value - point.capturedAt) : 0,
        stale: point !== null && isTeamPositionStale(point, time.value),
      };
    })
  );
  return {
    resume: () => {
      tick();
      clock.resume();
    },
    /** Nothing arrives while the channel is closed, not even a withdrawal, so nothing is kept. */
    pause: () => {
      clock.pause();
      received.value = {};
    },
    members,
    forget,
    accept: (payload: unknown) => {
      tick();
      const message = parseTeamPositionMessage(payload, scope.teammates.value, time.value);
      if (message) received.value = { ...received.value, [message.userId]: message.point };
    },
    remove: (payload: unknown) => {
      const id = parseTeamClearMessage(payload, scope.teammates.value);
      if (id) forget(id);
    },
    reset: () => {
      received.value = {};
    },
  };
}
/**
 * Shares screenshot positions between teammates while they are online.
 *
 * Nothing is stored: a position travels from one browser to the others over the team's private
 * channel, and whoever joins late asks the sharers to send theirs again.
 */
export function provideAppTeamMapPositions(raid: OwnPosition) {
  const scope = useTeamScope();
  const ownPoint = useOwnPoint(raid);
  const received = useReceivedPositions(scope);
  const state = ref<TeamMapChannelState>('idle');
  const viewers = ref(0);
  const memberships = useMemberships(scope);
  const { covers, coversMembers, paused, ready, setSharing, sharing } = useSharingChoice(
    scope,
    memberships.current
  );
  const active = computed(() => scope.scope.value !== null && (sharing.value || viewers.value > 0));
  const outgoing = computed(() => {
    const point = sharing.value ? ownPoint.value : null;
    return point && covers(point) ? point : null;
  });
  /** Whose position the team has now. Kept apart from the session, which sign-out ends first. */
  let sentAs: string | null = null;
  let replyTimer: ReturnType<typeof setTimeout> | undefined;
  /** By topic. A topic is named after its memberships, so an entry never goes out of date. */
  const topicMembers = new Map<string, Memberships>();
  const channel = createTeamMapChannel({
    getClient: () => scope.supabase.client,
    readTopic: async () => {
      const answer = memberships.expect();
      const { data, error } = await scope.supabase.client.rpc('get_team_map_access', {
        p_team_id: scope.teamId.value,
      });
      if (error) throw error;
      const access = readTeamMapAccess(data);
      if (access) topicMembers.set(access.topic, access.members);
      answer(access);
      return access?.topic ?? null;
    },
    onState: (next) => {
      state.value = next;
      if (next === 'locked') received.reset();
    },
    onJoined: () => {
      const message = positionMessage();
      if (message) channel.send('position', message);
      channel.send('sync', {});
    },
    onEvent: (event, payload) => handlers[event](payload),
  });
  const handlers = {
    position: received.accept,
    clear: received.remove,
    sync: () => {
      replyTimer ??= setTimeout(() => {
        replyTimer = undefined;
        sendPosition();
      }, SYNC_REPLY_DELAY_MS);
    },
  };
  /**
   * Asks the server's roster and not the one on screen, because a newcomer can join the topic
   * before this tab hears about them.
   */
  function reachesOnlyAccepted() {
    const members = topicMembers.get(channel.topic() ?? '');
    return members !== undefined && coversMembers(members);
  }
  function positionMessage() {
    const point = outgoing.value;
    const sender = scope.userId.value;
    if (!point || !sender || isTeamPositionExpired(point, Date.now())) return null;
    if (!reachesOnlyAccepted()) return null;
    sentAs = sender;
    return createTeamPositionMessage(sender, point, Date.now());
  }
  function sendPosition() {
    if (outgoing.value) void channel.sendConfirmed('position', positionMessage);
  }
  function withdrawPosition() {
    if (sentAs) channel.send('clear', createTeamClearMessage(sentAs));
    sentAs = null;
  }
  const channelKey = computed(() =>
    active.value ? [scope.scope.value, ...[...scope.roster.value].sort()].join() : null
  );
  let openKey: string | null = null;
  function moveChannel(next: string | null) {
    openKey = next;
    if (next) {
      received.resume();
      void channel.restart();
      return;
    }
    received.pause();
    channel.stop();
  }
  // One watcher, because both can change at once: the position is withdrawn while the channel is
  // still joined, and a changed roster waits for the new topic, whose join sends the position.
  watch(
    [outgoing, channelKey],
    ([point, next], [previous]) => {
      if (!point) withdrawPosition();
      if (next !== openKey) moveChannel(next);
      else if (point !== previous) sendPosition();
    },
    { immediate: true }
  );
  watch(scope.scope, received.reset);
  // A position belongs to the membership it was sent under.
  watch(memberships.current, (next, previous) => {
    for (const [id, since] of Object.entries(previous ?? {}))
      if (next && next[id] !== since) received.forget(id);
  });
  // The game usually covers this tab. Without these, new screenshots would wait until the player
  // comes back, and teammates who open the map a minute later would find nobody to answer them.
  // A locked team has nobody to send to, so its tab reads nothing behind the game.
  watch(
    () => sharing.value && state.value !== 'locked',
    (enabled, _previous, onCleanup) => {
      if (!enabled) return;
      const releases = [holdRealtimeInBackground(), raid.readWhileHidden()];
      onCleanup(() => releases.forEach((release) => release()));
    },
    { immediate: true }
  );
  onScopeDispose(() => {
    clearTimeout(replyTimer);
    channel.stop();
  });
  const session = {
    state: readonly(state),
    members: received.members,
    ownColor: computed(() => teamPositionColor(scope.roster.value, scope.userId.value ?? '')),
    sharing,
    /** On before someone new joined the team, and off until the player turns it on again. */
    paused,
    /** False until the server has confirmed everyone on screen, so consent can name them. */
    ready,
    setSharing: (enabled: boolean) => {
      // The page that sent the marker may be gone, so switching off always withdraws it.
      const user = scope.userId.value;
      if (!enabled && user) channel.send('clear', createTeamClearMessage(user));
      setSharing(enabled);
    },
    /** Support can start at any time, so a locked team is checked again when someone looks. */
    recheck: () => {
      if (active.value && (state.value !== 'connected' || !ready.value)) void channel.refresh();
    },
    /** Keeps the channel open while a map is on screen. Returns the release. */
    watchFromMap: () => {
      viewers.value += 1;
      return () => {
        viewers.value -= 1;
      };
    },
  };
  provide(key, session);
  return session;
}
export type TeamMapPositionsSession = ReturnType<typeof provideAppTeamMapPositions>;
export function useOptionalAppTeamMapPositions() {
  return inject<TeamMapPositionsSession | undefined>(key, undefined);
}
