import { mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import AppInitialization from '@/components/AppInitialization.client.vue';
const progressReady = ref(false);
const traderCatalogForMode = vi.hoisted(() => vi.fn(() => null));
vi.mock('@/composables/useAppInitialization', () => ({
  useAppInitialization: () => progressReady,
}));
vi.mock('@/stores/useMetadata', () => ({ useMetadataStore: () => ({}) }));
vi.mock('@/stores/useTarkov', () => ({ useTarkovStore: () => ({ currentGameMode: 'pvp' }) }));
vi.mock('@/utils/traderProgress', () => ({
  traderCatalogForMode,
  eligibleLoyaltyOverrides: vi.fn(),
}));
describe('AppInitialization', () => {
  it('exposes progress readiness without unblocking startup work too early', async () => {
    const wrapper = await mountSuspended(AppInitialization);
    try {
      const marker = wrapper.get('[data-progress-ready]');
      expect(marker.attributes('hidden')).toBeDefined();
      expect(marker.attributes('data-progress-ready')).toBe('false');
      expect(traderCatalogForMode).not.toHaveBeenCalled();
      progressReady.value = true;
      await nextTick();
      expect(marker.attributes('data-progress-ready')).toBe('true');
      expect(traderCatalogForMode).toHaveBeenCalledOnce();
      progressReady.value = false;
      await nextTick();
      expect(marker.attributes('data-progress-ready')).toBe('false');
      expect(traderCatalogForMode).toHaveBeenCalledOnce();
    } finally {
      wrapper.unmount();
    }
  });
});
