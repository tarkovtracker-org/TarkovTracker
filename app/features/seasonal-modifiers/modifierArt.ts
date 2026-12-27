import { liveModifierIds, type ModifierSlug } from '@/features/seasonal-modifiers/modifierIds';
// Shown only when the artwork fails to load.
const symbols: Partial<Record<ModifierSlug, string>> = {
  untar_control: 'i-mdi-earth',
  tough_times: 'i-mdi-exit-run',
  peace_market: 'i-mdi-store-alert',
  supply_shortage: 'i-mdi-package-variant-closed',
  smart_pmcs: 'i-mdi-brain',
  fast_crafting: 'i-mdi-hammer-wrench',
  refs_builders: 'i-mdi-wall',
  advanced_hideout: 'i-mdi-home-plus',
  introvert: 'i-mdi-account',
  tap_rack_roll: 'i-mdi-wrench',
  kleptomaniac: 'i-mdi-hand-back-left',
  extrovert: 'i-mdi-group',
  lockpicker: 'i-mdi-lock-open-variant',
  friends_extract: 'i-mdi-account-multiple-check',
  cold_blooded: 'i-mdi-snowflake',
  schizo: 'i-mdi-head-alert',
  loose_tongue: 'i-mdi-bullhorn',
  three_fingered: 'i-mdi-hand-okay',
  shaky_aim: 'i-mdi-target',
  no_scav_runs: 'i-mdi-account-cancel',
  heavyweight: 'i-mdi-weight-kilogram',
  coagulopathy: 'i-mdi-blood-bag',
  peacekeepers_insurance: 'i-mdi-shield-check',
  no_repairs: 'i-mdi-tools',
  no_love_from_fence: 'i-mdi-account-minus',
  enhanced_secure_container: 'i-mdi-safe',
  zero_to_hero: 'i-mdi-backpack',
  deadline: 'i-mdi-clock-alert',
};
const symbolsById = new Map<string, string>(
  Object.entries(symbols).map(([slug, symbol]) => [liveModifierIds[slug as ModifierSlug], symbol])
);
export const modifierArt = (id: string) => ({
  src: `https://assets.tarkov.dev/${id}.webp`,
  symbol: symbolsById.get(id) ?? 'i-mdi-shield-outline',
});
