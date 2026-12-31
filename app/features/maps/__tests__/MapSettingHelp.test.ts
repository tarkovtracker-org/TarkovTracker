import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import MapSettingHelp from '@/features/maps/MapSettingHelp.vue';
const HELP = 'Moves the map to your position.';
const isShown = () => document.body.textContent?.includes(HELP) ?? false;
const mountHelp = async () => {
  const wrapper = await mountSuspended(MapSettingHelp, {
    attachTo: document.body,
    props: { name: 'Center on new screenshots', lines: [HELP] },
  });
  return { wrapper, button: wrapper.get('[data-testid="map-setting-help"]') };
};
describe('MapSettingHelp', () => {
  it('names the setting it explains', async () => {
    const { wrapper, button } = await mountHelp();
    expect(button.attributes('aria-label')).toContain('Center on new screenshots');
    expect(isShown()).toBe(false);
    wrapper.unmount();
  });
  it('opens with a tap or click and closes with the next one', async () => {
    const { wrapper, button } = await mountHelp();
    await button.trigger('click');
    await vi.waitFor(() => expect(isShown()).toBe(true));
    await button.trigger('click');
    await vi.waitFor(() => expect(isShown()).toBe(false));
    wrapper.unmount();
  });
  it('stays open after a press that focuses the button before clicking it', async () => {
    const { wrapper, button } = await mountHelp();
    const element = button.element as HTMLElement;
    const matches = vi.spyOn(element, 'matches').mockReturnValue(false);
    element.focus();
    await nextTick();
    expect(isShown()).toBe(false);
    await button.trigger('click');
    await vi.waitFor(() => expect(isShown()).toBe(true));
    matches.mockRestore();
    wrapper.unmount();
  });
  it('opens on keyboard focus and closes when focus moves on', async () => {
    const { wrapper, button } = await mountHelp();
    const element = button.element as HTMLElement;
    const matches = vi.spyOn(element, 'matches').mockReturnValue(true);
    element.focus();
    await nextTick();
    await vi.waitFor(() => expect(isShown()).toBe(true));
    element.blur();
    await vi.waitFor(() => expect(isShown()).toBe(false));
    matches.mockRestore();
    wrapper.unmount();
  });
});
