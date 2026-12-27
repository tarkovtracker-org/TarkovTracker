import { createError } from 'h3';
import { isPlainObject } from '@/server/utils/deepMerge';
import { createLogger } from '@/server/utils/logger';
import { scopedOverlay } from '@/server/utils/overlayProjectors';
import {
  isLiveSeasonId,
  isLiveSeasonalPerkId,
  validSeasonalPerkEntry,
  validSeasonalPerksBySeason,
} from '@/server/utils/overlayValidation';
import type { OverlayData, OverlayRecords } from '@/server/utils/overlayTypes';
import type { SeasonalPerk } from '@/types/tarkov';
const logger = createLogger('SeasonalPerks');
/** Verified live BSG season ID for Season 1 (Kord Breach) in `json.tarkov.dev/pvp-season/season`. */
export const LEGACY_SEASONAL_PERKS_SEASON_ID = '69e232a764dfe95549003f0f';
export interface UpstreamSeasonalCatalog {
  seasonId: string;
  perks: SeasonalPerk[];
}
const invalidCatalog = () => new Error('Invalid upstream seasonal perk catalog');
const incompatiblePatches = () =>
  createError({ statusCode: 503, statusMessage: 'Seasonal perk corrections incompatible' });
const nonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;
const validPoints = (value: unknown): value is number | null =>
  value === null || (typeof value === 'number' && Number.isFinite(value));
const validExclusions = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(nonEmptyString) && new Set(value).size === value.length;
const localizedText = (perk: Record<string, unknown>, field: 'name' | 'description'): boolean =>
  nonEmptyString(perk[field]) && perk[field] !== `${perk.id} ${field}`;
function adaptPerk(raw: unknown, type: string): SeasonalPerk {
  if (!isPlainObject(raw)) throw invalidCatalog();
  const valid = [
    isLiveSeasonalPerkId(raw.id),
    localizedText(raw, 'name'),
    localizedText(raw, 'description'),
    validPoints(raw.points),
    validExclusions(raw.exclusiveToPerks),
  ].every(Boolean);
  if (!valid) throw invalidCatalog();
  return {
    id: raw.id as string,
    type,
    name: raw.name as string,
    description: raw.description as string,
    points: raw.points as number | null,
    mutuallyExclusiveSeasonalPerkIds: [...(raw.exclusiveToPerks as string[])],
    effects: [],
  };
}
function adaptGroup(type: string, group: unknown): SeasonalPerk[] {
  if (!nonEmptyString(type) || !Array.isArray(group)) throw invalidCatalog();
  return group.map((perk) => adaptPerk(perk, type));
}
function validateIdentities(perks: SeasonalPerk[]): void {
  const ids = new Set(perks.map((perk) => perk.id));
  if (!perks.length || ids.size !== perks.length) throw invalidCatalog();
  const exclusionsResolve = perks.every((perk) =>
    perk.mutuallyExclusiveSeasonalPerkIds?.every((id) => ids.has(id))
  );
  if (!exclusionsResolve) throw invalidCatalog();
}
/** Adapt the localized season envelope with validated live season identity and perk metadata. */
export function adaptSeasonalCatalog(payload: unknown): UpstreamSeasonalCatalog {
  if (!isPlainObject(payload) || !isLiveSeasonId(payload.id) || !isPlainObject(payload.perks))
    throw invalidCatalog();
  const perks = Object.entries(payload.perks).flatMap(([type, group]) => adaptGroup(type, group));
  validateIdentities(perks);
  return { seasonId: payload.id, perks };
}
function assertPatchShapes(patches: OverlayRecords): void {
  if (!Object.entries(patches).every(validSeasonalPerkEntry)) throw incompatiblePatches();
}
function assertSeasonPatchesMatch(patches: OverlayRecords, perks: SeasonalPerk[]): void {
  const ids = new Set(perks.map((perk) => perk.id));
  const valid = Object.entries(patches).every(
    (entry) => ids.has(entry[0]) && validSeasonalPerkEntry(entry)
  );
  if (!valid) throw incompatiblePatches();
}
function selectSeasonBoundPatches(bySeason: unknown, seasonId: string): OverlayRecords | null {
  if (!validSeasonalPerksBySeason(bySeason)) throw incompatiblePatches();
  return Object.hasOwn(bySeason, seasonId) ? bySeason[seasonId]! : null;
}
function selectSeasonPatches(
  overlay: OverlayData,
  mode: string,
  seasonId: string
): OverlayRecords | null {
  const legacy = scopedOverlay(overlay, 'seasonalPerks', mode);
  assertPatchShapes(legacy);
  if (overlay.seasonalPerksBySeason !== undefined) {
    return selectSeasonBoundPatches(overlay.seasonalPerksBySeason, seasonId);
  }
  return seasonId === LEGACY_SEASONAL_PERKS_SEASON_ID ? legacy : null;
}
const isValidSeasonInput = (
  season: UpstreamSeasonalCatalog | null
): season is UpstreamSeasonalCatalog =>
  Boolean(season && isLiveSeasonId(season.seasonId) && season.perks.length > 0);
function applySeasonPatches(
  perks: SeasonalPerk[],
  patches: OverlayRecords | null,
  mode: string,
  seasonId: string
): SeasonalPerk[] {
  if (!patches) {
    logger.warn(
      'No seasonal perk effect corrections bound to active upstream season; serving upstream metadata with unverified empty effects',
      { mode, seasonId, perkCount: perks.length }
    );
    return perks.map((perk) => ({ ...perk, effects: [] }));
  }
  assertSeasonPatchesMatch(patches, perks);
  return perks.map((perk) => ({
    ...perk,
    effects: Object.hasOwn(patches, perk.id)
      ? (patches[perk.id]!.effects as SeasonalPerk['effects'])
      : [],
  }));
}
/** Upstream owns metadata and membership; only patches explicitly bound to the live season apply. */
export function projectSeasonalPerks(
  overlay: OverlayData,
  mode: string,
  season: UpstreamSeasonalCatalog | null
): SeasonalPerk[] {
  if (mode !== 'pvp-season') return [];
  if (!isValidSeasonInput(season)) throw invalidCatalog();
  const patches = selectSeasonPatches(overlay, mode, season.seasonId);
  return applySeasonPatches(season.perks, patches, mode, season.seasonId);
}
