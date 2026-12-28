import { until } from '@vueuse/core';
import { useAccountModifierPlanStore } from '@/features/seasonal-modifiers/accountModifierPlan';
import {
  readLocalModifierPlan,
  writeGuestModifierPlan,
} from '@/features/seasonal-modifiers/modifierPlanStorage';
import { useSeasonPicksStore } from '@/features/seasonal-modifiers/seasonPicksStore';
import { logger } from '@/utils/logger';
import { samePicks, type SeasonPicks } from '@/utils/seasonPicks';
const PLANNER_TIMEOUT_MS = 15_000;
/** The planner edits Season 2 builds only. Season 1 is a read-only archive. */
const PLANNER_SEASON = 2;
/**
 * What happened to the planner's saved build: `filled` when it now holds the imported picks, `same`
 * when it already did, `kept` when a different build was left alone, `failed` when it could not be
 * read or saved, and null for a season without a planner.
 */
export type PlannerBuildOutcome = 'filled' | 'same' | 'kept' | 'failed' | null;
export type SeasonPicksOutcome =
  | { status: 'saved'; picks: SeasonPicks; build: PlannerBuildOutcome }
  | { status: 'none' }
  | { status: 'failed' };
interface PlannerBuild {
  read: () => Promise<readonly string[] | null>;
  fillEmpty: (ids: string[]) => Promise<readonly string[] | null>;
  /** False when the build was not saved. */
  write: (ids: string[]) => Promise<boolean>;
}
const guestBuild: PlannerBuild = {
  read: async () => readLocalModifierPlan(),
  async fillEmpty(ids) {
    const current = readLocalModifierPlan();
    if (current.length) return current;
    writeGuestModifierPlan(ids);
    return ids;
  },
  write: async (ids) => {
    writeGuestModifierPlan(ids);
    return true;
  },
};
function accountBuild(plan: ReturnType<typeof useAccountModifierPlanStore>): PlannerBuild {
  /** Also waits for a load that the planner page already started. */
  async function loadPlan() {
    await plan.load();
    await until(() => plan.status).not.toBe('loading', { timeout: PLANNER_TIMEOUT_MS });
    return plan.status === 'ready';
  }
  return {
    read: async () => ((await loadPlan()) ? plan.modifierIds : null),
    fillEmpty: (ids) => plan.fillEmpty(ids),
    async write(ids) {
      // The store drops a save until its build has loaded.
      if (plan.status !== 'ready' && !(await loadPlan())) return false;
      plan.save(ids);
      await until(() => plan.saving).toBe(false);
      return plan.status === 'ready' && !plan.saveFailed;
    },
  };
}
/** Saves imported picks, and fills the planner's build only while that build is empty. */
export function useSeasonPicksImport() {
  const { $supabase } = useNuxtApp();
  const outcome = shallowRef<SeasonPicksOutcome | null>(null);
  const replacing = ref(false);
  const plannerBuild = () =>
    $supabase.user.id ? accountBuild(useAccountModifierPlanStore()) : guestBuild;
  async function writeBuild(ids: string[]): Promise<PlannerBuildOutcome> {
    try {
      return (await plannerBuild().write(ids)) ? 'filled' : 'failed';
    } catch (error) {
      logger.warn('[SeasonPicks] Could not save the planner build', error);
      return 'failed';
    }
  }
  async function fillBuild(planner: PlannerBuild, ids: string[]): Promise<PlannerBuildOutcome> {
    try {
      const stored = await planner.fillEmpty(ids);
      if (!stored?.length) return 'failed';
      return samePicks(stored, ids) ? 'filled' : 'kept';
    } catch (error) {
      logger.warn('[SeasonPicks] Could not initialize the planner build', error);
      return 'failed';
    }
  }
  async function updateBuild(
    { season, ids }: SeasonPicks,
    isCurrent: () => boolean
  ): Promise<PlannerBuildOutcome> {
    if (season !== PLANNER_SEASON) return null;
    const planner = plannerBuild();
    const build = await planner.read();
    if (build === null || !isCurrent()) return 'failed';
    if (build.length === 0) return fillBuild(planner, ids);
    return samePicks(build, ids) ? 'same' : 'kept';
  }
  function fail(error: unknown) {
    outcome.value = { status: 'failed' };
    logger.warn('[SeasonPicks] Could not import modifiers', error);
  }
  async function savePicks(picks: SeasonPicks, isCurrent: () => boolean) {
    await useSeasonPicksStore().save(picks);
    if (!isCurrent()) return;
    const build = await updateBuild(picks, isCurrent);
    if (isCurrent()) outcome.value = { status: 'saved', picks, build };
  }
  /** Never rejects, so a failure here cannot undo or fail the progress import beside it. */
  async function importPicks(picks: SeasonPicks, isCurrent: () => boolean) {
    try {
      await savePicks(picks, isCurrent);
    } catch (error) {
      if (isCurrent()) fail(error);
    }
  }
  /** The player chose to replace a different saved build with the imported picks. */
  async function replaceBuild() {
    const current = outcome.value;
    if (current?.status !== 'saved' || replacing.value) return;
    replacing.value = true;
    const build = await writeBuild(current.picks.ids);
    replacing.value = false;
    if (outcome.value === current) outcome.value = { ...current, build };
  }
  function reset() {
    outcome.value = null;
  }
  return { outcome, replacing, importPicks, replaceBuild, fail, reset };
}
