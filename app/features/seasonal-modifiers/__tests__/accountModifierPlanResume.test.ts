// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { effectScope, ref } from 'vue';
import { createAccountModifierPlan } from '@/features/seasonal-modifiers/accountModifierPlan';
import { liveModifierIds } from '@/features/seasonal-modifiers/modifierIds';
const { prodigy: perk, deadline: drawback } = liveModifierIds;
function open() {
  const owner = ref<string | null>('owner');
  let cloud: string[] = [];
  const repo = {
    read: vi.fn(async (_o: string): Promise<string[] | null> => cloud),
    initialize: vi.fn(async (_o: string, ids: string[]): Promise<string[] | null> => ids),
    fillEmpty: vi.fn<(o: string, ids: string[]) => Promise<string[] | null>>(),
    save: vi.fn(async (_o: string, ids: string[]) => void (cloud = ids)),
  };
  const plan = effectScope().run(() => createAccountModifierPlan(owner, repo, () => []))!;
  return { owner, repo, plan, get: () => cloud, set: (ids: string[]) => (cloud = ids) };
}
describe('account plan writes across an account change', () => {
  it('restores a failed draft without saving it over a newer cloud plan', async () => {
    const { owner, repo, plan, get, set } = open();
    await plan.load();
    repo.save.mockRejectedValueOnce(new Error('offline'));
    plan.save([perk]);
    await flushPromises();
    owner.value = null;
    set([drawback]); // edited on another device
    owner.value = 'owner';
    await plan.load();
    await flushPromises();
    expect(get()).toEqual([drawback]);
    expect(plan.modifierIds.value).toEqual([perk]);
    expect(plan.saveFailed.value).toBe(true);
    plan.retrySave();
    await flushPromises();
    expect(get()).toEqual([perk]);
  });
  it('keeps a clear when an import from before an account round trip finishes late', async () => {
    const { owner, repo, plan, get, set } = open();
    await plan.load();
    const gate = Promise.withResolvers<undefined>();
    repo.fillEmpty.mockImplementation(async (_o, ids) => {
      await gate.promise;
      if (!get().length) set(ids);
      return get();
    });
    const filling = plan.fillEmpty([perk]);
    owner.value = 'other';
    owner.value = 'owner';
    await plan.load();
    plan.save([drawback]);
    plan.save([]);
    await flushPromises();
    gate.resolve(undefined);
    await filling;
    await flushPromises();
    expect(get()).toEqual([]);
  });
});
