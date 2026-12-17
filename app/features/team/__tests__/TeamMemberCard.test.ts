// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/utils/logger';
const mockToggleHidden = vi.fn();
const mockKickTeamMember = vi.fn();
const mockToast = { add: vi.fn() };
const mockMetadataStore = {
  playerLevels: [{ level: 42, levelBadgeImageLink: '/level-42.png' }],
  tasks: [{ id: 'task-1' }, { id: 'task-2' }],
};
const mockPreferencesStore = {
  taskTeamAllHidden: true,
  teamIsHidden: vi.fn(() => true),
  toggleHidden: mockToggleHidden,
};
const mockProgressStore = {
  getDisplayName: vi.fn(() => 'Teammate'),
  getLevel: vi.fn(() => 42),
  tasksCompletions: { 'task-1': { 'user-2': true }, 'task-2': { 'user-2': false } },
};
const mockSystemState = { pvp_team_id: 'team-1' as string | null };
const mockTeamStore = {
  memberProfiles: {} as Record<
    string,
    { displayName?: string; level?: number; tasksCompleted?: number }
  >,
  owner: 'user-1',
};
mockNuxtImport('useNuxtApp', () => () => ({ $supabase: { user: { id: 'user-1' } } }));
mockNuxtImport('useToast', () => () => mockToast);
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }));
vi.mock('@/composables/api/useEdgeFunctions', () => ({
  useEdgeFunctions: () => ({ kickTeamMember: mockKickTeamMember }),
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => mockMetadataStore,
}));
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => mockPreferencesStore,
}));
vi.mock('@/stores/useProgress', () => ({
  useProgressStore: () => mockProgressStore,
}));
vi.mock('@/stores/useSystemStore', async () => {
  const actual =
    await vi.importActual<typeof import('@/stores/useSystemStore')>('@/stores/useSystemStore');
  return {
    ...actual,
    useSystemStoreWithSupabase: () => ({ systemStore: { $state: mockSystemState } }),
  };
});
vi.mock('@/stores/useTeamStore', () => ({
  useTeamStoreWithSupabase: () => ({
    teamStore: mockTeamStore,
  }),
}));
vi.mock('@/stores/utils/gameMode', () => ({ getCurrentGameMode: () => 'pvp' }));
describe('TeamMemberCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPreferencesStore.taskTeamAllHidden = true;
    mockPreferencesStore.teamIsHidden.mockReturnValue(true);
    mockSystemState.pvp_team_id = 'team-1';
    mockTeamStore.memberProfiles = {};
    mockTeamStore.owner = 'user-1';
    mockKickTeamMember.mockResolvedValue({ success: true });
  });
  const mountCard = async (props = { isTeamOwnerView: false, teammember: 'user-2' }) => {
    const { default: TeamMemberCard } = await import('@/features/team/TeamMemberCard.vue');
    return mount(TeamMemberCard, {
      props,
      global: {
        stubs: {
          AppTooltip: { template: '<div><slot /></div>' },
          UBadge: { template: '<span><slot /></span>' },
          UButton: {
            props: ['ariaLabel', 'disabled', 'loading'],
            emits: ['click'],
            template:
              '<button :aria-label="ariaLabel" :disabled="disabled" :data-loading="loading" @click="$emit(\'click\')"></button>',
          },
          i18nT: { template: '<div><slot name="completed" /><slot name="total" /></div>' },
        },
        mocks: { $t: (key: string) => key },
      },
    });
  };
  it('disables individual visibility changes while all team tasks are hidden', async () => {
    const wrapper = await mountCard();
    const button = wrapper.get(
      'button[aria-label="page.team.card.manageteam.membercard.enable_team_tasks"]'
    );
    expect((button.element as HTMLButtonElement).disabled).toBe(true);
    await button.trigger('click');
    expect(mockToggleHidden).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('toggles visible progress when the global visibility guard is off', async () => {
    mockPreferencesStore.taskTeamAllHidden = false;
    mockPreferencesStore.teamIsHidden.mockReturnValue(false);
    const wrapper = await mountCard();
    const button = wrapper.get(
      'button[aria-label="page.team.card.manageteam.membercard.hide_progress"]'
    );
    await button.trigger('click');
    expect(mockToggleHidden).toHaveBeenCalledWith('user-2');
    wrapper.unmount();
  });
  it('uses member profile data and kicks a teammate successfully', async () => {
    mockPreferencesStore.taskTeamAllHidden = false;
    mockTeamStore.memberProfiles = {
      'user-2': { displayName: 'W'.repeat(25), level: 42, tasksCompleted: 2 },
    };
    const wrapper = await mountCard({ isTeamOwnerView: true, teammember: 'user-2' });
    expect(wrapper.text()).toContain('W'.repeat(25));
    const button = wrapper.get(
      'button[aria-label="page.team.card.manageteam.membercard.remove_member"]'
    );
    await button.trigger('click');
    await vi.waitFor(() => expect(mockKickTeamMember).toHaveBeenCalledWith('team-1', 'user-2'));
    expect(mockToast.add).toHaveBeenCalledWith({
      color: 'success',
      title: 'page.team.card.manageteam.membercard.kick_success',
    });
    wrapper.unmount();
  });
  it('shows a local error when the current team is unavailable', async () => {
    mockPreferencesStore.taskTeamAllHidden = false;
    mockSystemState.pvp_team_id = null;
    const wrapper = await mountCard({ isTeamOwnerView: true, teammember: 'user-2' });
    const button = wrapper.get(
      'button[aria-label="page.team.card.manageteam.membercard.remove_member"]'
    );
    await button.trigger('click');
    expect(mockKickTeamMember).not.toHaveBeenCalled();
    expect(mockToast.add).toHaveBeenCalledWith({
      color: 'error',
      description: 'page.team.card.manageteam.membercard.kick_error',
      title: 'page.team.card.manageteam.membercard.kick_error',
    });
    wrapper.unmount();
  });
  const removeButton = (wrapper: Awaited<ReturnType<typeof mountCard>>) =>
    wrapper.get('button[aria-label="page.team.card.manageteam.membercard.remove_member"]');
  it('keeps the remove button busy until the removal settles', async () => {
    const pending = Promise.withResolvers<unknown>();
    mockKickTeamMember.mockReturnValue(pending.promise);
    const wrapper = await mountCard({ isTeamOwnerView: true, teammember: 'user-2' });
    await removeButton(wrapper).trigger('click');
    expect(removeButton(wrapper).attributes('data-loading')).toBe('true');
    expect(removeButton(wrapper).attributes('disabled')).toBeDefined();
    pending.resolve({ success: true });
    await flushPromises();
    expect(mockToast.add).toHaveBeenCalledExactlyOnceWith({
      color: 'success',
      title: 'page.team.card.manageteam.membercard.kick_success',
    });
    expect(removeButton(wrapper).attributes('data-loading')).toBe('false');
    expect(removeButton(wrapper).attributes('disabled')).toBeUndefined();
    wrapper.unmount();
  });
  it.each([
    [
      'the service message',
      { message: 'Cannot remove the owner', success: false },
      'Cannot remove the owner',
    ],
    ['the fallback text', { success: false }, 'Failed to kick team member'],
    ['the fallback text for an empty response', undefined, 'Failed to kick team member'],
  ])('reports a rejected removal with %s', async (_label, response, title) => {
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
    mockKickTeamMember.mockResolvedValue(response);
    const wrapper = await mountCard({ isTeamOwnerView: true, teammember: 'user-2' });
    await removeButton(wrapper).trigger('click');
    await flushPromises();
    expect(errorSpy).toHaveBeenCalledExactlyOnceWith(
      '[TeamMemberCard] Error kicking teammate:',
      expect.any(Error)
    );
    expect((errorSpy.mock.calls[0]?.[1] as Error).message).toBe(title);
    expect(mockToast.add).toHaveBeenCalledExactlyOnceWith({ color: 'error', title });
    expect(removeButton(wrapper).attributes('disabled')).toBeUndefined();
    wrapper.unmount();
  });
  it.each([
    ['a thrown message', new Error('Kick cooldown active'), 'Kick cooldown active'],
    [
      'a response body message',
      Object.assign(new Error(''), { data: { message: 'Not the team owner' } }),
      'Not the team owner',
    ],
    ['a non-error rejection', 'offline', 'offline'],
    [
      'the local fallback for an empty rejection',
      '',
      'page.team.card.manageteam.membercard.kick_error',
    ],
  ])('reports a failed removal request using %s', async (_label, failure, title) => {
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
    mockKickTeamMember.mockRejectedValue(failure);
    const wrapper = await mountCard({ isTeamOwnerView: true, teammember: 'user-2' });
    await removeButton(wrapper).trigger('click');
    await flushPromises();
    expect(mockKickTeamMember).toHaveBeenCalledExactlyOnceWith('team-1', 'user-2');
    expect(errorSpy).toHaveBeenCalledExactlyOnceWith(
      '[TeamMemberCard] Error kicking teammate:',
      failure
    );
    expect(mockToast.add).toHaveBeenCalledExactlyOnceWith({ color: 'error', title });
    expect(errorSpy.mock.invocationCallOrder[0]).toBeLessThan(
      mockToast.add.mock.invocationCallOrder[0]!
    );
    expect(removeButton(wrapper).attributes('disabled')).toBeUndefined();
    wrapper.unmount();
  });
  it('ignores a removal request without a teammate id', async () => {
    const wrapper = await mountCard({ isTeamOwnerView: true, teammember: '' });
    await removeButton(wrapper).trigger('click');
    await flushPromises();
    expect(mockKickTeamMember).not.toHaveBeenCalled();
    expect(mockToast.add).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
