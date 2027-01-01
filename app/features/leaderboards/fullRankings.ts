import type {
  FullRankingsManifest,
  LeaderboardRanking,
  LeaderboardSortOrder,
} from '@/features/leaderboards/types';
import type { GameMode } from '@/utils/constants';
/**
 * Reads the packs `services/leaderboard/full_rankings.py` publishes. A pack is
 * gzip blocks of ranked rows followed by a gzip index of `[...sortKey, offset]`
 * entries, one per block, so any rank or player needs only small range requests.
 */
type SortKey = (number | string)[];
type IndexEntry = { key: SortKey; offset: number };
/** `[id, name, value, raids, updated seconds]`, always in descending board order. */
type BoardRow = [number, string, number, number, number];
/** `[id, name, ...value per manifest column]`; null where the player is not ranked. */
type PlayerRow = [number, string, ...(number | null)[]];
export type PackFetcher = (url: string, range: string, signal: AbortSignal) => Promise<ArrayBuffer>;
export interface FullSearchResult {
  rows: LeaderboardRanking[];
  /** Names that matched but hold no rank on the selected board. */
  unranked: string[];
  /** True when more players match than the search returns. */
  truncated: boolean;
}
export const FULL_SEARCH_LIMIT = 20;
const MAX_RANGE_BYTES = 4 * 1024 * 1024;
const MAX_DECOMPRESSED_BYTES = 16 * 1024 * 1024;
const MAX_CACHED_RANGES = 64;
async function readBounded(
  stream: ReadableStream<Uint8Array>,
  limit: number
): Promise<ArrayBuffer> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error('Leaderboard pack range exceeds its size limit');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result.buffer;
}
/** Reject a server ignoring Range before downloading its entire pack. */
export async function fetchPackRange(
  url: string,
  range: string,
  signal: AbortSignal
): Promise<ArrayBuffer> {
  const request = /^bytes=(\d+)-(\d*)$/.exec(range);
  if (!request) throw new Error('Invalid leaderboard pack range');
  const start = Number(request[1]);
  const end = request[2] ? Number(request[2]) : undefined;
  if (!Number.isSafeInteger(start) || (end !== undefined && !Number.isSafeInteger(end))) {
    throw new Error('Invalid leaderboard pack range');
  }
  const expected = end === undefined ? undefined : end - start + 1;
  if (expected !== undefined && (expected < 1 || expected > MAX_RANGE_BYTES)) {
    throw new Error('Invalid leaderboard pack range size');
  }
  const response = await fetch(url, { headers: { Range: range }, signal });
  if (response.status !== 206 || !response.body) {
    await response.body?.cancel();
    throw new Error('Leaderboard server did not return a partial response');
  }
  const contentLength = response.headers.get('Content-Length');
  if (contentLength && Number(contentLength) > MAX_RANGE_BYTES) {
    await response.body.cancel();
    throw new Error('Leaderboard pack range exceeds its size limit');
  }
  const payload = await readBounded(response.body, expected ?? MAX_RANGE_BYTES);
  if (expected !== undefined && payload.byteLength !== expected) {
    throw new Error('Leaderboard pack range is truncated');
  }
  return payload;
}
async function gunzipJson<T>(payload: ArrayBuffer): Promise<T> {
  const stream = new Blob([payload]).stream().pipeThrough(new DecompressionStream('gzip'));
  const decoded = await readBounded(stream, MAX_DECOMPRESSED_BYTES);
  return JSON.parse(new TextDecoder().decode(decoded)) as T;
}
/** Matches the publisher's ordering, which compares names by code point. */
function compareText(left: string, right: string): number {
  const a = Array.from(left);
  const b = Array.from(right);
  const index = a.findIndex((char, position) => char !== b[position]);
  if (index === -1) return a.length - b.length;
  return a[index]!.codePointAt(0)! - (b[index]?.codePointAt(0) ?? -1);
}
const byId = (id: number) => (key: SortKey) => (key[0] as number) - id;
const byName = (name: string) => (key: SortKey) => compareText(key[0] as string, name);
/** Board rows run from the highest value down, with ties ordered by player ID. */
const byRank = (value: number, id: number) => (key: SortKey) =>
  value - (key[0] as number) || (key[1] as number) - id;
/** The last block whose first key passes, or the first block when none does. */
function findBlock(index: IndexEntry[], startsBefore: (key: SortKey) => boolean): number {
  let low = 0;
  let high = index.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (startsBefore(index[middle]!.key)) low = middle + 1;
    else high = middle;
  }
  return Math.max(0, low - 1);
}
export function createFullRankings(
  baseUrl: string,
  version: string,
  manifest: FullRankingsManifest,
  fetchRange: PackFetcher
) {
  const cache = new Map<string, unknown>();
  /** Shared only within one signal, so an aborted load never fails its successor. */
  const pending = new WeakMap<AbortSignal, Map<string, Promise<unknown>>>();
  const rowCount = (key: string): number => manifest.files[key]?.[0] ?? 0;
  async function read<T>(key: string, range: string, signal: AbortSignal): Promise<T> {
    const cacheKey = `${key}:${range}`;
    if (cache.has(cacheKey)) {
      const value = cache.get(cacheKey) as T;
      cache.delete(cacheKey);
      cache.set(cacheKey, value);
      return value;
    }
    const requests = pending.get(signal) ?? new Map<string, Promise<unknown>>();
    pending.set(signal, requests);
    const request =
      requests.get(cacheKey) ??
      download(key, range, signal).finally(() => requests.delete(cacheKey));
    requests.set(cacheKey, request);
    const value = (await request) as T;
    cache.set(cacheKey, value);
    if (cache.size > MAX_CACHED_RANGES) cache.delete(cache.keys().next().value!);
    return value;
  }
  async function download(key: string, range: string, signal: AbortSignal): Promise<unknown> {
    const url = `${baseUrl}/full/${version}/${key}.bin`;
    return gunzipJson(await fetchRange(url, range, signal));
  }
  async function readIndex(key: string, signal: AbortSignal): Promise<IndexEntry[]> {
    const file = manifest.files[key];
    if (!file) return [];
    const entries = await read<SortKey[]>(key, `bytes=${file[1]}-`, signal);
    return entries.map((entry) => ({ key: entry.slice(0, -1), offset: entry.at(-1) as number }));
  }
  function readBlock<T>(key: string, index: IndexEntry[], block: number, signal: AbortSignal) {
    const start = index[block]!.offset;
    const end = index[block + 1]?.offset ?? manifest.files[key]![1];
    return read<T[]>(key, `bytes=${start}-${end - 1}`, signal);
  }
  function toRanking(
    row: BoardRow,
    position: number,
    total: number,
    order: LeaderboardSortOrder
  ): LeaderboardRanking {
    const [id, name, value, raids, updated] = row;
    const rank = order === 'asc' ? total - position : position + 1;
    return { id, name, value, raids, updated: updated * 1000, rank };
  }
  /** Ascending boards are the exact reverse of descending ones, so one pack serves both. */
  async function page(
    key: string,
    order: LeaderboardSortOrder,
    from: number,
    size: number,
    signal: AbortSignal
  ): Promise<LeaderboardRanking[]> {
    const total = rowCount(key);
    const end = Math.min(from + size, total);
    const [start, stop] = order === 'asc' ? [total - end, total - from] : [from, end];
    const first = Math.floor(start / manifest.block);
    const last = Math.floor((stop - 1) / manifest.block);
    const index = await readIndex(key, signal);
    const blocks = await Promise.all(
      Array.from({ length: last - first + 1 }, (_, offset) =>
        readBlock<BoardRow>(key, index, first + offset, signal)
      )
    );
    const offset = first * manifest.block;
    const rows = blocks
      .flat()
      .slice(start - offset, stop - offset)
      .map((row, position) => toRanking(row, start + position, total, order));
    return order === 'asc' ? rows.reverse() : rows;
  }
  async function findById(mode: GameMode, id: number, signal: AbortSignal): Promise<PlayerRow[]> {
    const key = `players/${mode}/id`;
    if (rowCount(key) === 0) return [];
    const index = await readIndex(key, signal);
    const compare = byId(id);
    const block = findBlock(index, (entry) => compare(entry) <= 0);
    const rows = await readBlock<PlayerRow>(key, index, block, signal);
    return rows.filter((row) => row[0] === id);
  }
  async function findByName(mode: GameMode, term: string, signal: AbortSignal) {
    const key = `players/${mode}/name`;
    const matches: PlayerRow[] = [];
    if (rowCount(key) === 0) return matches;
    const index = await readIndex(key, signal);
    const compare = byName(term);
    const first = findBlock(index, (entry) => compare(entry) < 0);
    for (let block = first; block < index.length; block += 1) {
      const rows = await readBlock<PlayerRow>(key, index, block, signal);
      matches.push(...rows.filter((row) => row[1].toLowerCase().startsWith(term)));
      const next = index[block + 1]?.key[0] as string | undefined;
      if (matches.length > FULL_SEARCH_LIMIT || !next?.startsWith(term)) break;
    }
    return matches;
  }
  async function locate(
    key: string,
    id: number,
    value: number | null,
    order: LeaderboardSortOrder,
    signal: AbortSignal
  ): Promise<LeaderboardRanking | undefined> {
    const total = rowCount(key);
    if (value === null || total === 0) return undefined;
    const index = await readIndex(key, signal);
    const compare = byRank(value, id);
    const block = findBlock(index, (entry) => compare(entry) <= 0);
    const rows = await readBlock<BoardRow>(key, index, block, signal);
    const position = rows.findIndex((row) => row[0] === id);
    if (position === -1) return undefined;
    return toRanking(rows[position]!, block * manifest.block + position, total, order);
  }
  /** Finds players by exact ID or by the start of their name, then reads each rank. */
  async function search(
    board: { key: string; mode: GameMode; column: string; order: LeaderboardSortOrder },
    term: string,
    signal: AbortSignal
  ): Promise<FullSearchResult> {
    const isId = /^\d+$/.test(term) && Number.isSafeInteger(Number(term));
    const [exact, named] = await Promise.all([
      isId ? findById(board.mode, Number(term), signal) : [],
      findByName(board.mode, term, signal),
    ]);
    const players = [...new Map([...exact, ...named].map((row) => [row[0], row])).values()];
    const selected = players.slice(0, FULL_SEARCH_LIMIT);
    const column = manifest.columns.indexOf(board.column) + 2;
    const located = await Promise.all(
      selected.map((row) =>
        locate(board.key, row[0], row[column] as number | null, board.order, signal)
      )
    );
    return {
      rows: located.filter((row) => row !== undefined),
      unranked: selected.filter((_, position) => !located[position]).map((row) => row[1]),
      truncated: players.length > FULL_SEARCH_LIMIT,
    };
  }
  return { page, rowCount, search };
}
/** Adds deep matches to the rows already loaded from the top pages. */
export function mergeRankings(
  top: LeaderboardRanking[],
  found: LeaderboardRanking[]
): LeaderboardRanking[] {
  const known = new Set(top.map((row) => row.id));
  return [...top, ...found.filter((row) => !known.has(row.id))].sort((a, b) => a.rank - b.rank);
}
