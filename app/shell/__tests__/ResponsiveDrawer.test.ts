// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import DashboardSeasonBanner from '@/features/dashboard/DashboardSeasonBanner.vue';
import DefaultLayout from '@/layouts/default.vue';
import { useAppStore } from '@/stores/useApp';
const belowMd = ref(false);
mockNuxtImport('useHead', () => vi.fn());
mockNuxtImport('useRoute', () => () => ({ path: '/tasks' }));
// The layout preloads this module on the client even when its rendered banner is stubbed.
vi.mock('@/components/analytics/AnalyticsConsentBanner.vue', () => ({
  default: { render: () => null },
}));
vi.mock('@/composables/useSharedBreakpoints', () => ({
  useSharedBreakpoints: () => ({ belowMd }),
}));
vi.mock('@/composables/useScrollRoot', () => ({
  useScrollRoot: () => ({ usesWindowScroll: ref(false) }),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({ getCurrentGameMode: () => 'pvp' }),
}));
vi.mock('vue-i18n', async (original) => ({
  ...(await original<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}));
const mountShell = async () => {
  belowMd.value = false;
  const pinia = createPinia();
  const app = useAppStore(pinia);
  app.drawerRail = false;
  app.winterEnabled = false;
  const wrapper = mount(DefaultLayout, {
    global: {
      plugins: [pinia],
      stubs: {
        AnalyticsConsentBanner: true,
        AppBar: { template: '<header data-testid="app-bar" />' },
        AppFooter: true,
        BackToTop: true,
        ClientOnly: { template: '<slot />' },
        DashboardSeasonBanner: true,
        DrawerGameSettings: true,
        DrawerLevel: true,
        DrawerLinks: { props: ['isCollapsed'], template: '<span v-if="!isCollapsed">Tasks</span>' },
        NuxtImg: true,
        NuxtLink: { template: '<a><slot /></a>' },
        OlderTabRecoveryNotice: true,
        SeasonPassNotice: true,
        PromotedTwitchEmbed: true,
        PwaUpdateBanner: true,
        UIcon: true,
        WinterToggle: true,
      },
    },
  });
  await nextTick();
  // The layout also starts a client-side preload outside the Vue render cycle.
  await vi.dynamicImportSettled();
  return { app, wrapper };
};
describe('responsive shell drawer', () => {
  it('puts the season banner directly under the app bar outside the dashboard', async () => {
    const { wrapper } = await mountShell();
    const banner = wrapper.getComponent(DashboardSeasonBanner);
    expect(wrapper.get('main').element.firstElementChild).toBe(banner.element);
    wrapper.unmount();
  });
  it('switches drawer width, shell offsets and labels without a geometry transition', async () => {
    const { wrapper } = await mountShell();
    const nav = wrapper.get('nav');
    const main = wrapper.get('main');
    const bar = wrapper.get<HTMLElement>('[data-testid="app-bar"]');
    expect(nav.element.style.width).toBe('224px');
    expect(main.element.style.marginLeft).toBe('224px');
    expect(nav.text()).toContain('Tasks');
    belowMd.value = true;
    await nextTick();
    expect(nav.element.style.width).toBe('64px');
    expect(main.element.style.marginLeft).toBe('64px');
    expect(nav.text()).not.toContain('Tasks');
    expect(nav.classes()).not.toContain('transition-all');
    expect(main.classes()).not.toContain('transition-all');
    expect(bar.classes().join(' ')).not.toContain('transition-[left]');
    expect(bar.element.style.left).toBe('64px');
    wrapper.unmount();
  });
  it('opens the mobile drawer over the icon rail and keeps the desktop preference', async () => {
    const { app, wrapper } = await mountShell();
    const nav = wrapper.get('nav');
    const main = wrapper.get('main');
    const backdrop = 'button[aria-label="navigation_drawer.close_menu"]';
    belowMd.value = true;
    await nextTick();
    app.toggleMobileDrawerExpanded();
    await nextTick();
    expect(main.element.style.marginLeft).toBe('64px');
    expect(nav.element.style.width).toBe('224px');
    expect(nav.text()).toContain('Tasks');
    expect(wrapper.find(backdrop).exists()).toBe(true);
    belowMd.value = false;
    await nextTick();
    expect(wrapper.find(backdrop).exists()).toBe(false);
    expect(app.mobileDrawerExpanded).toBe(false);
    expect(app.drawerRail).toBe(false);
    expect(main.element.style.marginLeft).toBe('224px');
    expect(nav.text()).toContain('Tasks');
    wrapper.unmount();
  });
});
