import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, reactive, ref, shallowRef } from 'vue';
import RaidPositionSettingsCard from '@/features/settings/RaidPositionSettingsCard.vue';
import type {
  RaidPositionSession,
  RaidPositionWatcherStatus,
} from '@/features/maps/composables/useRaidPosition';
const mockLiveSync = reactive({
  status: 'unlinked' as string,
});
const raidState = reactive({
  supported: true,
  status: 'idle' as 'idle' | 'connecting' | 'watching' | 'error',
  watcherStatus: 'unlinked' as RaidPositionWatcherStatus,
  watchEnabled: false,
  follow: false,
  autoSwitchMode: 'off' as 'off' | 'raid_start' | 'screenshot',
  rememberedFolder: null as string | null,
  needsPermissionClick: false,
  folderStorageBusy: false,
  folderStorageError: null as 'remember' | 'forget' | null,
});
const raidPosition = shallowRef<RaidPositionSession['position']['value']>(null);
const cleanupStatus = ref<'off' | 'authorizing' | 'active' | 'error'>('off');
const mockSession: RaidPositionSession = {
  supported: computed(() => raidState.supported),
  status: computed(() => raidState.status),
  watcherStatus: computed(() => raidState.watcherStatus),
  watchEnabled: computed(() => raidState.watchEnabled),
  pickingFolder: ref(false),
  folderPickerError: ref(false),
  position: raidPosition,
  follow: computed(() => raidState.follow),
  setFollow: vi.fn(),
  autoSwitchMode: computed(() => raidState.autoSwitchMode),
  setAutoSwitchMode: vi.fn(),
  screenshotCleanupStatus: cleanupStatus,
  enableScreenshotCleanup: vi.fn(),
  disableScreenshotCleanup: vi.fn(),
  onScreenshotPlotted: vi.fn(),
  setScreenshotCleanupMapVisible: vi.fn(),
  resetPosition: vi.fn(),
  startRaidAt: vi.fn(),
  scopeToMap: vi.fn(),
  consumeMapTrigger: vi.fn(() => true),
  start: vi.fn(async () => undefined),
  changeFolder: vi.fn(async () => undefined),
  stop: vi.fn(),
  reconnect: vi.fn(async () => undefined),
  enableWatching: vi.fn(async () => undefined),
  disableWatching: vi.fn(),
  resumeWithPermission: vi.fn(async () => undefined),
  needsPermissionClick: computed(() => raidState.needsPermissionClick),
  rememberedFolder: computed(() => raidState.rememberedFolder),
  folderStorageBusy: computed(() => raidState.folderStorageBusy),
  folderStorageError: computed(() => raidState.folderStorageError),
  forgetFolder: vi.fn(async () => null),
};
let injectedSession: RaidPositionSession | undefined = mockSession;
vi.mock('@/features/maps/composables/useAppRaidPosition', () => ({
  useOptionalAppRaidPosition: () => injectedSession,
}));
vi.mock('@/stores/useEftLogLiveSyncStore', () => ({
  useEftLogLiveSyncStore: () => mockLiveSync,
}));
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    locale: { value: 'en' },
    t: (key: string) => key,
  }),
}));
const createWrapper = () =>
  mount(RaidPositionSettingsCard, {
    global: {
      mocks: { $t: (key: string) => key },
      stubs: {
        GenericCard: { template: '<div><slot name="content" /></div>' },
        UBadge: { template: '<span><slot /></span>' },
        UButton: {
          props: ['disabled'],
          emits: ['click'],
          template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
        },
        UFormField: { template: '<div><slot /></div>' },
        USelect: {
          props: ['items', 'modelValue'],
          emits: ['update:modelValue'],
          template: `<select :value="modelValue" @change="$emit('update:modelValue', $event.target.value)">
            <option v-for="item in items" :key="item.value" :value="item.value">{{ item.label }}</option>
          </select>`,
        },
        USwitch: {
          props: ['modelValue', 'disabled'],
          emits: ['update:modelValue'],
          template:
            '<input type="checkbox" :checked="modelValue" :disabled="disabled" @change="$emit(\'update:modelValue\', $event.target.checked)" />',
        },
      },
    },
  });
describe('RaidPositionSettingsCard', () => {
  beforeEach(() => {
    injectedSession = mockSession;
    mockLiveSync.status = 'unlinked';
    raidState.supported = true;
    raidState.status = 'idle';
    raidState.watcherStatus = 'unlinked';
    raidState.watchEnabled = false;
    raidState.follow = false;
    raidState.autoSwitchMode = 'off';
    raidState.rememberedFolder = null;
    raidState.needsPermissionClick = false;
    raidState.folderStorageBusy = false;
    raidState.folderStorageError = null;
    cleanupStatus.value = 'off';
    vi.clearAllMocks();
  });
  it('renders nothing when unsupported or session is absent', () => {
    injectedSession = undefined;
    const missing = createWrapper();
    expect(missing.find('[data-testid="raid-position-settings"]').exists()).toBe(false);
    missing.unmount();
    injectedSession = mockSession;
    raidState.supported = false;
    const unsupported = createWrapper();
    expect(unsupported.find('[data-testid="raid-position-settings"]').exists()).toBe(false);
    unsupported.unmount();
  });
  it('requires an explicit permanent-deletion click while watching', async () => {
    raidState.status = 'watching';
    const wrapper = createWrapper();
    const click = async (key: string) => {
      const button = wrapper.findAll('button').find((candidate) => candidate.text() === key);
      expect(button).toBeDefined();
      await button!.trigger('click');
    };
    const prefix = 'settings.raid_position.cleanup.';
    expect(wrapper.text()).toContain(prefix + 'off');
    await click(prefix + 'setup');
    expect(wrapper.text()).toContain(prefix + 'deletion_warning');
    expect(mockSession.enableScreenshotCleanup).not.toHaveBeenCalled();
    await click('common.cancel');
    expect(mockSession.disableScreenshotCleanup).toHaveBeenCalledOnce();
    vi.mocked(mockSession.disableScreenshotCleanup).mockClear();
    expect(wrapper.text()).not.toContain(prefix + 'deletion_warning');
    await click(prefix + 'setup');
    await click(prefix + 'enable');
    expect(mockSession.enableScreenshotCleanup).toHaveBeenCalledOnce();
    cleanupStatus.value = 'active';
    await wrapper.vm.$nextTick();
    await click(prefix + 'disable');
    expect(mockSession.disableScreenshotCleanup).toHaveBeenCalledOnce();
    wrapper.unmount();
  });
  it('renders choose folder when unlinked and forwards watching controls when linked', async () => {
    const wrapper = createWrapper();
    expect(wrapper.text()).toContain('settings.raid_position.screenshot_description');
    expect(wrapper.text()).toContain('maps.raid_position.screenshots_folder');
    await wrapper.get('[data-testid="app-bar-raid-position-choose"]').trigger('click');
    expect(mockSession.start).toHaveBeenCalledWith(true);
    raidState.watcherStatus = 'needs_permission';
    raidState.rememberedFolder = 'Screenshots';
    raidState.watchEnabled = true;
    await wrapper.vm.$nextTick();
    await wrapper.get('[data-testid="app-bar-raid-position-resume"]').trigger('click');
    expect(mockSession.resumeWithPermission).toHaveBeenCalledOnce();
    await wrapper.get('[data-testid="app-bar-raid-position-forget"]').trigger('click');
    expect(mockSession.forgetFolder).toHaveBeenCalledOnce();
    wrapper.unmount();
  });
});
