import { GAME_MODE_VALUES, type GameMode } from '@/utils/constants';
export type LeaderboardSortOrder = 'asc' | 'desc';
/** Drives the table, which renders its own loading, empty and failure rows. */
export type LeaderboardTableState = 'ready' | 'loading' | 'empty' | 'error';
export interface LeaderboardManifest {
  schema: number;
  version: string;
  published: number;
  totals: Record<GameMode, { ingested: number; indexed: number }>;
  pages: Record<string, number>;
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
// The publisher caps each board at 1,000 entries across 100-entry pages.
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
const hasValidHeader = ({ schema, version }: Record<string, unknown>): boolean =>
  schema === 1 && typeof version === 'string' && /^[a-f0-9]{24}$/.test(version);
const isTimestamp = (value: unknown): boolean => isCount(value) && value <= 8_640_000_000_000_000;
const hasValidBody = ({ published, totals, pages }: Record<string, unknown>): boolean =>
  isTimestamp(published) && hasTotals(totals) && hasPages(pages);
const isLeaderboardManifest = (data: unknown): data is LeaderboardManifest =>
  isRecord(data) && hasValidHeader(data) && hasValidBody(data);
export function readLeaderboardManifest(data: unknown): LeaderboardManifest {
  if (isLeaderboardManifest(data)) return data;
  throw new Error('Invalid leaderboard manifest');
}
