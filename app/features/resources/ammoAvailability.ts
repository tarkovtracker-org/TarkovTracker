import type { TarkovItem, Trader } from '@/types/tarkov';
interface Offer {
  trader: string;
  minTraderLevel: number;
  taskUnlock?: string | null;
}
type CatalogItem = TarkovItem & { ammoType?: string; buyFromTrader?: Offer[] };
export const statuses = ['ready', 'quest', 'loyalty'] as const;
export type Column = (typeof statuses)[number] | 'trader' | 'total';
interface Progress {
  level: (id: string) => number;
  completed: (id: string) => boolean;
}
function classify(offer: Offer, progress: Progress) {
  if (offer.minTraderLevel > progress.level(offer.trader)) return 'loyalty';
  if (offer.taskUnlock && !progress.completed(offer.taskUnlock)) return 'quest';
  return 'ready';
}
function isRound(item: CatalogItem) {
  return item.types?.includes('ammo') && ['bullet', 'buckshot'].includes(item.ammoType ?? '');
}
export function ammoSummary(items: CatalogItem[], traders: Trader[], progress: Progress) {
  const rounds = items.filter(isRound);
  const flea = rounds.filter((item) => !item.types?.includes('noFlea')).length;
  const rows = traders.map(({ id, name, imageLink }) => ({
    id,
    trader: name,
    imageLink,
    level: progress.level(id),
    ready: 0,
    quest: 0,
    loyalty: 0,
    total: 0,
  }));
  const index = new Map(rows.map((row) => [row.id, row]));
  for (const offer of rounds.flatMap((item) => item.buyFromTrader ?? [])) {
    const row = index.get(offer.trader);
    if (!row) continue;
    row[classify(offer, progress)]++;
    row.total++;
  }
  return {
    types: rounds.length,
    flea,
    restricted: rounds.length - flea,
    rows: rows.filter((row) => row.total).sort((a, b) => b.total - a.total),
  };
}
