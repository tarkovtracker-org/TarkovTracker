import { API_GAME_MODES } from '@/utils/constants';
import { tarkovApiFetch } from '@/utils/tarkovApiFetch';
import type { MarketSnapshot } from '@/types/market';
import type { GameMode } from '@/utils/constants';
/**
 * Loads prices only where a view asks for them, so no initial page waits on market data.
 * `snapshot` is null until the mode's first load or when unavailable, and never holds another
 * mode's prices. Refreshing the same mode keeps the current prices until the new ones arrive.
 */
export function useMarketSnapshot(mode: () => GameMode) {
  const gameMode = computed(() => API_GAME_MODES[mode()]);
  const key = computed(() => `market/${gameMode.value}`);
  const { data, status, refresh } = useLazyAsyncData(
    key,
    async (_app, { signal }) => {
      const scope = key.value;
      const response = await tarkovApiFetch<{ data: MarketSnapshot }>('/api/tarkov/market', {
        query: { gameMode: gameMode.value },
        signal,
      });
      return { scope, snapshot: response.data };
    },
    { server: false }
  );
  return {
    // Nuxt retains previous data while the new reactive key loads.
    snapshot: computed(() => (data.value?.scope === key.value ? data.value.snapshot : null)),
    status,
    refresh,
  };
}
