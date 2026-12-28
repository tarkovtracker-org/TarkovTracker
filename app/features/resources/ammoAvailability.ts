import type { TraderUnlockRequirement } from '@/features/dashboard/traderLockStatus';
import type { TarkovItem, Trader } from '@/types/tarkov';
interface Offer {
  trader: string;
  minTraderLevel: number;
  taskUnlock?: string | null;
  priceRUB?: number;
}
type CatalogItem = TarkovItem & {
  ammoType?: string;
  minLevelForFlea?: number;
  buyFromTrader?: Offer[];
  damage?: number;
  projectileCount?: number;
  penetrationPower?: number;
  armorDamage?: number;
  fragmentationChance?: number;
};
export const statuses = ['ready', 'quest', 'loyalty', 'locked', 'unverified'] as const;
export type Column = (typeof statuses)[number] | 'trader' | 'total';
interface Progress {
  playerLevel: number;
  unlock: (trader: Trader) => TraderUnlockRequirement | null;
  taskName?: (id: string) => string | undefined;
  level: (id: string) => number;
  completed: (id: string) => boolean;
}
function traderGate(unlock: TraderUnlockRequirement | null): 'unverified' | 'locked' | undefined {
  if (!unlock) return;
  if (unlock.kind === 'pending' || unlock.kind === 'unknown') return 'unverified';
  return 'locked';
}
function unlockName(unlock: TraderUnlockRequirement | null) {
  if (unlock?.kind === 'task') return unlock.task.name;
  if (unlock?.kind === 'story') return unlock.objective.name;
}
function fleaAccess(item: CatalogItem, playerLevel: number): 'restricted' | 'level' | 'eligible' {
  if (item.types?.includes('noFlea')) return 'restricted';
  if ((item.minLevelForFlea ?? 0) > playerLevel) return 'level';
  return 'eligible';
}
function classify(offer: Offer, progress: Progress): 'loyalty' | 'quest' | 'ready' {
  if (offer.minTraderLevel > progress.level(offer.trader)) return 'loyalty';
  if (offer.taskUnlock && !progress.completed(offer.taskUnlock)) return 'quest';
  return 'ready';
}
function isRound(item: CatalogItem) {
  return item.types?.includes('ammo') && ['bullet', 'buckshot'].includes(item.ammoType ?? '');
}
const calibers: Record<string, string> = {
  '556x45NATO': '5.56×45',
  '12g': '12/70',
  '762x54R': '7.62×54R',
  '762x39': '7.62×39',
  '9x19PARA': '9×19',
  '545x39': '5.45×39',
  '762x25TT': '7.62×25 TT',
  '9x18PM': '9×18',
  '9x39': '9×39',
  '762x51': '7.62×51',
  '366TKM': '.366 TKM',
  '9x21': '9×21',
  '20g': '20/70',
  '46x30': '4.6×30',
  '127x55': '12.7×55',
  '57x28': '5.7×28',
  '1143x23ACP': '.45 ACP',
  '23x75': '23×75',
  '40x46': '40×46',
  '762x35': '.300 Blackout',
  '86x70': '.338 Lapua Magnum',
  '9x33R': '.357 Magnum',
  '26x75': '26×75',
  '68x51': '6.8×51',
  '20x1mm': '20×1',
  '127x33': '.50 AE',
  '784x49': '.308 ME',
  '127x99': '.50 BMG',
  '93x64': '9.3×64',
  '58x42': '5.8×42',
};
function caliberName(value: unknown) {
  const key = typeof value === 'string' ? value.replace(/^Caliber/, '') : '';
  return calibers[key] ?? (key || '—');
}
function stat(value?: number) {
  return Number.isFinite(value) ? value : undefined;
}
function statistics(item: CatalogItem) {
  return {
    id: item.id,
    name: item.name || item.shortName || item.id,
    label: item.shortName || item.name || item.id,
    icon: item.iconLink,
    caliber: caliberName(item.properties?.caliber),
    damage: stat(item.damage),
    count: Math.max(1, stat(item.projectileCount) ?? 1),
    penetration: stat(item.penetrationPower),
    armor: stat(item.armorDamage),
    fragmentation: stat(item.fragmentationChance),
  };
}
function traderRow(trader: Trader, progress: Progress) {
  return {
    id: trader.id,
    trader: trader.name,
    level: progress.level(trader.id),
    unlock: progress.unlock(trader),
    locked: 0,
    unverified: 0,
    ready: 0,
    quest: 0,
    loyalty: 0,
    total: 0,
  };
}
function validPrice(price?: number) {
  return price && price > 0 ? stat(price) : undefined;
}
function offerDetails(offer: Offer, unlock: TraderUnlockRequirement | null, progress: Progress) {
  const status = traderGate(unlock) ?? classify(offer, progress);
  return {
    status,
    requirement: status === 'quest' ? taskRequirement(offer, progress) : unlockName(unlock),
  };
}
function taskRequirement(offer: Offer, progress: Progress) {
  return offer.taskUnlock ? progress.taskName?.(offer.taskUnlock) : undefined;
}
function roundOffers(
  item: CatalogItem,
  index: Map<string, ReturnType<typeof traderRow>>,
  progress: Progress
) {
  const offers = [];
  for (const offer of item.buyFromTrader ?? []) {
    const row = index.get(offer.trader);
    if (!row) continue;
    const { status, requirement } = offerDetails(offer, row.unlock, progress);
    row[status]++;
    row.total++;
    offers.push({
      trader: row.trader,
      level: offer.minTraderLevel,
      status,
      requirement,
      price: validPrice(offer.priceRUB),
    });
  }
  return offers.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
}
export function ammoSummary(items: CatalogItem[], traders: Trader[], progress: Progress) {
  const rounds = items.filter(isRound);
  const flea = rounds.filter((item) => !item.types?.includes('noFlea')).length;
  const rows = traders.map((trader) => traderRow(trader, progress));
  const index = new Map(rows.map((row) => [row.id, row]));
  const stats = rounds.map((item) => {
    const offers = roundOffers(item, index, progress);
    const offer = offers.find((entry) => entry.status === 'ready') ?? offers[0];
    return {
      ...statistics(item),
      offer,
      price: offer?.price,
      fleaStatus: fleaAccess(item, progress.playerLevel),
      fleaLevel: item.minLevelForFlea,
    };
  });
  return {
    stats,
    types: rounds.length,
    flea,
    restricted: rounds.length - flea,
    rows: rows.filter((row) => row.total).sort((a, b) => b.total - a.total),
  };
}
export type AmmoRound = ReturnType<typeof ammoSummary>['stats'][number];
const searchText = (value: string) => value.toLowerCase().replaceAll('×', 'x');
/** Matches when every word of the query appears in the round's name, short name or caliber. */
export function matchesRound(
  round: Pick<AmmoRound, 'name' | 'label' | 'caliber'>,
  query: string
): boolean {
  const text = searchText([round.name, round.label, round.caliber].join(' '));
  return searchText(query)
    .split(/\s+/)
    .every((word) => text.includes(word));
}
