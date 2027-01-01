import { GAME_MODE_VALUES, type GameMode } from '@/utils/constants';
export type LeaderboardSortOrder = 'asc' | 'desc';
/** Drives the table, which renders its own loading, empty and failure rows. */
export type LeaderboardTableState = 'ready' | 'loading' | 'empty' | 'error';
/** Describes the packs that hold every ranked profile; absent from older snapshots. */
export interface FullRankingsManifest {
  /** Rows per block in every pack. */
  block: number;
  /** `side/metric` names for the values stored with each player. */
  columns: string[];
  /** Row count and index byte offset per pack. */
  files: Record<string, [rows: number, indexOffset: number]>;
}
export interface LeaderboardManifest {
  schema: number;
  version: string;
  published: number;
  totals: Record<GameMode, { ingested: number; indexed: number }>;
  pages: Record<string, number>;
  full?: FullRankingsManifest;
  maxProfileAgeDays?: 365;
}
export interface LeaderboardRanking {
  id: number;
  name: string;
  rank: number;
  /** Raid count for the selected scope; shipped with every published row. */
  raids?: number;
  updated: number;
  value: number;
}
// JSON pages cover the first 1,000 entries; packs hold the ranks below them.
const MAX_BOARD_PAGES = 10;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const isModeTotal = (value: unknown): boolean =>
  isRecord(value) && isCount(value.indexed) && isCount(value.ingested);
const hasTotals = (value: unknown): boolean =>
  isRecord(value) && GAME_MODE_VALUES.every((mode) => isModeTotal(value[mode]));
const hasPages = (value: unknown): boolean =>
  isRecord(value) &&
  Object.values(value).every((count) => isCount(count) && count <= MAX_BOARD_PAGES);
/** A pack with rows always has a block before its index. */
const hasIndex = ([rows, indexOffset]: number[]): boolean => rows === 0 || indexOffset! > 0;
const isPackEntry = (value: unknown): boolean =>
  Array.isArray(value) && value.length === 2 && value.every(isCount) && hasIndex(value);
const isColumnList = (value: unknown): boolean =>
  Array.isArray(value) && value.every((column) => typeof column === 'string');
const isFullRankings = (value: unknown): boolean =>
  isRecord(value) &&
  isCount(value.block) &&
  value.block > 0 &&
  isColumnList(value.columns) &&
  isRecord(value.files) &&
  Object.values(value.files).every(isPackEntry);
const hasValidFull = ({ full }: Record<string, unknown>): boolean =>
  full === undefined || isFullRankings(full);
const hasValidHeader = ({ schema, version, maxProfileAgeDays }: Record<string, unknown>): boolean =>
  schema === 1 &&
  typeof version === 'string' &&
  /^[a-f0-9]{24}$/.test(version) &&
  (maxProfileAgeDays === undefined || maxProfileAgeDays === 365);
const isTimestamp = (value: unknown): boolean => isCount(value) && value <= 8_640_000_000_000_000;
const hasValidBody = ({ published, totals, pages }: Record<string, unknown>): boolean =>
  isTimestamp(published) && hasTotals(totals) && hasPages(pages);
const isLeaderboardManifest = (data: unknown): data is LeaderboardManifest =>
  isRecord(data) && hasValidHeader(data) && hasValidBody(data) && hasValidFull(data);
export function readLeaderboardManifest(data: unknown): LeaderboardManifest {
  if (isLeaderboardManifest(data)) return data;
  throw new Error('Invalid leaderboard manifest');
}
