import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import AppBarRaidClock from '@/shell/AppBarRaidClock.vue';
const tarkovTime = ref('11:05:09 / 23:05:09');
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}));
vi.mock('@/composables/useTarkovTime', () => ({
  useTarkovTime: () => ({ tarkovTime }),
}));
const mountClock = () =>
  mount(AppBarRaidClock, {
    global: {
      stubs: { AppTooltip: { template: '<div><slot /></div>' }, UIcon: true },
    },
  });
describe('AppBarRaidClock', () => {
  it('shows both slots and marks only the one in the Cultist window', () => {
    tarkovTime.value = '11:05:09 / 23:05:09';
    const wrapper = mountClock();
    expect(wrapper.text()).toContain('11:05');
    expect(wrapper.text()).toContain('23:05');
    const markers = wrapper.findAll('[data-testid="cultist-marker"]');
    expect(markers.map((marker) => marker.classes('invisible'))).toEqual([true, false]);
  });
  it.each([
    ['09:59:00 / 21:59:00', [true, true]],
    ['10:00:00 / 22:00:00', [true, false]],
    ['18:59:00 / 06:59:00', [true, false]],
    ['19:00:00 / 07:00:00', [true, true]],
  ])('applies Cultist boundary visibility at %s', (time, expectedInvisible) => {
    tarkovTime.value = time;
    const wrapper = mountClock();
    const markers = wrapper.findAll('[data-testid="cultist-marker"]');
    expect(markers.map((marker) => marker.classes('invisible'))).toEqual(expectedInvisible);
  });
});
