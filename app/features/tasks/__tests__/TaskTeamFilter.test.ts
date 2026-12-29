import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
const UButtonStub = {
  inheritAttrs: false,
  props: ['icon'],
  emits: ['click'],
  template: '<button v-bind="$attrs" :data-icon="icon" @click="$emit(\'click\')"><slot /></button>',
};
const UPopoverStub = { template: '<div><slot /><slot name="content" /></div>' };
type SetupOptions = {
  userView?: string;
  taskTeamAllHidden?: boolean;
  mapTeamAllHidden?: boolean;
  mapShowTeamObjectives?: boolean;
  sharedByAllOnly?: boolean;
  teammates?: string[];
  teamMembers?: string[];
  hiddenTeammates?: Record<string, boolean>;
  mapRecommendation?: object | null;
  displayNames?: Record<string, string>;
  hasSystemInitiallyLoaded?: boolean;
  hasTeam?: boolean;
};
const setup = async (options: SetupOptions = {}) => {
  const preferencesStore = {
    getTaskUserView: options.userView ?? 'self',
    taskTeammatesPresent: false,
    mapRecommendation: options.mapRecommendation ?? null,
    taskTeamAllHidden: options.taskTeamAllHidden ?? false,
    mapTeamAllHidden: options.mapTeamAllHidden ?? false,
    getMapShowTeamObjectives: options.mapShowTeamObjectives ?? true,
    getTaskSharedByAllOnly: options.sharedByAllOnly ?? false,
    teamHide: { ...(options.hiddenTeammates ?? {}) } as Record<string, boolean>,
    teamIsHidden: vi.fn(
      (teamId: string) =>
        preferencesStore.teamHide[teamId] === true ||
        (teamId !== 'self' && preferencesStore.taskTeamAllHidden)
    ),
    setQuestTeamHideAll: vi.fn(),
    setMapTeamHideAll: vi.fn(),
    setMapShowTeamObjectives: vi.fn(),
    setTaskSharedByAllOnly: vi.fn(),
    setTaskUserView: vi.fn(),
    toggleHidden: vi.fn((teamId: string) => {
      preferencesStore.teamHide[teamId] = !preferencesStore.teamHide[teamId];
    }),
  };
  const displayNames: Record<string, string> = { self: 'Self', ...(options.displayNames ?? {}) };
  const teammates = options.teammates ?? [];
  const teamMembers = options.teamMembers ?? ['self', ...teammates];
  vi.resetModules();
  vi.doMock('@/stores/usePreferences', () => ({
    usePreferencesStore: () => preferencesStore,
  }));
  vi.doMock('@/stores/useProgress', () => ({
    useProgressStore: () => ({
      getDisplayName: (teamId: string) => displayNames[teamId] ?? teamId,
    }),
  }));
  vi.doMock('@/stores/useTeamStore', () => ({
    useTeamStore: () => ({ teammates, teamMembers }),
  }));
  vi.doMock('@/stores/useSystemStore', () => ({
    useSystemStoreWithSupabase: () => ({
      hasInitiallyLoaded: { value: options.hasSystemInitiallyLoaded ?? true },
      hasTeam: () => options.hasTeam ?? false,
    }),
  }));
  vi.doMock('vue-i18n', async () => ({
    ...(await vi.importActual<typeof import('vue-i18n')>('vue-i18n')),
    useI18n: () => ({
      t: (key: string, fallback?: string) =>
        typeof fallback === 'string' ? fallback : (key.split('.').pop() ?? key),
    }),
  }));
  const { default: TaskTeamFilter } = await import('@/features/tasks/TaskTeamFilter.vue');
  const wrapper = mount(TaskTeamFilter, {
    global: {
      stubs: { UBadge: true, UButton: UButtonStub, UIcon: true, UPopover: UPopoverStub },
    },
  });
  return { wrapper, preferencesStore };
};
const findRow = (wrapper: Awaited<ReturnType<typeof setup>>['wrapper'], label: string) =>
  wrapper.findAll('button[type="button"]').find((button) => button.text().includes(label));
describe('TaskTeamFilter', () => {
  it('renders nothing without teammates', async () => {
    const { wrapper } = await setup();
    expect(wrapper.find('button').exists()).toBe(false);
  });
  it('keeps persisted teammate view while roster is still loading', async () => {
    const { preferencesStore } = await setup({
      userView: 'teammate-1',
      teamMembers: [],
      hasTeam: true,
    });
    expect(preferencesStore.setTaskUserView).not.toHaveBeenCalled();
  });
  it('falls back to self view when persisted teammate is missing and no teammates remain', async () => {
    const { preferencesStore } = await setup({
      userView: 'teammate-1',
      teamMembers: ['self'],
      hasTeam: true,
    });
    expect(preferencesStore.setTaskUserView).toHaveBeenCalledWith('self');
  });
  it.each([
    ['team tasks hidden', { taskTeamAllHidden: true }],
    ['team markers hidden', { mapTeamAllHidden: true }],
    ['team objectives disabled', { mapShowTeamObjectives: false }],
    ['shared-by-all only', { sharedByAllOnly: true }],
  ] as const)(
    'restores the whole team when %s without clearing individual exclusions',
    async (_, restriction) => {
      const { wrapper, preferencesStore } = await setup({
        teammates: ['friend', 'excluded'],
        userView: 'self',
        hiddenTeammates: { excluded: true },
        ...restriction,
      });
      expect(wrapper.get('button[aria-label]').attributes('aria-description')).toBe(
        'team_restricted'
      );
      expect(preferencesStore.setQuestTeamHideAll).not.toHaveBeenCalled();
      await findRow(wrapper, 'restore_team')!.trigger('click');
      expect(preferencesStore.setQuestTeamHideAll).toHaveBeenCalledWith(false);
      expect(preferencesStore.setMapTeamHideAll).toHaveBeenCalledWith(false);
      expect(preferencesStore.setMapShowTeamObjectives).toHaveBeenCalledWith(true);
      expect(preferencesStore.setTaskSharedByAllOnly).toHaveBeenCalledWith(false);
      expect(preferencesStore.setTaskUserView).toHaveBeenCalledWith('all');
      expect(preferencesStore.toggleHidden).not.toHaveBeenCalled();
      expect(preferencesStore.teamHide).toEqual({ excluded: true });
    }
  );
  it('does not offer restore without restrictive filters', async () => {
    const { wrapper } = await setup({
      teammates: ['friend', 'excluded'],
      hiddenTeammates: { excluded: true },
    });
    expect(wrapper.get('button[aria-label]').attributes('aria-description')).toBeUndefined();
    expect(findRow(wrapper, 'restore_team')).toBeUndefined();
  });
  const row = (wrapper: Awaited<ReturnType<typeof setup>>['wrapper'], id: string) =>
    wrapper.get(`button[data-member="${id}"]`);
  const pressed = (wrapper: Awaited<ReturnType<typeof setup>>['wrapper']) =>
    wrapper
      .findAll('button[data-member]')
      .filter((button) => button.attributes('aria-pressed') === 'true')
      .map((button) => button.attributes('data-member'));
  it('shows everyone together without a separate whole-team choice', async () => {
    const { wrapper, preferencesStore } = await setup({ teammates: ['friend'], userView: 'all' });
    expect(pressed(wrapper)).toEqual(['self', 'friend']);
    expect(wrapper.text()).toContain('team_everyone');
    expect(findRow(wrapper, 'whole_team')).toBeUndefined();
    expect(preferencesStore.taskTeammatesPresent).toBe(true);
  });
  it('turns a two-person team into a personal view when either person is hidden', async () => {
    for (const [hidden, left] of [
      ['friend', 'self'],
      ['self', 'friend'],
    ] as const) {
      const { wrapper, preferencesStore } = await setup({ teammates: ['friend'], userView: 'all' });
      await row(wrapper, hidden).trigger('click');
      expect(preferencesStore.setTaskUserView).toHaveBeenLastCalledWith(left);
      // One person left is a personal view; nobody is hidden from the rest of the site.
      expect(preferencesStore.teamHide).toEqual({});
    }
  });
  it('hides anyone, including yourself, from a larger team', async () => {
    const { wrapper, preferencesStore } = await setup({ teammates: ['a', 'b'], userView: 'all' });
    await row(wrapper, 'self').trigger('click');
    expect(preferencesStore.teamHide).toEqual({ self: true });
    expect(preferencesStore.setTaskUserView).toHaveBeenLastCalledWith('all');
  });
  it('shows you in a squad recommendation, which always counts you', async () => {
    const options = { teammates: ['a', 'b'], userView: 'all', hiddenTeammates: { self: true } };
    expect(pressed((await setup(options)).wrapper)).toEqual(['a', 'b']);
    const { wrapper } = await setup({ ...options, mapRecommendation: { mode: 'squad' } });
    expect(pressed(wrapper)).toEqual(['self', 'a', 'b']);
  });
  it('adds a teammate to a personal view without revealing the others', async () => {
    const { wrapper, preferencesStore } = await setup({ teammates: ['a', 'b'], userView: 'self' });
    expect(pressed(wrapper)).toEqual(['self']);
    await row(wrapper, 'a').trigger('click');
    expect(preferencesStore.teamHide).toEqual({ b: true });
    expect(preferencesStore.setTaskUserView).toHaveBeenLastCalledWith('all');
  });
  it('never hides the last person shown', async () => {
    const { wrapper, preferencesStore } = await setup({ teammates: ['a'], userView: 'self' });
    expect(row(wrapper, 'self').attributes('aria-disabled')).toBe('true');
    await row(wrapper, 'self').trigger('click');
    expect(preferencesStore.setTaskUserView).not.toHaveBeenCalled();
    expect(preferencesStore.toggleHidden).not.toHaveBeenCalled();
  });
  it('isolates one hidden teammate and keeps the rest hidden when a blanket hide gives way', async () => {
    const { wrapper, preferencesStore } = await setup({
      teammates: ['a', 'b'],
      userView: 'self',
      taskTeamAllHidden: true,
    });
    await wrapper.findAll('button[label="team_only"]')[1]!.trigger('click');
    expect(preferencesStore.setQuestTeamHideAll).toHaveBeenCalledWith(false);
    expect(preferencesStore.teamHide).toEqual({ b: true });
    expect(preferencesStore.setTaskUserView).toHaveBeenLastCalledWith('a');
  });
  it('brings everyone back at once', async () => {
    const { wrapper, preferencesStore } = await setup({
      teammates: ['a', 'b'],
      userView: 'all',
      hiddenTeammates: { a: true, self: true },
    });
    expect(pressed(wrapper)).toEqual(['b']);
    await wrapper.get('button[label="show_everyone"]').trigger('click');
    expect(preferencesStore.teamHide).toEqual({ a: false, self: false });
    expect(preferencesStore.setTaskUserView).toHaveBeenLastCalledWith('all');
  });
});
