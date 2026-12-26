// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import {
  SEASON_TWO_ANNOUNCEMENT_URL,
  SEASON_TWO_ESTIMATE_EARLIEST_UTC,
  SEASON_TWO_ESTIMATE_LATEST_UTC,
  SEASON_TWO_PLANNER_PATH,
} from '@/features/dashboard/seasonTwoBanner';
import { GAME_MODES, type GameMode } from '@/utils/constants';
import { STORAGE_KEYS } from '@/utils/storageKeys';
const { switchMode, seasonConfig } = vi.hoisted(() => ({
  switchMode: vi.fn(),
  seasonConfig: {
    activeSeasonNumber: 1,
    trackingGameModes: ['pvp', 'pve'] as GameMode[],
  },
}));
const currentGameMode = ref<GameMode>('pvp');
const dataLoading = ref(false);
vi.mock('@/utils/constants', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/constants')>();
  return {
    ...actual,
    get ACTIVE_SEASON_NUMBER() {
      return seasonConfig.activeSeasonNumber;
    },
    get TRACKING_GAME_MODES() {
      return seasonConfig.trackingGameModes;
    },
  };
});
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    getCurrentGameMode: () => currentGameMode.value,
  }),
}));
vi.mock('@/composables/useGameModeSwitch', () => ({
  useGameModeSwitch: () => ({
    dataLoading,
    switchMode,
  }),
}));
mockNuxtImport('useI18n', () => () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));
const mountBanner = async () => {
  const { default: Banner } = await import('@/features/dashboard/DashboardSeasonBanner.vue');
  return mount(Banner, {
    global: {
      stubs: {
        UButton: {
          props: ['to', 'href', 'target', 'rel', 'ariaLabel', 'disabled', 'icon', 'trailingIcon'],
          template:
            '<component :is="href ? \'a\' : \'button\'" :href="href" :target="target" :rel="rel" :data-to="to" :aria-label="ariaLabel" :disabled="disabled" @click="$emit(\'click\')"><slot /></component>',
        },
        UIcon: {
          props: ['name'],
          template: '<span :data-icon="name" v-bind="$attrs" />',
        },
      },
    },
  });
};
afterEach(() => {
  localStorage.clear();
  currentGameMode.value = GAME_MODES.PVP;
  dataLoading.value = false;
  seasonConfig.activeSeasonNumber = 1;
  seasonConfig.trackingGameModes = [GAME_MODES.PVP, GAME_MODES.PVE];
  switchMode.mockReset();
  vi.useRealTimers();
});
describe('DashboardSeasonBanner', () => {
  it('renders maintenance countdown, decorative holiday greeting, and links during maintenance', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T07:45:34.000Z'));
    const wrapper = await mountBanner();
    const region = wrapper.get('[data-testid="dashboard-season-banner"]');
    expect(region.attributes('aria-label')).toBe(
      'page.dashboard.season_banner.region_label_holiday'
    );
    const countdown = wrapper.get('[data-testid="dashboard-season-countdown"]');
    expect(countdown.attributes('datetime')).toBe(SEASON_TWO_ESTIMATE_LATEST_UTC);
    expect(countdown.text()).toContain('page.dashboard.season_banner.countdown_hours');
    expect(countdown.text()).toContain('"hours":8,"minutes":15');
    const greeting = wrapper.get('[data-testid="dashboard-holiday-greeting"]');
    expect(greeting.element.tagName).toBe('SPAN');
    expect(greeting.find('button, a').exists()).toBe(false);
    expect(greeting.find('[data-icon="i-mdi-pine-tree"]').attributes('aria-hidden')).toBe('true');
    expect(greeting.find('[data-icon="i-mdi-gift-outline"]').attributes('aria-hidden')).toBe(
      'true'
    );
    const announcement = wrapper.get('[data-testid="dashboard-season-announcement"]');
    expect(announcement.attributes('href')).toBe(SEASON_TWO_ANNOUNCEMENT_URL);
    expect(announcement.attributes('rel')).toBe('noopener noreferrer');
    expect(wrapper.get('[data-testid="dashboard-season-planner"]').attributes('data-to')).toBe(
      SEASON_TWO_PLANNER_PATH
    );
    wrapper.unmount();
  });
  it.each(Object.values(GAME_MODES))(
    'shows the countdown and local finish window in %s mode',
    async (mode) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-26T09:00:00.000Z'));
      currentGameMode.value = mode;
      const local = (iso: string) =>
        new Date(iso).toLocaleString(undefined, {
          weekday: 'short',
          hour: 'numeric',
          minute: '2-digit',
        });
      const wrapper = await mountBanner();
      expect(wrapper.get('[data-testid="dashboard-season-countdown"]').text()).toContain(
        '"hours":7,"minutes":0'
      );
      expect(wrapper.text()).toContain(
        JSON.stringify({
          earliest: local(SEASON_TWO_ESTIMATE_EARLIEST_UTC),
          latest: local(SEASON_TWO_ESTIMATE_LATEST_UTC),
        })
      );
      wrapper.unmount();
    }
  );
  it('drops the countdown without going negative when the estimate passes', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T15:59:30.000Z'));
    const wrapper = await mountBanner();
    expect(wrapper.find('[data-testid="dashboard-season-countdown"]').exists()).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    await nextTick();
    expect(wrapper.find('[data-testid="dashboard-season-countdown"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('page.dashboard.season_banner.awaiting_title');
    expect(wrapper.text()).toContain('page.dashboard.season_banner.awaiting_body');
    wrapper.unmount();
  });
  it('hides holiday greeting at Dec 27 UTC and unmounts completely after sunset', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-27T00:00:00.000Z'));
    const wrapper = await mountBanner();
    const region = wrapper.get('[data-testid="dashboard-season-banner"]');
    expect(region.attributes('aria-label')).toBe('page.dashboard.season_banner.region_label');
    expect(wrapper.find('[data-testid="dashboard-holiday-greeting"]').exists()).toBe(false);
    wrapper.unmount();
    vi.setSystemTime(new Date('2026-12-29T00:00:00.000Z'));
    const expiredWrapper = await mountBanner();
    expect(expiredWrapper.find('[data-testid="dashboard-season-banner"]').exists()).toBe(false);
    expiredWrapper.unmount();
  });
  it('renders nothing before maintenance starts', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T06:59:59.000Z'));
    const wrapper = await mountBanner();
    expect(wrapper.find('[data-testid="dashboard-season-banner"]').exists()).toBe(false);
    wrapper.unmount();
  });
  it('persists dismissal and orders dismiss left of primary actions', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T09:00:00.000Z'));
    const wrapper = await mountBanner();
    const actionNodes = wrapper.findAll(
      '[data-testid="dashboard-season-banner-dismiss"], [data-testid="dashboard-season-announcement"], [data-testid="dashboard-season-planner"]'
    );
    expect(actionNodes.map((node) => node.attributes('data-testid'))).toEqual([
      'dashboard-season-banner-dismiss',
      'dashboard-season-announcement',
      'dashboard-season-planner',
    ]);
    const dismissButton = wrapper.get('[data-testid="dashboard-season-banner-dismiss"]');
    expect(dismissButton.attributes('aria-label')).toBe(
      'page.dashboard.season_banner.dismiss_label'
    );
    await dismissButton.trigger('click');
    expect(localStorage.getItem(STORAGE_KEYS.seasonTwoBannerDismissed)).toBe('pre_launch');
    expect(wrapper.find('[data-testid="dashboard-season-banner"]').exists()).toBe(false);
    wrapper.unmount();
  });
  it('links to Seasonal switch and planner when Season 2 is active and enabled', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T18:00:00.000Z'));
    seasonConfig.activeSeasonNumber = 2;
    seasonConfig.trackingGameModes = [GAME_MODES.PVP, GAME_MODES.PVE, GAME_MODES.SEASONAL];
    const wrapper = await mountBanner();
    expect(wrapper.text()).toContain('page.dashboard.season_banner.active_title');
    expect(wrapper.find('[data-testid="dashboard-season-announcement"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="dashboard-season-planner"]').attributes('data-to')).toBe(
      SEASON_TWO_PLANNER_PATH
    );
    await wrapper.get('[data-testid="dashboard-season-switch"]').trigger('click');
    expect(switchMode).toHaveBeenCalledWith(GAME_MODES.SEASONAL);
    wrapper.unmount();
  });
});
