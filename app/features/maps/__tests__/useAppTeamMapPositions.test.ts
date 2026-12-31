// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, nextTick, reactive, ref, shallowRef, type Ref } from 'vue';
import {
  provideAppTeamMapPositions,
  type TeamMapPositionsSession,
} from '@/features/maps/composables/useAppTeamMapPositions';
import { removeAccountDeviceData } from '@/stores/tarkov/deviceData';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import { parseUserScopedStorage } from '@/utils/userScopedStorage';
interface FakeTeam {
  members: string[];
  membersTeamId: string | null;
  memberProfiles: Record<string, { displayName: string | null }>;
}
interface PlayerContext {
  supabase: unknown;
  system: { $state: { teamId: string | null } };
  team: FakeTeam;
}
// Every simulated player runs the whole composable; this is whose stores it reads while it starts.
const starting = vi.hoisted(() => ({ player: undefined as unknown }));
const storageOptions = vi.hoisted((): unknown[][] => []);
const storageMode = vi.hoisted(() => ({ real: false }));
const player = () => starting.player as PlayerContext;
mockNuxtImport('useNuxtApp', () => () => ({ $supabase: player().supabase }));
vi.mock('@/utils/logger', () => ({ logger: { warn: vi.fn(), debug: vi.fn() } }));
vi.mock('@/stores/utils/gameMode', () => ({ getCurrentGameMode: () => 'pvp' }));
vi.mock('@/stores/useSystemStore', () => ({
  useSystemStore: () => player().system,
  getTeamIdFromState: (state: { teamId: string | null }) => state.teamId,
}));
vi.mock('@/stores/useTeamStore', () => ({ useTeamStore: () => player().team }));
// Each player has their own browser, so their saved choice must not leak into the others.
vi.mock('@vueuse/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vueuse/core')>();
  return {
    ...actual,
    useStorage: (...options: Parameters<typeof actual.useStorage>) => {
      storageOptions.push(options);
      return storageMode.real ? actual.useStorage(...options) : ref(null);
    },
  };
});
type Handler = (message: { payload: unknown }) => void;
interface Member {
  topic: string;
  handlers: Map<string, Handler>;
}
/** Stands in for Realtime: one topic per roster, and only while someone in it supports. */
function createServer() {
  const joined = new Set<Member>();
  const supporters = new Set<string>();
  const rosters = new Map<string, string[]>();
  let messages = 0;
  /** How long the server takes to answer. */
  const latency = { ms: 0 };
  /** Bumped by `rejoin`, like a fresh `joined_at`. */
  const epochs = new Map<string, number>();
  const since = (id: string) => String(epochs.get(id) ?? 1);
  const rejoin = (id: string) => epochs.set(id, (epochs.get(id) ?? 1) + 1);
  const accessFor = (teamId: string, userId: string) => {
    const roster = rosters.get(teamId) ?? [];
    if (!roster.includes(userId) || !roster.some((id) => supporters.has(id))) return null;
    const named = [...roster].sort().map((id) => `${id}@${since(id)}`);
    return {
      topic: `team-map:${teamId}:${named.join('+')}`,
      members: Object.fromEntries(roster.map((id) => [id, since(id)])),
    };
  };
  const sent: string[] = [];
  const deliver = (from: Member, event: string, payload: unknown) => {
    messages += 1;
    sent.push(event);
    for (const member of joined) {
      if (member === from || member.topic !== from.topic) continue;
      messages += 1;
      member.handlers.get(event)?.({ payload: structuredClone(payload) });
    }
  };
  const clientFor = (userId: string) => ({
    realtime: {},
    rpc: async (_name: string, { p_team_id }: { p_team_id: string }) => {
      const data = accessFor(p_team_id, userId);
      const { ms } = latency;
      if (ms) await new Promise((resolve) => setTimeout(resolve, ms));
      return { data, error: null };
    },
    removeChannel: async (channel: Member) => {
      joined.delete(channel);
      return 'ok';
    },
    channel: (topic: string) => {
      const member: Member = { topic, handlers: new Map() };
      return Object.assign(member, {
        on: (_type: string, { event }: { event: string }, handler: Handler) =>
          member.handlers.set(event, handler),
        send: async ({ event, payload }: { event: string; payload: unknown }) =>
          deliver(member, event, payload),
        subscribe: (callback: (status: string) => void) => {
          joined.add(member);
          callback('SUBSCRIBED');
        },
      });
    },
  });
  return { clientFor, latency, rejoin, rosters, sent, supporters, countMessages: () => messages };
}
const TEAM = 'team-1';
type Server = ReturnType<typeof createServer>;
type OwnPosition = Parameters<typeof provideAppTeamMapPositions>[0];
const wrappers: { unmount: () => void }[] = [];
function startPlayer(server: Server, id: string, roster: string[]) {
  const position: OwnPosition['position'] = shallowRef(null);
  const scopedMapId: Ref<string | null> = ref('customs');
  const team: FakeTeam = reactive({
    members: roster,
    membersTeamId: TEAM,
    memberProfiles: Object.fromEntries(roster.map((member) => [member, { displayName: member }])),
  });
  const user = reactive<{ id: string | null }>({ id });
  const context: PlayerContext = {
    supabase: { client: server.clientFor(id), user },
    system: { $state: reactive({ teamId: TEAM }) },
    team,
  };
  starting.player = context;
  const hiddenReaders = ref(0);
  const readWhileHidden = () => {
    hiddenReaders.value += 1;
    return () => {
      hiddenReaders.value -= 1;
    };
  };
  let session!: TeamMapPositionsSession;
  const wrapper = mount(
    defineComponent({
      setup() {
        session = provideAppTeamMapPositions({ position, readWhileHidden, scopedMapId });
        return () => null;
      },
    })
  );
  wrappers.push(wrapper);
  const capture = (x: number, capturedAt = Date.now()) => {
    position.value = { x, y: 1, z: 2, heading: 0.5, capturedAt };
  };
  const sees = () =>
    Object.fromEntries(
      session.members.value.flatMap(({ id: member, point }) => (point ? [[member, point.x]] : []))
    );
  return {
    capture,
    hiddenReaders,
    position,
    scopedMapId,
    sees,
    session,
    system: context.system,
    team,
    user,
    wrapper,
  };
}
function startTeam(ids: string[], supporters: string[]) {
  const server = createServer();
  server.rosters.set(TEAM, ids);
  for (const id of supporters) server.supporters.add(id);
  return { server, players: ids.map((id) => startPlayer(server, id, [...ids])) };
}
const settle = async (ms = 0) => {
  await nextTick();
  await vi.advanceTimersByTimeAsync(ms);
  await nextTick();
};
/** Turns sharing on as the panel does: with the map open, after the server answered. */
async function share(...players: ReturnType<typeof startPlayer>[]) {
  const releases = players.map(({ session }) => session.watchFromMap());
  await settle();
  for (const { session } of players) session.setSharing(true);
  releases.forEach((release) => release());
  await settle();
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount();
  vi.useRealTimers();
  storageMode.real = false;
  localStorage.clear();
});
describe('team map positions', () => {
  it('shows four teammates each other when only one of them supports', async () => {
    const { players } = startTeam(['ana', 'ben', 'cy', 'dee'], ['cy']);
    for (const { session } of players) session.watchFromMap();
    await share(...players);
    players.forEach(({ capture }, index) => capture(index + 1));
    await settle();
    expect(players[0]!.sees()).toEqual({ ben: 2, cy: 3, dee: 4 });
    expect(players[3]!.sees()).toEqual({ ana: 1, ben: 2, cy: 3 });
    const colors = players[0]!.session.members.value.map(({ color }) => color.swatch);
    expect(new Set([...colors, players[0]!.session.ownColor.value.swatch]).size).toBe(4);
    // Ana looks the same to everyone, including in her own panel.
    const ana = players[3]!.session.members.value.find(({ id }) => id === 'ana');
    expect(ana!.color).toEqual(players[0]!.session.ownColor.value);
  });
  it('reads screenshots behind the game only while sharing', async () => {
    const { players } = startTeam(['ana', 'ben'], ['ana']);
    const ana = players[0]!;
    ana.session.watchFromMap();
    await settle();
    expect(ana.hiddenReaders.value).toBe(0);
    ana.session.setSharing(true);
    await settle();
    expect(ana.hiddenReaders.value).toBe(1);
    ana.session.setSharing(false);
    await settle();
    expect(ana.hiddenReaders.value).toBe(0);
  });
  it('does nothing for a team without a supporter until one starts', async () => {
    const { players, server } = startTeam(['ana', 'ben'], []);
    const [ana, ben] = players as [(typeof players)[0], (typeof players)[0]];
    ben.session.watchFromMap();
    await share(ana);
    ana.capture(1);
    await settle();
    expect(ana.session.ready.value).toBe(false);
    expect(ana.session.sharing.value).toBe(false);
    expect(ben.session.state.value).toBe('locked');
    expect(ben.sees()).toEqual({});
    expect(ana.hiddenReaders.value).toBe(0);
    expect(server.countMessages()).toBe(0);
    server.supporters.add('ben');
    ben.session.recheck();
    await share(ana);
    ana.capture(2);
    await settle(1_000);
    expect(ben.sees()).toEqual({ ana: 2 });
  });
  it('keeps a screenshot taken as a teammate is removed from reaching them', async () => {
    const { players, server } = startTeam(['ana', 'ben', 'cy'], ['ana']);
    const [ana, ben, cy] = players as [
      (typeof players)[0],
      (typeof players)[0],
      (typeof players)[0],
    ];
    for (const { session } of players) session.watchFromMap();
    await share(ana);
    ana.capture(1);
    await settle();
    expect(ben.sees()).toEqual({ ana: 1 });
    server.rosters.set(TEAM, ['ana', 'cy']);
    for (const { team } of [ana, cy]) team.members = ['ana', 'cy'];
    ana.capture(2);
    await settle(1_000);
    expect(cy.sees()).toEqual({ ana: 2 });
    expect(ben.sees()).toEqual({ ana: 1 });
  });
  it('sends nothing for a player who has not turned sharing on', async () => {
    const { players, server } = startTeam(['ana', 'ben'], ['ana']);
    for (const { session } of players) session.watchFromMap();
    await settle();
    const before = server.countMessages();
    players[0]!.capture(1);
    await settle();
    expect(server.countMessages()).toBe(before);
    expect(players[1]!.sees()).toEqual({});
  });
  it('gives a teammate who opens the map later the latest positions', async () => {
    const { players } = startTeam(['ana', 'ben', 'cy'], ['ana']);
    await share(players[0]!, players[1]!);
    players[0]!.capture(1);
    players[1]!.capture(2);
    await settle(60_000);
    players[2]!.session.watchFromMap();
    await settle(1_000);
    expect(players[2]!.sees()).toEqual({ ana: 1, ben: 2 });
    expect(players[2]!.session.members.value[0]!.ageMs).toBeGreaterThanOrEqual(60_000);
  });
  it('fades an old position and then removes it', async () => {
    const { players } = startTeam(['ana', 'ben'], ['ana']);
    const [ana, ben] = players as [(typeof players)[0], (typeof players)[0]];
    ben.session.watchFromMap();
    await share(ana);
    ana.capture(1);
    await settle();
    expect(ben.session.members.value[0]!.stale).toBe(false);
    await settle(2 * 60_000);
    expect(ben.session.members.value[0]!.stale).toBe(true);
    await settle(8 * 60_000);
    expect(ben.sees()).toEqual({});
  });
  it('removes the marker when a player stops sharing or their raid resets', async () => {
    const { players } = startTeam(['ana', 'ben'], ['ana']);
    const [ana, ben] = players as [(typeof players)[0], (typeof players)[0]];
    ben.session.watchFromMap();
    await share(ana);
    ana.capture(1);
    await settle();
    ana.position.value = null;
    await settle();
    expect(ben.sees()).toEqual({});
    ana.capture(2);
    await settle();
    expect(ben.sees()).toEqual({ ana: 2 });
    ana.session.setSharing(false);
    await settle();
    expect(ben.sees()).toEqual({});
  });
  it('sends nothing to a removed teammate even before the sharer hears about it', async () => {
    const { players, server } = startTeam(['ana', 'ben', 'cy'], ['ana']);
    const [ana, ben] = players as [(typeof players)[0], (typeof players)[0]];
    ben.session.watchFromMap();
    await share(ana);
    ana.capture(1);
    await settle();
    expect(ben.sees()).toEqual({ ana: 1 });
    // Only the server knows: the membership event is late, or was lost.
    server.rosters.set(TEAM, ['ana', 'cy']);
    ana.capture(2);
    await settle(1_000);
    expect(ben.sees()).toEqual({ ana: 1 });
  });
  it('pauses for someone new until the player turns sharing on again', async () => {
    const { players, server } = startTeam(['ana', 'ben'], ['ana']);
    const [ana, ben] = players as [(typeof players)[0], (typeof players)[0]];
    // The switch lives on the map, so the map stays open.
    ana.session.watchFromMap();
    ben.session.watchFromMap();
    await share(ana);
    ana.capture(1);
    await settle();
    expect(ben.sees()).toEqual({ ana: 1 });
    const grown = ['ana', 'ben', 'cy'];
    server.rosters.set(TEAM, grown);
    const cy = startPlayer(server, 'cy', grown);
    cy.session.watchFromMap();
    for (const { team } of [ana, ben]) team.members = [...grown];
    await settle(1_000);
    expect(ana.session.sharing.value).toBe(false);
    expect(ana.session.paused.value).toBe(true);
    ana.capture(2);
    await settle(1_000);
    expect(cy.sees()).toEqual({});
    expect(ben.sees()).toEqual({});
    ana.session.setSharing(true);
    await settle(1_000);
    expect(cy.sees()).toEqual({});
    ana.capture(3);
    await settle(1_000);
    expect(cy.sees()).toEqual({ ana: 3 });
    expect(ana.session.paused.value).toBe(false);
  });
  it('sends nothing to a newcomer the sharer has not heard about yet', async () => {
    const { players, server } = startTeam(['ana', 'ben'], ['ana']);
    const ana = players[0]!;
    await share(ana);
    ana.capture(1);
    await settle();
    // Only the server and the newcomer know: the sharer's membership event is late, or was lost.
    const grown = ['ana', 'ben', 'cy'];
    server.rosters.set(TEAM, grown);
    const cy = startPlayer(server, 'cy', grown);
    cy.session.watchFromMap();
    await settle(1_000);
    ana.capture(2);
    await settle(60_000);
    // The server's answer before that send named the newcomer.
    expect(ana.session.paused.value).toBe(true);
    expect(cy.sees()).toEqual({});
    ana.team.members = [...grown];
    await settle();
    expect(ana.session.paused.value).toBe(true);
    ana.session.setSharing(true);
    ana.capture(3);
    await settle(1_000);
    expect(cy.sees()).toEqual({ ana: 3 });
  });
  it('keeps a switch left off after the unseen newcomer leaves', async () => {
    const { players, server } = startTeam(['ana', 'ben'], ['ana']);
    const [ana, ben] = players as [(typeof players)[0], (typeof players)[0]];
    ben.session.watchFromMap();
    const leaveMap = ana.session.watchFromMap();
    await settle();
    ana.session.setSharing(true);
    ana.capture(1);
    await settle(1_000);
    server.rosters.set(TEAM, ['ana', 'ben', 'cy']);
    ana.capture(2);
    await settle(1_000);
    ana.session.setSharing(true);
    await settle(1_000);
    expect(ana.session.sharing.value).toBe(false);
    server.rosters.set(TEAM, ['ana', 'ben']);
    leaveMap();
    await settle();
    ana.session.watchFromMap();
    await settle(1_000);
    expect(ana.session.sharing.value).toBe(false);
  });
  it('records no consent while the server names someone the screen does not', async () => {
    const { players, server } = startTeam(['ana', 'ben'], ['ana']);
    const ana = players[0]!;
    server.rosters.set(TEAM, ['ana', 'ben', 'cy']);
    ana.session.watchFromMap();
    await settle(1_000);
    expect(ana.session.ready.value).toBe(false);
    ana.session.setSharing(true);
    expect(ana.session.sharing.value).toBe(false);
    expect(ana.session.paused.value).toBe(false);
    server.rosters.set(TEAM, ['ana', 'ben']);
    ana.session.recheck();
    await settle(1_000);
    expect(ana.session.ready.value).toBe(true);
    expect(ana.session.sharing.value).toBe(false);
  });
  it('stores the pause of another tab’s choice once a newer answer misses a teammate', async () => {
    storageMode.real = true;
    const { players } = startTeam(['ana', 'ben', 'cy'], ['ana']);
    const ana = players[0]!;
    ana.session.watchFromMap();
    await settle();
    const key = STORAGE_KEYS.teamPositionSharing;
    const stale = JSON.stringify({
      _userId: 'ana',
      data: { teamId: TEAM, joined: { ana: '1', ben: '1' }, since: Date.now() + 10 },
    });
    localStorage.setItem(key, stale);
    window.dispatchEvent(
      new StorageEvent('storage', { key, newValue: stale, storageArea: localStorage })
    );
    await settle(1_000);
    // This tab only knows the team from before that choice, so it pauses without overruling it.
    expect(ana.session.paused.value).toBe(true);
    expect(JSON.parse(localStorage.getItem(key)!).data.paused).toBeUndefined();
    ana.session.recheck();
    await settle(1_000);
    expect(ana.session.paused.value).toBe(true);
    expect(JSON.parse(localStorage.getItem(key)!).data.paused).toBe(true);
  });
  it('keeps sharing when someone leaves', async () => {
    const { players, server } = startTeam(['ana', 'ben', 'cy'], ['ana']);
    const [ana, ben] = players as [(typeof players)[0], (typeof players)[0]];
    ben.session.watchFromMap();
    await share(ana);
    server.rosters.set(TEAM, ['ana', 'ben']);
    for (const { team } of [ana, ben]) team.members = ['ana', 'ben'];
    ana.capture(1);
    await settle(1_000);
    expect(ben.sees()).toEqual({ ana: 1 });
  });
  it('sends nothing captured before the player turned sharing on', async () => {
    const { players } = startTeam(['ana', 'ben'], ['ana']);
    const [ana, ben] = players as [(typeof players)[0], (typeof players)[0]];
    ben.session.watchFromMap();
    ana.capture(1);
    await settle(60_000);
    await share(ana);
    await settle(1_000);
    expect(ben.sees()).toEqual({});
    ana.capture(2);
    await settle();
    expect(ben.sees()).toEqual({ ana: 2 });
  });
  it('withdraws the marker when the player signs out', async () => {
    const { players } = startTeam(['ana', 'ben'], ['ana']);
    const [ana, ben] = players as [(typeof players)[0], (typeof players)[0]];
    ben.session.watchFromMap();
    await share(ana);
    ana.capture(1);
    await settle();
    expect(ben.sees()).toEqual({ ana: 1 });
    ana.user.id = null;
    await settle();
    expect(ben.sees()).toEqual({});
  });
  it('keeps no position for a viewer who closed the map', async () => {
    const { players } = startTeam(['ana', 'ben'], ['ana']);
    const [ana, ben] = players as [(typeof players)[0], (typeof players)[0]];
    const closeMap = ben.session.watchFromMap();
    await share(ana);
    ana.capture(1);
    await settle();
    closeMap();
    await settle();
    ana.session.setSharing(false);
    await settle(3 * 60 * 60_000);
    ben.session.watchFromMap();
    await settle();
    expect(ben.sees()).toEqual({});
  });
  it('saves the choice in a form the account’s device clean-up recognizes', async () => {
    startTeam(['ana', 'ben'], ['ana']);
    const { serializer } = storageOptions.at(-1)![3] as {
      serializer: { read: (raw: string) => unknown; write: (value: unknown) => string };
    };
    const choice = {
      _userId: 'ana',
      data: { teamId: TEAM, joined: { ana: '1', ben: '1' }, since: 1 },
    };
    const raw = serializer.write(choice);
    expect(serializer.read(raw)).toEqual(choice);
    expect(parseUserScopedStorage(raw)?._userId).toBe('ana');
  });
  it('waits for a map before sending a position', async () => {
    const { players } = startTeam(['ana', 'ben'], ['ana']);
    const [ana, ben] = players as [(typeof players)[0], (typeof players)[0]];
    ana.scopedMapId.value = null;
    ben.session.watchFromMap();
    await share(ana);
    ana.capture(1);
    await settle();
    expect(ben.sees()).toEqual({});
    ana.scopedMapId.value = 'woods';
    await settle();
    expect(ben.session.members.value[0]!.point!.mapId).toBe('woods');
  });
  it('locks everyone out when the only supporter leaves', async () => {
    const { players, server } = startTeam(['ana', 'ben', 'cy'], ['cy']);
    await share(...players);
    players[0]!.capture(1);
    await settle();
    expect(players[1]!.sees()).toEqual({ ana: 1 });
    server.rosters.set(TEAM, ['ana', 'ben']);
    for (const { team } of players.slice(0, 2)) team.members = ['ana', 'ben'];
    players[2]!.system.$state.teamId = null;
    await settle();
    expect(players[1]!.session.state.value).toBe('locked');
    expect(players[1]!.sees()).toEqual({});
    expect(players[2]!.session.sharing.value).toBe(false);
    expect(players[2]!.session.state.value).toBe('idle');
  });
  it('keeps to a handful of messages for each screenshot', async () => {
    const { players, server } = startTeam(['ana', 'ben', 'cy', 'dee'], ['ana']);
    await share(...players);
    await settle(1_000);
    const before = server.countMessages();
    players[0]!.capture(1);
    await settle(5 * 60_000);
    // One sent and three received; watching the clock tick sends nothing.
    expect(server.countMessages() - before).toBe(4);
  });
  describe('membership lifecycle', () => {
    async function pair(ids = ['ana', 'ben']) {
      const { players, server } = startTeam(ids, ['ana']);
      for (const { session } of players) session.watchFromMap();
      await share(...players);
      players.forEach(({ capture }, index) => capture(index + 1));
      await settle(1_000);
      return { players, server };
    }
    type Team = Awaited<ReturnType<typeof pair>>;
    const setRoster = async ({ players, server }: Team, ids: string[], stores = players) => {
      server.rosters.set(TEAM, ids);
      for (const { team } of stores) team.members = [...ids];
      await settle(1_000);
    };
    it('asks again after the player leaves and rejoins the same team', async () => {
      const team = await pair();
      const [ana, ben] = team.players as [Team['players'][0], Team['players'][0]];
      ana.system.$state.teamId = null;
      await setRoster(team, ['ben']);
      team.server.rejoin('ana');
      await setRoster(team, ['ana', 'ben']);
      ana.system.$state.teamId = TEAM;
      await settle(1_000);
      expect(ana.session.sharing.value).toBe(false);
      expect(ana.session.paused.value).toBe(false);
      expect(ana.hiddenReaders.value).toBe(0);
      ana.capture(7);
      await settle(1_000);
      expect(ben.sees()).toEqual({});
    });
    it('does not resume for a rejoin that happened while the app was closed', async () => {
      const team = await pair();
      const [ana, ben] = team.players as [Team['players'][0], Team['players'][0]];
      // The roster on screen never changed: only the server knows both memberships are new ones.
      team.server.rejoin('ana');
      ana.capture(7);
      await settle(1_000);
      expect(ana.session.sharing.value).toBe(false);
      expect(ben.sees()).not.toHaveProperty('ana', 7);
    });
    it('pauses when a teammate leaves and returns, and sends them nothing old', async () => {
      const team = await pair(['ana', 'ben', 'cy']);
      const [ana, , cy] = team.players as [
        Team['players'][0],
        Team['players'][0],
        Team['players'][0],
      ];
      const staying = team.players.slice(0, 2);
      cy.system.$state.teamId = null;
      await setRoster(team, ['ana', 'ben'], staying);
      team.server.rejoin('cy');
      await setRoster(team, ['ana', 'ben', 'cy'], staying);
      cy.system.$state.teamId = TEAM;
      await settle(1_000);
      expect(ana.session.paused.value).toBe(true);
      ana.capture(7);
      await settle(60_000);
      expect(cy.sees()).toEqual({});
      ana.session.setSharing(true);
      await settle(1_000);
      expect(cy.sees()).toEqual({});
      ana.capture(8);
      await settle(1_000);
      expect(cy.sees()).toHaveProperty('ana', 8);
    });
    it('forgets a position sent under a membership that has ended', async () => {
      const team = await pair();
      const [ana, ben] = team.players as [Team['players'][0], Team['players'][0]];
      expect(ana.sees()).toEqual({ ben: 2 });
      team.server.rejoin('ben');
      ana.capture(7);
      await settle(1_000);
      expect(ana.session.paused.value).toBe(true);
      expect(ana.sees()).toEqual({});
      expect(ben.sees()).not.toHaveProperty('ana', 7);
    });
    it('stays paused after the newcomer leaves again, until the player chooses', async () => {
      const team = await pair();
      const [ana, ben] = team.players as [Team['players'][0], Team['players'][0]];
      await setRoster(team, ['ana', 'ben', 'cy']);
      expect(ana.session.paused.value).toBe(true);
      ana.capture(7);
      await setRoster(team, ['ana', 'ben']);
      expect(ana.session.sharing.value).toBe(false);
      expect(ana.session.paused.value).toBe(true);
      expect(ana.hiddenReaders.value).toBe(0);
      expect(ben.sees()).not.toHaveProperty('ana', 7);
      ana.session.setSharing(true);
      await settle(1_000);
      expect(ana.session.sharing.value).toBe(true);
      expect(ben.sees()).not.toHaveProperty('ana', 7);
    });
    it('removes the marker when sharing is switched off by a page that did not send it', async () => {
      const team = await pair();
      const [ana, ben] = team.players as [Team['players'][0], Team['players'][0]];
      expect(ben.sees()).toEqual({ ana: 1 });
      // As after a reload: this page holds no position and has sent none.
      ana.wrapper.unmount();
      const reloaded = startPlayer(team.server, 'ana', ['ana', 'ben']);
      reloaded.session.watchFromMap();
      await settle(1_000);
      reloaded.session.setSharing(false);
      await settle();
      expect(ben.sees()).toEqual({});
    });
    it('ignores a consent click until the server has named everyone on screen', async () => {
      const { players } = startTeam(['ana', 'ben'], ['ana']);
      const ana = players[0]!;
      expect(ana.session.ready.value).toBe(false);
      ana.session.setSharing(true);
      await settle();
      expect(ana.session.sharing.value).toBe(false);
      ana.session.watchFromMap();
      await settle();
      expect(ana.session.ready.value).toBe(true);
      ana.team.members = ['ana', 'ben', 'cy'];
      expect(ana.session.ready.value).toBe(false);
    });
    it('keeps the choice through a game mode with another team', async () => {
      const team = await pair();
      const [ana, ben] = team.players as [Team['players'][0], Team['players'][0]];
      team.server.rosters.set('team-2', ['ana', 'zed']);
      // The other team is selected at once, and its roster is read a moment later.
      const switchTo = async (teamId: string, members: string[]) => {
        ana.system.$state.teamId = teamId;
        await settle(200);
        expect(ana.session.sharing.value).toBe(false);
        expect(ana.session.members.value).toEqual([]);
        Object.assign(ana.team, { members, membersTeamId: teamId });
        await settle(1_000);
      };
      await switchTo('team-2', ['ana', 'zed']);
      expect(ana.session.sharing.value).toBe(false);
      expect(ben.sees()).toEqual({});
      await switchTo(TEAM, ['ana', 'ben']);
      expect(ana.session.paused.value).toBe(false);
      expect(ana.session.sharing.value).toBe(true);
      ana.capture(7);
      await settle(1_000);
      expect(ben.sees()).toEqual({ ana: 7 });
    });
    it('withdraws the marker once joined when sharing ends while the channel moves', async () => {
      const team = await pair(['ana', 'ben', 'cy']);
      const [ana, ben] = team.players as [Team['players'][0], Team['players'][0]];
      expect(ben.sees()).toHaveProperty('ana', 1);
      team.server.latency.ms = 200;
      team.server.rosters.set(TEAM, ['ana', 'ben']);
      ben.team.members = ['ana', 'ben'];
      ana.team.members = ['ana', 'ben'];
      await settle(100);
      ana.session.setSharing(false);
      await settle(100);
      await settle(1_000);
      expect(ana.session.state.value).toBe('connected');
      expect(ben.sees()).toEqual({});
    });
    it('sees an unnoticed rejoin when the panel opens, so one opt-in is enough', async () => {
      const team = await pair(['ana', 'ben', 'cy']);
      const [ana, , cy] = team.players as [
        Team['players'][0],
        Team['players'][0],
        Team['players'][0],
      ];
      ana.session.setSharing(false);
      await settle();
      // The same names are on screen before and after.
      team.server.rejoin('cy');
      ana.session.recheck();
      await settle(1_000);
      ana.session.setSharing(true);
      cy.session.recheck();
      await settle(1_000);
      ana.capture(7);
      await settle(1_000);
      expect(ana.session.paused.value).toBe(false);
      expect(cy.sees()).toHaveProperty('ana', 7);
    });
    it('keeps a new choice while another tab still holds an older answer', async () => {
      storageMode.real = true;
      const ids = ['ana', 'ben', 'cy'];
      const { players, server } = startTeam(ids, ['ana']);
      const other = players[0]!;
      other.session.watchFromMap()();
      other.session.watchFromMap();
      await settle(100);
      server.rejoin('cy');
      const here = startPlayer(server, 'ana', [...ids]);
      here.session.watchFromMap();
      await settle(100);
      here.session.setSharing(true);
      await settle(1_000);
      expect(other.session.paused.value).toBe(true);
      expect(here.session.sharing.value).toBe(true);
      other.session.recheck();
      await settle(1_000);
      expect(other.session.sharing.value).toBe(true);
    });
    it('stays paused for a rejoin that an answer already on its way shows', async () => {
      const team = await pair(['ana', 'ben', 'cy']);
      const ana = team.players[0]!;
      ana.session.setSharing(false);
      await settle();
      team.server.rejoin('cy');
      team.server.latency.ms = 200;
      ana.session.recheck();
      await settle(50);
      ana.session.setSharing(true);
      await settle(1_000);
      expect(ana.session.paused.value).toBe(true);
      await setRoster(team, ['ana', 'ben']);
      await settle(1_000);
      expect(ana.session.sharing.value).toBe(false);
    });
    it('stays paused after a newcomer leaves when the clock was set back', async () => {
      const team = await pair();
      const ana = team.players[0]!;
      vi.setSystemTime(Date.now() - 3_600_000);
      await setRoster(team, ['ana', 'ben', 'cy']);
      expect(ana.session.paused.value).toBe(true);
      await setRoster(team, ['ana', 'ben']);
      expect(ana.session.sharing.value).toBe(false);
    });
    it('does not repeat a withdrawal once another tab shares again', async () => {
      storageMode.real = true;
      const { players, server } = startTeam(['ana', 'ben', 'cy', 'dee'], ['ana']);
      const [here, ben, cy] = players as [
        Team['players'][0],
        Team['players'][0],
        Team['players'][0],
      ];
      const other = startPlayer(server, 'ana', ['ana', 'ben', 'cy', 'dee']);
      for (const { session } of [here, ben, other]) session.watchFromMap();
      await settle();
      here.session.setSharing(true);
      await settle();
      here.capture(1);
      await settle(1_000);
      const ids = ['ana', 'ben', 'cy'];
      server.rosters.set(TEAM, ids);
      for (const { team } of [ben, cy, other]) team.members = [...ids];
      await settle(1_000);
      // Sharing ends while this tab's channel moves, so its withdrawal waits until it has joined.
      server.latency.ms = 200;
      here.team.members = [...ids];
      await settle(50);
      here.session.setSharing(false);
      await settle();
      other.session.setSharing(true);
      other.capture(2);
      await settle(500);
      cy.session.watchFromMap();
      await settle(3_000);
      expect(here.session.sharing.value).toBe(true);
      expect(ben.sees()).toEqual({ ana: 2 });
      expect(cy.sees()).toEqual({ ana: 2 });
    });
    it('does not send a waiting withdrawal to another team', async () => {
      const team = await pair(['ana', 'ben', 'cy']);
      const [ana, , cy] = team.players as [
        Team['players'][0],
        Team['players'][0],
        Team['players'][0],
      ];
      team.server.rosters.set('team-2', ['ana', 'cy']);
      cy.system.$state.teamId = 'team-2';
      Object.assign(cy.team, { members: ['ana', 'cy'], membersTeamId: 'team-2' });
      await settle(1_000);
      team.server.latency.ms = 200;
      team.server.rosters.set(TEAM, ['ana', 'ben']);
      ana.team.members = ['ana', 'ben'];
      await settle(50);
      ana.session.setSharing(false);
      const before = team.server.sent.length;
      ana.system.$state.teamId = 'team-2';
      Object.assign(ana.team, { members: ['ana', 'cy'], membersTeamId: 'team-2' });
      await settle(3_000);
      expect(ana.session.state.value).toBe('connected');
      const after = team.server.sent.slice(before);
      expect(after).toContain('sync');
      expect(after).not.toContain('clear');
    });
    it('ignores a late answer that would hide a rejoin', async () => {
      const team = await pair(['ana', 'ben', 'cy']);
      const [ana, , cy] = team.players as [
        Team['players'][0],
        Team['players'][0],
        Team['players'][0],
      ];
      team.server.latency.ms = 500;
      ana.session.recheck();
      team.server.rejoin('cy');
      team.server.latency.ms = 50;
      ana.session.recheck();
      await settle(100);
      expect(ana.session.paused.value).toBe(true);
      ana.session.setSharing(true);
      await settle(1_000);
      expect(ana.session.sharing.value).toBe(true);
      cy.session.recheck();
      ana.capture(7);
      await settle(1_000);
      expect(cy.sees()).toHaveProperty('ana', 7);
    });
    it('is off after the account’s device data was removed, without a reload', async () => {
      storageMode.real = true;
      const { players } = startTeam(['ana', 'ben'], ['ana']);
      const ana = players[0]!;
      ana.session.watchFromMap();
      await settle();
      ana.session.setSharing(true);
      await settle();
      expect(localStorage.getItem(STORAGE_KEYS.teamPositionSharing)).toContain('ana');
      ana.user.id = null;
      await settle();
      const removal = removeAccountDeviceData('ana');
      await settle(1_000);
      await removal;
      ana.user.id = 'ana';
      await settle(1_000);
      expect(localStorage.getItem(STORAGE_KEYS.teamPositionSharing)).toBeNull();
      expect(ana.session.sharing.value).toBe(false);
    });
    it('does not carry consent or memberships to another account on this browser', async () => {
      const team = await pair();
      const ana = team.players[0]!;
      ana.user.id = 'ben';
      // Read before the next answer arrives: nothing read for the old account may be used.
      expect(ana.session.ready.value).toBe(false);
      expect(ana.session.sharing.value).toBe(false);
    });
  });
});
