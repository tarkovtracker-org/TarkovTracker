import { flushPromises, shallowMount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { ref } from 'vue';
import { createI18n } from 'vue-i18n';
import SetupModeSelector from '@/features/setup/SetupModeSelector.vue';
import SetupProfileStep from '@/features/setup/SetupProfileStep.vue';
import { invalidateStartupOwnership } from '@/stores/tarkov/startupOwnership';
import type { GameMode } from '@/utils/constants';
const state = vi.hoisted(() => ({
  currentMode: 'pvp' as GameMode,
  save: vi.fn<() => Promise<boolean>>(),
  switchMode: vi.fn<(mode: GameMode) => Promise<void>>(),
  modes: {} as Record<
    GameMode,
    { displayName: string | null; prestigeLevel?: number; prestigeStartedAt?: number }
  >,
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    get pvp() {
      return state.modes.pvp;
    },
    get pve() {
      return state.modes.pve;
    },
    get seasonal() {
      return state.modes.seasonal;
    },
    getCurrentGameMode: () => state.currentMode,
    getGameEdition: () => 1,
    getModeDisplayName: (mode: GameMode) => state.modes[mode].displayName,
    setGameEdition: vi.fn(),
    saveProgressNow: state.save,
    $patch: (patch: (progress: typeof state.modes) => void) => patch(state.modes),
  }),
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({ minPlayerLevel: 1, maxPlayerLevel: 79, editions: [] }),
}));
vi.mock('@/composables/useGameModeSwitch', () => ({
  useGameModeSwitch: () => ({ switchMode: state.switchMode, switchModeError: ref('') }),
}));
vi.mock(import('@/stores/tarkov/localStorage'), async (importOriginal) => ({
  ...(await importOriginal()),
  flushActiveProgressWrites: vi.fn().mockResolvedValue(undefined),
}));
const i18n = createI18n({ legacy: false, locale: 'en', missingWarn: false });
const mountProfile = () =>
  shallowMount(SetupProfileStep, {
    global: {
      plugins: [i18n],
      stubs: {
        UInput: {
          props: ['modelValue'],
          template:
            '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
        },
      },
    },
  });
describe('SetupProfileStep', () => {
  beforeEach(() => {
    state.currentMode = 'pvp';
    state.modes = {
      pvp: { displayName: null },
      pve: { displayName: null },
      seasonal: { displayName: null },
    };
    state.save.mockReset().mockResolvedValue(true);
    state.switchMode.mockReset().mockResolvedValue(undefined);
  });
  it('saves an explicitly cleared display name', async () => {
    state.modes.pvp.displayName = 'Existing display name';
    const wrapper = mountProfile();
    await wrapper.get('#setup-display-name').setValue(' ');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(state.modes.pvp.displayName).toBeNull();
    expect(wrapper.emitted('finish')).toHaveLength(1);
    wrapper.unmount();
  });
  it('keeps the player on the step until the display name is valid', async () => {
    const wrapper = mountProfile();
    await wrapper.get('#setup-display-name').setValue('Jane Doe');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe('settings.display_name.characters_error');
    expect(state.save).not.toHaveBeenCalled();
    await wrapper.get('#setup-display-name').setValue('Jane-Doe');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(state.modes.pvp.displayName).toBe('Jane-Doe');
    expect(wrapper.emitted('finish')).toHaveLength(1);
    wrapper.unmount();
  });
  it.each([
    { label: 'clears the start time when the prestige level changes', level: 2, expected: 0 },
    {
      label: 'keeps the start time when the prestige level is unchanged',
      level: 1,
      expected: 1764950400000,
    },
  ])('$label', async ({ level, expected }) => {
    state.modes.pvp = { displayName: 'Raider', prestigeLevel: 1, prestigeStartedAt: 1764950400000 };
    const wrapper = mountProfile();
    const prestige = wrapper
      .findAllComponents({ name: 'SelectMenuFixed' })
      .find((select) => select.attributes('id') === 'setup-prestige-level')!;
    prestige.vm.$emit('update:modelValue', level);
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(state.modes.pvp).toMatchObject({ prestigeLevel: level, prestigeStartedAt: expected });
    wrapper.unmount();
  });
  it('stays on the profile after a rejected save and advances only after retry succeeds', async () => {
    const gtag = vi.fn();
    vi.stubGlobal('gtag', gtag);
    vi.stubGlobal('__ttGoogleAnalyticsReady', true);
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    state.save.mockResolvedValueOnce(false);
    const wrapper = mountProfile();
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(wrapper.emitted('finish')).toBeUndefined();
    expect(wrapper.get('[role="alert"]').text()).toBe('setup.profile.save_failed');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(state.save).toHaveBeenCalledTimes(2);
    expect(wrapper.emitted('finish')).toHaveLength(1);
    expect(gtag.mock.calls).toEqual([
      ['event', 'setup_save_result', { setup_step: 'profile', save_result: 'failed' }],
      ['event', 'setup_save_result', { setup_step: 'profile', save_result: 'confirmed' }],
    ]);
    wrapper.unmount();
  });
  it('stays on the profile when switching to the requested primary mode fails', async () => {
    const wrapper = mountProfile();
    const selector = wrapper.getComponent(SetupModeSelector);
    selector.vm.$emit('toggle', 'pve');
    selector.vm.$emit('updatePrimary', 'pve');
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(state.switchMode).toHaveBeenCalledWith('pve');
    expect(state.save).not.toHaveBeenCalled();
    expect(wrapper.emitted('finish')).toBeUndefined();
    expect(wrapper.get('[role="alert"]').text()).toBe('settings.game_settings.switch_mode_failed');
    wrapper.unmount();
  });
  it('disables the form while saving and ignores acknowledgement after the session changes', async () => {
    const saving = Promise.withResolvers<boolean>();
    state.save.mockReturnValueOnce(saving.promise);
    const wrapper = mountProfile();
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(wrapper.get('fieldset').attributes()).toHaveProperty('disabled');
    invalidateStartupOwnership();
    saving.resolve(true);
    await flushPromises();
    expect(wrapper.emitted('finish')).toBeUndefined();
    expect(wrapper.get('fieldset').attributes()).not.toHaveProperty('disabled');
    wrapper.unmount();
  });
});
