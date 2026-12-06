import { GAME_MODES, type GameMode } from '@/utils/constants';
/** How a profile import resolves a higher in-game prestige than the tracker has. */
export type TarkovDevPrestigeChoice = 'archive' | 'level_only';
export interface TarkovDevPrestigeMismatch {
  importedLevel: number;
  trackerLevel: number;
}
/** A higher in-game prestige means the tracker still holds the previous run's progress. */
export function detectTarkovDevPrestigeMismatch(
  mode: GameMode,
  importedLevel: number,
  trackerLevel: number
): TarkovDevPrestigeMismatch | null {
  if (mode === GAME_MODES.SEASONAL || importedLevel <= trackerLevel) return null;
  return { importedLevel, trackerLevel };
}
/** Archiving needs a signed-in session; updating only the number works everywhere. */
export function isTarkovDevPrestigeChoiceResolved(
  choice: TarkovDevPrestigeChoice | undefined,
  loggedIn: boolean
): boolean {
  return choice === 'level_only' || (choice === 'archive' && loggedIn);
}
