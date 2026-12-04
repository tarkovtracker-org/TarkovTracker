import { usePreferredDark, usePreferredReducedMotion } from '@vueuse/core';
import {
  applyThemeMode,
  normalizeThemeMode,
  persistThemeMode,
  readStoredThemeMode,
  resolveThemeMode,
  type ThemeMode,
} from '@/utils/theme';
/**
 * Shared light/dark theme state (issue #102).
 *
 * The initial value comes from the same localStorage key the head boot script
 * applies before first paint, so toggling never causes a mismatch or flash.
 * The preference is device-local; account-level sync is a separate follow-up.
 */
export const useTheme = () => {
  const themeMode = useState<ThemeMode>('theme-mode', () => readStoredThemeMode());
  const prefersDark = usePreferredDark();
  const motion = usePreferredReducedMotion();
  const isHydrated = useState<boolean>('theme-hydrated', () => false);
  if (import.meta.client && !isHydrated.value) {
    themeMode.value = readStoredThemeMode();
    isHydrated.value = true;
  }
  // Idempotent sync with the boot script (also covers tests/CSP-blocked boots).
  const resolvedMode = computed(() => resolveThemeMode(themeMode.value, prefersDark.value));
  const getSystemDark = () => {
    if (!import.meta.client) return prefersDark.value;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? prefersDark.value;
  };
  const applyCurrentTheme = () => applyThemeMode(resolvedMode.value);
  applyThemeMode(resolveThemeMode(themeMode.value, getSystemDark()));
  watch(prefersDark, applyCurrentTheme);
  const setThemeMode = (mode: ThemeMode, { transition = false } = {}) => {
    const normalized = normalizeThemeMode(mode);
    themeMode.value = normalized;
    persistThemeMode(normalized);
    if (
      import.meta.client &&
      transition &&
      motion.value !== 'reduce' &&
      document.startViewTransition
    ) {
      document.startViewTransition(applyCurrentTheme);
      return;
    }
    applyCurrentTheme();
  };
  const toggleThemeMode = () => {
    setThemeMode(resolvedMode.value === 'light' ? 'dark' : 'light');
  };
  return {
    themeMode: readonly(themeMode),
    isLightTheme: computed(() => resolvedMode.value === 'light'),
    setThemeMode,
    toggleThemeMode,
  };
};
