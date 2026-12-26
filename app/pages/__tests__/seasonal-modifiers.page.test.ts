// @vitest-environment nuxt
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { ref } from 'vue';
import ModifierBoards from '@/features/seasonal-modifiers/ModifierBoards.vue';
import ModifierSeasonHeader from '@/features/seasonal-modifiers/ModifierSeasonHeader.vue';
import SeasonalModifiersPage from '@/pages/resources/seasonal-modifiers.vue';
import archive from '@/server/utils/kordBreach.json';
const perk = {
  id: 'preview:untar-control:prodigy',
  name: 'p name',
  description: 'p desc',
  points: -4,
};
const preview = {
  season: { data: { perks: { common: [], personal: [perk] } } },
  season_en: { data: { 'p name': 'Prodigy', 'p desc': 'x' } },
};
mockNuxtImport('useLazyFetch', () => (url: string) => ({
  data: ref(url.endsWith('kord-breach') ? archive : preview),
  status: ref('success'),
  execute: async () => {},
}));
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
    expect(shown()).toBe(1);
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
