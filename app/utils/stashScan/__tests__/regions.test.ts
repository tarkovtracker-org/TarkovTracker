// @vitest-environment node
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { canSplitRegion, splitRegion } from '@/utils/stashScan/regions';
import type { ScanRect } from '@/utils/stashScan/types';
const counts = [1, 2, 3, 4, 5, 6, 7, 8];
const extraPixels = [0, 1, 2, 3, 4, 5, 6];
const undersizedOffsets: [number, number][] = [
  [-1, -1],
  ...extraPixels.flatMap((extra): [number, number][] => [
    [-1, extra],
    [extra, -1],
  ]),
];
const minimumExtent = (count: number) => 8 * count - (count - 1);
function region(columns: number, rows: number, extraWidth: number, extraHeight: number): ScanRect {
  return {
    x: 13,
    y: 29,
    width: minimumExtent(columns) + extraWidth,
    height: minimumExtent(rows) + extraHeight,
    slotsWide: columns <= 5 ? 2 * columns : columns,
    slotsHigh: rows,
  };
}
function checkAxis(start: number, extent: number, spans: [number, number][], context: string) {
  let nextStart = start;
  for (const [offset, size] of spans) {
    assert.equal(offset, nextStart, context);
    assert.ok(size >= 8, context);
    nextStart = offset + size - 1;
  }
  assert.equal(nextStart + 1, start + extent, context);
}
function checkTiling(rect: ScanRect, columns: number, rows: number) {
  const context = `${rect.width}×${rect.height}px, ${columns} columns, ${rows} rows`;
  assert.equal(canSplitRegion(rect, columns, rows), true, context);
  const parts = splitRegion(rect, columns, rows);
  assert.equal(parts.length, columns * rows, context);
  const firstRow = parts.slice(0, columns);
  const firstColumn = parts.filter((_, index) => index % columns === 0);
  checkAxis(
    rect.x,
    rect.width,
    firstRow.map(({ x, width }) => [x, width]),
    context
  );
  checkAxis(
    rect.y,
    rect.height,
    firstColumn.map(({ y, height }) => [y, height]),
    context
  );
  for (const [index, part] of parts.entries()) {
    const horizontal = firstRow[index % columns]!;
    const vertical = firstColumn[Math.floor(index / columns)]!;
    assert.equal(part.x, horizontal.x, context);
    assert.equal(part.y, vertical.y, context);
    assert.equal(part.width, horizontal.width, context);
    assert.equal(part.height, vertical.height, context);
    assert.equal(part.slotsWide, rect.slotsWide / columns, context);
    assert.equal(part.slotsHigh, rect.slotsHigh / rows, context);
  }
}
describe('stash scan region splits', () => {
  it.each(counts)('tiles the original extent with one shared pixel for %i columns', (columns) => {
    for (const rows of counts) {
      for (const extraWidth of extraPixels) {
        for (const extraHeight of extraPixels) {
          checkTiling(region(columns, rows, extraWidth, extraHeight), columns, rows);
        }
      }
    }
  });
  it.each(counts)('rejects one pixel below the minimum extent for %i columns', (columns) => {
    for (const rows of counts) {
      for (const [extraWidth, extraHeight] of undersizedOffsets) {
        const rect = region(columns, rows, extraWidth, extraHeight);
        const context = `${rect.width}×${rect.height}px, ${columns} columns, ${rows} rows`;
        assert.equal(canSplitRegion(rect, columns, rows), false, context);
        assert.throws(
          () => splitRegion(rect, columns, rows),
          { message: 'stash_import.errors.region_invalid' },
          context
        );
      }
    }
  });
});
