import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { defineComponent } from 'vue';
import App from '@/app.vue';
const logger = vi.hoisted(() => ({ debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() }));
const translations = vi.hoisted(() => ({ current: {} as Record<string, string> }));
const boundary = vi.hoisted(() => ({ error: undefined as unknown, showError: false }));
vi.mock('@/utils/logger', () => ({ logger }));
vi.mock('@/composables/useRouteSeo', () => ({ useRouteSeo: () => undefined }));
vi.mock('@/features/maps/composables/useAppRaidPosition', () => ({
  provideAppRaidPosition: () => undefined,
}));
vi.mock('@/features/maps/composables/useAppTeamMapPositions', () => ({
  provideAppTeamMapPositions: () => undefined,
}));
vi.mock('@/components/AppInitialization.client.vue', () => ({
  default: { name: 'AppInitialization', render: () => null },
}));
mockNuxtImport('useI18n', () => () => ({
  locale: { value: 'en' },
  t: (key: string, fallback?: unknown) =>
    translations.current[key] ?? (typeof fallback === 'string' ? fallback : key),
}));
const RETRY_KEY = 'tt:auto-reload-on-asset-error';
const NOW = 1_700_000_000_000;
const CHUNK_FALLBACK =
  'A required app file could not load. Please retry. If this keeps happening, your ISP or region may be blocking access.';
const NETWORK_FALLBACK =
  'A required network request was blocked. Please retry. If it keeps failing, try VPN or Cloudflare WARP.';
const LOCALIZED = {
  'common.retry': 'Retry',
  'errors.chunk_load_blocked': 'Chunk blocked',
  'errors.generic_fallback': 'Generic failure',
  'errors.network_access_denied': 'Network blocked',
};
const clearError = vi.fn();
const ErrorBoundaryStub = defineComponent({
  name: 'NuxtErrorBoundary',
  emits: ['error'],
  setup(_props, { slots }) {
    return () =>
      boundary.showError ? slots.error?.({ clearError, error: boundary.error }) : slots.default?.();
  },
});
const mountApp = async (options: { error?: unknown; showError?: boolean } = {}) => {
  boundary.error = options.error;
  boundary.showError = options.showError ?? 'error' in options;
  return await mountSuspended(App, {
    global: {
      stubs: {
        ClientOnly: true,
        NuxtErrorBoundary: ErrorBoundaryStub,
        NuxtLayout: { template: '<div><slot /></div>' },
        NuxtPage: true,
        NuxtRouteAnnouncer: true,
        UApp: { template: '<div><slot /></div>' },
        UButton: { template: '<button><slot /></button>' },
      },
    },
  });
};
const chunkError = () => new Error('Failed to fetch dynamically imported module: /_nuxt/a.js');
describe('app error boundary', () => {
  let replace: MockInstance<(url: string | URL) => void>;
  beforeEach(() => {
    translations.current = { ...LOCALIZED };
    window.sessionStorage.clear();
    replace = vi.spyOn(window.location, 'replace').mockImplementation(() => undefined);
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
  });
  afterEach(() => {
    window.sessionStorage.clear();
  });
  it.each([
    ['a chunk Error', chunkError(), 'Chunk blocked'],
    ['a chunk cause', { cause: new Error('Loading chunk 42 failed') }, 'Chunk blocked'],
    ['a chunk CSS cause', { cause: { message: 'Loading CSS chunk 7 failed' } }, 'Chunk blocked'],
    ['a chunk string reason', { reason: 'ChunkLoadError: missing' }, 'Chunk blocked'],
    ['a module script failure', 'Importing a module script failed.', 'Chunk blocked'],
    ['a network Error', new TypeError('Failed to fetch'), 'Network blocked'],
    ['a network reason', { reason: { message: 'NetworkError when loading' } }, 'Network blocked'],
    ['a network cause', { cause: { message: 'Load failed' } }, 'Network blocked'],
    ['an access denied string', ' ERR_NETWORK_ACCESS_DENIED ', 'Network blocked'],
    ['a trimmed Error message', new Error('  Plain failure  '), 'Plain failure'],
    ['an untrimmed message field', { message: '  untrimmed  ' }, '  untrimmed  '],
    ['a trimmed string', '  text error  ', 'text error'],
    ['a blank message field', { message: '   ' }, 'Generic failure'],
    ['a non-string message', { message: 404 }, 'Generic failure'],
    ['an empty Error', new Error(''), 'Generic failure'],
    ['a cause-only plain message', { cause: new Error('Inner failure') }, 'Generic failure'],
    ['undefined', undefined, 'Generic failure'],
    ['a number', 7, 'Generic failure'],
  ])('shows the message for %s', async (_label, error, expected) => {
    const wrapper = await mountApp({ error });
    expect(wrapper.get('p').element.textContent).toBe(expected);
    expect(wrapper.get('button').text()).toBe('Retry');
  });
  it('falls back to English copy when recovery messages are missing or blank', async () => {
    translations.current = { 'errors.network_access_denied': '   ' };
    const chunk = await mountApp({ error: chunkError() });
    expect(chunk.get('p').element.textContent).toBe(CHUNK_FALLBACK);
    chunk.unmount();
    const network = await mountApp({ error: new Error('Failed to fetch') });
    expect(network.get('p').element.textContent).toBe(NETWORK_FALLBACK);
    network.unmount();
    const generic = await mountApp({ error: new Error('') });
    expect(generic.get('p').element.textContent).toBe('errors.generic_fallback');
    expect(generic.get('button').text()).toBe('Retry');
  });
  it('clears an ordinary page error on retry', async () => {
    const wrapper = await mountApp({ error: new Error('Plain failure') });
    await wrapper.get('button').trigger('click');
    expect(clearError).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(RETRY_KEY)).toBeNull();
  });
  it.each([
    ['chunk', chunkError()],
    ['network', new Error('Failed to fetch')],
  ])('hard reloads a %s error on retry', async (_label, error) => {
    window.sessionStorage.setItem(RETRY_KEY, String(NOW - 1000));
    const wrapper = await mountApp({ error });
    await wrapper.get('button').trigger('click');
    expect(clearError).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(RETRY_KEY)).toBe(String(NOW));
    expect(replace).toHaveBeenCalledTimes(1);
    const target = new URL(String(replace.mock.calls[0]?.[0]));
    expect(target.searchParams.get('_tt_retry')).toBe(String(NOW));
    expect(`${target.origin}${target.pathname}`).toBe(
      `${window.location.origin}${window.location.pathname}`
    );
  });
  const emitPageError = async (error: unknown) => {
    const wrapper = await mountApp();
    wrapper.findComponent(ErrorBoundaryStub).vm.$emit('error', error);
    return wrapper;
  };
  it('logs a page error without reloading for an ordinary error', async () => {
    const error = new Error('Plain failure');
    await emitPageError(error);
    expect(logger.error).toHaveBeenCalledWith('[AppErrorBoundary]', {
      error,
      route: expect.any(String),
    });
    expect(logger.warn).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });
  it.each([
    ['no previous attempt', null],
    ['an attempt older than the cooldown', String(NOW - 120_001)],
    ['an unreadable attempt', 'not-a-number'],
    ['an empty attempt', ''],
  ])('hard reloads a chunk error after %s', async (_label, previous) => {
    if (previous !== null) window.sessionStorage.setItem(RETRY_KEY, previous);
    await emitPageError(chunkError());
    const route = (logger.error.mock.calls[0]?.[1] as { route: string }).route;
    expect(logger.warn).toHaveBeenCalledWith(
      '[ChunkRecovery] Triggering hard reload after chunk load failure',
      { route }
    );
    expect(window.sessionStorage.getItem(RETRY_KEY)).toBe(String(NOW));
    expect(replace).toHaveBeenCalledTimes(1);
  });
  it.each([
    ['inside the cooldown', String(NOW - 60_000)],
    ['exactly at the cooldown', String(NOW - 120_000)],
  ])('does not reload a chunk error %s', async (_label, previous) => {
    window.sessionStorage.setItem(RETRY_KEY, previous);
    await emitPageError(chunkError());
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.warn).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(RETRY_KEY)).toBe(previous);
  });
  it('hard reloads a chunk error when session storage is unavailable', async () => {
    const wrapper = await mountApp();
    const denied = () => {
      throw new Error('denied');
    };
    const storage = { getItem: vi.fn(denied), setItem: vi.fn(denied) };
    // happy-dom's Storage ignores prototype and instance spies, so install a throwing fake.
    const original = Object.getOwnPropertyDescriptor(window, 'sessionStorage');
    Object.defineProperty(window, 'sessionStorage', { configurable: true, value: storage });
    try {
      wrapper.findComponent(ErrorBoundaryStub).vm.$emit('error', chunkError());
    } finally {
      if (original) Object.defineProperty(window, 'sessionStorage', original);
    }
    expect(storage.getItem).toHaveBeenCalledWith(RETRY_KEY);
    expect(storage.setItem).toHaveBeenCalledWith(RETRY_KEY, String(NOW));
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledTimes(1);
  });
});
