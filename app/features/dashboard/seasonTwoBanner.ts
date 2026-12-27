import { GAME_MODES, type GameMode } from '@/utils/constants';
export const SEASON_TWO_PATCH_NOTES_URL = 'https://www.escapefromtarkov.com/news/id/428';
export const SEASON_TWO_PLANNER_PATH = '/resources/seasonal-modifiers';
export const SEASON_TWO_MAINTENANCE_START_UTC = '2026-12-26T07:00:00Z';
/** BSG estimates 7 to 9 hours from the start, and says it may take longer. */
export const SEASON_TWO_ESTIMATE_EARLIEST_UTC = '2026-12-26T14:00:00Z';
export const SEASON_TWO_ESTIMATE_LATEST_UTC = '2026-12-26T16:00:00Z';
export const SEASON_TWO_MAINTENANCE_SUNSET_UTC = '2026-12-29T00:00:00Z';
export const SEASON_TWO_ACTIVE_SUNSET_UTC = '2027-01-03T00:00:00Z';
const MAINTENANCE_START_MS = Date.parse(SEASON_TWO_MAINTENANCE_START_UTC);
const ESTIMATE_LATEST_MS = Date.parse(SEASON_TWO_ESTIMATE_LATEST_UTC);
const MAINTENANCE_SUNSET_MS = Date.parse(SEASON_TWO_MAINTENANCE_SUNSET_UTC);
const ACTIVE_SUNSET_MS = Date.parse(SEASON_TWO_ACTIVE_SUNSET_UTC);
const MINUTE_MS = 60_000;
const MINUTES_PER_HOUR = 60;
export type SeasonTwoBannerPhase = 'maintenance' | 'awaiting_launch' | 'active';
/** Renamed from `active` so visitors who dismissed the launch copy still see the data notice. */
export type SeasonTwoDismissBucket = 'pre_launch' | 'data_update';
export interface MaintenanceCountdown {
  hours: number;
  minutes: number;
}
export interface SeasonTwoBannerInput {
  nowMs?: number;
  activeSeasonNumber: number;
  trackingGameModes: readonly GameMode[];
  currentGameMode: GameMode;
  dismissedBucket?: string | null;
}
export interface SeasonTwoBannerState {
  phase: SeasonTwoBannerPhase;
  dismissBucket: SeasonTwoDismissBucket;
  countdown: MaintenanceCountdown | null;
  canSwitchToSeasonal: boolean;
}
/** Time left until the latest estimated finish; null once the estimate has passed. */
export function getMaintenanceCountdown(nowMs: number): MaintenanceCountdown | null {
  if (!Number.isFinite(nowMs)) return null;
  const remainingMs = ESTIMATE_LATEST_MS - nowMs;
  if (remainingMs <= 0) return null;
  const totalMinutes = Math.ceil(remainingMs / MINUTE_MS);
  return {
    hours: Math.floor(totalMinutes / MINUTES_PER_HOUR),
    minutes: totalMinutes % MINUTES_PER_HOUR,
  };
}
function isSeasonTwoEnabled(
  activeSeasonNumber: number,
  trackingGameModes: readonly GameMode[]
): boolean {
  return activeSeasonNumber >= 2 && trackingGameModes.includes(GAME_MODES.SEASONAL);
}
function resolvePreLaunchPhase(nowMs: number): SeasonTwoBannerPhase | null {
  if (nowMs < ESTIMATE_LATEST_MS) return 'maintenance';
  return nowMs < MAINTENANCE_SUNSET_MS ? 'awaiting_launch' : null;
}
function resolveActivePhase(nowMs: number): SeasonTwoBannerPhase | null {
  return nowMs < ACTIVE_SUNSET_MS ? 'active' : null;
}
function resolvePhase(nowMs: number, seasonTwoEnabled: boolean): SeasonTwoBannerPhase | null {
  // Negated so an invalid clock (NaN) also hides the banner.
  if (!(nowMs >= MAINTENANCE_START_MS)) return null;
  return seasonTwoEnabled ? resolveActivePhase(nowMs) : resolvePreLaunchPhase(nowMs);
}
function buildBannerState(
  phase: SeasonTwoBannerPhase,
  nowMs: number,
  currentGameMode: GameMode
): SeasonTwoBannerState {
  const isActive = phase === 'active';
  return {
    phase,
    dismissBucket: isActive ? 'data_update' : 'pre_launch',
    countdown: phase === 'maintenance' ? getMaintenanceCountdown(nowMs) : null,
    canSwitchToSeasonal: isActive && currentGameMode !== GAME_MODES.SEASONAL,
  };
}
export function resolveSeasonTwoBanner(input: SeasonTwoBannerInput): SeasonTwoBannerState | null {
  const nowMs = input.nowMs ?? Date.now();
  const seasonTwoEnabled = isSeasonTwoEnabled(input.activeSeasonNumber, input.trackingGameModes);
  const phase = resolvePhase(nowMs, seasonTwoEnabled);
  if (!phase) return null;
  const state = buildBannerState(phase, nowMs, input.currentGameMode);
  return input.dismissedBucket === state.dismissBucket ? null : state;
}
