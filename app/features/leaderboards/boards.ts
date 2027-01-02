import { GAME_MODES, type GameMode } from '@/utils/constants';
import type { LeaderboardSortOrder } from '@/features/leaderboards/types';
/**
 * The publisher writes one board per `mode/side/metric` combination, with the
 * ranked pages at `1.json`..`10.json` and the ascending variant under `/asc`.
 * Empty boards can appear in the manifest with zero pages.
 */
export const LEADERBOARD_SIDES = ['pmc', 'scav', 'total'] as const;
export type LeaderboardSide = (typeof LEADERBOARD_SIDES)[number];
/** Ratio boards divide counters, so they lead the selector. */
const RATIO_METRICS = ['kd', 'pmc_kd'] as const;
const SHARED_METRICS = [
  'raids',
  'kills',
  'pmc_kills',
  'deaths',
  'extracts',
  'survival',
  'streak',
] as const;
/** Only PMC profiles publish these counters. */
const PMC_METRICS = ['xp', 'play_time'] as const;
const LEADERBOARD_METRICS = [...RATIO_METRICS, ...SHARED_METRICS, ...PMC_METRICS] as const;
export type LeaderboardMetric = (typeof LEADERBOARD_METRICS)[number];
export type BoardLookup = (key: string) => boolean;
const LEADERBOARD_FRESHNESS = ['30d', '3mo', '6mo', '1y', 'all'] as const;
export type LeaderboardFreshness = (typeof LEADERBOARD_FRESHNESS)[number];
export const DEFAULT_FRESHNESS: LeaderboardFreshness = '30d';
export const isLeaderboardFreshness = (value: unknown): value is LeaderboardFreshness =>
  typeof value === 'string' && LEADERBOARD_FRESHNESS.includes(value as LeaderboardFreshness);
export const freshnessPrefix = (freshness: LeaderboardFreshness, pastYearOnly = false): string =>
  freshness === 'all' || (pastYearOnly && freshness === '1y') ? '' : `fresh/${freshness}/`;
export function publishedFreshness(
  pages: Record<string, number> | undefined,
  pastYearOnly = false
) {
  const keys = Object.keys(pages ?? {});
  const base = pastYearOnly ? '1y' : 'all';
  return LEADERBOARD_FRESHNESS.filter((range) => {
    if (range === base) return true;
    if (range === 'all') return false;
    return keys.some((key) => key.startsWith(freshnessPrefix(range)));
  });
}
export interface LeaderboardBoard {
  mode: GameMode;
  side: LeaderboardSide;
  metric: LeaderboardMetric;
  order: LeaderboardSortOrder;
}
export const boardKey = (
  mode: GameMode,
  side: LeaderboardSide,
  metric: LeaderboardMetric
): string => `${mode}/${side}/${metric}`;
export const createBoardLookup =
  (pages: Record<string, number> | undefined): BoardLookup =>
  (key: string) =>
    Object.hasOwn(pages ?? {}, key) && (pages?.[key] ?? 0) > 0;
export const isLeaderboardSide = (value: unknown): value is LeaderboardSide =>
  typeof value === 'string' && LEADERBOARD_SIDES.includes(value as LeaderboardSide);
export const isLeaderboardMetric = (value: unknown): value is LeaderboardMetric =>
  typeof value === 'string' && (LEADERBOARD_METRICS as readonly string[]).includes(value);
/** The combined PMC+Scav scope only exists once the publisher writes it. */
export const hasTotalScope = (mode: GameMode, hasBoard: BoardLookup): boolean =>
  metricsForBoard(mode, 'total', hasBoard).length > 0;
/** Ordered for the selector: ratios first, then counters, then PMC-only totals. */
export const metricsForBoard = (
  mode: GameMode,
  side: LeaderboardSide,
  hasBoard: BoardLookup
): LeaderboardMetric[] => {
  const candidates: LeaderboardMetric[] =
    side === 'pmc'
      ? [...RATIO_METRICS, ...SHARED_METRICS, ...PMC_METRICS]
      : [...RATIO_METRICS, ...SHARED_METRICS];
  return candidates.filter((metric) => hasBoard(boardKey(mode, side, metric)));
};
/** Ascending boards are a publisher choice, so they are read from the manifest. */
export const canSortAscending = (
  mode: GameMode,
  side: LeaderboardSide,
  metric: LeaderboardMetric,
  hasBoard: BoardLookup
): boolean => hasBoard(`${boardKey(mode, side, metric)}/asc`);
function reconcileSide(candidate: LeaderboardBoard, hasBoard: BoardLookup): LeaderboardSide {
  return candidate.side === 'total' && !hasTotalScope(candidate.mode, hasBoard)
    ? 'pmc'
    : candidate.side;
}
/**
 * A shared link can name a scope, metric, or order the current snapshot no
 * longer publishes. Fall back to the closest published board instead of
 * rendering an empty page.
 */
export const reconcileBoard = (
  candidate: LeaderboardBoard,
  hasBoard: BoardLookup
): LeaderboardBoard => {
  const side = reconcileSide(candidate, hasBoard);
  const metrics = metricsForBoard(candidate.mode, side, hasBoard);
  const metric = metrics.includes(candidate.metric) ? candidate.metric : (metrics[0] ?? 'kd');
  const order = canSortAscending(candidate.mode, side, metric, hasBoard) ? candidate.order : 'desc';
  return { mode: candidate.mode, side, metric, order };
};
export const DEFAULT_BOARD: LeaderboardBoard = {
  mode: GAME_MODES.PVP,
  side: 'pmc',
  metric: 'kd',
  order: 'desc',
};
