import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import MapHelpButton from '@/features/maps/MapHelpButton.vue';
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}));
const UPopover = {
  name: 'UPopover',
  props: ['open'],
  emits: ['update:open'],
  template: '<div><slot /><slot v-if="open" name="content" /></div>',
};
const mountHelp = async () => {
  const wrapper = mount(MapHelpButton, {
    attachTo: document.body,
    props: {
      hasMultipleFloors: false,
      resizable: true,
      inputPreferences: {} as never,
    },
    global: {
      stubs: {
        AppTooltip: { template: '<div><slot /></div>' },
        UIcon: true,
        UPopover,
        MapHelpContent: { template: '<div data-testid="map-help"><button>x</button></div>' },
      },
    },
  });
  const popover = wrapper.getComponent(UPopover);
  popover.vm.$emit('update:open', true);
  await nextTick();
  const close = async () => {
    popover.vm.$emit('update:open', false);
    await nextTick();
    await nextTick();
  };
  return { wrapper, close };
};
describe('MapHelpButton', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
  });
  it('returns focus to its button when help closes', async () => {
    const { wrapper, close } = await mountHelp();
    wrapper.get<HTMLElement>('[data-testid="map-help"] button').element.focus();
    await close();
    expect(document.activeElement).toBe(wrapper.get('[data-testid="map-help-toggle"]').element);
    wrapper.unmount();
  });
  it('leaves focus on a control the user moved to', async () => {
    const { wrapper, close } = await mountHelp();
    const other = document.body.appendChild(document.createElement('button'));
    other.focus();
    await close();
    expect(document.activeElement).toBe(other);
    wrapper.unmount();
  });
});
