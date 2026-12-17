// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ConsentPage from '@/pages/oauth/consent.vue';
import { logger } from '@/utils/logger';
const { approveMock, denyMock, detailsMock, getSessionMock, navigateToMock } = vi.hoisted(() => ({
  approveMock: vi.fn(),
  denyMock: vi.fn(),
  detailsMock: vi.fn(),
  getSessionMock: vi.fn(),
  navigateToMock: vi.fn(),
}));
mockNuxtImport('useNuxtApp', () => () => ({
  $supabase: {
    client: {
      auth: {
        getSession: getSessionMock,
        oauth: {
          approveAuthorization: approveMock,
          denyAuthorization: denyMock,
          getAuthorizationDetails: detailsMock,
        },
      },
    },
  },
}));
mockNuxtImport('useRoute', () => () => ({
  fullPath: '/oauth/consent?authorization_id=auth-1',
  query: { authorization_id: 'auth-1' },
}));
mockNuxtImport('navigateTo', () => navigateToMock);
mockNuxtImport('useI18n', () => () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key} ${JSON.stringify(params)}` : key,
}));
vi.mock('@/utils/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
const ORIGIN = 'https://tarkovtracker.test';
const CONSENT_URL = `${ORIGIN}/oauth/consent?authorization_id=auth-1`;
const consentDetails = (overrides: Record<string, unknown> = {}) => ({
  authorization_id: 'auth-1',
  client: { id: 'client-1', name: 'Client App' },
  redirect_uri: 'https://client.test/callback',
  scope: 'openid  profile',
  user: { id: 'user-1', email: 'pilot@example.com' },
  ...overrides,
});
const mountPage = async () => {
  const wrapper = mount(ConsentPage);
  await flushPromises();
  return wrapper;
};
const click = async (wrapper: Awaited<ReturnType<typeof mountPage>>, label: string) => {
  const button = wrapper.findAll('button').find((candidate) => candidate.text() === label);
  expect(button).toBeDefined();
  await button!.trigger('click');
  await flushPromises();
};
describe('OAuth consent page', () => {
  const originalLocation = window.location;
  beforeEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { href: CONSENT_URL, origin: ORIGIN } as Location,
      writable: true,
    });
    getSessionMock.mockResolvedValue({ data: { session: { access_token: 'token' } } });
    detailsMock.mockResolvedValue({ data: consentDetails(), error: null });
  });
  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
      writable: true,
    });
  });
  it('shows the requesting client and its scopes', async () => {
    const wrapper = await mountPage();
    expect(wrapper.text()).toContain('Client App');
    expect(wrapper.findAll('li').map((item) => item.text())).toEqual(['openid', '', 'profile']);
  });
  it('approves, logs a safe summary, and follows the client callback', async () => {
    const redirectUrl = 'https://client.test/callback?code=c1&state=s1';
    approveMock.mockResolvedValue({ data: { redirect_url: redirectUrl }, error: null });
    const wrapper = await mountPage();
    await click(wrapper, 'oauth.consent.approve');
    expect(approveMock).toHaveBeenCalledWith('auth-1');
    expect(logger.debug).toHaveBeenCalledWith('[OAuth] Approving authorization:', 'auth-1');
    expect(logger.debug).toHaveBeenCalledWith('[OAuth] Approve result:', {
      error: null,
      result: {
        approved: true,
        authorizationId: 'auth-1',
        clientId: 'client-1',
        redirectUri: 'https://client.test/callback',
        scopes: ['openid', 'profile'],
      },
    });
    expect(logger.debug).toHaveBeenLastCalledWith(
      '[OAuth] Redirecting to:',
      'https://client.test/callback'
    );
    expect(window.location.href).toBe(redirectUrl);
  });
  it('logs a sanitized approval error and shows its message', async () => {
    const approveError = Object.assign(new Error('Consent expired'), {
      code: 'oauth_expired',
      name: 'AuthApiError',
    });
    approveMock.mockResolvedValue({ data: null, error: approveError });
    const wrapper = await mountPage();
    await click(wrapper, 'oauth.consent.approve');
    expect(logger.debug).toHaveBeenCalledWith('[OAuth] Approve result:', {
      error: { message: 'Consent expired', code: 'oauth_expired', type: 'AuthApiError' },
      result: {
        approved: false,
        authorizationId: 'auth-1',
        clientId: 'client-1',
        redirectUri: undefined,
        scopes: ['openid', 'profile'],
      },
    });
    expect(logger.error).toHaveBeenCalledWith('[OAuth] Approve error:', approveError);
    expect(wrapper.text()).toContain('oauth.consent.error {"error":"Consent expired"}');
    expect(window.location.href).toBe(CONSENT_URL);
  });
  it('summarizes approvals of requests without client or scope details', async () => {
    detailsMock.mockResolvedValue({ data: { authorization_id: 'auth-1' }, error: null });
    approveMock.mockResolvedValue({ data: null, error: null });
    const wrapper = await mountPage();
    await click(wrapper, 'oauth.consent.approve');
    expect(logger.debug).toHaveBeenCalledWith('[OAuth] Approve result:', {
      error: null,
      result: {
        approved: true,
        authorizationId: 'auth-1',
        clientId: null,
        redirectUri: undefined,
        scopes: [],
      },
    });
    expect(wrapper.text()).toContain('oauth.consent.error {"error":"No redirect URL returned"}');
  });
  it('blocks an approval redirect to a different client URI', async () => {
    approveMock.mockResolvedValue({
      data: { redirect_url: 'https://evil.test/callback?code=c1&state=s1' },
      error: null,
    });
    const wrapper = await mountPage();
    await click(wrapper, 'oauth.consent.approve');
    expect(logger.warn).toHaveBeenCalledWith('[OAuth] Blocked invalid redirect URL:', {
      authorizationId: 'auth-1',
      redirectUri: 'https://evil.test/callback',
    });
    expect(wrapper.text()).toContain(
      'oauth.consent.error {"error":"Invalid redirect URL returned"}'
    );
    expect(window.location.href).toBe(CONSENT_URL);
  });
  it('accepts a callback with code and state when no redirect URI is known', async () => {
    detailsMock.mockResolvedValue({
      data: consentDetails({ redirect_uri: undefined }),
      error: null,
    });
    const redirectUrl = 'https://client.test/other-callback?code=c1&state=s1';
    approveMock.mockResolvedValue({ data: { redirect_url: redirectUrl }, error: null });
    const wrapper = await mountPage();
    await click(wrapper, 'oauth.consent.approve');
    expect(window.location.href).toBe(redirectUrl);
  });
  it('uses a generic message when approval throws a non-error value', async () => {
    approveMock.mockRejectedValue('offline');
    const wrapper = await mountPage();
    await click(wrapper, 'oauth.consent.approve');
    expect(wrapper.text()).toContain(
      'oauth.consent.error {"error":"Failed to approve authorization"}'
    );
  });
  it('denies and follows the error callback', async () => {
    const redirectUrl = 'https://client.test/callback?error=access_denied&state=s1';
    denyMock.mockResolvedValue({ data: { redirect_url: redirectUrl }, error: null });
    const wrapper = await mountPage();
    await click(wrapper, 'oauth.consent.deny');
    expect(denyMock).toHaveBeenCalledWith('auth-1');
    expect(logger.debug).toHaveBeenCalledWith('[OAuth] Denying authorization:', 'auth-1');
    expect(logger.debug).toHaveBeenLastCalledWith('[OAuth] Deny result:', {
      authorizationId: 'auth-1',
      redirect_url: 'https://client.test/callback',
    });
    expect(window.location.href).toBe(redirectUrl);
    expect(wrapper.find('.animate-spin').exists()).toBe(false);
  });
  it.each([
    ['a deny error', { data: null, error: new Error('Deny failed') }],
    ['no redirect URL', { data: null, error: null }],
    ['an unsafe redirect URL', { data: { redirect_url: 'javascript:alert(1)' }, error: null }],
  ])('reports a failed denial for %s', async (_case, result) => {
    denyMock.mockResolvedValue(result);
    const wrapper = await mountPage();
    await click(wrapper, 'oauth.consent.deny');
    expect(logger.error).toHaveBeenCalledWith(
      'Failed to deny authorization for authorizationId=auth-1:',
      expect.any(Error)
    );
    expect(wrapper.text()).toContain(
      'oauth.consent.error {"error":"Failed to deny authorization. Please try again."}'
    );
    expect(window.location.href).toBe(CONSENT_URL);
  });
});
