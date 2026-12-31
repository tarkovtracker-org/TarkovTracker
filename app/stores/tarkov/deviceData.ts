import {
  blockAccountRecoveryRetentionForOwner,
  clearBlockedAccountRecoveryRetention,
  removeAccountRecoveryCopy,
} from '@/stores/tarkov/accountRecovery';
import {
  isLocalStorageInaccessible,
  quarantineAndRemoveUnparseableActiveProgress,
  isUnparseableProgressStorageValue,
  safeRemoveItem,
  removeActiveProgressValue,
  invalidateActiveProgressWrites,
  safeSetItem,
  setActiveProgressWritesBlocked,
} from '@/stores/tarkov/localStorage';
import {
  readAuthoritativeProgress,
  removeOwnedProgressRecovery,
} from '@/stores/tarkov/progressAuthority';
import { removeSupersededProgressCopies } from '@/stores/tarkov/supersededProgress';
import { logger } from '@/utils/logger';
import {
  eftLogsSyncPrefsStorageKey,
  LEGACY_STORAGE_KEYS,
  seasonTwoModifiersStorageKey,
  STORAGE_KEYS,
} from '@/utils/storageKeys';
import { getCurrentSupabaseUserId, parseUserScopedStorage } from '@/utils/userScopedStorage';
/**
 * Explicit removal of one account's data from this browser (see `CONTEXT.md`). It is
 * distinct from ordinary sign-out, which keeps the account recovery copy, and from
 * deleting cloud progress, which this never touches.
 */
let removalPendingFor: string | null = null;
let removalIntentRevision = 0;
const removalCleanupCallbacks = new Set<(userId: string) => void>();
/** @returns the release, for a caller that does not live as long as the page. */
export const registerDeviceDataRemovalCleanup = (
  cleanup: (userId: string) => void
): (() => void) => {
  removalCleanupCallbacks.add(cleanup);
  return () => removalCleanupCallbacks.delete(cleanup);
};
/** Session transitions for this owner must not retain copies while removal is pending. */
export const requestDeviceDataRemoval = (userId: string): number => {
  removalPendingFor = userId;
  return ++removalIntentRevision;
};
export const isDeviceDataRemovalPending = (userId: string | null, revision?: number): boolean =>
  userId !== null &&
  removalPendingFor === userId &&
  (revision === undefined || revision === removalIntentRevision);
export const clearDeviceDataRemoval = (revision?: number): void => {
  if (revision !== undefined && revision !== removalIntentRevision) return;
  removalPendingFor = null;
  removalIntentRevision += 1;
};
/** Owner-scoped envelopes outside progress; guest and unscoped values are left in place. */
const OWNER_SCOPED_KEYS = [
  STORAGE_KEYS.preferences,
  LEGACY_STORAGE_KEYS.preferences,
  STORAGE_KEYS.activityLogManual,
  LEGACY_STORAGE_KEYS.activityLogManual,
  STORAGE_KEYS.activityLogLastRead,
  LEGACY_STORAGE_KEYS.activityLogLastRead,
  STORAGE_KEYS.teamPositionSharing,
];
const OWNED_BACKUP_PREFIXES = [
  STORAGE_KEYS.progressBackupPrefix,
  LEGACY_STORAGE_KEYS.progressBackupPrefix,
];
const isRecognizedBackupKey = (key: string): boolean =>
  OWNED_BACKUP_PREFIXES.some((prefix) => key.startsWith(prefix));
const listStorageKeys = (): string[] | null => {
  try {
    return Array.from({ length: localStorage.length }, (_, index) =>
      localStorage.key(index)
    ).filter((key): key is string => key !== null);
  } catch {
    return null;
  }
};
type RemovalResult = { complete: boolean; released: boolean };
type ScopedEnvelope = ReturnType<typeof parseUserScopedStorage<unknown>>;
const removalMarkerKey = (userId: string): string =>
  `${STORAGE_KEYS.progressQuarantineRemovalMarkerPrefix}${userId}`;
/** `undefined` means the browser refused the read, which must not count as absent. */
const readStorageItem = (key: string): string | null | undefined => {
  try {
    return key === STORAGE_KEYS.progress ? readAuthoritativeProgress() : localStorage.getItem(key);
  } catch {
    return undefined;
  }
};
/**
 * Unattributable bytes quarantined during this owner's removal keep every later removal
 * incomplete until that quarantine is gone; they are never deleted without proven ownership.
 */
const quarantineRemainsForOwner = (userId: string): boolean => {
  const markerKey = removalMarkerKey(userId);
  const quarantineKey = readStorageItem(markerKey);
  if (quarantineKey === null) return false;
  if (quarantineKey === undefined || readStorageItem(quarantineKey) !== null) return true;
  return !safeRemoveItem(markerKey);
};
/** The active slot is released only once the owner's durable marker is confirmed. */
const quarantineUnattributedActiveProgress = async (
  raw: string,
  userId: string
): Promise<RemovalResult | null> => {
  const released = await quarantineAndRemoveUnparseableActiveProgress(raw, (quarantineKey) =>
    safeSetItem(removalMarkerKey(userId), quarantineKey)
  );
  if (!released && readStorageItem(STORAGE_KEYS.progress) !== raw) return null;
  return { complete: false, released };
};
const removeOwnedActiveProgress = async (
  userId: string,
  raw: string
): Promise<RemovalResult | null> => {
  const removed = await removeIfUnchanged(STORAGE_KEYS.progress, raw, userId);
  return removed === null ? null : { complete: removed, released: removed };
};
const isForeignEnvelope = (envelope: ScopedEnvelope, userId: string): boolean =>
  Boolean(envelope?._userId && envelope._userId !== userId);
/** Malformed active bytes are deleted only when they name this owner; otherwise quarantined. */
const removeMalformedActiveProgress = async (
  raw: string,
  userId: string,
  envelope: ScopedEnvelope
): Promise<RemovalResult | null> => {
  if (isForeignEnvelope(envelope, userId)) return { complete: true, released: true };
  if (envelope?._userId === userId) return removeOwnedActiveProgress(userId, raw);
  return quarantineUnattributedActiveProgress(raw, userId);
};
/** Another tab may replace a shared key between the ownership read and the removal. */
const removeIfUnchanged = async (
  key: string,
  raw: string,
  explicitOwner?: string
): Promise<boolean | null> => {
  if (readStorageItem(key) !== raw) return null;
  const removed =
    key === STORAGE_KEYS.progress
      ? await removeActiveProgressValue(explicitOwner, raw)
      : safeRemoveItem(key);
  return !removed && readStorageItem(key) !== raw ? null : removed;
};
const removeParsedOwnedValue = async (
  key: string,
  raw: string,
  userId: string,
  envelope: ScopedEnvelope,
  explicitProgressRemoval: boolean
): Promise<RemovalResult | null> => {
  // A value without an owner envelope cannot be proven to belong to this owner, so it is kept.
  if (!envelope || envelope._userId !== userId) return { complete: true, released: true };
  const removed = await removeIfUnchanged(key, raw, explicitProgressRemoval ? userId : undefined);
  return removed === null ? null : { complete: removed, released: removed };
};
const isMalformedActiveProgress = (key: string, raw: string, explicitRemoval: boolean): boolean =>
  explicitRemoval && key === STORAGE_KEYS.progress && isUnparseableProgressStorageValue(raw);
/** `null` means the stored value changed during the attempt and ownership must be re-read. */
const attemptOwnedRemoval = async (
  key: string,
  userId: string,
  explicitProgressRemoval: boolean
): Promise<RemovalResult | null> => {
  const raw = readStorageItem(key);
  if (raw === undefined) return { complete: false, released: false };
  if (!raw) return { complete: true, released: true };
  const envelope = parseUserScopedStorage<unknown>(raw);
  if (isMalformedActiveProgress(key, raw, explicitProgressRemoval)) {
    return removeMalformedActiveProgress(raw, userId, envelope);
  }
  return removeParsedOwnedValue(key, raw, userId, envelope, explicitProgressRemoval);
};
const OWNERSHIP_REREAD_ATTEMPTS = 3;
const removeIfOwned = async (
  key: string,
  userId: string,
  explicitProgressRemoval = false
): Promise<RemovalResult> => {
  for (let attempt = 0; attempt < OWNERSHIP_REREAD_ATTEMPTS; attempt += 1) {
    const result = await attemptOwnedRemoval(key, userId, explicitProgressRemoval);
    if (result) return result;
  }
  return { complete: false, released: false };
};
/** A retained backup is isolated; only an unreleased active copy needs a write barrier. */
const updateRemovalWriteBarrier = (userId: string, activeReleased: boolean): void => {
  if (activeReleased) {
    clearBlockedAccountRecoveryRetention(userId);
  } else {
    blockAccountRecoveryRetentionForOwner(userId);
    setActiveProgressWritesBlocked(true);
  }
};
// Remove the observable legacy projection before the purge announces its commit.
// Later cached observations/new legacy writes still follow the mixed-client recovery policy.
const canStartNativeRemoval = (userId: string, canContinue: () => boolean): RemovalResult =>
  canContinue() ? removeOwnedLegacyProgress(userId) : { complete: false, released: false };
const removeNativeRecoveryCopies = async (
  userId: string,
  canContinue: () => boolean
): Promise<RemovalResult> => {
  try {
    const legacyRemoval = canStartNativeRemoval(userId, canContinue);
    if (!legacyRemoval.released) return legacyRemoval;
    const removed = await removeOwnedProgressRecovery(userId, canContinue);
    if (!canContinue()) return { complete: false, released: false };
    return combineNativeRemoval(removed, legacyRemoval);
  } catch {
    return { complete: false, released: false };
  }
};
const combineNativeRemoval = (
  removed: RemovalResult,
  legacyRemoval: RemovalResult
): RemovalResult => ({
  complete: removed.complete && legacyRemoval.complete,
  released: removed.released,
});
/** Legacy projections remain untouched except during explicit owner removal. */
const removeOwnedLegacyProgress = (userId: string): RemovalResult => {
  try {
    return [STORAGE_KEYS.progress, 'progress']
      .map((key) => removeOwnedLegacyKey(key, userId))
      .reduce(
        (result, keyResult) => ({
          complete: result.complete && keyResult.complete,
          released: result.released && keyResult.released,
        }),
        { complete: true, released: true }
      );
  } catch {
    return { complete: false, released: false };
  }
};
const removeOwnedLegacyKey = (key: string, userId: string): RemovalResult => {
  const raw = localStorage.getItem(key);
  if (raw === null) return { complete: true, released: true };
  const parsed = parseUserScopedStorage(raw);
  if (parsed === null) return { complete: false, released: true };
  if (parsed._userId !== userId) return { complete: true, released: true };
  localStorage.removeItem(key);
  const removed = localStorage.getItem(key) === null;
  return { complete: removed, released: removed };
};
const removeOwnedStorageKeys = async (
  keys: string[],
  userId: string,
  canContinue: () => boolean
): Promise<boolean> => {
  let removed = true;
  for (const key of keys) {
    removed = (await removeIfOwned(key, userId)).complete && removed;
    if (!canContinue()) return false;
  }
  return removed;
};
/** Removes every locally stored copy owned by `userId`; other accounts are untouched. */
export const removeAccountDeviceData = async (userId: string): Promise<boolean> => {
  if (typeof window === 'undefined') return false;
  const revision = removalIntentRevision;
  const sessionOwner = getCurrentSupabaseUserId();
  const isCurrent = () =>
    revision === removalIntentRevision && sessionOwner === getCurrentSupabaseUserId();
  invalidateActiveProgressWrites(userId);
  removalCleanupCallbacks.forEach((cleanup) => cleanup(userId));
  await removeIfOwned(STORAGE_KEYS.progress, userId, true);
  // A canceled active-slot operation is not a storage failure. A later sign-in or
  // removal request must keep its copies and must not inherit this attempt's barrier.
  if (!isCurrent()) return false;
  const nativeRemoval = await removeNativeRecoveryCopies(userId, isCurrent);
  let removed = nativeRemoval.complete;
  if (!isCurrent()) return false;
  // An earlier queued replacement can retain the owner's active bytes while removal waits.
  removed = removeAccountRecoveryCopy(userId) && removed;
  removed = removeSupersededProgressCopies(userId) && removed;
  removed = safeRemoveItem(seasonTwoModifiersStorageKey(userId)) && removed;
  removed = safeRemoveItem(eftLogsSyncPrefsStorageKey(userId)) && removed;
  removed = (await removeOwnedStorageKeys(OWNER_SCOPED_KEYS, userId, isCurrent)) && removed;
  if (!isCurrent()) return false;
  // The active-slot lock and owner cleanup can allow another tab to create a backup.
  const keys = listStorageKeys();
  removed = keys !== null && removed;
  removed =
    (await removeOwnedStorageKeys((keys ?? []).filter(isRecognizedBackupKey), userId, isCurrent)) &&
    removed;
  if (!isCurrent()) return false;
  removed = !quarantineRemainsForOwner(userId) && removed;
  updateRemovalWriteBarrier(userId, nativeRemoval.released);
  return removed;
};
/**
 * Owners whose explicit removal already signed out but left data behind. Retries stay bound
 * to those owners, since the signed-out UI can no longer name them; each owner also gets its own
 * stored marker so a reload (for example after account deletion) or another tab can still retry.
 */
const INCOMPLETE_PREFIX = STORAGE_KEYS.deviceDataRemovalIncompletePrefix;
const readIncompleteRemovalOwners = (): string[] =>
  (listStorageKeys() ?? [])
    .filter((key) => key.startsWith(INCOMPLETE_PREFIX))
    .map((key) => key.slice(INCOMPLETE_PREFIX.length));
const incompleteRemovalOwners = ref<string[]>(readIncompleteRemovalOwners());
export const incompleteDeviceDataRemovalOwner = computed(
  () => incompleteRemovalOwners.value[0] ?? null
);
/** Another tab may record or clear a marker after this tab's auth transition ran. */
export const refreshIncompleteDeviceDataRemovals = (): void => {
  incompleteRemovalOwners.value = readIncompleteRemovalOwners();
};
const withoutOwner = (userId: string): string[] =>
  incompleteRemovalOwners.value.filter((owner) => owner !== userId);
export const markDeviceDataRemovalIncomplete = (userId: string): void => {
  incompleteRemovalOwners.value = [...withoutOwner(userId), userId];
  if (!safeSetItem(`${INCOMPLETE_PREFIX}${userId}`, userId)) {
    logger.warn('[DeviceData] Incomplete removal is retryable only until this page reloads');
  }
};
/** The owner stays incomplete until its durable marker is gone; blocked storage holds none. */
const endIncompleteRemoval = (userId: string): void => {
  if (!safeRemoveItem(`${INCOMPLETE_PREFIX}${userId}`) && !isLocalStorageInaccessible()) {
    logger.warn('[DeviceData] Incomplete removal marker could not be cleared');
    return;
  }
  incompleteRemovalOwners.value = withoutOwner(userId);
};
/** The owner signing back in ends the removal intent; nothing is removed from its session. */
export const clearIncompleteDeviceDataRemoval = (userId: string | null): void => {
  if (userId !== null) endIncompleteRemoval(userId);
};
/** Records a removal attempt's outcome for `userId`: failures stay retryable across reloads. */
export const recordDeviceDataRemovalOutcome = (userId: string, removed: boolean): void => {
  if (removed) endIncompleteRemoval(userId);
  else markDeviceDataRemovalIncomplete(userId);
};
/** Retries every owner recorded by any tab; returns `true` once none remains incomplete. */
export const retryIncompleteDeviceDataRemoval = async (): Promise<boolean> => {
  const owners = [...new Set([...incompleteRemovalOwners.value, ...readIncompleteRemovalOwners()])];
  incompleteRemovalOwners.value = owners;
  for (const owner of owners) {
    if (await removeAccountDeviceData(owner)) endIncompleteRemoval(owner);
  }
  return incompleteRemovalOwners.value.length === 0;
};
