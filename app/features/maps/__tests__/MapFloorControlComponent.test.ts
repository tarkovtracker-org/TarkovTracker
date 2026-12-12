import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it } from 'vitest';
import { nextTick } from 'vue';
import maps from '@/data/maps.json';
import MapFloorControl from '@/features/maps/MapFloorControl.vue';
const stubs = { AppTooltip: { template: '<slot />' } };
describe('MapFloorControl', () => {
  it('lists every floor as a button and marks the selected one', async () => {
    const floors = ['Ground_Level', '2nd Floor', '3rd Floor', 'Garage'];
    const wrapper = await mountSuspended(MapFloorControl, {
      props: { floors, selectedFloor: '2nd Floor' },
      global: { stubs },
    });
    const buttons = wrapper.get('[data-testid="map-floor-list"]').findAll('button');
    expect(buttons.map((button) => button.text())).toEqual([
      'Ground Level',
      '2nd Floor',
      '3rd Floor',
      'Garage',
    ]);
    expect(buttons.map((button) => button.attributes('aria-pressed'))).toEqual([
      'false',
      'true',
      'false',
      'false',
    ]);
    await buttons[3]!.trigger('click');
    expect(wrapper.emitted('select')).toEqual([['Garage']]);
    wrapper.unmount();
  });
  it('scrolls a floor chosen elsewhere into view', async () => {
    const scrolled: string[] = [];
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      scrolled.push(this.textContent?.trim() ?? '');
    };
    try {
      const { floors, floorGroups } = maps.icebreaker.tile;
      const wrapper = await mountSuspended(MapFloorControl, {
        props: { floors, groups: floorGroups, selectedFloor: 'Infirmary' },
        global: { stubs },
      });
      await wrapper.setProps({ selectedFloor: 'Bridge Roof' });
      await nextTick();
      expect(scrolled.at(-1)).toBe('Bridge Roof');
      wrapper.unmount();
    } finally {
      HTMLElement.prototype.scrollIntoView = original;
    }
  });
});
describe('Icebreaker floor picker', () => {
  it('shows the selected group and follows floor changes from the map', async () => {
    const { floors, floorGroups } = maps.icebreaker.tile;
    const wrapper = await mountSuspended(MapFloorControl, {
      props: { floors, groups: floorGroups, selectedFloor: 'Infirmary' },
      global: { stubs },
    });
    const [main, engine] = wrapper.get('[role="group"]').findAll('button');
    expect(main?.text()).toBe('Main Decks');
    expect(main?.attributes('aria-pressed')).toBe('true');
    expect(engine?.text()).toBe('Engine Room');
    const list = () => wrapper.get('[data-testid="map-floor-list"]').findAll('button');
    const listed = () => list().map((button) => button.text());
    const label = (floor: string) => floor.replace(/_/g, ' ');
    expect(listed()).toEqual(floorGroups[0]?.floors.map(label));
    expect(wrapper.find('select').exists()).toBe(false);
    await engine?.trigger('click');
    expect(wrapper.emitted('select')).toEqual([['Engine Room']]);
    await wrapper.setProps({ selectedFloor: 'Engine Room' });
    expect(engine?.attributes('aria-pressed')).toBe('true');
    expect(listed()).toEqual(floorGroups[1]?.floors.map(label));
    await engine?.trigger('click');
    expect(wrapper.emitted('select')).toHaveLength(1);
    const fuelPumps = list().find((button) => button.text() === 'Fuel Pumps');
    await fuelPumps?.trigger('click');
    expect(wrapper.emitted('select')?.at(-1)).toEqual(['Fuel Pumps']);
    await wrapper.setProps({ selectedFloor: 'Helipad' });
    expect(main?.attributes('aria-pressed')).toBe('true');
    expect(listed()).toEqual(floorGroups[0]?.floors.map(label));
    const helipad = list().find((button) => button.text() === 'Helipad');
    expect(helipad?.attributes('aria-pressed')).toBe('true');
    wrapper.unmount();
  });
});
