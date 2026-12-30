import { isAchievementId } from '@/utils/achievementProgress';
import { normalizePMCFaction, type PMCFaction, GAME_MODES, type GameMode } from '@/utils/constants';
import { logger } from '@/utils/logger';
import { isRecord as isProgressRecord } from '@/utils/progressSanitizers';
import { readModifierIds } from '@/utils/seasonPicks';
const BOT_SKILLS = new Set(['BotReload', 'BotSound']);
export interface TarkovDevImportResult {
  tarkovUid: number;
  displayName: string;
  pmcFaction: PMCFaction;
  totalXP: number;
  prestigeLevel: number;
  skills: Record<string, number>;
  achievementIds?: string[];
  /** Only Seasonal snapshots list modifiers. Includes the season's rules for everyone. */
  seasonalModifierIds?: string[];
  gameEditionGuess: number | null;
  updatedAt: number | null;
}
export type ParseResult = { ok: true; data: TarkovDevImportResult } | { ok: false; error: string };
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
/** Cumulative game XP must remain a nonnegative, precisely representable integer. */
function isValidTotalXP(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
/**
 * A missing prestige means none. A present one must be a whole number: reading a malformed value
 * as 0 would lower saved prestige. `JSON.parse` turns overflow such as `1e309` into Infinity.
 */
function isValidPrestigeLevel(value: unknown): boolean {
  return value === undefined || (Number.isInteger(value) && (value as number) >= 0);
}
export function validateTarkovDevProfile(data: unknown): data is {
  aid: number;
  achievements?: unknown;
  selectedSeasonalPerkIds?: unknown;
  info: {
    nickname: string;
    side: string;
    experience: number;
    memberCategory?: number;
    prestigeLevel?: number;
  };
  skills: {
    Common: Array<{ Id: string; Progress: number }>;
  };
} {
  if (!isRecord(data)) return false;
  if (typeof data.aid !== 'number' || !Number.isSafeInteger(data.aid) || data.aid <= 0)
    return false;
  if (!isRecord(data.info)) return false;
  const info = data.info;
  if (typeof info.nickname !== 'string' || info.nickname.trim().length === 0) return false;
  if (typeof info.side !== 'string') return false;
  if (!isValidTotalXP(info.experience)) return false;
  if (!isValidPrestigeLevel(info.prestigeLevel)) return false;
  if (!isRecord(data.skills)) return false;
  if (!Array.isArray(data.skills.Common)) return false;
  return true;
}
function isAchievementTimestamp(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}
function readAchievementIds(value: unknown): string[] | undefined {
  if (!isRecord(value)) return undefined;
  // The player snapshot maps earned IDs to their completion times in Unix seconds.
  return Object.entries(value)
    .filter(([id, timestamp]) => isAchievementId(id) && isAchievementTimestamp(timestamp))
    .map(([id]) => id);
}
function readUpdatedAt(data: unknown): number | null {
  if (!isRecord(data)) return null;
  const updated = data.updated;
  return typeof updated === 'number' && updated > 0 && updated <= 8.64e15 ? updated : null;
}
function mapMemberCategoryToEdition(memberCategory: unknown): number | null {
  if (typeof memberCategory !== 'number') return null;
  const normalizedMemberCategory = Math.trunc(memberCategory);
  const hasUnheard = (normalizedMemberCategory & 1024) === 1024;
  const hasEod = (normalizedMemberCategory & 2) === 2;
  if (hasUnheard && hasEod) return 6;
  if (hasUnheard) return 5;
  switch (normalizedMemberCategory) {
    case 0:
      return 1;
    case 4:
      return 2;
    case 8:
      return 3;
    case 2:
      return 4;
    default:
      logger.warn('[TarkovDevProfileParser] Unknown memberCategory', memberCategory);
      return null;
  }
}
function isPlayerSkill(entry: { Id: string }): boolean {
  return typeof entry?.Id === 'string' && !BOT_SKILLS.has(entry.Id);
}
function readSkills(entries: Array<{ Id: string; Progress: number }>): Record<string, number> {
  const skills: Record<string, number> = {};
  for (const entry of entries.filter(isPlayerSkill)) {
    if (!Number.isFinite(entry.Progress) || entry.Progress < 0) continue;
    skills[entry.Id] = Math.min(51, Math.floor(entry.Progress / 100));
  }
  return skills;
}
export function parseTarkovDevProfile(data: unknown): ParseResult {
  if (!validateTarkovDevProfile(data)) {
    return { ok: false, error: 'Invalid tarkov.dev profile format' };
  }
  return {
    ok: true,
    data: {
      tarkovUid: data.aid,
      displayName: typeof data.info.nickname === 'string' ? data.info.nickname : '',
      pmcFaction: normalizePMCFaction(data.info.side),
      totalXP: data.info.experience,
      prestigeLevel: Math.min(6, data.info.prestigeLevel ?? 0),
      skills: readSkills(data.skills.Common),
      achievementIds: readAchievementIds(data.achievements),
      seasonalModifierIds: readModifierIds(data.selectedSeasonalPerkIds),
      gameEditionGuess: mapMemberCategoryToEdition(data.info.memberCategory),
      updatedAt: readUpdatedAt(data),
    },
  };
}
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
const STORAGE_KEY = 'tarkovtracker:tarkov-dev-import-cooldowns';
const MAX_ENTRY_AGE_MS = 24 * 60 * 60 * 1000;
type CooldownMap = Record<string, number>;
function buildEntryKey(tarkovUid: number, mode: string): string {
  return `${mode}:${tarkovUid}`;
}
const isImportTimestamp = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;
function pickImportTimestamps(stored: Record<string, unknown>): CooldownMap {
  const entries: CooldownMap = {};
  for (const [key, value] of Object.entries(stored)) {
    if (isImportTimestamp(value)) entries[key] = value;
  }
  return entries;
}
function parseCooldownMap(raw: string | null): CooldownMap {
  if (!raw) return {};
  const parsed: unknown = JSON.parse(raw);
  return isProgressRecord(parsed) ? pickImportTimestamps(parsed) : {};
}
function readCooldownMap(): CooldownMap {
  if (typeof window === 'undefined') return {};
  try {
    return parseCooldownMap(window.localStorage.getItem(STORAGE_KEY));
  } catch (error) {
    logger.debug('[TarkovDevImportCooldown] Failed to read cooldown storage:', error);
    return {};
  }
}
function writeCooldownMap(entries: CooldownMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch (error) {
    logger.debug('[TarkovDevImportCooldown] Failed to write cooldown storage:', error);
  }
}
const isActiveImportCooldown = (cooldownMs: number): boolean =>
  Number.isFinite(cooldownMs) && cooldownMs > 0;
export function getImportCooldownRemainingMs(
  tarkovUid: number,
  mode: string,
  cooldownMs: number,
  now = Date.now()
): number {
  if (!isActiveImportCooldown(cooldownMs)) return 0;
  const importedAt = readCooldownMap()[buildEntryKey(tarkovUid, mode)];
  if (typeof importedAt !== 'number' || importedAt > now) return 0;
  return Math.max(0, importedAt + cooldownMs - now);
}
export function recordImportCompletion(
  tarkovUid: number,
  mode: string,
  cooldownMs: number,
  now = Date.now()
): void {
  const retentionMs = Math.max(MAX_ENTRY_AGE_MS, Number.isFinite(cooldownMs) ? cooldownMs : 0);
  const retained: CooldownMap = {};
  for (const [key, importedAt] of Object.entries(readCooldownMap())) {
    if (now - importedAt <= retentionMs) {
      retained[key] = importedAt;
    }
  }
  retained[buildEntryKey(tarkovUid, mode)] = now;
  writeCooldownMap(retained);
}
