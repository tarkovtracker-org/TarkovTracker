// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, ref } from 'vue';
import { createAccountModifierPlan } from '@/features/seasonal-modifiers/accountModifierPlan';
import { liveModifierIds } from '@/features/seasonal-modifiers/modifierIds';
import {
  createModifierPlanRepository,
  readModifierPlanCandidate,
} from '@/features/seasonal-modifiers/modifierPlanStorage';
import { seasonTwoModifiersStorageKey } from '@/utils/storageKeys';
import type { SupabaseClient } from '@supabase/supabase-js';
let effects: ReturnType<typeof effectScope>;
const { prodigy: perk, deadline: drawback } = liveModifierIds;
function openAccount(owner = ref<string | null>('owner')) {
  const repo = {
    read: vi.fn<(id: string) => Promise<string[] | null>>().mockResolvedValue(null),
    initialize: vi
      .fn<(id: string, ids: string[]) => Promise<string[] | null>>()
      .mockImplementation(async (_id, ids) => ids),
    fillEmpty: vi.fn<(id: string, ids: string[]) => Promise<string[] | null>>(),
    save: vi.fn<(id: string, ids: string[]) => Promise<void>>().mockResolvedValue(undefined),
  };
  const plan = effects.run(() =>
    createAccountModifierPlan(owner, repo, readModifierPlanCandidate)
  )!;
  return { owner, repo, plan };
}
beforeEach(() => {
  effects = effectScope();
});
afterEach(() => {
  effects.stop();
  localStorage.clear();
});
describe('account modifier plans', () => {
  it('uses a guest plan only when no account plan exists, including an explicitly empty plan', async () => {
    localStorage.setItem(seasonTwoModifiersStorageKey(null), JSON.stringify([perk]));
    const { plan, repo } = openAccount();
    repo.read.mockResolvedValueOnce([]);
    await plan.load();
    expect(plan.modifierIds.value).toEqual([]);
    expect(repo.initialize).not.toHaveBeenCalled();
    await plan.load();
    expect(repo.initialize).toHaveBeenCalledWith('owner', [perk]);
    expect(plan.modifierIds.value).toEqual([perk]);
  });
  it('keeps the winning cloud plan if another browser creates it during import', async () => {
    localStorage.setItem(seasonTwoModifiersStorageKey(null), JSON.stringify([perk]));
    const { plan, repo } = openAccount();
    repo.initialize.mockResolvedValueOnce([drawback]);
    await plan.load();
    expect(plan.modifierIds.value).toEqual([drawback]);
  });
  it('shows the competing plan returned by a conditional import', async () => {
    const { plan, repo } = openAccount();
    await plan.load();
    repo.fillEmpty.mockResolvedValueOnce([drawback]);
    expect(await plan.fillEmpty([perk])).toEqual([drawback]);
    expect(plan.modifierIds.value).toEqual([drawback]);
    expect(repo.save).not.toHaveBeenCalled();
  });
  it('blocks stale reloads and duplicate imports during a conditional import', async () => {
    const { plan, repo } = openAccount();
    await plan.load();
    const result = Promise.withResolvers<string[]>();
    const stale = Promise.withResolvers<string[]>();
    repo.fillEmpty.mockReturnValueOnce(result.promise);
    repo.read.mockReturnValueOnce(stale.promise);
    const filling = plan.fillEmpty([perk]);
    const duplicate = plan.fillEmpty([drawback]);
    const loading = plan.load();
    result.resolve([perk]);
    await filling;
    stale.resolve([]);
    await loading;
    expect(plan.modifierIds.value).toEqual([perk]);
    expect(await duplicate).toBeNull();
    expect(repo.fillEmpty).toHaveBeenCalledTimes(1);
    expect(repo.read).toHaveBeenCalledTimes(1);
  });
  it('persists a clear after a slow conditional import finishes', async () => {
    const { plan, repo } = openAccount();
    let cloud: string[] = [];
    const update = Promise.withResolvers<undefined>();
    repo.read.mockImplementation(async () => cloud);
    repo.fillEmpty.mockImplementation(async (_owner, ids) => {
      await update.promise;
      if (!cloud.length) cloud = ids;
      return cloud;
    });
    repo.save.mockImplementation(async (_owner, ids) => {
      cloud = ids;
    });
    await plan.load();
    const filling = plan.fillEmpty([perk]);
    plan.save([drawback]);
    plan.save([]);
    await flushPromises();
    expect(repo.save).not.toHaveBeenCalled();
    update.resolve(undefined);
    expect(await filling).toBeNull();
    await flushPromises();
    expect(repo.save.mock.calls).toEqual([['owner', []]]);
    expect(cloud).toEqual([]);
    expect(plan.modifierIds.value).toEqual([]);
  });
  it('writes a queued edit even when the conditional import rejects', async () => {
    const { plan, repo } = openAccount();
    await plan.load();
    const result = Promise.withResolvers<string[]>();
    repo.fillEmpty.mockReturnValueOnce(result.promise);
    const filling = plan.fillEmpty([perk]);
    plan.save([drawback]);
    expect(repo.save).not.toHaveBeenCalled();
    result.reject(new Error('offline'));
    await expect(filling).rejects.toThrow('offline');
    await flushPromises();
    expect(repo.save).toHaveBeenCalledWith('owner', [drawback]);
    expect(plan.saving.value).toBe(false);
  });
  it('saves an edit queued behind an import once its owner returns, never as another account', async () => {
    const { owner, plan, repo } = openAccount();
    await plan.load();
    const importing = Promise.withResolvers<string[]>();
    repo.fillEmpty.mockReturnValueOnce(importing.promise);
    const filling = plan.fillEmpty([perk]);
    plan.save([drawback]);
    owner.value = 'other';
    importing.resolve([perk]);
    await filling;
    await plan.load();
    await flushPromises();
    expect(repo.save).not.toHaveBeenCalled();
    expect(plan.modifierIds.value).toEqual([]);
    owner.value = 'owner';
    repo.read.mockResolvedValueOnce([perk]);
    await plan.load();
    await flushPromises();
    expect(repo.save.mock.calls).toEqual([['owner', [drawback]]]);
    expect(plan.modifierIds.value).toEqual([drawback]);
  });
  it('replays a queued edit only after the earlier write for the same owner settles', async () => {
    const { owner, plan, repo } = openAccount();
    await plan.load();
    const earlier = Promise.withResolvers<undefined>();
    repo.save.mockReturnValueOnce(earlier.promise);
    plan.save([perk]);
    plan.save([drawback]);
    owner.value = 'other';
    owner.value = 'owner';
    await plan.load();
    await flushPromises();
    expect(repo.save.mock.calls).toEqual([['owner', [perk]]]);
    earlier.resolve(undefined);
    await flushPromises();
    expect(repo.save.mock.calls).toEqual([
      ['owner', [perk]],
      ['owner', [drawback]],
    ]);
    expect(plan.saving.value).toBe(false);
  });
  it('does not restore an imported plan over an edit made during its readback', async () => {
    const { plan, repo } = openAccount();
    await plan.load();
    const result = Promise.withResolvers<string[]>();
    repo.fillEmpty.mockReturnValueOnce(result.promise);
    const filling = plan.fillEmpty([perk]);
    plan.save([drawback]);
    result.resolve([perk]);
    expect(await filling).toBeNull();
    expect(plan.modifierIds.value).toEqual([drawback]);
  });
  it('prefers a legacy plan addressed to that owner, never a different owner’s plan', async () => {
    const { owner, plan, repo } = openAccount();
    localStorage.setItem(seasonTwoModifiersStorageKey('owner'), JSON.stringify([perk]));
    localStorage.setItem(seasonTwoModifiersStorageKey(null), JSON.stringify([drawback]));
    await plan.load();
    expect(plan.modifierIds.value).toEqual([perk]);
    owner.value = 'other';
    await plan.load();
    expect(repo.initialize).toHaveBeenLastCalledWith('other', [drawback]);
    expect(plan.modifierIds.value).toEqual([drawback]);
  });
  it('does not import or accept edits until the cloud load succeeds', async () => {
    localStorage.setItem(seasonTwoModifiersStorageKey(null), JSON.stringify([perk]));
    const { plan, repo } = openAccount();
    repo.read.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([drawback]);
    await plan.load();
    expect(plan.status.value).toBe('error');
    expect(repo.initialize).not.toHaveBeenCalled();
    plan.save([perk]);
    expect(repo.save).not.toHaveBeenCalled();
    await plan.load();
    expect(plan.status.value).toBe('ready');
    expect(plan.modifierIds.value).toEqual([drawback]);
  });
  it('ignores a stale read from an account that signed out before import', async () => {
    const { owner, plan, repo } = openAccount();
    const read = Promise.withResolvers<string[] | null>();
    repo.read.mockReturnValueOnce(read.promise);
    localStorage.setItem(seasonTwoModifiersStorageKey(null), JSON.stringify([perk]));
    const loading = plan.load();
    owner.value = 'other';
    repo.read.mockResolvedValueOnce([drawback]);
    await plan.load();
    read.resolve(null);
    await loading;
    expect(repo.initialize).not.toHaveBeenCalled();
    expect(plan.modifierIds.value).toEqual([drawback]);
  });
  it('serializes rapid edits, saves the final empty plan, and restores it in a fresh browser', async () => {
    const first = openAccount();
    await first.plan.load();
    const write = Promise.withResolvers<undefined>();
    first.repo.save.mockReturnValueOnce(write.promise);
    first.plan.save([perk]);
    first.plan.save([perk, drawback]);
    first.plan.save([]);
    expect(first.repo.save.mock.calls).toEqual([['owner', [perk]]]);
    write.resolve(undefined);
    await flushPromises();
    expect(first.repo.save.mock.calls).toEqual([
      ['owner', [perk]],
      ['owner', []],
    ]);
    const second = openAccount();
    localStorage.setItem(seasonTwoModifiersStorageKey(null), JSON.stringify([drawback]));
    second.repo.read.mockResolvedValueOnce(first.repo.save.mock.lastCall![1]);
    await second.plan.load();
    expect(second.plan.modifierIds.value).toEqual([]);
    expect(second.repo.initialize).not.toHaveBeenCalled();
  });
  it('retries the latest draft after a failed write and ignores stale results on account changes', async () => {
    const { owner, plan, repo } = openAccount();
    await plan.load();
    const write = Promise.withResolvers<undefined>();
    repo.save.mockReturnValueOnce(write.promise);
    plan.save([perk]);
    plan.save([drawback]);
    write.reject(new Error('offline'));
    await flushPromises();
    expect(plan.saveFailed.value).toBe(true);
    expect(plan.modifierIds.value).toEqual([drawback]);
    const retryWrite = Promise.withResolvers<undefined>();
    repo.save.mockReturnValueOnce(retryWrite.promise);
    const saving = plan.retrySave();
    expect(repo.save).toHaveBeenLastCalledWith('owner', [drawback]);
    owner.value = 'other';
    repo.read.mockResolvedValueOnce([perk]);
    await plan.load();
    retryWrite.reject(new Error('old account'));
    await saving;
    expect(plan.modifierIds.value).toEqual([perk]);
    expect(plan.saveFailed.value).toBe(false);
    expect(plan.saving.value).toBe(false);
  });
});
it('protects both an absent row and an empty row against a competing account write', async () => {
  const query = {
    upsert: vi.fn(() => query),
    update: vi.fn(() => query),
    eq: vi.fn(() => query),
    select: () => query,
    abortSignal: () => query,
    maybeSingle: vi
      .fn()
      .mockResolvedValueOnce({ data: { modifier_ids: [] } })
      .mockResolvedValueOnce({ data: { modifier_ids: [drawback] } }),
  };
  const client = { from: () => query } as unknown as SupabaseClient;
  const stored = await createModifierPlanRepository(() => client).fillEmpty('owner', [perk]);
  expect(query.upsert).toHaveBeenCalledWith(
    { user_id: 'owner', modifier_ids: [perk] },
    { onConflict: 'user_id', ignoreDuplicates: true }
  );
  expect(query.update).toHaveBeenCalledWith({ modifier_ids: [perk] });
  expect(query.eq).toHaveBeenCalledWith('modifier_ids', '{}');
  expect(stored).toEqual([drawback]);
});
describe('plans saved with preview IDs', () => {
  const saved = ['preview:untar-control:prodigy', 'preview:untar-control:deadline'];
  it('imports a guest plan as live IDs and skips unrelated values', () => {
    localStorage.setItem(
      seasonTwoModifiersStorageKey(null),
      JSON.stringify([...saved, perk, 'not-a-modifier', 7])
    );
    expect(readModifierPlanCandidate('owner')).toEqual([perk, drawback]);
  });
  it.each([
    ['maps a stored account plan', { modifier_ids: saved }, [perk, drawback]],
    ['keeps an explicitly empty plan', { modifier_ids: [] }, []],
    ['reports a plan that was never saved', null, null],
  ])('%s without writing it back', async (_label, data, expected) => {
    const query = {
      select: () => query,
      eq: () => query,
      abortSignal: () => query,
      maybeSingle: async () => ({ data, error: null }),
      upsert: vi.fn(),
    };
    const client = { from: () => query } as unknown as SupabaseClient;
    expect(await createModifierPlanRepository(() => client).read('owner')).toEqual(expected);
    expect(query.upsert).not.toHaveBeenCalled();
  });
});
