// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  describeApproveResult,
  isAllowedOAuthRedirect,
  redirectExpectationsFromDetails,
  requireRedirectUrl,
  toConsentErrorMessage,
  useOAuthConsent,
} from '@/composables/useOAuthConsent';
import type { logger } from '@/utils/logger';
import type { AuthError } from '@supabase/supabase-js';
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
describe('redirectExpectationsFromDetails', () => {
  it.each([
    [null, { expectedRedirectUri: undefined, preservedQuerySource: undefined }],
    [
      { authorization_id: 'a', redirect_uri: 'https://client.test/cb' },
      { expectedRedirectUri: 'https://client.test/cb', preservedQuerySource: undefined },
    ],
    [
      { authorization_id: 'a', redirect_url: 'https://client.test/cb?state=s' },
      {
        expectedRedirectUri: 'https://client.test/cb?state=s',
        preservedQuerySource: 'https://client.test/cb?state=s',
      },
    ],
    [
      {
        authorization_id: 'a',
        redirect_uri: '',
        redirect_url: 'https://client.test/cb?state=s',
      },
      { expectedRedirectUri: '', preservedQuerySource: 'https://client.test/cb?state=s' },
    ],
  ])('derives the callback checks from %j', (details, expected) => {
    expect(redirectExpectationsFromDetails(details)).toEqual(expected);
  });
});
describe('isAllowedOAuthRedirect', () => {
  const expectations = { expectedRedirectUri: 'https://client.test/cb' };
  it('allows a matching callback without logging', () => {
    const audit = { authorizationId: 'auth-1', logger: { warn: vi.fn() } };
    expect(
      isAllowedOAuthRedirect('https://client.test/cb?code=c&state=s', expectations, audit)
    ).toBe(true);
    expect(audit.logger.warn).not.toHaveBeenCalled();
  });
  it('blocks a different callback and logs it without the query string', () => {
    const audit = { authorizationId: 'auth-1', logger: { warn: vi.fn() } };
    expect(
      isAllowedOAuthRedirect('https://client.test/other?code=c&state=s', expectations, audit)
    ).toBe(false);
    expect(audit.logger.warn).toHaveBeenCalledExactlyOnceWith(
      '[OAuth] Blocked invalid redirect URL:',
      { authorizationId: 'auth-1', redirectUri: 'https://client.test/other' }
    );
  });
});
describe('consent result helpers', () => {
  it.each([null, { redirect_url: '' }])('requires a redirect URL in %j', (data) => {
    expect(() => requireRedirectUrl(data)).toThrow('No redirect URL returned');
  });
  it('returns the redirect URL', () => {
    expect(requireRedirectUrl({ redirect_url: 'https://client.test/cb' })).toBe(
      'https://client.test/cb'
    );
  });
  it('uses the message of an Error and the fallback otherwise', () => {
    expect(toConsentErrorMessage(new Error('Denied'), 'Fallback')).toBe('Denied');
    expect(toConsentErrorMessage({ message: 'Denied' }, 'Fallback')).toBe('Fallback');
  });
  it('describes a successful approval without user data', () => {
    expect(
      describeApproveResult(
        null,
        { redirect_url: 'https://client.test/cb?code=secret&state=s' },
        {
          authorizationId: 'auth-1',
          details: {
            authorization_id: 'auth-1',
            client: { id: 'client-1', name: 'Client' },
            scope: ' openid  email ',
            user: { id: 'user-1', email: 'pilot@example.com' },
          },
        }
      )
    ).toEqual({
      error: null,
      result: {
        approved: true,
        authorizationId: 'auth-1',
        clientId: 'client-1',
        redirectUri: 'https://client.test/cb',
        scopes: ['openid', 'email'],
      },
    });
  });
  it('describes a failed approval of a request without details', () => {
    const approveError = Object.assign(new Error('Expired'), { name: 'AuthApiError' });
    expect(
      describeApproveResult(approveError as AuthError, null, {
        authorizationId: 'auth-1',
        details: null,
      })
    ).toEqual({
      error: { message: 'Expired', code: undefined, type: 'AuthApiError' },
      result: {
        approved: false,
        authorizationId: 'auth-1',
        clientId: null,
        redirectUri: undefined,
        scopes: [],
      },
    });
  });
  it('redacts sensitive fields of an approval error code', () => {
    const approveError = Object.assign(new Error('Expired'), {
      code: { token: 'secret' },
      name: 'AuthApiError',
    });
    expect(
      describeApproveResult(approveError as unknown as AuthError, null, {
        authorizationId: 'auth-1',
        details: { authorization_id: 'auth-1', client: { id: 'c', name: 'C' }, scope: '' },
      }).error
    ).toEqual({ message: 'Expired', code: { token: '[REDACTED]' }, type: 'AuthApiError' });
  });
});
