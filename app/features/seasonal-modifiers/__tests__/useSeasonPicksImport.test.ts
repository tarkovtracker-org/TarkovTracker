// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { useSeasonPicksImport } from '@/features/seasonal-modifiers/useSeasonPicksImport';
const pick = 'a'.repeat(24);
const other = 'b'.repeat(24);
const { user, savePicks } = vi.hoisted(() => ({
  user: { id: null as string | null },
  savePicks: vi.fn(),
}));
const plan = reactive({
  modifierIds: [] as string[],
  status: 'loading' as 'loading' | 'ready' | 'error',
  saving: false,
  saveFailed: false,
  load: vi.fn<() => Promise<void>>(),
  save: vi.fn<(ids: string[]) => void>(),
  fillEmpty: vi.fn<(ids: string[]) => Promise<string[] | null>>(),
});
mockNuxtImport('useNuxtApp', () => () => ({ $supabase: { user } }));
vi.mock('@/features/seasonal-modifiers/seasonPicksStore', () => ({
  useSeasonPicksStore: () => ({ save: savePicks }),
}));
vi.mock('@/features/seasonal-modifiers/accountModifierPlan', () => ({
  useAccountModifierPlanStore: () => plan,
}));
vi.mock('@/utils/logger', () => ({ logger: { warn: vi.fn() } }));
const current = () => true;
const seasonTwo = { season: 2, ids: [pick] };
beforeEach(() => {
  user.id = 'owner';
  savePicks.mockReset().mockResolvedValue(undefined);
  Object.assign(plan, { modifierIds: [], status: 'loading', saving: false, saveFailed: false });
  plan.load.mockReset().mockImplementation(async () => {
    plan.status = 'ready';
  });
  plan.fillEmpty.mockReset().mockImplementation(async (ids) => ids);
  plan.save.mockReset().mockImplementation((ids) => {
    plan.modifierIds = ids;
  });
});
afterEach(() => localStorage.clear());
describe('importing picks into the planner', () => {
  it('fills an empty saved build', async () => {
    const { importPicks, outcome } = useSeasonPicksImport();
    await importPicks(seasonTwo, current);
    expect(plan.fillEmpty).toHaveBeenCalledWith([pick]);
    expect(outcome.value).toEqual({ status: 'saved', picks: seasonTwo, build: 'filled' });
  });
  it('keeps a build another tab saved after the read and never writes unconditionally', async () => {
    plan.fillEmpty.mockResolvedValueOnce([other]);
    const { importPicks, outcome } = useSeasonPicksImport();
    await importPicks(seasonTwo, current);
    expect(plan.save).not.toHaveBeenCalled();
    expect(outcome.value).toMatchObject({ status: 'saved', build: 'kept' });
  });
  it('reports a rejected conditional write separately from the successful picks import', async () => {
    plan.fillEmpty.mockRejectedValueOnce(new Error('offline'));
    const { importPicks, outcome } = useSeasonPicksImport();
    await importPicks(seasonTwo, current);
    expect(outcome.value).toMatchObject({ status: 'saved', build: 'failed' });
  });
  it('keeps a different build until the player replaces it', async () => {
    plan.modifierIds = [other];
    const { importPicks, outcome, replaceBuild } = useSeasonPicksImport();
    await importPicks(seasonTwo, current);
    expect(plan.save).not.toHaveBeenCalled();
    expect(outcome.value).toMatchObject({ status: 'saved', build: 'kept' });
    await replaceBuild();
    expect(plan.save).toHaveBeenCalledWith([pick]);
    expect(outcome.value).toMatchObject({ build: 'filled' });
  });
  it('writes nothing when the build already matches', async () => {
    plan.modifierIds = [pick];
    const { importPicks, outcome } = useSeasonPicksImport();
    await importPicks(seasonTwo, current);
    expect(plan.save).not.toHaveBeenCalled();
    expect(outcome.value).toMatchObject({ build: 'same' });
  });
  it('never puts Season 1 picks in the Season 2 build', async () => {
    const { importPicks, outcome } = useSeasonPicksImport();
    await importPicks({ season: 1, ids: [pick] }, current);
    expect(savePicks).toHaveBeenCalledWith({ season: 1, ids: [pick] });
    expect(plan.load).not.toHaveBeenCalled();
    expect(outcome.value).toMatchObject({ status: 'saved', build: null });
  });
  it('does not treat a build it could not read as empty', async () => {
    plan.load.mockImplementation(async () => {
      plan.status = 'error';
    });
    const { importPicks, outcome } = useSeasonPicksImport();
    await importPicks(seasonTwo, current);
    expect(plan.save).not.toHaveBeenCalled();
    expect(outcome.value).toMatchObject({ status: 'saved', build: 'failed' });
  });
  it('waits for a load the planner already started', async () => {
    plan.load.mockResolvedValue(undefined);
    const { importPicks, outcome } = useSeasonPicksImport();
    const importing = importPicks(seasonTwo, current);
    await flushPromises();
    expect(outcome.value).toBeNull();
    Object.assign(plan, { modifierIds: [other], status: 'ready' });
    await importing;
    expect(outcome.value).toMatchObject({ build: 'kept' });
  });
  it('reports a failed save and leaves the build alone', async () => {
    savePicks.mockRejectedValue(new Error('offline'));
    const { importPicks, outcome } = useSeasonPicksImport();
    await importPicks(seasonTwo, current);
    expect(plan.load).not.toHaveBeenCalled();
    expect(outcome.value).toEqual({ status: 'failed' });
  });
  it('stops before the build when the player has moved on', async () => {
    const { importPicks, outcome } = useSeasonPicksImport();
    await importPicks(seasonTwo, () => false);
    expect(plan.load).not.toHaveBeenCalled();
    expect(outcome.value).toBeNull();
  });
  it('uses the browser’s build for a guest', async () => {
    user.id = null;
    const first = useSeasonPicksImport();
    await first.importPicks(seasonTwo, current);
    expect(first.outcome.value).toMatchObject({ build: 'filled' });
    const second = useSeasonPicksImport();
    await second.importPicks({ season: 2, ids: [other] }, current);
    expect(second.outcome.value).toMatchObject({ build: 'kept' });
    expect(plan.load).not.toHaveBeenCalled();
  });
});
