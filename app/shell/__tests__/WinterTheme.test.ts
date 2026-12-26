// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount, shallowMount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { describe, expect, it, vi } from 'vitest';
import { nextTick, reactive } from 'vue';
import DefaultLayout from '@/layouts/default.vue';
import NavDrawer from '@/shell/NavDrawer.vue';
import WinterForest from '@/shell/WinterForest.vue';
import WinterHat from '@/shell/WinterHat.vue';
import WinterSnow from '@/shell/WinterSnow.vue';
import { useAppStore } from '@/stores/useApp';
const route = reactive({ path: '/tasks' });
mockNuxtImport('useRoute', () => () => route);
mockNuxtImport('useHead', () => () => undefined);
mockNuxtImport('useSharedBreakpoints', () => () => ({ belowMd: ref(false) }));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({ getCurrentGameMode: () => 'pvp' }),
}));
vi.mock('vue-i18n', async (original) => ({
  ...(await original<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}));
describe('winter decorations', () => {
  it('keeps the switch accessible in the compact drawer and updates the logo', async () => {
    setActivePinia(createPinia());
    const app = useAppStore();
    const drawer = mount(NavDrawer, {
      global: {
        stubs: {
          AppTooltip: { inheritAttrs: false, template: '<slot />' },
          DrawerGameSettings: true,
          DrawerLevel: true,
          DrawerLinks: true,
          NuxtImg: true,
          NuxtLink: { template: '<a><slot /></a>' },
          UIcon: true,
        },
      },
    });
    const toggle = drawer.get('button[role="switch"]');
    expect(toggle.text()).toContain('settings.appearance.winter');
    expect(toggle.find('.bg-switch-on').exists()).toBe(true);
    expect(drawer.findComponent(WinterForest).exists()).toBe(true);
    await toggle.trigger('click');
    expect(app.winterEnabled).toBe(false);
    expect(toggle.find('.bg-switch-off').exists()).toBe(true);
    expect(drawer.findComponent(WinterForest).exists()).toBe(false);
    expect(drawer.findComponent(WinterHat).exists()).toBe(false);
    app.toggleDrawerRail();
    await nextTick();
    expect(toggle.attributes('aria-label')).toBe('settings.appearance.winter');
    expect(toggle.attributes('aria-checked')).toBe('false');
    await toggle.trigger('click');
    expect(toggle.attributes('aria-checked')).toBe('true');
    expect(drawer.getComponent(WinterHat).props('compact')).toBe(true);
    expect(drawer.findComponent(WinterForest).exists()).toBe(false);
    drawer.unmount();
  });
  it('keeps snow decorative and disables it for reduced motion', () => {
    const snow = mount(WinterSnow, { global: { stubs: { UIcon: true } } });
    expect(snow.attributes('aria-hidden')).toBe('true');
    expect(snow.classes()).toContain('pointer-events-none');
    expect(snow.classes()).toContain('motion-reduce:hidden');
    expect(snow.element.children.length).toBeGreaterThan(0);
  });
  it('drops snowfall on the map view without changing the winter preference', async () => {
    setActivePinia(createPinia());
    const app = useAppStore();
    app.winterEnabled = true;
    route.path = '/tasks';
    const layout = shallowMount(DefaultLayout, {
      global: { stubs: { ClientOnly: { template: '<slot />' } } },
    });
    const hasSnow = () => layout.findComponent(WinterSnow).exists();
    expect(hasSnow()).toBe(true);
    route.path = '/tasks/maps';
    await nextTick();
    expect(hasSnow()).toBe(false);
    expect(app.winterEnabled).toBe(true);
    route.path = '/tasks/graph';
    await nextTick();
    expect(hasSnow()).toBe(true);
    app.winterEnabled = false;
    await nextTick();
    expect(hasSnow()).toBe(false);
    layout.unmount();
  });
  it('fades flakes individually instead of masking the animated layer', () => {
    const snow = mount(WinterSnow, { global: { stubs: { UIcon: true } } });
    expect(snow.classes().filter((name) => name.startsWith('mask-'))).toEqual([]);
    for (const flake of snow.element.children) {
      expect((flake as HTMLElement).style.getPropertyValue('--flake-opacity')).not.toBe('');
    }
  });
});
