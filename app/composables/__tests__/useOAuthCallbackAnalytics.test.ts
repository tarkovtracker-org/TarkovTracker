import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useOAuthCallbackAnalytics } from '@/composables/useOAuthCallbackAnalytics';
import type { AnalyticsConsentState } from '@/composables/useAnalyticsConsent';
const consent = ref<AnalyticsConsentState>({ status: 'accepted', updatedAt: null });
vi.mock('@/composables/useAnalyticsConsent', () => ({
  useAnalyticsConsent: () => ({
    isAccepted: computed(() => consent.value.status === 'accepted'),
    state: consent,
  }),
}));
describe('OAuth callback analytics', () => {
  beforeEach(() => {
    consent.value = { status: 'accepted', updatedAt: null };
    window.localStorage.setItem('tt-pending-login-provider', 'discord');
    vi.stubGlobal('gtag', vi.fn());
    vi.stubGlobal('__ttGoogleAnalyticsReady', false);
  });
  afterEach(() => {
    useOAuthCallbackAnalytics().flushCallbacks();
    window.localStorage.removeItem('tt-pending-login-provider');
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  it('flushes arrival then failure once the tag is ready, preserving the original method', () => {
    const { trackCallback, flushCallbacks } = useOAuthCallbackAnalytics();
    trackCallback('arrived');
    trackCallback('provider_error');
    expect(window.gtag).not.toHaveBeenCalled();
    window.localStorage.removeItem('tt-pending-login-provider');
    window.__ttGoogleAnalyticsReady = true;
    flushCallbacks();
    flushCallbacks();
    expect(window.gtag).toHaveBeenCalledTimes(2);
    expect(window.gtag).toHaveBeenNthCalledWith(1, 'event', 'login_callback', {
      method: 'discord',
    });
    expect(window.gtag).toHaveBeenNthCalledWith(2, 'event', 'login_callback_provider_error', {
      method: 'discord',
    });
  });
  it('drops pending events across consent changes even when consent is granted again', () => {
    const { trackCallback, flushCallbacks } = useOAuthCallbackAnalytics();
    trackCallback('arrived');
    consent.value = { status: 'declined', updatedAt: null };
    trackCallback('success');
    consent.value = { status: 'accepted', updatedAt: null };
    window.__ttGoogleAnalyticsReady = true;
    flushCallbacks();
    expect(window.gtag).not.toHaveBeenCalled();
  });
  it('drops expired events and sends an unknown method for invalid storage', () => {
    vi.useFakeTimers();
    const { trackCallback, flushCallbacks } = useOAuthCallbackAnalytics();
    trackCallback('arrived');
    vi.advanceTimersByTime(30_001);
    window.__ttGoogleAnalyticsReady = true;
    flushCallbacks();
    window.localStorage.setItem('tt-pending-login-provider', 'raw-storage-value');
    trackCallback('session_error');
    expect(window.gtag).toHaveBeenCalledExactlyOnceWith('event', 'login_callback_session_error', {
      method: 'unknown',
    });
  });
});
