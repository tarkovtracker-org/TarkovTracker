import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ResetProgressSection from '@/features/settings/ResetProgressSection.vue';
import type { GameMode } from '@/utils/constants';
const trackingModes = vi.hoisted((): GameMode[] => []);
vi.mock('@/utils/constants', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/constants')>()),
  TRACKING_GAME_MODES: trackingModes,
}));
const {
  resetAllDataMock,
  resetPvEDataMock,
  resetPvPDataMock,
  resetSeasonalDataMock,
  toastAddMock,
} = vi.hoisted(() => ({
  resetAllDataMock: vi.fn(async () => undefined),
  resetPvEDataMock: vi.fn(async () => undefined),
  resetPvPDataMock: vi.fn(async () => undefined),
  resetSeasonalDataMock: vi.fn(async () => undefined),
  toastAddMock: vi.fn(),
}));
mockNuxtImport('useToast', () => () => ({
  add: toastAddMock,
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    resetAllData: resetAllDataMock,
    resetPvEData: resetPvEDataMock,
    resetPvPData: resetPvPDataMock,
    resetSeasonalData: resetSeasonalDataMock,
  }),
}));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string) => key,
  }),
}));
const UButton = {
  template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
  props: ['disabled', 'loading'],
  emits: ['click'],
};
const UInput = {
  template:
    '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  props: ['modelValue'],
  emits: ['update:modelValue'],
};
const UModal = {
  template:
    '<div v-if="open"><slot name="header" /><div data-testid="dialog-title"><slot name="title" /></div><slot name="body" /><slot name="footer" :close="close" /></div>',
  props: ['open'],
  emits: ['update:open', 'close'],
  setup(
    _props: unknown,
    { emit }: { emit: (event: 'update:open' | 'close', value?: false) => void }
  ) {
    const close = () => {
      emit('update:open', false);
      emit('close');
    };
    return { close };
  },
};
const findButtonByText = (wrapper: ReturnType<typeof mount>, text: string) => {
  return wrapper.findAll('button').find((button) => button.text().includes(text));
};
describe('ResetProgressSection', () => {
  beforeEach(() => {
    trackingModes.splice(0, trackingModes.length, 'pvp', 'pve', 'seasonal');
    resetAllDataMock.mockReset();
    resetAllDataMock.mockResolvedValue(undefined);
    resetPvEDataMock.mockReset();
    resetPvEDataMock.mockResolvedValue(undefined);
    resetPvPDataMock.mockReset();
    resetPvPDataMock.mockResolvedValue(undefined);
    resetSeasonalDataMock.mockReset();
    resetSeasonalDataMock.mockResolvedValue(undefined);
    toastAddMock.mockClear();
  });
  const createWrapper = () =>
    mount(ResetProgressSection, {
      global: {
        mocks: {
          $t: (key: string) => key,
        },
        stubs: {
          'i18n-t': {
            template: '<span><slot /><slot name="word" /></span>',
          },
          UAlert: true,
          UButton,
          UIcon: true,
          UInput,
          UModal,
        },
      },
    });
  it('names the dialog through the modal title and cancels without resetting', async () => {
    const wrapper = createWrapper();
    await findButtonByText(wrapper, 'common.reset_pvp_data')!.trigger('click');
    expect(wrapper.get('[data-testid="dialog-title"]').text()).toBe('common.reset_pvp_data');
    await findButtonByText(wrapper, 'common.cancel')!.trigger('click');
    expect(wrapper.find('[data-testid="dialog-title"]').exists()).toBe(false);
    expect(resetPvPDataMock).not.toHaveBeenCalled();
  });
  it('requires confirm word before resetting all data', async () => {
    const wrapper = createWrapper();
    const openResetAllButton = findButtonByText(wrapper, 'common.reset_all_data');
    expect(openResetAllButton).toBeTruthy();
    await openResetAllButton!.trigger('click');
    const confirmButton = findButtonByText(wrapper, 'settings.data_management.reset_confirm');
    const input = wrapper.find('input');
    expect(confirmButton).toBeTruthy();
    expect(confirmButton!.attributes('disabled')).toBeDefined();
    await input.setValue('wrong');
    expect(confirmButton!.attributes('disabled')).toBeDefined();
    await input.setValue('settings.danger_zone.confirm_word');
    expect(confirmButton!.attributes('disabled')).toBeUndefined();
    await confirmButton!.trigger('click');
    await flushPromises();
    expect(resetAllDataMock).toHaveBeenCalledTimes(1);
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        color: 'success',
        title: 'settings.reset_all.success_title',
      })
    );
  });
  it('clears the reset-all confirm input when the dialog closes', async () => {
    const wrapper = createWrapper();
    const openResetAllButton = findButtonByText(wrapper, 'common.reset_all_data');
    expect(openResetAllButton).toBeTruthy();
    await openResetAllButton!.trigger('click');
    const input = wrapper.find('input');
    expect(input.exists()).toBe(true);
    await input.setValue('settings.danger_zone.confirm_word');
    const cancelButton = findButtonByText(wrapper, 'common.cancel');
    expect(cancelButton).toBeTruthy();
    await cancelButton!.trigger('click');
    await flushPromises();
    await openResetAllButton!.trigger('click');
    expect(wrapper.find('input').element).toHaveProperty('value', '');
  });
  it('resets PvP data from the confirmation dialog', async () => {
    const wrapper = createWrapper();
    const openButton = findButtonByText(wrapper, 'common.reset_pvp_data');
    expect(openButton).toBeTruthy();
    await openButton!.trigger('click');
    const confirmButton = findButtonByText(wrapper, 'settings.data_management.reset_confirm');
    expect(confirmButton).toBeTruthy();
    await confirmButton!.trigger('click');
    await flushPromises();
    expect(resetPvPDataMock).toHaveBeenCalledTimes(1);
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        color: 'success',
        title: 'settings.reset_pvp.success_title',
      })
    );
  });
  it('resets PvE data from the confirmation dialog', async () => {
    const wrapper = createWrapper();
    const openButton = findButtonByText(wrapper, 'common.reset_pve_data');
    expect(openButton).toBeTruthy();
    await openButton!.trigger('click');
    const confirmButton = findButtonByText(wrapper, 'settings.data_management.reset_confirm');
    expect(confirmButton).toBeTruthy();
    await confirmButton!.trigger('click');
    await flushPromises();
    expect(resetPvEDataMock).toHaveBeenCalledTimes(1);
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        color: 'success',
        title: 'settings.reset_pve.success_title',
      })
    );
  });
  it('resets Seasonal data from the confirmation dialog', async () => {
    const wrapper = createWrapper();
    const openButton = findButtonByText(wrapper, 'common.reset_seasonal_data');
    expect(openButton).toBeTruthy();
    await openButton!.trigger('click');
    const confirmButton = findButtonByText(wrapper, 'settings.data_management.reset_confirm');
    expect(confirmButton).toBeTruthy();
    await confirmButton!.trigger('click');
    await flushPromises();
    expect(resetSeasonalDataMock).toHaveBeenCalledTimes(1);
    expect(resetPvPDataMock).not.toHaveBeenCalled();
    expect(resetPvEDataMock).not.toHaveBeenCalled();
    expect(resetAllDataMock).not.toHaveBeenCalled();
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        color: 'success',
        title: 'settings.reset_seasonal.success_title',
      })
    );
  });
  it('offers a combined PvP and PvE reset during the Seasonal pause', async () => {
    trackingModes.pop();
    const wrapper = createWrapper();
    expect(findButtonByText(wrapper, 'common.reset_seasonal_data')).toBeUndefined();
    expect(wrapper.text()).toContain('settings.data_management.reset_permanent_warning');
    await findButtonByText(wrapper, 'settings.data_management.reset_permanent_data')!.trigger(
      'click'
    );
    await wrapper.find('input').setValue('settings.danger_zone.confirm_word');
    await findButtonByText(wrapper, 'settings.data_management.reset_confirm')!.trigger('click');
    await flushPromises();
    expect(resetAllDataMock).toHaveBeenCalledTimes(1);
    expect(resetSeasonalDataMock).not.toHaveBeenCalled();
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        color: 'success',
        title: 'settings.reset_all.permanent_success_title',
        description: 'settings.reset_all.permanent_success_description',
      })
    );
  });
  it('surfaces an error toast when the Seasonal reset fails', async () => {
    resetSeasonalDataMock.mockRejectedValue(new Error('offline'));
    const wrapper = createWrapper();
    const openButton = findButtonByText(wrapper, 'common.reset_seasonal_data');
    await openButton!.trigger('click');
    const confirmButton = findButtonByText(wrapper, 'settings.data_management.reset_confirm');
    await confirmButton!.trigger('click');
    await flushPromises();
    expect(toastAddMock).toHaveBeenCalledWith(
      expect.objectContaining({
        color: 'error',
        title: 'common.reset_failed',
      })
    );
  });
});
