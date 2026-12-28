import { mountSuspended } from '@nuxt/test-utils/runtime';
import { expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, shallowRef } from 'vue';
import { useMarketSnapshot } from '@/composables/useMarketSnapshot';
import { tarkovApiFetch } from '@/utils/tarkovApiFetch';
import type { GameMode } from '@/utils/constants';
vi.mock('@/utils/tarkovApiFetch', () => ({ tarkovApiFetch: vi.fn() }));
const response = (price: number) => ({
  data: { flea: {}, items: [{ id: 'item', avg24hPrice: price }], barters: [], crafts: [] },
});
it('never shows one mode prices for another, including when a load fails', async () => {
  const mode = shallowRef<GameMode>('pvp');
  const pve = Promise.withResolvers<ReturnType<typeof response>>();
  vi.mocked(tarkovApiFetch).mockResolvedValueOnce(response(100)).mockReturnValueOnce(pve.promise);
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        const { snapshot, status } = useMarketSnapshot(() => mode.value);
        return () => h('div', `${status.value} ${snapshot.value?.items[0]?.avg24hPrice ?? 'none'}`);
      },
    })
  );
  try {
    await vi.waitFor(() => expect(wrapper.text()).toBe('success 100'));
    expect(tarkovApiFetch).toHaveBeenLastCalledWith(
      '/api/tarkov/market',
      expect.objectContaining({ query: { gameMode: 'regular' } })
    );
    mode.value = 'pve';
    await nextTick();
    expect(wrapper.text()).toBe('pending none');
    expect(tarkovApiFetch).toHaveBeenLastCalledWith(
      '/api/tarkov/market',
      expect.objectContaining({ query: { gameMode: 'pve' } })
    );
    pve.reject(new Error('unavailable'));
    await vi.waitFor(() => expect(wrapper.text()).toBe('error none'));
  } finally {
    wrapper.unmount();
  }
});
it('keeps the current prices while the same mode refreshes', async () => {
  const next = Promise.withResolvers<ReturnType<typeof response>>();
  vi.mocked(tarkovApiFetch).mockResolvedValueOnce(response(100)).mockReturnValueOnce(next.promise);
  let reload = async () => {};
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        const { snapshot, status, refresh } = useMarketSnapshot(() => 'pvp');
        reload = refresh;
        return () => h('div', `${status.value} ${snapshot.value?.items[0]?.avg24hPrice ?? 'none'}`);
      },
    })
  );
  try {
    await vi.waitFor(() => expect(wrapper.text()).toBe('success 100'));
    const reloading = reload();
    await nextTick();
    expect(wrapper.text()).toBe('pending 100');
    next.resolve(response(200));
    await reloading;
    await vi.waitFor(() => expect(wrapper.text()).toBe('success 200'));
  } finally {
    wrapper.unmount();
  }
});
