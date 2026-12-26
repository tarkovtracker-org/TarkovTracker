import { seasonTwoModifiers, seasonTwoRules } from '@/features/seasonal-modifiers/seasonTwo';
import { useMetadataStore } from '@/stores/useMetadata';
import { API_GAME_MODES, LOCALE_TO_API_MAPPING } from '@/utils/constants';
import { fetchLocalizedMetadata } from '@/utils/metadataLocalization';
import { tarkovApiFetch } from '@/utils/tarkovApiFetch';
import type { SeasonalPerk } from '@/types/tarkov';
type PerkCatalog = { data: { seasonalPerks: SeasonalPerk[] } };
/** Live Seasonal modifiers in the UI language, whichever game mode is being tracked. */
export function useSeasonTwoCatalog() {
  const { locale } = useI18n({ useScope: 'global' });
  const owner = useMetadataStore();
  const language = computed(() => LOCALE_TO_API_MAPPING[locale.value] ?? locale.value);
  const { data, status } = useLazyAsyncData(
    computed(() => `season-two-modifiers/${language.value}`),
    async (_app, { signal }) => {
      const selected = language.value;
      const { localized } = await fetchLocalizedMetadata(owner, {
        load: async (fresh): Promise<PerkCatalog> => {
          const { data } = await tarkovApiFetch<PerkCatalog>('/api/tarkov/editions', {
            query: { gameMode: API_GAME_MODES.seasonal, cacheBust: fresh ? '1' : undefined },
            signal,
          });
          // Only this list needs translating; the rest of the catalog belongs to the store.
          return { data: { seasonalPerks: data.seasonalPerks } };
        },
        language: selected,
        signal,
      });
      const perks = localized.data.seasonalPerks;
      return { rules: seasonTwoRules(perks), modifiers: seasonTwoModifiers(perks, selected) };
    },
    { server: false }
  );
  return {
    modifiers: computed(() => data.value?.modifiers ?? []),
    rules: computed(() => data.value?.rules ?? []),
    status,
  };
}
