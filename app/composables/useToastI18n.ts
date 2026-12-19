import { useSafeToast } from '@/composables/useSafeToast';
import { logger } from '@/utils/logger';
import type { GameMode } from '@/utils/constants';
export type LocalIgnoredReason = 'other_account' | 'unsaved' | 'guest';
export type ToastTranslate = (key: string, params?: Record<string, unknown>) => string;
const LOAD_FAILED_TOAST_DURATION = 10000;
const RECOVERY_MODE_LABELS = {
  pvp: 'common.pvp',
  pve: 'common.pve',
  seasonal: 'common.seasonal_pvp',
} satisfies Record<GameMode, string>;
export interface UseToastI18nReturn {
  showApiUpdated: (description: string) => void;
  showHideoutUpdated: (removedCount: number) => void;
  showLocalIgnored: (reason: LocalIgnoredReason) => void;
  showLoadFailed: () => void;
  showProgressMerged: (count: number) => void;
  showRemoteResetRecovery: (mode: GameMode, outcome: 'retained' | 'blocked') => void;
  showTarkovUidConflict: (uid: number) => void;
}
export const useToastI18n = (translate?: ToastTranslate): UseToastI18nReturn => {
  const toast = useSafeToast();
  const getGlobalT = (): ToastTranslate => {
    try {
      const { $i18n } = useNuxtApp();
      if (typeof $i18n?.t === 'function') {
        return $i18n.t.bind($i18n) as ToastTranslate;
      }
    } catch (err) {
      logger.warn('[useToastI18n] Failed to resolve global i18n translator. Using fallback.', err);
    }
    logger.warn('[useToastI18n] Global i18n translator unavailable. Using fallback.');
    return (key: string) => key;
  };
  const t = translate ?? getGlobalT();
  const showHideoutUpdated = (removedCount: number) => {
    toast?.add({
      title: t('toast.hideout_updated.title'),
      description: t('toast.hideout_updated.description', { count: removedCount }),
      color: 'warning',
    });
  };
  const showApiUpdated = (description: string) => {
    toast?.add({
      title: t('toast.api_updated.title'),
      description,
      color: 'primary',
      duration: 6000,
    });
  };
  const showLocalIgnored = (reason: LocalIgnoredReason) => {
    toast?.add({
      title: t('toast.local_ignored.title'),
      description: t(`toast.local_ignored.${reason}`),
      color: 'warning',
    });
  };
  const showLoadFailed = () => {
    toast?.add({
      title: t('toast.load_failed.title'),
      description: t('toast.load_failed.description'),
      color: 'error',
      duration: LOAD_FAILED_TOAST_DURATION,
    });
  };
  const showProgressMerged = (count: number) => {
    toast?.add({
      title: t('toast.progress_merged.title'),
      description: t('toast.progress_merged.description', { count }),
      color: 'warning',
      duration: 5000,
    });
  };
  const showRemoteResetRecovery: UseToastI18nReturn['showRemoteResetRecovery'] = (
    mode,
    outcome
  ) => {
    try {
      const label = t(RECOVERY_MODE_LABELS[mode]);
      const notice =
        outcome === 'retained'
          ? {
              title: t('toast.remote_reset.retained_title'),
              description: t('toast.remote_reset.retained_description', {
                mode: label,
                backup: t('common.backup_restore'),
                copies: t('settings.data_management.recovery_copies_title'),
              }),
              color: 'warning' as const,
            }
          : {
              title: t('toast.remote_reset.blocked_title'),
              description: t('toast.remote_reset.blocked_description', { mode: label }),
              color: 'error' as const,
            };
      toast?.add({ ...notice, id: `remote-reset-recovery-${mode}`, duration: 12000 });
    } catch (error) {
      logger.warn('[useToastI18n] Could not show remote reset recovery notice', error);
    }
  };
  const showTarkovUidConflict = (uid: number) => {
    toast?.add({
      title: t('toast.tarkov_uid_conflict.title'),
      description: t('toast.tarkov_uid_conflict.description', { uid }),
      color: 'error',
      duration: LOAD_FAILED_TOAST_DURATION,
    });
  };
  return {
    showApiUpdated,
    showHideoutUpdated,
    showLocalIgnored,
    showLoadFailed,
    showProgressMerged,
    showRemoteResetRecovery,
    showTarkovUidConflict,
  };
};
