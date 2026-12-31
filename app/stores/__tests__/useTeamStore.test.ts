import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSystemStore, useSystemStoreWithSupabase } from '@/stores/useSystemStore';
import { useTarkovStore } from '@/stores/useTarkov';
import {
  applyTeammateProgressEvent,
  buildMemberProgressFilter,
  resolveTeammateIdentity,
  useTeamStore,
  useTeamStoreWithSupabase,
} from '@/stores/useTeamStore';
import { GAME_MODES } from '@/utils/constants';
import { logger } from '@/utils/logger';
import type { TeamState, MemberProfile } from '@/types/tarkov';
const { mockGetTeamMembers, mockUseSupabaseListener } = vi.hoisted(() => ({
  mockGetTeamMembers: vi.fn(),
  mockUseSupabaseListener: vi.fn(),
}));
vi.mock('@/composables/api/useEdgeFunctions', () => ({
  useEdgeFunctions: () => ({ getTeamMembers: mockGetTeamMembers }),
}));
vi.mock('@/composables/supabase/useSupabaseListener', () => ({
  useSupabaseListener: mockUseSupabaseListener,
}));
type TeamPatch = Omit<Partial<TeamState>, 'members'> & {
  join_code?: string | null;
  members?: TeamState['members'] | null;
};
const patchTeamState = (store: ReturnType<typeof useTeamStore>, patch: TeamPatch): void => {
  store.$patch((state) => {
    if ('owner' in patch) state.owner = patch.owner;
    if ('joinCode' in patch) state.joinCode = patch.joinCode;
    if ('members' in patch) {
      (state as Omit<TeamState, 'members'> & { members?: TeamState['members'] | null }).members =
        patch.members;
    }
    if ('memberProfiles' in patch) state.memberProfiles = patch.memberProfiles;
    if ('join_code' in patch) {
      (state as TeamState & { join_code?: string | null }).join_code = patch.join_code;
    }
  });
};
const setCurrentUser = (userId?: string) => {
  const nuxtApp = useNuxtApp() as {
    $supabase?: {
      user?: { id?: string } | null;
    };
  };
  if (!nuxtApp.$supabase) {
    nuxtApp.$supabase = {};
  }
  nuxtApp.$supabase.user = userId ? { id: userId } : null;
};
describe('useTeamStore', () => {
  let pinia: ReturnType<typeof createPinia>;
  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
    vi.clearAllMocks();
  });
  describe('Default State Initialization', () => {
    it('should initialize with default null values', () => {
      const store = useTeamStore();
      expect(store.owner).toBeNull();
      expect(store.joinCode).toBeNull();
    });
    it('should initialize with empty members array', () => {
      const store = useTeamStore();
      expect(store.members).toEqual([]);
    });
    it('should initialize with empty memberProfiles object', () => {
      const store = useTeamStore();
      expect(store.memberProfiles).toEqual({});
    });
    it('should have all expected state properties', () => {
      const store = useTeamStore();
      const stateKeys = Object.keys(store.$state);
      expect(stateKeys).toContain('owner');
      expect(stateKeys).toContain('joinCode');
      expect(stateKeys).toContain('members');
      expect(stateKeys).toContain('memberProfiles');
    });
  });
  describe('State Reset', () => {
    it('should reset state to default values', () => {
      const store = useTeamStore();
      patchTeamState(store, {
        owner: 'user-1',
        joinCode: 'ABC123',
        members: ['user-1', 'user-2'],
        memberProfiles: {
          'user-1': { displayName: 'Player 1', level: 15, tasksCompleted: 10 },
        },
      });
      store.$reset();
      expect(store.owner).toBeNull();
      expect(store.joinCode).toBeNull();
      expect(store.members).toEqual([]);
      expect(store.memberProfiles).toEqual({});
    });
    it('should clear members array on reset', () => {
      const store = useTeamStore();
      patchTeamState(store, { members: ['user-1', 'user-2', 'user-3'] });
      store.$reset();
      expect(store.members).toEqual([]);
    });
    it('should clear memberProfiles on reset', () => {
      const store = useTeamStore();
      const profiles: Record<string, MemberProfile> = {
        'user-1': { displayName: 'Player 1', level: 10, tasksCompleted: 5 },
        'user-2': { displayName: 'Player 2', level: 20, tasksCompleted: 15 },
      };
      patchTeamState(store, { memberProfiles: profiles });
      store.$reset();
      expect(store.memberProfiles).toEqual({});
    });
  });
  describe('Getters - teamOwner', () => {
    it('should return null when owner is null', () => {
      const store = useTeamStore();
      expect(store.teamOwner).toBeNull();
    });
    it('should return owner value when set', () => {
      const store = useTeamStore();
      patchTeamState(store, { owner: 'user-1' });
      expect(store.teamOwner).toBe('user-1');
    });
    it('should return null when owner is undefined', () => {
      const store = useTeamStore();
      patchTeamState(store, { owner: undefined });
      expect(store.teamOwner).toBeNull();
    });
  });
  describe('Getters - inviteCode', () => {
    it('should return null when joinCode is null', () => {
      const store = useTeamStore();
      expect(store.inviteCode).toBeNull();
    });
    it('should return joinCode value when set', () => {
      const store = useTeamStore();
      patchTeamState(store, { joinCode: 'INVITE123' });
      expect(store.inviteCode).toBe('INVITE123');
    });
    it('should prefer joinCode over join_code', () => {
      const store = useTeamStore();
      patchTeamState(store, {
        joinCode: 'PRIMARY123',
        join_code: 'FALLBACK123',
      });
      expect(store.inviteCode).toBe('PRIMARY123');
    });
  });
  describe('Getters - teamMembers', () => {
    it('should return empty array when members is empty', () => {
      const store = useTeamStore();
      expect(store.teamMembers).toEqual([]);
    });
    it('should return members array when set', () => {
      const store = useTeamStore();
      patchTeamState(store, { members: ['user-1', 'user-2', 'user-3'] });
      expect(store.teamMembers).toEqual(['user-1', 'user-2', 'user-3']);
    });
    it('should return empty array when members is undefined', () => {
      const store = useTeamStore();
      patchTeamState(store, { members: undefined });
      expect(store.teamMembers).toEqual([]);
    });
    it('should return empty array when members is null', () => {
      const store = useTeamStore();
      patchTeamState(store, { members: null });
      expect(store.teamMembers).toEqual([]);
    });
  });
  describe('State Mutations - $patch', () => {
    it('should update owner via $patch', () => {
      const store = useTeamStore();
      patchTeamState(store, { owner: 'new-owner' });
      expect(store.owner).toBe('new-owner');
    });
    it('should update joinCode via $patch', () => {
      const store = useTeamStore();
      patchTeamState(store, { joinCode: 'NEWCODE' });
      expect(store.joinCode).toBe('NEWCODE');
    });
    it('should update members via $patch', () => {
      const store = useTeamStore();
      patchTeamState(store, { members: ['member-1', 'member-2'] });
      expect(store.members).toEqual(['member-1', 'member-2']);
    });
    it('should update memberProfiles via $patch', () => {
      const store = useTeamStore();
      const profiles: Record<string, MemberProfile> = {
        'user-1': { displayName: 'Test User', level: 25, tasksCompleted: 30 },
      };
      patchTeamState(store, { memberProfiles: profiles });
      expect(store.memberProfiles).toEqual(profiles);
    });
    it('should update multiple properties at once', () => {
      const store = useTeamStore();
      patchTeamState(store, {
        owner: 'owner-1',
        joinCode: 'CODE123',
        members: ['owner-1', 'member-1'],
      });
      expect(store.owner).toBe('owner-1');
      expect(store.joinCode).toBe('CODE123');
      expect(store.members).toEqual(['owner-1', 'member-1']);
    });
    it('should support function patcher for complex updates', () => {
      const store = useTeamStore();
      patchTeamState(store, { members: ['user-1'] });
      store.$patch((state) => {
        state.members?.push('user-2');
      });
      expect(store.members).toEqual(['user-1', 'user-2']);
    });
    it('should merge memberProfiles correctly', () => {
      const store = useTeamStore();
      const initialProfiles: Record<string, MemberProfile> = {
        'user-1': { displayName: 'User 1', level: 10, tasksCompleted: 5 },
      };
      patchTeamState(store, { memberProfiles: initialProfiles });
      store.$patch((state) => {
        state.memberProfiles = {
          ...state.memberProfiles,
          'user-2': { displayName: 'User 2', level: 20, tasksCompleted: 10 },
        } as Record<string, MemberProfile>;
      });
      expect(store.memberProfiles?.['user-1']).toBeDefined();
      expect(store.memberProfiles?.['user-2']).toBeDefined();
    });
  });
  describe('Member Profiles Management', () => {
    it('should store member profile data', () => {
      const store = useTeamStore();
      const profile: MemberProfile = {
        displayName: 'TestPlayer',
        level: 30,
        tasksCompleted: 45,
      };
      patchTeamState(store, {
        memberProfiles: { 'user-1': profile },
      });
      expect(store.memberProfiles?.['user-1']).toEqual(profile);
    });
    it('should store gameMode in member profile', () => {
      const store = useTeamStore();
      const profile: MemberProfile = {
        displayName: 'TestPlayer',
        level: 30,
        tasksCompleted: 45,
        gameMode: 'pve',
      };
      patchTeamState(store, {
        memberProfiles: { 'user-1': profile },
      });
      expect(store.memberProfiles?.['user-1']?.gameMode).toBe('pve');
    });
    it('should handle null displayName in profile', () => {
      const store = useTeamStore();
      const profile: MemberProfile = {
        displayName: null,
        level: 15,
        tasksCompleted: 10,
      };
      patchTeamState(store, {
        memberProfiles: { 'user-1': profile },
      });
      expect(store.memberProfiles?.['user-1']?.displayName).toBeNull();
    });
    it('should handle null level in profile', () => {
      const store = useTeamStore();
      const profile: MemberProfile = {
        displayName: 'Player',
        level: null,
        tasksCompleted: 5,
      };
      patchTeamState(store, {
        memberProfiles: { 'user-1': profile },
      });
      expect(store.memberProfiles?.['user-1']?.level).toBeNull();
    });
    it('should handle null tasksCompleted in profile', () => {
      const store = useTeamStore();
      const profile: MemberProfile = {
        displayName: 'Player',
        level: 10,
        tasksCompleted: null,
      };
      patchTeamState(store, {
        memberProfiles: { 'user-1': profile },
      });
      expect(store.memberProfiles?.['user-1']?.tasksCompleted).toBeNull();
    });
    it('should update existing member profile', () => {
      const store = useTeamStore();
      const initialProfile: MemberProfile = {
        displayName: 'Player',
        level: 10,
        tasksCompleted: 5,
      };
      patchTeamState(store, {
        memberProfiles: { 'user-1': initialProfile },
      });
      const updatedProfile: MemberProfile = {
        displayName: 'UpdatedPlayer',
        level: 20,
        tasksCompleted: 15,
      };
      patchTeamState(store, {
        memberProfiles: { 'user-1': updatedProfile },
      });
      expect(store.memberProfiles?.['user-1']).toEqual(updatedProfile);
    });
    it('should handle multiple member profiles', () => {
      const store = useTeamStore();
      const profiles: Record<string, MemberProfile> = {
        'user-1': { displayName: 'Player 1', level: 10, tasksCompleted: 5 },
        'user-2': { displayName: 'Player 2', level: 20, tasksCompleted: 15 },
        'user-3': { displayName: 'Player 3', level: 30, tasksCompleted: 25 },
      };
      patchTeamState(store, { memberProfiles: profiles });
      expect(Object.keys(store.memberProfiles ?? {})).toHaveLength(3);
      expect(store.memberProfiles?.['user-2']?.level).toBe(20);
    });
  });
  describe('Edge Cases - Empty Team', () => {
    it('should handle team with no members', () => {
      const store = useTeamStore();
      patchTeamState(store, {
        owner: 'user-1',
        joinCode: 'TEAM123',
        members: [],
      });
      expect(store.teamMembers).toEqual([]);
      expect(store.teamOwner).toBe('user-1');
      expect(store.inviteCode).toBe('TEAM123');
    });
    it('should handle team with only owner as member', () => {
      const store = useTeamStore();
      patchTeamState(store, {
        owner: 'user-1',
        members: ['user-1'],
      });
      expect(store.teamMembers).toEqual(['user-1']);
    });
  });
  describe('Edge Cases - Invalid Data', () => {
    it('should handle undefined state gracefully', () => {
      const store = useTeamStore();
      patchTeamState(store, {
        owner: undefined,
        joinCode: undefined,
        members: undefined,
      });
      expect(store.owner).toBeUndefined();
      expect(store.joinCode).toBeUndefined();
      expect(store.members).toBeUndefined();
    });
    it('should handle empty string joinCode - inviteCode returns null for falsy', () => {
      const store = useTeamStore();
      patchTeamState(store, { joinCode: '' });
      expect(store.joinCode).toBe('');
      expect(store.inviteCode).toBeNull();
    });
    it('should handle empty string owner - teamOwner returns null for falsy', () => {
      const store = useTeamStore();
      patchTeamState(store, { owner: '' });
      expect(store.owner).toBe('');
      expect(store.teamOwner).toBeNull();
    });
  });
  describe('Reactive Updates', () => {
    it('should reflect owner changes in teamOwner getter', () => {
      const store = useTeamStore();
      expect(store.teamOwner).toBeNull();
      patchTeamState(store, { owner: 'new-owner' });
      expect(store.teamOwner).toBe('new-owner');
      patchTeamState(store, { owner: 'another-owner' });
      expect(store.teamOwner).toBe('another-owner');
    });
    it('should reflect joinCode changes in inviteCode getter', () => {
      const store = useTeamStore();
      expect(store.inviteCode).toBeNull();
      patchTeamState(store, { joinCode: 'CODE1' });
      expect(store.inviteCode).toBe('CODE1');
      patchTeamState(store, { joinCode: 'CODE2' });
      expect(store.inviteCode).toBe('CODE2');
    });
  });
  describe('Member List Operations', () => {
    it('should handle adding a member', () => {
      const store = useTeamStore();
      patchTeamState(store, { members: ['user-1', 'user-2'] });
      store.$patch((state) => {
        state.members?.push('user-3');
      });
      expect(store.members).toContain('user-3');
      expect(store.members).toHaveLength(3);
    });
    it('should handle removing a member', () => {
      const store = useTeamStore();
      patchTeamState(store, { members: ['user-1', 'user-2', 'user-3'] });
      store.$patch((state) => {
        if (state.members) {
          state.members = state.members.filter((m) => m !== 'user-2');
        }
      });
      expect(store.members).not.toContain('user-2');
      expect(store.members).toHaveLength(2);
    });
    it('should handle clearing all members', () => {
      const store = useTeamStore();
      patchTeamState(store, { members: ['user-1', 'user-2', 'user-3'] });
      patchTeamState(store, { members: [] });
      expect(store.members).toEqual([]);
    });
    it('should handle duplicate member prevention', () => {
      const store = useTeamStore();
      patchTeamState(store, { members: ['user-1', 'user-2'] });
      store.$patch((state) => {
        if (state.members && !state.members.includes('user-1')) {
          state.members.push('user-1');
        }
      });
      expect((store.members ?? []).filter((m) => m === 'user-1')).toHaveLength(1);
    });
  });
  describe('Store ID', () => {
    it('should have correct store id', () => {
      const store = useTeamStore();
      expect(store.$id).toBe('team');
    });
  });
  describe('Concurrent Updates', () => {
    it('should handle rapid sequential patches', () => {
      const store = useTeamStore();
      for (let i = 0; i < 10; i++) {
        patchTeamState(store, {
          owner: `owner-${i}`,
          joinCode: `CODE-${i}`,
        });
      }
      expect(store.owner).toBe('owner-9');
      expect(store.joinCode).toBe('CODE-9');
    });
    it('should handle member additions in sequence', () => {
      const store = useTeamStore();
      patchTeamState(store, { members: [] });
      for (let i = 1; i <= 5; i++) {
        store.$patch((state) => {
          state.members?.push(`user-${i}`);
        });
      }
      expect(store.members).toHaveLength(5);
    });
  });
  describe('Profile Data Updates', () => {
    it('refreshes a retained teammate identity when mode and edition change', () => {
      const initial = resolveTeammateIdentity(undefined, 'pvp');
      const refreshed = resolveTeammateIdentity(
        {
          displayName: 'Player',
          gameEdition: 4,
          gameMode: 'seasonal',
          level: 10,
          tasksCompleted: 5,
        },
        initial.currentGameMode
      );
      expect(initial).toEqual({ currentGameMode: 'pvp', gameEdition: 1 });
      expect(refreshed).toEqual({ currentGameMode: 'seasonal', gameEdition: 4 });
    });
  });
});
describe('Team Store Getter Logic', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });
  describe('isOwner getter', () => {
    it('should return true when owner matches user id', () => {
      setCurrentUser('user-1');
      const store = useTeamStore();
      patchTeamState(store, { owner: 'user-1' });
      expect(store.isOwner).toBe(true);
    });
    it('should return false when owner does not match user id', () => {
      setCurrentUser('user-1');
      const store = useTeamStore();
      patchTeamState(store, { owner: 'user-2' });
      expect(store.isOwner).toBe(false);
    });
    it('should return false when owner is null', () => {
      setCurrentUser('user-1');
      const store = useTeamStore();
      patchTeamState(store, { owner: null });
      expect(store.isOwner).toBe(false);
    });
    it('should return false when user is not logged in', () => {
      setCurrentUser();
      const store = useTeamStore();
      patchTeamState(store, { owner: 'user-1' });
      expect(store.isOwner).toBe(false);
    });
  });
  describe('teammates getter', () => {
    it('should filter out current user from members list', () => {
      setCurrentUser('user-1');
      const store = useTeamStore();
      patchTeamState(store, { members: ['user-1', 'user-2', 'user-3'] });
      expect(store.teammates).toEqual(['user-2', 'user-3']);
    });
    it('should return all members if current user is not in list', () => {
      setCurrentUser('user-1');
      const store = useTeamStore();
      patchTeamState(store, { members: ['user-2', 'user-3'] });
      expect(store.teammates).toEqual(['user-2', 'user-3']);
    });
    it('should return empty array if user is not logged in', () => {
      setCurrentUser();
      const store = useTeamStore();
      patchTeamState(store, { members: ['user-1', 'user-2'] });
      expect(store.teammates).toEqual([]);
    });
    it('should return empty array for empty members list', () => {
      setCurrentUser('user-1');
      const store = useTeamStore();
      patchTeamState(store, { members: [] });
      expect(store.teammates).toEqual([]);
    });
    it('should handle single member who is self', () => {
      setCurrentUser('user-1');
      const store = useTeamStore();
      patchTeamState(store, { members: ['user-1'] });
      expect(store.teammates).toEqual([]);
    });
    it('should handle member additions correctly', () => {
      setCurrentUser('user-1');
      const store = useTeamStore();
      patchTeamState(store, { members: ['user-1', 'user-2'] });
      expect(store.teammates).toEqual(['user-2']);
      patchTeamState(store, { members: ['user-1', 'user-2', 'user-3'] });
      expect(store.teammates).toEqual(['user-2', 'user-3']);
    });
    it('should handle member removals correctly', () => {
      setCurrentUser('user-1');
      const store = useTeamStore();
      patchTeamState(store, { members: ['user-1', 'user-2', 'user-3'] });
      expect(store.teammates).toEqual(['user-2', 'user-3']);
      patchTeamState(store, { members: ['user-1', 'user-3'] });
      expect(store.teammates).toEqual(['user-3']);
    });
  });
});
describe('applyTeammateProgressEvent', () => {
  const viewerId = '11111111-1111-4111-8111-111111111111';
  const teammateId = '22222222-2222-4222-8222-222222222222';
  const outsiderId = '33333333-3333-4333-8333-333333333333';
  const progressData = {
    displayName: 'Teammate',
    level: 30,
    taskCompletions: { taskA: { complete: true } },
  };
  const event = (overrides: Record<string, unknown> = {}) => ({
    game_mode: GAME_MODES.PVP,
    progress_data: progressData,
    season_number: 0,
    user_id: teammateId,
    ...overrides,
  });
  const seed = (profiles: Record<string, MemberProfile> = {}) => {
    setActivePinia(createPinia());
    const store = useTeamStore();
    patchTeamState(store, { memberProfiles: profiles, members: [viewerId, teammateId] });
    return store;
  };
  it('applies an active-season event for a tracked teammate', () => {
    const store = seed();
    applyTeammateProgressEvent(store, viewerId, event());
    expect(store.memberProfiles?.[teammateId]).toMatchObject({
      displayName: 'Teammate',
      gameMode: GAME_MODES.PVP,
      level: 30,
      tasksCompleted: 1,
    });
  });
  it("ignores the viewer's own row", () => {
    const store = seed();
    applyTeammateProgressEvent(store, viewerId, event({ user_id: viewerId }));
    expect(store.memberProfiles?.[viewerId]).toBeUndefined();
  });
  it('ignores a user who is not a team member', () => {
    const store = seed();
    applyTeammateProgressEvent(store, viewerId, event({ user_id: outsiderId }));
    expect(store.memberProfiles?.[outsiderId]).toBeUndefined();
  });
  it('ignores a non-active season row', () => {
    const store = seed();
    applyTeammateProgressEvent(store, viewerId, event({ season_number: 1 }));
    expect(store.memberProfiles?.[teammateId]).toBeUndefined();
  });
  it('ignores an unsupported game mode', () => {
    const store = seed();
    applyTeammateProgressEvent(store, viewerId, event({ game_mode: 'arena' }));
    expect(store.memberProfiles?.[teammateId]).toBeUndefined();
  });
  it('ignores an event for a mode the profile is not pinned to', () => {
    const store = seed({
      [teammateId]: {
        displayName: 'Teammate',
        gameEdition: 4,
        gameMode: GAME_MODES.PVE,
        level: 5,
        tasksCompleted: 0,
      },
    });
    applyTeammateProgressEvent(store, viewerId, event());
    expect(store.memberProfiles?.[teammateId]?.level).toBe(5);
  });
  it('ignores an unmaterialized progress blob', () => {
    const store = seed();
    applyTeammateProgressEvent(store, viewerId, event({ progress_data: {} }));
    expect(store.memberProfiles?.[teammateId]).toBeUndefined();
  });
  it('preserves the existing game edition', () => {
    const store = seed({
      [teammateId]: {
        displayName: 'Teammate',
        gameEdition: 4,
        gameMode: GAME_MODES.PVP,
        level: 5,
        tasksCompleted: 0,
      },
    });
    applyTeammateProgressEvent(store, viewerId, event());
    expect(store.memberProfiles?.[teammateId]?.gameEdition).toBe(4);
  });
});
describe('Team realtime resources', () => {
  type ChannelRecord = {
    topic: string;
    config?: unknown;
    channel: { on: ReturnType<typeof vi.fn>; subscribe: ReturnType<typeof vi.fn> };
    statusCallbacks: Array<(status: string, error?: Error) => void>;
    handlers: Array<{
      config: { table?: string };
      handler: (payload: { eventType: string; new: Record<string, unknown> }) => void;
    }>;
  };
  const buildRealtimeHarness = () => {
    const currentUserId = '11111111-1111-4111-8111-111111111111';
    const teammateId = '22222222-2222-4222-8222-222222222222';
    useSystemStore().$reset();
    useSystemStore().$patch((state) => {
      state.pvp_team_id = 'team-1';
    });
    useTeamStore().$reset();
    useTeamStore().$patch((state) => {
      state.members = [currentUserId, teammateId];
      state.memberProfiles = {
        [teammateId]: {
          displayName: 'Teammate',
          gameEdition: 4,
          gameMode: GAME_MODES.PVP,
          level: 10,
          tasksCompleted: 2,
        },
      };
    });
    const records: ChannelRecord[] = [];
    const createRecord = (topic: string, config?: unknown): ChannelRecord => {
      const record: ChannelRecord = {
        channel: { on: vi.fn(), subscribe: vi.fn() },
        config,
        handlers: [],
        statusCallbacks: [],
        topic,
      };
      record.channel.on = vi.fn(
        (
          _event: string,
          handlerConfig: { table?: string },
          handler: (payload: { eventType: string; new: Record<string, unknown> }) => void
        ) => {
          record.handlers.push({ config: handlerConfig, handler });
          return record.channel;
        }
      );
      record.channel.subscribe = vi.fn((callback?: (status: string, error?: Error) => void) => {
        if (callback) record.statusCallbacks.push(callback);
        callback?.('SUBSCRIBED');
        return record.channel;
      });
      return record;
    };
    const membershipQuery = {
      eq: vi.fn().mockResolvedValue({
        data: [{ game_mode: GAME_MODES.PVP, team_id: 'team-1' }],
        error: null,
      }),
      select: vi.fn(),
    };
    membershipQuery.select.mockReturnValue(membershipQuery);
    const teamQuery = {
      select: vi.fn(),
      eq: vi.fn(),
      single: vi.fn().mockResolvedValue({
        data: { id: 'team-1', owner_id: currentUserId, join_code: 'server-code' },
        error: null,
      }),
      maybeSingle: vi
        .fn()
        .mockResolvedValue({ data: { owner_only_expires_at: null }, error: null }),
    };
    teamQuery.select.mockReturnValue(teamQuery);
    teamQuery.eq.mockReturnValue(teamQuery);
    // Mirrors `RealtimeClient.channel()`: an open topic returns the existing
    // channel, so a premature rejoin is observable instead of silently working.
    const openTopics = new Map<string, ChannelRecord>();
    const client = {
      // `useTeamStoreWithSupabase` also initializes the system store, so this
      // mock serves both the `system-team-memberships-*` channel and the
      // `team:*` channel. Records are keyed by topic to keep them apart.
      channel: vi.fn((topic: string, config?: unknown) => {
        const existing = openTopics.get(topic);
        if (existing) return existing.channel;
        const record = createRecord(topic, config);
        records.push(record);
        openTopics.set(topic, record);
        return record.channel;
      }),
      from: vi.fn((table: string) => (table === 'teams' ? teamQuery : membershipQuery)),
      removeChannel: vi.fn((target: unknown) => {
        for (const [topic, record] of openTopics) {
          if (record.channel === target) openTopics.delete(topic);
        }
        return Promise.resolve('ok');
      }),
    };
    const nuxtApp = useNuxtApp() as unknown as {
      $supabase: {
        client: typeof client;
        ready: () => Promise<null>;
        user: { id: string; loggedIn: boolean };
      };
    };
    nuxtApp.$supabase.client = client;
    nuxtApp.$supabase.ready = vi.fn().mockResolvedValue(null);
    nuxtApp.$supabase.user = reactive({ id: currentUserId, loggedIn: true });
    mockGetTeamMembers.mockReset();
    mockGetTeamMembers.mockResolvedValue({
      members: [currentUserId, teammateId],
      profiles: {
        [teammateId]: {
          displayName: 'Teammate',
          gameEdition: 4,
          gameMode: GAME_MODES.PVP,
          level: 10,
          tasksCompleted: 2,
        },
      },
    });
    mockUseSupabaseListener.mockImplementation(() => ({
      cleanup: vi.fn(),
      fetchData: vi.fn(),
      hasInitiallyLoaded: { value: false },
      isSubscribed: { value: false },
      loadError: { value: null },
    }));
    useSystemStoreWithSupabase().cleanup();
    const teamRecords = () => records.filter((record) => record.topic.startsWith('team:'));
    return { client, currentUserId, teamRecords, teammateId, teamQuery, records };
  };
  const firstTeamRecord = (teamRecords: () => ChannelRecord[]): ChannelRecord => {
    const record = teamRecords()[0];
    if (!record) throw new Error('team channel was never created');
    return record;
  };
  const deliverTeamSnapshot = () => {
    const options = mockUseSupabaseListener.mock.calls.find(
      ([config]) => config.table === 'teams'
    )?.[0];
    if (!options) throw new Error('Missing team listener');
    options.onData({ id: 'team-1' });
  };
  it.each([
    { owner_id: 'db-owner-1', join_code: 'DB-CODE-123' },
    { owner_id: null, join_code: 'DB-CODE-123' },
    { owner_id: 'db-owner-1', join_code: null },
    { owner_id: null, join_code: null },
  ])('maps the subscribed team snapshot $owner_id / $join_code into client fields', async (row) => {
    const { records, teamQuery } = buildRealtimeHarness();
    const { useSupabaseListener: actualListener } = await vi.importActual<
      typeof import('@/composables/supabase/useSupabaseListener')
    >('@/composables/supabase/useSupabaseListener');
    const fallback = mockUseSupabaseListener.getMockImplementation()!;
    mockUseSupabaseListener.mockImplementation((config) =>
      config.table === 'teams' ? actualListener(config) : fallback(config)
    );
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamQuery.single).toHaveBeenCalled());
      await vi.waitFor(() => expect(instance.teamStore.id).toBe('team-1'));
      patchTeamState(instance.teamStore, { owner: 'previous-owner', joinCode: 'PREVIOUS-CODE' });
      const subscription = records.find((record) => record.topic === 'public:teams:id=eq.team-1');
      const handler = subscription?.handlers.find(
        ({ config }) => config.table === 'teams'
      )?.handler;
      if (!handler) throw new Error('Missing subscribed team callback');
      handler({ eventType: 'UPDATE', new: { id: 'team-1', ...row } });
      expect(instance.teamStore.owner).toBe(row.owner_id);
      expect(instance.teamStore.teamOwner).toBe(row.owner_id);
      expect(instance.teamStore.joinCode).toBe(row.join_code);
      expect(instance.teamStore.inviteCode).toBe(row.join_code);
    } finally {
      instance.cleanup();
    }
  });
  it.each([
    { order: 'before', failed: false },
    { order: 'after', failed: false },
    { order: 'before', failed: true },
    { order: 'after', failed: true },
  ])(
    'loads the roster when the snapshot arrives $order the first response (failed: $failed)',
    async ({ order, failed }) => {
      const { teamQuery, teamRecords } = buildRealtimeHarness();
      const { useSupabaseListener: actualListener } = await vi.importActual<
        typeof import('@/composables/supabase/useSupabaseListener')
      >('@/composables/supabase/useSupabaseListener');
      const fallback = mockUseSupabaseListener.getMockImplementation()!;
      mockUseSupabaseListener.mockImplementation((config) =>
        config.table === 'teams' ? actualListener(config) : fallback(config)
      );
      const row = { id: 'team-1', join_code: 'initial-code' };
      let finishSnapshot!: () => void;
      teamQuery.single.mockReturnValueOnce(
        new Promise((resolve) => {
          finishSnapshot = () => resolve({ data: row, error: null });
        })
      );
      const roster = { members: ['first-member'], profiles: {} };
      let finishRoster!: () => void;
      mockGetTeamMembers.mockResolvedValue(roster).mockReturnValueOnce(
        new Promise((resolve, reject) => {
          finishRoster = failed ? () => reject({ statusCode: 503 }) : () => resolve(roster);
        })
      );
      const instance = useTeamStoreWithSupabase();
      try {
        await vi.waitFor(() => expect(mockGetTeamMembers).toHaveBeenCalledOnce());
        if (order === 'before') {
          finishSnapshot();
          await vi.waitFor(() => expect(instance.teamStore.joinCode).toBe('initial-code'));
          finishRoster();
        } else {
          finishRoster();
          if (failed) await new Promise((resolve) => setTimeout(resolve, 0));
          else await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
          finishSnapshot();
          await vi.waitFor(() => expect(instance.teamStore.joinCode).toBe('initial-code'));
        }
        await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
        const expectedReads = failed ? 2 : 1;
        expect(mockGetTeamMembers.mock.calls).toEqual(
          Array.from({ length: expectedReads }, () => ['team-1', true])
        );
        expect(teamQuery.maybeSingle).toHaveBeenCalledTimes(expectedReads);
        expect(instance.teamStore.members).toEqual(roster.members);
      } finally {
        instance.cleanup();
      }
    }
  );
  it('recovers startup when a membership event supersedes the failed roster refresh', async () => {
    const { teamQuery, teamRecords } = buildRealtimeHarness();
    const { useSupabaseListener: actualListener } = await vi.importActual<
      typeof import('@/composables/supabase/useSupabaseListener')
    >('@/composables/supabase/useSupabaseListener');
    const fallback = mockUseSupabaseListener.getMockImplementation()!;
    mockUseSupabaseListener.mockImplementation((config) =>
      config.table === 'teams' ? actualListener(config) : fallback(config)
    );
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      let finishSnapshot!: () => void;
      teamQuery.single.mockReturnValueOnce(
        new Promise((resolve) => {
          finishSnapshot = () => resolve({ data: { id: 'team-2' }, error: null });
        })
      );
      let failFirstRoster!: () => void;
      mockGetTeamMembers
        .mockResolvedValue({ members: ['next-member'], profiles: {} })
        .mockReturnValueOnce(
          new Promise((_resolve, reject) => {
            failFirstRoster = () => reject({ statusCode: 503 });
          })
        )
        .mockRejectedValueOnce({ statusCode: 503 });
      const calls = mockGetTeamMembers.mock.calls.length;
      useSystemStore().$patch((state) => {
        state.pvp_team_id = 'team-2';
      });
      await vi.waitFor(() => expect(mockGetTeamMembers).toHaveBeenCalledTimes(calls + 1));
      firstTeamRecord(teamRecords)
        .handlers.find(({ config }) => config.table === 'team_memberships')!
        .handler({ eventType: 'UPDATE', new: {} });
      await new Promise((resolve) => setTimeout(resolve, 0));
      failFirstRoster();
      await vi.waitFor(() => expect(mockGetTeamMembers).toHaveBeenCalledTimes(calls + 2));
      finishSnapshot();
      await vi.waitFor(() =>
        expect(teamRecords().some(({ topic }) => topic === 'team:team-2')).toBe(true)
      );
      expect(mockGetTeamMembers.mock.calls.slice(calls)).toEqual([
        ['team-2', true],
        ['team-2', true],
        ['team-2', true],
      ]);
      expect(instance.teamStore.members).toEqual(['next-member']);
    } finally {
      instance.cleanup();
    }
  });
  it('names the team its roster was read for until the next one is read', async () => {
    const { currentUserId, teamRecords } = buildRealtimeHarness();
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      await vi.waitFor(() => expect(instance.teamStore.membersTeamId).toBe('team-1'));
      const before = instance.teamStore.members;
      let finish!: (value: unknown) => void;
      mockGetTeamMembers.mockReturnValue(
        new Promise((resolve) => {
          finish = resolve;
        })
      );
      useSystemStore().$patch((state) => {
        state.pvp_team_id = 'team-2';
      });
      await vi.waitFor(() => expect(mockGetTeamMembers).toHaveBeenLastCalledWith('team-2', true));
      expect(instance.teamStore.members).toEqual(before);
      expect(instance.teamStore.membersTeamId).toBe('team-1');
      finish({ members: [currentUserId], profiles: {} });
      await vi.waitFor(() => expect(instance.teamStore.membersTeamId).toBe('team-2'));
      expect(instance.teamStore.members).toEqual([currentUserId]);
    } finally {
      instance.cleanup();
    }
  });
  it('refreshes current snapshots but skips them when logged out or no longer in a team', async () => {
    const { teamRecords } = buildRealtimeHarness();
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      const calls = mockGetTeamMembers.mock.calls.length;
      deliverTeamSnapshot();
      await vi.waitFor(() => expect(mockGetTeamMembers).toHaveBeenCalledTimes(calls + 1));
      const app = useNuxtApp();
      app.$supabase.user.loggedIn = false;
      deliverTeamSnapshot();
      expect(instance.teamStore.members).toEqual([]);
      app.$supabase.user.loggedIn = true;
      useSystemStore().$patch((state) => {
        state.pvp_team_id = null;
      });
      deliverTeamSnapshot();
      await Promise.resolve();
      expect(instance.teamStore.memberProfiles).toEqual({});
      expect(mockGetTeamMembers).toHaveBeenCalledTimes(calls + 1);
    } finally {
      vi.restoreAllMocks();
      instance.cleanup();
    }
  });
  it('clears a prior deadline on join, old-schema snapshots and disband', async () => {
    const { teamRecords, teamQuery } = buildRealtimeHarness();
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      const options = mockUseSupabaseListener.mock.calls.find(
        ([config]) => config.table === 'teams'
      )?.[0];
      const row = { id: 'team-1', owner_only_expires_at: '2026-10-20T12:00:00Z' };
      teamQuery.maybeSingle.mockResolvedValue({ data: row, error: null });
      options.onData(row);
      await vi.waitFor(() =>
        expect(instance.teamStore.ownerOnlyExpiresAt).toBe(row.owner_only_expires_at)
      );
      teamQuery.maybeSingle.mockResolvedValue({
        data: { owner_only_expires_at: null },
        error: null,
      });
      options.onData({ ...row, owner_only_expires_at: null });
      await vi.waitFor(() => expect(instance.teamStore.ownerOnlyExpiresAt).toBeNull());
      teamQuery.maybeSingle.mockResolvedValue({ data: row, error: null });
      options.onData(row);
      await vi.waitFor(() =>
        expect(instance.teamStore.ownerOnlyExpiresAt).toBe(row.owner_only_expires_at)
      );
      teamQuery.maybeSingle.mockResolvedValue({ data: { id: 'team-1' }, error: null });
      options.onData({ id: 'team-1' });
      await vi.waitFor(() => expect(instance.teamStore.ownerOnlyExpiresAt).toBeNull());
      options.onData(row);
      options.onData(null);
      expect(instance.teamStore.ownerOnlyExpiresAt).toBeNull();
    } finally {
      instance.cleanup();
    }
  });
  it('refreshes cancellation and a fresh solo deadline from membership events without team publication', async () => {
    const { teamRecords, currentUserId, teamQuery } = buildRealtimeHarness();
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      instance.teamStore.$patch((state) => {
        state.ownerOnlyExpiresAt = '2026-10-20T12:00:00Z';
      });
      const membership = firstTeamRecord(teamRecords).handlers.find(
        ({ config }) => config.table === 'team_memberships'
      );
      expect(membership).toBeDefined();
      mockGetTeamMembers.mockResolvedValue({
        members: [currentUserId, 'joining-member'],
        profiles: {},
      });
      membership!.handler({ eventType: 'INSERT', new: {} });
      await vi.waitFor(() => expect(instance.teamStore.ownerOnlyExpiresAt).toBeNull());
      teamQuery.maybeSingle.mockResolvedValue({
        data: { owner_only_expires_at: '2026-10-21T12:00:00Z' },
        error: null,
      });
      mockGetTeamMembers.mockResolvedValue({ members: [currentUserId], profiles: {} });
      membership!.handler({ eventType: 'DELETE', new: {} });
      await vi.waitFor(() =>
        expect(instance.teamStore.ownerOnlyExpiresAt).toBe('2026-10-21T12:00:00Z')
      );
    } finally {
      instance.cleanup();
    }
  });
  it('rereads membership and deadline when events arrive after members resolve but before the deadline', async () => {
    const { teamRecords, teamQuery, currentUserId, teammateId } = buildRealtimeHarness();
    const instance = useTeamStoreWithSupabase();
    let finish!: (value: unknown) => void;
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      await new Promise((resolve) => setTimeout(resolve, 0));
      mockGetTeamMembers.mockResolvedValueOnce({
        members: [currentUserId, teammateId],
        profiles: {},
      });
      teamQuery.maybeSingle.mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        })
      );
      const calls = mockGetTeamMembers.mock.calls.length;
      const reads = teamQuery.maybeSingle.mock.calls.length;
      const membership = firstTeamRecord(teamRecords).handlers.find(
        ({ config }) => config.table === 'team_memberships'
      )!;
      membership.handler({ eventType: 'INSERT', new: {} });
      await vi.waitFor(() => expect(mockGetTeamMembers).toHaveBeenCalledTimes(calls + 1));
      await new Promise((resolve) => setTimeout(resolve, 0));
      mockGetTeamMembers.mockResolvedValue({ members: [currentUserId], profiles: {} });
      const freshDeadline = '2026-10-21T12:00:00Z';
      teamQuery.maybeSingle.mockResolvedValue({
        data: { owner_only_expires_at: freshDeadline },
        error: null,
      });
      membership.handler({ eventType: 'DELETE', new: {} });
      membership.handler({ eventType: 'DELETE', new: {} });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(mockGetTeamMembers).toHaveBeenCalledTimes(calls + 1);
      finish({ data: { owner_only_expires_at: null }, error: null });
      await vi.waitFor(() => expect(instance.teamStore.ownerOnlyExpiresAt).toBe(freshDeadline));
      expect(mockGetTeamMembers).toHaveBeenCalledTimes(calls + 2);
      expect(teamQuery.maybeSingle).toHaveBeenCalledTimes(reads + 2);
      expect(instance.teamStore.members).toEqual([currentUserId]);
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(2));
      expect(
        teamRecords()
          .at(-1)
          ?.handlers.find(({ config }) => config.table === 'user_game_mode_progress')?.config
      ).toMatchObject({ filter: `user_id=in.(${currentUserId})` });
    } finally {
      vi.restoreAllMocks();
      instance.cleanup();
    }
  });
  it('discards a late deadline response after the active team changes', async () => {
    const { teamRecords, teamQuery } = buildRealtimeHarness();
    const instance = useTeamStoreWithSupabase();
    let finish!: (value: unknown) => void;
    const nextDeadline = '2026-10-22T12:00:00Z';
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      await new Promise((resolve) => setTimeout(resolve, 0));
      const reads = teamQuery.maybeSingle.mock.calls.length;
      teamQuery.maybeSingle.mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        })
      );
      firstTeamRecord(teamRecords)
        .handlers.find(({ config }) => config.table === 'team_memberships')!
        .handler({ eventType: 'INSERT', new: {} });
      await vi.waitFor(() => expect(teamQuery.maybeSingle).toHaveBeenCalledTimes(reads + 1));
      teamQuery.maybeSingle.mockResolvedValue({
        data: { owner_only_expires_at: nextDeadline },
        error: null,
      });
      useSystemStore().$patch((state) => {
        state.pvp_team_id = 'team-2';
      });
      const options = mockUseSupabaseListener.mock.calls.find(
        ([config]) => config.table === 'teams'
      )?.[0];
      options.onData({ id: 'team-2', owner_only_expires_at: nextDeadline });
      finish({ data: { owner_only_expires_at: '2026-10-23T12:00:00Z' }, error: null });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(instance.teamStore.ownerOnlyExpiresAt).toBe(nextDeadline);
    } finally {
      instance.cleanup();
    }
  });
  it.each(['dispose', 'same-user reauthentication'])(
    'rejects a delayed refresh after %s while the replacement has a newer deadline',
    async (change) => {
      const { teamRecords, teamQuery } = buildRealtimeHarness();
      const instance = useTeamStoreWithSupabase();
      let replacement = instance;
      let finish!: (value: unknown) => void;
      const freshDeadline = '2026-10-22T12:00:00Z';
      try {
        await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
        await new Promise((resolve) => setTimeout(resolve, 0));
        const reads = teamQuery.maybeSingle.mock.calls.length;
        teamQuery.maybeSingle.mockReturnValueOnce(
          new Promise((resolve) => {
            finish = resolve;
          })
        );
        firstTeamRecord(teamRecords)
          .handlers.find(({ config }) => config.table === 'team_memberships')!
          .handler({ eventType: 'INSERT', new: {} });
        await vi.waitFor(() => expect(teamQuery.maybeSingle).toHaveBeenCalledTimes(reads + 1));
        teamQuery.maybeSingle.mockResolvedValue({
          data: { owner_only_expires_at: freshDeadline },
          error: null,
        });
        if (change === 'dispose') {
          instance.cleanup();
          replacement = useTeamStoreWithSupabase();
        } else {
          const app = useNuxtApp();
          app.$supabase.user.loggedIn = false;
          app.$supabase.user.loggedIn = true;
          deliverTeamSnapshot();
        }
        await vi.waitFor(() =>
          expect(replacement.teamStore.ownerOnlyExpiresAt).toBe(freshDeadline)
        );
        finish({ data: { owner_only_expires_at: '2026-10-23T12:00:00Z' }, error: null });
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(replacement.teamStore.ownerOnlyExpiresAt).toBe(freshDeadline);
      } finally {
        instance.cleanup();
        if (replacement !== instance) replacement.cleanup();
      }
    }
  );
  it('never lets a delayed listener snapshot restore a warning after a newer join refresh', async () => {
    const { teamRecords, teamQuery } = buildRealtimeHarness();
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      instance.teamStore.$patch((state) => {
        state.ownerOnlyExpiresAt = '2026-10-20T12:00:00Z';
      });
      firstTeamRecord(teamRecords)
        .handlers.find(({ config }) => config.table === 'team_memberships')!
        .handler({ eventType: 'INSERT', new: {} });
      await vi.waitFor(() => expect(instance.teamStore.ownerOnlyExpiresAt).toBeNull());
      const reads = teamQuery.maybeSingle.mock.calls.length;
      const options = mockUseSupabaseListener.mock.calls.find(
        ([config]) => config.table === 'teams'
      )?.[0];
      options.onData({ id: 'team-1', owner_only_expires_at: '2026-10-20T12:00:00Z' });
      expect(instance.teamStore.ownerOnlyExpiresAt).toBeNull();
      await vi.waitFor(() => expect(teamQuery.maybeSingle).toHaveBeenCalledTimes(reads + 1));
      expect(instance.teamStore.ownerOnlyExpiresAt).toBeNull();
    } finally {
      instance.cleanup();
    }
  });
  it('refreshes the deadline even when the independent member-list request fails', async () => {
    const { teamRecords } = buildRealtimeHarness();
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      const members = [...(instance.teamStore.members ?? [])];
      instance.teamStore.$patch((state) => {
        state.ownerOnlyExpiresAt = '2026-10-20T12:00:00Z';
      });
      mockGetTeamMembers.mockRejectedValueOnce({ statusCode: 503 });
      firstTeamRecord(teamRecords)
        .handlers.find(({ config }) => config.table === 'team_memberships')!
        .handler({ eventType: 'INSERT', new: {} });
      await vi.waitFor(() => expect(instance.teamStore.ownerOnlyExpiresAt).toBeNull());
      expect(instance.teamStore.members).toEqual(members);
    } finally {
      instance.cleanup();
    }
  });
  it('clears the previous team deadline when the next team deadline read fails', async () => {
    const { teamRecords, teamQuery } = buildRealtimeHarness();
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      await new Promise((resolve) => setTimeout(resolve, 0));
      instance.teamStore.$patch((state) => {
        state.ownerOnlyExpiresAt = '2026-10-20T12:00:00Z';
      });
      const reads = teamQuery.maybeSingle.mock.calls.length;
      teamQuery.maybeSingle.mockRejectedValue(new Error('deadline unavailable'));
      useSystemStore().$patch((state) => {
        state.pvp_team_id = 'team-2';
      });
      const options = mockUseSupabaseListener.mock.calls.find(
        ([config]) => config.table === 'teams'
      )?.[0];
      options.onData({ id: 'team-2' });
      await vi.waitFor(() => expect(teamQuery.maybeSingle).toHaveBeenCalledTimes(reads + 1));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(instance.teamStore.id).toBe('team-2');
      expect(instance.teamStore.ownerOnlyExpiresAt).toBeNull();
    } finally {
      instance.cleanup();
    }
  });
  it.each(['first load', 'team switch'])(
    'keeps the fetched deadline on %s when the independent read fails',
    async (scenario) => {
      const { teamRecords, teamQuery } = buildRealtimeHarness();
      teamQuery.maybeSingle.mockRejectedValue(new Error('deadline unavailable'));
      const instance = useTeamStoreWithSupabase();
      const deadline = '2026-10-21T12:00:00Z';
      try {
        await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
        await new Promise((resolve) => setTimeout(resolve, 0));
        const teamId = scenario === 'first load' ? 'team-1' : 'team-2';
        if (scenario === 'team switch') {
          instance.teamStore.$patch((state) => {
            state.id = 'team-1';
            state.ownerOnlyExpiresAt = '2026-10-20T12:00:00Z';
          });
          useSystemStore().$patch((state) => {
            state.pvp_team_id = teamId;
          });
        }
        const options = mockUseSupabaseListener.mock.calls.find(
          ([config]) => config.table === 'teams'
        )?.[0];
        const reads = teamQuery.maybeSingle.mock.calls.length;
        options.onData({ id: teamId, owner_only_expires_at: deadline });
        expect(instance.teamStore.ownerOnlyExpiresAt).toBe(deadline);
        await vi.waitFor(() =>
          expect(teamQuery.maybeSingle.mock.calls.length).toBeGreaterThan(reads)
        );
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(instance.teamStore.ownerOnlyExpiresAt).toBe(deadline);
      } finally {
        instance.cleanup();
      }
    }
  );
  it.each(['team switch', 'unfetched team switch', 'state reset'])(
    'reseeds a fetched warning after %s during a read outage',
    async (scenario) => {
      const { teamRecords, teamQuery } = buildRealtimeHarness();
      const instance = useTeamStoreWithSupabase();
      const deadline = '2026-10-21T12:00:00Z';
      try {
        await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
        await new Promise((resolve) => setTimeout(resolve, 0));
        const options = mockUseSupabaseListener.mock.calls.find(
          ([config]) => config.table === 'teams'
        )?.[0];
        teamQuery.maybeSingle.mockRejectedValue(new Error('deadline unavailable'));
        if (scenario !== 'state reset') {
          useSystemStore().$patch((state) => {
            state.pvp_team_id = 'team-2';
          });
          if (scenario === 'team switch') options.onData({ id: 'team-2' });
        } else {
          options.onData(null);
        }
        expect(instance.teamStore.ownerOnlyExpiresAt).toBeNull();
        await new Promise((resolve) => setTimeout(resolve, 0));
        useSystemStore().$patch((state) => {
          state.pvp_team_id = 'team-1';
        });
        options.onData({ id: 'team-1', owner_only_expires_at: deadline });
        expect(instance.teamStore.ownerOnlyExpiresAt).toBe(deadline);
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(instance.teamStore.ownerOnlyExpiresAt).toBe(deadline);
      } finally {
        instance.cleanup();
      }
    }
  );
  it('allows fetched snapshots to update and cancel the fallback during a read outage', async () => {
    const { teamRecords, teamQuery } = buildRealtimeHarness();
    teamQuery.maybeSingle.mockRejectedValue(new Error('deadline unavailable'));
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      const options = mockUseSupabaseListener.mock.calls.find(
        ([config]) => config.table === 'teams'
      )?.[0];
      options.onData({ id: 'team-1', owner_only_expires_at: '2026-10-21T12:00:00Z' });
      options.onData({ id: 'team-1', owner_only_expires_at: '2026-10-22T12:00:00Z' });
      expect(instance.teamStore.ownerOnlyExpiresAt).toBe('2026-10-22T12:00:00Z');
      options.onData({ id: 'team-1', owner_only_expires_at: null });
      expect(instance.teamStore.ownerOnlyExpiresAt).toBeNull();
    } finally {
      instance.cleanup();
    }
  });
  it('keeps the next team deadline when its refresh finishes before its snapshot', async () => {
    const { teamRecords, teamQuery } = buildRealtimeHarness();
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      await new Promise((resolve) => setTimeout(resolve, 0));
      teamQuery.maybeSingle.mockResolvedValue({
        data: { id: 'team-2', owner_id: 'owner-2', owner_only_expires_at: '2026-10-21T12:00:00Z' },
        error: null,
      });
      useSystemStore().$patch((state) => {
        state.pvp_team_id = 'team-2';
      });
      await vi.waitFor(() =>
        expect(instance.teamStore.ownerOnlyExpiresAt).toBe('2026-10-21T12:00:00Z')
      );
      const options = mockUseSupabaseListener.mock.calls.find(
        ([config]) => config.table === 'teams'
      )?.[0];
      options.onData({ id: 'team-2', owner_id: 'owner-2' });
      expect(instance.teamStore.id).toBe('team-2');
      expect(instance.teamStore.ownerOnlyExpiresAt).toBe('2026-10-21T12:00:00Z');
    } finally {
      instance.cleanup();
    }
  });
  it('clears a stale owner when the authorized team row has no owner', async () => {
    const { teamRecords, teamQuery } = buildRealtimeHarness();
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      await new Promise((resolve) => setTimeout(resolve, 0));
      instance.teamStore.$patch((state) => {
        state.owner = 'departed-owner';
      });
      teamQuery.maybeSingle.mockResolvedValue({
        data: { owner_id: null, owner_only_expires_at: null },
        error: null,
      });
      firstTeamRecord(teamRecords)
        .handlers.find(({ config }) => config.table === 'team_memberships')!
        .handler({ eventType: 'UPDATE', new: {} });
      await vi.waitFor(() => expect(instance.teamStore.owner).toBeNull());
    } finally {
      instance.cleanup();
    }
  });
  it('adopts a transferred owner from the authorized team row without team publication', async () => {
    const { teamRecords, teamQuery, currentUserId } = buildRealtimeHarness();
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      await new Promise((resolve) => setTimeout(resolve, 0));
      instance.teamStore.$patch((state) => {
        state.owner = 'departed-owner';
      });
      teamQuery.maybeSingle.mockResolvedValue({
        data: { owner_id: currentUserId, owner_only_expires_at: '2026-10-25T12:00:00Z' },
        error: null,
      });
      mockGetTeamMembers.mockResolvedValue({ members: [currentUserId], profiles: {} });
      firstTeamRecord(teamRecords)
        .handlers.find(({ config }) => config.table === 'team_memberships')!
        .handler({ eventType: 'UPDATE', new: {} });
      await vi.waitFor(() => expect(instance.teamStore.owner).toBe(currentUserId));
      expect(instance.teamStore.ownerOnlyExpiresAt).toBe('2026-10-25T12:00:00Z');
    } finally {
      instance.cleanup();
    }
  });
  it.each([{ owner_id: 'departed-owner' }, { owner_id: null }, { owner: 'departed-owner' }])(
    'preserves the refreshed owner and deadline against a delayed snapshot %j',
    async (staleOwner) => {
      const { teamRecords, teamQuery, currentUserId } = buildRealtimeHarness();
      const instance = useTeamStoreWithSupabase();
      const deadline = '2026-10-25T12:00:00Z';
      try {
        await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
        await new Promise((resolve) => setTimeout(resolve, 0));
        instance.teamStore.$patch((state) => {
          state.id = 'team-1';
          state.owner = 'departed-owner';
        });
        teamQuery.maybeSingle.mockResolvedValue({
          data: { owner_id: currentUserId, owner_only_expires_at: deadline },
          error: null,
        });
        firstTeamRecord(teamRecords)
          .handlers.find(({ config }) => config.table === 'team_memberships')!
          .handler({ eventType: 'DELETE', new: {} });
        await vi.waitFor(() => expect(instance.teamStore.owner).toBe(currentUserId));
        expect(instance.teamStore.ownerOnlyExpiresAt).toBe(deadline);
        const reads = teamQuery.maybeSingle.mock.calls.length;
        teamQuery.maybeSingle.mockRejectedValue(new Error('deadline unavailable'));
        const options = mockUseSupabaseListener.mock.calls.find(
          ([config]) => config.table === 'teams'
        )?.[0];
        options.onData({ id: 'team-1', ...staleOwner, owner_only_expires_at: null });
        expect(instance.teamStore.owner).toBe(currentUserId);
        await vi.waitFor(() =>
          expect(teamQuery.maybeSingle.mock.calls.length).toBeGreaterThan(reads)
        );
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(instance.teamStore.owner).toBe(currentUserId);
        expect(instance.teamStore.ownerOnlyExpiresAt).toBe(deadline);
      } finally {
        instance.cleanup();
      }
    }
  );
  it('preserves the warning and member state through the real listener when independent reads fail', async () => {
    const { currentUserId, teamQuery, records } = buildRealtimeHarness();
    const { useSupabaseListener: actualListener } = await vi.importActual<
      typeof import('@/composables/supabase/useSupabaseListener')
    >('@/composables/supabase/useSupabaseListener');
    const fallback = mockUseSupabaseListener.getMockImplementation()!;
    mockUseSupabaseListener.mockImplementation((config) =>
      config.table === 'teams' ? actualListener(config) : fallback(config)
    );
    const deadline = '2026-10-22T12:00:00Z';
    const store = useTeamStore();
    teamQuery.maybeSingle.mockResolvedValue({
      data: { owner_only_expires_at: deadline },
      error: null,
    });
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamQuery.single).toHaveBeenCalled());
      await vi.waitFor(() => expect(store.joinCode).toBe('server-code'));
      await vi.waitFor(() => expect(store.ownerOnlyExpiresAt).toBe(deadline));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(store.owner).toBe(currentUserId);
      const members = [...(store.members ?? [])];
      const profiles = structuredClone(toRaw(store.memberProfiles));
      teamQuery.maybeSingle.mockResolvedValue({
        data: null,
        error: { message: 'Deadline unavailable' },
      });
      mockGetTeamMembers.mockRejectedValue({ statusCode: 503 });
      const subscription = records.find((record) => record.topic === 'public:teams:id=eq.team-1');
      const handler = subscription?.handlers.find(
        ({ config }) => config.table === 'teams'
      )?.handler;
      expect(handler).toBeDefined();
      const row = {
        id: 'team-1',
        owner_id: currentUserId,
        join_code: 'changed-code',
        owner_only_expires_at: '2026-10-20T12:00:00Z',
      };
      const reads = teamQuery.maybeSingle.mock.calls.length;
      handler!({ eventType: 'UPDATE', new: row });
      await vi.waitFor(() =>
        expect(teamQuery.maybeSingle.mock.calls.length).toBeGreaterThan(reads)
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(store.joinCode).toBe('changed-code');
      expect(store.ownerOnlyExpiresAt).toBe(deadline);
      expect(store.members).toEqual(members);
      expect(store.memberProfiles).toMatchObject(profiles ?? {});
      teamQuery.maybeSingle.mockResolvedValue({
        data: { owner_only_expires_at: null },
        error: null,
      });
      mockGetTeamMembers.mockResolvedValue({ members: [currentUserId], profiles: {} });
      handler!({ eventType: 'UPDATE', new: row });
      await vi.waitFor(() => expect(store.ownerOnlyExpiresAt).toBeNull());
      expect(store.members).toEqual([currentUserId]);
      handler!({ eventType: 'DELETE', new: {} });
      expect(store.owner).toBeNull();
      expect(store.joinCode).toBeNull();
      expect(store.members).toEqual([]);
    } finally {
      instance.cleanup();
    }
  });
  it.each(['success', 'forbidden', 'unavailable'])(
    'coalesces forced snapshot refreshes into one fresh read and handles %s for every waiter',
    async (outcome) => {
      const { teamRecords, currentUserId } = buildRealtimeHarness();
      const instance = useTeamStoreWithSupabase();
      let resolve!: (value: unknown) => void;
      let reject!: (error: unknown) => void;
      try {
        await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
        await new Promise((resolve) => setTimeout(resolve, 0));
        mockGetTeamMembers.mockReturnValueOnce(
          new Promise((yes, no) => {
            resolve = yes;
            reject = no;
          })
        );
        const calls = mockGetTeamMembers.mock.calls.length;
        firstTeamRecord(teamRecords).statusCallbacks[0]?.('SUBSCRIBED');
        await vi.waitFor(() => expect(mockGetTeamMembers).toHaveBeenCalledTimes(calls + 1));
        deliverTeamSnapshot();
        if (outcome === 'success') {
          mockGetTeamMembers.mockResolvedValue({ members: [currentUserId], profiles: {} });
          resolve({ members: [currentUserId], profiles: {} });
        } else {
          const error = { statusCode: outcome === 'forbidden' ? 403 : 500 };
          mockGetTeamMembers.mockRejectedValue(error);
          reject(error);
        }
        await new Promise((finish) => setTimeout(finish, 0));
        expect(mockGetTeamMembers).toHaveBeenCalledTimes(calls + 2);
        if (outcome === 'success') expect(instance.teamStore.members).toEqual([currentUserId]);
        else expect(instance.teamStore.members).toHaveLength(2);
      } finally {
        instance.cleanup();
      }
    }
  );
  it.each(['switch', 'leave'])(
    'does not apply a completed member read after a team %s',
    async (change) => {
      const { teamRecords, currentUserId } = buildRealtimeHarness();
      const instance = useTeamStoreWithSupabase();
      let finish!: (value: unknown) => void;
      try {
        await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
        await new Promise((resolve) => setTimeout(resolve, 0));
        mockGetTeamMembers.mockReturnValueOnce(
          new Promise((resolve) => {
            finish = resolve;
          })
        );
        const calls = mockGetTeamMembers.mock.calls.length;
        firstTeamRecord(teamRecords).statusCallbacks[0]?.('SUBSCRIBED');
        await vi.waitFor(() => expect(mockGetTeamMembers).toHaveBeenCalledTimes(calls + 1));
        mockGetTeamMembers.mockResolvedValue({ members: [currentUserId], profiles: {} });
        useSystemStore().$patch((state) => {
          state.pvp_team_id = change === 'switch' ? 'team-2' : null;
          state.team = null;
          state.team_id = null;
        });
        if (change === 'switch') {
          await vi.waitFor(() =>
            expect(mockGetTeamMembers).toHaveBeenLastCalledWith('team-2', true)
          );
        }
        finish({ members: ['stale-member'], profiles: {} });
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(instance.teamStore.members).not.toContain('stale-member');
      } finally {
        instance.cleanup();
      }
    }
  );
  it('filters teammate progress and cleans up scoped subscriptions', async () => {
    const { client, currentUserId, teamRecords, teammateId } = buildRealtimeHarness();
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      const teamRecord = firstTeamRecord(teamRecords);
      expect(teamRecord.topic).toBe('team:team-1');
      expect(teamRecord.config).toEqual({ config: { private: true } });
      const progressSubscription = teamRecord.handlers.find(
        ({ config }) => config.table === 'user_game_mode_progress'
      );
      expect(progressSubscription?.config).toMatchObject({
        filter: `user_id=in.(${currentUserId},${teammateId})`,
      });
      progressSubscription?.handler({
        eventType: 'UPDATE',
        new: {
          game_mode: GAME_MODES.PVP,
          progress_data: {
            displayName: 'Updated Teammate',
            level: 22,
            taskCompletions: { task: { complete: true } },
          },
          season_number: 0,
          user_id: teammateId,
        },
      });
      expect(instance.teamStore.memberProfiles?.[teammateId]).toMatchObject({
        displayName: 'Updated Teammate',
        gameEdition: 4,
        gameMode: GAME_MODES.PVP,
        level: 22,
        tasksCompleted: 1,
      });
    } finally {
      instance.cleanup();
    }
    await Promise.resolve();
    // Teardown must go through the client that created the channel, so this
    // assertion does not depend on `$supabase.client` still being this mock.
    expect(client.removeChannel).toHaveBeenCalledWith(firstTeamRecord(teamRecords).channel);
  });
  it('does not hydrate or rebuild after a rejected member refresh', async () => {
    const { teamRecords } = buildRealtimeHarness();
    const hydrated = vi.fn();
    window.addEventListener('teammate-progress-reconnected', hydrated);
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      mockGetTeamMembers.mockRejectedValueOnce(new Error('members unavailable'));
      firstTeamRecord(teamRecords).statusCallbacks[0]?.('SUBSCRIBED');
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(hydrated).not.toHaveBeenCalled();
      expect(teamRecords()).toHaveLength(1);
    } finally {
      window.removeEventListener('teammate-progress-reconnected', hydrated);
      instance.cleanup();
    }
  });
  it('hydrates only on rejoin and rebuilds changed member filters before hydration', async () => {
    const { teamRecords, currentUserId, teammateId } = buildRealtimeHarness();
    const hydrated = vi.fn();
    window.addEventListener('teammate-progress-reconnected', hydrated);
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      expect(hydrated).not.toHaveBeenCalled();
      mockGetTeamMembers.mockResolvedValue({
        members: [currentUserId, teammateId, '44444444-4444-4444-8444-444444444444'],
        profiles: {},
      });
      firstTeamRecord(teamRecords).statusCallbacks[0]?.('SUBSCRIBED');
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(2));
      expect(hydrated).toHaveBeenCalledOnce();
      expect(
        teamRecords()[1]?.handlers.some(
          ({ config }) =>
            config.table === 'user_game_mode_progress' &&
            JSON.stringify(config).includes('44444444')
        )
      ).toBe(true);
    } finally {
      window.removeEventListener('teammate-progress-reconnected', hydrated);
      instance.cleanup();
    }
  });
  it('does not rejoin the team channel when the member set is unchanged', async () => {
    const { client, teamRecords } = buildRealtimeHarness();
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      const membershipSubscription = firstTeamRecord(teamRecords).handlers.find(
        ({ config }) => config.table === 'team_memberships'
      );
      expect(membershipSubscription).toBeDefined();
      const callsBefore = mockGetTeamMembers.mock.calls.length;
      membershipSubscription?.handler({ eventType: 'UPDATE', new: {} });
      await vi.waitFor(() =>
        expect(mockGetTeamMembers.mock.calls.length).toBeGreaterThan(callsBefore)
      );
      expect(teamRecords()).toHaveLength(1);
      expect(client.removeChannel).not.toHaveBeenCalled();
    } finally {
      instance.cleanup();
    }
  });
  it('rebuilds the team channel on a new topic after the previous one left', async () => {
    const { client, currentUserId, teamRecords, teammateId } = buildRealtimeHarness();
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      const first = firstTeamRecord(teamRecords);
      // A genuinely different member set changes the progress filter, which is
      // what makes a rebuild necessary.
      mockGetTeamMembers.mockResolvedValue({
        members: [currentUserId, teammateId, '44444444-4444-4444-8444-444444444444'],
        profiles: {},
      });
      const membershipSubscription = first.handlers.find(
        ({ config }) => config.table === 'team_memberships'
      );
      membershipSubscription?.handler({ eventType: 'UPDATE', new: {} });
      await vi.waitFor(() => expect(client.removeChannel).toHaveBeenCalled());
      // The mock returns the live channel for an open topic, so a second record
      // proves the rejoin happened only after the previous leave completed.
      await vi.waitFor(() => expect(teamRecords().length).toBeGreaterThan(1));
      expect(teamRecords()[1]).not.toBe(first);
    } finally {
      instance.cleanup();
    }
  });
  it('reports a failed private channel subscription instead of failing silently', async () => {
    const { teamRecords } = buildRealtimeHarness();
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const instance = useTeamStoreWithSupabase();
    try {
      await vi.waitFor(() => expect(teamRecords()).toHaveLength(1));
      firstTeamRecord(teamRecords).statusCallbacks[0]?.(
        'CHANNEL_ERROR',
        new Error('Unauthorized topic')
      );
      expect(warnSpy).toHaveBeenCalledWith(
        '[TeamStore] Realtime channel is not subscribed:',
        expect.objectContaining({ error: 'Unauthorized topic', status: 'CHANNEL_ERROR' })
      );
    } finally {
      instance.cleanup();
      warnSpy.mockRestore();
    }
  });
  describe('viewer profile mirroring', () => {
    type TarkovState = ReturnType<typeof useTarkovStore>['$state'];
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
    const viewerProgress = (state: TarkovState) => {
      state.gameEdition = 3;
      state.pvp.displayName = 'Viewer';
      state.pvp.level = 15;
      state.pvp.taskCompletions = {
        first: { complete: true },
        second: { complete: false, failed: true },
        third: { complete: true },
      } as TarkovState['pvp']['taskCompletions'];
    };
    const mirroredViewer = {
      displayName: 'Viewer',
      gameEdition: 3,
      gameMode: GAME_MODES.PVP,
      level: 15,
      tasksCompleted: 2,
    };
    const startMirroring = async () => {
      const harness = buildRealtimeHarness();
      const tarkovStore = useTarkovStore();
      tarkovStore.$reset();
      const instance = useTeamStoreWithSupabase();
      await vi.waitFor(() => expect(harness.teamRecords()).toHaveLength(1));
      await settle();
      return { ...harness, instance, tarkovStore };
    };
    it('mirrors local progress into the viewer member profile while in a team', async () => {
      const { currentUserId, instance, tarkovStore, teammateId } = await startMirroring();
      try {
        tarkovStore.$patch(viewerProgress);
        await vi.waitFor(() =>
          expect(instance.teamStore.memberProfiles?.[currentUserId]).toEqual(mirroredViewer)
        );
        expect(instance.teamStore.memberProfiles?.[teammateId]).toMatchObject({
          displayName: 'Teammate',
        });
      } finally {
        instance.cleanup();
        tarkovStore.$reset();
      }
    });
    it('keeps an unchanged viewer profile, including after an edition-only change', async () => {
      const { currentUserId, instance, tarkovStore } = await startMirroring();
      try {
        tarkovStore.$patch(viewerProgress);
        await vi.waitFor(() =>
          expect(instance.teamStore.memberProfiles?.[currentUserId]).toEqual(mirroredViewer)
        );
        const profiles = instance.teamStore.memberProfiles;
        tarkovStore.$patch((state) => {
          state.gameEdition = 5;
          state.pvp.taskCompletions = {
            ...state.pvp.taskCompletions,
            fourth: { complete: false },
          } as TarkovState['pvp']['taskCompletions'];
        });
        await settle();
        expect(instance.teamStore.memberProfiles).toBe(profiles);
        expect(instance.teamStore.memberProfiles?.[currentUserId]).toEqual(mirroredViewer);
      } finally {
        instance.cleanup();
        tarkovStore.$reset();
      }
    });
    it.each([
      [
        'display name',
        (state: TarkovState) => {
          state.pvp.displayName = 'Renamed';
        },
        { displayName: 'Renamed' },
      ],
      [
        'level',
        (state: TarkovState) => {
          state.pvp.level = 16;
        },
        { level: 16 },
      ],
      [
        'completed task count',
        (state: TarkovState) => {
          state.pvp.taskCompletions = {
            ...state.pvp.taskCompletions,
            fourth: { complete: true },
          } as TarkovState['pvp']['taskCompletions'];
        },
        { tasksCompleted: 3 },
      ],
    ])('refreshes the viewer profile when the %s changes', async (_label, change, expected) => {
      const { currentUserId, instance, tarkovStore } = await startMirroring();
      try {
        tarkovStore.$patch(viewerProgress);
        await vi.waitFor(() =>
          expect(instance.teamStore.memberProfiles?.[currentUserId]).toEqual(mirroredViewer)
        );
        tarkovStore.$patch((state) => {
          state.gameEdition = 4;
          change(state);
        });
        await vi.waitFor(() =>
          expect(instance.teamStore.memberProfiles?.[currentUserId]).toEqual({
            ...mirroredViewer,
            gameEdition: 4,
            ...expected,
          })
        );
      } finally {
        instance.cleanup();
        tarkovStore.$reset();
      }
    });
    it('rewrites a viewer profile pinned to another mode', async () => {
      const { currentUserId, instance, tarkovStore } = await startMirroring();
      try {
        instance.teamStore.$patch((state) => {
          state.memberProfiles = {
            ...state.memberProfiles,
            [currentUserId]: { ...mirroredViewer, gameMode: GAME_MODES.PVE },
          };
        });
        tarkovStore.$patch(viewerProgress);
        await vi.waitFor(() =>
          expect(instance.teamStore.memberProfiles?.[currentUserId]).toEqual(mirroredViewer)
        );
      } finally {
        instance.cleanup();
        tarkovStore.$reset();
      }
    });
    it('does not mirror local progress outside a team', async () => {
      const { currentUserId, instance, tarkovStore } = await startMirroring();
      try {
        useSystemStore().$patch((state) => {
          state.pvp_team_id = null;
        });
        await settle();
        tarkovStore.$patch(viewerProgress);
        await settle();
        expect(instance.teamStore.memberProfiles?.[currentUserId]).toBeUndefined();
      } finally {
        instance.cleanup();
        tarkovStore.$reset();
      }
    });
    it('does not mirror local progress without a viewer id', async () => {
      const { instance, tarkovStore, teammateId } = await startMirroring();
      const user = useNuxtApp().$supabase.user as { id: string | null };
      try {
        user.id = null;
        await settle();
        tarkovStore.$patch(viewerProgress);
        await settle();
        expect(Object.keys(instance.teamStore.memberProfiles ?? {})).toEqual([teammateId]);
      } finally {
        instance.cleanup();
        tarkovStore.$reset();
      }
    });
  });
});
describe('Teammate progress helpers', () => {
  it('builds a filtered membership expression from valid unique IDs', () => {
    const firstMember = '11111111-1111-4111-8111-111111111111';
    const secondMember = '22222222-2222-4222-8222-222222222222';
    expect(buildMemberProgressFilter([firstMember, 'not-a-uuid', firstMember, secondMember])).toBe(
      `user_id=in.(${firstMember},${secondMember})`
    );
  });
  it('omits the progress filter when no valid members are present', () => {
    expect(buildMemberProgressFilter(null)).toBeUndefined();
    expect(buildMemberProgressFilter(['not-a-uuid'])).toBeUndefined();
  });
});
