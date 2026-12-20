import { mountSuspended } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it } from 'vitest';
import MapRaidMarkerSettings from '@/features/maps/MapRaidMarkerSettings.vue';
const STORAGE_KEY = 'map_raid_marker_appearance';
describe('map position marker preferences', () => {
  beforeEach(() => localStorage.removeItem(STORAGE_KEY));
  it('updates the style and size, remembers both, and resets them', async () => {
    const wrapper = await mountSuspended(MapRaidMarkerSettings);
    const button = (label: string) =>
      wrapper.findAll('button').find((item) => item.text() === label)!;
    expect(button('Standard').attributes('aria-pressed')).toBe('true');
    await button('Arrow only').trigger('click');
    await wrapper.get('input[type="range"]').setValue('75');
    expect(wrapper.get('input[type="range"]').attributes('aria-valuetext')).toBe('75%');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual({ style: 'arrow', size: 75 });
    wrapper.unmount();
    const reopened = await mountSuspended(MapRaidMarkerSettings);
    expect(reopened.text()).toContain('75%');
    expect(
      reopened
        .findAll('button')
        .find((item) => item.text() === 'Arrow only')
        ?.attributes('aria-pressed')
    ).toBe('true');
    await reopened
      .findAll('button')
      .find((item) => item.text() === 'Reset marker')!
      .trigger('click');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual({
      style: 'standard',
      size: 100,
    });
    reopened.unmount();
  });
  it('bounds corrupt saved settings without changing the default style', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ style: 'unknown', size: 999 }));
    const wrapper = await mountSuspended(MapRaidMarkerSettings);
    expect(wrapper.get('input[type="range"]').attributes('aria-valuetext')).toBe('140%');
    expect(
      wrapper
        .findAll('button')
        .find((item) => item.text() === 'Standard')
        ?.attributes('aria-pressed')
    ).toBe('true');
    wrapper.unmount();
  });
});
