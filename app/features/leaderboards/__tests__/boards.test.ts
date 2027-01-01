import { describe, expect, it } from 'vitest';
import {
  boardKey,
  canSortAscending,
  createBoardLookup,
  DEFAULT_BOARD,
  hasTotalScope,
  freshnessPrefix,
  publishedFreshness,
  isLeaderboardMetric,
  isLeaderboardSide,
  metricsForBoard,
  reconcileBoard,
} from '@/features/leaderboards/boards';
const published = {
  'pvp/pmc/kd': 9,
  'pvp/pmc/raids': 10,
  'pvp/pmc/raids/asc': 10,
  'pvp/pmc/xp': 10,
  'pvp/scav/kd': 5,
  'pve/pmc/kd': 8,
  'pve/scav/deaths': 7,
};
const hasBoard = createBoardLookup(published);
describe('leaderboard board catalog', () => {
  it('uses the base board for the one-year cutoff without an all-time duplicate', () => {
    const pages = { 'pvp/pmc/kd': 10, 'fresh/30d/pvp/pmc/kd': 10 };
    expect(publishedFreshness(pages, true)).toEqual(['30d', '1y']);
    expect(freshnessPrefix('1y', true)).toBe('');
    expect(publishedFreshness(pages)).toEqual(['30d', 'all']);
    expect(freshnessPrefix('1y')).toBe('fresh/1y/');
  });
  it('builds the manifest key the publisher uses', () => {
    expect(boardKey('pvp', 'pmc', 'kd')).toBe('pvp/pmc/kd');
    expect(hasBoard(boardKey('pvp', 'scav', 'kd'))).toBe(true);
    expect(hasBoard(boardKey('pvp', 'scav', 'pmc_kd'))).toBe(false);
  });
  it('treats an unpublished manifest as publishing nothing', () => {
    const empty = createBoardLookup(undefined);
    expect(empty('pvp/pmc/kd')).toBe(false);
    expect(hasTotalScope('pvp', empty)).toBe(false);
    expect(metricsForBoard('pvp', 'pmc', empty)).toEqual([]);
  });
  it('enables Total only when at least one combined metric has data', () => {
    const emptyTotal = createBoardLookup({ 'pvp/total/kd': 0 });
    const partialTotal = createBoardLookup({ 'pvp/total/kd': 0, 'pvp/total/kills': 1 });
    expect(hasTotalScope('pvp', emptyTotal)).toBe(false);
    expect(hasTotalScope('pvp', partialTotal)).toBe(true);
    expect(metricsForBoard('pvp', 'total', partialTotal)).toEqual(['kills']);
  });
  it('only offers metrics, scopes, and orders the manifest publishes', () => {
    expect(metricsForBoard('pvp', 'pmc', hasBoard)).toEqual(['kd', 'raids', 'xp']);
    expect(metricsForBoard('pve', 'pmc', hasBoard)).toEqual(['kd']);
    expect(metricsForBoard('pve', 'scav', hasBoard)).toEqual(['deaths']);
    expect(hasTotalScope('pvp', hasBoard)).toBe(false);
    expect(canSortAscending('pvp', 'pmc', 'raids', hasBoard)).toBe(true);
    expect(canSortAscending('pvp', 'pmc', 'kd', hasBoard)).toBe(false);
  });
  it.each(['pmc', 'scav', 'total'] as const)('validates the %s scope', (side) => {
    expect(isLeaderboardSide(side)).toBe(true);
    expect(isLeaderboardSide(`${side}2`)).toBe(false);
  });
  it.each(['kd', 'pmc_kd', 'survival', 'play_time'])('validates the %s metric', (metric) => {
    expect(isLeaderboardMetric(metric)).toBe(true);
    expect(isLeaderboardMetric(`${metric}_extra`)).toBe(false);
  });
  it('keeps a board the snapshot publishes', () => {
    const board = { mode: 'pvp', side: 'pmc', metric: 'raids', order: 'asc' } as const;
    expect(reconcileBoard(board, hasBoard)).toEqual(board);
  });
  it('repairs a shared link that names a scope the snapshot dropped', () => {
    expect(
      reconcileBoard({ mode: 'pvp', side: 'total', metric: 'xp', order: 'asc' }, hasBoard)
    ).toEqual({ mode: 'pvp', side: 'pmc', metric: 'xp', order: 'desc' });
  });
  it('falls back to the first published metric of the scope', () => {
    expect(
      reconcileBoard({ mode: 'pve', side: 'scav', metric: 'kd', order: 'desc' }, hasBoard)
    ).toEqual({ mode: 'pve', side: 'scav', metric: 'deaths', order: 'desc' });
  });
  it('drops an ascending order the board does not publish', () => {
    expect(
      reconcileBoard({ mode: 'pvp', side: 'pmc', metric: 'kd', order: 'asc' }, hasBoard).order
    ).toBe('desc');
  });
  it('starts from an all-kill board that every snapshot publishes', () => {
    expect(DEFAULT_BOARD).toEqual({ mode: 'pvp', side: 'pmc', metric: 'kd', order: 'desc' });
  });
});
