import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, reactive, ref } from 'vue';
import GlobalHelpLauncher from '@/components/ui/GlobalHelpLauncher.vue';
import type { PageHelpKey } from '@/composables/usePageHelpContent';
const route = reactive({ path: '/' });
const createGuideState = () => {
  const isOpen = ref(false);
  return {
    isOpen,
    open: vi.fn(() => {
      isOpen.value = true;
    }),
    close: vi.fn(() => {
      isOpen.value = false;
    }),
    toggle: vi.fn(),
    consumeRestoreFocusOnClose: vi.fn(() => true),
  };
};
const guideStates = new Map<PageHelpKey, ReturnType<typeof createGuideState>>();
const guideState = (key: PageHelpKey) => guideStates.get(key)!;
mockNuxtImport('useRoute', () => () => route);
mockNuxtImport('useToast', () => () => ({ add: vi.fn() }));
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key, te: () => false }));
mockNuxtImport('usePageHelpContent', () => () => ({
  getPageHelpContent: (key: PageHelpKey) => ({ hintDescription: `${key} hint` }),
}));
mockNuxtImport('usePageHelpState', () => (key: PageHelpKey) => {
  if (!guideStates.has(key)) guideStates.set(key, createGuideState());
  return guideState(key);
});
const UNAVAILABLE =
  'A page-specific guide is not wired up here yet. Use onboarding for the main setup flow.';
const mountLauncher = () =>
  mountSuspended(GlobalHelpLauncher, {
    attachTo: document.body,
    global: {
      stubs: {
        AppTooltip: { template: '<div><slot /></div>' },
        NuxtLink: { emits: ['click'], template: '<a @click="$emit(\'click\')"><slot /></a>' },
        UButton: { inheritAttrs: false, template: '<button v-bind="$attrs"><slot /></button>' },
        UIcon: true,
        UPopover: { template: '<div><slot /><slot name="content" /></div>' },
      },
    },
  });
const pageGuideButton = (wrapper: Awaited<ReturnType<typeof mountLauncher>>) =>
  wrapper.findAll('button').find((button) => button.text().includes('How to use this page'))!;
describe('GlobalHelpLauncher', () => {
  beforeEach(() => {
    guideStates.clear();
    route.path = '/';
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });
  it.each([
    ['/', 'dashboard'],
    ['/dashboard', 'dashboard'],
    ['/dashboard/overview', 'dashboard'],
    ['/dashboard-legacy', 'dashboard'],
    ['/tasks', 'tasks'],
    ['/tasks/maps/', 'tasks'],
    ['/traders/tasks', 'tasks'],
    ['/needed-items', 'needed_items'],
    ['/needed-items/barter', 'needed_items'],
    ['/hideout', 'hideout'],
    ['/hideout/stations', 'hideout'],
  ] as const)('opens the %s page guide for %s', async (path, key) => {
    route.path = path;
    const wrapper = await mountLauncher();
    const button = pageGuideButton(wrapper);
    expect(button.attributes('disabled')).toBeUndefined();
    expect(button.text()).toContain(`${key} hint`);
    await button.trigger('click');
    expect(guideState(key).open).toHaveBeenCalledOnce();
    for (const state of guideStates.values()) {
      expect(state.close).toHaveBeenCalledWith({ restoreFocus: false });
    }
    wrapper.unmount();
  });
  it.each(['/settings', '/maps', '/neededitems', '/team'])(
    'offers no page guide on %s',
    async (path) => {
      route.path = path;
      const wrapper = await mountLauncher();
      const button = pageGuideButton(wrapper);
      expect(button.attributes('disabled')).toBeDefined();
      expect(button.text()).toContain(UNAVAILABLE);
      wrapper.unmount();
    }
  );
  it('returns focus to the help button when a guide closes and asks for it', async () => {
    route.path = '/hideout';
    const wrapper = await mountLauncher();
    await pageGuideButton(wrapper).trigger('click');
    await nextTick();
    const helpButton = wrapper.get('button[id^="global-help-button-"]').element as HTMLElement;
    expect(document.activeElement).not.toBe(helpButton);
    guideState('hideout').isOpen.value = false;
    await nextTick();
    await nextTick();
    expect(guideState('hideout').consumeRestoreFocusOnClose).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(helpButton);
    wrapper.unmount();
  });
  it('keeps focus where it is when the closing guide declines focus restoration', async () => {
    route.path = '/hideout';
    const wrapper = await mountLauncher();
    guideState('hideout').consumeRestoreFocusOnClose.mockReturnValue(false);
    guideState('hideout').isOpen.value = true;
    await nextTick();
    expect(guideState('hideout').consumeRestoreFocusOnClose).not.toHaveBeenCalled();
    guideState('hideout').isOpen.value = false;
    await nextTick();
    await nextTick();
    expect(guideState('hideout').consumeRestoreFocusOnClose).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(document.body);
    wrapper.unmount();
  });
  it('does not restore focus when leaving for a page without a guide', async () => {
    route.path = '/hideout';
    const wrapper = await mountLauncher();
    guideState('hideout').isOpen.value = true;
    await nextTick();
    route.path = '/settings';
    await nextTick();
    await nextTick();
    expect(guideState('hideout').close).toHaveBeenCalledWith({ restoreFocus: false });
    for (const state of guideStates.values()) {
      expect(state.consumeRestoreFocusOnClose).not.toHaveBeenCalled();
    }
    wrapper.unmount();
  });
});
