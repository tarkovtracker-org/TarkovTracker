import type { ReviewedCell, ScanItem } from '@/utils/stashScan/types';
/** The name the game draws on the item; a default preset draws its weapon's name. */
export const printedName = (shortName: string): string =>
  shortName.replace(/ Default$/, '').toLowerCase();
/** True when at most one character was changed, added or dropped. */
function withinOneEdit(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (long.length - short.length > 1) return false;
  let start = 0;
  while (start < short.length && short[start] === long[start]) start++;
  const skipShort = short.length === long.length ? 1 : 0;
  return short.slice(start + skipShort) === long.slice(start + 1);
}
/** One name extends the other (a named variant), or they are within one character. */
const couldRead = (label: string, name: string): boolean =>
  name.startsWith(`${label} `) || label.startsWith(`${name} `) || withinOneEdit(label, name);
/**
 * The smallest slot, in pixels, whose label reading may remove an item: 1080p draws 63. At
 * 900p (52) the reader took "Mk 17" for "AK-74N".
 */
const MIN_OMIT_SLOT_PX = 62;
/**
 * The printed name accepted by the label-only reader, or ''. Same-size scores are deliberately
 * not used: they compare a shortlist, not every name, and that path is unmeasured for omission.
 */
function readLabel(row: ReviewedCell, items: ReadonlyMap<string, ScanItem>): string {
  const { candidates, labelOnly, width, slotsWide } = row.cell;
  if (!labelOnly || (width - 1) / slotsWide < MIN_OMIT_SLOT_PX) return '';
  return printedName(items.get(candidates[0]!.itemId)?.shortName ?? '');
}
/**
 * An unconfirmed cell may be left out only if no item that prints this name, or a lookalike
 * of it, is required. The icon shortlist is never used to rule an identity out.
 */
export function canOmit(
  row: ReviewedCell,
  items: ReadonlyMap<string, ScanItem>,
  requiredNames: ReadonlySet<string>
): boolean {
  if (row.reviewed || row.chosen || row.excluded || row.cell.empty) return false;
  const label = readLabel(row, items);
  if (!label) return false;
  return ![...requiredNames].some((name) => couldRead(label, name));
}
