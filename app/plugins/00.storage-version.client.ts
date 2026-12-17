import { logger } from '@/utils/logger';
import { LEGACY_STORAGE_KEYS, STORAGE_KEYS, STORAGE_VERSION } from '@/utils/storageKeys';
const LEGACY_LOCAL_KEYS = [
  LEGACY_STORAGE_KEYS.progress,
  LEGACY_STORAGE_KEYS.preferences,
  LEGACY_STORAGE_KEYS.user,
  LEGACY_STORAGE_KEYS.adminLastPurge,
];
const listLegacyBackupKeys = (): string[] => {
  const backupKeys: string[] = [];
  for (let i = 0; i < window.localStorage.length; i += 1) {
    const key = window.localStorage.key(i);
    if (key?.startsWith(LEGACY_STORAGE_KEYS.progressBackupPrefix)) backupKeys.push(key);
  }
  return backupKeys;
};
const clearLegacySessionFlag = (): void => {
  try {
    window.sessionStorage.removeItem(LEGACY_STORAGE_KEYS.sessionDataMigrated);
  } catch (error) {
    logger.warn('[Storage] Failed to clear legacy sessionStorage flag', error);
  }
};
const clearLegacyLocalData = (): void => {
  LEGACY_LOCAL_KEYS.forEach((key) => window.localStorage.removeItem(key));
  listLegacyBackupKeys().forEach((key) => window.localStorage.removeItem(key));
  clearLegacySessionFlag();
  window.localStorage.setItem(STORAGE_KEYS.storageVersion, STORAGE_VERSION);
  logger.info('[Storage] Cleared legacy local data after storage version bump');
};
export default defineNuxtPlugin(() => {
  if (typeof window === 'undefined') return;
  try {
    if (window.localStorage.getItem(STORAGE_KEYS.storageVersion) === STORAGE_VERSION) return;
    clearLegacyLocalData();
  } catch (error) {
    logger.warn('[Storage] Failed to run storage version cleanup', error);
  }
});
