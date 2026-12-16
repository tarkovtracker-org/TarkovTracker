import { useMetadataStore, type MetadataStore } from '@/stores/useMetadata';
import { useTarkovStore } from '@/stores/useTarkov';
import { TRACKING_GAME_MODES, type GameMode } from '@/utils/constants';
/** Live tracker prestige level per tracked mode, shared by the import cards. */
export function useTrackerPrestigeLevels() {
  const tarkovStore = useTarkovStore();
  return computed(
    () =>
      Object.fromEntries(
        TRACKING_GAME_MODES.map((mode) => [mode, tarkovStore.$state[mode].prestigeLevel ?? 0])
      ) as Record<GameMode, number>
  );
}
/** Resolves a game edition value to its metadata title, falling back to the numeric label. */
export function useEditionLabel() {
  const { t } = useI18n({ useScope: 'global' });
  const metadataStore: MetadataStore = useMetadataStore();
  return function getEditionLabel(editionValue: number | null | undefined): string {
    if (editionValue === null || editionValue === undefined) return '';
    const edition = metadataStore.editions.find((e) => e.value === editionValue);
    return (
      edition?.title ??
      t('settings.game_profile.game_edition_with_value', {
        edition: editionValue,
      })
    );
  };
}
export function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
