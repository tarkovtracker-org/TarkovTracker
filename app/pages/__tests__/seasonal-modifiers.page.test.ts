// @vitest-environment nuxt
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { beforeEach, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import ModifierArchivePicks from '@/features/seasonal-modifiers/ModifierArchivePicks.vue';
import ModifierBoards from '@/features/seasonal-modifiers/ModifierBoards.vue';
import { liveModifierIds } from '@/features/seasonal-modifiers/modifierIds';
import ModifierSeasonHeader from '@/features/seasonal-modifiers/ModifierSeasonHeader.vue';
import { useSeasonPicksStore } from '@/features/seasonal-modifiers/seasonPicksStore';
import SeasonalModifiersPage from '@/pages/resources/seasonal-modifiers.vue';
import archive from '@/server/utils/kordBreach.json';
import { STORAGE_KEYS } from '@/utils/storageKeys';
const { copyToClipboard, fetchCatalog } = vi.hoisted(() => ({
  copyToClipboard: vi.fn(),
  fetchCatalog: vi.fn(),
}));
vi.mock('@/composables/useCopyToClipboard', () => ({
  useCopyToClipboard: () => ({ copyToClipboard }),
}));
vi.mock('@/utils/tarkovApiFetch', async (original) => ({
  ...(await original<typeof import('@/utils/tarkovApiFetch')>()),
  tarkovApiFetch: fetchCatalog,
}));
mockNuxtImport('useLazyFetch', () => () => ({
  data: ref(archive),
  status: ref('success'),
  execute: async () => {},
}));
const { lucky, unlucky, prodigy } = liveModifierIds;
const perk = (id: string, name: string, points: number, excludes: string[] = []) => ({
  id,
  type: 'personal',
  name,
  description: 'Effect',
  points,
  mutuallyExclusiveSeasonalPerkIds: excludes,
  effects: [],
});
beforeEach(() => {
  localStorage.clear();
  clearNuxtData();
  fetchCatalog.mockReset().mockResolvedValue({
    data: {
      seasonalPerks: [
        perk(prodigy, 'Prodigy', -3),
        perk(lucky, 'Lucky', -1, [unlucky]),
        perk(unlucky, 'Unlucky', 1),
      ],
    },
  });
});
it('loads the live Seasonal catalog and flags incompatible picks from an old shared link', async () => {
  const wrapper = await mountSuspended(SeasonalModifiersPage, {
    route: '/resources/seasonal-modifiers?untar=lucky,unlucky',
  });
  try {
    await flushPromises();
    expect(fetchCatalog).toHaveBeenCalledWith(
      '/api/tarkov/editions',
      expect.objectContaining({ query: { gameMode: 'pvp-season', cacheBust: undefined } })
    );
    expect(wrapper.findComponent(ModifierBoards).props('selected')).toEqual(
      new Set([lucky, unlucky])
    );
    expect(wrapper.text()).toContain('Lucky + Unlucky');
    expect(wrapper.text()).not.toContain('Provisional');
  } finally {
    wrapper.unmount();
  }
});
it('ignores empty and malformed values in a shared link', async () => {
  const wrapper = await mountSuspended(SeasonalModifiersPage, {
    route: '/resources/seasonal-modifiers?untar=,No%20such!',
  });
  try {
    await flushPromises();
    const { perks, drawbacks } = wrapper.findComponent(ModifierBoards).props('visible');
    expect([...perks, ...drawbacks]).toHaveLength(3);
  } finally {
    wrapper.unmount();
  }
});
it('reports an unavailable catalog', async () => {
  fetchCatalog.mockRejectedValue(new Error('offline'));
  const wrapper = await mountSuspended(SeasonalModifiersPage, {
    route: '/resources/seasonal-modifiers',
  });
  try {
    await flushPromises();
    expect(wrapper.text()).toContain('temporarily unavailable');
  } finally {
    wrapper.unmount();
  }
});
it('opens a shared Season 1 link in the archive with only its picks', async () => {
  const picks = archive.filter((row) => row.points !== null).slice(0, 2);
  const kord = picks.map((row) => row.id).join(',');
  const wrapper = await mountSuspended(SeasonalModifiersPage, {
    route: `/resources/seasonal-modifiers?kord=${kord},unknown`,
  });
  try {
    await flushPromises();
    const boards = wrapper.findComponent(ModifierBoards);
    const { perks, drawbacks } = boards.props('visible');
    expect(boards.props('selected')).toEqual(new Set(picks.map((row) => row.id)));
    expect([...perks, ...drawbacks]).toHaveLength(2);
    expect(wrapper.text()).toContain('Shared Season 1 modifiers');
  } finally {
    wrapper.unmount();
  }
});
it('highlights and shares the Season 1 picks of the player', async () => {
  const id = archive.find((row) => row.points !== null)!.id;
  const wrapper = await mountSuspended(SeasonalModifiersPage, {
    route: '/resources/seasonal-modifiers',
  });
  try {
    wrapper.findComponent(ModifierSeasonHeader).vm.$emit('update:archive', true);
    await flushPromises();
    expect(wrapper.text()).toContain('to highlight your Season 1 picks');
    localStorage.setItem(
      STORAGE_KEYS.guestSeasonPicks,
      JSON.stringify([{ season: 1, modifier_ids: [id] }])
    );
    await useSeasonPicksStore().load();
    await flushPromises();
    expect(wrapper.text()).toContain('Your Season 1 picks are highlighted.');
    expect(wrapper.findComponent(ModifierBoards).props('selected')).toEqual(new Set([id]));
    await wrapper.findComponent(ModifierArchivePicks).get('button').trigger('click');
    expect(copyToClipboard).toHaveBeenCalledExactlyOnceWith(
      new URL(`/resources/seasonal-modifiers?kord=${id}`, location.origin).href,
      { revealValue: false }
    );
  } finally {
    wrapper.unmount();
  }
});
it('keeps the Season 1 list full when navigation opens an unknown shared build', async () => {
  const wrapper = await mountSuspended(SeasonalModifiersPage, {
    route: '/resources/seasonal-modifiers',
  });
  const shown = () => {
    const boards = wrapper.findComponent(ModifierBoards);
    if (!boards.exists()) return null;
    const { perks, drawbacks } = boards.props('visible');
    return perks.length + drawbacks.length;
  };
  try {
    await flushPromises();
    expect(shown()).toBe(3);
    wrapper.findComponent(ModifierSeasonHeader).vm.$emit('update:archive', true);
    await flushPromises();
    const full = archive.filter((row) => row.points !== null).length;
    expect(shown()).toBe(full);
    await useRouter().push('/resources/seasonal-modifiers?untar=unknown_modifier');
    await flushPromises();
    expect(shown()).toBe(full);
    wrapper.findComponent(ModifierSeasonHeader).vm.$emit('update:archive', false);
    await flushPromises();
    expect(shown()).not.toBe(full);
  } finally {
    wrapper.unmount();
  }
});
