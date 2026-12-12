// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, effectScope, ref } from 'vue';
import type { AnalyticsConsentState } from '@/composables/useAnalyticsConsent';
import { createDeferred } from '#tests/test-helpers/createDeferred';
const shouldEnableAnalyticsIntegrations = vi.fn(() => true);
const runtimeConfig = {
  public: {
    appUrl: 'https://tarkovtracker.org',
    googleAnalyticsMeasurementId: 'G-ABCDEF1234',
  },
};
const analyticsConsentState = ref<AnalyticsConsentState>({
  status: 'accepted',
  updatedAt: '2026-03-09T00:00:00.000Z',
});
const createRoute = (fullPath: string): RouterRouteLike => {
  const url = new URL(fullPath, 'https://tarkovtracker.org');
  return {
    fullPath,
    path: url.pathname,
    query: Object.fromEntries(url.searchParams.entries()),
  };
};
const removeAfterEach = vi.fn();
type RouterRouteLike = {
  fullPath: string;
  path: string;
  query: Record<string, string | string[]>;
};
const currentRoute = ref<RouterRouteLike>(createRoute('/'));
let afterEachHandler: ((to: RouterRouteLike) => void | Promise<void>) | null = null;
const routerIsReadyMock = vi.fn().mockResolvedValue(undefined);
mockNuxtImport('useRuntimeConfig', () => () => runtimeConfig);
mockNuxtImport('useRouter', () => () => ({
  afterEach: vi.fn((handler: (to: RouterRouteLike) => void | Promise<void>) => {
    afterEachHandler = handler;
    return removeAfterEach;
  }),
  currentRoute,
  isReady: routerIsReadyMock,
}));
vi.mock('@/composables/useAnalyticsConsent', () => ({
  useAnalyticsConsent: () => ({
    state: analyticsConsentState,
    isAccepted: computed(() => analyticsConsentState.value.status === 'accepted'),
  }),
}));
vi.mock('@/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));
vi.mock('@/utils/runtimeConfig', () => ({
  shouldEnableAnalyticsIntegrations,
}));
const getNormalizedDataLayer = () => {
  return (window.dataLayer || []).map((entry) => {
    if (Array.isArray(entry) || Object.prototype.toString.call(entry) === '[object Arguments]') {
      return Array.from(entry as ArrayLike<unknown>);
    }
    return entry;
  });
};
const expectAnalyticsInitialized = (
  measurementId: string,
  pagePath = currentRoute.value.fullPath
) => {
  expect(window.gtag).toBeTypeOf('function');
  expect(getNormalizedDataLayer()).toEqual(
    expect.arrayContaining([
      ['js', expect.any(Date)],
      [
        'config',
        measurementId,
        expect.objectContaining({
          allow_ad_personalization_signals: false,
          allow_google_signals: false,
          send_page_view: false,
          transport_type: 'beacon',
        }),
      ],
      [
        'event',
        'page_view',
        expect.objectContaining({
          page_location: `${window.location.origin}${pagePath}`,
          page_path: pagePath,
          page_title: document.title,
        }),
      ],
    ])
  );
};
const flushAnalyticsSync = async () => {
  await flushPromises();
  await flushPromises();
};
describe('google analytics plugin', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubEnv('MODE', 'development');
    window.happyDOM.settings.handleDisabledFileLoadingAsSuccess = false;
    analyticsConsentState.value = {
      status: 'accepted',
      updatedAt: '2026-03-09T00:00:00.000Z',
    };
    currentRoute.value = createRoute('/');
    afterEachHandler = null;
    routerIsReadyMock.mockReset();
    routerIsReadyMock.mockResolvedValue(undefined);
    shouldEnableAnalyticsIntegrations.mockReset();
    shouldEnableAnalyticsIntegrations.mockReturnValue(true);
    runtimeConfig.public.googleAnalyticsMeasurementId = 'G-ABCDEF1234';
    document.head.innerHTML = '';
    delete window.dataLayer;
    delete window.gtag;
    delete window.__ttGoogleAnalyticsReady;
    delete window['ga-disable-G-ABCDEF1234'];
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    document.head.innerHTML = '';
    delete window.dataLayer;
    delete window.gtag;
    delete window.__ttGoogleAnalyticsReady;
    delete window['ga-disable-G-ABCDEF1234'];
  });
  it('initial successful load with consent granted', async () => {
    window.happyDOM.settings.handleDisabledFileLoadingAsSuccess = true;
    const plugin = (await import('@/plugins/05.google-analytics.client')).default;
    plugin({} as Parameters<typeof plugin>[0]);
    await flushAnalyticsSync();
    const script = document.getElementById('tt-google-analytics') as HTMLScriptElement | null;
    expect(script).toBeTruthy();
    expect(script?.src).toContain(
      `googletagmanager.com/gtag/js?id=${runtimeConfig.public.googleAnalyticsMeasurementId}`
    );
    expect(script?.dataset.loaded).toBe('true');
    expect(window.__ttGoogleAnalyticsReady).toBe(true);
    expectAnalyticsInitialized(runtimeConfig.public.googleAnalyticsMeasurementId);
  });
  it.each(['current', 'revoked', 'expired'])(
    'queues a supporter login once and respects its consent and lifetime (%s)',
    async (pendingState) => {
      const { useSupporterFunnelAnalytics } =
        await import('@/composables/useSupporterFunnelAnalytics');
      const callback = effectScope();
      callback.run(() => useSupporterFunnelAnalytics().trackLoginComplete());
      callback.stop();
      expect(window.gtag).toBeUndefined();
      if (pendingState === 'revoked') {
        analyticsConsentState.value = { status: 'declined', updatedAt: '2026-03-09T00:01:00.000Z' };
        analyticsConsentState.value = { status: 'accepted', updatedAt: '2026-03-09T00:02:00.000Z' };
      }
      const clock =
        pendingState === 'expired'
          ? vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 31_000)
          : undefined;
      try {
        window.happyDOM.settings.handleDisabledFileLoadingAsSuccess = true;
        const plugin = (await import('@/plugins/05.google-analytics.client')).default;
        plugin({} as Parameters<typeof plugin>[0]);
        await flushAnalyticsSync();
        expectAnalyticsInitialized(runtimeConfig.public.googleAnalyticsMeasurementId);
        const loginEvents = () =>
          getNormalizedDataLayer().filter(
            (entry) => Array.isArray(entry) && entry[1] === 'support_login_complete'
          );
        const expected =
          pendingState === 'current' ? [['event', 'support_login_complete', {}]] : [];
        expect(loginEvents()).toEqual(expected);
        useSupporterFunnelAnalytics().flushLoginComplete();
        expect(loginEvents()).toEqual(expected);
      } finally {
        clock?.mockRestore();
      }
    }
  );
  it('tracks canonicalized query strings and strips transient retry params', async () => {
    currentRoute.value = createRoute(
      '/tasks?trader=54cb57776803fa99248b456e&view=maps&_tt_retry=123&view=maps'
    );
    window.happyDOM.settings.handleDisabledFileLoadingAsSuccess = true;
    const plugin = (await import('@/plugins/05.google-analytics.client')).default;
    plugin({} as Parameters<typeof plugin>[0]);
    await flushAnalyticsSync();
    expectAnalyticsInitialized(
      runtimeConfig.public.googleAnalyticsMeasurementId,
      '/tasks?trader=54cb57776803fa99248b456e&view=maps'
    );
  });
  it.each(['authorization_id', 'Authorization_ID', '%61uthorization_id'])(
    'omits OAuth identifiers from page URLs and referrers (%s)',
    async (key) => {
      currentRoute.value = createRoute(`/oauth/consent?${key}=route-private&view=maps`);
      currentRoute.value.query.authorization_id = ['repeat-private', 'second-private'];
      const referrer = vi
        .spyOn(document, 'referrer', 'get')
        .mockReturnValue(
          'https://example.com/oauth?authorization_id=referrer-private#token=fragment-private'
        );
      try {
        window.happyDOM.settings.handleDisabledFileLoadingAsSuccess = true;
        const plugin = (await import('@/plugins/05.google-analytics.client')).default;
        plugin({} as Parameters<typeof plugin>[0]);
        await flushAnalyticsSync();
        expectAnalyticsInitialized(
          runtimeConfig.public.googleAnalyticsMeasurementId,
          '/oauth/consent?view=maps'
        );
        expect(getNormalizedDataLayer()).toContainEqual([
          'set',
          expect.objectContaining({
            page_location: `${window.location.origin}/oauth/consent?view=maps`,
            page_referrer: 'https://example.com/oauth',
          }),
        ]);
        const commands = getNormalizedDataLayer();
        expect(
          commands.findIndex((entry) => Array.isArray(entry) && entry[0] === 'set')
        ).toBeLessThan(
          commands.findIndex((entry) => Array.isArray(entry) && entry[0] === 'config')
        );
        expect(getNormalizedDataLayer()).toContainEqual([
          'event',
          'page_view',
          expect.objectContaining({ page_referrer: 'https://example.com/oauth' }),
        ]);
        await afterEachHandler?.(createRoute('/tasks?authorization_id=next-private&view=maps'));
        expect(getNormalizedDataLayer()).toContainEqual([
          'set',
          expect.objectContaining({
            page_location: `${window.location.origin}/tasks?view=maps`,
            page_referrer: `${window.location.origin}/oauth/consent?view=maps`,
          }),
        ]);
        const emitted = JSON.stringify(getNormalizedDataLayer());
        for (const secret of [
          'route-private',
          'repeat-private',
          'second-private',
          'referrer-private',
          'fragment-private',
          'next-private',
        ]) {
          expect(emitted).not.toContain(secret);
        }
      } finally {
        referrer.mockRestore();
      }
    }
  );
  it.each([
    'javascript:referrer-private',
    'file:///oauth?authorization_id=referrer-private',
    '/oauth?authorization_id=referrer-private',
    'https://[referrer-private',
  ])(
    'explicitly clears invalid document referrers in tracker defaults and page views (%s)',
    async (rawReferrer) => {
      const referrer = vi.spyOn(document, 'referrer', 'get').mockReturnValue(rawReferrer);
      try {
        window.happyDOM.settings.handleDisabledFileLoadingAsSuccess = true;
        const plugin = (await import('@/plugins/05.google-analytics.client')).default;
        plugin({} as Parameters<typeof plugin>[0]);
        await flushAnalyticsSync();
        const commands = getNormalizedDataLayer();
        const globalDefaults = commands.filter(
          (entry) => Array.isArray(entry) && entry[0] === 'set'
        );
        expect(globalDefaults.length).toBeGreaterThanOrEqual(2);
        for (const defaults of globalDefaults) {
          expect(defaults).toEqual(['set', expect.objectContaining({ page_referrer: '' })]);
        }
        expect(commands).toContainEqual([
          'event',
          'page_view',
          expect.objectContaining({ page_referrer: '' }),
        ]);
        expect(JSON.stringify(commands)).not.toContain('referrer-private');
      } finally {
        referrer.mockRestore();
      }
    }
  );
  it('consent denial before script loads', async () => {
    analyticsConsentState.value = {
      status: 'declined',
      updatedAt: '2026-03-09T00:00:00.000Z',
    };
    window.happyDOM.settings.handleDisabledFileLoadingAsSuccess = true;
    const plugin = (await import('@/plugins/05.google-analytics.client')).default;
    plugin({} as Parameters<typeof plugin>[0]);
    await flushAnalyticsSync();
    expect(document.getElementById('tt-google-analytics')).toBeNull();
    expect(window.__ttGoogleAnalyticsReady).toBe(false);
    analyticsConsentState.value = {
      status: 'accepted',
      updatedAt: '2026-03-09T00:01:00.000Z',
    };
    await flushAnalyticsSync();
    const script = document.getElementById('tt-google-analytics') as HTMLScriptElement | null;
    expect(script).toBeTruthy();
    expect(script?.src).toContain(
      `googletagmanager.com/gtag/js?id=${runtimeConfig.public.googleAnalyticsMeasurementId}`
    );
    expect(script?.dataset.loaded).toBe('true');
    expect(window.__ttGoogleAnalyticsReady).toBe(true);
    expectAnalyticsInitialized(runtimeConfig.public.googleAnalyticsMeasurementId);
  });
  it('does not initialize analytics for an invalid measurement ID', async () => {
    runtimeConfig.public.googleAnalyticsMeasurementId = '';
    const plugin = (await import('@/plugins/05.google-analytics.client')).default;
    plugin({} as Parameters<typeof plugin>[0]);
    await flushAnalyticsSync();
    expect(document.getElementById('tt-google-analytics')).toBeNull();
    expect(window.dataLayer).toBeUndefined();
    expect(window.gtag).toBeUndefined();
  });
  it('skips initialization when analytics runtime is disabled', async () => {
    shouldEnableAnalyticsIntegrations.mockReturnValueOnce(false);
    const plugin = (await import('@/plugins/05.google-analytics.client')).default;
    plugin({} as Parameters<typeof plugin>[0]);
    await flushAnalyticsSync();
    expect(document.getElementById('tt-google-analytics')).toBeNull();
    expect(window.dataLayer).toBeUndefined();
    expect(window.gtag).toBeUndefined();
  });
  it('removes a failed script and recreates it after consent is re-accepted', async () => {
    const originalScript = document.createElement('script');
    originalScript.id = 'tt-google-analytics';
    document.head.appendChild(originalScript);
    const plugin = (await import('@/plugins/05.google-analytics.client')).default;
    plugin({} as Parameters<typeof plugin>[0]);
    await flushAnalyticsSync();
    expect(originalScript).toBeTruthy();
    originalScript.dispatchEvent(new Event('error'));
    await flushAnalyticsSync();
    expect(document.getElementById('tt-google-analytics')).toBeNull();
    window.happyDOM.settings.handleDisabledFileLoadingAsSuccess = true;
    analyticsConsentState.value = {
      status: 'declined',
      updatedAt: '2026-03-09T00:01:00.000Z',
    };
    await flushAnalyticsSync();
    analyticsConsentState.value = {
      status: 'accepted',
      updatedAt: '2026-03-09T00:02:00.000Z',
    };
    await flushAnalyticsSync();
    const replacementScript = document.getElementById(
      'tt-google-analytics'
    ) as HTMLScriptElement | null;
    expect(replacementScript).toBeTruthy();
    expect(replacementScript).not.toBe(originalScript);
    expect(replacementScript?.src).toContain('googletagmanager.com/gtag/js?id=G-ABCDEF1234');
    expect(replacementScript?.dataset.loaded).toBe('true');
  });
  it('tracks route changes with normalized page paths', async () => {
    window.happyDOM.settings.handleDisabledFileLoadingAsSuccess = true;
    const plugin = (await import('@/plugins/05.google-analytics.client')).default;
    plugin({} as Parameters<typeof plugin>[0]);
    await flushAnalyticsSync();
    currentRoute.value = createRoute('/needed-items?type=hideout&type=hideout');
    await afterEachHandler?.(currentRoute.value);
    await flushAnalyticsSync();
    expectAnalyticsInitialized(
      runtimeConfig.public.googleAnalyticsMeasurementId,
      '/needed-items?type=hideout'
    );
  });
  it('omits search terms from tracker defaults, views, and referrers', async () => {
    currentRoute.value = createRoute('/needed-items?type=hideout&q=private-initial');
    window.happyDOM.settings.handleDisabledFileLoadingAsSuccess = true;
    const plugin = (await import('@/plugins/05.google-analytics.client')).default;
    plugin({} as Parameters<typeof plugin>[0]);
    await flushAnalyticsSync();
    await afterEachHandler?.(createRoute('/needed-items?type=hideout&q=private-changed'));
    await afterEachHandler?.(createRoute('/needed-items?type=hideout'));
    const views = () =>
      getNormalizedDataLayer().filter(
        (entry) => Array.isArray(entry) && entry[0] === 'event' && entry[1] === 'page_view'
      );
    expect(views()).toHaveLength(1);
    expectAnalyticsInitialized(
      runtimeConfig.public.googleAnalyticsMeasurementId,
      '/needed-items?type=hideout'
    );
    await afterEachHandler?.(createRoute('/tasks?q=private-next'));
    expect(views()).toHaveLength(2);
    expect(JSON.stringify(getNormalizedDataLayer())).not.toContain('private-');
  });
  it('initializes the queueing gtag stub before router readiness completes', async () => {
    window.happyDOM.settings.handleDisabledFileLoadingAsSuccess = true;
    const routerReadyDeferred = createDeferred<undefined>();
    routerIsReadyMock.mockReturnValueOnce(routerReadyDeferred.promise);
    const plugin = (await import('@/plugins/05.google-analytics.client')).default;
    plugin({} as Parameters<typeof plugin>[0]);
    await flushPromises();
    expect(window.gtag).toBeTypeOf('function');
    window.gtag?.('event', 'login_start', { method: 'discord' });
    expect(getNormalizedDataLayer()).toEqual(
      expect.arrayContaining([['event', 'login_start', { method: 'discord' }]])
    );
    routerReadyDeferred.resolve(undefined);
    await flushAnalyticsSync();
  });
});
