import { matchLabel } from '@tarkovtracker/rateye-ts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeLabelAsset, encodeLabelAsset, resizableItemIds } from '@/utils/stashScan/labelAsset';
import { applyLabel, wantsLabel } from '@/utils/stashScan/labelFallback';
import { reviewCell } from '@/utils/stashScan/review';
import type { ScanCell, ScanItem } from '@/utils/stashScan/types';
vi.mock('@tarkovtracker/rateye-ts', () => ({ matchLabel: vi.fn() }));
const image = { width: 1, height: 1, data: new Uint8Array(3) };
const cell: ScanCell = {
  key: 0,
  x: 0,
  y: 0,
  width: 316,
  height: 64,
  slotsWide: 5,
  slotsHigh: 1,
  empty: false,
  margin: 0.01,
  fir: false,
  stack: 1,
  backgroundReranked: true,
  candidates: [{ itemId: 'same-size', score: 0.5, artScore: 0.4, textScore: 0.6 }],
};
const item = (id: string): ScanItem => ({
  id,
  name: id,
  shortName: id,
  width: 1,
  height: 1,
  maxStack: 1,
});
const items = new Map(['first', 'second', 'same-size'].map((id) => [id, item(id)]));
const label = (itemId: string, textScore = 0.9) => ({ itemId, label: 'Word', textScore });
describe('label-only stash suggestions', () => {
  beforeEach(() => vi.mocked(matchLabel).mockReset());
  it('suggests a single ID but keeps the cell in review', () => {
    vi.mocked(matchLabel).mockReturnValue([label('first', 0.99)]);
    const result = applyLabel(image, cell, []);
    expect(result.labelOnly).toBe('unique');
    expect(result.backgroundReranked).toBeUndefined();
    expect(result.candidates.map(({ itemId }) => itemId)).toEqual(['first', 'same-size']);
    expect(reviewCell(result, items)).toMatchObject({ itemId: 'first', reviewed: false });
  });
  it('preselects nothing when several IDs share the label', () => {
    vi.mocked(matchLabel).mockReturnValue([label('first'), label('second')]);
    const result = applyLabel(image, cell, []);
    expect(reviewCell(result, items)).toMatchObject({ itemId: '', reviewed: false });
    expect(result.candidates.slice(0, 2).map(({ itemId }) => itemId)).toEqual(['first', 'second']);
  });
  it('keeps the same-size reading when it fits the text at least as well', () => {
    vi.mocked(matchLabel).mockReturnValue([label('first', 0.6)]);
    expect(applyLabel(image, cell, [])).toBe(cell);
    vi.mocked(matchLabel).mockReturnValue([]);
    expect(applyLabel(image, cell, [])).toBe(cell);
  });
  it('skips empty and already confirmed cells', () => {
    expect(wantsLabel({ ...cell, empty: true }, items)).toBe(false);
    const confirmed = {
      ...cell,
      backgroundReranked: undefined,
      margin: 0.5,
      candidates: [{ itemId: 'first', score: 0.9, artScore: 0.9, textScore: 0.9 }],
    };
    expect(wantsLabel(confirmed, items)).toBe(false);
    expect(wantsLabel(cell, items)).toBe(true);
  });
});
describe('label asset', () => {
  it('round-trips vectors and drops the preset suffix', () => {
    const text = { scale: 0.5, values: Int8Array.from([-127, 0, 127]) };
    const bytes = encodeLabelAsset([
      { itemId: 'first', label: 'Word Default', textWidth: 61, text },
    ]);
    expect(decodeLabelAsset(bytes)).toEqual([
      { itemId: 'first', label: 'Word', textWidth: 61, text },
    ]);
  });
  it.each(['[]', '{"version":2,"templates":[]}', '{"version":1,"templates":[[1]]}'])(
    'rejects %s',
    (json) => {
      expect(() => decodeLabelAsset(new TextEncoder().encode(json))).toThrow('catalog_invalid');
    }
  );
  it('limits templates to weapons', () => {
    const weapon = { ...item('gun'), categoryIds: ['5422acb9af1c889c16000029'] };
    expect(resizableItemIds([weapon, item('part')])).toEqual(new Set(['gun']));
  });
});
