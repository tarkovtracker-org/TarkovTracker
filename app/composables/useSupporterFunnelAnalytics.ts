import { useAnalyticsConsent } from '@/composables/useAnalyticsConsent';
import type { BillingInterval, SupporterTier } from '@/features/supporter/supporterTypes';
type SupporterOffer =
  | { offer_type: 'one_time' }
  | {
      offer_type: 'subscription';
      tier: SupporterTier['id'] | undefined;
      billing_interval: BillingInterval | undefined;
    };
export type SupporterCheckoutSelection =
  | { mode: 'payment'; amount?: number; tier?: never; interval?: never }
  | {
      mode: 'subscription';
      tier?: SupporterTier['id'];
      interval?: BillingInterval;
      amount?: never;
    };
type SupporterFunnelEvent =
  | ['support_banner_impression', { variant: 'new' | 'returning' }]
  | ['support_offer_click', SupporterOffer & { login_required: 'yes' | 'no' }]
  | ['support_login_complete']
  | [
      'support_checkout_request' | 'support_checkout_created' | 'support_checkout_error',
      SupporterOffer,
    ];
export const googleAnalyticsReady = ref(false);
export function useSupporterFunnelAnalytics() {
  const { isAccepted } = useAnalyticsConsent();
  const ready = computed(() => googleAnalyticsReady.value && isAccepted.value);
  function track(...[event, params]: SupporterFunnelEvent) {
    if (!import.meta.client || !ready.value || !window.gtag) return false;
    try {
      window.gtag('event', event, params ?? {});
      return true;
    } catch {
      return false;
    }
  }
  return { ready, track };
}
