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
  | { source: 'barter'; barter: MarketBarter }
  | { source: 'craft'; craft: MarketCraft };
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
function fleaOption(
  snapshot: MarketSnapshot,
  item: MarketItem | undefined,
  context: AcquisitionContext
): AcquisitionOption {
  const priceRUB = item?.avg24hPrice ?? item?.lastLowPrice;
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
const barterOption = (barter: MarketBarter, context: AcquisitionContext) =>
  verdict({ source: 'barter', barter }, [
    notFoundInRaid(context),
    traderCheck(barter.trader, barter.minTraderLevel, context),
    taskCheck(barter.taskUnlock, context),
  ]);
function editionCheck(editions: string[], context: AcquisitionContext): Check {
  if (!editions.length) return ['edition', 'pass'];
  const owned = context.gameEdition;
  return ['edition', outcome(owned === undefined ? undefined : editions.includes(owned))];
}
const craftOption = (craft: MarketCraft, context: AcquisitionContext) =>
  verdict({ source: 'craft', craft }, [
    ['station_level', atLeast(context.stationLevel?.(craft.station), craft.level)],
    taskCheck(craft.taskUnlock, context),
    editionCheck(craft.gameEditions, context),
    // Quest item possession is not tracked.
    ['quest_item', craft.questInputs.length ? 'unknown' : 'pass'],
  ]);
/** The item's own trader offers, then those for its default preset, which contains it. */
function traderOptions(
  snapshot: MarketSnapshot,
  item: MarketItem | undefined,
  context: AcquisitionContext
): AcquisitionOption[] {
  if (!item) return [];
  const own = item.buyFromTrader.map((offer) => traderOption(offer, context));
  const preset = snapshot.items.find((entry) => entry.id === item.defaultPreset);
  if (!preset) return own;
  const viaPreset = preset.buyFromTrader.map((offer) => traderOption(offer, context, preset.id));
  return [...own, ...viaPreset];
}
const produces = (outputs: MarketIngredient[], item: string) =>
  outputs.some((output) => output.item === item || output.baseItem === item);
/** Every known source for one item, including the unusable ones so they can be explained. */
export function listAcquisitionOptions(
  snapshot: MarketSnapshot,
  itemId: string,
  context: AcquisitionContext
): AcquisitionOption[] {
  const item = snapshot.items.find((entry) => entry.id === itemId);
  return [
    fleaOption(snapshot, item, context),
    ...traderOptions(snapshot, item, context),
    ...snapshot.barters
      .filter((barter) => produces(barter.outputs, itemId))
      .map((barter) => barterOption(barter, context)),
    ...snapshot.crafts
      .filter((craft) => produces(craft.outputs, itemId))
      .map((craft) => craftOption(craft, context)),
  ];
}
