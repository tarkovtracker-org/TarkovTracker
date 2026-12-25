import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import AppBarRaidClock from '@/shell/AppBarRaidClock.vue';
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}));
vi.mock('@/composables/useTarkovTime', () => ({
  useTarkovTime: () => ({ tarkovTime: ref('11:05:09 / 23:05:09') }),
}));
describe('AppBarRaidClock', () => {
  it('shows both slots and marks only the one in the Cultist window', () => {
    const wrapper = mount(AppBarRaidClock, {
      global: {
        stubs: { AppTooltip: { template: '<div><slot /></div>' }, UIcon: true },
      },
    });
    expect(wrapper.text()).toContain('11:05');
    expect(wrapper.text()).toContain('23:05');
    const markers = wrapper.findAll('[data-testid="cultist-marker"]');
    expect(markers.map((marker) => marker.classes('invisible'))).toEqual([true, false]);
  });
});
