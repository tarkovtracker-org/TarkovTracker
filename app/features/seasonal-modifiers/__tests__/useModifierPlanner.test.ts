// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, reactive, ref, unref } from 'vue';
import { createAccountModifierPlan } from '@/features/seasonal-modifiers/accountModifierPlan';
import { liveModifierIds } from '@/features/seasonal-modifiers/modifierIds';
import { useModifierPlanner } from '@/features/seasonal-modifiers/useModifierPlanner';
import { seasonTwoModifiersStorageKey } from '@/utils/storageKeys';
import type { ModifierDisplay } from '@/features/seasonal-modifiers/planner';
const modifier = (id: string, netCost: number): ModifierDisplay => ({
  id,
  name: id,
  effect: '',
  netCost,
  category: 'skills',
});
const perk = modifier('perk', 5);
const drawback = modifier('drawback', -5);
const replacement = modifier('replacement', 3);
function openPlanner(
  owner = ref<string | null>(null),
  catalog = ref([perk, drawback]),
  read?: () => Promise<string[] | null>
) {
  let planner!: ReturnType<typeof useModifierPlanner>;
  const cloud = new Map<string, string[]>();
  const wrapper = mount(
    defineComponent({
      setup() {
        const account = reactive(
          createAccountModifierPlan(
            owner,
            {
              read: read ?? (async (id) => cloud.get(id) ?? null),
              initialize: async () => null,
              fillEmpty: async () => null,
              save: async (id, picks) => {
                cloud.set(id, picks);
              },
            },
            () => []
          )
        );
        planner = useModifierPlanner(
          computed(() => catalog.value),
          owner,
          account
        );
        return () => null;
      },
    })
  );
  return { ...planner, close: () => wrapper.unmount() };
}
function toggle(planner: ReturnType<typeof useModifierPlanner>, item: ModifierDisplay) {
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.addEventListener('change', (event) => planner.toggle(item, event), { once: true });
  input.dispatchEvent(new Event('change'));
}
const renamed = (item: ModifierDisplay, names: Record<string, string>, locale: string) => ({
  ...item,
  name: names[locale]!,
});
describe('seasonal modifier selection persistence', () => {
  beforeEach(() => localStorage.clear());
  it('isolates shared selections, edits and resets from personal picks', () => {
    const planner = openPlanner();
    toggle(planner, perk);
    planner.sharedIds.value = [drawback.id];
    expect([...planner.selected.value]).toEqual([drawback.id]);
    toggle(planner, perk);
    expect(planner.net.value).toBe(0);
    planner.clear();
    expect(planner.selected.value.size).toBe(0);
    planner.sharedIds.value = null;
    expect([...planner.selected.value]).toEqual([perk.id]);
    planner.close();
  });
  it('keeps a shared build usable when the account plan cannot load', async () => {
    const planner = openPlanner(ref('user'), undefined, () => Promise.reject(new Error('offline')));
    await flushPromises();
    expect(planner.status.value).toBe('error');
    planner.sharedIds.value = [];
    expect(planner.status.value).toBe('ready');
    toggle(planner, perk);
    expect([...planner.selected.value]).toEqual([perk.id]);
    planner.sharedIds.value = null;
    expect(planner.status.value).toBe('error');
    planner.close();
  });
  it('does not report a failed personal save on a shared build', () => {
    const planner = openPlanner();
    const write = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    toggle(planner, perk);
    write.mockRestore();
    expect(planner.saveFailed.value).toBe(true);
    planner.sharedIds.value = [];
    expect(planner.saveFailed.value).toBe(false);
    planner.close();
  });
  it('drops a blocked-pick message when leaving the shared build', async () => {
    const costly = modifier('costly', 6);
    const planner = openPlanner(undefined, ref([perk, drawback, costly]));
    planner.sharedIds.value = [perk.id];
    await nextTick();
    toggle(planner, costly);
    expect(planner.blocked.value?.name).toBe(costly.name);
    planner.sharedIds.value = null;
    await nextTick();
    expect(planner.blocked.value).toBeNull();
    planner.close();
  });
  it('keeps selections, budget and suggestion when the displayed language changes', () => {
    const locale = ref('en');
    const catalog = computed(() => [
      renamed(perk, { en: 'Prodigy', de: 'Wunderkind' }, locale.value),
      renamed(drawback, { en: 'Deadline', de: 'Stichtag' }, locale.value),
    ]);
    const planner = openPlanner(undefined, catalog);
    toggle(planner, catalog.value[0]!);
    const before = { net: planner.net.value, closest: planner.suggestion.value.closest };
    locale.value = 'de';
    expect(planner.suggestion.value.additions.map((item) => item.name)).toEqual(['Stichtag']);
    expect([...unref(planner.selected)]).toEqual([perk.id]);
    expect({ net: planner.net.value, closest: planner.suggestion.value.closest }).toEqual(before);
    planner.close();
  });
  it('shows the blocked pick in the current language and survives its removal', () => {
    const locale = ref('en');
    const removed = ref(false);
    const big = modifier('big', 9);
    const catalog = computed(() => [
      ...(removed.value ? [] : [renamed(big, { en: 'Big', de: 'Gross' }, locale.value)]),
      modifier('small', -4),
    ]);
    const planner = openPlanner(undefined, catalog);
    toggle(planner, big);
    expect(planner.blocked.value).toEqual({ name: 'Big', attempted: 9, minimum: 5 });
    locale.value = 'de';
    expect(planner.blocked.value).toEqual({ name: 'Gross', attempted: 9, minimum: 5 });
    removed.value = true;
    expect(planner.blocked.value).toBeNull();
    removed.value = false;
    expect(planner.blocked.value?.name).toBe('Gross');
    planner.clear();
    expect(planner.blocked.value).toBeNull();
    planner.close();
  });
  it('restores picks when revisiting before the catalog is available', () => {
    const first = openPlanner();
    toggle(first, perk);
    first.applySuggestion();
    first.close();
    const catalog = ref<ModifierDisplay[]>([]);
    const reopened = openPlanner(undefined, catalog);
    expect([...unref(reopened.selected)]).toEqual([]);
    catalog.value = [perk, drawback];
    expect([...unref(reopened.selected)]).toEqual([perk.id, drawback.id]);
    expect(reopened.net.value).toBe(0);
    reopened.close();
  });
  it('restores only current modifiers and remembers deselection and Clear all', () => {
    const first = openPlanner();
    toggle(first, perk);
    first.applySuggestion();
    first.close();
    const catalog = ref([drawback, replacement]);
    const second = openPlanner(undefined, catalog);
    expect([...unref(second.selected)]).toEqual([drawback.id]);
    toggle(second, drawback);
    toggle(second, replacement);
    second.close();
    const third = openPlanner(undefined, catalog);
    expect([...unref(third.selected)]).toEqual([replacement.id]);
    third.clear();
    third.close();
    const fourth = openPlanner();
    expect([...unref(fourth.selected)]).toEqual([]);
    fourth.close();
  });
  it('keeps plans separate when switching accounts and returning as a guest', async () => {
    const owner = ref<string | null>(null);
    const planner = openPlanner(owner);
    toggle(planner, drawback);
    owner.value = 'account-a';
    await flushPromises();
    expect([...unref(planner.selected)]).toEqual([]);
    toggle(planner, perk);
    owner.value = 'account-b';
    await flushPromises();
    expect([...unref(planner.selected)]).toEqual([]);
    owner.value = 'account-a';
    await flushPromises();
    expect([...unref(planner.selected)]).toEqual([perk.id]);
    owner.value = null;
    expect([...unref(planner.selected)]).toEqual([drawback.id]);
    planner.close();
  });
  it('updates an open planner when another tab clears its saved plan', () => {
    const key = seasonTwoModifiersStorageKey(null);
    const planner = openPlanner();
    toggle(planner, drawback);
    localStorage.removeItem(key);
    window.dispatchEvent(new StorageEvent('storage', { key, storageArea: localStorage }));
    expect([...unref(planner.selected)]).toEqual([]);
    planner.close();
  });
  it('warns when a selection fails to save and retries the same picks', () => {
    const key = seasonTwoModifiersStorageKey(null);
    const planner = openPlanner();
    vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('Storage full', 'QuotaExceededError');
    });
    toggle(planner, drawback);
    expect(planner.saveFailed.value).toBe(true);
    expect([...unref(planner.selected)]).toEqual([drawback.id]);
    expect(localStorage.getItem(key)).toBeNull();
    window.dispatchEvent(new StorageEvent('storage', { key, storageArea: localStorage }));
    expect(planner.saveFailed.value).toBe(true);
    expect([...unref(planner.selected)]).toEqual([drawback.id]);
    planner.retrySave();
    expect(planner.saveFailed.value).toBe(false);
    expect(localStorage.getItem(key)).toBe(JSON.stringify([drawback.id]));
    planner.close();
  });
  it('keeps a failed guest save retryable across sign-in and sign-out', async () => {
    const key = seasonTwoModifiersStorageKey(null);
    const owner = ref<string | null>(null);
    const planner = openPlanner(owner);
    toggle(planner, perk);
    vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('Storage full', 'QuotaExceededError');
    });
    toggle(planner, drawback);
    expect(planner.saveFailed.value).toBe(true);
    expect(localStorage.getItem(key)).toBe(JSON.stringify([perk.id]));
    owner.value = 'user-1';
    await flushPromises();
    expect(planner.saveFailed.value).toBe(false);
    owner.value = null;
    expect([...planner.selected.value]).toEqual([perk.id, drawback.id]);
    expect(planner.saveFailed.value).toBe(true);
    planner.retrySave();
    expect(localStorage.getItem(key)).toBe(JSON.stringify([perk.id, drawback.id]));
    expect(planner.saveFailed.value).toBe(false);
    planner.close();
  });
  it('lets users retry a failed Clear all with the current plan empty', () => {
    const key = seasonTwoModifiersStorageKey(null);
    const planner = openPlanner();
    toggle(planner, drawback);
    vi.spyOn(localStorage, 'removeItem').mockImplementationOnce(() => {
      throw new DOMException('Storage unavailable', 'SecurityError');
    });
    planner.clear();
    expect(planner.saveFailed.value).toBe(true);
    expect([...unref(planner.selected)]).toEqual([]);
    expect(localStorage.getItem(key)).toBe(JSON.stringify([drawback.id]));
    planner.retrySave();
    expect(planner.saveFailed.value).toBe(false);
    expect(localStorage.getItem(key)).toBeNull();
    planner.close();
  });
});
const excluding = (id: string, netCost: number, ...excludes: string[]) => ({
  ...modifier(id, netCost),
  excludes,
});
describe('exclusions', () => {
  beforeEach(() => localStorage.clear());
  const lucky = excluding('lucky', 1, 'unlucky');
  const unlucky = excluding('unlucky', -1, 'lucky');
  it('refuses an incompatible pick, names the conflict and allows it once resolved', () => {
    const planner = openPlanner(undefined, ref([lucky, unlucky, drawback]));
    toggle(planner, lucky);
    expect([...planner.blockedIds.value]).toEqual(['unlucky']);
    toggle(planner, unlucky);
    expect([...planner.selected.value]).toEqual(['lucky']);
    expect(planner.blocked.value).toEqual({ name: 'unlucky', conflicts: ['lucky'] });
    toggle(planner, lucky);
    toggle(planner, unlucky);
    expect([...planner.selected.value]).toEqual(['unlucky']);
    planner.close();
  });
  it('never suggests or counts on an incompatible drawback', () => {
    const planner = openPlanner(undefined, ref([excluding('costly', 5, 'drawback'), drawback]));
    toggle(planner, excluding('costly', 5, 'drawback'));
    expect(planner.blocked.value).toEqual({ name: 'costly', attempted: 5, minimum: 5 });
    toggle(planner, drawback);
    expect(planner.suggestion.value.additions).toEqual([]);
    planner.close();
  });
  it('refuses a small drawback that rules out the only one covering the build', () => {
    const large = excluding('large', -5, 'little');
    const little = excluding('little', -1, 'large');
    const planner = openPlanner(undefined, ref([perk, large, little]));
    toggle(planner, perk);
    toggle(planner, little);
    expect(planner.blocked.value).toEqual({ name: 'little', attempted: 4, minimum: 4 });
    toggle(planner, large);
    expect(planner.net.value).toBe(0);
    planner.close();
  });
  it('opens a saved preview plan with now-incompatible picks and lets the user repair it', () => {
    const { lucky: luckyId, unlucky: unluckyId } = liveModifierIds;
    const saved = ['preview:untar-control:lucky', 'preview:untar-control:unlucky'];
    localStorage.setItem(seasonTwoModifiersStorageKey(null), JSON.stringify(saved));
    const live = [excluding(luckyId, 1, unluckyId), excluding(unluckyId, -1, luckyId)];
    const planner = openPlanner(undefined, ref(live));
    expect([...planner.selected.value]).toEqual([luckyId, unluckyId]);
    expect(planner.conflicts.value).toEqual([live]);
    toggle(planner, live[0]!);
    expect(planner.conflicts.value).toEqual([]);
    expect(localStorage.getItem(seasonTwoModifiersStorageKey(null))).toBe(
      JSON.stringify([unluckyId])
    );
    planner.close();
  });
  it('still accepts drawbacks when a rebalanced saved plan is over budget', () => {
    const catalog = [modifier('owned', 9), modifier('small', -2)];
    localStorage.setItem(seasonTwoModifiersStorageKey(null), JSON.stringify(['owned']));
    const planner = openPlanner(undefined, ref(catalog));
    toggle(planner, catalog[1]!);
    expect(planner.net.value).toBe(7);
    planner.close();
  });
});
