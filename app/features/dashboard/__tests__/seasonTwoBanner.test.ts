import { describe, expect, it } from 'vitest';
import {
  SEASON_TWO_ACTIVE_SUNSET_UTC,
  SEASON_TWO_ESTIMATE_LATEST_UTC,
  SEASON_TWO_MAINTENANCE_START_UTC,
  SEASON_TWO_MAINTENANCE_SUNSET_UTC,
  getMaintenanceCountdown,
  resolveSeasonTwoBanner,
} from '@/features/dashboard/seasonTwoBanner';
import { GAME_MODES } from '@/utils/constants';
const PAUSED_MODES = [GAME_MODES.PVP, GAME_MODES.PVE] as const;
const OPEN_MODES = [GAME_MODES.PVP, GAME_MODES.PVE, GAME_MODES.SEASONAL] as const;
const utc = (iso: string) => Date.parse(iso);
describe('seasonTwoBanner', () => {
  describe('getMaintenanceCountdown', () => {
    it.each([
      [SEASON_TWO_MAINTENANCE_START_UTC, { hours: 9, minutes: 0 }],
      ['2026-12-26T07:45:34.000Z', { hours: 8, minutes: 15 }],
      ['2026-12-26T15:59:59.000Z', { hours: 0, minutes: 1 }],
    ])('counts down to the latest estimate at %s', (iso, expected) => {
      expect(getMaintenanceCountdown(utc(iso))).toEqual(expected);
    });
    it('returns null once the estimate has passed so it is never zero or negative', () => {
      expect(getMaintenanceCountdown(utc(SEASON_TWO_ESTIMATE_LATEST_UTC))).toBeNull();
      expect(getMaintenanceCountdown(utc('2026-12-26T18:00:00.000Z'))).toBeNull();
      expect(getMaintenanceCountdown(Number.NaN)).toBeNull();
    });
  });
  describe('resolveSeasonTwoBanner', () => {
    it('returns null before maintenance starts', () => {
      expect(
        resolveSeasonTwoBanner({
          nowMs: utc('2026-12-26T06:59:59.999Z'),
          activeSeasonNumber: 1,
          trackingGameModes: PAUSED_MODES,
          currentGameMode: GAME_MODES.PVP,
        })
      ).toBeNull();
    });
    it('counts down from maintenance start', () => {
      expect(
        resolveSeasonTwoBanner({
          nowMs: utc(SEASON_TWO_MAINTENANCE_START_UTC),
          activeSeasonNumber: 1,
          trackingGameModes: PAUSED_MODES,
          currentGameMode: GAME_MODES.PVP,
        })
      ).toEqual({
        phase: 'maintenance',
        dismissBucket: 'pre_launch',
        countdown: { hours: 9, minutes: 0 },
        canSwitchToSeasonal: false,
      });
    });
    it('switches to awaiting_launch with no countdown when the estimate passes', () => {
      expect(
        resolveSeasonTwoBanner({
          nowMs: utc(SEASON_TWO_ESTIMATE_LATEST_UTC),
          activeSeasonNumber: 1,
          trackingGameModes: PAUSED_MODES,
          currentGameMode: GAME_MODES.PVP,
        })
      ).toEqual({
        phase: 'awaiting_launch',
        dismissBucket: 'pre_launch',
        countdown: null,
        canSwitchToSeasonal: false,
      });
    });
    it('auto-sunsets awaiting_launch at Dec 29 UTC with no extra release', () => {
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
        dismissBucket: 'data_update',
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
        dismissBucket: 'data_update',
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
      ).toBe('maintenance');
    });
    it('honors per-bucket dismissal without suppressing active launch after pre-launch dismiss', () => {
      expect(
        resolveSeasonTwoBanner({
          nowMs: utc('2026-12-26T09:00:00.000Z'),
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
        })?.phase
      ).toBe('active');
      expect(
        resolveSeasonTwoBanner({
          nowMs: utc('2026-12-26T18:00:00.000Z'),
          activeSeasonNumber: 2,
          trackingGameModes: OPEN_MODES,
          currentGameMode: GAME_MODES.PVP,
          dismissedBucket: 'data_update',
        })
      ).toBeNull();
    });
  });
});
