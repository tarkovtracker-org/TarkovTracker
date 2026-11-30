import { useAnalyticsConsent, type AnalyticsConsentState } from '@/composables/useAnalyticsConsent';
import { readPendingLoginProvider } from '@/composables/useProductAnalytics';
import type { OAuthProvider } from '@/composables/useOAuthLogin';
const callbackEvents = {
  arrived: 'login_callback',
  provider_denied: 'login_callback_provider_denied',
  provider_error: 'login_callback_provider_error',
  session_error: 'login_callback_session_error',
  session_timeout: 'login_callback_session_timeout',
  success: 'login_callback_success',
} as const;
type CallbackStage = keyof typeof callbackEvents;
export type OAuthCallbackFailure = Exclude<CallbackStage, 'arrived' | 'success'>;
type CallbackEvent = {
  name: (typeof callbackEvents)[CallbackStage];
  method: OAuthProvider | 'unknown';
};
type PendingEvent = {
  event: CallbackEvent;
  consent: AnalyticsConsentState;
  expiresAt: number;
};
const MAX_PENDING_EVENTS = 8;
const MAX_WAIT_MS = 30_000;
const pendingEvents: PendingEvent[] = [];
const sendEvent = ({ name, method }: CallbackEvent) => {
  try {
    window.gtag?.('event', name, { method });
  } catch {
    // Analytics cannot interrupt sign-in.
  }
};
const getMethod = (): CallbackEvent['method'] => {
  try {
    return readPendingLoginProvider() ?? 'unknown';
  } catch {
    return 'unknown';
  }
};
export function useOAuthCallbackAnalytics() {
  const { isAccepted, state } = useAnalyticsConsent();
  const queueEvent = (event: CallbackEvent) => {
    // A redirect can unmount the callback before gtag loads.
    if (pendingEvents.length === MAX_PENDING_EVENTS) pendingEvents.shift();
    pendingEvents.push({ event, consent: state.value, expiresAt: Date.now() + MAX_WAIT_MS });
  };
  const trackCallback = (stage: CallbackStage) => {
    if (!import.meta.client || !isAccepted.value) return;
    const event = { name: callbackEvents[stage], method: getMethod() };
    if (window.__ttGoogleAnalyticsReady) {
      sendEvent(event);
      return;
    }
    queueEvent(event);
  };
  const flushCallbacks = () => {
    if (!isAccepted.value || !window.__ttGoogleAnalyticsReady) return;
    pendingEvents.splice(0).forEach(({ event, consent, expiresAt }) => {
      if (state.value === consent && Date.now() <= expiresAt) sendEvent(event);
    });
  };
  return { trackCallback, flushCallbacks };
}
