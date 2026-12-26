import { ACTIVE_SEASON, ACTIVE_SEASON_NUMBER, GAME_MODES, type GameMode } from '@/utils/constants';
const isSeasonNumber = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) > 0;
/**
 * Season a stored Seasonal payload belongs to, or null when that cannot be proven. A missing stamp
 * can only mean Season 1 while Season 1 is active; from Season 2 on it is unknown.
 */
export const resolveSeasonStamp = (stamp: unknown): number | null => {
  if (stamp === undefined || stamp === null) return ACTIVE_SEASON_NUMBER === 1 ? 1 : null;
  return isSeasonNumber(stamp) ? stamp : null;
};
/** True only for progress proven to belong to the active season. */
export const isActiveSeasonStamp = (stamp: unknown): boolean =>
  resolveSeasonStamp(stamp) === ACTIVE_SEASON_NUMBER;
/**
 * Start inclusive, end exclusive. An unannounced start accepts nothing and an unannounced end is
 * open-ended. An unparseable boundary compares as NaN, so it also accepts nothing.
 */
export const isActiveSeasonTime = (time: number): boolean => {
  const { startsAt, endsAt } = ACTIVE_SEASON;
  if (startsAt === null || !(time >= Date.parse(startsAt))) return false;
  return endsAt === null || time < Date.parse(endsAt);
};
/** External Seasonal data needs a capture time inside the active season; other modes do not. */
export const isImportableForMode = (mode: GameMode, capturedAt: number | null): boolean =>
  mode !== GAME_MODES.SEASONAL || (capturedAt !== null && isActiveSeasonTime(capturedAt));
export interface SeasonTimeRemaining {
  days: number;
  hours: number;
  minutes: number;
  expired: boolean;
}
/** Null when the active season has no usable end time, so callers show no countdown. */
export const getActiveSeasonTimeRemaining = (
  currentTime = Date.now()
): SeasonTimeRemaining | null => {
  const remainingMs = Date.parse(ACTIVE_SEASON.endsAt ?? '') - currentTime;
  if (Number.isNaN(remainingMs)) return null;
  if (remainingMs <= 0) return { days: 0, hours: 0, minutes: 0, expired: true };
  const totalMinutes = Math.ceil(remainingMs / 60_000);
  return {
    days: Math.floor(totalMinutes / 1_440),
    hours: Math.floor((totalMinutes % 1_440) / 60),
    minutes: totalMinutes % 60,
    expired: false,
  };
};
