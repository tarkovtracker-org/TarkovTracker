import { useIntervalFn, useStorage } from '@vueuse/core';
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
    clock,
    members,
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
  const savedScope = useStorage<string | null>(STORAGE_KEYS.teamPositionSharing, null);
  const sharing = computed(
    () => scope.scope.value !== null && savedScope.value === scope.scope.value
  );
  const active = computed(() => scope.scope.value !== null && (sharing.value || viewers.value > 0));
  const outgoing = computed(() => (sharing.value ? ownPoint.value : null));
  let sent = false;
  let replyTimer: ReturnType<typeof setTimeout> | undefined;
  const channel = createTeamMapChannel({
    getClient: () => scope.supabase.client,
    readTopic: async () => {
      const { data, error } = await scope.supabase.client.rpc('get_team_map_topic', {
        p_team_id: scope.teamId.value,
      });
      if (error) throw error;
      return typeof data === 'string' ? data : null;
    },
    onState: (next) => {
      state.value = next;
      if (next === 'locked') received.reset();
    },
    onJoined: () => {
      sendPosition();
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
  function sendPosition() {
    const point = outgoing.value;
    const sender = scope.userId.value;
    if (!point || !sender || isTeamPositionExpired(point, Date.now())) return;
    channel.send('position', createTeamPositionMessage(sender, point, Date.now()));
    sent = true;
  }
  function withdrawPosition() {
    const sender = scope.userId.value;
    if (sent && sender) channel.send('clear', createTeamClearMessage(sender));
    sent = false;
  }
  const channelKey = computed(() =>
    active.value ? [scope.scope.value, ...[...scope.roster.value].sort()].join() : null
  );
  let openKey: string | null = null;
  // Runs before the channel moves, so a changed roster waits for the new topic and its join.
  watch(outgoing, (point) => {
    if (!point) withdrawPosition();
    else if (openKey === channelKey.value) sendPosition();
  });
  watch(
    channelKey,
    (next) => {
      openKey = next;
      if (next) {
        received.clock.resume();
        void channel.restart();
        return;
      }
      received.clock.pause();
      channel.stop();
    },
    { immediate: true }
  );
  watch(scope.scope, received.reset);
  // The game usually covers this tab. Without these, new screenshots would wait until the player
  // comes back, and teammates who open the map a minute later would find nobody to answer them.
  watch(
    sharing,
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
    setSharing: (enabled: boolean) => {
      savedScope.value = enabled ? scope.scope.value : null;
    },
    /** Support can start at any time, so a locked team is checked again when someone looks. */
    recheck: () => {
      if (active.value && state.value !== 'connected') void channel.refresh();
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
