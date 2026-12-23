import { logger } from '@/utils/logger';
// Account deletion helpers: deletion failure messages (including reading the failed response
// body), account field masking, and sign-in provider badges. Session fencing and toasts live in
// useAccountDeletion; the dialogs are AccountDeletionConfirmModal and AccountDeletionCompleteModal.
type Translate = (key: string) => string;
/** Shown when a failed account deletion carries no usable detail. */
export const ACCOUNT_DELETION_FALLBACK_ERROR = 'Failed to delete account. Please try again.';
const RECENT_LOGIN_REQUIRED = 'account_deletion_recent_login_required';
const DELETION_ERROR_KEYS = new Map<unknown, string>([
  ['account_deletion_subscription_active', 'settings.account_data.subscription_active'],
  ['account_deletion_billing_unavailable', 'settings.account_data.billing_unavailable'],
  [RECENT_LOGIN_REQUIRED, 'settings.account_data.recent_login_required'],
]);
const RATE_LIMIT_MARKER = 'Too many deletion requests';
const RATE_LIMIT_WAIT = /wait (\d+) seconds/;
export interface AccountDeletionFailure {
  message: string;
  /** Set only when the server named a known deletion failure code. */
  requiresRecentLogin?: boolean;
}
type ResolvedFailure = AccountDeletionFailure | null;
type ContextWithBody = { body?: { error?: string } };
const readProperty = (value: unknown, key: string): unknown =>
  value && typeof value === 'object' && key in value
    ? (value as Record<string, unknown>)[key]
    : undefined;
const resolveBodyError = (bodyError: unknown, translate: Translate): ResolvedFailure => {
  const translationKey = DELETION_ERROR_KEYS.get(bodyError);
  if (translationKey) {
    return {
      message: translate(translationKey),
      requiresRecentLogin: bodyError === RECENT_LOGIN_REQUIRED,
    };
  }
  return bodyError ? { message: String(bodyError) } : null;
};
const resolveTextBody = (text: string): ResolvedFailure => (text.trim() ? { message: text } : null);
const resolveBody = (body: unknown, translate: Translate): ResolvedFailure =>
  typeof body === 'string'
    ? resolveTextBody(body)
    : resolveBodyError(readProperty(body, 'error'), translate);
const resolveResponseText = async (
  response: Response,
  parseError: unknown
): Promise<ResolvedFailure> => {
  try {
    return resolveTextBody(await response.clone().text());
  } catch (textError) {
    logger.warn('Failed to parse account deletion error response', { parseError, textError });
    return null;
  }
};
/**
 * Only a body that fails JSON parsing falls back to the raw text body. A parsed body without a
 * usable `error` resolves to nothing, so the caller falls back to the error message instead.
 */
const resolveResponseFailure = async (
  response: Response,
  translate: Translate
): Promise<ResolvedFailure> => {
  try {
    return resolveBody(await response.clone().json(), translate);
  } catch (parseError) {
    return resolveResponseText(response, parseError);
  }
};
const resolveContextFailure = async (
  context: unknown,
  translate: Translate
): Promise<ResolvedFailure> => {
  if (context instanceof Response) return resolveResponseFailure(context, translate);
  // Reading `body` of a missing context throws; the deletion flow shows that TypeError's message.
  const bodyError = (context as ContextWithBody).body?.error;
  return bodyError ? { message: bodyError } : null;
};
const withErrorMessage = (errorMessage: string, error: unknown): string => {
  if (errorMessage !== ACCOUNT_DELETION_FALLBACK_ERROR) return errorMessage;
  const message = readProperty(error, 'message');
  return (typeof message === 'string' && message) || errorMessage;
};
const rewriteRateLimitMessage = (errorMessage: string): string => {
  if (!errorMessage.includes(RATE_LIMIT_MARKER)) return errorMessage;
  const match = errorMessage.match(RATE_LIMIT_WAIT);
  return match
    ? `Rate limit exceeded. Please wait ${match[1]} seconds before trying again.`
    : errorMessage;
};
/**
 * Explains a failed `account-delete` invocation from its HTTP response body, then a context
 * body, then the error message, and finally the generic fallback.
 */
export const resolveAccountDeletionFailure = async (
  error: unknown,
  translate: Translate
): Promise<AccountDeletionFailure> => {
  const resolved = await resolveContextFailure(readProperty(error, 'context'), translate);
  const errorMessage = withErrorMessage(
    resolved?.message ?? ACCOUNT_DELETION_FALLBACK_ERROR,
    error
  );
  return { ...resolved, message: rewriteRateLimitMessage(errorMessage) };
};
export type MaskedAccountField = 'username' | 'email' | 'accountId';
const MASK = '***';
const maskEmail = (email: string): string => {
  const atIndex = email.indexOf('@');
  if (atIndex <= 0) return MASK;
  const localPart = email.slice(0, atIndex);
  return localPart.slice(0, Math.min(2, localPart.length)) + MASK + email.slice(atIndex);
};
const ACCOUNT_FIELD_MASKS: Record<MaskedAccountField, (value: string) => string> = {
  username: (username) => (username.length <= 3 ? MASK : username.slice(0, 2) + MASK),
  email: maskEmail,
  accountId: (id) => (id.length <= 4 ? MASK : MASK + id.slice(-4)),
};
/** Shows an account field in full when revealed, masked otherwise, and 'N/A' when missing. */
export const formatAccountField = (
  field: MaskedAccountField,
  value: string | null | undefined,
  revealed: boolean
): string => {
  if (!value) return 'N/A';
  return revealed ? value : ACCOUNT_FIELD_MASKS[field](value);
};
const REVEAL_ACTIONS = {
  show: { tooltipKey: 'common.show', icon: 'i-mdi-eye' },
  hide: { tooltipKey: 'common.hide', icon: 'i-mdi-eye-off' },
} as const;
const REVEAL_ARIA_LABEL_KEYS: Record<
  MaskedAccountField,
  Record<keyof typeof REVEAL_ACTIONS, string>
> = {
  username: {
    show: 'settings.account_data.show_username',
    hide: 'settings.account_data.hide_username',
  },
  email: { show: 'settings.account_data.show_email', hide: 'settings.account_data.hide_email' },
  accountId: {
    show: 'settings.account_data.show_account_id',
    hide: 'settings.account_data.hide_account_id',
  },
};
/** Translation keys and icon of the button that reveals or hides an account field. */
export const getRevealToggle = (field: MaskedAccountField, revealed: boolean) => {
  const action = revealed ? 'hide' : 'show';
  return { ...REVEAL_ACTIONS[action], ariaLabelKey: REVEAL_ARIA_LABEL_KEYS[field][action] };
};
const COPY_ACCOUNT_ID_STATES = {
  idle: {
    labelKey: 'settings.account_data.copy_account_id',
    icon: 'i-mdi-content-copy',
    color: 'primary',
  },
  copied: {
    labelKey: 'settings.account_data.account_id_copied',
    icon: 'i-mdi-check',
    color: 'success',
  },
} as const;
/** Label key, icon, and color of the copy-account-ID button. */
export const getCopyAccountIdState = (copied: boolean) =>
  COPY_ACCOUNT_ID_STATES[copied ? 'copied' : 'idle'];
type AuthProvider = 'discord' | 'twitch' | 'google' | 'github';
interface AuthProviderSource {
  providers?: string[] | null;
  provider?: string | null;
}
export interface AuthProviderBadge {
  provider: AuthProvider;
  label: string;
  icon: string;
  badgeClass: string;
  badgeStyle: { backgroundColor: string };
}
const AUTH_PROVIDERS: readonly AuthProvider[] = ['discord', 'twitch', 'google', 'github'];
const PROVIDER_BADGES: Record<AuthProvider, Omit<AuthProviderBadge, 'provider' | 'label'>> = {
  discord: {
    icon: 'i-mdi-discord',
    badgeClass: 'text-white ring-1 ring-white/10',
    badgeStyle: { backgroundColor: 'var(--color-discord)' },
  },
  twitch: {
    icon: 'i-mdi-twitch',
    badgeClass: 'text-white ring-1 ring-white/10',
    badgeStyle: { backgroundColor: 'var(--color-twitch)' },
  },
  google: {
    icon: 'i-mdi-google',
    badgeClass: 'ring-surface-600 text-surface-900 ring-1 light:text-black',
    badgeStyle: { backgroundColor: 'white' },
  },
  github: {
    icon: 'i-mdi-github',
    badgeClass: 'ring-surface-600 text-white ring-1',
    badgeStyle: { backgroundColor: 'var(--color-github)' },
  },
};
const isAuthProvider = (value: unknown): value is AuthProvider =>
  AUTH_PROVIDERS.some((provider) => provider === value);
const singleAuthProvider = (provider: string | null | undefined): AuthProvider[] =>
  isAuthProvider(provider) ? [provider] : [];
/** Linked providers win over the sign-in provider; unsupported providers are left out. */
const resolveAuthProviders = (user: AuthProviderSource | null | undefined): AuthProvider[] => {
  if (!user) return [];
  const linked = user.providers || [];
  return linked.length > 0 ? linked.filter(isAuthProvider) : singleAuthProvider(user.provider);
};
const toAuthProviderBadge = (provider: AuthProvider): AuthProviderBadge => ({
  provider,
  label: provider.charAt(0).toUpperCase() + provider.slice(1),
  ...PROVIDER_BADGES[provider],
});
export const listAuthProviderBadges = (
  user: AuthProviderSource | null | undefined
): AuthProviderBadge[] => resolveAuthProviders(user).map(toAuthProviderBadge);
