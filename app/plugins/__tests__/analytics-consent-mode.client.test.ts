// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, ref, type EffectScope } from 'vue';
import type { AnalyticsConsentState } from '@/composables/useAnalyticsConsent';
const logger = vi.hoisted(() => ({ debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() }));
const shouldEnableAnalyticsIntegrations = vi.hoisted(() => vi.fn(() => true));
const runtimeConfig = vi.hoisted(() => ({
  public: {
    appUrl: 'https://tarkovtracker.org',
    googleAnalyticsMeasurementId: 'G-TEST' as unknown,
    microsoftClarityProjectId: '' as unknown,
  },
}));
const useRuntimeConfigMock = vi.hoisted(() => vi.fn(() => runtimeConfig));
const consentState = ref<AnalyticsConsentState>({ status: 'unknown', updatedAt: null });
mockNuxtImport('useRuntimeConfig', () => useRuntimeConfigMock);
vi.mock('@/utils/logger', () => ({ logger }));
vi.mock('@/utils/runtimeConfig', () => ({ shouldEnableAnalyticsIntegrations }));
vi.mock('@/composables/useAnalyticsConsent', () => ({
  useAnalyticsConsent: () => ({ state: consentState }),
}));
const DENIED = {
  ad_personalization: 'denied',
  ad_storage: 'denied',
  ad_user_data: 'denied',
} as const;
let scope: EffectScope | null = null;
const runPlugin = async () => {
  const plugin = (await import('@/plugins/04.analytics-consent-mode.client')).default;
  scope = effectScope();
  await scope.run(() => plugin({} as unknown as Parameters<typeof plugin>[0]));
};
const readDataLayer = () =>
  (window.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>));
describe('analytics consent mode plugin', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('MODE', 'development');
    consentState.value = { status: 'unknown', updatedAt: null };
    runtimeConfig.public.googleAnalyticsMeasurementId = 'G-TEST';
    runtimeConfig.public.microsoftClarityProjectId = '';
    delete window.dataLayer;
    delete window.gtag;
  });
  afterEach(() => {
    scope?.stop();
    scope = null;
    vi.unstubAllEnvs();
  });
  it('does nothing in test mode', async () => {
    vi.stubEnv('MODE', 'test');
    await runPlugin();
    expect(useRuntimeConfigMock).not.toHaveBeenCalled();
    expect(window.dataLayer).toBeUndefined();
  });
  it('checks the analytics gate with the app URL and current hostname', async () => {
    shouldEnableAnalyticsIntegrations.mockReturnValueOnce(false);
    await runPlugin();
    expect(shouldEnableAnalyticsIntegrations).toHaveBeenCalledWith({
      appUrl: 'https://tarkovtracker.org',
      hostname: window.location.hostname,
      isProduction: import.meta.env.PROD,
    });
    expect(window.dataLayer).toBeUndefined();
    expect(window.gtag).toBeUndefined();
  });
  it.each([
    ['blank', '   ', '  '],
    ['missing', undefined, null],
  ])('does nothing when both IDs are %s', async (_label, measurementId, clarityId) => {
    runtimeConfig.public.googleAnalyticsMeasurementId = measurementId;
    runtimeConfig.public.microsoftClarityProjectId = clarityId;
    await runPlugin();
    expect(window.dataLayer).toBeUndefined();
  });
  it.each([
    ['a Google Analytics ID', 'G-TEST', ''],
    ['a Clarity ID', '', 'clarity-id'],
  ])('sets denied defaults and applies the stored consent for %s', async (_label, ga, clarity) => {
    runtimeConfig.public.googleAnalyticsMeasurementId = ga;
    runtimeConfig.public.microsoftClarityProjectId = clarity;
    consentState.value = { status: 'accepted', updatedAt: '2026-01-01T00:00:00.000Z' };
    await runPlugin();
    expect(window.gtag).toBeTypeOf('function');
    expect(readDataLayer()).toEqual([
      ['consent', 'default', { ...DENIED, analytics_storage: 'denied', wait_for_update: 500 }],
      ['consent', 'update', { ...DENIED, analytics_storage: 'granted' }],
    ]);
  });
  it('updates consent when the stored status changes', async () => {
    await runPlugin();
    consentState.value = { status: 'accepted', updatedAt: '2026-01-01T00:00:00.000Z' };
    await flushPromises();
    consentState.value = { status: 'declined', updatedAt: '2026-01-02T00:00:00.000Z' };
    await flushPromises();
    expect(readDataLayer().slice(1)).toEqual([
      ['consent', 'update', { ...DENIED, analytics_storage: 'denied' }],
      ['consent', 'update', { ...DENIED, analytics_storage: 'granted' }],
      ['consent', 'update', { ...DENIED, analytics_storage: 'denied' }],
    ]);
  });
  it('keeps an existing gtag and data layer', async () => {
    const existing: unknown[] = ['earlier'];
    const gtag = vi.fn();
    window.dataLayer = existing;
    window.gtag = gtag;
    await runPlugin();
    expect(window.dataLayer).toBe(existing);
    expect(window.gtag).toBe(gtag);
    expect(gtag.mock.calls).toEqual([
      ['consent', 'default', { ...DENIED, analytics_storage: 'denied', wait_for_update: 500 }],
      ['consent', 'update', { ...DENIED, analytics_storage: 'denied' }],
    ]);
    expect(existing).toEqual(['earlier']);
  });
  it('logs a failed consent update and keeps watching', async () => {
    const error = new Error('gtag failed');
    const gtag = vi.fn((_command: string, action: string) => {
      if (action === 'update') throw error;
    });
    window.gtag = gtag;
    await runPlugin();
    expect(logger.error).toHaveBeenCalledWith(
      '[Analytics] Failed to update consent mode state',
      error
    );
    consentState.value = { status: 'declined', updatedAt: '2026-01-02T00:00:00.000Z' };
    await flushPromises();
    expect(logger.error).toHaveBeenCalledTimes(2);
  });
  it('lets a failing default consent call escape', async () => {
    const error = new Error('gtag failed');
    window.gtag = vi.fn(() => {
      throw error;
    });
    await expect(runPlugin()).rejects.toBe(error);
    expect(logger.error).not.toHaveBeenCalled();
  });
});
