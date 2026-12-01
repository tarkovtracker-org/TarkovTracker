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
  modes: {} as Record<GameMode, { displayName: string | null }>,
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    pvp: {},
    pve: {},
    seasonal: {},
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
