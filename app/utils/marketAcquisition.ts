/**
 * Which ways of getting an item satisfy a requirement, and why the others do not.
 *
 * Verdicts cover an option's own gates. They do not check that a barter's or craft's inputs can be
 * obtained, and they do not rank options by cost.
 */
import type {
  MarketBarter,
  MarketCraft,
  MarketIngredient,
  MarketItem,
  MarketSnapshot,
  MarketTraderOffer,
} from '@/types/market';
export interface AcquisitionContext {
  /** The requirement only accepts Found in Raid items. */
  foundInRaid: boolean;
  playerLevel?: number;
  /** Evaluation time in milliseconds, defaulting to the current time. */
  now?: number;
  /** Upstream edition slug, for edition-only recipes. */
  gameEdition?: string;
  /** Return 0 for a locked trader and `undefined` when the level is not known. */
  traderLevel?: (trader: string) => number | undefined;
  stationLevel?: (station: string) => number | undefined;
  taskCompleted?: (task: string) => boolean | undefined;
}
export type AcquisitionReason =
  | 'edition'
  | 'flea_ban'
  | 'flea_disabled'
  | 'found_in_raid'
  | 'player_level'
  | 'price'
  | 'quest_item'
  | 'station_level'
  | 'task'
  | 'trader_level';
type Outcome = 'pass' | 'fail' | 'unknown';
type Check = [AcquisitionReason, Outcome];
export type AcquisitionSource =
  | { source: 'flea'; priceRUB?: number; scannedAt?: string }
  | { source: 'trader'; offer: MarketTraderOffer; preset?: string }
  | { source: 'barter'; barter: MarketBarter; preset?: string }
  | { source: 'craft'; craft: MarketCraft; preset?: string };
/** Only `eligible` is a valid offer. `unknown` is neither valid nor a confirmed restriction. */
export type AcquisitionOption = AcquisitionSource & {
  status: 'eligible' | 'ineligible' | 'unknown';
  reasons: AcquisitionReason[];
};
function verdict(source: AcquisitionSource, checks: Check[]): AcquisitionOption {
  const reasonsFor = (outcome: Outcome) =>
    checks.filter(([, result]) => result === outcome).map(([reason]) => reason);
  const failed = reasonsFor('fail');
  if (failed.length) return { ...source, status: 'ineligible', reasons: failed };
  const unknown = reasonsFor('unknown');
  return { ...source, status: unknown.length ? 'unknown' : 'eligible', reasons: unknown };
}
const outcome = (passed: boolean | undefined): Outcome => {
  if (passed === undefined) return 'unknown';
  return passed ? 'pass' : 'fail';
};
const atLeast = (actual: number | undefined, required: number | undefined): Outcome =>
  outcome(actual === undefined || required === undefined ? undefined : actual >= required);
/** Flea, trader and barter items are not Found in Raid. Hideout crafts are. */
const notFoundInRaid = (context: AcquisitionContext): Check => [
  'found_in_raid',
  outcome(!context.foundInRaid),
];
const known = (value: unknown): Outcome => (value === undefined ? 'unknown' : 'pass');
function taskCheck(task: string | null | undefined, context: AcquisitionContext): Check {
  if (task === null) return ['task', 'pass'];
  const completed = task === undefined ? undefined : context.taskCompleted?.(task);
  return ['task', outcome(completed)];
}
const traderCheck = (
  trader: string,
  required: number | undefined,
  context: AcquisitionContext
): Check => ['trader_level', atLeast(context.traderLevel?.(trader), required)];
const banCheck = (item: MarketItem | undefined): Check => {
  const banned = item?.fleaBanned;
  return ['flea_ban', outcome(banned === undefined ? undefined : !banned)];
};
function fleaLevel(snapshot: MarketSnapshot, item: MarketItem | undefined) {
  const global = snapshot.flea.minPlayerLevel;
  const own = item?.fleaMinLevel;
  return global === undefined || own === undefined ? undefined : Math.max(global, own);
}
const FLEA_WINDOW_MS = 24 * 60 * 60 * 1000;
function recentFleaPrice(item: MarketItem | undefined, now: number) {
  if (!item?.scannedAt) return undefined;
  const age = now - Date.parse(item.scannedAt);
  if (!(age >= 0 && age <= FLEA_WINDOW_MS)) return undefined;
  return item.avg24hPrice ?? item.lastLowPrice;
}
function fleaOption(
  snapshot: MarketSnapshot,
  item: MarketItem | undefined,
  context: AcquisitionContext
): AcquisitionOption {
  const priceRUB = recentFleaPrice(item, context.now ?? Date.now());
  return verdict({ source: 'flea', priceRUB, scannedAt: item?.scannedAt }, [
    banCheck(item),
    ['flea_disabled', outcome(snapshot.flea.enabled)],
    notFoundInRaid(context),
    ['player_level', atLeast(context.playerLevel, fleaLevel(snapshot, item))],
    ['price', known(priceRUB)],
  ]);
}
const traderOption = (offer: MarketTraderOffer, context: AcquisitionContext, preset?: string) =>
  verdict({ source: 'trader', offer, ...(preset && { preset }) }, [
    notFoundInRaid(context),
    traderCheck(offer.trader, offer.minTraderLevel, context),
    taskCheck(offer.taskUnlock, context),
    ['price', known(offer.priceRUB)],
  ]);
const barterOption = (barter: MarketBarter, context: AcquisitionContext, preset?: string) =>
  verdict({ source: 'barter', barter, ...(preset && { preset }) }, [
    notFoundInRaid(context),
    traderCheck(barter.trader, barter.minTraderLevel, context),
    taskCheck(barter.taskUnlock, context),
  ]);
function editionCheck(editions: string[] | undefined, context: AcquisitionContext): Check {
  if (editions?.length === 0) return ['edition', 'pass'];
  const owned = context.gameEdition;
  const listed = owned === undefined ? undefined : editions?.includes(owned);
  return ['edition', outcome(listed)];
}
/** Quest item possession is not tracked, so only a declared empty list passes. */
const questCheck = (questInputs: string[] | undefined): Check => [
  'quest_item',
  questInputs?.length === 0 ? 'pass' : 'unknown',
];
const craftOption = (craft: MarketCraft, context: AcquisitionContext, preset?: string) =>
  verdict({ source: 'craft', craft, ...(preset && { preset }) }, [
    ['station_level', atLeast(context.stationLevel?.(craft.station), craft.level)],
    taskCheck(craft.taskUnlock, context),
    editionCheck(craft.gameEditions, context),
    questCheck(craft.questInputs),
  ]);
/** The default preset first, then every other preset that names the item as its base. */
function presetsOf(snapshot: MarketSnapshot, itemId: string, item: MarketItem | undefined) {
  const named = snapshot.items.filter((entry) => entry.baseItem === itemId).map(({ id }) => id);
  return new Set(item?.defaultPreset ? [item.defaultPreset, ...named] : named);
}
/** The item's own trader offers, then those for its presets, which contain it. */
function traderOptions(
  snapshot: MarketSnapshot,
  item: MarketItem | undefined,
  presets: Set<string>,
  context: AcquisitionContext
): AcquisitionOption[] {
  const own = item?.buyFromTrader.map((offer) => traderOption(offer, context)) ?? [];
  const viaPresets = snapshot.items
    .filter((entry) => presets.has(entry.id))
    .flatMap((preset) =>
      preset.buyFromTrader.map((offer) => traderOption(offer, context, preset.id))
    );
  return [...own, ...viaPresets];
}
/** Judges the recipes that yield the item or one of its presets, which contain it. */
function recipeOptions<T extends { outputs: MarketIngredient[] }>(
  recipes: T[],
  wanted: { id: string; presets: Set<string> },
  judge: (recipe: T, preset?: string) => AcquisitionOption
): AcquisitionOption[] {
  return recipes.flatMap((recipe) => {
    if (recipe.outputs.some((output) => output.item === wanted.id)) return [judge(recipe)];
    const preset = recipe.outputs.find((output) => wanted.presets.has(output.item));
    return preset ? [judge(recipe, preset.item)] : [];
  });
}
/** Maximum loyalty raises every unlocked trader. A trader reported locked stays locked. */
const atMaximumLoyalty = (context: AcquisitionContext): AcquisitionContext => ({
  ...context,
  traderLevel: (trader) => (context.traderLevel?.(trader) === 0 ? 0 : Number.POSITIVE_INFINITY),
});
/** Every known source for one item, including the unusable ones so they can be explained. */
export function listAcquisitionOptions(
  snapshot: MarketSnapshot,
  itemId: string,
  context: AcquisitionContext
): AcquisitionOption[] {
  const item = snapshot.items.find((entry) => entry.id === itemId);
  const wanted = { id: itemId, presets: presetsOf(snapshot, itemId, item) };
  const traderContext = snapshot.globalMaxTraders ? atMaximumLoyalty(context) : context;
  return [
    fleaOption(snapshot, item, context),
    ...traderOptions(snapshot, item, wanted.presets, traderContext),
    ...recipeOptions(snapshot.barters, wanted, (barter, preset) =>
      barterOption(barter, traderContext, preset)
    ),
    ...recipeOptions(snapshot.crafts, wanted, (craft, preset) =>
      craftOption(craft, context, preset)
    ),
  ];
}
