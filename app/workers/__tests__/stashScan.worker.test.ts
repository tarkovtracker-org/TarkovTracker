// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScanReply } from '@/utils/stashScan/types';
const mocks = vi.hoisted(() => ({ loadLabels: vi.fn() }));
vi.mock('@tarkovtracker/rateye-ts', () => ({
  detectGrid: vi.fn(),
  matchLabel: vi.fn(() => []),
  recognizeRegion: () => ({
    empty: false,
    candidates: [{ itemId: 'item', score: 0.6, artScore: 0.6, textScore: 0.6 }],
    margin: 0,
    fir: false,
    stack: 1,
  }),
}));
vi.mock('@/utils/stashScan/catalogClient', () => ({
  loadLabels: mocks.loadLabels,
  loadSizes: vi.fn(),
  readScanCatalog: async () => ({ items: [], labels: { file: 'labels' } }),
}));
vi.mock('@/utils/stashScan/decodeImage', () => ({
  decodeScreenshot: async () => ({ image: { width: 90, height: 90 }, sourceHash: 'hash' }),
  validateRect: vi.fn(),
}));
vi.mock('@/utils/logger', () => ({ logger: { warn: vi.fn() } }));
const replies: ScanReply[] = [];
const endpoint = globalThis as unknown as {
  onmessage: (event: { data: unknown }) => void;
  postMessage: (reply: ScanReply) => void;
};
const rect = { x: 0, y: 0, width: 85, height: 85, slotsWide: 1, slotsHigh: 1 };
async function scan() {
  replies.length = 0;
  endpoint.onmessage({ data: { op: 'scan', file: {}, rects: [rect] } });
  await vi.waitFor(() => expect(replies.at(-1)?.type).not.toBe('progress'));
  return replies.at(-1)!;
}
describe('stash scan worker', () => {
  beforeEach(async () => {
    endpoint.postMessage = (reply) => replies.push(reply);
    await import('@/workers/stashScan.worker');
  });
  it('keeps matched cells for review when labels cannot load, and retries later', async () => {
    mocks.loadLabels.mockRejectedValueOnce(new Error('stash_import.errors.catalog_invalid'));
    const failed = await scan();
    expect(failed.type === 'result' && failed.result.cells).toMatchObject([
      { candidates: [{ itemId: 'item' }] },
    ]);
    // Label loading is announced, so the dialog does not sit at "matching" complete.
    expect(replies.at(-2)).toMatchObject({ type: 'progress', stage: 'catalog' });
    mocks.loadLabels.mockResolvedValueOnce([]);
    expect((await scan()).type).toBe('result');
    expect(mocks.loadLabels).toHaveBeenCalledTimes(2);
  });
});
