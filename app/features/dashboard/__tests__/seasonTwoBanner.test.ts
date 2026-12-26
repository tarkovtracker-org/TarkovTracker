import { describe, expect, it } from 'vitest';
import {
  HOLIDAY_GREETING_END_UTC,
  HOLIDAY_GREETING_START_UTC,
  SEASON_TWO_ACTIVE_SUNSET_UTC,
  SEASON_TWO_BANNER_START_UTC,
  SEASON_TWO_MAINTENANCE_START_UTC,
  SEASON_TWO_MAINTENANCE_SUNSET_UTC,
  getMaintenanceCountdown,
  isHolidayGreetingWindow,
  resolveSeasonTwoBanner,
} from '@/features/dashboard/seasonTwoBanner';
import { GAME_MODES } from '@/utils/constants';
const PAUSED_MODES = [GAME_MODES.PVP, GAME_MODES.PVE] as const;
const OPEN_MODES = [GAME_MODES.PVP, GAME_MODES.PVE, GAME_MODES.SEASONAL] as const;
const utc = (iso: string) => Date.parse(iso);
describe('seasonTwoBanner', () => {
  describe('isHolidayGreetingWindow', () => {
    it.each([
      ['just before Dec 24 UTC', '2026-12-23T23:59:59.999Z', false],
      ['at Dec 24 00:00 UTC', HOLIDAY_GREETING_START_UTC, true],
      ['on Dec 25 UTC', '2026-12-25T15:30:00.000Z', true],
      ['just before Dec 27 UTC', '2026-12-26T23:59:59.999Z', true],
      ['at Dec 27 00:00 UTC sunset', HOLIDAY_GREETING_END_UTC, false],
    ])('evaluates %s (%s) -> %s', (_, iso, expected) => {
      expect(isHolidayGreetingWindow(utc(iso))).toBe(expected);
    });
    it('returns false for non-finite timestamps', () => {
      expect(isHolidayGreetingWindow(Number.NaN)).toBe(false);
    });
  });
  describe('getMaintenanceCountdown', () => {
    it('computes non-negative days, hours, and minutes before maintenance start', () => {
      expect(getMaintenanceCountdown(utc('2026-12-24T05:15:00.000Z'))).toEqual({
        days: 2,
        hours: 1,
        minutes: 45,
      });
      expect(getMaintenanceCountdown(utc('2026-12-26T01:45:34.000Z'))).toEqual({
        days: 0,
        hours: 5,
        minutes: 15,
      });
      expect(getMaintenanceCountdown(utc('2026-12-26T06:59:59.000Z'))).toEqual({
        days: 0,
        hours: 0,
        minutes: 1,
      });
    });
    it('returns null at and after maintenance start so countdown is never zero or negative', () => {
      expect(getMaintenanceCountdown(utc(SEASON_TWO_MAINTENANCE_START_UTC))).toBeNull();
      expect(getMaintenanceCountdown(utc('2026-12-26T07:00:00.001Z'))).toBeNull();
      expect(getMaintenanceCountdown(utc('2026-12-26T16:00:00.000Z'))).toBeNull();
      expect(getMaintenanceCountdown(Number.NaN)).toBeNull();
    });
  });
  describe('resolveSeasonTwoBanner', () => {
    it('returns null off-window before Dec 24 UTC', () => {
      expect(
        resolveSeasonTwoBanner({
          nowMs: utc('2026-12-23T23:59:59.999Z'),
          activeSeasonNumber: 1,
          trackingGameModes: PAUSED_MODES,
          currentGameMode: GAME_MODES.PVP,
        })
      ).toBeNull();
    });
    it('resolves countdown phase with holiday greeting before 2026-12-26T07:00:00Z', () => {
      expect(
        resolveSeasonTwoBanner({
          nowMs: utc(SEASON_TWO_BANNER_START_UTC),
          activeSeasonNumber: 1,
          trackingGameModes: PAUSED_MODES,
          currentGameMode: GAME_MODES.PVP,
        })
      ).toEqual({
        phase: 'countdown',
        dismissBucket: 'pre_launch',
        showHolidayGreeting: true,
        countdown: { days: 2, hours: 7, minutes: 0 },
        canSwitchToSeasonal: false,
      });
    });
    it('switches cleanly to scheduled_window at 2026-12-26T07:00:00Z with no countdown', () => {
      expect(
        resolveSeasonTwoBanner({
          nowMs: utc(SEASON_TWO_MAINTENANCE_START_UTC),
          activeSeasonNumber: 1,
          trackingGameModes: PAUSED_MODES,
          currentGameMode: GAME_MODES.PVP,
        })
      ).toEqual({
        phase: 'scheduled_window',
        dismissBucket: 'pre_launch',
        showHolidayGreeting: true,
        countdown: null,
        canSwitchToSeasonal: false,
      });
    });
    it('auto-sunsets holiday greeting at Dec 27 UTC while keeping scheduled_window until sunset', () => {
      expect(
        resolveSeasonTwoBanner({
          nowMs: utc(HOLIDAY_GREETING_END_UTC),
          activeSeasonNumber: 1,
          trackingGameModes: PAUSED_MODES,
          currentGameMode: GAME_MODES.PVP,
        })
      ).toEqual({
        phase: 'scheduled_window',
        dismissBucket: 'pre_launch',
        showHolidayGreeting: false,
        countdown: null,
        canSwitchToSeasonal: false,
      });
    });
    it('auto-sunsets scheduled_window at Dec 29 UTC with no extra release', () => {
      expect(
        resolveSeasonTwoBanner({
          nowMs: utc(SEASON_TWO_MAINTENANCE_SUNSET_UTC),
          activeSeasonNumber: 1,
          trackingGameModes: PAUSED_MODES,
          currentGameMode: GAME_MODES.PVP,
        })
      ).toBeNull();
    });
    it('shows active phase when Season 2 is enabled and respects current mode', () => {
      expect(
        resolveSeasonTwoBanner({
          nowMs: utc('2026-12-26T18:00:00.000Z'),
          activeSeasonNumber: 2,
          trackingGameModes: OPEN_MODES,
          currentGameMode: GAME_MODES.PVP,
        })
      ).toEqual({
        phase: 'active',
        dismissBucket: 'active',
        showHolidayGreeting: true,
        countdown: null,
        canSwitchToSeasonal: true,
      });
      expect(
        resolveSeasonTwoBanner({
          nowMs: utc('2026-12-27T12:00:00.000Z'),
          activeSeasonNumber: 2,
          trackingGameModes: OPEN_MODES,
          currentGameMode: GAME_MODES.SEASONAL,
        })
      ).toEqual({
        phase: 'active',
        dismissBucket: 'active',
        showHolidayGreeting: false,
        countdown: null,
        canSwitchToSeasonal: false,
      });
    });
    it('auto-sunsets active phase at Jan 3 UTC', () => {
      expect(
        resolveSeasonTwoBanner({
          nowMs: utc(SEASON_TWO_ACTIVE_SUNSET_UTC),
          activeSeasonNumber: 2,
          trackingGameModes: OPEN_MODES,
          currentGameMode: GAME_MODES.PVP,
        })
      ).toBeNull();
    });
    it('stays in pre-launch phases if activeSeasonNumber is 2 while seasonal mode is still paused', () => {
      expect(
        resolveSeasonTwoBanner({
          nowMs: utc('2026-12-26T08:00:00.000Z'),
          activeSeasonNumber: 2,
          trackingGameModes: PAUSED_MODES,
          currentGameMode: GAME_MODES.PVP,
        })?.phase
      ).toBe('scheduled_window');
    });
    it('honors per-bucket dismissal without suppressing active launch after pre-launch dismiss', () => {
      expect(
        resolveSeasonTwoBanner({
          nowMs: utc('2026-12-26T02:00:00.000Z'),
          activeSeasonNumber: 1,
          trackingGameModes: PAUSED_MODES,
          currentGameMode: GAME_MODES.PVP,
          dismissedBucket: 'pre_launch',
        })
      ).toBeNull();
      expect(
        resolveSeasonTwoBanner({
          nowMs: utc('2026-12-26T18:00:00.000Z'),
          activeSeasonNumber: 2,
          trackingGameModes: OPEN_MODES,
          currentGameMode: GAME_MODES.PVP,
          dismissedBucket: 'pre_launch',
        })?.phase
      ).toBe('active');
      expect(
        resolveSeasonTwoBanner({
          nowMs: utc('2026-12-26T18:00:00.000Z'),
          activeSeasonNumber: 2,
          trackingGameModes: OPEN_MODES,
          currentGameMode: GAME_MODES.PVP,
          dismissedBucket: 'active',
        })
      ).toBeNull();
    });
  });
});
