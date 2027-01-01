// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import {
  emptyTaskIdAliases,
  type TaskIdAliasMapping,
} from '@tarkovtracker/progress-contracts/taskIdAliases';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive, ref, type Ref } from 'vue';
import { ACTIVE_SEASON_NUMBER } from '@/utils/constants';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import type { GameEdition, HideoutStation, Task, Trader } from '@/types/tarkov';
const profileMetadataTasks = ref<Task[]>([]);
const profileMetadataTraders = ref<Trader[]>([]);
const profileMetadataEditions = ref<GameEdition[]>([]);
const profileTraderRewardsReady = ref(false);
const profileHideoutStations = ref<HideoutStation[]>();
const viewerRequiresTraderLevels = ref(true);
const admin = ref(false);
const streaming = ref(false);
const viewer = { loggedIn: false, id: null as string | null };
const fetchVisibilityRows = vi.fn();
const account = {
  billingSubscription: ref({ stripeSubscriptionId: '' }),
  hasHolidayBadge: ref(false),
  loadedUserId: ref<string | null>(null),
  isActiveSubscriber: ref(false),
  supporter: ref({ hasEverSupported: true, status: 'active', stripeSubscriptionId: '' }),
};
vi.mock('@/stores/useSystemStore', () => ({
  useSystemStore: () => ({
    get isAdmin() {
      return admin.value;
    },
  }),
}));
mockNuxtImport('useSupporter', () => () => account);
const profileTaskAliases = ref<TaskIdAliasMapping>();
const sharedProfileFetch = vi.fn();
const metadataMaxPlayerLevel = vi.fn(() => 79);
const { calculatePercentageCalls } = vi.hoisted(() => ({
  calculatePercentageCalls: [] as Array<[number, number]>,
}));
const profileMetadataError = ref<Error | null>(null);
const profileMetadataScopes = vi.fn();
const setAchievementMock = vi.fn();
const setStoryChapterCompleteMock = vi.fn();
const setStoryChapterUncompleteMock = vi.fn();
const setStoryObjectiveCompleteMock = vi.fn();
const setStoryObjectiveUncompleteMock = vi.fn();
const isStoryChapterCompleteMock = vi.fn(() => false);
const isStoryObjectiveCompleteMock = vi.fn(() => false);
let pvpOverrides: Record<string, unknown> = {};
let pveOverrides: Record<string, unknown> = {};
let seasonalOverrides: Record<string, unknown> = {};
const routeState = reactive({
  params: {} as Record<string, string | undefined>,
  query: {} as Record<string, string | undefined>,
  hash: '',
});
const pushProfileRoute = vi.fn(({ query }: Pick<typeof routeState, 'query' | 'hash'>) => {
  routeState.query = query;
  return Promise.resolve();
});
const storyChaptersMetadata = [
  {
    id: 'chapter-1',
    name: 'Chapter 1',
    normalizedName: 'prologue',
    wikiLink: '',
    order: 1,
    objectives: [
      { id: 'obj-1', order: 1, type: 'main' as const, description: 'Linear' },
      {
        id: 'obj-2',
        order: 2,
        type: 'main' as const,
        description: 'Route A',
        mutuallyExclusiveWith: ['obj-3'],
      },
      {
        id: 'obj-3',
        order: 3,
        type: 'main' as const,
        description: 'Route B',
        mutuallyExclusiveWith: ['obj-2'],
      },
    ],
  },
];
const createProgressData = (overrides: Record<string, unknown> = {}) => ({
  level: 1,
  pmcFaction: 'USEC',
  displayName: null,
  taskObjectives: {},
  taskCompletions: {},
  hideoutParts: {},
  hideoutModules: {},
  traders: {},
  skills: {},
  prestigeLevel: 0,
  progressEpoch: 0,
  skillOffsets: {},
  storyChapters: {},
  apiUpdateHistory: [],
  ...overrides,
});
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    isStoryChapterComplete: isStoryChapterCompleteMock,
    isStoryObjectiveComplete: isStoryObjectiveCompleteMock,
    setAchievement: setAchievementMock,
    setStoryChapterComplete: setStoryChapterCompleteMock,
    setStoryChapterUncomplete: setStoryChapterUncompleteMock,
    setStoryObjectiveComplete: setStoryObjectiveCompleteMock,
    setStoryObjectiveUncomplete: setStoryObjectiveUncompleteMock,
    getCurrentGameMode: () => 'pvp',
    getGameEdition: () => 1,
    getModeProgressData: (mode: 'pvp' | 'pve' | 'seasonal') =>
      createProgressData(
        mode === 'pvp' ? pvpOverrides : mode === 'pve' ? pveOverrides : seasonalOverrides
      ),
    getPvPProgressData: () => createProgressData(pvpOverrides),
    getPvEProgressData: () => createProgressData(pveOverrides),
    getDisplayName: () => 'User',
    getTarkovUid: () => null,
  }),
}));
vi.mock('@/features/profile/useAchievements', () => ({
  useAchievements: () => ({ achievements: ref([]), status: ref('success'), refresh: vi.fn() }),
}));
vi.mock('@/features/profile/useProfileTaskMetadata', () => ({
  useProfileTaskMetadata: (mode: Ref<string>, language: Ref<string>) => {
    profileMetadataScopes(mode, language);
    return {
      tasks: profileMetadataTasks,
      taskAliases: profileTaskAliases,
      duplicateObjectiveIds: ref(new Map()),
      chapters: ref(storyChaptersMetadata),
      editions: profileMetadataEditions,
      prestige: ref([]),
      traders: profileMetadataTraders,
      traderRewardsReady: profileTraderRewardsReady,
      hideoutStations: profileHideoutStations,
      neededItemHideoutModules: ref([]),
      error: profileMetadataError,
      loading: ref(false),
    };
  },
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({
    storyChapters: [],
    tasks: [],
    hideoutStations: [],
    loading: false,
    languageCode: 'en',
    editions: [],
    get maxPlayerLevel() {
      return metadataMaxPlayerLevel();
    },
  }),
}));
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => ({
    get getStreamerMode() {
      return streaming.value;
    },
    get getTasksRequireTraderLevels() {
      return viewerRequiresTraderLevels.value;
    },
  }),
}));
vi.mock('@/stores/useProgress', () => ({
  useProgressStore: () => ({
    getLevel: () => 1,
    tasksCompletions: {},
    tasksFailed: {},
  }),
}));
vi.mock('@/utils/editionHelpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/editionHelpers')>()),
  isTaskAvailableForEdition: () => true,
}));
vi.mock('@/utils/formatters', () => ({
  calculatePercentageNum: (completed: number, total: number) => {
    calculatePercentageCalls.push([completed, total]);
    return 0;
  },
  useLocaleNumberFormatter: () => (n: number) => String(n),
}));
vi.mock('@/utils/tarkovDevProfileSource', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/tarkovDevProfileSource')>()),
  buildTarkovDevProfileUrl: () => undefined,
}));
vi.mock('@/utils/taskTypeFilters', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/taskTypeFilters')>()),
  filterTasksByTypeSettings: (tasks: Task[]) => tasks,
}));
vi.mock('@tarkovtracker/progress-contracts/progressInvalidation', () => ({
  computeInvalidProgress: () => ({ invalidTasks: [], invalidObjectives: [] }),
}));
vi.mock('@/composables/useCopyToClipboard', () => ({
  useCopyToClipboard: () => ({ copyToClipboard: vi.fn() }),
}));
const translate = (key: string, fallbackOrParams?: string | Record<string, unknown>) => {
  if (typeof fallbackOrParams === 'string') {
    return fallbackOrParams;
  }
  return key;
};
mockNuxtImport('useRoute', () => () => routeState);
const replaceProfileRoute = vi.fn();
mockNuxtImport('useRouter', () => () => ({ push: pushProfileRoute, replace: replaceProfileRoute }));
mockNuxtImport('useI18n', () => () => ({
  t: translate,
  locale: { value: 'en' },
}));
mockNuxtImport('useSeoMeta', () => () => {});
mockNuxtImport('useNuxtApp', () => () => ({
  $supabase: {
    user: viewer,
    client: {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      },
      from: (table: string) => ({
        upsert: vi.fn(),
        select: () => ({
          eq: () =>
            table === 'season_modifier_picks'
              ? { abortSignal: async () => ({ data: [], error: null }) }
              : { in: fetchVisibilityRows },
        }),
      }),
    },
  },
}));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: translate,
    locale: { value: 'en' },
  }),
}));
const createWrapper = async (renderOverview = false) => {
  const { default: ProfileProgression } = await import('@/features/profile/ProfileProgression.vue');
  return mount(ProfileProgression, {
    global: {
      plugins: [createPinia()],
      stubs: {
        ProfileShareModal: {
          name: 'ProfileShareModal',
          props: ['canShareProfile', 'open', 'shareIsPrivate', 'shareUrl', 'cardPayload'],
          template: '<div data-testid="share-modal" />',
        },
        ProfileCustomizeDrawer: {
          name: 'ProfileCustomizeDrawer',
          props: ['open', 'modelValue', 'earnedAchievements', 'isPreviewTestAccount'],
          template: '<div data-testid="customize-drawer" />',
        },
        GenericCard: { template: '<div><slot name="content" /></div>' },
        ProfileOverviewTab: renderOverview
          ? false
          : {
              props: ['kappaProjection', 'days', 'recentCompletedTasks', 'traderStandings'],
              template:
                '<div data-testid="overview-tab" :data-state="kappaProjection.state" :data-recent="recentCompletedTasks" :data-last-day="days.at(-1).date" />',
            },
        ProfileTasksTab: {
          name: 'ProfileTasksTab',
          props: ['countedTasks', 'isTaskLocked', 'objectiveCompletions'],
          template:
            '<div data-testid="tasks-tab"><span v-for="task in countedTasks" :key="task.id" :data-task="task.id" :data-locked="String(isTaskLocked(task.id))" /></div>',
        },
        ProfileAchievementsTab: {
          name: 'ProfileAchievementsTab',
          props: ['readOnly', 'progress'],
          emits: ['change'],
          template: '<div />',
        },
        ProfileStorylineTab: {
          name: 'ProfileStorylineTab',
          props: ['readOnly', 'completedObjectiveIds', 'storyObjectiveCompletionState'],
          emits: ['toggle-chapter', 'toggle-objective'],
          template:
            '<div data-testid="storyline-tab" :data-read-only="String(readOnly)"><button data-testid="toggle-chapter" @click="$emit(\'toggle-chapter\', \'chapter-1\')" /></div>',
        },
        UTabs: {
          name: 'ProfileTabs',
          props: ['items', 'modelValue'],
          emits: ['update:model-value'],
          template:
            '<div data-testid="tabs"><button v-for="item in items" :key="item.value" :data-testid="\'select-\' + item.value + \'-tab\'" @click="$emit(\'update:model-value\', item.value)" /></div>',
        },
        UAlert: true,
        AppTooltip: {
          name: 'AppTooltip',
          props: ['text', 'open'],
          template: '<span><slot /><span v-if="open" role="tooltip">{{ text }}</span></span>',
        },
        UBadge: { template: '<span><slot /></span>' },
        UButton: { name: 'UButton', props: ['to'], template: '<button><slot /></button>' },
        UTooltip: { template: '<span><slot /></span>' },
        UIcon: true,
        NuxtLink: { template: '<a><slot /></a>' },
      },
    },
  });
};
const expectNoStoryStoreWrites = () => {
  expect(setStoryChapterCompleteMock).not.toHaveBeenCalled();
  expect(setStoryChapterUncompleteMock).not.toHaveBeenCalled();
  expect(setStoryObjectiveCompleteMock).not.toHaveBeenCalled();
  expect(setStoryObjectiveUncompleteMock).not.toHaveBeenCalled();
};
describe('ProfileProgression storyline chapter toggle', () => {
  it('updates the rolling week on edits, midnight and resume', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date(2026, 11, 19, 10));
    const completion = (day: number, hour: number, minute = 0) => ({
      complete: true,
      timestamp: new Date(2026, 11, day, hour, minute).getTime(),
    });
    const tasks = reactive({
      morning: completion(12, 10, 30),
      evening: completion(12, 23, 59),
      tomorrow: completion(13, 8),
      boundary: completion(12, 12, 1),
    });
    profileMetadataTasks.value = Object.keys(tasks).map((id) => ({ id, name: id }));
    pvpOverrides = { taskCompletions: tasks };
    const wrapper = await createWrapper();
    const recent = () =>
      Number(wrapper.get('[data-testid="overview-tab"]').attributes('data-recent'));
    try {
      expect(recent()).toBe(4);
      vi.setSystemTime(new Date(2026, 11, 19, 12));
      // A timestamp correction invalidates progress. Exactly seven days still counts.
      tasks.boundary = completion(12, 12);
      await flushPromises();
      expect(recent()).toBe(3);
      window.dispatchEvent(new Event('focus'));
      await flushPromises();
      await vi.advanceTimersByTimeAsync(12 * 60 * 60 * 1000);
      expect(recent()).toBe(1);
      vi.setSystemTime(new Date(2026, 11, 20, 10));
      window.dispatchEvent(new Event('pageshow'));
      await flushPromises();
      expect(recent()).toBe(0);
    } finally {
      wrapper.unmount();
      vi.useRealTimers();
    }
  });
  it('rolls the activity chart forward at local midnight and after sleep', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date(2026, 11, 19, 23, 59, 59));
    const wrapper = await createWrapper();
    const lastDay = () =>
      Number(wrapper.get('[data-testid="overview-tab"]').attributes('data-last-day'));
    try {
      expect(lastDay()).toBe(new Date(2026, 11, 19).getTime());
      await vi.advanceTimersByTimeAsync(1000);
      expect(lastDay()).toBe(new Date(2026, 11, 20).getTime());
      vi.setSystemTime(new Date(2026, 11, 22, 10));
      window.dispatchEvent(new Event('pageshow'));
      await flushPromises();
      expect(lastDay()).toBe(new Date(2026, 11, 22).getTime());
    } finally {
      wrapper.unmount();
      vi.useRealTimers();
    }
  });
  it('labels the two profile icons without repeating the labels as text', async () => {
    const wrapper = await createWrapper();
    const icons = wrapper.findAll('section span[role="img"][tabindex="0"]');
    expect(icons).toHaveLength(2);
    const name = wrapper.get('h1').element;
    const nameGroup = name.parentElement;
    expect(nameGroup?.contains(icons[0]!.element)).toBe(false);
    expect(nameGroup?.contains(icons[1]!.element)).toBe(true);
    expect(icons[1]!.element.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
    expect(icons.map((icon) => icon.text())).toEqual(['', '']);
    expect(icons[0]?.classes()).toContain('inset-2');
    expect(icons[0]?.get('img').attributes()).toMatchObject({
      src: '/img/game-modes/pvp.png',
      width: '64',
    });
    expect(icons[1]?.attributes('aria-label')).toBe('USEC');
    wrapper.unmount();
  });
  it.each(['pvp', 'pve', 'seasonal'] as const)('centers the %s mode emblem', async (mode) => {
    const { default: ProfileHeroAvatar } = await import('@/features/profile/ProfileHeroAvatar.vue');
    const avatar = mount(ProfileHeroAvatar, {
      props: {
        level: 15,
        levelPercentage: 20,
        mode,
        modeLabel: mode,
        strokeClass: 'stroke-primary-400',
      },
      global: { stubs: { UTooltip: { template: '<span><slot /></span>' } } },
    });
    const emblem = avatar.get('[role="img"]');
    expect(emblem.attributes('aria-label')).toBe(mode);
    expect(emblem.classes()).toContain('inset-2');
    expect(emblem.get('img').attributes('src')).toBe(
      mode === 'seasonal'
        ? `/img/game-modes/seasonal.png?v=${ACTIVE_SEASON_NUMBER}`
        : `/img/game-modes/${mode}.png`
    );
    avatar.unmount();
  });
  it('keeps a selected trophy and custom bio without replacing the mode emblem', async () => {
    const { default: ProfileHeroCard } = await import('@/features/profile/ProfileHeroCard.vue');
    const wrapper = await createWrapper();
    const props = wrapper.getComponent(ProfileHeroCard).props();
    const card = mount(ProfileHeroCard, {
      props: {
        ...props,
        editionLabel: 'Standard',
        customization: {
          ...props.customization,
          avatarMode: 'achievement',
          avatarAchievementId: 'achievement',
          bio: 'Custom operator bio',
        },
        achievements: [
          {
            id: 'achievement',
            name: 'Earned trophy',
            description: '',
            rarity: 'rare',
            imageLink: '/trophy.png',
          },
        ],
      },
      global: {
        stubs: {
          ProfileHeroControls: true,
          UBadge: { template: '<span><slot /></span>' },
          UTooltip: { template: '<span><slot /></span>' },
        },
      },
    });
    const nameRow = card.get('[data-testid="profile-identity"]').element;
    expect(nameRow?.querySelector('[aria-label="Earned trophy"] img')?.getAttribute('src')).toBe(
      '/trophy.png'
    );
    expect(nameRow?.querySelector('[aria-label="USEC"]')).not.toBeNull();
    expect(nameRow?.querySelector('img[src^="/img/game-modes/"]')).toBeNull();
    expect(card.find('img[src="/img/game-modes/pvp.png"]').exists()).toBe(true);
    expect(card.text()).toContain('Custom operator bio');
    expect(card.text()).toContain('Game Edition: Standard');
    card.unmount();
    wrapper.unmount();
  });
  it('uses the overview cards for navigation and keeps detail tabs free of duplicate counts', async () => {
    routeState.query = { mode: 'pve' };
    routeState.hash = '#details';
    const wrapper = await createWrapper(true);
    const tabs = wrapper.get('[data-testid="tabs"]');
    const tabStrip = tabs.element.parentElement;
    expect(tabStrip).not.toBeNull();
    const tasksCard = () =>
      wrapper.getComponent({ name: 'ProfileProgressStrip' }).findAll('button')[0]!;
    expect(tabStrip?.style.display).toBe('none');
    expect(tasksCard().text()).toContain('Tasks');
    await tasksCard().trigger('click');
    expect(pushProfileRoute).toHaveBeenLastCalledWith({
      query: { mode: 'pve', tab: 'tasks' },
      hash: '#details',
    });
    expect(wrapper.find('[data-testid="tasks-tab"]').exists()).toBe(true);
    expect(tabStrip?.style.display).not.toBe('none');
    expect(wrapper.getComponent({ name: 'ProfileTabs' }).props('items')).toHaveLength(4);
    for (const item of wrapper.getComponent({ name: 'ProfileTabs' }).props('items')) {
      expect(item).not.toHaveProperty('badge');
    }
    const back = wrapper.findAll('button').find((button) => {
      return button.text() === 'page.profile.back_to_overview';
    });
    expect(back).toBeDefined();
    await back!.trigger('click');
    expect(pushProfileRoute).toHaveBeenLastCalledWith({
      query: { mode: 'pve', tab: undefined },
      hash: '#details',
    });
    expect(tabStrip?.style.display).toBe('none');
    expect(tasksCard().exists()).toBe(true);
    wrapper.unmount();
  });
  it('keeps all 84 activity days and labels the UTC date range', async () => {
    const wrapper = await createWrapper(true);
    const heatmap = wrapper.get('[role="img"][aria-label="page.profile.heatmap_title"]');
    const days = heatmap.findAll('span[title]');
    const range = heatmap.element.parentElement?.querySelectorAll('time');
    expect(days).toHaveLength(84);
    expect(range).toHaveLength(2);
    expect(days[0]?.attributes('title')).toContain(range?.[0]?.getAttribute('datetime'));
    expect(days.at(-1)?.attributes('title')).toContain(range?.[1]?.getAttribute('datetime'));
    wrapper.unmount();
  });
  it('takes the level cap from game metadata instead of a hardcoded level', async () => {
    metadataMaxPlayerLevel.mockClear().mockReturnValue(80);
    calculatePercentageCalls.length = 0;
    routeState.params = { handle: 'rat_one', mode: 'pvp' };
    sharedProfileFetch.mockResolvedValueOnce({
      data: createProgressData({ level: 40 }),
      mode: 'pvp',
      visibility: 'public',
      publicModes: ['pvp'],
    });
    const wrapper = await createWrapper();
    await flushPromises();
    // The cap passed to the percentage helper must be the metadata value, not a constant.
    expect(calculatePercentageCalls).toContainEqual([40, 80]);
    wrapper.unmount();
    metadataMaxPlayerLevel.mockReturnValue(79);
  });
  it('allows only public mode switches on a visitor profile', async () => {
    routeState.params = { handle: 'rat_one', mode: 'pvp' };
    sharedProfileFetch.mockResolvedValueOnce({
      data: createProgressData(),
      mode: 'pvp',
      visibility: 'public',
      publicModes: ['pvp', 'pve'],
    });
    const wrapper = await createWrapper();
    await flushPromises();
    expect(wrapper.get('button[data-profile-mode="pve"]').attributes('disabled')).toBeUndefined();
    expect(
      wrapper.get('button[data-profile-mode="seasonal"]').attributes('disabled')
    ).toBeDefined();
    wrapper.unmount();
  });
  it('shows in-game modifiers only on the Seasonal profile, a visitor seeing only shared ones', async () => {
    const { default: ProfileTabPanel } = await import('@/features/profile/ProfileTabPanel.vue');
    const own = 'a'.repeat(24);
    const shared = 'b'.repeat(24);
    localStorage.setItem(
      STORAGE_KEYS.guestSeasonPicks,
      JSON.stringify([{ season: 1, modifier_ids: [own] }])
    );
    const modifiersFor = async () => {
      const wrapper = await createWrapper();
      await flushPromises();
      const { seasonPicks, canImportPicks } = wrapper.getComponent(ProfileTabPanel).props();
      wrapper.unmount();
      return { seasonPicks, canImportPicks };
    };
    try {
      expect(await modifiersFor()).toEqual({ seasonPicks: {}, canImportPicks: false });
      routeState.query = { mode: 'seasonal' };
      expect(await modifiersFor()).toEqual({ seasonPicks: { 1: [own] }, canImportPicks: true });
      routeState.params = { handle: 'rat_one', mode: 'seasonal' };
      sharedProfileFetch.mockResolvedValueOnce({
        data: createProgressData(),
        mode: 'seasonal',
        visibility: 'public',
        seasonPicks: { 2: [shared] },
      });
      expect(await modifiersFor()).toEqual({ seasonPicks: { 2: [shared] }, canImportPicks: false });
    } finally {
      localStorage.removeItem(STORAGE_KEYS.guestSeasonPicks);
    }
  });
  it('lets a visitor return to the previous public mode after a failed switch', async () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    routeState.params = { userId, mode: 'pvp' };
    const progress = {
      data: createProgressData(),
      mode: 'pvp',
      visibility: 'public',
      publicModes: ['pvp', 'pve'],
    };
    sharedProfileFetch
      .mockResolvedValueOnce(progress)
      .mockRejectedValueOnce({ statusCode: 404 })
      .mockResolvedValueOnce(progress);
    const wrapper = await createWrapper();
    await flushPromises();
    await wrapper.get('button[data-profile-mode="pve"]').trigger('click');
    await flushPromises();
    const pvpButton = wrapper.get('button[data-profile-mode="pvp"]');
    expect(pvpButton.attributes('disabled')).toBeUndefined();
    await pvpButton.trigger('click');
    await flushPromises();
    expect(sharedProfileFetch.mock.calls.map(([url]) => url)).toEqual([
      `/api/profile/${userId}/pvp`,
      `/api/profile/${userId}/pve`,
      `/api/profile/${userId}/pvp`,
    ]);
    wrapper.unmount();
  });
  it('ignores shared profile responses that a newer mode switch replaced', async () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    routeState.params = { userId, mode: 'pvp' };
    const publicModes = ['pvp', 'pve'];
    let rejectStale: (reason: unknown) => void = () => {};
    let resolveLatest: (value: unknown) => void = () => {};
    sharedProfileFetch
      .mockResolvedValueOnce({ data: createProgressData(), mode: 'pvp', publicModes })
      .mockReturnValueOnce(new Promise((_, reject) => (rejectStale = reject)))
      .mockReturnValueOnce(new Promise((resolve) => (resolveLatest = resolve)));
    const wrapper = await createWrapper();
    await flushPromises();
    await wrapper.get('button[data-profile-mode="pve"]').trigger('click');
    await flushPromises();
    await wrapper.get('button[data-profile-mode="pvp"]').trigger('click');
    await flushPromises();
    resolveLatest({
      data: createProgressData({ displayName: 'Latest' }),
      mode: 'pvp',
      publicModes,
    });
    await flushPromises();
    rejectStale({ statusCode: 503 });
    await flushPromises();
    expect(sharedProfileFetch.mock.calls.map(([url]) => url)).toEqual([
      `/api/profile/${userId}/pvp`,
      `/api/profile/${userId}/pve`,
      `/api/profile/${userId}/pvp`,
    ]);
    expect(wrapper.text()).toContain('Latest');
    expect(wrapper.find('[data-testid="tabs"]').exists()).toBe(true);
    wrapper.unmount();
  });
  it('renders a published appearance and its chosen link for signed-out visitors', async () => {
    routeState.params = { handle: 'rat_one', mode: 'pvp' };
    vi.stubGlobal('$fetch', sharedProfileFetch);
    sharedProfileFetch.mockResolvedValueOnce({
      data: createProgressData(),
      visibility: 'public',
      appearance: { accent: 'labs', bio: 'Published operator bio', tags: ['sherpa'] },
      tarkovDevProfileUrl: 'https://tarkov.dev/players/regular/1234',
    });
    const wrapper = await createWrapper();
    await flushPromises();
    expect(wrapper.text()).toContain('Published operator bio');
    expect(wrapper.text()).toContain('page.profile.tag_sherpa');
    expect(wrapper.findComponent({ name: 'ProfileCustomizeDrawer' }).exists()).toBe(false);
    wrapper.unmount();
  });
  it('renders no tab panel while a shared profile cannot be shown', async () => {
    routeState.params = { userId: '11111111-1111-4111-8111-111111111111', mode: 'pvp' };
    sharedProfileFetch.mockRejectedValueOnce({ statusCode: 404 });
    const wrapper = await createWrapper();
    await flushPromises();
    expect(wrapper.find('[data-testid="tabs"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="overview-tab"]').exists()).toBe(false);
    expect(wrapper.findComponent({ name: 'ProfileAchievementsTab' }).exists()).toBe(false);
    wrapper.unmount();
  });
  it('renders deep links and follows browser history without writing back to the router', async () => {
    routeState.query = { tab: 'achievements' };
    const wrapper = await createWrapper();
    await flushPromises();
    expect(wrapper.findComponent({ name: 'ProfileAchievementsTab' }).exists()).toBe(true);
    routeState.query = { tab: 'tasks' };
    await flushPromises();
    expect(wrapper.find('[data-testid="tasks-tab"]').exists()).toBe(true);
    routeState.query = { tab: 'invalid' };
    await flushPromises();
    expect(wrapper.find('[data-testid="overview-tab"]').exists()).toBe(true);
    expect(pushProfileRoute).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('restores the active mode when browser Back removes an explicit personal mode', async () => {
    const wrapper = await createWrapper();
    routeState.query = { tab: 'tasks' };
    await flushPromises();
    await wrapper.get('button[data-profile-mode="pve"]').trigger('click');
    expect(replaceProfileRoute).toHaveBeenCalledExactlyOnceWith({
      query: { tab: 'tasks', mode: 'pve' },
    });
    routeState.query = { tab: 'tasks', mode: 'pve' };
    await flushPromises();
    expect(wrapper.get('button[data-profile-mode="pve"]').attributes('aria-pressed')).toBe('true');
    routeState.query = {};
    await flushPromises();
    expect(wrapper.find('[data-testid="overview-tab"]').exists()).toBe(true);
    expect(wrapper.get('button[data-profile-mode="pvp"]').attributes('aria-pressed')).toBe('true');
    expect(replaceProfileRoute).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
  it.each(['active', 'inactive', 'shared'] as const)(
    'shows the personal Collector graph link only in the active mode (%s)',
    async (view) => {
      if (view === 'inactive') routeState.query = { mode: 'pve' };
      if (view === 'shared') {
        routeState.params = { userId: '11111111-1111-4111-8111-111111111111', mode: 'pvp' };
        sharedProfileFetch.mockResolvedValueOnce({ data: createProgressData(), mode: 'pvp' });
      }
      const wrapper = await createWrapper(true);
      await flushPromises();
      expect(wrapper.findComponent({ name: 'ProfileEndgameCard' }).exists()).toBe(true);
      const link = wrapper
        .findAllComponents({ name: 'UButton' })
        .find((button) => button.text() === 'page.profile.view_collector_requirements');
      if (view === 'active') {
        expect(link?.props('to')).toEqual({ path: '/tasks/graph', query: { goal: 'kappa' } });
      } else {
        expect(link).toBeUndefined();
      }
      wrapper.unmount();
    }
  );
  it('lets a visitor try another mode when their initial private link returns a 404', async () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    routeState.params = { userId, mode: 'pve' };
    sharedProfileFetch.mockRejectedValueOnce({ statusCode: 404 }).mockResolvedValueOnce({
      data: createProgressData(),
      mode: 'pvp',
      visibility: 'public',
      publicModes: ['pvp'],
    });
    const wrapper = await createWrapper();
    await flushPromises();
    await wrapper.get('button[data-profile-mode="pvp"]').trigger('click');
    await flushPromises();
    expect(sharedProfileFetch.mock.calls.map(([url]) => url)).toEqual([
      `/api/profile/${userId}/pve`,
      `/api/profile/${userId}/pvp`,
    ]);
    expect(wrapper.get('button[data-profile-mode="pve"]').attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });
  it('retries a failed UUID profile when the visitor reselects the current mode', async () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    routeState.params = { userId, mode: 'pvp' };
    sharedProfileFetch.mockRejectedValueOnce({ statusCode: 503 }).mockResolvedValueOnce({
      data: createProgressData(),
      mode: 'pvp',
      visibility: 'public',
      publicModes: ['pvp'],
    });
    const wrapper = await createWrapper();
    await flushPromises();
    await wrapper.get('button[data-profile-mode="pvp"]').trigger('click');
    await flushPromises();
    expect(sharedProfileFetch.mock.calls.map(([url]) => url)).toEqual([
      `/api/profile/${userId}/pvp`,
      `/api/profile/${userId}/pvp`,
    ]);
    wrapper.unmount();
  });
  it.each(['pvp', 'pve', 'seasonal'])(
    'uses the sidebar artwork for the %s profile',
    async (mode) => {
      routeState.params = { handle: 'rat_one', mode };
      vi.stubGlobal('$fetch', sharedProfileFetch);
      sharedProfileFetch.mockResolvedValueOnce({
        data: createProgressData(),
        mode,
        visibility: 'public',
      });
      const wrapper = await createWrapper();
      await flushPromises();
      expect(
        wrapper
          .get('section span[role="img"][tabindex="0"] img[src*="/game-modes/"]')
          .attributes('src')
      ).toBe(
        mode === 'seasonal'
          ? `/img/game-modes/seasonal.png?v=${ACTIVE_SEASON_NUMBER}`
          : `/img/game-modes/${mode}.png`
      );
      wrapper.unmount();
    }
  );
  it('previews admin access privately and keeps earned Christmas badges', async () => {
    viewer.loggedIn = true;
    viewer.id = 'admin';
    account.loadedUserId.value = viewer.id;
    account.isActiveSubscriber.value = true;
    const wrapper = await createWrapper();
    const visible = async () => {
      await flushPromises();
      return wrapper.find('img[src="/img/christmas-2026.webp"]').exists();
    };
    expect(await visible()).toBe(false);
    admin.value = true;
    expect(await visible()).toBe(true);
    const title = 'Christmas 2026 Supporter';
    const badge = wrapper.get(`button[aria-label="${title}"]`);
    expect(wrapper.text()).not.toContain(title);
    const tooltip = wrapper.getComponent({ name: 'AppTooltip' });
    tooltip.vm.$emit('update:open', true);
    await flushPromises();
    expect(wrapper.get('[role="tooltip"]').text()).toBe(title);
    tooltip.vm.$emit('update:open', false);
    await flushPromises();
    expect(wrapper.text()).not.toContain(title);
    await badge.trigger('click');
    expect(wrapper.get('[role="tooltip"]').text()).toBe(title);
    await badge.trigger('click');
    expect(wrapper.text()).not.toContain(title);
    // A longer pass can mask the real subscription in the effective supporter state.
    account.billingSubscription.value.stripeSubscriptionId = 'sub_real';
    expect(await visible()).toBe(false);
    account.billingSubscription.value.stripeSubscriptionId = '';
    streaming.value = true;
    expect(await visible()).toBe(false);
    streaming.value = false;
    account.isActiveSubscriber.value = false;
    expect(await visible()).toBe(false);
    account.hasHolidayBadge.value = true;
    expect(await visible()).toBe(true);
    wrapper.unmount();
  });
  it('shows the supplied Founder award with its own label on a shared profile', async () => {
    routeState.params = { handle: 'rat_one', mode: 'pve' };
    vi.stubGlobal('$fetch', sharedProfileFetch);
    sharedProfileFetch.mockResolvedValueOnce({
      data: createProgressData({ displayName: 'Rat-One' }),
      mode: 'pve',
      supporterBadge: 'supporter',
      founderChristmas2026: true,
      visibility: 'public',
    });
    const wrapper = await createWrapper();
    await flushPromises();
    const founder = wrapper.get('button[aria-label="Christmas 2026 · Founder"]');
    expect(founder.find('img[src="/img/christmas-2026.webp"]').exists()).toBe(true);
    expect(wrapper.find('button[aria-label="Christmas 2026 Supporter"]').exists()).toBe(false);
    wrapper.unmount();
  });
  it.each(['supporter', 'active_subscriber', undefined])(
    'renders only the supplied shared profile badge (%s)',
    async (supporterBadge) => {
      admin.value = true;
      viewer.loggedIn = true;
      viewer.id = 'admin';
      account.loadedUserId.value = viewer.id;
      account.isActiveSubscriber.value = true;
      routeState.params = { handle: 'rat_one', mode: 'pve' };
      vi.stubGlobal('$fetch', sharedProfileFetch);
      sharedProfileFetch.mockResolvedValueOnce({
        data: createProgressData({ displayName: 'Rat-One' }),
        mode: 'pve',
        supporterBadge,
        visibility: 'public',
      });
      const wrapper = await createWrapper();
      await flushPromises();
      expect(wrapper.find('img[src="/img/christmas-2026.webp"]').exists()).toBe(false);
      expect(wrapper.text()).not.toContain('Supporter');
      expect(wrapper.text()).not.toContain('Active Subscriber');
      const subscriber = supporterBadge === 'active_subscriber';
      const label = subscriber ? 'Active Subscriber' : 'Supporter';
      const icon = wrapper.find(`button[aria-label="${label}"]`);
      expect(icon.exists()).toBe(Boolean(supporterBadge));
      if (supporterBadge) {
        const name = subscriber ? 'i-lucide-crown' : 'i-lucide-heart-handshake';
        expect(icon.find(`[name="${name}"]`).exists()).toBe(true);
        await icon.trigger('click');
        expect(wrapper.get('[role="tooltip"]').text()).toBe(label);
        await icon.trigger('click');
        expect(wrapper.text()).not.toContain(label);
      }
      wrapper.unmount();
    }
  );
  it.each([false, true])(
    'honors owner UUID visibility (%s) when sharing',
    async (profilePublic) => {
      routeState.params = { userId: '11111111-1111-4111-8111-111111111111', mode: 'pve' };
      vi.stubGlobal('$fetch', sharedProfileFetch);
      sharedProfileFetch.mockResolvedValueOnce({
        data: createProgressData({ displayName: 'Rat-One' }),
        mode: 'pve',
        profilePublic,
        visibility: 'owner',
      });
      const wrapper = await createWrapper();
      await flushPromises();
      expect(wrapper.text()).toContain('Rat-One');
      expect(wrapper.findComponent({ name: 'ProfileShareModal' }).props('canShareProfile')).toBe(
        profilePublic
      );
      expect(wrapper.get('[data-testid="profile-access"]').text()).toBe(
        profilePublic ? 'Public' : 'Private'
      );
      expect(wrapper.text()).not.toContain('Shared View');
      expect(wrapper.text()).not.toContain('page.profile.customize_button');
      wrapper.unmount();
    }
  );
  it('labels the confirmed visibility for the profile owner and keeps editing available', async () => {
    viewer.loggedIn = true;
    viewer.id = '11111111-1111-4111-8111-111111111111';
    routeState.query = { mode: 'pve' };
    fetchVisibilityRows.mockResolvedValueOnce({
      data: [{ game_mode: 'pve', season_number: 0, profile_public: true }],
      error: null,
    });
    const wrapper = await createWrapper();
    await flushPromises();
    expect(wrapper.get('[data-testid="profile-access"]').text()).toBe('Public');
    expect(wrapper.text()).toContain('page.profile.customize_button');
    expect(wrapper.text()).toContain('Copy profile link');
    await wrapper.get('[data-profile-mode="pvp"]').trigger('click');
    expect(wrapper.get('[data-testid="profile-access"]').text()).toBe('Private');
    expect(wrapper.text()).toContain('Account Settings');
    expect(wrapper.text()).not.toContain('Copy profile link');
    wrapper.unmount();
  });
  it('labels a visitor view Public and does not offer customization', async () => {
    routeState.params = { handle: 'rat_one', mode: 'pve' };
    sharedProfileFetch.mockResolvedValueOnce({
      data: createProgressData({ displayName: 'Rat-One' }),
      mode: 'pve',
      visibility: 'public',
    });
    const wrapper = await createWrapper();
    await flushPromises();
    expect(wrapper.get('[data-testid="profile-access"]').text()).toBe('Public');
    expect(wrapper.text()).toContain('Copy profile link');
    expect(wrapper.text()).not.toContain('page.profile.customize_button');
    wrapper.unmount();
  });
  it('does not guess access for a profile that failed to load', async () => {
    routeState.params = { handle: 'rat_one', mode: 'pve' };
    sharedProfileFetch.mockRejectedValueOnce({ statusCode: 404 });
    const wrapper = await createWrapper();
    await flushPromises();
    expect(wrapper.find('[data-testid="profile-access"]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('Copy profile link');
    wrapper.unmount();
  });
  it('retries an explicit handle mode after a temporary failure', async () => {
    routeState.params = { handle: 'rat_one', mode: 'pve' };
    vi.stubGlobal('$fetch', sharedProfileFetch);
    sharedProfileFetch
      .mockRejectedValueOnce({ statusCode: 503 })
      .mockResolvedValueOnce({ data: createProgressData({ displayName: 'Rat-One' }), mode: 'pve' });
    const wrapper = await createWrapper();
    await flushPromises();
    expect(sharedProfileFetch).toHaveBeenCalledTimes(1);
    await wrapper.get('button[aria-pressed="true"]').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('Rat-One');
    expect(sharedProfileFetch).toHaveBeenNthCalledWith(2, '/api/profile/@rat_one/pve', {
      headers: { 'x-tarkovtracker-profile-modes': '1' },
    });
    wrapper.unmount();
  });
  it.each([false, true])(
    'uses isolated shared-profile objective completion=%s for trader gates',
    async (complete) => {
      const original = storyChaptersMetadata[0]!.objectives[0]!;
      storyChaptersMetadata[0]!.objectives[0] = {
        ...original,
        ...{ unlocks: [{ type: 'trader', id: 'prapor', name: 'Prapor' }] },
      };
      routeState.params = { userId: '11111111-1111-4111-8111-111111111111', mode: 'pve' };
      pvpOverrides = {
        storyChapters: { 'chapter-1': { objectives: { 'obj-1': { complete: !complete } } } },
      };
      profileMetadataTasks.value = [
        { id: 'prapor-task', trader: { id: 'prapor', name: 'Prapor' } },
      ];
      sharedProfileFetch.mockResolvedValue({
        data: createProgressData({
          storyChapters: { 'chapter-1': { objectives: { 'obj-1': { complete } } } },
        }),
        gameEdition: 1,
      });
      try {
        const wrapper = await createWrapper();
        await vi.waitFor(() => expect(wrapper.find('[data-testid="tabs"]').exists()).toBe(true));
        await wrapper.get('[data-testid="select-tasks-tab"]').trigger('click');
        await vi.waitFor(() =>
          expect(wrapper.get('[data-task="prapor-task"]').attributes('data-locked')).toBe(
            String(!complete)
          )
        );
        expectNoStoryStoreWrites();
        wrapper.unmount();
      } finally {
        storyChaptersMetadata[0]!.objectives[0] = original;
      }
    }
  );
  it.each(['pvp', 'pve', 'seasonal'])(
    'uses the viewed %s catalog for shared automatic completion, never viewer marks',
    async (mode) => {
      const original = storyChaptersMetadata[0]!.objectives[0]!;
      storyChaptersMetadata[0]!.objectives[0] = {
        ...original,
        ...{ completionPolicy: 'tutorial' },
      };
      routeState.params = { userId: '11111111-1111-4111-8111-111111111111', mode };
      pvpOverrides = {
        storyChapters: { 'chapter-1': { objectives: { 'obj-2': { complete: true } } } },
      };
      try {
        const wrapper = await createWrapper();
        await vi.waitFor(() => expect(wrapper.find('[data-testid="tabs"]').exists()).toBe(true));
        await wrapper.get('[data-testid="select-storyline-tab"]').trigger('click');
        const tab = wrapper.findComponent({ name: 'ProfileStorylineTab' });
        expect(tab.props('storyObjectiveCompletionState')['chapter-1']).toEqual({
          'obj-1': true,
          'obj-2': false,
          'obj-3': false,
        });
        expect(tab.props('readOnly')).toBe(true);
        expect(profileMetadataScopes.mock.calls.at(-1)![0].value).toBe(mode);
        expectNoStoryStoreWrites();
        wrapper.unmount();
      } finally {
        storyChaptersMetadata[0]!.objectives[0] = original;
      }
    }
  );
  afterEach(() => {
    vi.restoreAllMocks();
  });
  beforeEach(() => {
    viewer.loggedIn = false;
    viewer.id = null;
    admin.value = false;
    streaming.value = false;
    account.loadedUserId.value = null;
    account.billingSubscription.value.stripeSubscriptionId = '';
    account.isActiveSubscriber.value = false;
    account.hasHolidayBadge.value = false;
    vi.clearAllMocks();
    fetchVisibilityRows.mockReset();
    fetchVisibilityRows.mockResolvedValue({ data: [], error: null });
    setActivePinia(createPinia());
    profileMetadataTasks.value = [];
    profileMetadataTraders.value = [];
    profileMetadataEditions.value = [];
    profileTraderRewardsReady.value = false;
    seasonalOverrides = {};
    profileHideoutStations.value = [];
    viewerRequiresTraderLevels.value = true;
    profileMetadataError.value = null;
    profileTaskAliases.value = undefined;
    pvpOverrides = {};
    pveOverrides = {};
    routeState.params = {};
    routeState.query = {};
    routeState.hash = '';
    isStoryChapterCompleteMock.mockReturnValue(false);
    isStoryObjectiveCompleteMock.mockReturnValue(false);
    vi.stubGlobal('$fetch', sharedProfileFetch);
    sharedProfileFetch.mockResolvedValue({
      data: createProgressData(),
      gameEdition: 1,
    });
  });
  it.each(['pvp', 'pve', 'seasonal'] as const)(
    'shows effective standing in own and shared %s profiles and gates own tasks',
    async (mode) => {
      const trader = {
        id: 'prapor',
        name: 'Prapor',
        normalizedName: 'prapor',
        levels: [
          {
            id: 'll1',
            level: 1,
            requiredPlayerLevel: 1,
            requiredCommerce: 0,
            requiredReputation: 0,
          },
          {
            id: 'll2',
            level: 2,
            requiredPlayerLevel: 10,
            requiredCommerce: 0,
            requiredReputation: 0.3,
          },
        ],
      } as Trader;
      profileMetadataTraders.value = [trader];
      profileMetadataEditions.value = [
        {
          id: 'standard',
          title: 'Standard',
          value: 1,
          defaultStashLevel: 1,
          defaultCultistCircleLevel: 0,
          traderRepBonus: { prapor: 0.1 },
        },
      ];
      profileTraderRewardsReady.value = true;
      profileMetadataTasks.value = [
        {
          id: 'reward',
          name: 'Reward',
          finishRewards: { traderStanding: [{ trader, standing: 0.25 }] },
        },
        { id: 'gated', name: 'Gated', traderLevelRequirements: [{ id: 'gate', trader, level: 2 }] },
      ] as Task[];
      const progress = { level: 15, taskCompletions: { reward: { complete: true } }, traders: {} };
      if (mode === 'pvp') pvpOverrides = progress;
      else if (mode === 'pve') pveOverrides = progress;
      else seasonalOverrides = progress;
      routeState.query = { mode };
      const { default: ProfileTabPanel } = await import('@/features/profile/ProfileTabPanel.vue');
      const own = await createWrapper();
      await flushPromises();
      expect(own.getComponent(ProfileTabPanel).props('traderStandings')).toEqual([
        expect.objectContaining({ id: 'prapor', level: 2, reputation: 0.35 }),
      ]);
      await own.get('[data-testid="select-tasks-tab"]').trigger('click');
      expect(own.get('[data-task="gated"]').attributes('data-locked')).toBe('false');
      profileTraderRewardsReady.value = false;
      await flushPromises();
      expect(own.get('[data-task="gated"]').attributes('data-locked')).toBe('true');
      profileTraderRewardsReady.value = true;
      own.unmount();
      routeState.params = { userId: '11111111-1111-4111-8111-111111111111', mode };
      // The viewer's standing must not leak into another person's profile.
      pvpOverrides = { level: 1, traders: { prapor: { level: 1, reputation: 0 } } };
      sharedProfileFetch.mockResolvedValue({
        data: createProgressData(progress),
        gameEdition: 1,
        mode,
      });
      const shared = await createWrapper();
      await vi.waitFor(() =>
        expect(shared.getComponent(ProfileTabPanel).props('traderStandings')).toEqual([
          expect.objectContaining({ id: 'prapor', level: 2, reputation: 0.35 }),
        ])
      );
      profileTraderRewardsReady.value = false;
      await flushPromises();
      expect(shared.getComponent(ProfileTabPanel).props('traderStandings')).toEqual([
        expect.objectContaining({ id: 'prapor', level: 1, reputation: 0 }),
      ]);
      shared.unmount();
    }
  );
  it.each(['active', 'inactive', 'shared'])(
    'guards achievement changes on %s profiles',
    async (view) => {
      if (view === 'inactive') routeState.query = { mode: 'pve' };
      if (view === 'shared')
        routeState.params = { userId: '11111111-1111-4111-8111-111111111111', mode: 'pvp' };
      const wrapper = await createWrapper();
      await flushPromises();
      const tabs = wrapper.getComponent({ name: 'ProfileTabs' });
      expect(tabs.props('items')).toHaveLength(4);
      tabs.vm.$emit('update:model-value', 'achievements');
      await flushPromises();
      const tab = wrapper.getComponent({ name: 'ProfileAchievementsTab' });
      expect(tab.props('readOnly')).toBe(view !== 'active');
      tab.vm.$emit('change', '6512ea46f7a078264a4376e4', true);
      if (view === 'active') {
        expect(setAchievementMock).toHaveBeenCalledExactlyOnceWith(
          '6512ea46f7a078264a4376e4',
          true
        );
      } else {
        expect(setAchievementMock).not.toHaveBeenCalled();
      }
      wrapper.unmount();
    }
  );
  it('renders the viewed mode hideout instead of the active app catalog', async () => {
    routeState.query = { mode: 'pve' };
    pveOverrides = { hideoutModules: { 'pve-level': { complete: true } } };
    profileHideoutStations.value = [
      { id: 'pve-station', name: 'PvE station', levels: [{ id: 'pve-level', level: 1 }] },
    ] as HideoutStation[];
    const wrapper = await createWrapper();
    await wrapper.get('[data-testid="select-hideout-tab"]').trigger('click');
    expect(wrapper.text()).toContain('PvE station');
    expect(wrapper.text()).not.toContain('1/1 hideout upgrades');
    expect(wrapper.text()).toContain('Level 1/1');
    wrapper.unmount();
  });
  it('keeps unavailable hideout metadata distinct from zero progress', async () => {
    routeState.query = { mode: 'pve' };
    pveOverrides = { hideoutModules: { 'pve-level': { complete: true } } };
    profileHideoutStations.value = undefined;
    profileMetadataError.value = new Error('Hideout unavailable');
    const wrapper = await createWrapper();
    await wrapper.get('[data-testid="select-hideout-tab"]').trigger('click');
    expect(wrapper.findComponent({ name: 'ProfileHideoutTab' }).props('hideoutCatalogStatus')).toBe(
      'Hideout data is unavailable for this mode.'
    );
    expect(
      wrapper.find('u-alert-stub[title="Hideout data is unavailable for this mode."]').exists()
    ).toBe(true);
    expect(wrapper.text()).not.toContain('0/0');
    expect(wrapper.text()).not.toContain('Level 0/0');
    wrapper.unmount();
  });
  it('keeps shared task availability stable when viewer trader settings change', async () => {
    routeState.params = { handle: 'rat_one', mode: 'pve' };
    profileMetadataTasks.value = [
      {
        id: 'trader-locked',
        normalizedTraderRequirements: [
          {
            id: 'loyalty',
            trader: { id: 'prapor', name: 'Prapor' },
            requirementType: 'level',
            value: 2,
            compareMethod: '>=',
          },
        ],
      },
    ];
    const wrapper = await createWrapper();
    await flushPromises();
    await wrapper.get('[data-testid="select-tasks-tab"]').trigger('click');
    const task = wrapper.get('[data-task="trader-locked"]');
    expect(task.attributes('data-locked')).toBe('false');
    viewerRequiresTraderLevels.value = false;
    await flushPromises();
    expect(task.attributes('data-locked')).toBe('false');
    wrapper.unmount();
  });
  it('renders legacy progress without objective or trader records as incomplete', async () => {
    pvpOverrides = { taskObjectives: undefined, traders: undefined };
    profileMetadataTasks.value = [
      {
        id: 'legacy',
        name: 'Legacy task',
        objectives: [{ id: 'objective', type: 'shoot', count: 1 }],
        normalizedTraderRequirements: [
          {
            id: 'loyalty',
            trader: { id: 'prapor', name: 'Prapor' },
            requirementType: 'level',
            value: 2,
            compareMethod: '>=',
          },
        ],
      },
    ];
    const wrapper = await createWrapper();
    await wrapper.get('[data-testid="select-tasks-tab"]').trigger('click');
    expect(wrapper.get('[data-task="legacy"]').attributes('data-locked')).toBe('true');
    expect(
      wrapper.findComponent({ name: 'ProfileTasksTab' }).props('objectiveCompletions')
    ).toEqual({});
    wrapper.unmount();
  });
  it('shows recorded progress for the task IDs in the selected profile catalog', async () => {
    const task = '111111111111111111111111';
    const objective = '222222222222222222222222';
    const aliases = emptyTaskIdAliases();
    aliases.modes.pve = {
      tasks: { placeholder_quest: task },
      objectives: { placeholder_quest_obj1: { id: objective, taskId: task } },
    };
    profileTaskAliases.value = aliases.modes.pve;
    profileMetadataTasks.value = [
      {
        id: task,
        name: 'Replacement quest',
        objectives: [{ id: objective, type: 'shoot', count: 3 }],
      },
    ];
    routeState.query = { mode: 'pve' };
    pveOverrides = { taskObjectives: { placeholder_quest_obj1: { count: 2, timestamp: 21 } } };
    const wrapper = await createWrapper();
    await wrapper.get('[data-testid="select-tasks-tab"]').trigger('click');
    expect(
      wrapper.findComponent({ name: 'ProfileTasksTab' }).props('objectiveCompletions')
    ).toEqual({ [objective]: { count: 2, timestamp: 21 } });
    expect(pveOverrides.taskObjectives).toHaveProperty('placeholder_quest_obj1');
    wrapper.unmount();
  });
  it('uses isolated profile requirements to label available and locked tasks', async () => {
    profileMetadataTasks.value = [
      { id: 'ready', name: 'Ready', factionName: 'Any', objectives: [] },
      { id: 'locked', name: 'Locked', minPlayerLevel: 20, objectives: [] },
      { id: 'wrong-faction', name: 'BEAR', factionName: 'BEAR', objectives: [] },
    ];
    const wrapper = await createWrapper();
    await wrapper.get('[data-testid="select-tasks-tab"]').trigger('click');
    expect(wrapper.get('[data-task="ready"]').attributes('data-locked')).toBe('false');
    expect(wrapper.get('[data-task="locked"]').attributes('data-locked')).toBe('true');
    expect(wrapper.find('[data-task="wrong-faction"]').exists()).toBe(false);
    wrapper.unmount();
  });
  it('passes the selected profile mode and language to the isolated metadata loader', async () => {
    routeState.query = { mode: 'pve' };
    const wrapper = await createWrapper();
    const [mode, language] = profileMetadataScopes.mock.calls.at(-1)!;
    expect(mode.value).toBe('pve');
    expect(language.value).toBe('en');
    wrapper.unmount();
  });
  it('renders completed objectives inside their task and counts them in the daily chart', async () => {
    const timestamp = Date.now();
    profileMetadataTasks.value = [
      {
        id: 'done',
        name: 'Completed task',
        trader: { id: 'trader', name: 'Trader', imageLink: '/trader.png' },
        objectives: [{ id: 'a', description: 'Nested objective' }],
      },
      {
        id: 'open',
        name: 'Open task',
        objectives: [{ id: 'b', description: 'Standalone objective' }],
      },
    ] as Task[];
    const progress = { complete: true, timestamp };
    pvpOverrides = {
      taskCompletions: { done: progress },
      taskObjectives: { a: progress, b: progress },
    };
    const wrapper = await createWrapper(true);
    expect(wrapper.findAll('article details')).toHaveLength(1);
    expect(wrapper.get('details li').text()).toBe('Nested objective');
    expect(wrapper.get('article img').attributes('src')).toBe('/trader.png');
    expect(wrapper.text()).toContain('Standalone objective');
    const bars = wrapper.findAll('figure button');
    expect(bars).toHaveLength(14);
    expect(bars.at(-1)?.attributes('aria-label')).toMatch(/1 .* 2$/);
    wrapper.unmount();
  });
  it('projects remaining Kappa progress using the isolated task graph', async () => {
    const now = Date.UTC(2026, 8, 8);
    vi.spyOn(Date, 'now').mockReturnValue(now);
    profileMetadataTasks.value = Array.from({ length: 4 }, (_, index) => ({
      id: `kappa-${index}`,
      name: `Kappa ${index}`,
      kappaRequired: true,
      objectives: [],
    }));
    pvpOverrides = {
      taskCompletions: Object.fromEntries(
        [0, 1, 2].map((index) => [
          `kappa-${index}`,
          { complete: true, timestamp: now - (4 - index) * 86400000 },
        ])
      ),
    };
    const wrapper = await createWrapper();
    expect(wrapper.get('[data-testid="overview-tab"]').attributes('data-state')).toBe('projected');
    wrapper.unmount();
  });
  it('shows a metadata error while keeping profile controls available', async () => {
    profileMetadataError.value = new Error('Catalog unavailable');
    const wrapper = await createWrapper();
    expect(wrapper.find('u-alert-stub').exists()).toBe(true);
    expect(wrapper.find('[data-testid="tabs"]').exists()).toBe(true);
    wrapper.unmount();
  });
  it('toggles an objective from the isolated chapter catalog', async () => {
    const wrapper = await createWrapper();
    await wrapper.get('[data-testid="select-storyline-tab"]').trigger('click');
    wrapper
      .findComponent({ name: 'ProfileStorylineTab' })
      .vm.$emit('toggle-objective', 'chapter-1', 'obj-1');
    expect(setStoryObjectiveCompleteMock).toHaveBeenCalledWith('chapter-1', 'obj-1');
    wrapper.unmount();
  });
  it('delegates chapter toggle to store and auto-completes non-route objectives', async () => {
    const wrapper = await createWrapper();
    await wrapper.get('[data-testid="select-storyline-tab"]').trigger('click');
    await wrapper.get('[data-testid="toggle-chapter"]').trigger('click');
    expect(setStoryChapterCompleteMock).toHaveBeenCalledWith('chapter-1');
    expect(setStoryObjectiveCompleteMock).toHaveBeenCalledWith('chapter-1', 'obj-1');
    expect(setStoryObjectiveCompleteMock).not.toHaveBeenCalledWith('chapter-1', 'obj-2');
    expect(setStoryObjectiveCompleteMock).not.toHaveBeenCalledWith('chapter-1', 'obj-3');
    wrapper.unmount();
  });
  it('delegates chapter uncomplete to store and auto-uncompletes non-route objectives', async () => {
    pvpOverrides = {
      storyChapters: {
        'chapter-1': {
          complete: true,
          timestamp: 1000,
          objectives: {
            'obj-1': { complete: true, timestamp: 1000 },
          },
        },
      },
    };
    const wrapper = await createWrapper();
    await wrapper.get('[data-testid="select-storyline-tab"]').trigger('click');
    await wrapper.get('[data-testid="toggle-chapter"]').trigger('click');
    expect(setStoryChapterUncompleteMock).toHaveBeenCalledWith('chapter-1');
    expect(setStoryObjectiveUncompleteMock).toHaveBeenCalledWith('chapter-1', 'obj-1');
    wrapper.unmount();
  });
  it('reports only own completed objective marks to the storyline tab', async () => {
    pvpOverrides = {
      storyChapters: {
        'chapter-1': {
          objectives: {
            'obj-1': { complete: true, timestamp: 1000 },
            'obj-2': { complete: false, timestamp: 1000 },
            'the-ticket-main-10': { complete: true, timestamp: 1000 },
          },
        },
      },
    };
    const wrapper = await createWrapper();
    await wrapper.get('[data-testid="select-storyline-tab"]').trigger('click');
    const completedObjectiveIds = wrapper
      .findComponent({ name: 'ProfileStorylineTab' })
      .props('completedObjectiveIds') as (chapterId: string) => string[];
    expect(completedObjectiveIds('chapter-1')).toEqual(['obj-1', 'the-ticket-main-10']);
    expect(completedObjectiveIds('missing-chapter')).toEqual([]);
    wrapper.unmount();
  });
  it('reports no completed objective marks when viewing another game mode', async () => {
    // Local store data still feeds this view, so the gate — not an empty payload — has to withhold it.
    routeState.query = { mode: 'pve' };
    pveOverrides = {
      storyChapters: { 'chapter-1': { objectives: { 'obj-1': { complete: true } } } },
    };
    const wrapper = await createWrapper();
    await wrapper.get('[data-testid="select-storyline-tab"]').trigger('click');
    const tab = wrapper.findComponent({ name: 'ProfileStorylineTab' });
    expect(tab.props('storyObjectiveCompletionState')).toMatchObject({
      'chapter-1': { 'obj-1': true },
    });
    const completedObjectiveIds = tab.props('completedObjectiveIds') as (
      chapterId: string
    ) => string[];
    expect(completedObjectiveIds('chapter-1')).toEqual([]);
    wrapper.unmount();
  });
  it('does not mutate store when viewing a shared profile', async () => {
    routeState.params = { userId: '11111111-1111-4111-8111-111111111111', mode: 'pvp' };
    const wrapper = await createWrapper();
    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="tabs"]').exists()).toBe(true);
    });
    await wrapper.get('[data-testid="select-storyline-tab"]').trigger('click');
    expect(wrapper.get('[data-testid="storyline-tab"]').attributes('data-read-only')).toBe('true');
    await wrapper.get('[data-testid="toggle-chapter"]').trigger('click');
    expectNoStoryStoreWrites();
    wrapper.unmount();
  });
  it('does not mutate store when selected mode differs from current game mode', async () => {
    routeState.query = { mode: 'pve' };
    const wrapper = await createWrapper();
    await wrapper.get('[data-testid="select-storyline-tab"]').trigger('click');
    expect(wrapper.get('[data-testid="storyline-tab"]').attributes('data-read-only')).toBe('true');
    await wrapper.get('[data-testid="toggle-chapter"]').trigger('click');
    expectNoStoryStoreWrites();
    wrapper.unmount();
  });
});
