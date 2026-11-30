// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import type { BillingInterval, SupporterTier } from '@/features/supporter/supporterTypes';
import type { SupporterAuthState } from '@/features/supporter/useSupporterActions';
const composableError = ref<string | null>(null);
const checkoutPending = ref(false);
const isSubscribed = ref(true);
const billingSubscription = ref({ tier: 'scav' });
const mockCreateCheckout = vi.fn();
const mockOpenBillingPortal = vi.fn();
vi.mock('@/composables/useSupporter', () => ({
  useSupporter: () => ({
    createCheckout: mockCreateCheckout,
    checkoutPending,
    error: composableError,
    isSubscribed,
    billingSubscription,
    openBillingPortal: mockOpenBillingPortal,
  }),
}));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    locale: ref('en-US'),
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));
vi.mock('@/utils/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
const tier: SupporterTier = { id: 'chad', baseMonthly: 10 };
const stubs = {
  UAlert: {
    props: ['title', 'description'],
    template: '<div role="alert">{{ description }}</div>',
  },
  UButton: {
    emits: ['click'],
    props: ['disabled', 'label', 'loading', 'to'],
    template:
      '<button :disabled="disabled" :data-to="to" @click="$emit(\'click\')">{{ label }}</button>',
  },
  UIcon: true,
};
const mountCard = async (
  auth: SupporterAuthState = 'signed_in',
  interval: BillingInterval = 'monthly'
) => {
  const { default: SupporterTierCard } = await import('@/features/supporter/SupporterTierCard.vue');
  return mount(SupporterTierCard, { props: { auth, interval, tier }, global: { stubs } });
};
describe('SupporterTierCard', () => {
  beforeEach(() => {
    composableError.value = null;
    checkoutPending.value = false;
    isSubscribed.value = true;
    billingSubscription.value = { tier: 'scav' };
    mockCreateCheckout.mockReset().mockResolvedValue(null);
    mockOpenBillingPortal.mockReset().mockResolvedValue(null);
  });
  it('uses Customer Portal instead of Checkout when an active subscriber changes tiers', async () => {
    const wrapper = await mountCard();
    const button = wrapper.get('button');
    expect(button.text()).toBe('page.supporter.tier_change_cta');
    await button.trigger('click');
    await flushPromises();
    expect(mockOpenBillingPortal).toHaveBeenCalledTimes(1);
    expect(mockCreateCheckout).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('starts subscription checkout for a signed-in visitor without a plan', async () => {
    isSubscribed.value = false;
    const wrapper = await mountCard('signed_in', 'yearly');
    const button = wrapper.get('button');
    expect(button.text()).toBe('page.supporter.tier_cta');
    await button.trigger('click');
    await flushPromises();
    expect(mockCreateCheckout).toHaveBeenCalledExactlyOnceWith({
      mode: 'subscription',
      tier: 'chad',
      interval: 'yearly',
    });
    expect(wrapper.get('[role="alert"]').text()).toBe('page.supporter.checkout_error_generic');
    wrapper.unmount();
  });
  it.each([false, true])(
    'waits for auth before allowing checkout or plan changes (subscribed: %s)',
    async (subscribed) => {
      isSubscribed.value = subscribed;
      const wrapper = await mountCard('pending');
      const button = wrapper.get('button');
      expect(button.attributes('disabled')).toBeDefined();
      await button.trigger('click');
      expect(mockOpenBillingPortal).not.toHaveBeenCalled();
      expect(mockCreateCheckout).not.toHaveBeenCalled();
      wrapper.unmount();
    }
  );
  it('keeps checkout disabled while this card has a portal request open', async () => {
    let resolvePortal!: (url: string | null) => void;
    mockOpenBillingPortal.mockReturnValue(new Promise((resolve) => (resolvePortal = resolve)));
    const wrapper = await mountCard();
    await wrapper.get('button').trigger('click');
    isSubscribed.value = false;
    await flushPromises();
    const button = wrapper.get('button');
    expect(button.text()).toBe('page.supporter.tier_cta');
    expect(button.attributes('disabled')).toBeDefined();
    resolvePortal(null);
    await flushPromises();
    expect(wrapper.get('button').attributes('disabled')).toBeUndefined();
    wrapper.unmount();
  });
  it('sends signed-out visitors to login instead of checkout', async () => {
    isSubscribed.value = false;
    const wrapper = await mountCard('signed_out');
    const button = wrapper.get('button');
    expect(button.text()).toBe('page.supporter.tier_login_cta');
    expect(button.attributes('data-to')).toBe('/login?redirect=/supporter');
    await button.trigger('click');
    expect(mockCreateCheckout).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('disables subscription checkout while another checkout is pending', async () => {
    isSubscribed.value = false;
    checkoutPending.value = true;
    const wrapper = await mountCard();
    const button = wrapper.get('button');
    expect(button.attributes('disabled')).toBeDefined();
    checkoutPending.value = false;
    await flushPromises();
    expect(button.attributes('disabled')).toBeUndefined();
    wrapper.unmount();
  });
  it('marks the billed plan as current and leaves billing management to the status banner', async () => {
    billingSubscription.value = { tier: 'chad' };
    const wrapper = await mountCard();
    const button = wrapper.get('button');
    expect(button.text()).toBe('page.supporter.current_tier_badge');
    expect(button.attributes('disabled')).toBeDefined();
    await button.trigger('click');
    expect(mockOpenBillingPortal).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('lists only the perks a tier adds on top of the tier it includes', async () => {
    const wrapper = await mountCard();
    const text = wrapper.text();
    expect(text).toContain(
      'page.supporter.perks_includes:{"tier":"page.supporter.tier_timmy_name"}'
    );
    expect(text).toContain('page.supporter.perk_feature_voting');
    expect(text).toContain(
      'page.supporter.perk_discord_role_upgrade:{"tier":"page.supporter.tier_chad_name","previous":"page.supporter.tier_timmy_name"}'
    );
    expect(text).not.toContain('page.supporter.perk_badge');
    wrapper.unmount();
  });
});
