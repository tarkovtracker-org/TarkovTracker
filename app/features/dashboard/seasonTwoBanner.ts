import { GAME_MODES, type GameMode } from '@/utils/constants';
export const SEASON_TWO_ANNOUNCEMENT_URL = 'https://t.me/escapefromtarkovEN/7079';
export const SEASON_TWO_PLANNER_PATH = '/resources/seasonal-modifiers';
export const SEASON_TWO_BANNER_START_UTC = '2026-12-24T00:00:00Z';
export const SEASON_TWO_MAINTENANCE_START_UTC = '2026-12-26T07:00:00Z';
export const SEASON_TWO_MAINTENANCE_SUNSET_UTC = '2026-12-29T00:00:00Z';
export const SEASON_TWO_ACTIVE_SUNSET_UTC = '2027-01-03T00:00:00Z';
export const HOLIDAY_GREETING_START_UTC = '2026-12-24T00:00:00Z';
export const HOLIDAY_GREETING_END_UTC = '2026-12-27T00:00:00Z';
const BANNER_START_MS = Date.parse(SEASON_TWO_BANNER_START_UTC);
const MAINTENANCE_START_MS = Date.parse(SEASON_TWO_MAINTENANCE_START_UTC);
const MAINTENANCE_SUNSET_MS = Date.parse(SEASON_TWO_MAINTENANCE_SUNSET_UTC);
const ACTIVE_SUNSET_MS = Date.parse(SEASON_TWO_ACTIVE_SUNSET_UTC);
const HOLIDAY_START_MS = Date.parse(HOLIDAY_GREETING_START_UTC);
const HOLIDAY_END_MS = Date.parse(HOLIDAY_GREETING_END_UTC);
const MINUTE_MS = 60_000;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1_440;
export type SeasonTwoBannerPhase = 'countdown' | 'scheduled_window' | 'active';
export type SeasonTwoDismissBucket = 'pre_launch' | 'active';
export interface MaintenanceCountdown {
  days: number;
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
  showHolidayGreeting: boolean;
  countdown: MaintenanceCountdown | null;
  canSwitchToSeasonal: boolean;
}
export function isHolidayGreetingWindow(nowMs: number): boolean {
  return Number.isFinite(nowMs) && nowMs >= HOLIDAY_START_MS && nowMs < HOLIDAY_END_MS;
}
export function getMaintenanceCountdown(nowMs: number): MaintenanceCountdown | null {
  if (!Number.isFinite(nowMs)) return null;
  const remainingMs = MAINTENANCE_START_MS - nowMs;
  if (remainingMs <= 0) return null;
  const totalMinutes = Math.ceil(remainingMs / MINUTE_MS);
  return {
    days: Math.floor(totalMinutes / MINUTES_PER_DAY),
    hours: Math.floor((totalMinutes % MINUTES_PER_DAY) / MINUTES_PER_HOUR),
    minutes: totalMinutes % MINUTES_PER_HOUR,
  };
}
function isSeasonTwoEnabled(
  activeSeasonNumber: number,
  trackingGameModes: readonly GameMode[]
): boolean {
  return activeSeasonNumber >= 2 && trackingGameModes.includes(GAME_MODES.SEASONAL);
}
function resolvePhase(nowMs: number, seasonTwoEnabled: boolean): SeasonTwoBannerPhase | null {
  if (!Number.isFinite(nowMs) || nowMs < BANNER_START_MS) return null;
  if (seasonTwoEnabled) return nowMs < ACTIVE_SUNSET_MS ? 'active' : null;
  if (nowMs < MAINTENANCE_START_MS) return 'countdown';
  return nowMs < MAINTENANCE_SUNSET_MS ? 'scheduled_window' : null;
}
export function resolveSeasonTwoBanner(input: SeasonTwoBannerInput): SeasonTwoBannerState | null {
  const nowMs = input.nowMs ?? Date.now();
  const seasonTwoEnabled = isSeasonTwoEnabled(input.activeSeasonNumber, input.trackingGameModes);
  const phase = resolvePhase(nowMs, seasonTwoEnabled);
  if (!phase) return null;
  const dismissBucket: SeasonTwoDismissBucket = phase === 'active' ? 'active' : 'pre_launch';
  if (input.dismissedBucket === dismissBucket) return null;
  return {
    phase,
    dismissBucket,
    showHolidayGreeting: isHolidayGreetingWindow(nowMs),
    countdown: phase === 'countdown' ? getMaintenanceCountdown(nowMs) : null,
    canSwitchToSeasonal: phase === 'active' && input.currentGameMode !== GAME_MODES.SEASONAL,
  };
}
