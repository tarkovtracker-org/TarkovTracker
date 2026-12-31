import { useMetadataStore, type MetadataStore } from '@/stores/useMetadata';
import { useTarkovStore } from '@/stores/useTarkov';
import { TRACKING_GAME_MODES, type GameMode } from '@/utils/constants';
import type { DataManagementSession } from '@/features/settings/useDataManagementSession';
/**
 * Cross-card import locks. Each card derives them from the shared session instead of receiving
 * them as props, so a guard that runs right after a state change reads the current value.
 */
export function useDataManagementLocks(session: DataManagementSession) {
  const { importState: backupImportState, restoringSupersededProgress } = session.backup;
  const { importState: tarkovDevImportState } = session.tarkovDev;
  const { importState: eftLogsImportState, isParsing: eftLogsIsParsing } = session.eftLogs;
  const isAnyImportPreviewActive = computed(
    () =>
      backupImportState.value === 'preview' ||
      eftLogsImportState.value === 'preview' ||
      tarkovDevImportState.value === 'preview'
  );
  const isBackupBusy = computed(
    () => backupImportState.value === 'parsing' || restoringSupersededProgress.value
  );
  const isAnyImportActive = computed(
    () =>
      isAnyImportPreviewActive.value ||
      isBackupBusy.value ||
      tarkovDevImportState.value === 'loading' ||
      eftLogsIsParsing.value
  );
  return { isAnyImportActive, isAnyImportPreviewActive, isBackupBusy };
}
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
/** Formats import timestamps in the language selected in the app, not the browser's. */
export function useImportDateFormatter() {
  const { locale } = useI18n({ useScope: 'global' });
  return (ts: number): string =>
    new Date(ts).toLocaleDateString(locale.value, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
}
