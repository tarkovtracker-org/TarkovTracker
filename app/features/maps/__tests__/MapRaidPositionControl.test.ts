import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { computed, ref, shallowRef } from 'vue';
import MapRaidPositionControl from '@/features/maps/MapRaidPositionControl.vue';
import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    locale: ref('en-US'),
    t: (key: string, args?: { time: string }) => (args ? `${key} ${args.time}` : key),
  }),
}));
const stubs = {
  UPopover: { template: '<div><slot /><slot name="content" /></div>' },
  UButton: { template: '<button><slot /></button>' },
  UIcon: true,
  USwitch: {
    emits: ['update:modelValue'],
    template: '<button @click="$emit(\'update:modelValue\', true)" />',
  },
};
describe('raid position control', () => {
  it('shows folder, capture and failure states and forwards the controls', async () => {
    const available = ref(false);
    const supported = computed(() => available.value);
    const status = ref<'idle' | 'connecting' | 'watching' | 'error'>('idle');
    const position = shallowRef<RaidPositionSession['position']['value']>(null);
    const session = {
      supported,
      status,
      position,
      follow: ref(false),
      setFollow: vi.fn(),
      resetPosition: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
    const wrapper = mount(MapRaidPositionControl, { props: { session }, global: { stubs } });
    try {
      expect(wrapper.find('[data-testid="map-raid-position-toggle"]').exists()).toBe(false);
      available.value = true;
      await wrapper.vm.$nextTick();
      await wrapper.findAll('button').at(-1)!.trigger('click');
      expect(session.start).toHaveBeenCalledOnce();
      status.value = 'watching';
      await wrapper.vm.$nextTick();
      expect(wrapper.get('[role="status"]').text()).toContain('maps.raid_position.waiting');
      position.value = { x: 0, y: 0, z: 0, heading: 0, capturedAt: 1 };
      await wrapper.vm.$nextTick();
      expect(wrapper.get('[role="status"]').text()).toMatch(
        /maps\.raid_position\.last_screenshot .+:\d{2}/
      );
      await wrapper.findAll('button').at(-2)!.trigger('click');
      expect(session.setFollow).toHaveBeenCalledWith(true);
      await wrapper.findAll('button').at(-1)!.trigger('click');
      expect(session.stop).toHaveBeenCalledOnce();
      status.value = 'error';
      await wrapper.vm.$nextTick();
      expect(wrapper.get('[role="alert"]').classes()).toContain('text-error-400');
    } finally {
      wrapper.unmount();
    }
  });
});
