import { STORAGE_KEYS } from '@/utils/storageKeys';
import type { OAuthProvider } from '@/composables/useOAuthLogin';
const PROVIDERS: readonly OAuthProvider[] = ['discord', 'github', 'google', 'twitch'];
const parseProvider = (value: string | null): OAuthProvider | null =>
  PROVIDERS.find((provider) => provider === value) ?? null;
/** This browser hint is optional; storage failures must not interfere with OAuth. */
export function readLastUsedSignIn(): OAuthProvider | null {
  try {
    return parseProvider(window.localStorage.getItem(STORAGE_KEYS.lastUsedSignIn));
  } catch {
    return null;
  }
}
export function rememberSuccessfulSignIn(provider: OAuthProvider): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.lastUsedSignIn, provider);
  } catch {
    // Sign-in is already successful; the hint can be skipped.
  }
}
/** Only the full-page fallback writes a candidate, scoped to the redirecting tab. */
export function stageRedirectSignIn(provider: OAuthProvider): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEYS.redirectSignInCandidate, provider);
  } catch {
    // Continue the OAuth redirect without the hint.
  }
}
export function takeRedirectSignIn(): OAuthProvider | null {
  try {
    const provider = window.sessionStorage.getItem(STORAGE_KEYS.redirectSignInCandidate);
    window.sessionStorage.removeItem(STORAGE_KEYS.redirectSignInCandidate);
    return parseProvider(provider);
  } catch {
    return null;
  }
}
