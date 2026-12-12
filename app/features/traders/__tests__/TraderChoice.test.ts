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
  automaticLoyalty: false,
  trackQuestReputation: true,
  locale: 'en',
});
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
mockNuxtImport('useI18n', () => () => ({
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
  usePreferencesStore: () => ({ getTaskSortMode: 'alphabetical', getTaskSortDirection: 'asc' }),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    playerLevel: () => 20,
    getTraderLevel: () => mockState.traderLevel,
    getTraderReputation: () => mockState.reputation,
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
        requiredCommerce: 750000,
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
    const steps = wrapper.findAll('button[data-tier]');
    expect(steps.map((step) => step.attributes('data-tier'))).toEqual(['1', '2', '3', '4']);
    expect(steps[1]!.attributes('aria-pressed')).toBe('true');
    await steps[3]!.trigger('click');
    expect(wrapper.text()).toContain('20 / 36');
    expect(wrapper.get('[data-rewards]').text()).toBe('4');
    expect(JSON.parse(wrapper.get('a[data-to]').attributes('data-to')!)).toEqual({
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
    expect(wrapper.find('a[data-to]').exists()).toBe(false);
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
      query: { trader: baseTrader.id },
    });
  });
  it('does not show standard loyalty requirements for Fence karma', () => {
    const editor = createEditor({ ...baseTrader, normalizedName: 'fence' });
    expect(editor.text()).toContain('scav_karma');
    expect(editor.text()).not.toContain('next_rep_requirement');
  });
  it('switches between a manual level and Auto without changing reputation', async () => {
    const editor = createEditor();
    const select = editor.get('select');
    expect(select.element.value).toBe('1');
    await select.setValue('auto');
    expect(setTraderLoyaltyAuto).toHaveBeenCalledWith('prapor');
    expect(select.get('option[value="auto"]').text()).toContain('loyalty_auto_level 3');
    await select.setValue('2');
    expect(setTraderLevel).toHaveBeenCalledWith('prapor', 2);
    expect(setTraderReputation).not.toHaveBeenCalled();
    expect(select.element.value).toBe('2');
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
