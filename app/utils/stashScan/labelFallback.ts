import { matchLabel, type LabelTemplate, type RgbImage } from '@tarkovtracker/rateye-ts';
import { reviewCell } from '@/utils/stashScan/review';
import type { ScanCell, ScanItem } from '@/utils/stashScan/types';
const bestText = (cell: ScanCell): number =>
  Math.max(0, ...cell.candidates.map((candidate) => candidate.textScore));
export const wantsLabel = (cell: ScanCell, items: Map<string, ScanItem>): boolean =>
  !cell.empty && !reviewCell(cell, items).reviewed;
/**
 * Lists weapons whose visible short name fits better than any same-size reading. The cell
 * always stays in manual review; a label does not identify which variant it is.
 */
export function applyLabel(image: RgbImage, cell: ScanCell, templates: LabelTemplate[]): ScanCell {
  const matches = matchLabel(image, cell, templates);
  if (!matches[0] || matches[0].textScore <= bestText(cell)) return cell;
  const ids = new Set(matches.map((match) => match.itemId));
  const { backgroundReranked: _, ...rest } = cell;
  return {
    ...rest,
    labelOnly: ids.size === 1 ? 'unique' : 'shared',
    margin: 0,
    candidates: [
      ...matches.map(({ itemId, textScore }) => ({
        itemId,
        score: textScore,
        artScore: 0,
        textScore,
      })),
      ...cell.candidates.filter((candidate) => !ids.has(candidate.itemId)),
    ],
  };
}
