import { useMetadataStore } from '@/stores/useMetadata';
import { API_GAME_MODES, LOCALE_TO_API_MAPPING } from '@/utils/constants';
import { fetchLocalizedMetadata } from '@/utils/metadataLocalization';
import { tarkovApiFetch } from '@/utils/tarkovApiFetch';
import type { Achievement } from '@/types/achievement';
import type { GameMode } from '@/utils/constants';
type AchievementResponse = { data: { achievements: Achievement[] } };
const addReferenceLinks = (entry: Achievement, language: string): Achievement => {
  // The reference pages list all achievements and do not provide per-row URLs.
  const text = encodeURIComponent(entry.name).replaceAll('-', '%2D');
  const fragment = language === 'en' ? `#:~:text=${text}` : '';
  return {
    ...entry,
    wikiLink: `https://escapefromtarkov.fandom.com/wiki/Achievements${fragment}`,
    devLink: `https://tarkov.dev/achievements${fragment}`,
  };
};
export function useAchievements(mode: () => GameMode) {
  const { locale } = useI18n();
  const owner = useMetadataStore();
  const language = computed(() => LOCALE_TO_API_MAPPING[locale.value] ?? locale.value);
  const gameMode = computed(() => API_GAME_MODES[mode()]);
  const key = computed(() => `achievements/${gameMode.value}/${language.value}`);
  const { data, status, refresh } = useLazyAsyncData(
    key,
    async (_app, { signal }) => {
      const scope = key.value;
      const selectedLanguage = language.value;
      const selectedMode = gameMode.value;
      const { localized } = await fetchLocalizedMetadata(owner, {
        load: (fresh) =>
          tarkovApiFetch<AchievementResponse>('/api/tarkov/achievements', {
            query: { gameMode: selectedMode, cacheBust: fresh ? '1' : undefined },
            signal,
          }),
        language: selectedLanguage,
        signal,
      });
      return {
        scope,
        entries: localized.data.achievements.map((entry) =>
          addReferenceLinks(entry, selectedLanguage)
        ),
      };
    },
    { server: false }
  );
  return {
    // Nuxt retains previous data while the new reactive key loads.
    achievements: computed(() => (data.value?.scope === key.value ? data.value.entries : [])),
    status,
    refresh,
  };
}
