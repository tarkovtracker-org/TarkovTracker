import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { computed, ref, shallowRef } from 'vue';
import MapRaidPositionControl from '@/features/maps/MapRaidPositionControl.vue';
import type {
  RaidPositionSession,
  RaidPositionWatcherStatus,
} from '@/features/maps/composables/useRaidPosition';
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    locale: ref('en-US'),
    t: (key: string, args?: { time: string }) => (args ? `${key} ${args.time}` : key),
  }),
}));
const liveSync = vi.hoisted(() => ({ status: 'watching' }));
vi.mock('@/stores/useEftLogLiveSyncStore', () => ({ useEftLogLiveSyncStore: () => liveSync }));
const stubs = {
  UPopover: { template: '<div><slot /><slot name="content" /></div>' },
  UButton: { template: '<button><slot /></button>' },
  UIcon: true,
  UFormField: { template: '<div><slot /></div>' },
  USelect: {
    props: ['items', 'modelValue'],
    emits: ['update:modelValue'],
    template: `<select :value="modelValue" @change="$emit('update:modelValue', $event.target.value)">
      <option v-for="item in items" :key="item.value" :value="item.value">{{ item.label }}</option>
    </select>`,
  },
  UCheckbox: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template:
      '<input type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)" />',
  },
  USwitch: {
    props: ['label'],
    emits: ['update:modelValue'],
    template:
      '<button data-testid="center-switch" @click="$emit(\'update:modelValue\', true)">{{ label }}</button>',
  },
  MapSettingHelp: { props: ['name', 'lines'], template: '<i :data-help="name" />' },
};
describe('raid position control', () => {
  it('shows folder, capture and failure states and forwards the controls', async () => {
    const available = ref(false);
    const supported = computed(() => available.value);
    const status = ref<'idle' | 'connecting' | 'watching' | 'error'>('idle');
    const watcherStatusRef = ref<RaidPositionWatcherStatus>('unlinked');
    const watcherStatus = computed(() => watcherStatusRef.value);
    const watchEnabled = ref(false);
    const position = shallowRef<RaidPositionSession['position']['value']>(null);
    const folder = ref<string | null>(null);
    const needsPermissionClick = ref(false);
    const session = {
      supported,
      status,
      watcherStatus,
      watchEnabled,
      pickingFolder: ref(false),
      folderPickerError: ref(false),
      position,
      follow: ref(false),
      setFollow: vi.fn(),
      autoSwitchMode: ref<'off' | 'raid_start' | 'screenshot'>('off'),
      setAutoSwitchMode: vi.fn(),
      screenshotCleanupStatus: ref<'off' | 'active' | 'error'>('off'),
      enableScreenshotCleanup: vi.fn(),
      disableScreenshotCleanup: vi.fn(),
      onScreenshotPlotted: vi.fn(),
      setScreenshotCleanupMapVisible: vi.fn(),
      resetPosition: vi.fn(),
      startRaidAt: vi.fn(),
      scopeToMap: vi.fn(),
      consumeMapTrigger: vi.fn(),
      start: vi.fn(),
      changeFolder: vi.fn(),
      stop: vi.fn(),
      reconnect: vi.fn(),
      enableWatching: vi.fn(),
      disableWatching: vi.fn(),
      resumeWithPermission: vi.fn(),
      needsPermissionClick: computed(() => needsPermissionClick.value),
      rememberedFolder: computed<string | null>(() => folder.value),
      folderStorageBusy: ref(false),
      folderStorageError: ref<'remember' | 'forget' | null>(null),
      forgetFolder: vi.fn(),
    };
    const wrapper = mount(MapRaidPositionControl, {
      props: { session },
      global: { stubs, mocks: { $t: (key: string) => key } },
    });
    try {
      const get = (testId: string) => wrapper.get(`[data-testid="${testId}"]`);
      expect(wrapper.find('[data-testid="map-raid-position-toggle"]').exists()).toBe(false);
      available.value = true;
      await wrapper.vm.$nextTick();
      expect(wrapper.text()).toContain('maps.raid_position.update_note');
      expect(wrapper.text()).toContain('maps.raid_position.folder_setup');
      expect(wrapper.get('select').element.value).toBe('off');
      session.autoSwitchMode.value = 'raid_start';
      await wrapper.vm.$nextTick();
      expect(wrapper.get('select').element.value).toBe('raid_start');
      await wrapper.get('select').setValue('screenshot');
      expect(session.setAutoSwitchMode).toHaveBeenCalledExactlyOnceWith('screenshot');
      /** The privacy note is plain text above the button that starts reading the folder. */
      const expectPrivacyBefore = (testId: string) => {
        const text = wrapper.text();
        expect(text).toContain('maps.raid_position.privacy');
        expect(text.indexOf('maps.raid_position.privacy')).toBeLessThan(
          text.indexOf(get(testId).text())
        );
      };
      expectPrivacyBefore('map-raid-position-choose');
      await get('map-raid-position-choose').trigger('click');
      expect(session.start).toHaveBeenCalledExactlyOnceWith(true);
      await wrapper.get('input[type="checkbox"]').setValue(false);
      await get('map-raid-position-choose').trigger('click');
      expect(session.start).toHaveBeenLastCalledWith(false);
      folder.value = 'Screenshots';
      await wrapper.vm.$nextTick();
      const start = () => get('map-raid-position-start');
      expectPrivacyBefore('map-raid-position-start');
      expect(start().text()).toBe('maps.raid_position.start_watching');
      await start().trigger('click');
      expect(session.resumeWithPermission).toHaveBeenCalledOnce();
      needsPermissionClick.value = true;
      await wrapper.vm.$nextTick();
      expect(start().text()).toBe('maps.raid_position.allow_read_access');
      await start().trigger('click');
      expect(session.resumeWithPermission).toHaveBeenCalledTimes(2);
      const clickAction = (key: string) =>
        wrapper
          .findAll('button')
          .find((button) => button.text() === `maps.raid_position.${key}`)!
          .trigger('click');
      await clickAction('choose_different_folder');
      expect(session.start).toHaveBeenLastCalledWith(true);
      await clickAction('forget_folder');
      expect(session.forgetFolder).toHaveBeenCalledOnce();
      session.folderStorageError.value = 'forget';
      await wrapper.vm.$nextTick();
      expect(wrapper.get('[role="alert"]').text()).toBe('maps.raid_position.forget_folder_error');
      session.folderStorageError.value = 'remember';
      await wrapper.vm.$nextTick();
      expect(wrapper.get('[role="alert"]').text()).toBe('maps.raid_position.remember_folder_error');
      session.folderStorageError.value = null;
      status.value = 'watching';
      watcherStatusRef.value = 'watching';
      await wrapper.vm.$nextTick();
      expect(wrapper.get('[data-testid="map-raid-position-dot"]').classes()).toContain(
        'bg-success-400'
      );
      const trigger = wrapper.get('[data-testid="map-raid-position-toggle"]');
      expect(trigger.attributes('aria-label')).toContain('maps.raid_position.screenshot_title');
      expect(trigger.attributes('aria-label')).toContain('maps.raid_position.status_watching');
      expect(get('map-raid-position-status').text()).toContain('maps.raid_position.waiting');
      position.value = { x: 0, y: 0, z: 0, heading: 0, capturedAt: 1 };
      await wrapper.vm.$nextTick();
      expect(get('map-raid-position-status').text()).toMatch(
        /maps\.raid_position\.last_screenshot .+:\d{2}/
      );
      expect(get('center-switch').text()).toBe('maps.raid_position.center_on_screenshots');
      await get('center-switch').trigger('click');
      expect(session.setFollow).toHaveBeenCalledWith(true);
      await get('map-raid-position-stop').trigger('click');
      expect(session.disableWatching).toHaveBeenCalledOnce();
      session.screenshotCleanupStatus.value = 'active';
      await wrapper.vm.$nextTick();
      expect(wrapper.text()).toContain('settings.raid_position.cleanup.active');
      await wrapper
        .findAll('button')
        .find((button) => button.text().includes('cleanup'))!
        .trigger('click');
      expect(session.disableScreenshotCleanup).toHaveBeenCalledOnce();
      session.screenshotCleanupStatus.value = 'error';
      await wrapper.vm.$nextTick();
      expect(wrapper.get('[role="alert"]').text()).toBe(
        'settings.raid_position.cleanup.cleanup_failed'
      );
      session.screenshotCleanupStatus.value = 'off';
      status.value = 'error';
      await wrapper.vm.$nextTick();
      expect(wrapper.get('[role="alert"]').classes()).toContain('text-error-400');
    } finally {
      wrapper.unmount();
    }
  });
});
