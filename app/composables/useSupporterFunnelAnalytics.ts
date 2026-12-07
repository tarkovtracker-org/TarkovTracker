import { useAnalyticsConsent, type AnalyticsConsentState } from '@/composables/useAnalyticsConsent';
import type { BillingInterval, SupporterTier } from '@/features/supporter/supporterTypes';
type SupporterOffer =
  | { offer_type: 'one_time' | 'season_pass' }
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
const LOGIN_EVENT_MAX_WAIT_MS = 30_000;
let pendingLogin: { consent: AnalyticsConsentState; expiresAt: number } | undefined;
export function useSupporterFunnelAnalytics() {
  const { isAccepted, state } = useAnalyticsConsent();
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
  function trackLoginComplete() {
    if (!import.meta.client || !isAccepted.value) return;
    if (ready.value) {
      track('support_login_complete');
      return;
    }
    // The OAuth page can unmount before gtag loads. Retain only the consent
    // snapshot and never replay across a consent change.
    pendingLogin = { consent: state.value, expiresAt: Date.now() + LOGIN_EVENT_MAX_WAIT_MS };
  }
  function flushLoginComplete() {
    const event = pendingLogin;
    pendingLogin = undefined;
    if (event?.consent === state.value && Date.now() <= event.expiresAt) {
      track('support_login_complete');
    }
  }
  return { ready, track, trackLoginComplete, flushLoginComplete };
}
