import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACTIVE_SEASON } from '@/utils/constants';
import { isCurrentSeasonLogEvent } from '@/utils/eft-logs/questParser';
import {
  getActiveSeasonTimeRemaining,
  isActiveSeasonStamp,
  isActiveSeasonTime,
  isImportableForMode,
  resolveSeasonStamp,
} from '@/utils/season';
import type { SeasonWindow } from '@/utils/constants';
const active = vi.hoisted(() => ({ override: null as SeasonWindow | null }));
vi.mock('@/utils/constants', async (importOriginal) => {
  const constants = await importOriginal<typeof import('@/utils/constants')>();
  return {
    ...constants,
    get ACTIVE_SEASON() {
      return active.override ?? constants.ACTIVE_SEASON;
    },
    get ACTIVE_SEASON_NUMBER() {
      return (active.override ?? constants.ACTIVE_SEASON).number;
    },
  };
});
const seasonMigration = readFileSync(
  resolve(
    process.cwd(),
    'supabase/migrations/20260804043342_normalize_game_mode_progress_and_add_seasonal.sql'
  ),
  'utf8'
);
const seasonEndMigration = readFileSync(
  resolve(
    process.cwd(),
    'supabase/migrations/20261204235523_align_season_one_end_with_official_cutoff.sql'
  ),
  'utf8'
);
describe('active season metadata', () => {
  it('tracks the Season 1 boundaries', () => {
    expect(ACTIVE_SEASON).toEqual({
      number: 1,
      startsAt: '2026-08-03T00:00:00.000Z',
      endsAt: '2026-12-07T12:00:00.000Z',
    });
  });
  it('matches the database season metadata', () => {
    expect(seasonMigration).toContain(`SELECT ${ACTIVE_SEASON.number}::SMALLINT;`);
    expect(seasonMigration).toContain(`SELECT DATE '${ACTIVE_SEASON.startsAt!.slice(0, 10)}';`);
    const databaseEndTimestamp = ACTIVE_SEASON.endsAt!.replace('T', ' ').replace('.000Z', '+00');
    expect(seasonEndMigration).toContain(`SELECT TIMESTAMPTZ '${databaseEndTimestamp}';`);
  });
  it('keeps the season active at the former cutoff', () => {
    expect(getActiveSeasonTimeRemaining(Date.parse('2026-12-07T09:00:00.000Z'))).toEqual({
      days: 0,
      hours: 3,
      minutes: 0,
      expired: false,
    });
  });
  it('marks the season expired at its exact end timestamp', () => {
    const seasonEnd = Date.parse('2026-12-07T12:00:00.000Z');
    expect(getActiveSeasonTimeRemaining(seasonEnd - 1)).toEqual({
      days: 0,
      hours: 0,
      minutes: 1,
      expired: false,
    });
    expect(getActiveSeasonTimeRemaining(seasonEnd)).toEqual({
      days: 0,
      hours: 0,
      minutes: 0,
      expired: true,
    });
  });
});
describe('season boundaries that are not announced or not valid', () => {
  const start = '2030-01-02T03:04:05.000Z';
  const startTime = Date.parse(start);
  const useSeason = (startsAt: string | null, endsAt: string | null) => {
    active.override = { number: 2, startsAt, endsAt };
  };
  const event = (occurredAt: number) =>
    ({ occurredAt, timestamp: null }) as Parameters<typeof isCurrentSeasonLogEvent>[0];
  afterEach(() => {
    active.override = null;
  });
  it('accepts times from the exact start onward while the end is unannounced', () => {
    useSeason(start, null);
    expect(isActiveSeasonTime(startTime - 1)).toBe(false);
    expect(isActiveSeasonTime(startTime)).toBe(true);
    expect(isActiveSeasonTime(startTime + 400 * 86_400_000)).toBe(true);
    expect(isCurrentSeasonLogEvent(event(startTime - 1))).toBe(false);
    expect(isCurrentSeasonLogEvent(event(startTime))).toBe(true);
    expect(getActiveSeasonTimeRemaining(startTime)).toBeNull();
  });
  it.each([
    ['unannounced start', null, null],
    ['invalid start', 'soon', null],
    ['invalid end', start, 'later'],
  ])('accepts nothing with an %s', (_label, startsAt, endsAt) => {
    useSeason(startsAt, endsAt);
    for (const time of [0, startTime, startTime + 1, Number.NaN]) {
      expect(isActiveSeasonTime(time)).toBe(false);
    }
    expect(isCurrentSeasonLogEvent(event(startTime + 1))).toBe(false);
    expect(getActiveSeasonTimeRemaining(startTime)).toBeNull();
  });
  it('requires a capture time in the season for Seasonal imports only', () => {
    useSeason(start, null);
    expect(isImportableForMode('seasonal', null)).toBe(false);
    expect(isImportableForMode('seasonal', startTime - 1)).toBe(false);
    expect(isImportableForMode('seasonal', startTime)).toBe(true);
    for (const mode of ['pvp', 'pve'] as const) {
      expect(isImportableForMode(mode, null)).toBe(true);
      expect(isImportableForMode(mode, 1)).toBe(true);
    }
  });
});
describe('stored season stamps', () => {
  afterEach(() => {
    active.override = null;
  });
  it('reads a missing stamp as Season 1 only while Season 1 is active', () => {
    expect(resolveSeasonStamp(undefined)).toBe(1);
    expect(resolveSeasonStamp(null)).toBe(1);
    active.override = { number: 2, startsAt: null, endsAt: null };
    expect(resolveSeasonStamp(undefined)).toBeNull();
    expect(resolveSeasonStamp(null)).toBeNull();
  });
  it('keeps other seasons and never treats an invalid stamp as current', () => {
    expect([1, 2].map(isActiveSeasonStamp)).toEqual([true, false]);
    expect(resolveSeasonStamp(2)).toBe(2);
    for (const stamp of ['1', 0, -1, 1.5, Number.NaN, Infinity, true, {}]) {
      expect(resolveSeasonStamp(stamp)).toBeNull();
      expect(isActiveSeasonStamp(stamp)).toBe(false);
    }
  });
});
