// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { type Mock, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive, ref } from 'vue';
import { createDeferred } from '#tests/test-helpers/createDeferred';
const localeRef = ref('en');
const setLocale = vi.fn(async (value: string) => {
  localeRef.value = value;
});
const mockSupabase = reactive({
  user: {
    id: '',
    loggedIn: false,
    avatarUrl: '',
    displayName: '',
    username: '',
  },
  signOut: vi.fn(),
});
const mockToast = {
  add: vi.fn(),
};
const mockSkillCalculation = {
  migrateLegacySkillOffsets: vi.fn(),
};
const supporterTierRef = ref<string | null>(null);
const supporterActiveRef = ref(false);
const mockUseSupporter = vi.fn(() => ({
  activeTier: supporterTierRef,
  isActiveStatus: supporterActiveRef,
}));
const createMetadataStore = () =>
  reactive({
    loading: false,
    hideoutLoading: false,
    updateLanguageAndGameMode: vi.fn(),
    fetchAllData: vi.fn(async () => {}),
    hasCriticalLocaleCache: vi.fn(async () => true),
  });
let mockMetadataStore = createMetadataStore();
const mockPreferencesStore = {
  getStreamerMode: false,
  getShowAppBarClock: false,
  setShowAppBarClock: vi.fn(),
  getLocaleOverride: 'en' as string | null,
  setLocaleOverride: vi.fn(),
};
const mockTarkovStore = {
  getCurrentGameMode: vi.fn(() => 'pvp'),
  getDisplayName: vi.fn(() => ''),
};
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    availableLocales: ['en', 'de', 'fr'],
    locale: localeRef,
    setLocale,
    t: (key: string) => key,
    te: () => false,
  }),
}));
const windowWidthRef = ref(1280);
const drawerRailRef = ref(false);
const winterEnabled = ref(false);
beforeEach(() => {
  drawerRailRef.value = false;
  winterEnabled.value = false;
  windowWidthRef.value = 1280;
});
vi.mock('@vueuse/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@vueuse/core')>()),
  useWindowSize: () => ({
    width: windowWidthRef,
  }),
}));
vi.mock('@/composables/useKeybinds', () => ({
  useKeybinds: vi.fn(),
}));
// AppBar loads these through `defineAsyncComponent`. A VTU `stub` replaces what renders but does
// not stop the async loader, so the real ActivityLogPanel still pulls `@nuxt/ui` Badge and the
// generated `virtual:nuxt:...ui/badge.ts` theme module. Under parallel workers that import can
// resolve after this file's environment is torn down, failing the run with
// `EnvironmentTeardownError`. Mocking the modules keeps the loader short of `@nuxt/ui` entirely.
vi.mock('@/shell/ActivityLogPanel.vue', () => ({
  default: { name: 'ActivityLogPanel', template: '<div />' },
}));
vi.mock('@/shell/AppBarLogSyncIndicator.vue', () => ({
  default: {
    name: 'AppBarLogSyncIndicator',
    props: ['open', 'onCloseAutoFocus'],
    template: '<div data-testid="app-bar-log-sync-stub" />',
  },
}));
vi.mock('@/features/omnibar/AppSearch.vue', () => ({
  default: {
    name: 'AppSearch',
    props: ['shortcutParts', 'keyShortcuts'],
    template:
      '<div data-testid="app-search" :data-shortcut="shortcutParts.join(\'+\')" :data-aria="keyShortcuts" />',
  },
}));
const mockThemeModeRef = ref<'dark' | 'light' | 'auto'>('dark');
const mockIsLightThemeRef = ref(false);
const mockSetThemeMode = vi.fn();
vi.mock('@/composables/useTheme', () => ({
  useTheme: () => ({
    themeMode: mockThemeModeRef,
    isLightTheme: mockIsLightThemeRef,
    setThemeMode: mockSetThemeMode,
  }),
}));
vi.mock('@/composables/useSupporter', () => ({
  useSupporter: () => mockUseSupporter(),
}));
vi.mock('@/stores/useActivityLogStore', () => ({
  useActivityLogStore: () => ({
    unreadCount: 0,
    hasUnread: false,
    allEntries: [],
    markAllAsRead: vi.fn(),
    clearLog: vi.fn(),
  }),
}));
vi.mock('@/stores/useApp', () => ({
  useAppStore: () => ({
    get winterEnabled() {
      return winterEnabled.value;
    },
    mobileDrawerExpanded: false,
    get drawerRail() {
      return drawerRailRef.value;
    },
    toggleMobileDrawerExpanded: vi.fn(),
    toggleDrawerRail: vi.fn(),
    setMobileDrawerExpanded: vi.fn(),
  }),
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => mockMetadataStore,
}));
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => mockPreferencesStore,
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => mockTarkovStore,
}));
vi.mock('@/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));
mockNuxtImport('useNuxtApp', () => () => ({
  $supabase: mockSupabase,
}));
mockNuxtImport('useSkillCalculation', () => () => mockSkillCalculation);
mockNuxtImport('useToast', () => () => mockToast);
const mountAppBar = async () => {
  const { default: AppBar } = await import('@/shell/AppBar.vue');
  return mount(AppBar, {
    global: {
      stubs: {
        ActivityLogPanel: true,
        AppTooltip: { template: '<span><slot /></span>' },
        GlobalHelpLauncher: true,
        NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
        ProgressSaveStatusIndicator: true,
        SignOutConfirmModal: true,
        UButton: {
          props: ['icon', 'disabled', 'to', 'label'],
          template:
            '<component :is="to ? \'a\' : \'button\'" :href="to" :data-icon="icon" :disabled="disabled || undefined"><slot>{{ label }}</slot></component>',
        },
        UDropdownMenu: {
          props: ['items', 'content', 'modal'],
          methods: {
            selectItem(
              item: { onSelect?: () => void },
              content?: { onCloseAutoFocus?: (event: Event) => void }
            ) {
              item.onSelect?.();
              content?.onCloseAutoFocus?.(new Event('close-auto-focus', { cancelable: true }));
            },
          },
          template:
            '<div data-dropdown-menu :data-modal="String(modal)"><slot /><template v-for="(group, gi) in (items || [])" :key="gi"><button v-for="item in group" :key="item.label" type="button" :data-menu-item="item.label" :data-to="item.to" @click="selectItem(item, content)">{{ item.label }}</button></template></div>',
        },
        UIcon: { props: ['name'], template: '<i :class="name" />' },
        USwitch: {
          props: ['modelValue', 'label'],
          emits: ['update:modelValue'],
          template:
            '<button type="button" role="switch" :aria-checked="String(Boolean(modelValue))" @click="$emit(\'update:modelValue\', !modelValue)">{{ label }}</button>',
        },
        UPopover: {
          props: ['open', 'content'],
          emits: ['update:open'],
          template:
            '<div><div @click="$emit(\'update:open\', !open)"><slot /></div><div v-if="open" role="dialog" @keydown.esc="content?.onEscapeKeyDown?.(); $emit(\'update:open\', false)"><slot name="content" /></div></div>',
        },
      },
    },
  });
};
type AppBarWrapper = Awaited<ReturnType<typeof mountAppBar>>;
const openPreferences = (wrapper: AppBarWrapper) =>
  wrapper.get('[data-testid="app-bar-preferences"]').trigger('click');
const findButton = (wrapper: AppBarWrapper, text: string) =>
  wrapper.findAll('button').find((button) => button.text() === text)!;
const chooseLocale = async (wrapper: AppBarWrapper, name: string) => {
  if (!wrapper.find('[role="dialog"]').exists()) await openPreferences(wrapper);
  const language = wrapper.get('button[aria-controls]');
  if (language.attributes('aria-expanded') === 'false') await language.trigger('click');
  await findButton(wrapper, name).trigger('click');
};
vi.mock('@/shell/AppBarRaidClock.vue', () => ({
  default: { name: 'AppBarRaidClock', template: '<div data-testid="raid-clock-stub" />' },
}));
describe('AppBar raid clock', () => {
  it.each([false, true])(
    'renders in the bar only when enabled on wide viewports (%s)',
    async (enabled) => {
      windowWidthRef.value = 1280;
      mockPreferencesStore.getShowAppBarClock = enabled;
      const wrapper = await mountAppBar();
      await flushPromises();
      expect(wrapper.find('[data-testid="raid-clock-stub"]').exists()).toBe(enabled);
      mockPreferencesStore.getShowAppBarClock = false;
      wrapper.unmount();
    }
  );
  it.each([320, 360, 375, 390, 440])(
    'omits the bar clock at narrow viewport %dpx and shows it inside Preferences when enabled',
    async (width) => {
      windowWidthRef.value = width;
      mockPreferencesStore.getShowAppBarClock = true;
      const wrapper = await mountAppBar();
      await flushPromises();
      expect(wrapper.find('[data-testid="raid-clock-stub"]').exists()).toBe(false);
      if (width < 440) {
        await wrapper.get('[data-menu-item="app_bar.preferences"]').trigger('click');
      } else {
        await openPreferences(wrapper);
      }
      await flushPromises();
      expect(wrapper.get('[role="dialog"]').find('[data-testid="raid-clock-stub"]').exists()).toBe(
        true
      );
      mockPreferencesStore.getShowAppBarClock = false;
      windowWidthRef.value = 1280;
      wrapper.unmount();
    }
  );
  it.each([640, 768, 1280])(
    'shows the clock in the bar at %dpx without duplicating it in Preferences',
    async (width) => {
      windowWidthRef.value = width;
      mockPreferencesStore.getShowAppBarClock = true;
      const wrapper = await mountAppBar();
      await openPreferences(wrapper);
      await flushPromises();
      expect(wrapper.findAll('[data-testid="raid-clock-stub"]')).toHaveLength(1);
      expect(wrapper.get('[role="dialog"]').find('[data-testid="raid-clock-stub"]').exists()).toBe(
        false
      );
      mockPreferencesStore.getShowAppBarClock = false;
      windowWidthRef.value = 1280;
      wrapper.unmount();
    }
  );
  it('toggles the saved raid clock preference from the preferences menu', async () => {
    windowWidthRef.value = 1280;
    mockPreferencesStore.getShowAppBarClock = false;
    mockPreferencesStore.setShowAppBarClock.mockClear();
    const wrapper = await mountAppBar();
    await openPreferences(wrapper);
    await wrapper.get('[data-testid="raid-clock-toggle"]').trigger('click');
    expect(mockPreferencesStore.setShowAppBarClock).toHaveBeenCalledWith(true);
    wrapper.unmount();
  });
});
describe('AppBar locale switching', () => {
  beforeEach(async () => {
    mockMetadataStore = createMetadataStore();
    windowWidthRef.value = 1280;
    localeRef.value = 'en';
    setLocale.mockClear();
    setLocale.mockImplementation(async (value: string) => {
      localeRef.value = value;
    });
    mockMetadataStore.loading = false;
    mockMetadataStore.hideoutLoading = false;
    mockMetadataStore.updateLanguageAndGameMode.mockClear();
    mockMetadataStore.fetchAllData.mockClear();
    mockMetadataStore.fetchAllData.mockResolvedValue(undefined);
    mockPreferencesStore.getStreamerMode = false;
    mockPreferencesStore.getLocaleOverride = 'en';
    mockPreferencesStore.setLocaleOverride.mockClear();
    mockPreferencesStore.setLocaleOverride.mockImplementation((value: string | null) => {
      mockPreferencesStore.getLocaleOverride = value;
    });
    mockSkillCalculation.migrateLegacySkillOffsets.mockClear();
    supporterTierRef.value = null;
    mockUseSupporter.mockClear();
    mockTarkovStore.getCurrentGameMode.mockClear();
    mockTarkovStore.getCurrentGameMode.mockReturnValue('pvp');
    mockTarkovStore.getDisplayName.mockClear();
    mockTarkovStore.getDisplayName.mockReturnValue('');
    mockSupabase.user.id = '';
    mockSupabase.user.displayName = '';
    mockSupabase.user.username = '';
    mockSupabase.user.loggedIn = false;
    mockSupabase.signOut.mockClear();
    mockToast.add.mockClear();
    const { logger } = await import('@/utils/logger');
    (logger.debug as Mock).mockClear();
    (logger.error as Mock).mockClear();
    (logger.warn as Mock).mockClear();
  });
  it('switches locale with setLocale and refreshes language-bound metadata', async () => {
    const wrapper = await mountAppBar();
    await chooseLocale(wrapper, 'Deutsch');
    await flushPromises();
    expect(setLocale).toHaveBeenCalledWith('de');
    expect(mockPreferencesStore.setLocaleOverride).toHaveBeenCalledWith('de');
    expect(mockMetadataStore.updateLanguageAndGameMode).toHaveBeenCalledWith('de');
    expect(mockMetadataStore.fetchAllData).toHaveBeenCalledWith(false, {
      signal: expect.any(AbortSignal),
    });
    expect(mockSkillCalculation.migrateLegacySkillOffsets).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
  it('does not run locale switch flow when selecting the active locale', async () => {
    const wrapper = await mountAppBar();
    await chooseLocale(wrapper, 'English');
    await flushPromises();
    expect(setLocale).not.toHaveBeenCalled();
    expect(mockPreferencesStore.setLocaleOverride).not.toHaveBeenCalled();
    expect(mockMetadataStore.updateLanguageAndGameMode).not.toHaveBeenCalled();
    expect(mockMetadataStore.fetchAllData).not.toHaveBeenCalled();
    expect(mockSkillCalculation.migrateLegacySkillOffsets).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('handles setLocale errors without running metadata refresh side effects', async () => {
    const wrapper = await mountAppBar();
    const localeError = new Error('locale switch failed');
    setLocale.mockRejectedValueOnce(localeError);
    await chooseLocale(wrapper, 'Deutsch');
    await flushPromises();
    expect(setLocale).toHaveBeenCalledWith('de');
    expect(mockPreferencesStore.setLocaleOverride).not.toHaveBeenCalled();
    expect(mockMetadataStore.updateLanguageAndGameMode).not.toHaveBeenCalled();
    expect(mockMetadataStore.fetchAllData).not.toHaveBeenCalled();
    expect(mockSkillCalculation.migrateLegacySkillOffsets).not.toHaveBeenCalled();
    const { logger } = await import('@/utils/logger');
    expect(logger.error).toHaveBeenCalledWith(
      '[LocaleSwitch] Error switching locale:',
      localeError
    );
    wrapper.unmount();
  });
  it('rolls back locale when fetchAllData rejects after setLocale succeeds', async () => {
    const fetchError = new Error('fetch failed');
    const previousLocale = localeRef.value;
    mockMetadataStore.fetchAllData.mockRejectedValueOnce(fetchError);
    const wrapper = await mountAppBar();
    await chooseLocale(wrapper, 'Deutsch');
    await flushPromises();
    expect(setLocale).toHaveBeenNthCalledWith(1, 'de');
    expect(setLocale).toHaveBeenNthCalledWith(2, previousLocale);
    expect(setLocale).toHaveBeenCalledTimes(2);
    expect(mockPreferencesStore.setLocaleOverride.mock.calls.map(([value]) => value)).toEqual([
      'de',
      'en',
    ]);
    expect(mockMetadataStore.updateLanguageAndGameMode.mock.calls.map(([value]) => value)).toEqual([
      'de',
      'en',
    ]);
    expect(mockMetadataStore.fetchAllData).toHaveBeenCalledTimes(2);
    expect(mockPreferencesStore.getLocaleOverride).toBe('en');
    expect(localeRef.value).toBe(previousLocale);
    const { logger } = await import('@/utils/logger');
    expect(logger.error).toHaveBeenCalledWith('[LocaleSwitch] Error switching locale:', fetchError);
    wrapper.unmount();
  });
  it('switches locale through the signed-in account panel', async () => {
    mockSupabase.user.loggedIn = true;
    const wrapper = await mountAppBar();
    await chooseLocale(wrapper, 'Français');
    await flushPromises();
    expect(localeRef.value).toBe('fr');
    expect(findButton(wrapper, 'Français').attributes('aria-pressed')).toBe('true');
  });
  it('disables locale choices until the current switch completes', async () => {
    const pendingFetch = createDeferred<undefined>();
    mockMetadataStore.fetchAllData.mockImplementationOnce(() => pendingFetch.promise);
    const wrapper = await mountAppBar();
    await chooseLocale(wrapper, 'Deutsch');
    await flushPromises();
    expect(findButton(wrapper, 'Français').attributes('disabled')).toBeDefined();
    pendingFetch.resolve(undefined);
    await flushPromises();
    expect(findButton(wrapper, 'Français').attributes('disabled')).toBeUndefined();
    await chooseLocale(wrapper, 'Français');
    await flushPromises();
    expect(localeRef.value).toBe('fr');
  });
});
describe('AppBar account menu', () => {
  beforeEach(() => {
    mockSupabase.user.loggedIn = true;
    mockSupabase.signOut.mockClear();
  });
  it('does not log out when clicking the account trigger button', async () => {
    const wrapper = await mountAppBar();
    const trigger = wrapper.get('button[aria-label="navigation_drawer.account_menu"]');
    await trigger.trigger('click');
    expect(mockSupabase.signOut).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('does not include a duplicate account settings menu item', async () => {
    const wrapper = await mountAppBar();
    await openPreferences(wrapper);
    expect(wrapper.findAll('[role="dialog"] a[href="/settings"]')).toHaveLength(1);
    wrapper.unmount();
  });
  it('logs out when selecting the logout menu item', async () => {
    const wrapper = await mountAppBar();
    await openPreferences(wrapper);
    await findButton(wrapper, 'navigation_drawer.logout').trigger('click');
    await flushPromises();
    expect(mockSupabase.signOut).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
  it('asks for confirmation instead of discarding memory-only progress changes', async () => {
    const status = await import('@/stores/tarkov/progressSaveStatus');
    const { useSignOut } = await import('@/composables/useSignOut');
    status.recordLocalSave(false, 'quota');
    status.setCloudSaveStatus({
      state: 'failed',
      failure: 'offline',
      retryAttempt: 3,
      nextRetryAt: null,
    });
    const wrapper = await mountAppBar();
    await openPreferences(wrapper);
    await findButton(wrapper, 'navigation_drawer.logout').trigger('click');
    await flushPromises();
    expect(mockSupabase.signOut).not.toHaveBeenCalled();
    expect(useSignOut().confirmOpen.value).toBe(true);
    useSignOut().confirmOpen.value = false;
    status.recordLocalSave(true);
    status.resetCloudSaveStatus();
    wrapper.unmount();
  });
  it('signs out without confirmation when pending changes are saved locally', async () => {
    const status = await import('@/stores/tarkov/progressSaveStatus');
    status.recordLocalSave(true);
    status.setCloudSaveStatus({
      state: 'failed',
      failure: 'offline',
      retryAttempt: 3,
      nextRetryAt: null,
    });
    const wrapper = await mountAppBar();
    await openPreferences(wrapper);
    await findButton(wrapper, 'navigation_drawer.logout').trigger('click');
    await flushPromises();
    expect(mockSupabase.signOut).toHaveBeenCalledTimes(1);
    status.resetCloudSaveStatus();
    wrapper.unmount();
  });
});
describe('AppBar workspace and supporter controls', () => {
  beforeEach(() => {
    mockSupabase.user.loggedIn = false;
    mockSupabase.user.avatarUrl = '';
    supporterTierRef.value = null;
    supporterActiveRef.value = false;
    mockThemeModeRef.value = 'dark';
    mockIsLightThemeRef.value = false;
    mockSetThemeMode.mockClear();
  });
  it('hangs the lights below the bar and removes them on opt-out', async ({ onTestFinished }) => {
    const wrapper = await mountAppBar();
    onTestFinished(() => wrapper.unmount());
    winterEnabled.value = true;
    await flushPromises();
    const lights = wrapper.get('header > svg');
    expect(lights.classes()).toEqual(expect.arrayContaining(['top-full', 'pointer-events-none']));
    expect(lights.get('#winter-strand').findAll('use').length).toBeGreaterThan(0);
    winterEnabled.value = false;
    await flushPromises();
    expect(wrapper.find('#winter-strand').exists()).toBe(false);
  });
  it('keeps utilities before the primary Supporter and sign-in actions for guests', async () => {
    const wrapper = await mountAppBar();
    const discord = wrapper.get('[data-testid="app-bar-discord"]');
    expect(discord.attributes('href')).toBe('https://discord.gg/M8nBgA2sT6');
    expect(discord.attributes('target')).toBe('_blank');
    expect(discord.attributes('rel')).toContain('noopener');
    const preferences = wrapper.get('[data-testid="app-bar-preferences"]');
    expect(preferences.attributes('aria-label')).toBe('app_bar.preferences');
    const supporter = wrapper.get('[data-testid="app-bar-supporter"]');
    expect(supporter.text()).toBe('common.supporter');
    const signIn = wrapper.get('[aria-label="app_bar.login_aria"]');
    expect(signIn.attributes('href')).toBe('/login');
    expect(
      discord.element.compareDocumentPosition(supporter.element) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      preferences.element.compareDocumentPosition(supporter.element) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      supporter.element.compareDocumentPosition(signIn.element) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(wrapper.find('global-help-launcher-stub').exists()).toBe(true);
    expect(wrapper.find('[aria-label="common.activity_log"]').exists()).toBe(false);
    expect(wrapper.find('[aria-label="common.more"]').exists()).toBe(false);
    wrapper.unmount();
  });
  it('opens Supporter with the guest notice and closes Preferences', async () => {
    const wrapper = await mountAppBar();
    await openPreferences(wrapper);
    expect(wrapper.text()).toContain('app_bar.local_session');
    await wrapper.get('[data-testid="app-bar-supporter"]').trigger('click');
    expect(wrapper.findAll('[role="dialog"]')).toHaveLength(1);
    expect(wrapper.text()).not.toContain('app_bar.local_session');
    expect(wrapper.text()).toContain('app_bar.supporter_guest');
    expect(wrapper.text()).toContain('app_bar.supporter_cta');
    expect(wrapper.get('[role="dialog"] a').attributes('href')).toBe('/supporter');
    wrapper.unmount();
  });
  it('shows Activity and the earned tier for an active supporter without duplicating Supporter in account links', async () => {
    mockSupabase.user.loggedIn = true;
    supporterTierRef.value = 'chad';
    supporterActiveRef.value = true;
    const wrapper = await mountAppBar();
    const activity = wrapper.get('[aria-label="common.activity_log"]');
    const button = wrapper.get('[data-testid="app-bar-supporter"]');
    const account = wrapper.get('[data-testid="app-bar-preferences"]');
    expect(
      activity.element.compareDocumentPosition(button.element) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      button.element.compareDocumentPosition(account.element) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(button.text()).toBe('Chad');
    await button.trigger('click');
    expect(wrapper.text()).toContain('app_bar.manage_supporter');
    expect(wrapper.text()).not.toContain('app_bar.supporter_cta');
    expect(wrapper.text()).not.toContain('app_bar.supporter_guest');
    await openPreferences(wrapper);
    expect(wrapper.find('[role="dialog"] a[href="/supporter"]').exists()).toBe(false);
    wrapper.unmount();
  });
  it('falls back to the Supporter CTA when a signed-in user has an inactive supporter status', async () => {
    mockSupabase.user.loggedIn = true;
    supporterTierRef.value = 'timmy';
    supporterActiveRef.value = false;
    const wrapper = await mountAppBar();
    const button = wrapper.get('[data-testid="app-bar-supporter"]');
    expect(button.text()).toBe('common.supporter');
    await button.trigger('click');
    expect(wrapper.text()).toContain('app_bar.supporter_cta');
    wrapper.unmount();
  });
  it('closes Activity across sign-out and keeps it closed when a new account signs in', async () => {
    mockSupabase.user.id = 'first-user';
    mockSupabase.user.loggedIn = true;
    const wrapper = await mountAppBar();
    await wrapper.get('[aria-label="common.activity_log"]').trigger('click');
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
    mockSupabase.user.loggedIn = false;
    await flushPromises();
    mockSupabase.user.id = 'second-user';
    mockSupabase.user.loggedIn = true;
    await flushPromises();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    await openPreferences(wrapper);
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
    mockSupabase.user.id = 'third-user';
    await flushPromises();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    wrapper.unmount();
  });
  it('confirms Light before applying it from an Auto session resolving to dark', async () => {
    mockThemeModeRef.value = 'auto';
    const wrapper = await mountAppBar();
    await openPreferences(wrapper);
    await findButton(wrapper, 'settings.appearance.theme_light').trigger('click');
    expect(mockSetThemeMode).not.toHaveBeenCalled();
    await findButton(wrapper, 'common.cancel').trigger('click');
    expect(wrapper.text()).not.toContain('app_bar.confirm_light');
    await findButton(wrapper, 'settings.appearance.theme_light').trigger('click');
    await findButton(wrapper, 'app_bar.switch_to_light').trigger('click');
    expect(mockSetThemeMode).toHaveBeenCalledWith('light', { transition: true });
    wrapper.unmount();
  });
  it('preserves the configured search shortcut', async () => {
    const wrapper = await mountAppBar();
    expect(wrapper.get('[data-testid="app-search"]').attributes()).toMatchObject({
      'data-shortcut': 'Ctrl+K',
      'data-aria': 'Control+K',
    });
    wrapper.unmount();
  });
  describe('signed-in account trigger', () => {
    beforeEach(() => {
      mockSupabase.user.loggedIn = true;
    });
    it('falls back to default avatar when avatar image fails to load', async () => {
      mockSupabase.user.avatarUrl = 'https://example.com/broken.jpg';
      const wrapper = await mountAppBar();
      const img = wrapper.find('button[aria-label="navigation_drawer.account_menu"] img');
      expect(img.exists()).toBe(true);
      expect(img.attributes('src')).toBe('https://example.com/broken.jpg');
      await img.trigger('error');
      await flushPromises();
      expect(img.attributes('src')).toBe('/img/default-avatar.svg');
      wrapper.unmount();
    });
    it('exposes the full display name as a title attribute on the truncated account label', async () => {
      const displayName = 'A'.repeat(40);
      mockTarkovStore.getDisplayName.mockReturnValue(displayName);
      const wrapper = await mountAppBar();
      const nameSpan = wrapper.get('button[aria-label="navigation_drawer.account_menu"] span');
      expect(nameSpan.attributes('title')).toBe(displayName);
      expect(nameSpan.classes()).toContain('truncate');
      wrapper.unmount();
    });
  });
  it('collapses utility controls into More on 320px viewports while keeping Supporter and account actions accessible', async () => {
    windowWidthRef.value = 320;
    const wrapper = await mountAppBar();
    expect(wrapper.find('[data-testid="app-bar-discord"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="app-bar-preferences"]').exists()).toBe(false);
    expect(wrapper.find('[aria-label="common.more"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="app-bar-supporter"]').exists()).toBe(true);
    expect(wrapper.find('[aria-label="app_bar.login_aria"]').exists()).toBe(true);
    await wrapper.get('[data-menu-item="app_bar.preferences"]').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('app_bar.local_session');
    const moreButton = wrapper.get('button[aria-label="common.more"]').element as HTMLButtonElement;
    const focusSpy = vi.spyOn(moreButton, 'focus');
    await wrapper.get('[role="dialog"]').trigger('keydown', { key: 'Escape' });
    expect(focusSpy).toHaveBeenCalledTimes(1);
    mockSupabase.user.loggedIn = true;
    await flushPromises();
    expect(wrapper.find('[aria-label="common.activity_log"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="app-bar-preferences"]').exists()).toBe(true);
    await wrapper.get('[data-menu-item="common.activity_log"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
    await wrapper.get('[role="dialog"]').trigger('keydown', { key: 'Escape' });
    expect(focusSpy).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });
});
