// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive, ref, toRef } from 'vue';
import SupporterSeasonPass from '@/features/supporter/SupporterSeasonPass.vue';
import { isSeasonPassOnSale } from '@/features/supporter/useSeasonPassSales';
import type { SupporterAuthState } from '@/features/supporter/useSupporterActions';
const { readWindow, from, logError } = vi.hoisted(() => ({
  readWindow: vi.fn(),
  from: vi.fn(),
  logError: vi.fn(),
}));
const pass = reactive({
  owned: null as { expiresAt: string | null; startedAt: string } | null,
  status: null as string | null,
});
vi.mock('@/composables/useSupporter', () => ({
  useSupporter: () => ({
    activeSeasonPass: toRef(pass, 'owned'),
    seasonPassStatus: toRef(pass, 'status'),
    hasLegacyPass: ref(false),
    billingSubscription: ref(null),
    isActiveSubscriber: ref(false),
    checkoutPending: ref(false),
    loading: ref(false),
    hasCurrentStatus: ref(true),
    error: ref(null),
  }),
}));
vi.mock('@/utils/logger', () => ({
  logger: { error: logError, warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
mockNuxtImport('useNuxtApp', () => () => ({ $supabase: { client: { from } } }));
mockNuxtImport('useRuntimeConfig', () => () => ({ public: { seasonPassEnabled: true } }));
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key, locale: ref('en') }));
const START = '2026-12-17T12:00:00.000Z';
const END = '2027-06-30T09:00:00.000Z';
const BUY = 'page.supporter.season_pass_buy';
const CLOSED = 'page.supporter.season_pass_sales_closed';
const mountPass = async (auth: SupporterAuthState = 'signed_in') => {
  const wrapper = mount(SupporterSeasonPass, {
    props: { auth, confirming: false },
    global: {
      stubs: {
        UCard: { template: '<div><slot /></div>' },
        UBadge: { props: ['label'], template: '<span>{{ label }}</span>' },
        UButton: {
          props: ['label', 'disabled'],
          template: '<button :disabled="disabled">{{ label }}</button>',
        },
        UAlert: true,
      },
    },
  });
  await flushPromises();
  return wrapper;
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime('2027-01-15T00:00:00.000Z');
  from.mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: readWindow }) }) });
  readWindow.mockResolvedValue({ data: { starts_at: START, ends_at: END }, error: null });
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  pass.owned = null;
  pass.status = null;
});
describe('isSeasonPassOnSale', () => {
  it.each([
    ['open window', { starts_at: START, ends_at: END }, '2027-01-15T00:00:00.000Z', true],
    ['no end date', { starts_at: START, ends_at: null }, '2030-01-01T00:00:00.000Z', true],
    ['first moment', { starts_at: START, ends_at: END }, START, true],
    ['before the start', { starts_at: START, ends_at: END }, '2026-12-17T11:59:59.999Z', false],
    ['exact end', { starts_at: START, ends_at: END }, END, false],
    ['no window', null, '2027-01-15T00:00:00.000Z', false],
  ])('handles %s', (_, saleWindow, now, expected) => {
    expect(isSeasonPassOnSale(saleWindow, Date.parse(now))).toBe(expected);
  });
});
describe('season pass sales', () => {
  it.each([END, null])('offers checkout while the window ends at %s', async (endsAt) => {
    readWindow.mockResolvedValue({ data: { starts_at: START, ends_at: endsAt }, error: null });
    const wrapper = await mountPass();
    expect(from).toHaveBeenCalledExactlyOnceWith('season_supporter_pass_windows');
    expect(wrapper.get('button').text()).toBe(BUY);
    expect(wrapper.get('button').attributes('disabled')).toBeUndefined();
    expect(wrapper.text()).not.toContain(CLOSED);
    wrapper.unmount();
  });
  it('closes checkout on an open page when the window ends', async () => {
    vi.setSystemTime(Date.parse(END) - 30_000);
    const wrapper = await mountPass();
    expect(wrapper.find('button').exists()).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(wrapper.find('button').exists()).toBe(false);
    expect(wrapper.text()).toContain(CLOSED);
    wrapper.unmount();
  });
  it('keeps the pass and its end date visible to an owner after sales close', async () => {
    vi.setSystemTime(Date.parse(END) + 1);
    pass.owned = { startedAt: '2027-06-01T00:00:00.000Z', expiresAt: '2027-08-30T00:00:00.000Z' };
    pass.status = 'paid';
    const wrapper = await mountPass();
    expect(wrapper.text()).toContain('page.supporter.season_pass_owned');
    expect(wrapper.text()).toContain('page.supporter.season_pass_deadline');
    expect(wrapper.text()).not.toContain(CLOSED);
    wrapper.unmount();
  });
  it.each([
    ['processing', 'page.supporter.season_pass_processing', false],
    ['revoked', 'page.supporter.season_pass_inactive', false],
    ['failed', 'page.supporter.season_pass_payment_failed', true],
  ])('keeps the %s status visible after sales close', async (status, message, closed) => {
    vi.setSystemTime(Date.parse(END) + 1);
    pass.status = status;
    const wrapper = await mountPass();
    expect(wrapper.text()).toContain(message);
    expect(wrapper.text().includes(CLOSED)).toBe(closed);
    expect(wrapper.find('button').exists()).toBe(false);
    wrapper.unmount();
  });
  it('disables checkout until the window loads', async () => {
    let finish!: (value: unknown) => void;
    readWindow.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const wrapper = await mountPass();
    expect(wrapper.get('button').attributes('disabled')).toBeDefined();
    finish({ data: { starts_at: START, ends_at: END }, error: null });
    await flushPromises();
    expect(wrapper.get('button').attributes('disabled')).toBeUndefined();
    wrapper.unmount();
  });
  it('leaves the decision to the server when the window cannot be read', async () => {
    readWindow.mockResolvedValue({ data: null, error: new Error('offline') });
    const wrapper = await mountPass();
    expect(logError).toHaveBeenCalledOnce();
    expect(wrapper.get('button').attributes('disabled')).toBeUndefined();
    wrapper.unmount();
  });
  it('reads the window only after sign-in is confirmed', async () => {
    const wrapper = await mountPass('pending');
    expect(from).not.toHaveBeenCalled();
    await wrapper.setProps({ auth: 'signed_in' });
    await flushPromises();
    expect(from).toHaveBeenCalledOnce();
    expect(wrapper.find('button').exists()).toBe(true);
    wrapper.unmount();
  });
});
