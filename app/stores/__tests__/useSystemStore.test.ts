import { flushPromises } from '@vue/test-utils';
import { setActivePinia, createPinia } from 'pinia';
import { afterEach, describe, it, expect, beforeEach, vi } from 'vitest';
import { reactive } from 'vue';
import {
  useSystemStore,
  useSystemStoreWithSupabase,
  getTeamIdFromState,
  hasTeamInState,
} from '@/stores/useSystemStore';
import { GAME_MODES } from '@/utils/constants';
import type { SystemState } from '@/types/tarkov';
const { mockUseSupabaseListener } = vi.hoisted(() => ({ mockUseSupabaseListener: vi.fn() }));
vi.mock('@/composables/supabase/useSupabaseListener', () => ({
  useSupabaseListener: mockUseSupabaseListener,
}));
describe('useSystemStore', () => {
  let pinia: ReturnType<typeof createPinia>;
  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
  });
  describe('Admin Flag Getter', () => {
    /**
     * NOTE: These tests verify the isAdmin getter logic by testing it directly.
     * Pinia getters in the Nuxt test environment don't properly react to state changes,
     * so we test the getter function directly against different state configurations.
     */
    it('should return false for empty state', () => {
      const store = useSystemStore();
      store.$patch({ is_admin: undefined } as Partial<SystemState>);
      const result = store.isAdmin;
      expect(result).toBe(false);
    });
    it('should return true when is_admin is true', () => {
      const store = useSystemStore();
      store.$patch({ is_admin: true } as Partial<SystemState>);
      // Verify state was updated
      expect(store.$state.is_admin).toBe(true);
      const result = store.isAdmin;
      expect(result).toBe(true);
    });
    it('should return false when is_admin is false', () => {
      const store = useSystemStore();
      store.$patch({ is_admin: false } as Partial<SystemState>);
      // Verify state was updated
      expect(store.$state.is_admin).toBe(false);
      const result = store.isAdmin;
      expect(result).toBe(false);
    });
    it('should return false when is_admin is undefined', () => {
      const store = useSystemStore();
      store.$patch({ is_admin: undefined } as Partial<SystemState>);
      const result = store.isAdmin;
      expect(result).toBe(false);
    });
    /**
     * SECURITY NOTE:
     * These tests verify client-side behavior only. The real security enforcement
     * happens server-side via RLS policies, column-level permission revocation, and database triggers.
     *
     * For detailed security documentation, see:
     * - app/stores/useSystemStore.ts (lines 121-139) - Security architecture documentation
     * - Migration: 20251128093000_create_user_system_table.sql - RLS policies
     * - Migration: 20251225140000_lock_down_user_system_admin.sql - Column permissions & triggers
     * - Migration: 20251227050400_verify_user_system_admin_rls.sql - Server-side verification
     */
  });
  describe('Team ID Access', () => {
    describe('getTeamIdFromState', () => {
      it('should return pvp_team_id for PVP mode', () => {
        const state: SystemState = {
          pvp_team_id: 'pvp-team-123',
          pve_team_id: 'pve-team-456',
        };
        expect(getTeamIdFromState(state, GAME_MODES.PVP)).toBe('pvp-team-123');
      });
      it('should return pve_team_id for PVE mode', () => {
        const state: SystemState = {
          pvp_team_id: 'pvp-team-123',
          pve_team_id: 'pve-team-456',
        };
        expect(getTeamIdFromState(state, GAME_MODES.PVE)).toBe('pve-team-456');
      });
      it('should return seasonal_team_id for Seasonal mode', () => {
        const state: SystemState = {
          pvp_team_id: 'pvp-team-123',
          seasonal_team_id: 'seasonal-team-789',
        };
        expect(getTeamIdFromState(state, GAME_MODES.SEASONAL)).toBe('seasonal-team-789');
      });
      it('should not fall back to a persistent team for Seasonal mode', () => {
        const state: SystemState = {
          pvp_team_id: 'pvp-team-123',
          team: 'legacy-team-789',
          team_id: 'legacy-team-id-999',
        };
        expect(getTeamIdFromState(state, GAME_MODES.SEASONAL)).toBeNull();
      });
      it('should fall back to legacy team field if mode-specific field is missing', () => {
        const state: SystemState = {
          team: 'legacy-team-789',
        };
        expect(getTeamIdFromState(state, GAME_MODES.PVP)).toBe('legacy-team-789');
        expect(getTeamIdFromState(state, GAME_MODES.PVE)).toBe('legacy-team-789');
      });
      it('should fall back to legacy team_id field if team is missing', () => {
        const state: SystemState = {
          team_id: 'legacy-team-id-999',
        };
        expect(getTeamIdFromState(state, GAME_MODES.PVP)).toBe('legacy-team-id-999');
        expect(getTeamIdFromState(state, GAME_MODES.PVE)).toBe('legacy-team-id-999');
      });
      it('should not reuse a mode-specific team through legacy aliases in another mode', () => {
        const state: SystemState = {
          pvp_team_id: 'pvp-team-123',
          pve_team_id: null,
          team: 'pvp-team-123',
          team_id: 'pvp-team-123',
        };
        expect(getTeamIdFromState(state, GAME_MODES.PVP)).toBe('pvp-team-123');
        expect(getTeamIdFromState(state, GAME_MODES.PVE)).toBeNull();
      });
      it('should return null if no team ID is found', () => {
        const state: SystemState = {};
        expect(getTeamIdFromState(state, GAME_MODES.PVP)).toBeNull();
        expect(getTeamIdFromState(state, GAME_MODES.PVE)).toBeNull();
        expect(getTeamIdFromState(state, GAME_MODES.SEASONAL)).toBeNull();
      });
    });
    describe('hasTeamInState', () => {
      it('should return true when team ID exists for the mode', () => {
        const state: SystemState = {
          pvp_team_id: 'pvp-team-123',
        };
        expect(hasTeamInState(state, GAME_MODES.PVP)).toBe(true);
      });
      it('should return false when no team ID exists', () => {
        const state: SystemState = {};
        expect(hasTeamInState(state, GAME_MODES.PVP)).toBe(false);
        expect(hasTeamInState(state, GAME_MODES.PVE)).toBe(false);
        expect(hasTeamInState(state, GAME_MODES.SEASONAL)).toBe(false);
      });
      it('should return true for legacy team field', () => {
        const state: SystemState = {
          team: 'legacy-team-789',
        };
        expect(hasTeamInState(state, GAME_MODES.PVP)).toBe(true);
      });
    });
  });
});
describe('useSystemStoreWithSupabase', () => {
  const userId = 'user-1';
  const ownedRow = { user_id: userId };
  type ListenerConfig = {
    filter: { value: string | undefined };
    onData: (data: Record<string, unknown> | null) => void;
  };
  type TestSupabase = {
    client: { channel: ReturnType<typeof vi.fn>; from: unknown; removeChannel: unknown };
    user: { id: string | null; loggedIn: boolean };
  };
  let listener: ListenerConfig;
  let instance: ReturnType<typeof useSystemStoreWithSupabase>;
  const supabase = () => (useNuxtApp() as unknown as { $supabase: TestSupabase }).$supabase;
  const patchEntries = (patchSpy: ReturnType<typeof vi.spyOn>, call = 0) =>
    Object.entries(patchSpy.mock.calls[call]?.[0] as Record<string, unknown>);
  const teamlessEntries = (owner: string | null) => [
    ['user_id', owner],
    ['pvp_team_id', null],
    ['pve_team_id', null],
    ['seasonal_team_id', null],
    ['team', null],
    ['team_id', null],
    ['is_admin', false],
  ];
  beforeEach(async () => {
    setActivePinia(createPinia());
    const membershipQuery = { eq: vi.fn(), select: vi.fn() };
    membershipQuery.select.mockReturnValue(membershipQuery);
    membershipQuery.eq.mockResolvedValue({ data: [], error: null });
    const channel = { on: vi.fn(), subscribe: vi.fn() };
    channel.on.mockReturnValue(channel);
    channel.subscribe.mockReturnValue(channel);
    supabase().client = {
      channel: vi.fn(() => channel),
      from: vi.fn(() => membershipQuery),
      removeChannel: vi.fn().mockResolvedValue('ok'),
    };
    supabase().user = reactive({ id: userId, loggedIn: true });
    mockUseSupabaseListener.mockImplementation((config: ListenerConfig) => {
      listener = config;
      return {
        cleanup: vi.fn(),
        hasInitiallyLoaded: { value: false },
        isSubscribed: { value: false },
        loadError: { value: null },
      };
    });
    instance = useSystemStoreWithSupabase();
    await flushPromises();
  });
  afterEach(() => {
    instance.cleanup();
  });
  it('joins a private membership channel', () => {
    expect(supabase().client.channel).toHaveBeenCalledWith(`system-team-memberships-${userId}`, {
      config: { private: true },
    });
  });
  it('maps an owned snapshot in column order and prefers its legacy team id', () => {
    const patchSpy = vi.spyOn(instance.systemStore, '$patch');
    listener.onData({
      ...ownedRow,
      created_at: 'not mapped',
      is_admin: true,
      pve_team_id: 'pve-team',
      pvp_team_id: 'pvp-team',
      seasonal_team_id: 'seasonal-team',
      team_id: 'legacy-team',
    });
    expect(patchSpy).toHaveBeenCalledOnce();
    expect(patchEntries(patchSpy)).toEqual([
      ['user_id', userId],
      ['pvp_team_id', 'pvp-team'],
      ['pve_team_id', 'pve-team'],
      ['seasonal_team_id', 'seasonal-team'],
      ['team', 'legacy-team'],
      ['team_id', 'legacy-team'],
      ['is_admin', true],
    ]);
    expect(instance.systemStore.$state).not.toHaveProperty('created_at');
  });
  it.each([
    ['without a legacy team id', {}],
    ['with a null legacy team id', { team_id: null }],
    ['with an empty legacy team id', { team_id: '' }],
  ])('mirrors the PvP team into the legacy columns %s', (_label, legacy) => {
    listener.onData({ ...ownedRow, pvp_team_id: 'pvp-team', ...legacy });
    expect(instance.systemStore.$state).toMatchObject({
      is_admin: false,
      pve_team_id: null,
      pvp_team_id: 'pvp-team',
      seasonal_team_id: null,
      team: 'pvp-team',
      team_id: 'pvp-team',
      user_id: userId,
    });
  });
  it('defaults missing and null columns of an owned snapshot', () => {
    listener.onData({ ...ownedRow, is_admin: null, pvp_team_id: null, team_id: null });
    expect(instance.systemStore.$state).toMatchObject({
      is_admin: false,
      pve_team_id: null,
      pvp_team_id: null,
      seasonal_team_id: null,
      team: null,
      team_id: null,
      user_id: userId,
    });
  });
  it('keeps empty-string team ids from an owned snapshot', () => {
    listener.onData({ ...ownedRow, pve_team_id: '', pvp_team_id: '', team_id: '' });
    expect(instance.systemStore.$state).toMatchObject({
      pve_team_id: '',
      pvp_team_id: '',
      team: '',
    });
  });
  it.each([
    ['another user', { user_id: 'user-2' }],
    ['a missing owner', {}],
    ['a null owner', { user_id: null }],
    ['an empty owner', { user_id: '' }],
  ])('ignores a snapshot for %s', (_label, row) => {
    instance.systemStore.$patch({ pvp_team_id: 'kept-team' } as Partial<SystemState>);
    const patchSpy = vi.spyOn(instance.systemStore, '$patch');
    listener.onData({ ...row, is_admin: true, pvp_team_id: 'other-team' });
    expect(patchSpy).not.toHaveBeenCalled();
    expect(instance.systemStore.$state.pvp_team_id).toBe('kept-team');
  });
  it('ignores an owned snapshot after the user signs out', async () => {
    supabase().user.loggedIn = false;
    await flushPromises();
    const patchSpy = vi.spyOn(instance.systemStore, '$patch');
    listener.onData({ ...ownedRow, is_admin: true, pvp_team_id: 'pvp-team' });
    expect(patchSpy).not.toHaveBeenCalled();
    expect(instance.systemStore.$state).toMatchObject({ is_admin: false, user_id: null });
  });
  it('clears identity, teams and admin access for an empty snapshot', () => {
    listener.onData({ ...ownedRow, is_admin: true, pvp_team_id: 'pvp-team', team_id: 'legacy' });
    const patchSpy = vi.spyOn(instance.systemStore, '$patch');
    listener.onData(null);
    expect(patchSpy).toHaveBeenCalledOnce();
    expect(patchEntries(patchSpy)).toEqual(teamlessEntries(null));
    expect(instance.systemStore.$state).toMatchObject(Object.fromEntries(teamlessEntries(null)));
  });
  it('resets team state for the new account on every auth change', async () => {
    listener.onData({ ...ownedRow, is_admin: true, pvp_team_id: 'pvp-team' });
    const patchSpy = vi.spyOn(instance.systemStore, '$patch');
    supabase().user.id = 'user-2';
    await flushPromises();
    expect(patchEntries(patchSpy)).toEqual(teamlessEntries('user-2'));
    supabase().user.loggedIn = false;
    await flushPromises();
    const signOutPatch = patchSpy.mock.calls.findIndex(
      ([patch]) => typeof patch === 'object' && (patch as Partial<SystemState>).user_id === null
    );
    expect(patchEntries(patchSpy, signOutPatch)).toEqual(teamlessEntries(null));
  });
  it('filters the system row by the signed-in user id', () => {
    expect(listener.filter.value).toBe(`user_id=eq.${userId}`);
    supabase().user.id = null;
    expect(listener.filter.value).toBeUndefined();
    supabase().user.id = '';
    expect(listener.filter.value).toBeUndefined();
    supabase().user.id = 'user-2';
    expect(listener.filter.value).toBe('user_id=eq.user-2');
    supabase().user.loggedIn = false;
    expect(listener.filter.value).toBeUndefined();
  });
});
