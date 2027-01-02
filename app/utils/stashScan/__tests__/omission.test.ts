import { describe, expect, it } from 'vitest';
import { canOmit, printedName } from '@/utils/stashScan/omission';
import {
  blocksImport,
  reviewCell,
  reviewedTotals,
  reviewState,
  selectItem,
} from '@/utils/stashScan/review';
import type { ScanCandidate, ScanCell, ScanItem } from '@/utils/stashScan/types';
const item = (id: string, shortName: string): ScanItem => ({
  id,
  name: id,
  shortName,
  width: 1,
  height: 1,
  maxStack: 1,
});
const items = new Map(
  [
    item('rifle', 'AK-74N'),
    item('preset', 'AK-74N Default'),
    item('lookalike', 'AK-74M'),
    item('variant', 'AK-74N Zenit'),
    item('other', 'M870'),
    item('crate', 'Crate'),
  ].map((entry) => [entry.id, entry])
);
const candidate = (itemId: string, textScore: number): ScanCandidate => ({
  itemId,
  score: textScore,
  artScore: 0,
  textScore,
});
const cell = (candidates: ScanCandidate[], extra: Partial<ScanCell> = {}): ScanCell => ({
  key: 0,
  x: 0,
  y: 0,
  width: 85,
  height: 85,
  slotsWide: 1,
  slotsHigh: 1,
  empty: false,
  margin: 0,
  fir: false,
  stack: 1,
  candidates,
  ...extra,
});
const labelled = reviewCell(
  cell([candidate('rifle', 0.95), candidate('preset', 0.95), candidate('other', 0.5)], {
    labelOnly: 'shared',
  }),
  items
);
const required = (...shortNames: string[]) => new Set(shortNames.map(printedName));
describe('omitting unconfirmed stash cells', () => {
  it('omits a read name that nothing required prints, and never counts it', () => {
    expect(canOmit(labelled, items, required('M870', 'Crate'))).toBe(true);
    const row = { ...labelled, omitted: true };
    expect(blocksImport(row)).toBe(false);
    expect(reviewState(row)).toBe('skip');
    expect(reviewedTotals([row], new Set(['rifle']))).toEqual([]);
    expect(reviewedTotals([row])).toEqual([]);
  });
  it.each(['AK-74N', 'AK-74N Default', 'AK-74N Zenit', 'AK-74M', 'AKS-74N', 'AK-74'])(
    'keeps review when %s is required',
    (name) => {
      expect(canOmit(labelled, items, required(name))).toBe(false);
    }
  );
  it('keeps a read variant whose base name is required', () => {
    const variant = reviewCell(cell([candidate('variant', 0.95)], { labelOnly: 'unique' }), items);
    expect(canOmit(variant, items, required('AK-74N'))).toBe(false);
    expect(canOmit(variant, items, required('M870'))).toBe(true);
  });
  it('never omits from same-size scores alone, however high', () => {
    const row = reviewCell(
      cell([candidate('rifle', 0.96), candidate('preset', 0.96), candidate('other', 0.3)]),
      items
    );
    expect(canOmit(row, items, required())).toBe(false);
  });
  it('omits only at slot sizes where the label reader holds up', () => {
    const at = (pitch: number) => ({
      ...labelled,
      cell: { ...labelled.cell, width: pitch + 1 },
    });
    expect(canOmit(at(52), items, required())).toBe(false);
    expect(canOmit(at(63), items, required())).toBe(true);
  });
  it('keeps unknown and unreadable cells in review', () => {
    const unreadable = reviewCell(cell([candidate('rifle', 0.6), candidate('other', 0.3)]), items);
    for (const row of [unreadable, reviewCell(cell([]), items)])
      expect(canOmit(row, items, required())).toBe(false);
  });
  it('returns a chosen item to the ordinary rules', () => {
    const row = { ...labelled, omitted: true };
    selectItem(row, items.get('rifle')!);
    expect(row.omitted).toBe(false);
    expect(canOmit(row, items, required())).toBe(false);
  });
});
