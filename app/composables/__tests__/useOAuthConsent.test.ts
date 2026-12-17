// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useOAuthConsent } from '@/composables/useOAuthConsent';
import type { logger } from '@/utils/logger';
const { getSessionMock, getAuthorizationDetailsMock } = vi.hoisted(() => ({
  getSessionMock: vi.fn(),
  getAuthorizationDetailsMock: vi.fn(),
}));
mockNuxtImport('useNuxtApp', () => () => ({
  $supabase: {
    client: {
      auth: {
        getSession: getSessionMock,
        oauth: { getAuthorizationDetails: getAuthorizationDetailsMock },
      },
    },
  },
}));
const ORIGIN = 'https://tarkovtracker.test';
const CONSENT_URL = `${ORIGIN}/oauth/consent?authorization_id=auth-1`;
const createLogger = () => ({
  debug: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
});
const setup = (query: Record<string, unknown> = { authorization_id: 'auth-1' }) => {
  const oauthLogger = createLogger();
  const navigateToFn = vi.fn().mockResolvedValue(undefined);
  const consent = useOAuthConsent({
    navigateToFn: navigateToFn as never,
    oauthLogger: oauthLogger as unknown as typeof logger,
    route: { fullPath: '/oauth/consent?authorization_id=auth-1', query: query as never },
  });
  return { consent, navigateToFn, oauthLogger };
};
describe('useOAuthConsent', () => {
  const originalLocation = window.location;
  beforeEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { href: CONSENT_URL, origin: ORIGIN } as Location,
      writable: true,
    });
    getSessionMock.mockResolvedValue({ data: { session: { access_token: 'token' } } });
    getAuthorizationDetailsMock.mockResolvedValue({ data: null, error: null });
  });
  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
      writable: true,
    });
  });
  it('exposes the injected logger and uses fetchAuthorization as init', () => {
    const { consent, oauthLogger } = setup();
    expect(consent.logger).toBe(oauthLogger);
    expect(consent.init).toBe(consent.fetchAuthorization);
    expect(consent.loading.value).toBe(true);
  });
  it.each([{}, { authorization_id: ['auth-1'] }])(
    'reports a missing authorization id without contacting Supabase (%j)',
    async (query) => {
      const { consent } = setup(query);
      await consent.fetchAuthorization();
      expect(consent.error.value).toBe('Missing authorization_id parameter');
      expect(consent.loading.value).toBe(false);
      expect(consent.authorizationId.value).toBe('');
      expect(getSessionMock).not.toHaveBeenCalled();
    }
  );
  it('sends signed-out users to login with the consent URL as redirect', async () => {
    getSessionMock.mockResolvedValue({ data: { session: null } });
    const { consent, navigateToFn } = setup();
    await consent.fetchAuthorization();
    expect(navigateToFn).toHaveBeenCalledWith({
      path: '/login',
      query: { redirect: '/oauth/consent?authorization_id=auth-1' },
    });
    expect(getAuthorizationDetailsMock).not.toHaveBeenCalled();
    expect(consent.loading.value).toBe(false);
    expect(consent.error.value).toBe('');
  });
  it('shows consent details and logs a sanitized copy', async () => {
    const data = {
      authorization_id: 'auth-1',
      client: { id: 'client-1', name: 'Client' },
      redirect_uri: 'https://client.test/callback',
      scope: 'openid profile',
      user: { id: 'user-1', email: 'pilot@example.com' },
    };
    getAuthorizationDetailsMock.mockResolvedValue({ data, error: null });
    const { consent, oauthLogger } = setup();
    await consent.fetchAuthorization();
    expect(getAuthorizationDetailsMock).toHaveBeenCalledWith('auth-1');
    expect(consent.details.value).toEqual(data);
    expect(consent.loading.value).toBe(false);
    const [message, logged] = oauthLogger.debug.mock.calls[0]!;
    expect(message).toBe('[OAuth] Authorization details:');
    expect(JSON.parse(logged as string).user.email).toBe('[REDACTED]');
  });
  it('ignores a response that is neither a redirect nor consent details', async () => {
    getAuthorizationDetailsMock.mockResolvedValue({ data: { status: 'pending' }, error: null });
    const { consent } = setup();
    await consent.fetchAuthorization();
    expect(consent.details.value).toBeNull();
    expect(consent.error.value).toBe('');
    expect(window.location.href).toBe(CONSENT_URL);
  });
  it('explains an expired or already processed request', async () => {
    getAuthorizationDetailsMock.mockResolvedValue({
      data: null,
      error: new Error('Authorization request cannot be processed'),
    });
    const { consent, oauthLogger } = setup();
    await consent.fetchAuthorization();
    expect(consent.error.value).toBe(
      'This authorization request has expired or was already processed.'
    );
    expect(oauthLogger.error).not.toHaveBeenCalled();
    expect(consent.loading.value).toBe(false);
  });
  it('reports other authorization errors with their message', async () => {
    const fetchError = new Error('Authorization service unavailable');
    getAuthorizationDetailsMock.mockResolvedValue({ data: null, error: fetchError });
    const { consent, oauthLogger } = setup();
    await consent.fetchAuthorization();
    expect(oauthLogger.error).toHaveBeenCalledWith(
      'Failed to fetch authorization details',
      fetchError
    );
    expect(consent.error.value).toBe('Authorization service unavailable');
    expect(consent.loading.value).toBe(false);
  });
  it('uses a generic message for a thrown value that is not an Error', async () => {
    getAuthorizationDetailsMock.mockResolvedValue({ data: null, error: { message: 'opaque' } });
    const { consent } = setup();
    await consent.fetchAuthorization();
    expect(consent.error.value).toBe('Failed to fetch authorization details');
  });
  it('reports a failed session read', async () => {
    getSessionMock.mockRejectedValue(new Error('Storage unavailable'));
    const { consent } = setup();
    await consent.fetchAuthorization();
    expect(consent.error.value).toBe('Storage unavailable');
    expect(consent.loading.value).toBe(false);
  });
  it('redirects at once when the request was already approved', async () => {
    const redirectUrl = 'https://client.test/callback?code=c1&state=s1';
    getAuthorizationDetailsMock.mockResolvedValue({
      data: { redirect_url: redirectUrl },
      error: null,
    });
    const { consent, oauthLogger } = setup({
      authorization_id: 'auth-1',
      redirect_uri: ['https://client.test/callback', 'https://ignored.test/'],
    });
    await consent.fetchAuthorization();
    expect(window.location.href).toBe(redirectUrl);
    expect(oauthLogger.debug).toHaveBeenLastCalledWith(
      '[OAuth] Auto-redirecting to:',
      'https://client.test/callback'
    );
    expect(oauthLogger.warn).not.toHaveBeenCalled();
    expect(consent.error.value).toBe('');
  });
  it('accepts required parameters preserved on the original redirect URL', async () => {
    const redirectUrl = 'https://client.test/callback?code=c1';
    getAuthorizationDetailsMock.mockResolvedValue({
      data: { redirect_url: redirectUrl },
      error: null,
    });
    const { consent } = setup({
      authorization_id: 'auth-1',
      redirect_url: 'https://client.test/callback?state=s1',
    });
    await consent.fetchAuthorization();
    expect(window.location.href).toBe(redirectUrl);
  });
  it('blocks a redirect that does not match the expected client URI', async () => {
    getAuthorizationDetailsMock.mockResolvedValue({
      data: { redirect_url: 'https://evil.test/callback?code=c1&state=s1' },
      error: null,
    });
    const { consent, oauthLogger } = setup({
      authorization_id: 'auth-1',
      redirect_uri: 'https://client.test/callback',
    });
    await consent.fetchAuthorization();
    expect(window.location.href).toBe(CONSENT_URL);
    expect(oauthLogger.warn).toHaveBeenCalledWith('[OAuth] Blocked invalid redirect URL:', {
      authorizationId: 'auth-1',
      redirectUri: 'https://evil.test/callback',
    });
    expect(consent.error.value).toBe('Invalid redirect URL returned by authorization service');
    expect(consent.loading.value).toBe(false);
  });
  it('resets the previous state before each fetch', async () => {
    getAuthorizationDetailsMock.mockResolvedValueOnce({
      data: { authorization_id: 'auth-1' },
      error: null,
    });
    const { consent } = setup();
    await consent.fetchAuthorization();
    expect(consent.details.value).toEqual({ authorization_id: 'auth-1' });
    getAuthorizationDetailsMock.mockResolvedValueOnce({
      data: null,
      error: new Error('Authorization request cannot be processed'),
    });
    const pending = consent.fetchAuthorization();
    expect(consent.loading.value).toBe(true);
    expect(consent.details.value).toBeNull();
    await pending;
    expect(consent.error.value).toBe(
      'This authorization request has expired or was already processed.'
    );
  });
});
