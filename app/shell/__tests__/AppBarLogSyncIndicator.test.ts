import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, reactive, ref, shallowRef } from 'vue';
import AppBarLogSyncIndicator from '@/shell/AppBarLogSyncIndicator.vue';
import type {
  RaidPositionSession,
  RaidPositionWatcherStatus,
} from '@/features/maps/composables/useRaidPosition';
import type { EftLogLiveRecentUpdate, EftLogLiveSyncStatus } from '@/stores/useEftLogLiveSyncStore';
const mockStore = reactive({
  supported: true,
  status: 'unlinked' as EftLogLiveSyncStatus,
  reviewReason: null as 'multiple_accounts' | 'unknown_mode' | null,
  rememberedFolderName: 'Logs' as string | null,
  liveSyncEnabled: true,
  pinnedAccountId: null as string | null,
  detectedAccountIds: [] as string[],
  lastCheckedAt: null as number | null,
  recentUpdates: [] as EftLogLiveRecentUpdate[],
  errorMessage: null as string | null,
  prefs: {
    lastSyncedAt: null,
    pinnedAccountId: null,
    accountAliases: {} as Record<string, string>,
    liveSyncEnabled: true,
    lastLiveEventAt: null,
    recentLiveEventKeys: [],
  },
  linkFolder: vi.fn(async () => null),
  enableLiveSync: vi.fn(async () => true),
  disableLiveSync: vi.fn(),
  resumeWithPermission: vi.fn(async () => true),
  remoteSyncPending: false,
  syncNow: vi.fn(async () => true),
  selectPinnedAccount: vi.fn(async () => undefined),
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
  confirmedMapName: null as string | null,
});
const raidPosition = shallowRef<RaidPositionSession['position']['value']>(null);
const mockRaidSession: RaidPositionSession = {
  supported: computed(() => raidState.supported),
  status: computed(() => raidState.status),
  watcherStatus: computed(() => raidState.watcherStatus),
  watchEnabled: computed(() => raidState.watchEnabled),
  pickingFolder: ref(false),
  folderPickerError: ref(false),
  position: raidPosition,
  follow: computed(() => raidState.follow),
  setFollow: vi.fn((enabled: boolean) => {
    raidState.follow = enabled;
  }),
  autoSwitchMode: computed(() => raidState.autoSwitchMode),
  setAutoSwitchMode: vi.fn((mode: 'off' | 'raid_start' | 'screenshot') => {
    raidState.autoSwitchMode = mode;
  }),
  screenshotCleanupStatus: ref('off'),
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
  confirmedMapId: computed(() => undefined),
  confirmedMapName: computed(() => raidState.confirmedMapName),
};
vi.mock('@/stores/useEftLogLiveSyncStore', () => ({
  useEftLogLiveSyncStore: () => mockStore,
}));
vi.mock('@/features/maps/composables/useAppRaidPosition', () => ({
  useOptionalAppRaidPosition: () => mockRaidSession,
}));
vi.mock('@/composables/useEftLogAccountNames', () => ({
  eftLogAccountSuffix: (id: string) => id.slice(-4),
  useEftLogAccountNames: () => ({
    resolve: (id: string) =>
      id === '11111111' ? { nickname: 'Dysekt', source: 'tarkov-dev' } : null,
    resolveAccounts: vi.fn(async () => undefined),
  }),
}));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    locale: { value: 'en' },
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));
const createWrapper = (open = false) =>
  mount(AppBarLogSyncIndicator, {
    props: { open },
    global: {
      mocks: { $t: (key: string) => key },
      stubs: {
        'i18n-t': { template: '<p><slot name="monitor" /></p>' },
        AppTooltip: { template: '<div><slot /></div>' },
        NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
        UBadge: { template: '<span><slot /></span>' },
        UButton: {
          props: ['disabled', 'loading'],
          template:
            '<button :disabled="disabled || loading" @click="$emit(\'click\')"><slot /></button>',
          emits: ['click'],
        },
        UFormField: { template: '<div><slot /></div>' },
        USelect: {
          props: ['items', 'modelValue'],
          emits: ['update:modelValue'],
          template: `<select :value="modelValue" @change="$emit('update:modelValue', $event.target.value)">
            <option v-for="item in items" :key="item.value" :value="item.value">{{ item.label }}</option>
          </select>`,
        },
        UIcon: true,
        UPopover: {
          props: ['open'],
          template: '<div><slot /><slot name="content" /></div>',
        },
        USwitch: {
          props: ['modelValue', 'disabled', 'label'],
          emits: ['update:modelValue'],
          template:
            '<input :aria-label="label" type="checkbox" :checked="modelValue" :disabled="disabled" @change="$emit(\'update:modelValue\', $event.target.checked)" />',
        },
      },
    },
  });
describe('AppBarLogSyncIndicator', () => {
  beforeEach(() => {
    mockStore.supported = true;
    mockStore.status = 'unlinked';
    mockStore.reviewReason = null;
    mockStore.rememberedFolderName = 'Logs';
    mockStore.liveSyncEnabled = true;
    mockStore.remoteSyncPending = false;
    mockStore.pinnedAccountId = null;
    mockStore.detectedAccountIds = [];
    mockStore.recentUpdates = [];
    mockStore.errorMessage = null;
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
    raidState.confirmedMapName = null;
    raidPosition.value = null;
    vi.clearAllMocks();
  });
  it('shows both muted icons and both setup actions before any folder is linked', async () => {
    const wrapper = createWrapper(true);
    const trigger = wrapper.get('[data-testid="app-bar-log-sync"]');
    const logs = trigger.get('[data-testid="app-bar-logs-indicator"]');
    const screenshots = trigger.get('[data-testid="app-bar-raid-position-indicator"]');
    expect(logs.get('.rounded-full').classes()).toContain('bg-surface-500');
    expect(screenshots.get('.rounded-full').classes()).toContain('bg-surface-500');
    expect(trigger.attributes('aria-label')).toMatch(
      /summary_logs[^·]*unlinked[^·]*·.*summary_screenshot_position.*unlinked/
    );
    expect(wrapper.get('a[href="/settings#imports"]').text()).toBe(
      'app_bar.log_sync.manage_in_settings'
    );
    expect(wrapper.text()).toContain('app_bar.log_sync.screenshots.position_hint');
    expect(mockStore.linkFolder).not.toHaveBeenCalled();
    expect(mockRaidSession.start).not.toHaveBeenCalled();
    await wrapper.get('[data-testid="app-bar-log-sync-choose"]').trigger('click');
    expect(mockStore.linkFolder).toHaveBeenCalledWith({ remember: true, enableLive: true });
    await wrapper.get('[data-testid="app-bar-raid-position-choose"]').trigger('click');
    expect(mockRaidSession.start).toHaveBeenCalledWith(true);
    wrapper.unmount();
  });
  it('shows the manual import path without unsupported picker actions', async () => {
    mockStore.supported = false;
    raidState.supported = false;
    mockStore.status = 'watching';
    raidState.watcherStatus = 'watching';
    const wrapper = createWrapper(true);
    await wrapper.vm.$nextTick();
    const trigger = wrapper.get('[data-testid="app-bar-log-sync"]');
    expect(trigger.attributes('data-status')).toBe('unsupported');
    expect(trigger.attributes('data-raid-status')).toBe('unsupported');
    expect(trigger.find('[data-testid="app-bar-logs-indicator"]').exists()).toBe(true);
    expect(trigger.find('[data-testid="app-bar-raid-position-indicator"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('settings.log_import.live_sync.unsupported_hint');
    expect(wrapper.text()).toContain('settings.log_import.live_sync.folder_browser_hint');
    expect(wrapper.find('a[href="/resources/tarkovmonitor"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="app-bar-log-sync-choose"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="app-bar-raid-position-choose"]').exists()).toBe(false);
    expect(wrapper.get('a[href="/settings#imports"]').text()).toBe(
      'app_bar.log_sync.import_logs_once'
    );
    wrapper.unmount();
  });
  it('renders when only screenshots watcher is linked and offers logs linking CTA', async () => {
    raidState.status = 'watching';
    raidState.watcherStatus = 'watching';
    raidState.watchEnabled = true;
    raidState.rememberedFolder = 'Screenshots';
    const wrapper = createWrapper(true);
    expect(wrapper.find('[data-testid="app-bar-log-sync"]').exists()).toBe(true);
    expect(
      wrapper.get('[data-testid="app-bar-raid-position-follow"]').attributes('aria-label')
    ).toBe('maps.raid_position.center_on_screenshots');
    expect(wrapper.find('[data-testid="app-bar-raid-position-indicator"]').exists()).toBe(true);
    await wrapper.get('[data-testid="app-bar-log-sync-choose"]').trigger('click');
    expect(mockStore.linkFolder).toHaveBeenCalledWith({ remember: true, enableLive: true });
    wrapper.unmount();
  });
  it('explains screenshot updates and never labels the position watcher as live', async () => {
    mockStore.status = 'watching';
    raidState.watcherStatus = 'watching';
    const wrapper = createWrapper(true);
    await flushPromises();
    expect(wrapper.text()).toContain('maps.raid_position.update_note');
    const label = wrapper.get('[data-testid="app-bar-log-sync"]').attributes('aria-label');
    expect(label).toContain('app_bar.log_sync.status.watching');
    expect(label).toContain('maps.raid_position.status_watching');
    expect(wrapper.get('[data-testid="app-bar-raid-position"]').text()).toContain(
      'maps.raid_position.status_watching'
    );
    wrapper.unmount();
  });
  it('offers 1-click resume for logs and screenshots permission prompts', async () => {
    mockStore.status = 'needs_permission';
    raidState.watcherStatus = 'needs_permission';
    raidState.watchEnabled = true;
    raidState.rememberedFolder = 'Screenshots';
    const wrapper = createWrapper(true);
    expect.soft(wrapper.text()).toContain('app_bar.log_sync.screenshots.read_permission_hint');
    expect(wrapper.get('[data-testid="app-bar-raid-position-resume"]').text()).toBe(
      'app_bar.log_sync.screenshots.resume_watching'
    );
    await wrapper.get('[data-testid="app-bar-log-sync-resume"]').trigger('click');
    expect(mockStore.resumeWithPermission).toHaveBeenCalledTimes(1);
    await wrapper.get('[data-testid="app-bar-raid-position-resume"]').trigger('click');
    expect(mockRaidSession.resumeWithPermission).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
  it('lets the player pick a detected account by resolved nickname without exposing full UIDs', async () => {
    mockStore.status = 'needs_review';
    mockStore.reviewReason = 'multiple_accounts';
    mockStore.detectedAccountIds = ['11111111', '22222222'];
    const wrapper = createWrapper(true);
    await flushPromises();
    expect(wrapper.text()).toContain('Dysekt');
    expect(wrapper.text()).toContain('1111');
    expect(wrapper.text()).not.toContain('11111111');
    expect(wrapper.text()).not.toContain('22222222');
    const accountBtn = wrapper.findAll('button').find((b) => b.text().includes('Dysekt'))!;
    await accountBtn.trigger('click');
    expect(mockStore.selectPinnedAccount).toHaveBeenCalledWith('11111111');
    wrapper.unmount();
  });
  it('keeps the sync button busy while another tab checks the logs', async () => {
    mockStore.status = 'watching';
    mockStore.remoteSyncPending = true;
    const wrapper = createWrapper(true);
    const button = wrapper.get('[data-testid="app-bar-log-sync-controls"] button');
    expect(button.attributes('disabled')).toBeDefined();
    mockStore.remoteSyncPending = false;
    await wrapper.vm.$nextTick();
    expect(button.attributes('disabled')).toBeUndefined();
    expect(wrapper.get('[data-testid="app-bar-log-sync"]').attributes('data-status')).toBe(
      'watching'
    );
    wrapper.unmount();
  });
  it('keeps manual sync beside the auto-sync switch and usable when paused', async () => {
    mockStore.status = 'paused';
    mockStore.liveSyncEnabled = false;
    const wrapper = createWrapper(true);
    const controls = wrapper.get('[data-testid="app-bar-log-sync-controls"]');
    expect(controls.get('input').attributes('aria-label')).toBe(
      'settings.log_import.live_sync.toggle_label'
    );
    const sync = controls.get('button');
    expect(sync.text()).toBe('app_bar.log_sync.sync_now_button');
    await sync.trigger('click');
    expect(mockStore.syncNow).toHaveBeenCalledOnce();
    expect(mockStore.enableLiveSync).not.toHaveBeenCalled();
    mockStore.status = 'syncing';
    await wrapper.get('select').setValue('raid_start');
    expect(wrapper.get('[data-testid="app-bar-map-auto-switch-hint"]').text()).toContain(
      'app_bar.log_sync.auto_switch.needs_logs'
    );
    wrapper.unmount();
  });
  it('toggles live sync, screenshot watcher, follow, and displays active raid + auto-switch hints', async () => {
    mockStore.status = 'watching';
    mockStore.recentUpdates = [
      {
        id: 'upd-1',
        questId: 'q1',
        title: 'Debut',
        status: 'completed',
        mode: 'pvp',
        syncedAt: Date.now(),
      },
    ];
    raidState.status = 'watching';
    raidState.watcherStatus = 'watching';
    raidState.watchEnabled = true;
    raidState.rememberedFolder = 'Screenshots';
    raidState.confirmedMapName = 'Customs';
    const wrapper = createWrapper(true);
    expect(wrapper.text()).toContain('Debut');
    expect(wrapper.get('[data-testid="app-bar-active-raid"]').text()).toContain('Customs');
    const switches = wrapper.findAll('input[type="checkbox"]');
    (switches[0]!.element as HTMLInputElement).checked = false;
    await switches[0]!.trigger('change');
    expect(mockStore.disableLiveSync).toHaveBeenCalledTimes(1);
    const raidToggle = wrapper.get('[data-testid="app-bar-raid-position-toggle"]');
    (raidToggle.element as HTMLInputElement).checked = false;
    await raidToggle.trigger('change');
    expect(mockRaidSession.disableWatching).toHaveBeenCalledTimes(1);
    const followToggle = wrapper.get('[data-testid="app-bar-raid-position-follow"]');
    (followToggle.element as HTMLInputElement).checked = true;
    await followToggle.trigger('change');
    expect(mockRaidSession.setFollow).toHaveBeenCalledWith(true);
    const folder = wrapper.get('details');
    expect(folder.element.hasAttribute('open')).toBe(false);
    await folder.get('summary').trigger('click');
    await folder.get('[data-testid="app-bar-raid-position-change"]').trigger('click');
    expect(mockRaidSession.changeFolder).toHaveBeenCalledOnce();
    expect(mockRaidSession.stop).not.toHaveBeenCalled();
    raidState.watcherStatus = 'connecting';
    await wrapper.get('select').setValue('screenshot');
    expect(wrapper.find('[data-testid="app-bar-map-auto-switch-hint"]').exists()).toBe(false);
    mockStore.status = 'paused';
    await wrapper.get('select').setValue('screenshot');
    expect(mockRaidSession.setAutoSwitchMode).toHaveBeenCalledWith('screenshot');
    expect(wrapper.get('[data-testid="app-bar-map-auto-switch-hint"]').text()).toContain(
      'app_bar.log_sync.auto_switch.needs_logs'
    );
    wrapper.unmount();
  });
});
