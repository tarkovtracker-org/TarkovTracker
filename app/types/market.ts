/**
 * Mode-scoped market snapshot served by `/api/tarkov/market`.
 *
 * An absent optional field means the value is unknown or unavailable. It never means "no
 * restriction". Where `null` is allowed, the source declared that there is none.
 */
export interface MarketTraderOffer {
  trader: string;
  priceRUB?: number;
  /** Price in the trader's own `currency`; `priceRUB` is upstream's rouble conversion. */
  price?: number;
  currency?: string;
  minTraderLevel?: number;
  taskUnlock?: string | null;
  buyLimit?: number | null;
}
export interface MarketItem {
  id: string;
  fleaBanned?: boolean;
  /** Item-specific flea level. The global `flea.minPlayerLevel` applies as well. */
  fleaMinLevel?: number;
  avg24hPrice?: number;
  lastLowPrice?: number;
  /** When upstream last saw this item on the flea market. */
  scannedAt?: string;
  slots?: number;
  /** Assembled preset of a base weapon or armor. Traders often sell only this. */
  defaultPreset?: string;
  /** Set on a preset: the base weapon or armor it assembles. */
  baseItem?: string;
  buyFromTrader: MarketTraderOffer[];
  sellToTrader: Pick<MarketTraderOffer, 'trader' | 'priceRUB' | 'price' | 'currency'>[];
}
export interface MarketIngredient {
  item: string;
  count: number;
  /** Required for the craft but not consumed. */
  tool?: boolean;
  functional?: boolean;
  /** Minimum dogtag level. */
  minLevel?: number;
}
export interface MarketBarter {
  id: string;
  trader: string;
  minTraderLevel?: number;
  taskUnlock?: string | null;
  buyLimit?: number | null;
  inputs: MarketIngredient[];
  outputs: MarketIngredient[];
}
export interface MarketCraft {
  id: string;
  station: string;
  level: number;
  duration?: number;
  taskUnlock?: string;
  /** Empty when the recipe is open to every edition. */
  gameEditions?: string[];
  inputs: MarketIngredient[];
  /** Quest items the recipe needs. */
  questInputs?: string[];
  outputs: MarketIngredient[];
}
export interface MarketSnapshot {
  flea: { enabled?: boolean; minPlayerLevel?: number };
  /** Upstream declares every trader at maximum loyalty for this mode. */
  globalMaxTraders?: boolean;
  items: MarketItem[];
  barters: MarketBarter[];
  crafts: MarketCraft[];
}
