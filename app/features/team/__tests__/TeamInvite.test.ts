// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive, ref } from 'vue';
import { logger } from '@/utils/logger';
import type { SystemState } from '@/types/tarkov';
import type { GameMode } from '@/utils/constants';
const mockJoinTeam = vi.fn();
const mockCurrentGameMode = vi.fn((): GameMode => 'pvp');
const mockSwitchGameMode = vi.fn();
const mockDataLoading = ref(false);
const mockSwitchModeError = ref('');
const mockToast = { add: vi.fn() };
const mockRoute = reactive({
  query: { code: 'season-one-code', team: 'seasonal-team-1' } as Record<string, string>,
});
const mockSystemState = reactive<SystemState>({
  is_admin: false,
  pve_team_id: null,
  pvp_team_id: null,
  seasonal_team_id: null,
  team: null,
  team_id: null,
  user_id: 'user-1',
});
const mockSystemStore = {
  $state: mockSystemState,
  $patch: vi.fn((patch: Partial<SystemState> | ((state: SystemState) => void)) => {
    if (typeof patch === 'function') {
      patch(mockSystemState);
      return;
    }
    Object.assign(mockSystemState, patch);
  }),
};
mockNuxtImport('useRoute', () => () => mockRoute);
mockNuxtImport('useRouter', () => () => ({
  afterEach: vi.fn(),
  beforeEach: vi.fn(),
  beforeResolve: vi.fn(),
  onError: vi.fn(),
}));
mockNuxtImport('useToast', () => () => mockToast);
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }));
vi.mock('@/composables/api/useEdgeFunctions', () => ({
  useEdgeFunctions: () => ({ joinTeam: mockJoinTeam }),
}));
vi.mock('@/stores/useSystemStore', async () => {
  const actual =
    await vi.importActual<typeof import('@/stores/useSystemStore')>('@/stores/useSystemStore');
  return {
    ...actual,
    useSystemStoreWithSupabase: () => ({ systemStore: mockSystemStore }),
  };
});
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    getCurrentGameMode: mockCurrentGameMode,
  }),
}));
vi.mock('@/composables/useGameModeSwitch', () => ({
  useGameModeSwitch: () => ({
    switchMode: mockSwitchGameMode,
    dataLoading: mockDataLoading,
    switchModeError: mockSwitchModeError,
  }),
}));
const mountInvite = async () => {
  const { default: TeamInvite } = await import('@/features/team/TeamInvite.vue');
  return mount(TeamInvite, {
    global: {
      mocks: { $t: (key: string) => key },
      stubs: {
        UCard: { template: '<div><slot /></div>' },
        UBadge: { template: '<span><slot /></span>' },
        UIcon: true,
        UButton: {
          emits: ['click'],
          props: ['disabled', 'loading'],
          template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
        },
      },
    },
  });
};
describe('TeamInvite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSystemState.pvp_team_id = null;
    mockSystemState.pve_team_id = null;
    mockSystemState.seasonal_team_id = null;
    mockSystemState.team = null;
    mockSystemState.team_id = null;
    mockRoute.query = { code: 'season-one-code', team: 'seasonal-team-1' };
    mockCurrentGameMode.mockReturnValue('pvp');
    mockSystemState.user_id = 'user-1';
    mockDataLoading.value = false;
    mockSwitchModeError.value = '';
    mockSwitchGameMode.mockResolvedValue(true);
  });
  it('stores the joined team under the game mode returned by the team service', async () => {
    mockJoinTeam.mockResolvedValue({
      success: true,
      team: { gameMode: 'seasonal', id: 'seasonal-team-1', name: 'Season One' },
    });
    const wrapper = await mountInvite();
    await wrapper.findAll('button').at(-1)!.trigger('click');
    await flushPromises();
    expect(mockJoinTeam).toHaveBeenCalledWith('seasonal-team-1', 'season-one-code');
    expect(mockSystemState.seasonal_team_id).toBe('seasonal-team-1');
    expect(mockSystemState.pvp_team_id).toBeNull();
    expect(mockSystemState.pve_team_id).toBeNull();
    wrapper.unmount();
  });
  it.each([
    ['pvp', 'pve'],
    ['pve', 'pvp'],
    ['pvp', 'seasonal'],
  ] as const)(
    'switches from %s to %s only after a successful matching-mode invitation',
    async (current, invited) => {
      mockCurrentGameMode.mockReturnValue(current);
      mockRoute.query.teamMode = invited;
      const pending = Promise.withResolvers<unknown>();
      mockJoinTeam.mockReturnValue(pending.promise);
      const wrapper = await mountInvite();
      expect(wrapper.text()).toContain('page.team.card.teaminvite.switch_and_join');
      await wrapper.findAll('button').at(-1)!.trigger('click');
      expect(mockSwitchGameMode).not.toHaveBeenCalled();
      pending.resolve({ success: true, team: { gameMode: invited } });
      await flushPromises();
      expect(
        mockSystemState[`${invited}_team_id` as 'pvp_team_id' | 'pve_team_id' | 'seasonal_team_id']
      ).toBe('seasonal-team-1');
      expect(mockSwitchGameMode).toHaveBeenCalledExactlyOnceWith(invited);
      expect(mockSystemStore.$patch.mock.invocationCallOrder[0]).toBeLessThan(
        mockSwitchGameMode.mock.invocationCallOrder[0]!
      );
      wrapper.unmount();
    }
  );
  it('does not switch for a same-mode invite', async () => {
    mockRoute.query.teamMode = 'pvp';
    mockJoinTeam.mockResolvedValue({ success: true, team: { gameMode: 'pvp' } });
    const wrapper = await mountInvite();
    expect(wrapper.text()).toContain('page.team.card.teaminvite.join_mode');
    await wrapper.findAll('button').at(-1)!.trigger('click');
    await flushPromises();
    expect(mockSwitchGameMode).not.toHaveBeenCalled();
    expect(mockSystemState.pvp_team_id).toBe('seasonal-team-1');
    wrapper.unmount();
  });
  it('does not switch after the invite is closed during a pending join', async () => {
    mockRoute.query.teamMode = 'pve';
    const pending = Promise.withResolvers<unknown>();
    mockJoinTeam.mockReturnValue(pending.promise);
    const wrapper = await mountInvite();
    await wrapper.findAll('button').at(-1)!.trigger('click');
    wrapper.unmount();
    pending.resolve({ success: true, team: { gameMode: 'pve' } });
    await flushPromises();
    expect(mockSwitchGameMode).not.toHaveBeenCalled();
  });
  it('does not apply a pending join to a different signed-in account', async () => {
    mockRoute.query.teamMode = 'pve';
    const pending = Promise.withResolvers<unknown>();
    mockJoinTeam.mockReturnValue(pending.promise);
    const wrapper = await mountInvite();
    await wrapper.findAll('button').at(-1)!.trigger('click');
    mockSystemState.user_id = 'user-2';
    pending.resolve({ success: true, team: { gameMode: 'pve' } });
    await flushPromises();
    expect(mockSystemStore.$patch).not.toHaveBeenCalled();
    expect(mockSwitchGameMode).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it.each([undefined, 'pve'])('does not trust an absent or wrong mode hint: %s', async (hint) => {
    if (hint) mockRoute.query.teamMode = hint;
    mockJoinTeam.mockResolvedValue({ success: true, team: { gameMode: 'seasonal' } });
    const wrapper = await mountInvite();
    await wrapper.findAll('button').at(-1)!.trigger('click');
    await flushPromises();
    expect(mockSwitchGameMode).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('page.team.card.teaminvite.switch_mode');
    await wrapper.findAll('button').at(-1)!.trigger('click');
    await flushPromises();
    expect(mockSwitchGameMode).toHaveBeenCalledExactlyOnceWith('seasonal');
    expect(mockJoinTeam).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
  it('retains the joined-mode prompt when a mode refresh fails', async () => {
    mockRoute.query.teamMode = 'pve';
    mockJoinTeam.mockResolvedValue({ success: true, team: { gameMode: 'pve' } });
    mockSwitchGameMode.mockImplementationOnce(async () => {
      mockSwitchModeError.value = 'settings.game_settings.switch_mode_fetch_failed';
      return false;
    });
    const wrapper = await mountInvite();
    await wrapper.findAll('button').at(-1)!.trigger('click');
    await flushPromises();
    expect(mockSystemState.pve_team_id).toBe('seasonal-team-1');
    expect(wrapper.text()).toContain('page.team.card.teaminvite.switch_mode');
    expect(mockToast.add).toHaveBeenCalledWith({
      color: 'error',
      title: 'settings.game_settings.switch_mode_fetch_failed',
    });
    await wrapper.findAll('button').at(-1)!.trigger('click');
    await flushPromises();
    expect(mockJoinTeam).toHaveBeenCalledOnce();
    expect(mockSwitchGameMode).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });
  it('does not switch if the join is rejected', async () => {
    mockRoute.query.teamMode = 'pve';
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
    mockJoinTeam.mockResolvedValue({ success: false });
    const wrapper = await mountInvite();
    await wrapper.findAll('button').at(-1)!.trigger('click');
    await flushPromises();
    expect(mockSwitchGameMode).not.toHaveBeenCalled();
    expect(mockSystemStore.$patch).not.toHaveBeenCalled();
    errorSpy.mockRestore();
    wrapper.unmount();
  });
  it('announces a PvP join before mirroring the invite team into the legacy columns', async () => {
    const pending = Promise.withResolvers<unknown>();
    mockJoinTeam.mockReturnValue(pending.promise);
    const wrapper = await mountInvite();
    await wrapper.findAll('button').at(-1)!.trigger('click');
    expect(wrapper.findAll('button').at(-1)!.attributes('disabled')).toBeDefined();
    pending.resolve({ success: true, team: { gameMode: 'pvp', id: 'service-team-id' } });
    await flushPromises();
    expect(mockToast.add).toHaveBeenCalledExactlyOnceWith({
      color: 'success',
      title: 'page.team.card.teaminvite.join_success',
    });
    expect(mockSystemStore.$patch).toHaveBeenCalledExactlyOnceWith(expect.any(Function));
    expect(mockToast.add.mock.invocationCallOrder[0]).toBeLessThan(
      mockSystemStore.$patch.mock.invocationCallOrder[0]!
    );
    expect(mockSystemState).toMatchObject({
      pve_team_id: null,
      pvp_team_id: 'seasonal-team-1',
      seasonal_team_id: null,
      team: 'seasonal-team-1',
      team_id: 'seasonal-team-1',
    });
    expect(wrapper.find('button').exists()).toBe(false);
    wrapper.unmount();
  });
  it('stores an unrecognized team mode under the current game mode', async () => {
    mockCurrentGameMode.mockReturnValue('pve');
    mockJoinTeam.mockResolvedValue({ success: true, team: { gameMode: 'arena', id: 'team-9' } });
    const wrapper = await mountInvite();
    await wrapper.findAll('button').at(-1)!.trigger('click');
    await flushPromises();
    expect(mockSystemState).toMatchObject({
      pve_team_id: 'seasonal-team-1',
      pvp_team_id: null,
      seasonal_team_id: null,
      team: null,
      team_id: null,
    });
    wrapper.unmount();
  });
  it.each([
    ['the service message', { message: 'Team is full', success: false }, 'Team is full'],
    ['the fallback copy', { success: false }, 'page.team.card.teaminvite.join_error'],
    ['the fallback copy for an empty response', undefined, 'page.team.card.teaminvite.join_error'],
  ])('reports a rejected join with %s', async (_label, response, title) => {
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
    mockJoinTeam.mockResolvedValue(response);
    const wrapper = await mountInvite();
    await wrapper.findAll('button').at(-1)!.trigger('click');
    await flushPromises();
    expect(errorSpy).toHaveBeenCalledExactlyOnceWith(
      '[TeamInvite] Error joining team:',
      expect.any(Error)
    );
    expect((errorSpy.mock.calls[0]?.[1] as Error).message).toBe(title);
    expect(mockToast.add).toHaveBeenCalledExactlyOnceWith({ color: 'error', title });
    expect(mockSystemStore.$patch).not.toHaveBeenCalled();
    expect(wrapper.findAll('button').at(-1)!.attributes('disabled')).toBeUndefined();
    wrapper.unmount();
  });
  it.each([
    ['a thrown message', new Error('Invite expired'), 'Invite expired'],
    [
      'a response body message',
      Object.assign(new Error(''), { data: { message: 'Code mismatch' } }),
      'Code mismatch',
    ],
    ['a non-error rejection', 'network down', 'network down'],
    ['the error name of an empty error', new Error(''), 'Error'],
  ])('reports a failed join request using %s', async (_label, failure, title) => {
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
    mockJoinTeam.mockRejectedValue(failure);
    const wrapper = await mountInvite();
    await wrapper.findAll('button').at(-1)!.trigger('click');
    await flushPromises();
    expect(errorSpy).toHaveBeenCalledExactlyOnceWith('[TeamInvite] Error joining team:', failure);
    expect(mockToast.add).toHaveBeenCalledExactlyOnceWith({ color: 'error', title });
    expect(errorSpy.mock.invocationCallOrder[0]).toBeLessThan(
      mockToast.add.mock.invocationCallOrder[0]!
    );
    expect(mockSystemStore.$patch).not.toHaveBeenCalled();
    expect(wrapper.findAll('button').at(-1)!.attributes('disabled')).toBeUndefined();
    wrapper.unmount();
  });
  it('ignores an accept once the invite link loses its code', async () => {
    const wrapper = await mountInvite();
    const acceptButton = wrapper.findAll('button').at(-1)!;
    mockRoute.query = { team: 'seasonal-team-1' };
    await acceptButton.trigger('click');
    await flushPromises();
    expect(mockJoinTeam).not.toHaveBeenCalled();
    expect(mockToast.add).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
