import { highlightEffect } from '@/features/seasonal-modifiers/modifierHighlight';
import { UNTAR_CONTROL_PREVIEW_ID } from '@/types/seasonPreview';
import type { ModifierCategory, ModifierDisplay } from '@/features/seasonal-modifiers/planner';
import type { PreviewPerk, SeasonPreview } from '@/types/seasonPreview';
const categoryMembers = {
  skills: [
    'introvert',
    'tap_rack_roll',
    'kleptomaniac',
    'the_tarkov_shooter',
    'hercules',
    'prodigy',
    'average',
    'extrovert',
    'incompetent',
    'personality_vacuum',
  ],
  hideout: ['fast_crafting', 'refs_builders', 'advanced_hideout'],
  raid_combat: [
    'lockpicker',
    'friends_extract',
    'cold_blooded',
    'safecracker',
    'bushborne',
    'lucky',
    'schizo',
    'loose_tongue',
    'three_fingered',
    'shaky_aim',
    'no_scav_runs',
    'unlucky',
  ],
  movement_stamina: [
    'heavyweight',
    'marathon_runner',
    'youth',
    'sprinter',
    'exhaustion',
    'third_leg',
  ],
  health_provisions: [
    'juice_time',
    'sailors_nostalgia',
    'diet',
    'thrombophilia',
    'hypodipsia',
    'polyphagia',
    'sturdy_bones',
    'coagulopathy',
    'hemophilia',
    'osteoporosis',
    'well_that_hurt',
    'polydipsia',
    'chronic_fatigue_syndrome',
    'dr_jekyll',
    'allergic',
  ],
  traders_economy: [
    'peacekeepers_insurance',
    'street_tax',
    'no_repairs',
    'no_love_from_fence',
    'no_flea_market',
  ],
  gear_goals: [
    'enhanced_secure_container',
    'kappa_protocol',
    'zero_to_hero',
    'deadline',
    'broken_secure_container',
  ],
} satisfies Partial<Record<ModifierCategory, string[]>>;
const categories = new Map(
  Object.entries(categoryMembers).flatMap(([category, ids]) =>
    ids.map((id) => [UNTAR_CONTROL_PREVIEW_ID + ':' + id, category as ModifierCategory] as const)
  )
);
export function modifierCategory(id: string) {
  return categories.get(id) ?? 'general';
}
// Season 1 points of the modifiers whose effect also carried over as is. Most returning modifiers
// were rebalanced; review this list when the catalog revision changes.
export const unchangedPoints = new Map([
  [UNTAR_CONTROL_PREVIEW_ID + ':lucky', -1],
  [UNTAR_CONTROL_PREVIEW_ID + ':unlucky', 1],
]);
const ENGLISH = 'en';
const LANGUAGE = /^[a-z]{2,3}$/;
// `de-AT` and `de_AT` read the German table; anything that is not a language code reads English.
function catalogLanguage(locale: string): string {
  const base = String(locale).toLowerCase().split(/[-_]/, 1)[0] ?? '';
  return LANGUAGE.test(base) ? base : ENGLISH;
}
const usable = (dictionary: unknown, key: string): string | undefined => {
  if (typeof dictionary !== 'object' || dictionary === null) return undefined;
  if (!Object.hasOwn(dictionary, key)) return undefined;
  const text = (dictionary as Record<string, unknown>)[key];
  return typeof text === 'string' && text.trim() ? text : undefined;
};
function tables(preview: SeasonPreview, language: string) {
  const table = 'season_' + language;
  const localized =
    language !== ENGLISH && Object.hasOwn(preview, table) ? preview[`season_${language}`] : null;
  return { localized: localized?.data, english: preview.season_en.data };
}
function displayText(perk: PreviewPerk, preview: SeasonPreview, language: string) {
  const { localized, english } = tables(preview, language);
  const text = (key: string) => {
    const translated = usable(localized, key);
    return { value: translated ?? english[key]!, language: translated ? language : ENGLISH };
  };
  const name = text(perk.name);
  const effect = text(perk.description);
  return { id: perk.id, name: name.value, effect: effect.value, effectLanguage: effect.language };
}
export function previewRules(preview: SeasonPreview, locale = ENGLISH) {
  const language = catalogLanguage(locale);
  return preview.season.data.perks.common.map((perk) => {
    const { id, name, effect } = displayText(perk, preview, language);
    return { id, name, effect };
  });
}
export function previewModifiers(preview: SeasonPreview, locale = ENGLISH): ModifierDisplay[] {
  const language = catalogLanguage(locale);
  return preview.season.data.perks.personal.map((perk) => {
    const { effectLanguage, ...text } = displayText(perk, preview, language);
    return {
      ...text,
      category: modifierCategory(perk.id),
      netCost: -perk.points,
      unchanged: unchangedPoints.get(perk.id) === perk.points,
      effect: highlightEffect(text.effect, effectLanguage),
    };
  });
}
