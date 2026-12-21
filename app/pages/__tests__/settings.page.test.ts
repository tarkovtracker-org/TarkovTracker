// @vitest-environment nuxt
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import DisplayNameCard from '@/features/settings/DisplayNameCard.vue';
import SettingsPage from '@/pages/settings.vue';
import type { PMCFaction } from '@/utils/constants';
const livePage = vi.hoisted(() => vi.fn());
vi.mock('@/composables/useSupporter', () => ({ useSupporterRealtime: livePage }));
const currentFaction = ref<PMCFaction>('USEC');
const metadataLoading = ref(false);
const { mockFns, mockState } = vi.hoisted(() => ({
  mockState: {
    isLoggedIn: false,
    gameEdition: 1,
    gameMode: 'pvp',
    prestigeLevel: 0,
    routeHash: '',
    routePath: '/settings',
  },
  mockFns: {
    setGameEdition: vi.fn(),
    syncPvpPrestigeLevel: vi.fn(),
    resetPvPData: vi.fn(),
    resetPvEData: vi.fn(),
    resetAllData: vi.fn(),
    routerReplace: vi.fn(),
    seoMeta: vi.fn(),
  },
}));
mockNuxtImport('useToast', () => () => ({
  add: vi.fn(),
}));
mockNuxtImport('useRouter', () => () => ({
  replace: mockFns.routerReplace,
  resolve: vi.fn(() => ({ href: '/' })),
  beforeEach: vi.fn(),
  beforeResolve: vi.fn(),
  onError: vi.fn(),
  afterEach: vi.fn(),
}));
mockNuxtImport('useRoute', () => () => ({
  get path() {
    return mockState.routePath;
  },
  query: {},
  get hash() {
    return mockState.routeHash;
  },
}));
mockNuxtImport('useSeoMeta', () => mockFns.seoMeta);
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({
    loading: metadataLoading,
    editions: [
      { value: 1, title: 'Standard' },
      { value: 2, title: 'Left Behind' },
      { value: 3, title: 'Prepare for Escape' },
    ],
  }),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    get currentGameMode() {
      return mockState.gameMode;
    },
    getCurrentGameMode: () => mockState.gameMode,
    getPMCFaction: () => currentFaction.value,
    setPMCFaction: (faction: PMCFaction) => {
      currentFaction.value = faction;
    },
    getModeDisplayName: () => '',
    getGameEdition: () => mockState.gameEdition,
    setGameEdition: mockFns.setGameEdition,
    getPvPProgressData: () => ({ prestigeLevel: mockState.prestigeLevel }),
    syncPvpPrestigeLevel: mockFns.syncPvpPrestigeLevel,
    resetPvPData: mockFns.resetPvPData,
    resetPvEData: mockFns.resetPvEData,
    resetAllData: mockFns.resetAllData,
  }),
}));
vi.mock('@/features/settings/useDataManagementSession', () => ({
  useDataManagementSession: () => ({
    backup: {},
    eftLogs: {},
    tarkovDev: {},
  }),
}));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
  }),
}));
const defaultGlobalStubs = {
  SettingsFinder: true,
  StreamerToolsPanel: true,
  AppPreferencesCard: { template: '<div data-testid="app-preferences-card" />' },
  AccountDeletionCard: { template: '<div data-testid="account-deletion-card" />' },
  ApiTokensCard: { template: '<div data-testid="api-tokens-card" />' },
  RaidPositionSettingsCard: { template: '<div data-testid="raid-position-card" />' },
  DataManagementCard: {
    props: ['session', 'view'],
    template:
      '<div :data-has-session="session ? \'true\' : \'false\'" :data-testid="`data-management-card-${view}`" />',
  },
  DisplayNameCard: {
    data: () => ({
      localValue: '',
    }),
    template: `
      <div data-testid="display-name-card">
        <input data-testid="display-name-input" v-model="localValue" />
      </div>
    `,
  },
  NuxtLink: { template: '<a><slot /></a>' },
  SelectMenuFixed: {
    props: ['modelValue', 'items'],
    emits: ['update:modelValue'],
    template:
      '<select data-testid="u-select" @change="$emit(\'update:modelValue\', Number($event.target.value))"><option v-for="opt in (items || [])" :key="opt.value ?? opt" :value="opt.value ?? opt">{{ opt.label || opt }}</option></select>',
  },
  'i18n-t': { template: '<span><slot /><slot name="word" /></span>' },
  ExperienceCard: { template: '<div data-testid="experience-card" />' },
  KeybindsCard: { template: '<div data-testid="keybinds-card" />' },
  MapSettingsCard: { template: '<div data-testid="map-settings-card" />' },
  PlayerLevelField: { template: '<div data-testid="player-level-field" />' },
  PrestigeCard: { template: '<div data-testid="prestige-card" />' },
  LoginRequiredAlert: {
    props: ['redirectPath'],
    template: '<a data-testid="login" :href="redirectPath" />',
  },
  DiscordLinkCard: { template: '<div data-testid="discord" />' },
  DeviceDataCard: { template: '<div data-testid="device-data" />' },
  ProfileSharingCard: { template: '<div data-testid="profile-sharing-card" />' },
  ResetProgressCard: { template: '<div data-testid="reset-progress-card" />' },
  SkillsCard: { template: '<div id="skills" data-testid="skills-card" />' },
  UAlert: true,
  UBadge: true,
  UButton: {
    props: ['disabled'],
    emits: ['click'],
    template:
      '<button data-testid="u-button" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  },
  UIcon: true,
  UInput: true,
  UModal: true,
  TaskDisplayCard: { template: '<div data-testid="task-display-card" />' },
  UTabs: {
    props: ['items', 'modelValue'],
    emits: ['update:modelValue'],
    template: `
      <div data-testid="tabs">
        <button
          v-for="item in (items || [])"
          :key="item.value"
          type="button"
          :data-testid="'tab-' + item.value"
          @click="$emit('update:modelValue', item.value)"
        >
          {{ item.label }}
        </button>
      </div>
    `,
  },
  USelectMenu: {
    props: ['modelValue', 'items', 'options'],
    emits: ['update:modelValue'],
    template:
      '<select data-testid="u-select" @change="$emit(\'update:modelValue\', Number($event.target.value))"><option v-for="opt in (items || options || [])" :key="opt.value ?? opt" :value="opt.value ?? opt">{{ opt.label || opt.title || opt }}</option></select>',
  },
  UTooltip: { template: '<span><slot /></span>' },
};
const configureMockState = (
  options: {
    isLoggedIn?: boolean;
    gameEdition?: number;
    gameMode?: string;
    prestigeLevel?: number;
    routeHash?: string;
    routePath?: string;
  } = {}
) => {
  mockState.isLoggedIn = options.isLoggedIn ?? false;
  mockState.gameEdition = options.gameEdition ?? 1;
  mockState.gameMode = options.gameMode ?? 'pvp';
  mockState.prestigeLevel = options.prestigeLevel ?? 0;
  mockState.routeHash = options.routeHash ?? '';
  mockState.routePath = options.routePath ?? '/settings';
};
describe('settings page', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  beforeEach(() => {
    configureMockState();
    currentFaction.value = 'USEC';
    metadataLoading.value = false;
    vi.clearAllMocks();
  });
  const globalConfig = {
    stubs: defaultGlobalStubs,
    mocks: {
      $supabase: {
        get user() {
          return { loggedIn: mockState.isLoggedIn, id: mockState.isLoggedIn ? 'user' : null };
        },
      },
      $t: (key: string, fallback?: string) => fallback ?? key,
    },
  };
  it('requests live supporter updates while settings is mounted', async () => {
    configureMockState({ isLoggedIn: true });
    const wrapper = await mountSuspended(SettingsPage, { global: globalConfig });
    expect(livePage).toHaveBeenCalledOnce();
    wrapper.unmount();
  });
  function mockMobileTabScroll(mobile = true) {
    const tab = document.createElement('button');
    const scrollTab = vi.fn();
    tab.scrollIntoView = scrollTab;
    vi.spyOn(tab, 'getClientRects').mockReturnValue({ length: mobile ? 1 : 0 } as DOMRectList);
    const querySelector = document.querySelector.bind(document);
    vi.spyOn(document, 'querySelector').mockImplementation((selector) =>
      selector === '#settings-tabs [role="tab"][data-state="active"]'
        ? tab
        : querySelector(selector)
    );
    return scrollTab;
  }
  it.each([
    { hash: '#preferences', mobile: true },
    { hash: '#settings-preferences', mobile: true },
    { hash: '#preferences', mobile: false },
    { hash: '#skills', mobile: true },
    { hash: '#settings-skills', mobile: true },
    { hash: '#keybinds', mobile: true },
  ])(
    'scrolls to $hash and reveals the sticky tab when mobile=$mobile',
    async ({ hash, mobile }) => {
      configureMockState({ routeHash: hash });
      const scrollTab = mockMobileTabScroll(mobile);
      const panel = document.createElement('section');
      const scrollPanel = vi.fn();
      panel.scrollIntoView = scrollPanel;
      vi.spyOn(document, 'getElementById').mockReturnValue(panel);
      const wrapper = await mountSuspended(SettingsPage, { global: globalConfig });
      await nextTick();
      expect(scrollPanel).toHaveBeenCalledWith({
        behavior: 'instant',
        block: 'start',
        inline: 'nearest',
      });
      if (mobile) {
        expect(scrollTab).toHaveBeenCalledWith({
          behavior: 'instant',
          block: 'nearest',
          inline: 'center',
        });
      } else {
        expect(scrollTab).not.toHaveBeenCalled();
      }
      wrapper.unmount();
    }
  );
  it('renders settings layout', async () => {
    const wrapper = await mountSuspended(SettingsPage, {
      global: globalConfig,
    });
    expect(wrapper.find('[data-testid="display-name-card"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="experience-card"]').exists()).toBe(false);
    expect(wrapper.find('#progression').exists()).toBe(true);
  });
  it('groups the faction and level in Game Settings and sets the active faction', async () => {
    const wrapper = await mountSuspended(SettingsPage, {
      global: {
        ...globalConfig,
        stubs: { ...defaultGlobalStubs, DisplayNameCard: false },
      },
    });
    const progression = wrapper.get('#progression');
    const gameSettings = progression.getComponent(DisplayNameCard);
    const activeMode = gameSettings.get('section[aria-labelledby="settings-active-mode"]');
    expect(activeMode.find('[data-testid="player-level-field"]').exists()).toBe(true);
    expect(progression.findAll('[data-testid="player-level-field"]')).toHaveLength(1);
    const group = activeMode.get('[role="group"][aria-label="Select faction"]');
    expect(progression.findAll('[role="group"][aria-label="Select faction"]')).toHaveLength(1);
    const buttons = group.findAll('button');
    expect(buttons.map((button) => button.text())).toEqual(['BEAR', 'USEC']);
    expect(group.get('[aria-pressed="true"]').text()).toBe('USEC');
    await buttons[0]!.trigger('click');
    expect(currentFaction.value).toBe('BEAR');
    expect(group.get('[aria-pressed="true"]').text()).toBe('BEAR');
    metadataLoading.value = true;
    await nextTick();
    expect(buttons.every((button) => button.element.disabled)).toBe(true);
    wrapper.unmount();
  });
  describe('user states', () => {
    it('renders logged out state', async () => {
      configureMockState({ isLoggedIn: false });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      expect(wrapper.find('[data-testid="display-name-card"]').exists()).toBe(true);
    });
    it('renders logged in state', async () => {
      configureMockState({ isLoggedIn: true });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      expect(wrapper.find('[data-testid="display-name-card"]').exists()).toBe(true);
    });
  });
  describe('edition and prestige settings', () => {
    it('renders with different game editions', async () => {
      configureMockState({ gameEdition: 2 });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      expect(wrapper.find('[data-testid="display-name-card"]').exists()).toBe(true);
    });
    it('renders with prestige level', async () => {
      configureMockState({ prestigeLevel: 3, routePath: '/prestige' });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      expect(wrapper.find('[data-testid="prestige-card"]').exists()).toBe(true);
      expect(wrapper.find('#prestige').exists()).toBe(true);
    });
    it('opens the progression tab from the progression route', async () => {
      configureMockState({ routePath: '/progression' });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await vi.dynamicImportSettled();
      expect(wrapper.find('[data-testid="display-name-card"]').exists()).toBe(true);
      expect(wrapper.find('#progression').exists()).toBe(true);
    });
    it('opens the preferences tab from the preferences route', async () => {
      configureMockState({ routePath: '/preferences' });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await vi.dynamicImportSettled();
      expect(wrapper.find('[data-testid="app-preferences-card"]').exists()).toBe(true);
      expect(wrapper.find('[data-testid="task-display-card"]').exists()).toBe(true);
      expect(wrapper.find('[data-testid="keybinds-card"]').exists()).toBe(true);
      expect(wrapper.find('#progression').exists()).toBe(false);
    });
    it('opens the imports tab from the route hash', async () => {
      configureMockState({ routeHash: '#imports' });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await vi.dynamicImportSettled();
      expect(wrapper.find('[data-testid="data-management-card-imports"]').exists()).toBe(true);
      expect(wrapper.find('[data-testid="raid-position-card"]').exists()).toBe(true);
      expect(
        wrapper.find('[data-testid="data-management-card-imports"]').attributes('data-has-session')
      ).toBe('true');
      expect(wrapper.find('#progression').exists()).toBe(false);
    });
    it('opens the imports tab from the legacy data management hash', async () => {
      configureMockState({ routeHash: '#data-management' });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await vi.dynamicImportSettled();
      expect(wrapper.find('[data-testid="data-management-card-imports"]').exists()).toBe(true);
      expect(wrapper.find('#progression').exists()).toBe(false);
    });
    it('opens the backup and restore tab from the route hash', async () => {
      configureMockState({ routeHash: '#backup-restore' });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await vi.dynamicImportSettled();
      expect(wrapper.find('[data-testid="data-management-card-backup"]').exists()).toBe(true);
      expect(wrapper.find('#progression').exists()).toBe(false);
    });
    it('opens the api tab from the route hash', async () => {
      configureMockState({ routeHash: '#api' });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await vi.dynamicImportSettled();
      expect(wrapper.find('[data-testid="api-tokens-card"]').exists()).toBe(true);
      expect(wrapper.find('#progression').exists()).toBe(false);
    });
    it('renders App Preferences on the preferences tab', async () => {
      configureMockState({ routeHash: '#preferences' });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await vi.dynamicImportSettled();
      expect(wrapper.find('[data-testid="app-preferences-card"]').exists()).toBe(true);
    });
    it('opens the account tab from the route hash without remounting', async () => {
      configureMockState({ routeHash: '#account', isLoggedIn: true });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await vi.dynamicImportSettled();
      expect(mockFns.routerReplace).not.toHaveBeenCalledWith({
        hash: '',
        path: '/account',
        query: {},
      });
      expect(wrapper.find('[data-testid="profile-sharing-card"]').exists()).toBe(true);
      expect(wrapper.find('#progression').exists()).toBe(false);
    });
    it('redirects the old settings account hash to the account route', async () => {
      configureMockState({ routeHash: '#settings-account' });
      await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await vi.dynamicImportSettled();
      expect(mockFns.routerReplace).toHaveBeenCalledWith({
        hash: '',
        path: '/account',
        query: {},
      });
    });
    it('opens the account tab from the account route without a hash', async () => {
      configureMockState({ routePath: '/account', isLoggedIn: true });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await vi.dynamicImportSettled();
      expect(wrapper.find('[data-testid="profile-sharing-card"]').exists()).toBe(true);
      expect(wrapper.find('[data-testid="account-deletion-card"]').exists()).toBe(true);
      expect(wrapper.find('#progression').exists()).toBe(false);
    });
    it('offers one account sign-in for guests', async () => {
      configureMockState({ routeHash: '#account' });
      const wrapper = await mountSuspended(SettingsPage, { global: globalConfig });
      expect(wrapper.findAll('[data-testid="login"]')).toHaveLength(1);
      expect(wrapper.get('[data-testid="login"]').attributes('href')).toBe('/settings#account');
      expect(wrapper.find('[data-testid="profile-sharing-card"]').exists()).toBe(false);
      expect(wrapper.find('[data-testid="discord"]').exists()).toBe(false);
    });
    it.each([
      ['#task-display', 'preferences'],
      ['#map-settings', 'preferences'],
      ['#reset-progress', 'progression'],
      ['#eft-logs', 'imports'],
    ])('opens the parent panel for %s', async (routeHash, panel) => {
      configureMockState({ routeHash });
      const wrapper = await mountSuspended(SettingsPage, { global: globalConfig });
      expect(wrapper.find('section[role="tabpanel"]').attributes('id')).toBe(panel);
      if (panel !== 'imports')
        expect(
          wrapper
            .get('#' + panel)
            .find(routeHash)
            .exists()
        ).toBe(true);
    });
    it('matches translated labels and descriptions and focuses the chosen card after closing', async () => {
      const wrapper = await mountSuspended(SettingsPage, {
        global: {
          ...globalConfig,
          stubs: {
            ...defaultGlobalStubs,
            SettingsFinder: false,
            UModal: {
              emits: ['after:leave'],
              template:
                '<div><slot name="body" /><button data-testid="leave" @click="$emit(&quot;after:leave&quot;)" /></div>',
            },
            UCommandPalette: {
              props: ['groups', 'searchTerm'],
              emits: ['update:searchTerm'],
              template: `<div>
              <input data-testid="find" :value="searchTerm" @input="$emit('update:searchTerm', $event.target.value)" />
              <div v-for="group in groups" :key="group.id">
                <button v-for="item in group.items" :key="item.label" data-testid="result" @click="item.onSelect()">{{item.label}}</button>
              </div>
            </div>`,
            },
          },
        },
      });
      const search = wrapper.get('[data-testid="find"]');
      await search.setValue('  ZOOM   common ');
      const results = wrapper.findAll('[data-testid="result"]');
      expect(results.map((result) => result.text())).toEqual(['common.maps']);
      const card = document.createElement('div');
      card.scrollIntoView = vi.fn();
      const focus = vi.spyOn(card, 'focus');
      vi.spyOn(document, 'getElementById').mockReturnValue(card);
      mockFns.routerReplace.mockClear();
      mockFns.routerReplace.mockImplementationOnce(({ hash }) => {
        mockState.routeHash = hash;
      });
      await results[0]!.trigger('click');
      expect(mockFns.routerReplace).not.toHaveBeenCalled();
      await wrapper.get('[data-testid="leave"]').trigger('click');
      await flushPromises();
      expect(mockFns.routerReplace).toHaveBeenCalledWith({ hash: '#map-settings', query: {} });
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
      expect(wrapper.findAll('[data-testid="result"]').length).toBeGreaterThan(8);
    });
    it('moves the desktop tab stop across groups and wraps at the ends', async () => {
      const wrapper = await mountSuspended(SettingsPage, { global: globalConfig });
      const nav = wrapper.get('[role="tablist"][aria-orientation="vertical"]');
      const first = nav.get('[data-testid="desktop-tab-progression"]');
      expect(first.attributes('aria-selected')).toBe('true');
      expect(first.attributes('aria-controls')).toBe('progression');
      expect(
        nav.get('[data-testid="desktop-tab-streamer-tools"]').attributes('aria-controls')
      ).toBeUndefined();
      await first.trigger('keydown', { key: 'ArrowUp' });
      const last = nav.get('[data-testid="desktop-tab-streamer-tools"]');
      expect(last.attributes('aria-selected')).toBe('true');
      expect(last.attributes('aria-controls')).toBe('streamer-tools');
      expect(first.attributes('tabindex')).toBe('-1');
      expect(nav.findAll('[role="tab"][tabindex="0"]')).toHaveLength(1);
      await last.trigger('keydown', { key: 'ArrowDown' });
      expect(first.attributes('aria-selected')).toBe('true');
      expect(mockFns.routerReplace).toHaveBeenLastCalledWith({ hash: '#progression', query: {} });
    });
    it('groups desktop settings tabs and keeps mobile tabs in priority order', async () => {
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      expect(wrapper.text()).toContain('settings.tab_groups.game_app');
      expect(wrapper.text()).toContain('settings.tab_groups.data_account');
      expect(wrapper.text()).toContain('settings.tab_groups.tools_integrations');
      expect(wrapper.findAll('[data-testid="tabs"] button').map((button) => button.text())).toEqual(
        [
          'settings.tabs.progression',
          'common.prestige',
          'common.preferences',
          'settings.tabs.imports',
          'common.backup_restore',
          'common.account',
          'common.api',
          'common.streamer_tools',
        ]
      );
    });
    it('styles the active desktop tab and separates later tab groups', async () => {
      configureMockState({ routeHash: '#preferences' });
      const wrapper = await mountSuspended(SettingsPage, { global: globalConfig });
      const nav = wrapper.get('[role="tablist"][aria-orientation="vertical"]');
      const divider = 'border-surface-700/70 mt-2 border-t pt-2';
      expect(Array.from(nav.element.children).map((group) => group.className)).toEqual([
        '',
        divider,
        divider,
      ]);
      const active = nav.get('[data-testid="desktop-tab-preferences"]');
      const inactive = nav.get('[data-testid="desktop-tab-progression"]');
      expect(active.attributes('aria-current')).toBe('page');
      expect(inactive.attributes('aria-current')).toBeUndefined();
      expect(nav.findAll('[aria-current]')).toHaveLength(1);
      expect(active.classes()).toEqual(
        expect.arrayContaining([
          'bg-primary-500/15',
          'text-primary-300',
          'light:text-primary-800',
          'font-semibold',
        ])
      );
      expect(active.classes()).not.toContain('text-surface-300');
      expect(inactive.classes()).toEqual(
        expect.arrayContaining([
          'text-surface-300',
          'hover:bg-surface-800/80',
          'hover:text-surface-100',
        ])
      );
      expect(inactive.classes()).not.toContain('bg-primary-500/15');
    });
    it('hides the prestige tab in Seasonal PvP mode', async () => {
      configureMockState({ gameMode: 'seasonal' });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await vi.dynamicImportSettled();
      expect(wrapper.find('[data-testid="desktop-tab-prestige"]').exists()).toBe(false);
      expect(wrapper.findAll('[data-testid="tabs"] button').map((button) => button.text())).toEqual(
        [
          'settings.tabs.progression',
          'common.preferences',
          'settings.tabs.imports',
          'common.backup_restore',
          'common.account',
          'common.api',
          'common.streamer_tools',
        ]
      );
    });
    it('redirects seasonal prestige deep links to the progression tab', async () => {
      configureMockState({ gameMode: 'seasonal', routeHash: '#prestige' });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await vi.dynamicImportSettled();
      await nextTick();
      expect(wrapper.find('#prestige').exists()).toBe(false);
      expect(wrapper.find('#progression').exists()).toBe(true);
      expect(mockFns.routerReplace).toHaveBeenCalledWith({ hash: '#progression', query: {} });
    });
    it('redirects the seasonal prestige route to the progression route', async () => {
      configureMockState({ gameMode: 'seasonal', routePath: '/prestige' });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await vi.dynamicImportSettled();
      await nextTick();
      expect(wrapper.find('#prestige').exists()).toBe(false);
      expect(wrapper.find('#progression').exists()).toBe(true);
      expect(mockFns.routerReplace).toHaveBeenCalledWith({
        path: '/progression',
        hash: '',
        query: {},
      });
    });
    it('preserves a non-prestige hash when redirecting the seasonal prestige route', async () => {
      configureMockState({
        gameMode: 'seasonal',
        routePath: '/prestige',
        routeHash: '#preferences',
      });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await vi.dynamicImportSettled();
      await nextTick();
      expect(wrapper.find('#prestige').exists()).toBe(false);
      expect(wrapper.find('#preferences').exists()).toBe(true);
      expect(mockFns.routerReplace).toHaveBeenCalledWith({
        path: '/progression',
        hash: '#preferences',
        query: {},
      });
    });
    it('leaves settings route metadata to the central route metadata', async () => {
      configureMockState({ routePath: '/progression' });
      await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      expect(mockFns.seoMeta).not.toHaveBeenCalled();
    });
    it('keeps legacy skill deep links on the progression tab', async () => {
      configureMockState({ routeHash: '#settings-skills' });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await vi.dynamicImportSettled();
      expect(wrapper.find('#progression').exists()).toBe(true);
      expect(wrapper.find('[data-testid="skills-card"]').exists()).toBe(true);
    });
    it('keeps skill deep links on the progression tab', async () => {
      configureMockState({ routeHash: '#skills' });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await vi.dynamicImportSettled();
      expect(wrapper.find('#progression').exists()).toBe(true);
      expect(wrapper.find('[data-testid="skills-card"]').exists()).toBe(true);
    });
    it('updates the hash when selecting the progression tab', async () => {
      configureMockState({ routePath: '/account' });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await wrapper.get('[data-testid="tab-progression"]').trigger('click');
      expect(mockFns.routerReplace).toHaveBeenCalledWith({
        hash: '#progression',
        query: {},
      });
    });
    it('updates the hash when selecting the preferences tab', async () => {
      configureMockState({ routePath: '/prestige' });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await wrapper.get('[data-testid="tab-preferences"]').trigger('click');
      expect(mockFns.routerReplace).toHaveBeenCalledWith({
        hash: '#preferences',
        query: {},
      });
    });
    it('updates the hash when selecting the prestige tab', async () => {
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await wrapper.get('[data-testid="tab-prestige"]').trigger('click');
      expect(mockFns.routerReplace).toHaveBeenCalledWith({
        hash: '#prestige',
        query: {},
      });
    });
    it('updates the hash when selecting the account tab', async () => {
      configureMockState({ routeHash: '#prestige' });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await wrapper.get('[data-testid="tab-account"]').trigger('click');
      expect(mockFns.routerReplace).toHaveBeenCalledWith({
        hash: '#account',
        query: {},
      });
    });
    it('updates the route hash when selecting the imports tab', async () => {
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await wrapper.get('[data-testid="tab-imports"]').trigger('click');
      expect(mockFns.routerReplace).toHaveBeenCalledWith({
        hash: '#imports',
        query: {},
      });
    });
    it('updates the route hash when selecting the backup and restore tab', async () => {
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await wrapper.get('[data-testid="tab-backup-restore"]').trigger('click');
      expect(mockFns.routerReplace).toHaveBeenCalledWith({
        hash: '#backup-restore',
        query: {},
      });
    });
    it('updates the route hash when selecting the api tab', async () => {
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await wrapper.get('[data-testid="tab-api"]').trigger('click');
      expect(mockFns.routerReplace).toHaveBeenCalledWith({
        hash: '#api',
        query: {},
      });
    });
    it('supersedes an in-flight tab navigation when returning to the current hash', async () => {
      configureMockState({ routeHash: '#backup-restore' });
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      const scrollTab = mockMobileTabScroll();
      mockFns.routerReplace.mockClear();
      let settleAccount = () => {};
      mockFns.routerReplace.mockImplementationOnce(
        () => new Promise<void>((resolve) => (settleAccount = resolve))
      );
      await wrapper.get('[data-testid="tab-account"]').trigger('click');
      await flushPromises();
      scrollTab.mockClear();
      // The route still reports #backup-restore while the #account replace is pending.
      await wrapper.get('[data-testid="tab-backup-restore"]').trigger('click');
      expect(mockFns.routerReplace).toHaveBeenNthCalledWith(1, { hash: '#account', query: {} });
      expect(mockFns.routerReplace).toHaveBeenNthCalledWith(2, {
        hash: '#backup-restore',
        query: {},
      });
      await flushPromises();
      expect(scrollTab).toHaveBeenCalledWith(expect.objectContaining({ inline: 'center' }));
      settleAccount();
      await flushPromises();
      await wrapper.get('[data-testid="tab-backup-restore"]').trigger('click');
      expect(mockFns.routerReplace).toHaveBeenCalledTimes(2);
    });
    it('preserves state for previously visited tab panels after switching', async () => {
      const wrapper = await mountSuspended(SettingsPage, {
        global: globalConfig,
      });
      await wrapper.get('[data-testid="display-name-input"]').setValue('cached-name');
      await wrapper.get('[data-testid="tab-preferences"]').trigger('click');
      await wrapper.vm.$nextTick();
      expect(wrapper.find('#progression').exists()).toBe(true);
      await wrapper.get('[data-testid="tab-progression"]').trigger('click');
      await wrapper.vm.$nextTick();
      expect(
        (wrapper.get('[data-testid="display-name-input"]').element as HTMLInputElement).value
      ).toBe('cached-name');
    });
  });
});
