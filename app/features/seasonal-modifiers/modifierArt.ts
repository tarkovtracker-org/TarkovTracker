import { UNTAR_CONTROL_PREVIEW_ID } from '@/types/seasonPreview';
// Only reuse returning artwork, never the previous season's costs or exclusions.
const returning: Record<string, string> = {
  no_insurance: '69c41a19cd28c936320a7523',
  hemophilia: '69c3cd003ffdba4e68086bd7',
  osteoporosis: '69c3cddcfb79911cf20022d6',
  well_that_hurt: '69c3d036042c81ad9209eeae',
  incompetent: '69c3d21749d7d7c520026425',
  polydipsia: '69c3d2acfe3c5632e4045fe8',
  chronic_fatigue_syndrome: '69c3d35feaf97663fb0bb367',
  personality_vacuum: '69c3d43030f896ebef0ed357',
  dr_jekyll: '69c3d4e949d7d7c52002642a',
  allergic: '69c3d6a9af28f094100fe128',
  no_flea_market: '69c3da8fc0e4deb02605f3c9',
  marathon_runner: '69c3e8d8af28f094100fe130',
  bushborne: '69c405a9d7a7b2ca660e0c56',
  juice_time: '69c406731d8aec4a2b0551bd',
  street_tax: '69c40cb782362c4aff041510',
  the_tarkov_shooter: '69c40e131f8903ce7a06984c',
  diet: '69c40f9f9b5263783d0fe51d',
  thrombophilia: '69c4116a383fc5c9ad03f3d1',
  hypodipsia: '69c411d8883efd5e3b09ccab',
  polyphagia: '69c412519b5263783d0fe520',
  sturdy_bones: '69c41632d7a7b2ca660e0c59',
  third_leg: '69ce62886e199f4bbe0ab19b',
  kappa_protocol: '69ce64fe6e199f4bbe0ab1a1',
  prodigy: '6a578102e7737aa469066518',
  lucky: '6a5789f713792e2c7c0d2a5b',
  unlucky: '6a578ac032cea863f505beed',
  exhaustion: '69c3ce913ffdba4e68086bdb',
  safecracker: '69c405332f253132020be099',
  sailors_nostalgia: '69c40ae21d8aec4a2b0551c2',
  youth: '69c40c0f5e9ce5a8970f6be9',
  hercules: '69c410831f8903ce7a06984f',
  sprinter: '69c41111cd28c936320a7520',
  average: '69ce64064e0a1c7ca20781d3',
  broken_secure_container: '69c3da13eaf97663fb0bb36d',
};
// Poster sprite filenames use these preview keys. Symbols are only for failed loads.
const symbols: Record<string, string> = {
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
export const returningIds = new Map(
  Object.entries(returning).map(([slug, id]) => [id, UNTAR_CONTROL_PREVIEW_ID + ':' + slug])
);
export function modifierArt(id: string) {
  const key = id.replace(UNTAR_CONTROL_PREVIEW_ID + ':', '');
  const asset = /^[a-f0-9]{24}$/.test(id) ? id : returning[key];
  const poster = Object.hasOwn(symbols, key)
    ? '/img/seasonal-modifiers/untar-control/' + key + '.png'
    : undefined;
  return {
    src: asset ? 'https://assets.tarkov.dev/' + asset + '.webp' : poster,
    symbol: symbols[key] ?? 'i-mdi-shield-outline',
  };
}
