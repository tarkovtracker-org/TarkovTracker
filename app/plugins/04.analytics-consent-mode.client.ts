import {
  useAnalyticsConsent,
  type AnalyticsConsentStatus,
} from '@/composables/useAnalyticsConsent';
import { logger } from '@/utils/logger';
import { shouldEnableAnalyticsIntegrations } from '@/utils/runtimeConfig';
type Gtag = (...args: unknown[]) => void;
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}
function ensureConsentApi() {
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') {
    window.gtag = function () {
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer?.push(arguments);
    };
  }
}
function getConsentPayload(status: 'unknown' | 'accepted' | 'declined') {
  return {
    ad_personalization: 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    analytics_storage: status === 'accepted' ? 'granted' : 'denied',
  } as const;
}
const readConfigId = (value: unknown): string => String(value || '').trim();
const isAnalyticsEnabled = (appUrl: string): boolean =>
  shouldEnableAnalyticsIntegrations({
    appUrl,
    hostname: import.meta.client ? window.location.hostname : undefined,
    isProduction: import.meta.env.PROD,
  });
const hasConsentModeTarget = (publicConfig: {
  googleAnalyticsMeasurementId?: unknown;
  microsoftClarityProjectId?: unknown;
}): boolean => {
  const analyticsMeasurementId = readConfigId(publicConfig.googleAnalyticsMeasurementId);
  const clarityProjectId = readConfigId(publicConfig.microsoftClarityProjectId);
  return Boolean(analyticsMeasurementId || clarityProjectId);
};
/** Consent mode runs outside tests, with analytics enabled and a GA or Clarity ID set. */
const shouldInstallConsentMode = (): boolean => {
  if (import.meta.env.MODE === 'test') {
    return false;
  }
  const runtimeConfig = useRuntimeConfig();
  return (
    isAnalyticsEnabled(runtimeConfig.public.appUrl) && hasConsentModeTarget(runtimeConfig.public)
  );
};
const applyDefaultConsent = (): void => {
  window.gtag?.('consent', 'default', {
    ...getConsentPayload('unknown'),
    wait_for_update: 500,
  });
};
const updateConsentMode = (status: AnalyticsConsentStatus): void => {
  try {
    ensureConsentApi();
    window.gtag?.('consent', 'update', getConsentPayload(status));
  } catch (error) {
    logger.error('[Analytics] Failed to update consent mode state', error);
  }
};
export default defineNuxtPlugin(() => {
  if (!shouldInstallConsentMode()) {
    return;
  }
  const { state } = useAnalyticsConsent();
  ensureConsentApi();
  applyDefaultConsent();
  const stopConsentWatch = watch(() => state.value.status, updateConsentMode, {
    immediate: true,
  });
  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      stopConsentWatch();
    });
  }
});
