export const PROFILE_ACCENT_THEMES = [
  'mode',
  'usec',
  'bear',
  'labs',
  'kappa',
  'supporter',
] as const;
export type ProfileAccentTheme = (typeof PROFILE_ACCENT_THEMES)[number];
export const PROFILE_BANNER_IDS = [
  'auto',
  'tour',
  'falling_skies',
  'the_labyrinth',
  'blue_fire',
  'the_unheard',
  'the_ticket',
] as const;
export type ProfileBannerId = (typeof PROFILE_BANNER_IDS)[number];
export const PROFILE_PLAYSTYLE_TAGS = [
  'kappa_grinder',
  'solo',
  'squad',
  'sherpa',
  'chad',
  'rat',
  'completionist',
  'pve_chill',
  'labs_main',
] as const;
export type ProfilePlaystyleTag = (typeof PROFILE_PLAYSTYLE_TAGS)[number];
export const PROFILE_MODULE_KEYS = [
  'endgame',
  'trophies',
  'traders',
  'modifiers',
  'activity',
] as const;
export type ProfileModuleKey = (typeof PROFILE_MODULE_KEYS)[number];
export const PROFILE_AVATAR_MODES = ['mode', 'achievement'] as const;
export type ProfileAvatarMode = (typeof PROFILE_AVATAR_MODES)[number];
export const PROFILE_BIO_MAX_LENGTH = 120;
export const PROFILE_MAX_TAGS = 3;
export const PROFILE_MAX_PINNED = 4;
export interface ProfileCustomization {
  accent: ProfileAccentTheme;
  banner: ProfileBannerId;
  bio: string;
  avatarMode: ProfileAvatarMode;
  avatarAchievementId: string | null;
  tags: ProfilePlaystyleTag[];
  pinnedAchievementIds: string[];
  hiddenModules: ProfileModuleKey[];
}
export const DEFAULT_PROFILE_CUSTOMIZATION: ProfileCustomization = {
  accent: 'mode',
  banner: 'auto',
  bio: '',
  avatarMode: 'mode',
  avatarAchievementId: null,
  tags: [],
  pinnedAchievementIds: [],
  hiddenModules: [],
};
const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const pickOne = <T extends string>(allowed: readonly T[], value: unknown, fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;
const pickMany = <T extends string>(allowed: readonly T[], value: unknown, limit: number): T[] => {
  const list = Array.isArray(value) ? value : [];
  const valid = list.filter((entry): entry is T => allowed.includes(entry as T));
  return [...new Set(valid)].slice(0, limit);
};
const cleanIds = (value: unknown, limit: number): string[] => {
  const list = Array.isArray(value) ? value : [];
  const ids = list.filter(
    (entry): entry is string => typeof entry === 'string' && entry.length > 0 && entry.length <= 64
  );
  return [...new Set(ids)].slice(0, limit);
};
const cleanBio = (value: unknown): string =>
  typeof value === 'string' ? value.trim().slice(0, PROFILE_BIO_MAX_LENGTH) : '';
const cleanAvatarAchievement = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 && value.length <= 64 ? value : null;
/** Unknown, malformed, or oversized stored values fall back to the defaults, field by field. */
export const sanitizeProfileCustomization = (raw: unknown): ProfileCustomization => {
  const source = isRecord(raw) ? raw : {};
  const defaults = DEFAULT_PROFILE_CUSTOMIZATION;
  return {
    accent: pickOne(PROFILE_ACCENT_THEMES, source.accent, defaults.accent),
    banner: pickOne(PROFILE_BANNER_IDS, source.banner, defaults.banner),
    bio: cleanBio(source.bio),
    avatarMode: pickOne(PROFILE_AVATAR_MODES, source.avatarMode, defaults.avatarMode),
    avatarAchievementId: cleanAvatarAchievement(source.avatarAchievementId),
    tags: pickMany(PROFILE_PLAYSTYLE_TAGS, source.tags, PROFILE_MAX_TAGS),
    pinnedAchievementIds: cleanIds(source.pinnedAchievementIds, PROFILE_MAX_PINNED),
    hiddenModules: pickMany(PROFILE_MODULE_KEYS, source.hiddenModules, PROFILE_MODULE_KEYS.length),
  };
};
