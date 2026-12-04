import { GAME_MODES, type GameMode } from '@/utils/constants';
import type { LeaderboardSortOrder } from '@/features/leaderboards/types';
/**
 * The publisher writes one board per `mode/side/metric` combination, with the
 * ranked pages at `1.json`..`10.json` and the ascending variant under `/asc`.
 * Nothing is guaranteed to exist: a scope without enough eligible profiles
 * publishes no board at all, so every decision here asks the manifest.
 */
export const LEADERBOARD_SIDES = ['pmc', 'scav', 'total'] as const;
export type LeaderboardSide = (typeof LEADERBOARD_SIDES)[number];
/** Ratio boards divide counters, so they lead the selector. */
const RATIO_METRICS = ['kd', 'pmc_kd'] as const;
const SHARED_METRICS = ['raids', 'kills', 'pmc_kills', 'deaths', 'extracts', 'survival', 'streak'];
/** Only PMC profiles publish these counters. */
const PMC_METRICS = ['xp', 'play_time'];
export const LEADERBOARD_METRICS = [...RATIO_METRICS, ...SHARED_METRICS, ...PMC_METRICS] as const;
export type LeaderboardMetric = (typeof LEADERBOARD_METRICS)[number];
export type BoardLookup = (key: string) => boolean;
export interface LeaderboardBoard {
  mode: GameMode;
  side: LeaderboardSide;
  metric: string;
  order: LeaderboardSortOrder;
}
export const boardKey = (mode: GameMode, side: LeaderboardSide, metric: string): string =>
  `${mode}/${side}/${metric}`;
export const createBoardLookup =
  (pages: Record<string, number> | undefined): BoardLookup =>
  (key: string) =>
    Object.hasOwn(pages ?? {}, key);
export const isLeaderboardSide = (value: unknown): value is LeaderboardSide =>
  typeof value === 'string' && LEADERBOARD_SIDES.includes(value as LeaderboardSide);
export const isLeaderboardMetric = (value: unknown): value is string =>
  typeof value === 'string' && (LEADERBOARD_METRICS as readonly string[]).includes(value);
/** The combined PMC+Scav scope only exists once the publisher writes it. */
export const hasTotalScope = (mode: GameMode, hasBoard: BoardLookup): boolean =>
  hasBoard(boardKey(mode, 'total', 'kd'));
/** Ordered for the selector: ratios first, then counters, then PMC-only totals. */
export const metricsForBoard = (
  mode: GameMode,
  side: LeaderboardSide,
  hasBoard: BoardLookup
): string[] => {
  const candidates: string[] =
    side === 'pmc'
      ? [...RATIO_METRICS, ...SHARED_METRICS, ...PMC_METRICS]
      : [...RATIO_METRICS, ...SHARED_METRICS];
  return candidates.filter((metric) => hasBoard(boardKey(mode, side, metric)));
};
/** Ascending boards are a publisher choice, so they are read from the manifest. */
export const canSortAscending = (
  mode: GameMode,
  side: LeaderboardSide,
  metric: string,
  hasBoard: BoardLookup
): boolean => hasBoard(`${boardKey(mode, side, metric)}/asc`);
/**
 * A shared link can name a scope, metric, or order the current snapshot no
 * longer publishes. Fall back to the closest published board instead of
 * rendering an empty page.
 */
export const reconcileBoard = (
  candidate: LeaderboardBoard,
  hasBoard: BoardLookup
): LeaderboardBoard => {
  const side =
    candidate.side === 'total' && !hasTotalScope(candidate.mode, hasBoard) ? 'pmc' : candidate.side;
  const metrics = metricsForBoard(candidate.mode, side, hasBoard);
  const metric = metrics.includes(candidate.metric) ? candidate.metric : (metrics[0] ?? 'kd');
  const order =
    candidate.order === 'asc' && !canSortAscending(candidate.mode, side, metric, hasBoard)
      ? 'desc'
      : candidate.order;
  return { mode: candidate.mode, side, metric, order };
};
export const DEFAULT_BOARD: LeaderboardBoard = {
  mode: GAME_MODES.PVP,
  side: 'pmc',
  metric: 'kd',
  order: 'desc',
};
