// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import GameModeToggle from '@/features/settings/GameModeToggle.vue';
import { GAME_MODES } from '@/utils/constants';
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string) => key,
  }),
}));
describe('GameModeToggle', () => {
  it('renders permanent modes and applies active and inactive classes', () => {
    const wrapper = mount(GameModeToggle, {
      props: {
        modelValue: GAME_MODES.PVP,
      },
    });
    const buttons = wrapper.findAll('button');
    expect(buttons.map((button) => button.get('img').attributes('src'))).toEqual([
      '/img/game-modes/pvp.png',
      '/img/game-modes/pve.png',
    ]);
    expect(buttons.every((button) => button.get('img').attributes('alt') === '')).toBe(true);
    const pvpBtn = buttons[0]!;
    const pveBtn = buttons[1]!;
    // PVP should be active
    expect(pvpBtn.attributes('aria-pressed')).toBe('true');
    expect(pvpBtn.classes()).toContain('bg-pvp-800');
    // PVE should be inactive
    expect(pveBtn.attributes('aria-pressed')).toBe('false');
    expect(pveBtn.classes()).toContain('text-pve-500');
  });
  it('keeps every mode unselected until an explicit choice', async () => {
    const wrapper = mount(GameModeToggle, {
      props: { modelValue: undefined },
    });
    expect(
      wrapper.findAll('button').every((button) => button.attributes('aria-pressed') === 'false')
    ).toBe(true);
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    await wrapper.findAll('button')[1]!.trigger('click');
    expect(wrapper.emitted('update:modelValue')).toEqual([[GAME_MODES.PVE]]);
  });
  it('emits update:modelValue when an enabled mode button is clicked', async () => {
    const wrapper = mount(GameModeToggle, {
      props: {
        modelValue: GAME_MODES.PVP,
      },
    });
    const buttons = wrapper.findAll('button');
    await buttons[1]!.trigger('click');
    expect(wrapper.emitted('update:modelValue')).toEqual([[GAME_MODES.PVE]]);
  });
  it('applies disabled styles and prevents emission when mode is disabled', async () => {
    const wrapper = mount(GameModeToggle, {
      props: {
        modelValue: GAME_MODES.PVP,
        disabledModes: [GAME_MODES.PVE],
      },
    });
    const pveButton = wrapper.findAll('button')[1]!;
    expect(pveButton.attributes('disabled')).toBeDefined();
    expect(pveButton.classes()).toContain('cursor-not-allowed');
    expect(pveButton.classes()).toContain('light:text-surface-500');
    await pveButton.trigger('click');
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
  });
});
