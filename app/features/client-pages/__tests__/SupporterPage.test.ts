// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reactive, ref, toRef } from 'vue';
import SupporterTierCard from '@/features/supporter/SupporterTierCard.vue';
const { fetchStatus, replace, add, query, user, pass } = vi.hoisted(() => ({
  fetchStatus: vi.fn(),
  pass: {
    enabled: false,
    owned: null as object | null,
    status: null as string | null,
    loaded: false,
  },
  replace: vi.fn(),
  add: vi.fn(),
  query: { thanks: 'one_time', keep: 'value' } as Record<string, string>,
  user: { id: 'test-user' as string | null },
}));
const { getUser } = vi.hoisted(() => ({
  getUser: vi.fn(async () => ({ data: { user: user.id ? { id: user.id } : null } })),
}));
const readPassWindow = async () => ({
  data: { starts_at: '2026-12-17T00:00:00Z', ends_at: null },
  error: null,
});
const livePage = vi.hoisted(() => vi.fn());
const currentPass = reactive(pass);
const currentUser = reactive(user);
vi.mock('@/composables/useSupporter', () => ({
  useSupporterRealtime: livePage,
  useSupporter: () => ({
    fetchStatus,
    activeSeasonPass: toRef(currentPass, 'owned'),
    seasonPassStatus: toRef(currentPass, 'status'),
    hasCurrentStatus: toRef(currentPass, 'loaded'),
    loading: ref(false),
    billingSubscription: ref(null),
    isActiveSubscriber: ref(false),
    checkoutPending: ref(false),
    error: ref(null),
  }),
}));
mockNuxtImport('useNuxtApp', () => () => ({
  $supabase: {
    user: currentUser,
    ready: vi.fn(async () => null),
    client: {
      auth: { getUser },
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: readPassWindow }) }) }),
    },
  },
}));
mockNuxtImport('useRuntimeConfig', () => () => ({ public: { seasonPassEnabled: pass.enabled } }));
mockNuxtImport('useRoute', () => () => ({ query }));
mockNuxtImport('useRouter', () => () => ({ replace }));
mockNuxtImport('useToast', () => () => ({ add }));
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key, locale: ref('en') }));
afterEach(() => {
  vi.useRealTimers();
  getUser.mockClear();
  user.id = 'test-user';
  query.thanks = 'one_time';
  delete query.pass;
  pass.enabled = false;
  currentPass.owned = null;
  currentPass.status = null;
  currentPass.loaded = false;
  fetchStatus.mockReset();
});
const mountPage = async (stubPass = true) => {
  const { default: Page } = await import('@/features/client-pages/SupporterPage.client.vue');
  return mount(Page, {
    global: {
      stubs: {
        SupporterStatusBanner: true,
        SupporterTierCard: true,
        SupporterOneTime: true,
        SupporterSeasonPass: stubPass
          ? { template: '<div data-testid="season-pass-card" />' }
          : false,
        UCard: { template: '<div><slot /></div>' },
        UButton: {
          props: ['label', 'disabled'],
          template: '<button :disabled="disabled">{{ label }}</button>',
        },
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
  it('keeps both checkout reads alongside page-scoped updates', async () => {
    vi.useFakeTimers();
    const wrapper = await mountPage();
    expect(livePage).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(3000);
    expect(fetchStatus.mock.calls).toEqual([['test-user'], ['test-user']]);
    wrapper.unmount();
  });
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
    expect(livePage).toHaveBeenCalledOnce();
    expect(add).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
describe('season pass access and confirmation', () => {
  it.each([
    [false, false, false],
    [true, false, true],
    [false, true, true],
  ])('shows the pass card with sales=%s and owned=%s', async (sales, owned, visible) => {
    delete query.thanks;
    pass.enabled = sales;
    pass.owned = owned ? {} : null;
    const wrapper = await mountPage();
    expect(wrapper.find('[data-testid="season-pass-card"]').exists()).toBe(visible);
    wrapper.unmount();
  });
  it('shows pending, then stops fallback reads on a delayed checkout notification', async () => {
    vi.useFakeTimers();
    delete query.thanks;
    query.pass = 'return';
    const wrapper = await mountPage();
    await flushPromises();
    expect(wrapper.text()).toContain('page.supporter.season_pass_confirmation');
    await vi.advanceTimersByTimeAsync(61_000);
    currentPass.owned = {};
    currentPass.status = 'paid';
    await flushPromises();
    expect(wrapper.text()).not.toContain('page.supporter.season_pass_confirmation');
    const lastReadCount = fetchStatus.mock.calls.length;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fetchStatus).toHaveBeenCalledTimes(lastReadCount);
    wrapper.unmount();
  });
  it('ends fallback polling and removes return confirmation on account change', async () => {
    vi.useFakeTimers();
    delete query.thanks;
    query.pass = 'return';
    const wrapper = await mountPage();
    await flushPromises();
    expect(fetchStatus).toHaveBeenCalledExactlyOnceWith('test-user');
    currentUser.id = 'different-user';
    await flushPromises();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fetchStatus).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).not.toContain('page.supporter.season_pass_confirmation');
    wrapper.unmount();
  });
  it('ends automatic checks after six reads and leaves the checkout unconfirmed', async () => {
    vi.useFakeTimers();
    delete query.thanks;
    query.pass = 'return';
    const wrapper = await mountPage();
    await flushPromises();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(wrapper.text()).toContain('page.supporter.season_pass_unconfirmed');
    expect(fetchStatus).toHaveBeenCalledTimes(6);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fetchStatus).toHaveBeenCalledTimes(6);
    wrapper.unmount();
  });
  it('keeps checkout unavailable until loaded and handles processing, failure, and revocation', async () => {
    delete query.thanks;
    pass.enabled = true;
    const wrapper = await mountPage(false);
    await flushPromises();
    const buyButton = () =>
      wrapper
        .findAll('button')
        .find((button) => button.text() === 'page.supporter.season_pass_buy');
    expect(buyButton()?.attributes('disabled')).toBeDefined();
    currentPass.loaded = true;
    currentPass.status = 'open';
    await flushPromises();
    expect(buyButton()?.attributes('disabled')).toBeUndefined();
    currentPass.status = 'processing';
    await flushPromises();
    expect(wrapper.text()).toContain('page.supporter.season_pass_processing');
    expect(buyButton()).toBeUndefined();
    currentPass.status = 'failed';
    await flushPromises();
    expect(wrapper.text()).toContain('page.supporter.season_pass_payment_failed');
    expect(buyButton()?.attributes('disabled')).toBeUndefined();
    currentPass.status = 'revoked';
    await flushPromises();
    expect(wrapper.text()).toContain('page.supporter.season_pass_inactive');
    expect(buyButton()).toBeUndefined();
    wrapper.unmount();
  });
  it('backs off and cancels pending confirmation checks when leaving', async () => {
    vi.useFakeTimers();
    delete query.thanks;
    query.pass = 'return';
    const wrapper = await mountPage();
    await flushPromises();
    expect(fetchStatus).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchStatus).toHaveBeenCalledTimes(3);
    wrapper.unmount();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchStatus).toHaveBeenCalledTimes(3);
  });
});
