import type { User } from '@supabase/supabase-js';
/**
 * User object structure for hydration.
 * Properties are optional to support reactive objects and partial hydration.
 */
export interface HydratableUser {
  id?: string | null;
  loggedIn: boolean;
  email?: string | null;
  /** Canonical profile image URL. */
  avatarUrl?: string | null;
  lastLoginAt?: string | null;
  createdAt?: string | null;
  provider?: string | null;
  /** All linked OAuth providers for this account */
  providers?: string[] | null;
}
type Metadata = Record<string, unknown>;
interface SessionProfile {
  appMetadata: Metadata;
  userMetadata: Metadata;
  provider: string | null;
}
const asMetadata = (value: unknown): Metadata =>
  value && typeof value === 'object' ? (value as Metadata) : {};
const stringOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const nonEmptyStringOrNull = (value: unknown): string | null =>
  (typeof value === 'string' && value) || null;
const readSessionProfile = (sessionUser: User): SessionProfile => {
  const appMetadata = asMetadata(sessionUser.app_metadata);
  return {
    appMetadata,
    userMetadata: asMetadata(sessionUser.user_metadata),
    provider: stringOrNull(appMetadata.provider),
  };
};
/** Signing out resets `provider` but leaves the linked `providers` list untouched. */
const signedOutFields = (user: HydratableUser): Partial<HydratableUser> => ({
  id: null,
  loggedIn: false,
  email: null,
  avatarUrl: null,
  lastLoginAt: null,
  createdAt: null,
  ...('provider' in user ? { provider: null } : {}),
});
/** All linked OAuth providers, falling back to the single sign-in provider. */
const resolveLinkedProviders = (providers: unknown, provider: string | null): string[] | null => {
  if (Array.isArray(providers)) {
    return providers.filter((entry): entry is string => typeof entry === 'string');
  }
  return provider ? [provider] : null;
};
/** Only fields the user object already tracks are written. */
const providerFields = (
  user: HydratableUser,
  { appMetadata, provider }: SessionProfile
): Partial<HydratableUser> => ({
  ...('provider' in user ? { provider } : {}),
  ...('providers' in user
    ? { providers: resolveLinkedProviders(appMetadata.providers, provider) }
    : {}),
});
const profileFields = (sessionUser: User, profile: SessionProfile): Partial<HydratableUser> => ({
  avatarUrl:
    nonEmptyStringOrNull(profile.userMetadata.avatar_url) ??
    nonEmptyStringOrNull(profile.userMetadata.picture),
  lastLoginAt: stringOrNull(sessionUser.last_sign_in_at),
  createdAt: stringOrNull(sessionUser.created_at),
});
/**
 * Hydrates a user object from a Supabase session user
 * This is the single source of truth for user hydration logic
 *
 * Fields are written in a fixed order so synchronous watchers on a reactive user see the same
 * sequence. The provider's account name is deliberately not read: the app never needs it.
 */
export function hydrateUserFromSession(user: HydratableUser, sessionUser: User | null): void {
  if (!sessionUser || typeof sessionUser !== 'object') {
    Object.assign(user, signedOutFields(user));
    return;
  }
  const profile = readSessionProfile(sessionUser);
  user.id = stringOrNull(sessionUser.id);
  user.loggedIn = true;
  user.email = stringOrNull(sessionUser.email);
  Object.assign(user, providerFields(user, profile));
  Object.assign(user, profileFields(sessionUser, profile));
}
