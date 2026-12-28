import { GAME_MODES, TRACKING_GAME_MODES } from '@/utils/constants';
/** Sidebar game modes. Seasonal stays listed between seasons, but only tracked modes are available. */
export function useDrawerModeOptions() {
  const { t } = useI18n({ useScope: 'global' });
  return computed(() => [
    { available: true, label: t('common.pvp', 'PvP'), value: GAME_MODES.PVP },
    { available: true, label: t('common.pve', 'PvE'), value: GAME_MODES.PVE },
    {
      available: TRACKING_GAME_MODES.includes(GAME_MODES.SEASONAL),
      label: t('game_settings.seasonal_label', 'Seasonal'),
      value: GAME_MODES.SEASONAL,
    },
  ]);
}
