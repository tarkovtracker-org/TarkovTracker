import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, shallowRef } from 'vue';
import { useAchievements } from '@/features/profile/useAchievements';
import { tarkovApiFetch } from '@/utils/tarkovApiFetch';
import type { GameMode } from '@/utils/constants';
mockNuxtImport('useI18n', () => () => ({ locale: { value: 'en' } }));
vi.mock('@/stores/useMetadata', () => ({ useMetadataStore: () => ({}) }));
vi.mock('@/utils/tarkovApiFetch', () => ({ tarkovApiFetch: vi.fn() }));
const dataWithAchievement = (name: string) => ({
  data: {
    achievements: [{ id: '6512ea46f7a078264a4376e4', name, description: '', rarity: 'rare' }],
  },
});
it('hides the previous mode catalogue while the next mode loads', async () => {
  const mode = shallowRef<GameMode>('pvp');
  const pve = Promise.withResolvers<ReturnType<typeof dataWithAchievement>>();
  vi.mocked(tarkovApiFetch)
    .mockResolvedValueOnce(dataWithAchievement('PvP achievement'))
    .mockReturnValueOnce(pve.promise);
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        const { achievements } = useAchievements(() => mode.value);
        return () => h('div', achievements.value.map(({ name }) => name).join(' '));
      },
    })
  );
  try {
    await vi.waitFor(() => expect(wrapper.text()).toBe('PvP achievement'));
    mode.value = 'pve';
    await nextTick();
    expect(wrapper.text()).toBe('');
    expect(tarkovApiFetch).toHaveBeenLastCalledWith(
      '/api/tarkov/achievements',
      expect.objectContaining({ query: expect.objectContaining({ gameMode: 'pve' }) })
    );
    pve.resolve(dataWithAchievement('PvE achievement'));
    await vi.waitFor(() => expect(wrapper.text()).toBe('PvE achievement'));
  } finally {
    pve.resolve(dataWithAchievement('PvE achievement'));
    wrapper.unmount();
  }
});
it('keeps the selected mode when a prior request finishes late', async () => {
  const mode = shallowRef<GameMode>('pvp');
  const pvp = Promise.withResolvers<ReturnType<typeof dataWithAchievement>>();
  vi.mocked(tarkovApiFetch)
    .mockReturnValueOnce(pvp.promise)
    .mockResolvedValueOnce(dataWithAchievement('PvE achievement'));
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        const { achievements } = useAchievements(() => mode.value);
        return () => h('div', achievements.value.map(({ name }) => name).join(' '));
      },
    })
  );
  try {
    await vi.waitFor(() =>
      expect(tarkovApiFetch).toHaveBeenLastCalledWith(
        '/api/tarkov/achievements',
        expect.objectContaining({ query: expect.objectContaining({ gameMode: 'regular' }) })
      )
    );
    mode.value = 'pve';
    await vi.waitFor(() => expect(wrapper.text()).toBe('PvE achievement'));
    pvp.resolve(dataWithAchievement('PvP achievement'));
    await flushPromises();
    expect(wrapper.text()).toBe('PvE achievement');
  } finally {
    pvp.resolve(dataWithAchievement('PvP achievement'));
    wrapper.unmount();
  }
});
