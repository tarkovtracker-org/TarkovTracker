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
          DrawerLinks: true,
          DrawerProfile: true,
          NuxtImg: true,
          NuxtLink: { template: '<a><slot /></a>' },
          UIcon: true,
        },
      },
    });
    const toggle = drawer.get('button[role="switch"]');
    expect(toggle.text()).toContain('settings.appearance.winter');
    expect(toggle.text()).toContain('common.on');
    // The forest sits behind the logo row; in the drawer's flow it would add height and scroll.
    const forest = drawer.getComponent(WinterForest);
    expect(
      forest.element.nextElementSibling?.contains(drawer.getComponent(WinterHat).element)
    ).toBe(true);
    expect(forest.classes()).toEqual(expect.arrayContaining(['absolute', 'top-0', '-z-10']));
    expect(drawer.get('a > span:last-child').classes()).toContain('text-white');
    await toggle.trigger('click');
    expect(app.winterEnabled).toBe(false);
    expect(toggle.text()).toContain('common.off');
    expect(drawer.findComponent(WinterForest).exists()).toBe(false);
    expect(drawer.findComponent(WinterHat).exists()).toBe(false);
    expect(drawer.get('a > span:last-child').classes()).toContain('text-highlighted');
    app.toggleDrawerRail();
    await nextTick();
    expect(toggle.attributes('aria-label')).toBe('settings.appearance.winter');
    expect(toggle.attributes('aria-checked')).toBe('false');
    await toggle.trigger('click');
    expect(toggle.attributes('aria-checked')).toBe('true');
    expect(drawer.findComponent(WinterHat).exists()).toBe(true);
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
