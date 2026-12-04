import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import AppBarLogSyncIndicator from '@/shell/AppBarLogSyncIndicator.vue';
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
  enableLiveSync: vi.fn(async () => true),
  disableLiveSync: vi.fn(),
  resumeWithPermission: vi.fn(async () => true),
  syncNow: vi.fn(async () => true),
  selectPinnedAccount: vi.fn(async () => undefined),
});
vi.mock('@/stores/useEftLogLiveSyncStore', () => ({
  useEftLogLiveSyncStore: () => mockStore,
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
      stubs: {
        AppTooltip: { template: '<div><slot /></div>' },
        NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
        UBadge: { template: '<span><slot /></span>' },
        UButton: {
          props: ['disabled', 'loading'],
          template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
          emits: ['click'],
        },
        UIcon: true,
        UPopover: {
          props: ['open'],
          template: '<div><slot /><slot name="content" /></div>',
        },
        USwitch: {
          props: ['modelValue'],
          emits: ['update:modelValue'],
          template:
            '<input type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)" />',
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
    mockStore.pinnedAccountId = null;
    mockStore.detectedAccountIds = [];
    mockStore.recentUpdates = [];
    mockStore.errorMessage = null;
    vi.clearAllMocks();
  });
  it('renders nothing when unsupported or unlinked', () => {
    const unlinked = createWrapper();
    expect(unlinked.find('[data-testid="app-bar-log-sync"]').exists()).toBe(false);
    unlinked.unmount();
    mockStore.supported = false;
    mockStore.status = 'watching';
    const unsupported = createWrapper();
    expect(unsupported.find('[data-testid="app-bar-log-sync"]').exists()).toBe(false);
    unsupported.unmount();
  });
  it('offers 1-click resume when permission is needed', async () => {
    mockStore.status = 'needs_permission';
    const wrapper = createWrapper(true);
    await wrapper.get('[data-testid="app-bar-log-sync-resume"]').trigger('click');
    expect(mockStore.resumeWithPermission).toHaveBeenCalledTimes(1);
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
  it('toggles live sync and displays recent synced quests', async () => {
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
    const wrapper = createWrapper(true);
    expect(wrapper.text()).toContain('Debut');
    const toggle = wrapper.get('input[type="checkbox"]');
    (toggle.element as HTMLInputElement).checked = false;
    await toggle.trigger('change');
    expect(mockStore.disableLiveSync).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
});
