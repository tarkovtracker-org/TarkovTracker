// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SupporterTierCard from '@/features/supporter/SupporterTierCard.vue';
const { fetchStatus, replace, add, query, user } = vi.hoisted(() => ({
  fetchStatus: vi.fn(),
  replace: vi.fn(),
  add: vi.fn(),
  query: { thanks: 'one_time', keep: 'value' } as Record<string, string>,
  user: { id: 'test-user' as string | null },
}));
const { getUser } = vi.hoisted(() => ({
  getUser: vi.fn(async () => ({ data: { user: user.id ? { id: user.id } : null } })),
}));
vi.mock('@/composables/useSupporter', () => ({ useSupporter: () => ({ fetchStatus }) }));
mockNuxtImport('useNuxtApp', () => () => ({
  $supabase: { user, ready: vi.fn(async () => null), client: { auth: { getUser } } },
}));
mockNuxtImport('useRuntimeConfig', () => () => ({ public: { seasonPassEnabled: false } }));
mockNuxtImport('useRoute', () => () => ({ query }));
mockNuxtImport('useRouter', () => () => ({ replace }));
mockNuxtImport('useToast', () => () => ({ add }));
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }));
afterEach(() => {
  vi.useRealTimers();
  getUser.mockClear();
  user.id = 'test-user';
  query.thanks = 'one_time';
});
const mountPage = async () => {
  const { default: Page } = await import('@/features/client-pages/SupporterPage.client.vue');
  return mount(Page, {
    global: {
      stubs: {
        SupporterStatusBanner: true,
        SupporterTierCard: true,
        SupporterOneTime: true,
        UAlert: { props: ['title'], template: '<div role="alert">{{ title }}</div>' },
      },
    },
  });
};
describe('supporter billing intervals', () => {
  it('defaults all tiers to monthly and allows switching to yearly', async () => {
    delete query.thanks;
    const wrapper = await mountPage();
    const tiers = wrapper.findAllComponents(SupporterTierCard);
    expect(tiers.map((tier) => tier.props('interval'))).toEqual(['monthly', 'monthly', 'monthly']);
    expect(wrapper.get('button[aria-pressed="true"]').text()).toBe(
      'page.supporter.billing_monthly'
    );
    const yearlyOption = wrapper
      .findAll('button[aria-pressed]')
      .find((button) => button.text().includes('page.supporter.billing_yearly'));
    expect(yearlyOption).toBeDefined();
    await yearlyOption!.trigger('click');
    expect(tiers.map((tier) => tier.props('interval'))).toEqual(['yearly', 'yearly', 'yearly']);
    wrapper.unmount();
  });
});
describe('supporter sign-in notice', () => {
  it('shows one page-level login notice only after auth resolves signed out', async () => {
    delete query.thanks;
    user.id = null;
    const wrapper = await mountPage();
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    await flushPromises();
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(1);
    expect(wrapper.get('[role="alert"]').text()).toBe('page.supporter.login_required_title');
    wrapper.unmount();
  });
  it('hides the login notice for signed-in visitors', async () => {
    delete query.thanks;
    const wrapper = await mountPage();
    await flushPromises();
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(getUser).toHaveBeenCalledOnce();
    wrapper.unmount();
  });
});
describe('supporter return flow', () => {
  it('cancels return polling when navigating away', async () => {
    vi.useFakeTimers();
    const wrapper = await mountPage();
    expect(fetchStatus).toHaveBeenCalledExactlyOnceWith('test-user');
    wrapper.unmount();
    await vi.advanceTimersByTimeAsync(3000);
    expect(fetchStatus).toHaveBeenCalledTimes(1);
  });
  it('refreshes the current account once and polls only a still-authenticated account', async () => {
    vi.useFakeTimers();
    const wrapper = await mountPage();
    expect(fetchStatus).toHaveBeenCalledExactlyOnceWith('test-user');
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'page.supporter.thanks_one_time_title' })
    );
    expect(replace).toHaveBeenCalledExactlyOnceWith({ query: { keep: 'value' } });
    user.id = null;
    await vi.advanceTimersByTimeAsync(3000);
    expect(fetchStatus).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
  it('leaves ordinary supporter visits free of return polling and notices', async () => {
    delete query.thanks;
    const wrapper = await mountPage();
    expect(fetchStatus).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
