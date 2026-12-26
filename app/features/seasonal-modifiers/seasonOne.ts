import { returningIds } from '@/features/seasonal-modifiers/modifierArt';
import { highlightEffect } from '@/features/seasonal-modifiers/modifierHighlight';
import { modifierCategory } from '@/features/seasonal-modifiers/seasonTwo';
import type { ModifierDisplay } from '@/features/seasonal-modifiers/planner';
interface HistoricalRule {
  id: string;
  name: string;
  effect: string;
  points: number | null;
  excludes: string[];
}
export function withSeasonOne(items: ModifierDisplay[], rows: HistoricalRule[]): ModifierDisplay[] {
  const earlier = new Map(rows.map((row) => [returningIds.get(row.id), row]));
  return items.map((item) => {
    const row = earlier.get(item.id);
    if (item.unchanged || !row || row.points === null) return item;
    return { ...item, previous: { netCost: -row.points, effect: row.effect } };
  });
}
export function archiveItems(rows: HistoricalRule[]): ModifierDisplay[] {
  const names = new Map(rows.map((row) => [row.id, row.name]));
  return rows.flatMap((row) =>
    row.points === null
      ? []
      : [
          {
            id: row.id,
            name: row.name,
            effect: highlightEffect(row.effect, 'en'),
            category: modifierCategory(returningIds.get(row.id) ?? ''),
            netCost: -row.points,
            archiveConflicts: row.excludes.map((id) => names.get(id) ?? id),
          },
        ]
  );
}
