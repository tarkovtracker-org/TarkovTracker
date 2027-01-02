import type { ScanCandidate, ScanCell, ScanItem } from '@/utils/stashScan/types';
/** Only candidates this close to the best combined score are ambiguous with it. */
const SCORE_WINDOW = 0.08;
/**
 * A candidate this much worse than the best on both art and label is noise that the combined
 * window lets in. Across degraded copies of the demo screenshot and of other inventory captures,
 * no correct item trailed the best by more than 0.054 on both.
 */
const CLEARLY_WORSE = 0.06;
const worseOnBoth = (candidate: ScanCandidate, best: ScanCandidate): boolean =>
  best.artScore - candidate.artScore >= CLEARLY_WORSE &&
  best.textScore - candidate.textScore >= CLEARLY_WORSE;
/**
 * Yellow is a validated contrast to an observed blue tint; a known neutral or different tint
 * with weak artwork is not a useful suggestion either. Manual search is unaffected.
 */
function conflictsWithBlue(
  cell: ScanCell,
  candidate: ScanCandidate,
  items: ReadonlyMap<string, ScanItem>
): boolean {
  if (!cell.backgroundReranked || cell.backgroundColor !== 'blue') return false;
  const color = items.get(candidate.itemId)?.backgroundColor;
  return color === 'yellow' || Boolean(color && color !== 'blue' && candidate.artScore < 0.8);
}
/** The recognized items worth offering for a cell. This never decides whether it needs review. */
export function suggestedCandidates(
  cell: ScanCell,
  items: ReadonlyMap<string, ScanItem>
): ScanCandidate[] {
  const [best] = cell.candidates;
  if (!best) return [];
  return cell.candidates.filter(
    (candidate) =>
      candidate.score >= 0.5 &&
      best.score - candidate.score <= SCORE_WINDOW &&
      !worseOnBoth(candidate, best) &&
      !conflictsWithBlue(cell, candidate, items)
  );
}
