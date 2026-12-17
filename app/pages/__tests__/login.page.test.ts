// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import LoginPage from '@/pages/login.vue';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import type { OAuthProvider } from '@/composables/useOAuthLogin';
const { authState, navigateToMock } = vi.hoisted(() => ({
  authState: { loggedIn: false },
  navigateToMock: vi.fn(),
}));
mockNuxtImport('useNuxtApp', () => () => ({
  $supabase: { isOfflineMode: false, ready: async () => {}, user: authState },
}));
mockNuxtImport('navigateTo', () => navigateToMock);
mockNuxtImport('useRoute', () => () => ({ query: {} }));
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }));
mockNuxtImport('useToast', () => () => ({ add: vi.fn() }));
vi.mock('@/composables/useOAuthCallbackAnalytics', () => ({
  useOAuthCallbackAnalytics: () => ({ trackPopupCallbacks: vi.fn() }),
}));
vi.mock('@/composables/useOAuthLogin', () => ({
  toProviderLabel: (provider: string) => provider,
  useOAuthLogin: ({
    openPopupOrRedirect,
  }: {
    openPopupOrRedirect: (url: string, provider: OAuthProvider) => boolean;
  }) => ({
    signInWithProvider: (provider: OAuthProvider) =>
      openPopupOrRedirect('https://example.test/oauth', provider),
  }),
}));
vi.mock('@/composables/useSupporterFunnelAnalytics', () => ({
  useSupporterFunnelAnalytics: () => ({ trackLoginComplete: vi.fn() }),
}));
describe('last used sign-in badge', () => {
  const mountPage = () =>
    mount(LoginPage, {
      global: {
        mocks: { $t: (key: string) => key },
        stubs: {
          UBadge: { template: '<span><slot /></span>' },
          UButton: { template: '<button><slot /></button>' },
          UCard: {
            template: '<section><slot name="header" /><slot /><slot name="footer" /></section>',
          },
          UIcon: true,
        },
      },
    });
  beforeEach(() => {
    authState.loggedIn = false;
    localStorage.removeItem(STORAGE_KEYS.lastUsedSignIn);
    sessionStorage.removeItem(STORAGE_KEYS.redirectSignInCandidate);
  });
  afterEach(() => vi.restoreAllMocks());
  it.each(['twitch', 'discord', 'google', 'github'])(
    'marks only the remembered %s button',
    async (provider) => {
      localStorage.setItem(STORAGE_KEYS.lastUsedSignIn, provider);
      const wrapper = mountPage();
      await nextTick();
      const [button] = wrapper.findAll('[aria-description="page.login.last_used"]');
      expect(wrapper.findAll('[aria-description="page.login.last_used"]')).toHaveLength(1);
      expect(button?.attributes('aria-label')).toBe(`page.login.continue_${provider}`);
      expect(button?.text()).toContain('page.login.last_used');
      wrapper.unmount();
    }
  );
  it.each([null, 'unsupported'])('shows no hint for the stored value %s', async (provider) => {
    if (provider) localStorage.setItem(STORAGE_KEYS.lastUsedSignIn, provider);
    const wrapper = mountPage();
    await nextTick();
    expect(wrapper.text()).not.toContain('page.login.last_used');
    expect(wrapper.findAll('[aria-label^="page.login.continue_"]')).toHaveLength(4);
    wrapper.unmount();
  });
  it('keeps the buttons available when browser storage is unavailable', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('Storage unavailable');
    });
    const wrapper = mountPage();
    await nextTick();
    expect(wrapper.text()).not.toContain('page.login.last_used');
    expect(wrapper.findAll('[aria-label^="page.login.continue_"]')).toHaveLength(4);
    wrapper.unmount();
  });
  it.each([false, true])(
    'stores a popup provider only with an authenticated session (%s)',
    async (authenticated) => {
      localStorage.setItem(STORAGE_KEYS.lastUsedSignIn, 'google');
      const popup = { closed: false, close: vi.fn() } as unknown as Window;
      vi.spyOn(window, 'open').mockReturnValue(popup);
      const wrapper = mountPage();
      await wrapper.get('[aria-label="page.login.continue_github"]').trigger('click');
      expect(localStorage.getItem(STORAGE_KEYS.lastUsedSignIn)).toBe('google');
      authState.loggedIn = authenticated;
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: window.location.origin,
          source: popup,
          data: { type: 'OAUTH_SUCCESS' },
        })
      );
      await flushPromises();
      expect(localStorage.getItem(STORAGE_KEYS.lastUsedSignIn)).toBe(
        authenticated ? 'github' : 'google'
      );
      wrapper.unmount();
    }
  );
});
