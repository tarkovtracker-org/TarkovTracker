import { compactObject, isJsonRecord, stringId, toRecordArray } from '@/server/tarkov-json/records';
import type { JsonRecord } from '@/server/tarkov-json/records';
import type {
  MarketBarter,
  MarketCraft,
  MarketIngredient,
  MarketItem,
  MarketSnapshot,
  MarketTraderOffer,
} from '@/types/market';
const numberOrUndefined = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;
/** Upstream writes 0 or null when it has no price. */
const priceOrUndefined = (value: unknown): number | undefined => {
  const price = numberOrUndefined(value);
  return price !== undefined && price > 0 ? price : undefined;
};
const textOrUndefined = (value: unknown): string | undefined =>
  typeof value === 'string' && value ? value : undefined;
/** `null` is a declared "none"; anything else unreadable stays unknown. */
const declaredId = (value: unknown): string | null | undefined =>
  value === null ? null : stringId(value);
const declaredLimit = (value: unknown): number | null | undefined =>
  value === null ? null : numberOrUndefined(value);
function adaptOffer(raw: JsonRecord): MarketTraderOffer | undefined {
  const trader = stringId(raw.trader);
  if (!trader) return undefined;
  return compactObject({
    trader,
    priceRUB: priceOrUndefined(raw.priceRUB),
    price: priceOrUndefined(raw.price),
    currency: textOrUndefined(raw.currency),
    minTraderLevel: numberOrUndefined(raw.minTraderLevel),
    taskUnlock: declaredId(raw.taskUnlock),
    buyLimit: declaredLimit(raw.buyLimit),
  });
}
const adaptOffers = (value: unknown): MarketTraderOffer[] =>
  toRecordArray(value)
    .map(adaptOffer)
    .filter((offer) => offer !== undefined);
const itemSlots = (raw: JsonRecord): number | undefined =>
  priceOrUndefined(Number(raw.width) * Number(raw.height));
function fleaBanned(types: unknown): boolean | undefined {
  if (!Array.isArray(types)) return undefined;
  if (types.includes('noFlea')) return true;
  return types.every((type) => textOrUndefined(type)?.trim()) ? false : undefined;
}
type FleaPrices = Pick<MarketItem, 'avg24hPrice' | 'lastLowPrice' | 'scannedAt'>;
/** Upstream can keep a leftover price on a banned item. It is not an offer. */
const fleaPrices = (raw: JsonRecord, banned: boolean | undefined): FleaPrices =>
  banned
    ? {}
    : {
        avg24hPrice: priceOrUndefined(raw.avg24hPrice),
        lastLowPrice: priceOrUndefined(raw.lastLowPrice),
        scannedAt: textOrUndefined(raw.lastScan),
      };
const presetLinks = (properties: unknown): Pick<MarketItem, 'defaultPreset' | 'baseItem'> =>
  isJsonRecord(properties)
    ? {
        defaultPreset: stringId(properties.defaultPreset),
        baseItem: stringId(properties.baseItem),
      }
    : {};
function adaptMarketItem(raw: JsonRecord): MarketItem {
  const banned = fleaBanned(raw.types);
  return compactObject({
    id: stringId(raw) ?? '',
    fleaBanned: banned,
    fleaMinLevel: numberOrUndefined(raw.minLevelForFlea),
    ...fleaPrices(raw, banned),
    slots: itemSlots(raw),
    ...presetLinks(raw.properties),
    buyFromTrader: adaptOffers(raw.buyFromTrader),
    sellToTrader: adaptOffers(raw.sellToTrader).map(({ trader, priceRUB, price, currency }) =>
      compactObject({ trader, priceRUB, price, currency })
    ),
  });
}
/** Barter attributes arrive as a record; hideout craft attributes are already name/value pairs. */
function attributeRecord(value: unknown): JsonRecord {
  if (Array.isArray(value))
    return Object.fromEntries(toRecordArray(value).map((entry) => [entry.name, entry.value]));
  return isJsonRecord(value) ? value : {};
}
const flag = (value: unknown): true | undefined => (String(value) === 'true' ? true : undefined);
function adaptIngredient(raw: unknown): MarketIngredient | undefined {
  if (!isJsonRecord(raw)) return undefined;
  const item = stringId(raw.item);
  const count = priceOrUndefined(raw.count ?? raw.quantity);
  if (!item || !count) return undefined;
  const attributes = attributeRecord(raw.attributes);
  return compactObject({
    item,
    count,
    tool: flag(attributes.tool),
    functional: flag(attributes.functional),
    minLevel: priceOrUndefined(Number(attributes.minLevel)),
  });
}
/** A partly readable list would understate a recipe, so the whole list is unreadable. */
function readableList<T>(value: unknown, read: (entry: unknown) => T | undefined): T[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const list = value.map(read).filter((entry) => entry !== undefined);
  return list.length === value.length ? list : undefined;
}
const adaptIngredients = (value: unknown) => readableList(value, adaptIngredient);
const nonEmpty = <T>(value: T[] | undefined): T[] | undefined =>
  value?.length ? value : undefined;
function adaptBarter(raw: JsonRecord): MarketBarter | undefined {
  const id = stringId(raw);
  const trader = stringId(raw.trader);
  const inputs = nonEmpty(adaptIngredients(raw.requiredItems));
  const outputs = adaptIngredients([raw.offeredItem]);
  if (!id || !trader || !inputs || !outputs) return undefined;
  return compactObject({
    id,
    trader,
    minTraderLevel: numberOrUndefined(raw.minTraderLevel),
    taskUnlock: declaredId(raw.taskUnlock),
    buyLimit: declaredLimit(raw.buyLimit),
    inputs,
    outputs,
  });
}
const questInputId = (entry: unknown): string | undefined =>
  isJsonRecord(entry) ? stringId(entry.item) : undefined;
/** The hideout catalog fills in unreadable lists and flags that it did. */
const unlessFlagged = <T>(flagged: unknown, value: T): T | undefined =>
  flagged ? undefined : value;
function adaptCraft(station: string, level: number, raw: JsonRecord): MarketCraft | undefined {
  const id = stringId(raw);
  const inputs = unlessFlagged(raw.inputsUnreadable, adaptIngredients(raw.requiredItems));
  const outputs = nonEmpty(adaptIngredients(raw.rewardItems));
  if (!id || !inputs || !outputs) return undefined;
  return compactObject({
    id,
    station,
    level,
    duration: numberOrUndefined(raw.duration),
    // The catalog leaves a recipe without a declared task unlock unverified, not unlocked.
    taskUnlock: stringId(raw.taskUnlock),
    gameEditions: readableList(raw.gameEditions, textOrUndefined),
    inputs,
    questInputs: unlessFlagged(
      raw.questInputsUnreadable,
      readableList(raw.requiredQuestItems, questInputId)
    ),
    outputs,
  });
}
function adaptLevelCrafts(station: string, level: JsonRecord) {
  const number = numberOrUndefined(level.level);
  if (number === undefined) return [];
  return toRecordArray(level.crafts).map((craft) => adaptCraft(station, number, craft));
}
const adaptStationCrafts = (station: JsonRecord) =>
  toRecordArray(station.levels).flatMap((level) =>
    adaptLevelCrafts(stringId(station) ?? '', level)
  );
const adaptFlea = (value: unknown): MarketSnapshot['flea'] => {
  const flea = isJsonRecord(value) ? value : {};
  return compactObject({
    enabled: typeof flea.enabled === 'boolean' ? flea.enabled : undefined,
    minPlayerLevel: numberOrUndefined(flea.minPlayerLevel),
  });
};
const globalMaxTraders = (settings: unknown): boolean | undefined =>
  isJsonRecord(settings) && typeof settings.globalMaxTraders === 'boolean'
    ? settings.globalMaxTraders
    : undefined;
export function adaptMarketSnapshot(sources: {
  items: unknown;
  settings: unknown;
  fleaMarket: unknown;
  barters: unknown;
  hideoutStations: unknown;
}): MarketSnapshot {
  return {
    ...compactObject({ globalMaxTraders: globalMaxTraders(sources.settings) }),
    flea: adaptFlea(sources.fleaMarket),
    items: toRecordArray(sources.items)
      .map(adaptMarketItem)
      .filter((item) => item.id),
    barters: toRecordArray(sources.barters)
      .map(adaptBarter)
      .filter((barter) => barter !== undefined),
    crafts: toRecordArray(sources.hideoutStations)
      .flatMap(adaptStationCrafts)
      .filter((craft) => craft !== undefined),
  };
}
