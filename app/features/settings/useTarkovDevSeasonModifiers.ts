import { useSeasonPicksImport } from '@/features/seasonal-modifiers/useSeasonPicksImport';
import { GAME_MODES, type GameMode } from '@/utils/constants';
import { resolveSeasonPicks } from '@/utils/seasonPicks';
import { parseTarkovDevProfile, type TarkovDevImportResult } from '@/utils/tarkovDevProfileParser';
import type { TarkovDevProfileSource } from '@/utils/tarkovDevProfileSource';
interface ImportRequest {
  /** A Seasonal profile from another season, whose progress cannot be imported. */
  otherSeasonSource: Readonly<Ref<TarkovDevProfileSource | null>>;
  /** Returns a check that stays true until the player resets, starts over or switches account. */
  trackRequest: () => () => boolean;
  fetchStaleProfile: (
    source: TarkovDevProfileSource,
    turnstileToken: string | null
  ) => Promise<unknown>;
}
/** The modifiers side of a Tarkov.dev import. It never changes or blocks the progress import. */
export function useTarkovDevSeasonModifiers(request: ImportRequest) {
  const { outcome, replacing, importPicks, replaceBuild, fail, reset } = useSeasonPicksImport();
  const importing = ref(false);
  /** Follows a saved Seasonal import. Profiles without personal modifiers change nothing. */
  async function importWithProgress(mode: GameMode, data: TarkovDevImportResult) {
    if (mode !== GAME_MODES.SEASONAL) return;
    const picks = resolveSeasonPicks(data.seasonalModifierIds, data.updatedAt);
    if (picks) await importPicks(picks, request.trackRequest());
  }
  async function importProfileJson(json: unknown, isCurrent: () => boolean) {
    const profile = parseTarkovDevProfile(json);
    if (!profile.ok) return fail(profile.error);
    const picks = resolveSeasonPicks(profile.data.seasonalModifierIds, profile.data.updatedAt);
    if (picks) await importPicks(picks, isCurrent);
    else outcome.value = { status: 'none' };
  }
  /** Reads only the modifiers from a profile whose season has ended. */
  async function importOtherSeason(turnstileToken: string | null) {
    const source = request.otherSeasonSource.value;
    if (!source || importing.value) return;
    const isCurrent = request.trackRequest();
    importing.value = true;
    try {
      const json = await request.fetchStaleProfile(source, turnstileToken);
      if (isCurrent()) await importProfileJson(json, isCurrent);
    } catch (error) {
      if (isCurrent()) fail(error);
    } finally {
      importing.value = false;
    }
  }
  async function replacePlannerBuild() {
    if (request.trackRequest()()) await replaceBuild();
  }
  return {
    outcome,
    importing,
    replacing,
    otherSeasonSource: request.otherSeasonSource,
    importWithProgress,
    importOtherSeason,
    replacePlannerBuild,
    fail,
    reset,
  };
}
export type TarkovDevSeasonModifiers = ReturnType<typeof useTarkovDevSeasonModifiers>;
