import { highlightEffect } from '@/features/seasonal-modifiers/modifierHighlight';
import { liveModifierIds, type ModifierSlug } from '@/features/seasonal-modifiers/modifierIds';
import type { ModifierCategory, ModifierDisplay } from '@/features/seasonal-modifiers/planner';
import type { SeasonalPerk } from '@/types/tarkov';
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
} satisfies Partial<Record<ModifierCategory, ModifierSlug[]>>;
const categories = new Map<string, ModifierCategory>(
  Object.entries(categoryMembers).flatMap(([category, slugs]) =>
    slugs.map((slug) => [liveModifierIds[slug], category as ModifierCategory] as const)
  )
);
export function modifierCategory(id: string) {
  return categories.get(id) ?? 'general';
}
// Season 1 points of the modifiers whose effect also carried over as is. The live catalog has no
// Season 1 comparison, so review this list if either effect text changes.
export const unchangedPoints = new Map<string, number>([
  [liveModifierIds.lucky, -1],
  [liveModifierIds.unlucky, 1],
]);
// Tarkov.dev lists some exclusions on only one of the two modifiers; the game blocks both ways.
function exclusionPairs(perks: readonly SeasonalPerk[]): Map<string, Set<string>> {
  const pairs = new Map(perks.map((perk) => [perk.id, new Set<string>()]));
  for (const perk of perks) {
    for (const other of perk.mutuallyExclusiveSeasonalPerkIds ?? []) {
      pairs.get(perk.id)?.add(other);
      pairs.get(other)?.add(perk.id);
    }
  }
  return pairs;
}
/** Modifiers without points apply to everyone, so they are rules rather than picks. */
export const seasonTwoRules = (perks: readonly SeasonalPerk[]) =>
  perks
    .filter((perk) => perk.points === null)
    .map(({ id, name, description }) => ({ id, name, effect: description }));
export function seasonTwoModifiers(
  perks: readonly SeasonalPerk[],
  language = 'en'
): ModifierDisplay[] {
  const names = new Map(perks.map((perk) => [perk.id, perk.name]));
  const pairs = exclusionPairs(perks);
  return perks.flatMap(({ id, name, description, points }) => {
    if (points === null) return [];
    const excludes = [...pairs.get(id)!];
    return {
      id,
      name,
      effect: highlightEffect(description, language),
      category: modifierCategory(id),
      netCost: -points,
      excludes,
      conflicts: excludes.map((other) => names.get(other) ?? other),
      unchanged: unchangedPoints.get(id) === points,
    };
  });
}
