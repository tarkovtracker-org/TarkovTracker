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
  stage: CallbackStage;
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
const sendEvent = ({ stage, method }: CallbackEvent) => {
  try {
    window.gtag?.('event', callbackEvents[stage], { method });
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
  const trackCallback = (stage: CallbackStage, method?: OAuthProvider) => {
    if (!import.meta.client || !isAccepted.value) return;
    const event = { stage, method: method ?? getMethod() };
    if (window.__ttGoogleAnalyticsReady) {
      sendEvent(event);
      return;
    }
    queueEvent(event);
  };
  const takePendingEvents = () =>
    pendingEvents
      .splice(0)
      .filter(({ consent, expiresAt }) => state.value === consent && Date.now() <= expiresAt);
  const takePendingCallbacks = () => takePendingEvents().map(({ event }) => event.stage);
  const trackPopupCallbacks = (stages: unknown, method: OAuthProvider) => {
    if (!Array.isArray(stages)) return;
    stages.slice(0, MAX_PENDING_EVENTS).forEach((stage: unknown) => {
      if (typeof stage === 'string' && Object.hasOwn(callbackEvents, stage)) {
        trackCallback(stage as CallbackStage, method);
      }
    });
  };
  const flushCallbacks = () => {
    if (!isAccepted.value || !window.__ttGoogleAnalyticsReady) return;
    takePendingEvents().forEach(({ event }) => sendEvent(event));
  };
  return { trackCallback, flushCallbacks, takePendingCallbacks, trackPopupCallbacks };
}
