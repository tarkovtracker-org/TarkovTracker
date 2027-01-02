import {
  detectGrid,
  recognizeRegion,
  type IconIndex,
  type LabelTemplate,
  type RgbImage,
} from '@tarkovtracker/rateye-ts';
import { logger } from '@/utils/logger';
import { loadLabels, loadSizes, readScanCatalog } from '@/utils/stashScan/catalogClient';
import { decodeScreenshot, validateRect } from '@/utils/stashScan/decodeImage';
import { applyLabel, wantsLabel } from '@/utils/stashScan/labelFallback';
import { excludedStashItemIds } from '@/utils/stashScan/stashCategories';
import {
  SCAN_LIMITS,
  scanError,
  type ScanCatalog,
  type ScanCell,
  type ScanCommand,
  type ScanRect,
  type ScanReply,
  type ScanShard,
} from '@/utils/stashScan/types';
const endpoint = globalThis as unknown as {
  onmessage: (event: MessageEvent<ScanCommand>) => void;
  postMessage: (value: ScanReply) => void;
};
let source: { image: RgbImage; sourceHash: string; preview: Blob } | undefined;
let catalog: ScanCatalog | undefined;
let backgroundColors: ReadonlyMap<string, string> = new Map();
const indexes = new Map<string, IconIndex>();
let labels: LabelTemplate[] | undefined;
function matchRegion(image: RgbImage, rect: ScanRect, index: IconIndex, key: number): ScanCell {
  validateRect(rect, image);
  const { candidates, ...matched } = recognizeRegion(image, rect, index, {
    backgroundColors,
    lockOverlay: true,
  });
  return {
    ...rect,
    ...matched,
    key,
    candidates: candidates.map(({ itemId, score, artScore, textScore }) => ({
      itemId,
      score,
      artScore,
      textScore,
    })),
  };
}
async function run(command: ScanCommand): Promise<void> {
  endpoint.postMessage({ type: 'progress', stage: 'decode', done: 0, total: 1 });
  const { image, sourceHash, preview } = await readSource(command);
  const rects = commandRects(command, image);
  if (rects.length > SCAN_LIMITS.cells) throw scanError('too_many_cells');
  endpoint.postMessage({ type: 'progress', stage: 'catalog', done: 0, total: 1 });
  if (!catalog) {
    catalog = await readScanCatalog();
    backgroundColors = new Map(
      catalog.items.flatMap((item) =>
        item.backgroundColor ? [[item.id, item.backgroundColor] as const] : []
      )
    );
  }
  const sizes = [...new Set(rects.map((rect) => `${rect.slotsWide}x${rect.slotsHigh}`))];
  const index = await loadSizes(catalog, sizes, indexes, excludedStashItemIds(catalog.items));
  const cells = await readLabels(image, matchRegions(image, rects, index), catalog);
  endpoint.postMessage({
    type: 'result',
    result: { width: image.width, height: image.height, sourceHash, cells, catalog, preview },
  });
}
async function readLabels(
  image: RgbImage,
  cells: ScanCell[],
  { items, labels: shard }: ScanCatalog
): Promise<ScanCell[]> {
  const byId = new Map(items.map((item) => [item.id, item]));
  const unresolved = new Set(cells.filter((cell) => wantsLabel(cell, byId)));
  if (!shard || !unresolved.size) return cells;
  const templates = await cachedLabels(shard, items);
  if (!templates) return cells;
  return cells.map((cell) => (unresolved.has(cell) ? applyLabel(image, cell, templates) : cell));
}
/** Labels only add suggestions: without them the matched cells still go to manual review. */
async function cachedLabels(shard: ScanShard, items: ScanCatalog['items']) {
  if (labels) return labels;
  endpoint.postMessage({ type: 'progress', stage: 'catalog', done: 0, total: 1 });
  try {
    labels = await loadLabels(shard, excludedStashItemIds(items));
  } catch (error) {
    logger.warn('[StashScan] Label reading unavailable:', error);
  }
  return labels;
}
async function readSource(command: ScanCommand) {
  if (command.op === 'scan') source = await decodeScreenshot(command.file);
  if (!source) throw scanError('image_invalid');
  return source;
}
function commandRects(command: ScanCommand, image: RgbImage): ScanRect[] {
  return command.op === 'rects' ? command.rects : (command.rects ?? detectGrid(image).cells);
}
function matchRegions(image: RgbImage, rects: ScanRect[], index: IconIndex): ScanCell[] {
  const cells: ScanCell[] = [];
  for (const [key, rect] of rects.entries()) {
    cells.push(matchRegion(image, rect, index, key));
    endpoint.postMessage({ type: 'progress', stage: 'match', done: key + 1, total: rects.length });
  }
  return cells;
}
endpoint.onmessage = ({ data }) => {
  void run(data).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : '';
    endpoint.postMessage({
      type: 'error',
      error: message.startsWith('stash_import.errors.')
        ? message
        : 'stash_import.errors.scan_failed',
    });
  });
};
