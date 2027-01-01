// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive, ref } from 'vue';
import DashboardTraderEditor from '@/features/dashboard/DashboardTraderEditor.vue';
import DashboardTraderUnlockLink from '@/features/dashboard/DashboardTraderUnlockLink.vue';
import { traderTaskRosterKey } from '@/features/tasks/task-context';
import TraderChoice from '@/features/traders/TraderChoice.vue';
import TraderNextStep from '@/features/traders/TraderNextStep.vue';
import TraderOverview from '@/features/traders/TraderOverview.vue';
import type { TraderUnlockRequirement } from '@/features/dashboard/traderLockStatus';
import type { Trader, TraderLoyaltyLevel } from '@/types/tarkov';
const mockState = reactive({
  traderLevel: 1,
  reputation: 0,
  editionBonus: 0,
  automaticLoyalty: false,
  trackQuestReputation: true,
  locale: 'en',
});
const previewTraderLevel = vi.fn(() => 0);
const setTraderLevel = vi.fn((_id: string, value: number) => {
  mockState.traderLevel = value;
  mockState.automaticLoyalty = false;
});
const setTraderLoyaltyAuto = vi.fn(() => {
  mockState.automaticLoyalty = true;
  mockState.traderLevel = 3;
});
const setQuestReputationTracking = vi.fn((_id: string, _reputation: number, enabled: boolean) => {
  mockState.trackQuestReputation = enabled;
});
const setTraderReputation = vi.fn((_id: string, value: number) => {
  mockState.reputation = value;
});
vi.mock('@/composables/useRouteSearchQuery', () => ({
  useRouteSearchQuery: () => ({ searchQuery: ref('') }),
}));
mockNuxtImport('useI18n', () => () => ({
  locale: ref('en'),
  t: (key: string, params?: Record<string, string | number>) =>
    [
      mockState.locale === 'en' ? key : `${mockState.locale} ${key}`,
      ...Object.values(params ?? {}),
    ].join(' '),
}));
vi.mock('@/composables/useDashboardUpNext', () => ({
  useTraderNextStep: () =>
    ref({
      state: 'blocked',
      step: {
        taskName: 'Supply Plans',
        related: ['Supply Plans', 'First in Line'],
        blocker: { type: 'story_objective' },
        storylineTarget: { chapter: 'tour', objective: 'talk' },
      },
    }),
}));
vi.mock('@/composables/useTaskBlockerText', () => ({
  useTaskBlockerText: () => () => 'Talk to Therapist',
}));
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => ({
    taskSecondaryView: 'locked',
    getTaskSortMode: 'alphabetical',
    getTaskSortDirection: 'asc',
  }),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    playerLevel: () => 20,
    getTraderLevel: () => mockState.traderLevel,
    getTraderReputation: () => mockState.reputation,
    getTraderEditionBonus: () => mockState.editionBonus,
    getCurrentProgressData: () => ({
      traders: {
        prapor: {
          level: mockState.traderLevel,
          reputation: mockState.reputation,
          automaticLoyalty: mockState.automaticLoyalty,
          reputationCheckpoint: {
            questRewardTracking: mockState.trackQuestReputation ? undefined : 'paused',
          },
        },
      },
    }),
    previewTraderLevel,
    setTraderLevel,
    setTraderLoyaltyAuto,
    setQuestReputationTracking,
    correctTraderReputation: setTraderReputation,
  }),
}));
const mockTheme = {
  themeMode: 'dark',
};
vi.mock('@/composables/useTheme', () => ({
  useTheme: () => ({
    themeMode: { value: mockTheme.themeMode },
    isLightTheme: { value: mockTheme.themeMode === 'light' },
    setThemeMode: vi.fn(),
    toggleThemeMode: vi.fn(),
  }),
}));
describe('TraderChoice', () => {
  beforeEach(() => {
    mockState.traderLevel = 1;
    mockState.reputation = 0;
    mockState.editionBonus = 0;
    mockState.automaticLoyalty = false;
    mockState.trackQuestReputation = true;
    mockState.locale = 'en';
    mockTheme.themeMode = 'dark';
    document.documentElement.removeAttribute('data-theme');
    vi.clearAllMocks();
  });
  const baseTrader: Trader & { levels: TraderLoyaltyLevel[] } = {
    id: 'prapor',
    name: 'Prapor',
    normalizedName: 'prapor',
    imageLink: 'https://example.com/prapor.jpg',
    levels: [
      {
        id: 'prapor-1',
        level: 1,
        requiredPlayerLevel: 1,
        requiredReputation: 0,
        requiredCommerce: 0,
      },
      {
        id: 'prapor-2',
        level: 2,
        requiredPlayerLevel: 15,
        requiredReputation: 0.2,
        requiredCommerce: 0,
      },
      {
        id: 'prapor-3',
        level: 3,
        requiredPlayerLevel: 26,
        requiredReputation: 0.35,
        requiredCommerce: 1500000,
      },
      {
        id: 'prapor-4',
        level: 4,
        requiredPlayerLevel: 36,
        requiredReputation: 0.5,
        requiredCommerce: 2300000,
      },
    ],
  };
  const global = {
    mocks: {
      $t: (key: string, count?: number) => (typeof count === 'number' ? key + ' ' + count : key),
    },
    stubs: {
      UButton: true,
      NuxtLink: {
        props: ['to'],
        template: '<a :data-to="JSON.stringify(to)"><slot /></a>',
      },
      RouterLink: {
        props: ['to'],
        template: '<a :data-to="JSON.stringify(to)"><slot /></a>',
      },
      NuxtImg: {
        props: ['src', 'alt'],
        template: '<img :src="src" :alt="alt" />',
      },
      UIcon: {
        props: ['name'],
        template: '<i :data-icon="name" />',
      },
    },
  };
  const createWrapper = (props = {}) =>
    mount(TraderChoice, {
      props: { trader: baseTrader, completedTasks: 5, totalTasks: 20, percentage: 25, ...props },
      global,
    });
  it('shows loyalty, reputation and task progress before the editor is opened', async () => {
    const wrapper = createWrapper();
    const summary = wrapper.get('button');
    expect(summary.attributes('aria-pressed')).toBe('false');
    expect(summary.text()).toContain('loyalty_short 1');
    expect(summary.text()).toContain('reputation_short 0.00');
    expect(summary.text()).toContain('5/20');
    await summary.trigger('click');
    expect(wrapper.emitted('select')).toHaveLength(1);
    await wrapper.setProps({ selected: true });
    expect(summary.attributes('aria-pressed')).toBe('true');
  });
  const createRequirement = (props: { unlock: TraderUnlockRequirement }) =>
    mount(DashboardTraderUnlockLink, { props: { trader: baseTrader, ...props }, global });
  it('renders a storyline requirement for a story-locked trader', () => {
    const wrapper = createRequirement({
      unlock: {
        kind: 'story',
        chapter: { id: 'tour', name: 'Tour' },
        objective: { id: 'talk-to-prapor', name: 'Talk to Prapor' },
      },
    });
    const requirement = wrapper.get('[data-testid="trader-unlock-requirement"]');
    expect(requirement.text()).toContain('Talk to Prapor');
    expect(JSON.parse(requirement.attributes('data-to')!)).toEqual({
      path: '/storyline',
      query: { chapter: 'tour', objective: 'talk-to-prapor' },
    });
  });
  it('links a task-locked trader to its unlock task', () => {
    const wrapper = createRequirement({
      unlock: { kind: 'task', task: { id: 'task-1', name: 'Getting Acquainted' } },
    });
    const requirement = wrapper.get('[data-testid="trader-unlock-requirement"]');
    expect(requirement.text()).toContain('Prapor');
    expect(requirement.text()).toContain('common.locked');
    expect(requirement.text()).toContain('Getting Acquainted');
    expect(requirement.get('img').attributes('src')).toBe(baseTrader.imageLink);
    expect(JSON.parse(requirement.attributes('data-to')!)).toEqual({
      path: '/tasks',
      query: { task: 'task-1' },
    });
  });
  it('shows an unlinked warning when the unlock requirement is unconfirmed', () => {
    const wrapper = createRequirement({ unlock: { kind: 'unknown' } });
    const requirement = wrapper.get('[data-testid="trader-unlock-requirement"]');
    expect(requirement.element.tagName).toBe('DIV');
    expect(requirement.text()).toContain('common.locked');
    expect(requirement.get('[data-testid="trader-unlock-message"]').text()).toBe(
      'page.dashboard.traders.unlock_unconfirmed'
    );
  });
  it('shows a neutral status when unlock data is unavailable', () => {
    const wrapper = createRequirement({ unlock: { kind: 'pending' } });
    const requirement = wrapper.get('[data-testid="trader-unlock-requirement"]');
    expect(requirement.element.tagName).toBe('DIV');
    expect(requirement.text()).toContain('common.locked');
    expect(requirement.get('[data-testid="trader-unlock-message"]').text()).toBe(
      'page.dashboard.traders.unlock_unavailable'
    );
  });
  it('hides progress and loyalty controls while locked', () => {
    const wrapper = createWrapper({
      unlock: { kind: 'task', task: { id: 'task-1', name: 'Getting Acquainted' } },
    });
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false);
    expect(wrapper.get('button').text()).toContain('common.locked');
    expect(wrapper.text()).not.toContain('loyalty_short');
  });
  it('shows no requirement for an open trader', () => {
    const wrapper = createWrapper({ unlock: null });
    expect(wrapper.find('[data-testid="trader-unlock-requirement"]').exists()).toBe(false);
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(true);
  });
  it('renders completed trader state', () => {
    mockState.traderLevel = 4;
    const wrapper = createWrapper({ percentage: 100 });
    const container = wrapper.get('button');
    expect(container.classes()).toContain('border-success-500/15');
  });
  const createEditor = (trader: Trader = baseTrader) =>
    mount(DashboardTraderEditor, {
      props: { trader },
      global: {
        mocks: {
          $t: (key: string, params?: Record<string, number>) =>
            [key, ...Object.values(params ?? {})].join(' '),
        },
        stubs: { UButton: true },
      },
    });
  it('says when reputation includes the edition bonus and hides it otherwise', async () => {
    const wrapper = createEditor();
    expect(wrapper.find('[data-edition-bonus]').exists()).toBe(false);
    mockState.editionBonus = 0.2;
    await wrapper.vm.$nextTick();
    expect(wrapper.get('[data-edition-bonus]').text()).toBe(
      'page.dashboard.traders.edition_bonus 0.20'
    );
  });
  const mountPlan = () =>
    mount(TraderOverview, {
      props: {
        trader: {
          ...baseTrader,
          levels: [...baseTrader.levels].reverse(),
          completedTasks: 1,
          totalTasks: 5,
          unlock: null,
        },
      },
      global: {
        ...global,
        stubs: {
          ...global.stubs,
          TraderNextStep: true,
          TraderRewards: {
            props: ['targetLevel'],
            template: '<div data-rewards>{{ targetLevel }}</div>',
          },
          DashboardProgressBar: true,
        },
      },
    });
  it('previews a future tier and its unlocks without editing saved standing', async () => {
    const wrapper = mountPlan();
    expect(wrapper.get('select').element.value).toBe('1');
    expect(wrapper.find('input[type="text"]').exists()).toBe(true);
    expect(JSON.parse(wrapper.get('a[data-to]').attributes('data-to')!)).toEqual({
      path: '/traders/tasks',
      query: { trader: 'prapor', status: 'locked', sort: 'alphabetical', sortDir: 'asc' },
    });
    const steps = wrapper.findAll('button[data-tier]');
    expect(steps.map((step) => step.attributes('data-tier'))).toEqual(['1', '2', '3', '4']);
    expect(steps[1]!.attributes('aria-pressed')).toBe('true');
    await steps[3]!.trigger('click');
    expect(wrapper.text()).toContain('20 / 36');
    expect(wrapper.get('[data-rewards]').text()).toBe('4');
    expect(JSON.parse(wrapper.findAll('a[data-to]').at(-1)!.attributes('data-to')!)).toEqual({
      path: '/traders/unlocks',
      query: { trader: 'prapor', tier: '4' },
    });
    expect(setTraderLevel).not.toHaveBeenCalled();
    expect(setTraderReputation).not.toHaveBeenCalled();
  });
  it('follows the next tier after a standing change and stops planning at max', async () => {
    const wrapper = mountPlan();
    await wrapper.get('[data-tier="4"]').trigger('click');
    mockState.traderLevel = 2;
    await wrapper.vm.$nextTick();
    expect(wrapper.get('[data-rewards]').text()).toBe('3');
    mockState.traderLevel = 4;
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain('page.traders.maximum');
    expect(wrapper.get('[data-rewards]').text()).toBe('');
    expect(wrapper.findAll('a[data-to]')).toHaveLength(1);
  });
  it('keeps saved sorting on the locked list and links the specific story objective', () => {
    const wrapper = mount(TraderNextStep, { props: { traderId: 'therapist' }, global });
    expect(wrapper.text()).toContain('page.traders.unlock_count 2');
    const links = wrapper.findAll('a').map((link) => JSON.parse(link.attributes('data-to')!));
    expect(links).toEqual([
      {
        path: '/traders/tasks',
        query: { trader: 'therapist', status: 'locked', sort: 'alphabetical', sortDir: 'asc' },
      },
      { path: '/storyline', query: { chapter: 'tour', objective: 'talk' } },
    ]);
  });
  it('shows the matching story step only in the locked trader header until unlocked', async () => {
    const unlock = {
      kind: 'story' as const,
      chapter: { id: 'tour', name: 'Tour' },
      objective: { id: 'talk', name: 'Talk to Therapist' },
    };
    const roster = ref<Array<{ id: string; unlock: TraderUnlockRequirement | null }>>([
      { id: 'therapist', unlock },
    ]);
    const shared = { ...global, provide: { [traderTaskRosterKey]: { roster } } };
    const props = { traderId: 'therapist' };
    const header = mount(TraderNextStep, { props: { ...props, unlock }, global: shared });
    const list = mount(TraderNextStep, { props, global: shared, slots: { default: 'No tasks' } });
    expect(header.text()).toContain('Talk to Therapist');
    expect(header.text()).toContain('Supply Plans');
    expect(list.text()).toBe('');
    roster.value = [{ id: 'therapist', unlock: null }];
    await list.vm.$nextTick();
    expect(list.text()).toContain('Talk to Therapist');
  });
  it('uses the original unlock link when the suggested step is for another objective', () => {
    const unlock = {
      kind: 'story' as const,
      chapter: { id: 'tour', name: 'Tour' },
      objective: { id: 'other', name: 'Other objective' },
    };
    const wrapper = mount(TraderNextStep, {
      props: { traderId: 'therapist', unlock },
      global,
      slots: { default: 'Other objective' },
    });
    expect(wrapper.text()).toBe('Other objective');
  });
  it('keeps ordinary guidance out of a populated task list', () => {
    const wrapper = mount(TraderNextStep, {
      props: { traderId: 'therapist', storyOnly: true },
      global,
    });
    expect(wrapper.find('[data-testid="trader-next-step"]').exists()).toBe(false);
  });
  it('links traders without standing controls to their task list', () => {
    const wrapper = mount(TraderOverview, {
      props: {
        trader: {
          ...baseTrader,
          normalizedName: 'lightkeeper',
          completedTasks: 1,
          totalTasks: 5,
          unlock: null,
        },
      },
      global: {
        ...global,
        stubs: {
          ...global.stubs,
          UButton: { props: ['to'], template: '<a :data-to="JSON.stringify(to)"><slot /></a>' },
        },
      },
    });
    expect(wrapper.find('[data-testid="trader-next-step"]').exists()).toBe(true);
    expect(JSON.parse(wrapper.findAll('a').at(-1)!.attributes('data-to')!)).toMatchObject({
      path: '/traders/tasks',
      query: { trader: baseTrader.id, status: 'locked', sort: 'alphabetical', sortDir: 'asc' },
    });
  });
  it('does not show standard loyalty requirements for Fence karma', () => {
    const editor = createEditor({ ...baseTrader, normalizedName: 'fence' });
    expect(editor.text()).toContain('scav_karma');
    expect(editor.text()).not.toContain('next_rep_requirement');
  });
  it('offers a correction before writing either field and resumes calculated loyalty', async () => {
    const editor = createEditor();
    expect(editor.find('option[value="auto"]').exists()).toBe(false);
    await editor.get('select').setValue('2');
    expect(setTraderLevel).not.toHaveBeenCalled();
    expect(setTraderReputation).not.toHaveBeenCalled();
    expect(editor.text()).toContain('rep_needed 2 0.20 0.00');
    await editor.get('[data-correct]').trigger('click');
    expect(setTraderReputation).toHaveBeenCalledWith('prapor', 0.2);
    expect(setTraderLoyaltyAuto).toHaveBeenCalledWith('prapor');
    expect(setTraderLevel).toHaveBeenCalledWith('prapor', 2, false);
    expect(setTraderLevel.mock.invocationCallOrder[0]).toBeLessThan(
      setTraderLoyaltyAuto.mock.invocationCallOrder[0]!
    );
    expect(editor.text()).toContain('loyalty_calculated');
  });
  it('previews resets before persisting a selection matching the calculated level', async () => {
    mockState.reputation = 0.25;
    mockState.traderLevel = 3;
    previewTraderLevel.mockReturnValueOnce(1);
    const editor = createEditor();
    await editor.get('select').setValue('2');
    expect(editor.text()).toContain('hideout_reset 1');
    expect(setTraderLoyaltyAuto).not.toHaveBeenCalled();
    await editor.get('[data-manual]').trigger('click');
    expect(setTraderLevel).toHaveBeenCalledWith('prapor', 2, false);
    expect(setTraderLoyaltyAuto).toHaveBeenCalledWith('prapor');
  });
  it('keeps reputation and allows a temporary override without changing PMC level', async () => {
    const editor = createEditor();
    await editor.get('select').setValue('3');
    expect(editor.text()).toContain('level_needed 3 26');
    expect(editor.text()).toContain('commerce 1,500,000');
    await editor.get('[data-manual]').trigger('click');
    expect(setTraderLevel).toHaveBeenCalledWith('prapor', 3, true);
    expect(setTraderReputation).not.toHaveBeenCalled();
    await editor.get('[data-resume]').trigger('click');
    expect(setTraderLoyaltyAuto).toHaveBeenCalledWith('prapor');
  });
  it('cancels a destructive downgrade without writing standing', async () => {
    mockState.traderLevel = 3;
    mockState.reputation = 0.45;
    previewTraderLevel.mockReturnValueOnce(1);
    const editor = createEditor();
    await editor.get('select').setValue('1');
    expect(editor.text()).toContain('hideout_reset 1');
    await editor.get('[data-cancel]').trigger('click');
    expect(editor.get('select').element.value).toBe('3');
    expect(setTraderLevel).not.toHaveBeenCalled();
  });
  it('discards an uncommitted correction on Escape', async () => {
    const editor = createEditor();
    const rep = editor.get<HTMLInputElement>('input[type="text"]');
    await rep.setValue('0.8');
    await rep.trigger('keydown.esc');
    await rep.trigger('blur');
    expect(rep.element.value).toBe('0.00');
    expect(setTraderReputation).not.toHaveBeenCalled();
  });
  it('allows a manual reputation correction below the selected loyalty tier threshold', async () => {
    mockState.reputation = 0.6;
    const editor = createEditor();
    await editor.get('select').setValue('3');
    expect(setTraderReputation).not.toHaveBeenCalled();
    const rep = editor.get<HTMLInputElement>('input[type="text"]');
    await rep.setValue('0.34');
    await rep.trigger('blur');
    expect(setTraderReputation).toHaveBeenCalledWith('prapor', 0.34);
    expect(rep.attributes('aria-invalid')).toBe('false');
  });
  it('pauses and resumes quest reputation at the displayed value', async () => {
    mockState.reputation = 0.45;
    const editor = createEditor();
    const tracking = editor.get<HTMLInputElement>('input[type="checkbox"]');
    expect(tracking.element.checked).toBe(true);
    await tracking.setValue(false);
    await tracking.setValue(true);
    expect(setQuestReputationTracking.mock.calls).toEqual([
      ['prapor', 0.45, false],
      ['prapor', 0.45, true],
    ]);
  });
  it('saves reputation above 10 for players who keep earning standing after max loyalty', async () => {
    mockState.reputation = 12.4;
    const editor = createEditor();
    const rep = editor.get<HTMLInputElement>('input[type="text"]');
    expect(rep.element.value).toBe('12.40');
    await rep.setValue('24.35');
    await rep.trigger('blur');
    expect(setTraderReputation).toHaveBeenCalledExactlyOnceWith('prapor', 24.35);
    expect(rep.element.value).toBe('24.35');
  });
  it('still clamps reputation at the -10 floor', async () => {
    const editor = createEditor();
    const rep = editor.get<HTMLInputElement>('input[type="text"]');
    await rep.setValue('-12');
    await rep.trigger('blur');
    expect(setTraderReputation).toHaveBeenCalledExactlyOnceWith('prapor', -10);
  });
  it('rejects reputation above 1000 so every saved value stays editable', async () => {
    const editor = createEditor();
    const rep = editor.get<HTMLInputElement>('input[type="text"]');
    await rep.setValue('1000');
    await rep.trigger('blur');
    expect(setTraderReputation).toHaveBeenCalledExactlyOnceWith('prapor', 1000);
    await rep.setValue('1000.01');
    await rep.trigger('blur');
    await rep.setValue('1'.padEnd(22, '0'));
    await rep.trigger('blur');
    expect(setTraderReputation).toHaveBeenCalledTimes(1);
    expect(rep.attributes('aria-invalid')).toBe('true');
  });
  it('supports signed Scav Karma without a loyalty selector', async () => {
    const editor = createEditor({ ...baseTrader, id: 'fence', normalizedName: 'fence' });
    expect(editor.find('select').exists()).toBe(false);
    const karma = editor.get<HTMLInputElement>('input[type="text"]');
    await karma.setValue('-0.25');
    await karma.trigger('blur');
    expect(setTraderReputation).toHaveBeenCalledWith('fence', -0.25);
  });
  it('updates an untouched focused field when reputation syncs and skips the blur write', async () => {
    const editor = createEditor();
    const rep = editor.get<HTMLInputElement>('input[type="text"]');
    await rep.trigger('focus');
    mockState.reputation = 0.5;
    await editor.vm.$nextTick();
    expect(rep.element.value).toBe('0.50');
    await rep.trigger('blur');
    expect(setTraderReputation).not.toHaveBeenCalled();
  });
  it('preserves a changed draft through sync and commits it when focus leaves', async () => {
    const editor = createEditor();
    const rep = editor.get<HTMLInputElement>('input[type="text"]');
    await rep.trigger('focus');
    await rep.setValue('0.70');
    mockState.reputation = 0.5;
    await editor.vm.$nextTick();
    expect(rep.element.value).toBe('0.70');
    await rep.trigger('blur');
    expect(setTraderReputation).toHaveBeenCalledExactlyOnceWith('prapor', 0.7);
  });
  it('avoids a write for equivalent input, even when reputation synced during editing', async () => {
    mockState.reputation = 0.2;
    const editor = createEditor();
    const rep = editor.get<HTMLInputElement>('input[type="text"]');
    await rep.setValue('0,2');
    mockState.reputation = 0.5;
    await editor.vm.$nextTick();
    await rep.trigger('blur');
    expect(setTraderReputation).not.toHaveBeenCalled();
    expect(rep.element.value).toBe('0.50');
    await rep.setValue('0.5');
    await rep.trigger('blur');
    expect(setTraderReputation).not.toHaveBeenCalled();
    expect(rep.element.value).toBe('0.50');
  });
  it('retranslates the current update feedback when the locale changes', async () => {
    const editor = createEditor();
    const status = editor.get('[role="status"]');
    await editor.get('select').setValue('2');
    await editor.get('[data-manual]').trigger('click');
    expect(status.text()).toBe('page.dashboard.traders.standing_saved');
    mockState.locale = 'de';
    await editor.vm.$nextTick();
    expect(status.text()).toBe('de page.dashboard.traders.standing_saved');
    const rep = editor.get<HTMLInputElement>('input[type="text"]');
    await rep.setValue('0.50');
    await rep.trigger('blur');
    expect(status.text()).toBe('de page.dashboard.traders.standing_saved');
    mockState.locale = 'en';
    await editor.vm.$nextTick();
    expect(status.text()).toBe('page.dashboard.traders.standing_saved');
  });
});
