import { useDataBackup, type UseDataBackupReturn } from '@/composables/useDataBackup';
import {
  useEftLogsImport,
  type UseEftLogsImportReturn,
} from '@/features/settings/useEftLogsImport';
import {
  useTarkovDevImport,
  type UseTarkovDevImportReturn,
} from '@/features/settings/useTarkovDevImport';
import type { ProgressImportSurface } from '@/composables/useProgressImportAnalytics';
export interface DataManagementSession {
  backup: UseDataBackupReturn;
  eftLogs: UseEftLogsImportReturn;
  tarkovDev: UseTarkovDevImportReturn;
}
export function useDataManagementSession(
  surface: ProgressImportSurface = 'settings'
): DataManagementSession {
  return {
    backup: useDataBackup(surface),
    eftLogs: useEftLogsImport(surface),
    tarkovDev: useTarkovDevImport(surface),
  };
}
