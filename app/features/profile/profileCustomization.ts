import {
  DEFAULT_PROFILE_CUSTOMIZATION,
  sanitizeProfileCustomization,
  type ProfileAccentTheme,
  type ProfileBannerId,
  type ProfileCustomization,
} from '@/utils/profileAppearance';
import { STORAGE_KEYS } from '@/utils/storageKeys';
export * from '@/utils/profileAppearance';
export interface ProfileAccentStyle {
  /** Thin strip along the top edge of the hero. */
  topBar: string;
  /** Hero backdrop wash drawn under the banner image. */
  wash: string;
  /** SVG stroke for rings and progress accents. */
  stroke: string;
  /** Text color for accent icons and small labels. */
  text: string;
  /** Soft chip: tinted fill, border, and text. */
  chip: string;
  /** Selected swatch dot in the customize drawer. */
  swatch: string;
}
/** Class names stay literal so Tailwind can discover every one. */
export const PROFILE_ACCENT_STYLES: Record<ProfileAccentTheme, ProfileAccentStyle> = {
  mode: {
    topBar: 'bg-primary-400',
    wash: 'from-primary-900/70 via-surface-900/80 to-surface-900 light:from-primary-100 light:via-surface-100 light:to-surface-50',
    stroke: 'stroke-primary-400',
    text: 'text-primary-300 light:text-primary-700',
    chip: 'border-primary-500/30 bg-primary-700/20 text-primary-200 light:border-primary-600/40 light:text-primary-800',
    swatch: 'bg-primary-400',
  },
  usec: {
    topBar: 'bg-pve-400',
    wash: 'from-pve-900/70 via-surface-900/80 to-surface-900 light:from-pve-100 light:via-surface-100 light:to-surface-50',
    stroke: 'stroke-pve-400',
    text: 'text-pve-300 light:text-pve-700',
    chip: 'border-pve-500/30 bg-pve-700/20 text-pve-200 light:border-pve-600/40 light:text-pve-800',
    swatch: 'bg-pve-400',
  },
  bear: {
    topBar: 'bg-error-400',
    wash: 'from-error-900/60 via-surface-900/80 to-surface-900 light:from-error-100 light:via-surface-100 light:to-surface-50',
    stroke: 'stroke-error-400',
    text: 'text-error-300 light:text-error-700',
    chip: 'border-error-500/30 bg-error-700/20 text-error-200 light:border-error-600/40 light:text-error-800',
    swatch: 'bg-error-400',
  },
  labs: {
    topBar: 'bg-secondary-400',
    wash: 'from-secondary-900/70 via-surface-900/80 to-surface-900 light:from-secondary-100 light:via-surface-100 light:to-surface-50',
    stroke: 'stroke-secondary-400',
    text: 'text-secondary-300 light:text-secondary-700',
    chip: 'border-secondary-500/30 bg-secondary-700/20 text-secondary-200 light:border-secondary-600/40 light:text-secondary-800',
    swatch: 'bg-secondary-400',
  },
  kappa: {
    topBar: 'bg-kappa-400',
    wash: 'from-kappa-900/60 via-surface-900/80 to-surface-900 light:from-kappa-100 light:via-surface-100 light:to-surface-50',
    stroke: 'stroke-kappa-400',
    text: 'text-kappa-300 light:text-kappa-700',
    chip: 'border-kappa-500/30 bg-kappa-700/20 text-kappa-200 light:border-kappa-600/40 light:text-kappa-800',
    swatch: 'bg-kappa-400',
  },
  supporter: {
    topBar: 'bg-supporter-500',
    wash: 'from-warning-900/50 via-surface-900/80 to-surface-900 light:from-warning-100 light:via-surface-100 light:to-surface-50',
    stroke: 'stroke-supporter-500',
    text: 'text-supporter-300 light:text-warning-700',
    chip: 'border-supporter-500/30 bg-warning-700/20 text-supporter-300 light:border-warning-600/40 light:text-warning-800',
    swatch: 'bg-supporter-500',
  },
};
export const PROFILE_BANNERS: Record<ProfileBannerId, string | null> = {
  auto: null,
  tour: '/img/storyline/tour.webp',
  falling_skies: '/img/storyline/falling-skies.webp',
  the_labyrinth: '/img/storyline/the-labyrinth.webp',
  blue_fire: '/img/storyline/blue-fire.webp',
  the_unheard: '/img/storyline/the-unheard.webp',
  the_ticket: '/img/storyline/the-ticket.webp',
};
const storageKeyFor = (ownerKey: string): string =>
  `${STORAGE_KEYS.profileCustomization}:${ownerKey}`;
const readProfileCustomization = (ownerKey: string): ProfileCustomization => {
  try {
    const raw = localStorage.getItem(storageKeyFor(ownerKey));
    return sanitizeProfileCustomization(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_PROFILE_CUSTOMIZATION };
  }
};
const writeProfileCustomization = (ownerKey: string, value: ProfileCustomization): void => {
  try {
    localStorage.setItem(storageKeyFor(ownerKey), JSON.stringify(value));
  } catch {
    // Storage can be full or blocked; the choices then last until the page reloads.
  }
};
/**
 * The viewer's own profile styling, kept on this device and keyed by account so switching
 * accounts never shows another account's choices.
 */
export const useProfileCustomization = (ownerKey: Ref<string>) => {
  const customization = ref<ProfileCustomization>(readProfileCustomization(ownerKey.value));
  watch(
    ownerKey,
    (key) => {
      customization.value = readProfileCustomization(key);
    },
    { flush: 'sync' }
  );
  const update = (patch: Partial<ProfileCustomization>): void => {
    customization.value = sanitizeProfileCustomization({ ...customization.value, ...patch });
    writeProfileCustomization(ownerKey.value, customization.value);
  };
  const reset = (): void => update({ ...DEFAULT_PROFILE_CUSTOMIZATION });
  const seedDraft = (appearance: ProfileCustomization): void => {
    try {
      if (localStorage.getItem(storageKeyFor(ownerKey.value)) !== null) return;
    } catch {
      return;
    }
    customization.value = appearance;
  };
  return { customization, update, reset, seedDraft };
};
