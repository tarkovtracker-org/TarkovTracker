// Pure parts of AccountDeletionCard: account field masking and sign-in provider badges.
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
