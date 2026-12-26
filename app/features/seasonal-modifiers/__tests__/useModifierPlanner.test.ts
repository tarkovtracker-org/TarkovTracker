// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, reactive, ref, unref } from 'vue';
import { createAccountModifierPlan } from '@/features/seasonal-modifiers/accountModifierPlan';
import { previewModifiers } from '@/features/seasonal-modifiers/seasonTwo';
import { useModifierPlanner } from '@/features/seasonal-modifiers/useModifierPlanner';
import { seasonTwoModifiersStorageKey } from '@/utils/storageKeys';
import type { ModifierDisplay } from '@/features/seasonal-modifiers/planner';
import type { SeasonPreview } from '@/types/seasonPreview';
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
const perkId = (slug: string) => `preview:untar-control:${slug}`;
const localizedPreview = {
  season: {
    data: {
      perks: {
        common: [],
        personal: [
          { id: perkId('prodigy'), name: 'p name', description: 'p desc', points: -4 },
          { id: perkId('deadline'), name: 'd name', description: 'd desc', points: 4 },
        ],
      },
    },
  },
  season_en: { data: { 'p name': 'Prodigy', 'p desc': 'x', 'd name': 'Deadline', 'd desc': 'y' } },
  season_de: { data: { 'p name': 'Wunderkind', 'd name': 'Stichtag' } },
} as unknown as SeasonPreview;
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
    const catalog = computed(() => previewModifiers(localizedPreview, locale.value));
    const planner = openPlanner(undefined, catalog);
    toggle(planner, catalog.value[0]!);
    expect(catalog.value.map((item) => item.name)).toEqual(['Prodigy', 'Deadline']);
    const before = { net: planner.net.value, suggestion: planner.suggestion.value.closest };
    locale.value = 'de-DE';
    expect(catalog.value.map((item) => item.name)).toEqual(['Wunderkind', 'Stichtag']);
    expect([...unref(planner.selected)]).toEqual([perkId('prodigy')]);
    expect({ net: planner.net.value, suggestion: planner.suggestion.value.closest }).toEqual(
      before
    );
    locale.value = 'en';
    expect([...unref(planner.selected)]).toEqual([perkId('prodigy')]);
    planner.close();
  });
  it('shows the blocked pick in the current language and survives its removal', () => {
    const preview = {
      season: {
        data: {
          perks: {
            common: [],
            personal: [
              { id: perkId('big'), name: 'b name', description: 'b desc', points: -9 },
              { id: perkId('small'), name: 's name', description: 's desc', points: 4 },
            ],
          },
        },
      },
      season_en: { data: { 'b name': 'Big', 'b desc': 'x', 's name': 'Small', 's desc': 'y' } },
      season_de: { data: { 'b name': 'Gross', 's name': 'Klein' } },
    } as unknown as SeasonPreview;
    const locale = ref('en');
    const removed = ref(false);
    const catalog = computed(() =>
      previewModifiers(preview, locale.value).filter(
        (item) => !(removed.value && item.id.endsWith('big'))
      )
    );
    const planner = openPlanner(undefined, catalog);
    toggle(planner, previewModifiers(preview, 'en')[0]!);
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
