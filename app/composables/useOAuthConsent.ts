import { logger } from '@/utils/logger';
import {
  sanitizeForDebugLog,
  toSafeRedirectUri,
  validateOAuthRedirectUri,
  type OAuthRedirectValidationOptions,
} from '@/utils/oauthConsent';
import type { AuthError, OAuthRedirect } from '@supabase/supabase-js';
import type { RouteLocationNormalizedLoaded } from 'vue-router';
export interface OAuthAuthorizationDetails {
  user?: { id: string; email: string };
  scope?: string;
  authorization_id: string;
  redirect_url?: string;
  redirect_uri?: string;
  client?: { id: string; name: string; uri?: string; logo_uri?: string };
}
interface OAuthConsentDependencies {
  navigateToFn?: typeof navigateTo;
  oauthLogger?: typeof logger;
  route?: Pick<RouteLocationNormalizedLoaded, 'fullPath' | 'query'>;
}
export interface UseOAuthConsentResult {
  authorizationId: Ref<string>;
  details: Ref<OAuthAuthorizationDetails | null>;
  error: Ref<string>;
  fetchAuthorization: () => Promise<void>;
  init: () => Promise<void>;
  loading: Ref<boolean>;
  logger: typeof logger;
}
/** Identifies the consent request whose callback is being checked or logged. */
interface OAuthConsentRequest {
  authorizationId: string;
  details: OAuthAuthorizationDetails | null;
}
interface OAuthRedirectAudit {
  authorizationId: string;
  logger: Pick<typeof logger, 'warn'>;
}
type RouteQuery = Pick<RouteLocationNormalizedLoaded, 'query'>['query'];
const NO_AUTHORIZATION_DETAILS: Partial<OAuthAuthorizationDetails> = {};
const resolveAuthorizationId = (routeQuery: RouteQuery): string => {
  const value = routeQuery.authorization_id;
  return typeof value === 'string' ? value : '';
};
const resolveQueryStringParam = (routeQuery: RouteQuery, key: string): string | undefined => {
  const value = routeQuery[key];
  if (typeof value === 'string') {
    return value;
  }
  if (Array.isArray(value)) {
    const firstValue = value[0];
    return typeof firstValue === 'string' ? firstValue : undefined;
  }
  return undefined;
};
/** An already approved request must return to the client URI named in the consent URL. */
const redirectExpectationsFromQuery = (routeQuery: RouteQuery): OAuthRedirectValidationOptions => ({
  expectedRedirectUri: resolveQueryStringParam(routeQuery, 'redirect_uri'),
  preservedQuerySource: resolveQueryStringParam(routeQuery, 'redirect_url'),
});
/** A consent decision must return to the client URI named in the authorization details. */
export const redirectExpectationsFromDetails = (
  details: OAuthAuthorizationDetails | null
): OAuthRedirectValidationOptions => {
  const { redirect_uri: redirectUri, redirect_url: redirectUrl } =
    details ?? NO_AUTHORIZATION_DETAILS;
  return { expectedRedirectUri: redirectUri ?? redirectUrl, preservedQuerySource: redirectUrl };
};
/** Validates an OAuth callback URL; a blocked URL is logged without its query string. */
export const isAllowedOAuthRedirect = (
  redirectUrl: string,
  expectations: OAuthRedirectValidationOptions,
  audit: OAuthRedirectAudit
): boolean => {
  if (validateOAuthRedirectUri(redirectUrl, expectations)) return true;
  audit.logger.warn('[OAuth] Blocked invalid redirect URL:', {
    authorizationId: audit.authorizationId,
    redirectUri: toSafeRedirectUri(redirectUrl),
  });
  return false;
};
export const requireRedirectUrl = (data: OAuthRedirect | null): string => {
  if (!data?.redirect_url) throw new Error('No redirect URL returned');
  return data.redirect_url;
};
export const toConsentErrorMessage = (error: unknown, fallback: string): string =>
  error instanceof Error ? error.message : fallback;
const isAlreadyProcessedError = (fetchError: AuthError): boolean =>
  Boolean(fetchError.message?.includes('cannot be processed'));
const listScopes = (scope: string | undefined): string[] => scope?.split(' ').filter(Boolean) ?? [];
const summarizeConsentClient = ({ details }: OAuthConsentRequest) => {
  const { client, scope } = details ?? NO_AUTHORIZATION_DETAILS;
  return { clientId: client?.id ?? null, scopes: listScopes(scope) };
};
const sanitizeConsentError = (consentError: AuthError | null): unknown =>
  consentError
    ? sanitizeForDebugLog({
        message: consentError.message,
        code: 'code' in consentError ? consentError.code : undefined,
        type: consentError.name,
      })
    : null;
/** Debug log payload for an approval, without user data or the callback query string. */
export const describeApproveResult = (
  approveError: AuthError | null,
  data: OAuthRedirect | null,
  request: OAuthConsentRequest
) => {
  const { clientId, scopes } = summarizeConsentClient(request);
  return {
    error: sanitizeConsentError(approveError),
    result: {
      approved: !approveError,
      authorizationId: request.authorizationId,
      clientId,
      redirectUri: toSafeRedirectUri(data?.redirect_url),
      scopes,
    },
  };
};
export function useOAuthConsent(
  dependencies: OAuthConsentDependencies = {}
): UseOAuthConsentResult {
  const route = dependencies.route ?? useRoute();
  const navigateToFn = dependencies.navigateToFn ?? navigateTo;
  const oauthLogger = dependencies.oauthLogger ?? logger;
  const { client: supabase } = useNuxtApp().$supabase;
  const authorizationId = ref('');
  const loading = ref(true);
  const error = ref('');
  const details = ref<OAuthAuthorizationDetails | null>(null);
  const followApprovedRedirect = (redirectUrl: string): void => {
    const audit = { authorizationId: authorizationId.value, logger: oauthLogger };
    if (!isAllowedOAuthRedirect(redirectUrl, redirectExpectationsFromQuery(route.query), audit)) {
      error.value = 'Invalid redirect URL returned by authorization service';
      return;
    }
    oauthLogger.debug('[OAuth] Auto-redirecting to:', toSafeRedirectUri(redirectUrl));
    window.location.href = redirectUrl;
  };
  const applyAuthorizationDetails = (data: object | null): void => {
    if (!data) return;
    if ('redirect_url' in data) {
      followApprovedRedirect((data as { redirect_url: string }).redirect_url);
      return;
    }
    if ('authorization_id' in data) details.value = data as OAuthAuthorizationDetails;
  };
  const loadAuthorization = async (): Promise<void> => {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      await navigateToFn({ path: '/login', query: { redirect: route.fullPath } });
      return;
    }
    const { data, error: fetchError } = await supabase.auth.oauth.getAuthorizationDetails(
      authorizationId.value
    );
    const sanitizedData = sanitizeForDebugLog(data);
    oauthLogger.debug('[OAuth] Authorization details:', JSON.stringify(sanitizedData, null, 2));
    if (!fetchError) {
      applyAuthorizationDetails(data);
      return;
    }
    if (!isAlreadyProcessedError(fetchError)) throw fetchError;
    error.value = 'This authorization request has expired or was already processed.';
  };
  const fetchAuthorization = async () => {
    loading.value = true;
    error.value = '';
    details.value = null;
    authorizationId.value = resolveAuthorizationId(route.query);
    if (!authorizationId.value) {
      error.value = 'Missing authorization_id parameter';
      loading.value = false;
      return;
    }
    try {
      await loadAuthorization();
    } catch (e) {
      oauthLogger.error('Failed to fetch authorization details', e);
      error.value = toConsentErrorMessage(e, 'Failed to fetch authorization details');
    } finally {
      loading.value = false;
    }
  };
  return {
    authorizationId,
    details,
    error,
    fetchAuthorization,
    init: fetchAuthorization,
    loading,
    logger: oauthLogger,
  };
}
