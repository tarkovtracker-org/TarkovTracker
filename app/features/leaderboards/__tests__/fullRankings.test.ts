import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createFullRankings,
  fetchPackRange,
  FULL_SEARCH_LIMIT,
} from '@/features/leaderboards/fullRankings';
import type { FullRankingsManifest } from '@/features/leaderboards/types';
type Row = (number | string | null)[];
const BLOCK = 2;
const signal = new AbortController().signal;
/** Mirrors the pack layout written by services/leaderboard/full_rankings.py. */
function createPack(rows: Row[], keyOf: (row: Row) => Row) {
  const parts: Buffer[] = [];
  const index: Row[] = [];
  let offset = 0;
  for (let start = 0; start < rows.length; start += BLOCK) {
    const block = gzipSync(JSON.stringify(rows.slice(start, start + BLOCK)));
    index.push([...keyOf(rows[start]!), offset]);
    parts.push(block);
    offset += block.length;
  }
  const file = Buffer.concat([...parts, gzipSync(JSON.stringify(index))]);
  return { file, entry: [rows.length, offset] as [number, number] };
}
const board: Row[] = [
  [7, 'Alpha', 50, 90, 1],
  [3, 'beta', 20, 80, 1],
  [5, 'Bob', 20, 80, 1],
  [9, 'Bobby', 20, 80, 1],
  [1, 'Zed', 4, 60, 2],
];
const players: Row[] = [
  [1, 'Zed', 4],
  [2, 'Bobcat', null],
  [3, 'beta', 20],
  [5, 'Bob', 20],
  [7, 'Alpha', 50],
  [9, 'Bobby', 20],
];
function setup(extraPlayers: Row[] = []) {
  const allPlayers = [...players, ...extraPlayers];
  const nameKey = (row: Row): Row => [String(row[1]).toLowerCase(), row[0]!];
  const byName = [...allPlayers].sort((a, b) => (nameKey(a)[0]! < nameKey(b)[0]! ? -1 : 1));
  const packs = {
    'pvp/pmc/kills': createPack(board, (row) => [row[2]!, row[0]!]),
    'players/pvp/id': createPack(allPlayers, (row) => [row[0]!]),
    'players/pvp/name': createPack(byName, nameKey),
  };
  const manifest: FullRankingsManifest = {
    block: BLOCK,
    columns: ['pmc/kills'],
    files: Object.fromEntries(Object.entries(packs).map(([key, pack]) => [key, pack.entry])),
  };
  const fetchRange = vi.fn(async (url: string, range: string) => {
    const key = url.replace('https://feed.example/full/v1/', '').replace('.bin', '');
    const { file } = packs[key as keyof typeof packs];
    const [, start, end] = /^bytes=(\d+)-(\d*)$/.exec(range)!;
    const slice = file.subarray(Number(start), end ? Number(end) + 1 : undefined);
    return Uint8Array.from(slice).buffer;
  });
  const full = createFullRankings('https://feed.example', 'v1', manifest, fetchRange);
  const search = (term: string, order: 'asc' | 'desc' = 'desc') =>
    full.search({ key: 'pvp/pmc/kills', mode: 'pvp', column: 'pmc/kills', order }, term, signal);
  return { full, fetchRange, search };
}
const ranks = (rows: { id: number; rank: number }[]) => rows.map(({ id, rank }) => [id, rank]);
describe('full rankings', () => {
  it('reads a page that spans blocks and keeps the published fields', async () => {
    const { full } = setup();
    const rows = await full.page('pvp/pmc/kills', 'desc', 1, 3, signal);
    expect(ranks(rows)).toEqual([
      [3, 2],
      [5, 3],
      [9, 4],
    ]);
    expect(rows[0]).toEqual({ id: 3, name: 'beta', value: 20, raids: 80, updated: 1000, rank: 2 });
  });
  it('serves ascending pages by reversing the same pack', async () => {
    const { full } = setup();
    expect(ranks(await full.page('pvp/pmc/kills', 'asc', 0, 4, signal))).toEqual([
      [1, 1],
      [9, 2],
      [5, 3],
      [3, 4],
    ]);
    expect(ranks(await full.page('pvp/pmc/kills', 'asc', 4, 2, signal))).toEqual([[7, 5]]);
  });
  it('finds every tied player at their own rank', async () => {
    const { search } = setup();
    for (const [id, rank] of [
      [7, 1],
      [3, 2],
      [5, 3],
      [9, 4],
      [1, 5],
    ]) {
      expect(ranks((await search(String(id))).rows)).toEqual([[id, rank]]);
    }
    expect(ranks((await search('1', 'asc')).rows)).toEqual([[1, 1]]);
  });
  it('matches the start of a name in any case and reports unranked players', async () => {
    const { search, fetchRange } = setup();
    const found = await search('bob');
    const requests = fetchRange.mock.calls.map((call) => call.join());
    expect(new Set(requests).size).toBe(requests.length);
    expect(ranks(found.rows)).toEqual([
      [5, 3],
      [9, 4],
    ]);
    expect(found.unranked).toEqual(['Bobcat']);
    expect(found.truncated).toBe(false);
    expect(await search('nobody')).toEqual({ rows: [], unranked: [], truncated: false });
    expect(await search('404')).toEqual({ rows: [], unranked: [], truncated: false });
  });
  it('finds the largest ID the publisher accepts', async () => {
    const { search } = setup([[Number.MAX_SAFE_INTEGER, 'Last', null]]);
    expect((await search(String(Number.MAX_SAFE_INTEGER))).unranked).toEqual(['Last']);
  });
  it('bounds a broad search and reuses fetched blocks', async () => {
    const crowd = Array.from({ length: 60 }, (_, index): Row => [100 + index, `Max${index}`, null]);
    const { search, fetchRange } = setup(crowd);
    const found = await search('max');
    expect(found.truncated).toBe(true);
    expect(found.unranked).toHaveLength(FULL_SEARCH_LIMIT);
    const calls = fetchRange.mock.calls.length;
    expect(calls).toBeLessThan(15);
    await search('max');
    expect(fetchRange).toHaveBeenCalledTimes(calls);
  });
});
describe('pack range transport', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('rejects full responses without reading the entire pack', async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ cancel });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body, { status: 200 }))
    );
    await expect(
      fetchPackRange('https://feed.example/pack.bin', 'bytes=0-3', signal)
    ).rejects.toThrow('partial response');
    expect(cancel).toHaveBeenCalledOnce();
  });
  it('accepts bounded partial responses and rejects truncated ranges', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(new Uint8Array([1, 2]), { status: 206 }))
    );
    expect(await fetchPackRange('https://feed.example/pack.bin', 'bytes=0-1', signal)).toEqual(
      new Uint8Array([1, 2]).buffer
    );
    await expect(
      fetchPackRange('https://feed.example/pack.bin', 'bytes=0-2', signal)
    ).rejects.toThrow('truncated');
  });
  it('rejects unsafe byte offsets before fetching', async () => {
    const fetch = vi.fn(async () => new Response(new Uint8Array([1]), { status: 206 }));
    vi.stubGlobal('fetch', fetch);
    const offset = '9'.repeat(310);
    await expect(
      fetchPackRange('https://feed.example/pack.bin', `bytes=${offset}-${offset}`, signal)
    ).rejects.toThrow('Invalid leaderboard pack range');
    expect(fetch).not.toHaveBeenCalled();
  });
  it('bounds an index response even if no content length is provided', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(4 * 1024 * 1024 + 1));
        controller.close();
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body, { status: 206 }))
    );
    await expect(
      fetchPackRange('https://feed.example/pack.bin', 'bytes=9000-', signal)
    ).rejects.toThrow('size limit');
  });
});
