import { logger } from '@/utils/logger';
type SeasonPassWindow = { starts_at: string; ends_at: string | null };
type SeasonPassSales = 'loading' | 'open' | 'closed' | 'unknown';
// The same season that season-pass.post.ts sells.
const PASS_SEASON = 2;
/** Matches the window check in reserve_season_supporter_pass: no window means no sales. */
export function isSeasonPassOnSale(saleWindow: SeasonPassWindow | null, now: number) {
  if (!saleWindow || Date.parse(saleWindow.starts_at) > now) return false;
  return saleWindow.ends_at === null || Date.parse(saleWindow.ends_at) > now;
}
/**
 * Reads the sales window once `enabled`, since only signed-in accounts may see it. A failed read is
 * `unknown` and must not block checkout, where the server makes the final decision.
 */
export function useSeasonPassSales(enabled: () => boolean, now: Ref<Date>) {
  const { $supabase } = useNuxtApp();
  const saleWindow = shallowRef<SeasonPassWindow | null>(null);
  const readState = ref<'loading' | 'loaded' | 'failed'>('loading');
  const loadWindow = async () => {
    try {
      const { data, error } = await $supabase.client
        .from('season_supporter_pass_windows')
        .select('starts_at, ends_at')
        .eq('season', PASS_SEASON)
        .maybeSingle<SeasonPassWindow>();
      if (error) throw error;
      saleWindow.value = data;
      readState.value = 'loaded';
    } catch (err) {
      logger.error('Failed to load the season pass sales window', err);
      readState.value = 'failed';
    }
  };
  watch(
    enabled,
    (isEnabled) => {
      if (isEnabled) void loadWindow();
    },
    { immediate: true }
  );
  return computed<SeasonPassSales>(() => {
    if (readState.value === 'loading') return 'loading';
    if (readState.value === 'failed') return 'unknown';
    return isSeasonPassOnSale(saleWindow.value, now.value.getTime()) ? 'open' : 'closed';
  });
}
