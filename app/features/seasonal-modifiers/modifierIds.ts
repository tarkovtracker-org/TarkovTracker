const PREVIEW_PREFIX = 'preview:untar-control:';
// Season 2 plans and shared links created before launch store the preview planner's slugs.
// This is saved user data: never remove an entry.
export const liveModifierIds = {
  untar_control: '6acc9b82961ec842740c4ad7',
  tough_times: '6acc9d378a02617a5c0a5c2c',
  peace_market: '6acc9c0bab6ccf4ead084fb9',
  no_insurance: '69c41a19cd28c936320a7523',
  supply_shortage: '6acc9ac83e6ce6f2e705a42d',
  smart_pmcs: '6acc9d81bd0cb72e350ce7ac',
  fast_crafting: '6acf71e39f88b4fdb903ca3c',
  refs_builders: '6aec8eebe82ca93a7b0443da',
  advanced_hideout: '6aec8d6ec7db33989c01d221',
  introvert: '6accc062173abe0c9d02ee0a',
  tap_rack_roll: '6ac02be7be64ac9f53035556',
  kleptomaniac: '6acf72a083a32465a9090a83',
  the_tarkov_shooter: '69c40e131f8903ce7a06984c',
  hercules: '69c410831f8903ce7a06984f',
  prodigy: '6a578102e7737aa469066518',
  average: '69ce64064e0a1c7ca20781d3',
  extrovert: '6accbd15b225cf16f80033c1',
  incompetent: '69c3d21749d7d7c520026425',
  personality_vacuum: '69c3d43030f896ebef0ed357',
  lockpicker: '6ad9c731ed908ed04708dddd',
  friends_extract: '6ac2ca8562fbcb5a1f060a7c',
  cold_blooded: '6acf6f9283a32465a9090a7d',
  safecracker: '69c405332f253132020be099',
  bushborne: '69c405a9d7a7b2ca660e0c56',
  lucky: '6a5789f713792e2c7c0d2a5b',
  schizo: '6ace3ece69ee666558048e51',
  loose_tongue: '6ace43460ccbdf9a30010857',
  three_fingered: '6abff35e2fbf92ee0b0e5da0',
  shaky_aim: '6ac032680362b792d409e34d',
  no_scav_runs: '6acf704f83a32465a9090a80',
  unlucky: '6a578ac032cea863f505beed',
  heavyweight: '6abe333493a068fa5608a316',
  marathon_runner: '69c3e8d8af28f094100fe130',
  youth: '69c40c0f5e9ce5a8970f6be9',
  sprinter: '69c41111cd28c936320a7520',
  exhaustion: '69c3ce913ffdba4e68086bdb',
  third_leg: '69ce62886e199f4bbe0ab19b',
  juice_time: '69c406731d8aec4a2b0551bd',
  sailors_nostalgia: '69c40ae21d8aec4a2b0551c2',
  diet: '69c40f9f9b5263783d0fe51d',
  thrombophilia: '69c4116a383fc5c9ad03f3d1',
  hypodipsia: '69c411d8883efd5e3b09ccab',
  polyphagia: '69c412519b5263783d0fe520',
  sturdy_bones: '69c41632d7a7b2ca660e0c59',
  coagulopathy: '6abe354ab9c8e746a10e3816',
  hemophilia: '69c3cd003ffdba4e68086bd7',
  osteoporosis: '69c3cddcfb79911cf20022d6',
  well_that_hurt: '69c3d036042c81ad9209eeae',
  polydipsia: '69c3d2acfe3c5632e4045fe8',
  chronic_fatigue_syndrome: '69c3d35feaf97663fb0bb367',
  dr_jekyll: '69c3d4e949d7d7c52002642a',
  allergic: '69c3d6a9af28f094100fe128',
  peacekeepers_insurance: '6ae1c2eb0fc988b86c0100b0',
  street_tax: '69c40cb782362c4aff041510',
  no_repairs: '6ae1c34d13281a98c807284a',
  no_love_from_fence: '6aec881f81ace8c719023dd6',
  no_flea_market: '69c3da8fc0e4deb02605f3c9',
  enhanced_secure_container: '6b08665f822b55e1e9020c39',
  kappa_protocol: '69ce64fe6e199f4bbe0ab1a1',
  zero_to_hero: '6b086468822b55e1e9020c30',
  deadline: '6b0703efba7b3c1bd50f023f',
  broken_secure_container: '69c3da13eaf97663fb0bb36d',
} as const;
export type ModifierSlug = keyof typeof liveModifierIds;
const isModifierSlug = (value: string): value is ModifierSlug =>
  Object.hasOwn(liveModifierIds, value);
/** Live ID for a preview slug. Live IDs and unknown values pass through. */
export const liveModifierId = (value: string): string =>
  isModifierSlug(value) ? liveModifierIds[value] : value;
function savedModifierId(id: string): string {
  if (!id.startsWith(PREVIEW_PREFIX)) return id;
  const slug = id.slice(PREVIEW_PREFIX.length);
  return isModifierSlug(slug) ? liveModifierIds[slug] : id;
}
/** Live IDs for a saved plan. IDs this version does not know are kept, not dropped. */
export const liveModifierPlan = (ids: readonly string[]): string[] => [
  ...new Set(ids.map(savedModifierId)),
];
export const isModifierId = (id: string): boolean =>
  /^[a-f0-9]{24}$/.test(id) || (id.startsWith(PREVIEW_PREFIX) && id.length <= 80);
