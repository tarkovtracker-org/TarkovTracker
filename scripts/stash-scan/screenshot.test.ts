// @vitest-environment node
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { addGridImage } from '@@/scripts/stash-scan/references';
import {
  cellFeatures,
  createIconIndex,
  detectGrid,
  matchCell,
  recognizeRegion,
  type IconIndex,
  type LabelTemplate,
  type RgbImage,
} from '@tarkovtracker/rateye-ts';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { decodeScanShard } from '@/utils/stashScan/indexCodec';
import { decodeLabelAsset } from '@/utils/stashScan/labelAsset';
import { applyLabel } from '@/utils/stashScan/labelFallback';
import { canOmit } from '@/utils/stashScan/omission';
import { blocksImport, reviewCell, reviewedTotals, selectItem } from '@/utils/stashScan/review';
import { excludedStashItemIds } from '@/utils/stashScan/stashCategories';
import { suggestedCandidates } from '@/utils/stashScan/suggestions';
import type { ScanCatalog, ScanCell, ScanRect, ScanItem } from '@/utils/stashScan/types';
const MEDS = '5d1b3a5d86f774252167ba22';
const FLASH = ['590c621186f774138d11ea29', '660bbc47c38b837877075e47'];
const directory = resolve('public/stash-scan');
let source: Buffer;
let index: IconIndex;
let items: Map<string, ScanItem>;
let labelTemplates: LabelTemplate[];
beforeAll(async () => {
  source = await readFile(resolve('public/img/demos/stash-1440p.png'));
  expect(createHash('sha256').update(source).digest('hex')).toBe(
    '0c14f5e0a9b95bad341443470c82e99d5c2be64d8b5be6f2a77d57f1fd6691d0'
  );
  const catalog = JSON.parse(
    await readFile(resolve(directory, 'catalog.json'), 'utf8')
  ) as ScanCatalog;
  items = new Map(catalog.items.map((item) => [item.id, item]));
  // Labels are optional in a catalog; a published asset still has to decode.
  labelTemplates = catalog.labels
    ? decodeLabelAsset(gunzipSync(await readFile(resolve(directory, catalog.labels.file))))
    : [];
  index = createIconIndex();
  for (const [size, shard] of Object.entries(catalog.shards)) {
    const decoded = decodeScanShard(gunzipSync(await readFile(resolve(directory, shard.file))));
    index.bySize.set(size, decoded.index.bySize.get(size)!);
    index.size += decoded.index.size;
  }
});
async function decode(bytes: Buffer): Promise<RgbImage> {
  const { data, info } = await sharp(bytes)
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}
function region(image: RgbImage, rect: ScanRect): ScanCell {
  return { ...rect, ...recognizeRegion(image, rect, index), key: 0 };
}
const medsRect: ScanRect = { x: 831, y: 116, width: 85, height: 85, slotsWide: 1, slotsHigh: 1 };
describe('user-supplied 1440p demo screenshot', () => {
  it('detects the real inventory and reads the five document counts', async () => {
    const image = await decode(source);
    expect([image.width, image.height]).toEqual([2560, 1440]);
    const grid = detectGrid(image);
    expect(grid.pitch).toBe(84);
    expect(grid.cells.length).toBeGreaterThanOrEqual(155);
    // Use the detected rectangles at the five known locations in this exact PNG.
    const documents = [
      { x: 747, y: 872, itemId: '6a317b9692cfdcddcb02a58e', quantity: 1 },
      { x: 831, y: 872, itemId: '6a3181f178450ec91c0ea1aa', quantity: 2 },
      { x: 1167, y: 872, itemId: '6a31824878450ec91c0ea1ae', quantity: 4 },
      { x: 1503, y: 872, itemId: '6a3182dc6cd8de21cf0a3a7d', quantity: 1 },
      { x: 1587, y: 872, itemId: '6a31830dde69ceafd805afa0', quantity: 2 },
    ] as const;
    for (const { x, y, itemId, quantity } of documents) {
      const rect = grid.cells.find((cell) => cell.x === x && cell.y === y);
      expect(rect, `expected a detected document cell at (${x}, ${y})`).toBeDefined();
      expect(reviewCell(region(image, rect!), items)).toMatchObject({
        itemId,
        quantity,
        reviewed: true,
      });
    }
  });
  it('matches meds on both current framing and a cleanly rendered label', async () => {
    const row = reviewCell(region(await decode(source), medsRect), items);
    expect(row).toMatchObject({ itemId: MEDS, quantity: 1, raidStatus: 'fir', reviewed: true });
    expect(row.cell.candidates[0]!.artScore).toBeGreaterThan(0.97);
    expect(row.cell.candidates[0]!.textScore).toBeGreaterThan(0.85);
  });
  it('keeps misidentified meds blocking when only the old reference is available', async () => {
    const image = await decode(source);
    const templates = index.bySize.get('1x1')!;
    const others = templates.filter((template) => template.itemId !== MEDS);
    const legacy = {
      size: others.length,
      bySize: new Map([['1x1', others]]),
    };
    await addGridImage(
      legacy,
      items.get(MEDS)!,
      await readFile(new URL('./references/pile-of-meds-legacy-grid.webp', import.meta.url))
    );
    const match = matchCell(cellFeatures(image, 831, 116, 85, 85, 1, 1), legacy);
    const row = reviewCell(
      {
        ...medsRect,
        key: 0,
        empty: false,
        margin: match.margin,
        candidates: match.matches,
        fir: true,
        stack: 1,
      },
      items
    );
    expect(row.itemId).not.toBe(MEDS);
    const tracked = new Set([MEDS]);
    expect(blocksImport(row)).toBe(true);
    expect(() => reviewedTotals([row], tracked)).toThrow('review_required');
    selectItem(row, items.get(MEDS)!);
    expect(reviewedTotals([row], tracked)).toEqual([
      { itemId: MEDS, fir: 1, nonFir: 0, unknown: 0 },
    ]);
  });
  it('does not ask the user to distinguish the identical untracked gear crates', async () => {
    const image = await decode(source);
    const ids = ['6a3567f687d90a0deb066c1b', '6a4fa628b4831242f306e8cd'];
    const crateCells = detectGrid(image)
      .cells.filter((rect) => rect.slotsWide === 4 && rect.slotsHigh === 2)
      .map((rect) => region(image, rect))
      .filter((c) => ids.includes(c.candidates[0]?.itemId ?? ''));
    expect(crateCells.length).toBeGreaterThan(0);
    for (const c of crateCells) {
      expect(
        c.candidates.some(
          (candidate) =>
            ids.includes(candidate.itemId) && candidate.itemId !== c.candidates[0]?.itemId
        )
      ).toBe(true);
      expect(reviewCell(c, items, new Set()).reviewed).toBe(true);
      expect(reviewCell(c, items, new Set(ids)).reviewed).toBe(false);
    }
  });
  it('excludes promo container templates without changing demo identities', async () => {
    const image = await decode(source);
    const excluded = excludedStashItemIds([...items.values()]);
    expect(excluded.size).toBeGreaterThan(200);
    // Promo containers are all 2x2, so every other size keeps the identical template list and
    // cannot change. Only the detected 2x2 cells need recognizing, against both lists.
    const sizes = new Set(
      [...excluded].map((id) => `${items.get(id)!.width}x${items.get(id)!.height}`)
    );
    expect([...sizes]).toEqual(['2x2']);
    const templates = index.bySize.get('2x2')!;
    const kept = templates.filter((template) => !excluded.has(template.itemId));
    expect(kept.length).toBeGreaterThan(0);
    const filtered = { size: kept.length, bySize: new Map([['2x2', kept]]) };
    const rects = detectGrid(image).cells.filter((c) => c.slotsWide === 2 && c.slotsHigh === 2);
    expect(rects.length).toBeGreaterThan(0);
    let removedCandidates = 0;
    for (const rect of rects) {
      const before = region(image, rect);
      const after = { ...rect, ...recognizeRegion(image, rect, filtered), key: 0 };
      const a = reviewCell(before, items);
      const b = reviewCell(after, items);
      expect([b.itemId, b.quantity, b.reviewed, b.excluded]).toEqual([
        a.itemId,
        a.quantity,
        a.reviewed,
        a.excluded,
      ]);
      removedCandidates += before.candidates.filter((candidate) =>
        excluded.has(candidate.itemId)
      ).length;
      expect(after.candidates.every((candidate) => !excluded.has(candidate.itemId))).toBe(true);
    }
    expect(removedCandidates).toBeGreaterThan(0);
  });
  it('offers only plausible alternatives without confirming more or losing real ties', async () => {
    const image = await decode(source);
    const scan = (rect: ScanRect) => ({
      ...rect,
      ...recognizeRegion(image, rect, index, { lockOverlay: true }),
      key: 0,
    });
    const offered = (rect: ScanRect) =>
      suggestedCandidates(scan(rect), items).map(({ itemId }) => items.get(itemId)!.shortName);
    for (const x of [579, 663, 915, 999]) {
      const rect = { ...medsRect, x, y: 956 };
      // The tan beanie clears the score window but is worse than the tape on both signals.
      expect(scan(rect).candidates.map(({ itemId }) => items.get(itemId)!.shortName)).toContain(
        'Fleece'
      );
      expect(offered(rect)).toEqual(['MTape']);
      expect(reviewCell(scan(rect), items).reviewed).toBe(false);
    }
    const drives = suggestedCandidates(scan({ ...medsRect, x: 1419, y: 704 }), items);
    for (const itemId of FLASH) expect(drives.map((c) => c.itemId)).toContain(itemId);
    // Weapon variants that share a printed name stay on offer together.
    for (const [y, name] of [
      [693, 'AK-74N'],
      [861, 'Type 20'],
    ] as const) {
      const rect = { x: 2107, y, width: 421, height: 85 };
      const weapon = applyLabel(
        image,
        scan({ ...rect, slotsWide: 5, slotsHigh: 1 }),
        labelTemplates
      );
      const names = suggestedCandidates(weapon, items).map(({ itemId }) =>
        items.get(itemId)!.shortName.replace(/ Default$/, '')
      );
      expect(names).toEqual([name, name]);
    }
  });
  it('ranks both blue flash drives ahead of yellow variants without confirming identity', async () => {
    const image = await decode(source);
    const backgroundColors = new Map(
      [...items.values()].flatMap((item) =>
        item.backgroundColor ? [[item.id, item.backgroundColor] as const] : []
      )
    );
    for (const [x, y] of [
      [1419, 704],
      [1503, 704],
      [1587, 704],
      [495, 788],
    ]) {
      const rect = { ...medsRect, x: x!, y: y! };
      const cell = {
        ...rect,
        ...recognizeRegion(image, rect, index, { backgroundColors }),
        key: 0,
      };
      expect(cell.backgroundColor).toBe('blue');
      expect(cell.backgroundReranked).toBe(true);
      expect(new Set(cell.candidates.slice(0, 2).map((c) => c.itemId))).toEqual(new Set(FLASH));
      expect(reviewCell(cell, items, new Set()).reviewed).toBe(false);
    }
  });
  it('reads the two padlocked items only with the lock correction, and never omits them', async () => {
    const image = await decode(source);
    for (const [x, slotsWide, itemId] of [
      [1419, 2, '57347ca924597744596b4e71'],
      [1587, 1, '5c0530ee86f774697952d952'],
    ] as const) {
      const rect = { ...medsRect, x, y: 1208, width: slotsWide * 84 + 1, slotsWide };
      expect(reviewCell(region(image, rect), items).reviewed).toBe(false);
      const locked = {
        ...rect,
        ...recognizeRegion(image, rect, index, { lockOverlay: true }),
        key: 0,
      };
      expect(locked.lockOverlay).toBe(true);
      const row = reviewCell(locked, items);
      expect(row).toMatchObject({ itemId, reviewed: true });
      // Even if the row were unresolved, no label reading exists to omit it with.
      const read = applyLabel(image, locked, labelTemplates);
      expect(read.labelOnly).toBeUndefined();
      expect(canOmit({ ...row, cell: read, reviewed: false }, items, new Set())).toBe(false);
    }
  });
  it('keeps all four identical flash-drive variants uncertain', async () => {
    const image = await decode(source);
    for (const [x, y] of [
      [1419, 704],
      [1503, 704],
      [1587, 704],
      [495, 788],
    ]) {
      const row = reviewCell(region(image, { ...medsRect, x: x!, y: y! }), items);
      expect(row.reviewed).toBe(false);
      for (const itemId of FLASH)
        expect(row.cell.candidates.map((candidate) => candidate.itemId)).toContain(itemId);
      expect(blocksImport(row)).toBe(true);
    }
  });
  it.each(['1080p', 'jpeg90', 'jpeg70'] as const)(
    'recognizes meds in a %s copy without changing the source fixture',
    async (variant) => {
      const transform = sharp(source);
      const bytes =
        variant === '1080p'
          ? await transform.resize(1920).png().toBuffer()
          : await transform.jpeg({ quality: variant === 'jpeg90' ? 90 : 70 }).toBuffer();
      const image = await decode(bytes);
      const factor = image.width / 2560;
      const grid = detectGrid(image);
      const rect = grid.cells.find(
        (cell) =>
          Math.abs(cell.x - medsRect.x * factor) < 2 && Math.abs(cell.y - medsRect.y * factor) < 2
      );
      expect(rect).toBeDefined();
      const row = reviewCell(region(image, rect!), items);
      expect(row.itemId).toBe(MEDS);
      expect(row.quantity).toBe(1);
    }
  );
});
