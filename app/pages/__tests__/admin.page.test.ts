// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import AdminPage from '@/pages/admin.vue';
const state = {
  hasInitiallyLoaded: true,
  isAdmin: true,
  loadError: null as Error | null,
};
const pushMock = vi.fn();
const localLauncher = 'a[href="http://127.0.0.1:5173/"]';
mockNuxtImport('definePageMeta', () => () => {});
mockNuxtImport('useSeoMeta', () => () => {});
mockNuxtImport('useRouter', () => () => ({
  push: pushMock,
}));
mockNuxtImport('useNuxtApp', () => () => ({
  $supabase: {
    user: {
      displayName: 'Admin',
      email: 'admin@example.com',
    },
  },
}));
vi.mock('@/stores/useSystemStore', () => ({
  useSystemStoreWithSupabase: () => ({
    hasInitiallyLoaded: ref(state.hasInitiallyLoaded),
    loadError: ref(state.loadError),
    systemStore: {
      get isAdmin() {
        return state.isAdmin;
      },
    },
  }),
}));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string) => key,
  }),
}));
describe('admin page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.hasInitiallyLoaded = true;
    state.isAdmin = true;
    state.loadError = null;
  });
  it('renders admin cards for authorized admins', () => {
    const wrapper = mount(AdminPage, {
      global: {
        stubs: {
          AdminAuditLog: { template: '<div data-testid="audit-log" />' },
          AdminCacheCard: { template: '<div data-testid="cache-card" />' },
          AdminSeasonPassReview: true,
          AdminSupporterAccessCard: { template: '<div data-testid="supporter-card" />' },
          AdminTwitchConfigCard: { template: '<div data-testid="twitch-config-card" />' },
          UAlert: true,
          UIcon: true,
        },
      },
    });
    expect(wrapper.get('h1').text()).toBe('common.admin_panel');
    expect(wrapper.find('[data-testid="cache-card"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="audit-log"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="supporter-card"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="twitch-config-card"]').exists()).toBe(true);
    const launcher = wrapper.get(localLauncher);
    expect(launcher.text()).toBe('admin.open_local_weapon_builder');
    expect(launcher.attributes('target')).toBe('_blank');
    expect(launcher.attributes('rel')).toBe('noopener noreferrer');
    expect(wrapper.find('iframe').exists()).toBe(false);
  });
  it('redirects non-admin users to home', async () => {
    state.isAdmin = false;
    const wrapper = mount(AdminPage, {
      global: {
        stubs: {
          AdminAuditLog: true,
          AdminCacheCard: true,
          AdminSeasonPassReview: true,
          AdminSupporterAccessCard: true,
          AdminTwitchConfigCard: true,
          UAlert: true,
          UIcon: true,
        },
      },
    });
    await nextTick();
    expect(pushMock).toHaveBeenCalledWith('/');
    expect(wrapper.find(localLauncher).exists()).toBe(false);
  });
  it('hides the launcher while admin status is loading or failed', () => {
    state.hasInitiallyLoaded = false;
    const loading = mount(AdminPage, { global: { stubs: { UIcon: true } } });
    expect(loading.find(localLauncher).exists()).toBe(false);
    loading.unmount();
    state.hasInitiallyLoaded = true;
    state.loadError = new Error('Unable to check admin access');
    const failed = mount(AdminPage, { global: { stubs: { UAlert: true } } });
    expect(failed.find(localLauncher).exists()).toBe(false);
  });
});
