import { markI18nReady } from '@/composables/i18nHelpers';
import { hasSupabaseAuthSessionHint } from '@/utils/clientStorage';
import { resolveAppLocale } from '@/utils/locales';
import { logger } from '@/utils/logger';
import { parseBootstrapPreferencesState } from '@/utils/preferencesStorage';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import type { SupportedLocale } from '@/utils/locales';
import type { Composer, I18n } from 'vue-i18n';
type BootstrapSupabaseContext = {
  user?: {
    id: string | null;
  };
};
const readExpectedUserId = (supabase?: BootstrapSupabaseContext): string | null =>
  supabase?.user?.id ?? null;
const parseLocaleOverride = (savedPrefs: string, expectedUserId: string | null): string | null => {
  const prefs = parseBootstrapPreferencesState(savedPrefs, {
    allowScopedStateDuringSessionHydration: expectedUserId === null && hasSupabaseAuthSessionHint(),
    expectedUserId,
  });
  return typeof prefs?.localeOverride === 'string' ? prefs.localeOverride : null;
};
const readStoredLocaleOverride = (supabase?: BootstrapSupabaseContext): string | null => {
  try {
    const savedPrefs = window.localStorage.getItem(STORAGE_KEYS.preferences);
    return savedPrefs ? parseLocaleOverride(savedPrefs, readExpectedUserId(supabase)) : null;
  } catch (error) {
    logger.warn('[i18n] Failed to read locale from localStorage:', error);
    return null;
  }
};
const canReadLocalStorage = (): boolean =>
  typeof window !== 'undefined' && Boolean(window.localStorage);
function getInitialLocale(supabase?: BootstrapSupabaseContext): SupportedLocale {
  const localeOverride = canReadLocalStorage() ? readStoredLocaleOverride(supabase) : null;
  const navLang = typeof navigator !== 'undefined' ? navigator.language : 'en';
  return resolveAppLocale(localeOverride, navLang);
}
type ComposerWithSetLocale = Composer & {
  setLocale?: (locale: SupportedLocale) => Promise<void> | void;
};
const resolveLocaleTarget = (i18n: I18n | Composer): ComposerWithSetLocale =>
  ('global' in i18n ? i18n.global : i18n) as ComposerWithSetLocale;
/** Writes `locale` into a ref-like locale; false when `localeValue` is not one. */
const writeRefLocale = (localeValue: unknown, locale: SupportedLocale): boolean => {
  if (!localeValue || typeof localeValue !== 'object' || !('value' in localeValue)) return false;
  (localeValue as { value: string }).value = locale;
  return true;
};
/** Writes `locale` into the target's plain or ref locale; false when it has neither. */
const writeLocale = (target: ComposerWithSetLocale, locale: SupportedLocale): boolean => {
  if (!('locale' in target)) return false;
  const localeValue = target.locale as unknown;
  if (typeof localeValue !== 'string') return writeRefLocale(localeValue, locale);
  (target as unknown as { locale: string }).locale = locale;
  return true;
};
async function setI18nLocale(i18n: I18n | Composer, locale: SupportedLocale): Promise<boolean> {
  const target = resolveLocaleTarget(i18n);
  if (typeof target.setLocale !== 'function') return writeLocale(target, locale);
  await target.setLocale(locale);
  return true;
}
export default defineNuxtPlugin({
  name: 'i18n-ready',
  dependsOn: ['supabase'],
  enforce: 'post',
  parallel: true,
  setup(nuxtApp) {
    const i18n = (nuxtApp as { $i18n?: I18n | Composer }).$i18n;
    const supabase = (nuxtApp as { $supabase?: BootstrapSupabaseContext }).$supabase;
    if (!i18n) {
      logger.warn('[i18n] Missing i18n instance on nuxtApp; skipping locale init.');
      markI18nReady();
      return;
    }
    // Public documents hydrate in English. Locale loading starts after mount without
    // holding up Supabase or the rest of the client plugin pipeline.
    markI18nReady();
    const initializeLocale = async () => {
      try {
        if (!(await setI18nLocale(i18n, getInitialLocale(supabase)))) {
          logger.warn('[i18n] Failed to set locale on i18n instance; skipping locale init.');
        }
      } catch (error) {
        logger.warn('[i18n] Failed to initialize locale on i18n instance:', error);
      }
    };
    nuxtApp.hook('app:mounted', initializeLocale);
  },
});
