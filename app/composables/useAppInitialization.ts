import { useSupporter } from '@/composables/useSupporter';
import { useToastI18n } from '@/composables/useToastI18n';
import { initializeProgressAuthority } from '@/stores/tarkov/progressAuthority';
import {
  hasPendingCloudChanges,
  markCloudSyncUnavailable,
  progressSaveStatus,
} from '@/stores/tarkov/progressSaveStatus';
import { useActivityLogStore } from '@/stores/useActivityLogStore';
import { useEftLogLiveSyncStore } from '@/stores/useEftLogLiveSyncStore';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import {
  initializeTarkovSync,
  hasPendingProgressHandoff,
  mayHoldUnsyncedProgress,
  preserveUnsavedSessionProgress,
  resetTarkovStoreForSessionTransition,
  resetTarkovSync,
  settlePendingProgressHandoffs,
  useTarkovStore,
} from '@/stores/useTarkov';
import { logger } from '@/utils/logger';
import { isProgressPayloadTooLarge } from '@/utils/progressPayloadDiagnostics';
interface AccountActivityResponse {
  recorded: boolean;
}
/**
 * Bounded same-session retry for a failed authenticated initial sync. The auth
 * watcher only reruns on identity changes, so without this cycle a transient
 * failure would strand the deferred legacy activity adoption until the next
 * login. A fixed 30-second interval keeps the retry deterministic; five
 * attempts cover roughly 2.5 minutes of transient unavailability without
 * retrying forever against a hard-down server.
 */
export const SYNC_RETRY_DELAY_MS = 30_000;
export const SYNC_RETRY_MAX_ATTEMPTS = 5;
/**
 * Handles app-level initialization:
 * - Locale setup from user preferences
 * - Supabase sync initialization for authenticated users
 * - Legacy data migration
 */
export function useAppInitialization() {
  const { $supabase } = useNuxtApp();
  const activityLogStore = useActivityLogStore();
  const eftLogLiveSyncStore = useEftLogLiveSyncStore();
  const metadataStore = useMetadataStore();
  const preferencesStore = usePreferencesStore();
  const supporter = useSupporter();
  const { availableLocales, locale, setLocale } = useI18n({ useScope: 'global' });
  const { showLoadFailed } = useToastI18n();
  const isAvailableLocale = (value: string): value is typeof locale.value =>
    (availableLocales as readonly string[]).includes(value);
  const syncMetadataLocale = async (nextLocale: string) => {
    const previousLanguageCode = metadataStore.languageCode;
    metadataStore.updateLanguageAndGameMode(nextLocale);
    if (!metadataStore.hasInitialized || metadataStore.languageCode === previousLanguageCode) {
      return;
    }
    try {
      await metadataStore.fetchAllData(false);
    } catch (error) {
      logger.error('[useAppInitialization] Failed to refresh metadata after locale change:', error);
      showLoadFailed();
    }
  };
  const applyLocaleOverride = async (localeOverride: string | null) => {
    if (!localeOverride || !isAvailableLocale(localeOverride) || localeOverride === locale.value) {
      return;
    }
    try {
      await setLocale(localeOverride);
      await syncMetadataLocale(localeOverride);
    } catch (error) {
      logger.error('[useAppInitialization] Failed to apply locale override:', error);
    }
  };
  const getAuthenticatedUserId = () => {
    if (!import.meta.client || !$supabase.user.loggedIn) {
      return null;
    }
    return $supabase.user.id ?? null;
  };
  const progressReady = ref(false);
  let syncStarted = false;
  let migrationAttempted = false;
  let syncRetryTimer: ReturnType<typeof setTimeout> | null = null;
  let syncRetryAttempts = 0;
  let payloadFailureReported = false;
  let stopProgressRecovery: (() => void) | null = null;
  const activityRecordedAt = new Map<string, number>();
  const activityRequests = new Map<string, number>();
  let disposed = false;
  let supporterLoadedForUserId: string | null = null;
  let authChangeToken = 0;
  const cancelSyncRetry = () => {
    if (syncRetryTimer !== null) {
      clearTimeout(syncRetryTimer);
      syncRetryTimer = null;
    }
  };
  const cancelProgressRecovery = () => {
    stopProgressRecovery?.();
    stopProgressRecovery = null;
  };
  // True when a guarded initialization step would act on a stale session or a
  // superseded auth change, matching the guards inside each step.
  const isStaleInitialization = (expectedUserId?: string, expectedToken?: number) =>
    disposed ||
    (expectedUserId !== undefined && getAuthenticatedUserId() !== expectedUserId) ||
    (expectedToken !== undefined && expectedToken !== authChangeToken);
  const reportSyncFailure = () => {
    if (syncRetryAttempts === 0) {
      showLoadFailed();
      return;
    }
    logger.warn(
      `[useAppInitialization] Initial sync retry ${syncRetryAttempts}/${SYNC_RETRY_MAX_ATTEMPTS} failed`
    );
  };
  const reportPayloadFailure = () => {
    if (payloadFailureReported) return;
    payloadFailureReported = true;
    showLoadFailed();
  };
  const scheduleSyncRetry = (expectedUserId?: string, expectedToken?: number) => {
    cancelSyncRetry();
    syncRetryTimer = setTimeout(() => {
      syncRetryTimer = null;
      void retryAuthenticatedInitialization(expectedUserId, expectedToken);
    }, SYNC_RETRY_DELAY_MS);
    syncRetryAttempts += 1;
  };
  const captureRecoveryProgress = () => {
    const state = useTarkovStore().$state;
    return JSON.stringify([
      state.pvp,
      state.pve,
      state.seasonal,
      state.gameEdition,
      state.tarkovUid,
      state.seasonalSeasonNumber,
    ]);
  };
  const scheduleProgressRecovery = (userId: string, token: number, rejected: string) => {
    cancelSyncRetry();
    syncRetryTimer = setTimeout(() => {
      syncRetryTimer = null;
      if (isStaleInitialization(userId, token)) return;
      if (captureRecoveryProgress() === rejected) {
        recoverAfterProgressChange(userId, token);
        return;
      }
      void retrySyncNow(userId, token);
    }, SYNC_RETRY_DELAY_MS);
  };
  /** A burst of edits gets one delayed retry, preserving the latest progress when it fires. */
  const recoverAfterProgressChange = (userId: string, token = authChangeToken) => {
    cancelSyncRetry();
    cancelProgressRecovery();
    const rejected = captureRecoveryProgress();
    stopProgressRecovery = watch(
      captureRecoveryProgress,
      () => {
        stopProgressRecovery = null;
        if (isStaleInitialization(userId, token)) return;
        scheduleProgressRecovery(userId, token, rejected);
      },
      { once: true }
    );
  };
  const publishSyncFailure = (
    userId: string,
    payloadTooLarge: boolean,
    expectedUserId?: string,
    expectedToken?: number
  ) => {
    // A payload rejection proves a save was attempted, even during first-sign-in or repair.
    if (payloadTooLarge || mayHoldUnsyncedProgress(userId)) {
      markCloudSyncUnavailable(
        () => retrySyncNow(expectedUserId, expectedToken),
        payloadTooLarge ? 'payload_too_large' : 'unknown'
      );
    }
  };
  const scheduleBoundedSyncRetry = (expectedUserId?: string, expectedToken?: number) => {
    if (syncRetryAttempts >= SYNC_RETRY_MAX_ATTEMPTS) {
      showLoadFailed();
      return;
    }
    scheduleSyncRetry(expectedUserId, expectedToken);
  };
  const handleSyncFailure = (error: unknown, expectedUserId?: string, expectedToken?: number) => {
    const userId = getAuthenticatedUserId();
    if (isStaleInitialization(expectedUserId, expectedToken) || !userId) return;
    // A failure after the sync controller or realtime listener was created
    // leaves them partially initialized; the same-user guard inside
    // initializeTarkovSync would then skip listener setup on the retry and
    // disconnect cross-device updates. Tear the machinery down so the retry
    // starts from a clean slate.
    resetTarkovSync('initial sync failed', { preserveStorageBaselineForUserId: userId });
    const payloadTooLarge = isProgressPayloadTooLarge(error);
    publishSyncFailure(userId, payloadTooLarge, expectedUserId, expectedToken);
    if (payloadTooLarge) {
      reportPayloadFailure();
      recoverAfterProgressChange(userId, expectedToken);
      return;
    }
    reportSyncFailure();
    scheduleBoundedSyncRetry(expectedUserId, expectedToken);
  };
  /** Manual retry from the save indicator: restart initialization now with a fresh budget. */
  const retrySyncNow = async (expectedUserId?: string, expectedToken?: number) => {
    cancelSyncRetry();
    cancelProgressRecovery();
    syncRetryAttempts = 0;
    await retryAuthenticatedInitialization(expectedUserId, expectedToken);
    return !hasPendingCloudChanges();
  };
  /** A retry must not let the startup load rehydrate over edits held only in memory. */
  const retryAuthenticatedInitialization = async (
    expectedUserId?: string,
    expectedToken?: number
  ) => {
    if (expectedUserId && !isStaleInitialization(expectedUserId, expectedToken)) {
      preserveUnsavedSessionProgress(expectedUserId);
    }
    await runAuthenticatedInitialization(expectedUserId, expectedToken);
  };
  const runAuthenticatedInitialization = async (
    expectedUserId?: string,
    expectedToken?: number
  ) => {
    const startedSync = await startSyncIfNeeded(expectedUserId, expectedToken);
    if (isStaleInitialization(expectedUserId, expectedToken)) return;
    await runMigrationIfNeeded(expectedUserId, expectedToken);
    if (isStaleInitialization(expectedUserId, expectedToken)) return;
    if (startedSync) {
      progressReady.value = true;
      void eftLogLiveSyncStore.rehydrateForSession();
    }
    await loadSupporterStatusIfNeeded(expectedUserId, expectedToken);
    if (isStaleInitialization(expectedUserId, expectedToken)) return;
    await recordAccountActivityIfNeeded(expectedUserId, expectedToken);
  };
  onScopeDispose(cancelSyncRetry);
  onScopeDispose(cancelProgressRecovery);
  const resetTarkovState = async (reason: string, previousUserId: string | null = null) => {
    try {
      const transition = resetTarkovStoreForSessionTransition(previousUserId, reason);
      activityLogStore.resetForSession();
      await transition;
      return true;
    } catch (error) {
      logger.error('[useAppInitialization] Failed to transition progress owner:', error);
      return false;
    }
  };
  const resetInitializationState = (loggedIn: boolean) => {
    syncStarted = false;
    migrationAttempted = false;
    payloadFailureReported = false;
    cancelSyncRetry();
    cancelProgressRecovery();
    syncRetryAttempts = 0;
    supporterLoadedForUserId = null;
    supporter.reset();
    if (!loggedIn) activityLogStore.migrateLegacyManualEntries();
  };
  // True while a step still targets the signed-in user and the latest auth change. Unlike
  // isStaleInitialization, disposal is ignored and a missing expected user matches anyone.
  const isCurrentSessionRequest = (expectedUserId?: string, expectedToken?: number) =>
    (!expectedUserId || getAuthenticatedUserId() === expectedUserId) &&
    (expectedToken === undefined || expectedToken === authChangeToken);
  /** The signed-in user a not-yet-done initialization step may run for, or null. */
  const userForPendingStep = (done: boolean, expectedUserId?: string, expectedToken?: number) =>
    !done && isCurrentSessionRequest(expectedUserId, expectedToken)
      ? getAuthenticatedUserId()
      : null;
  const loadSupporterStatusIfNeeded = async (expectedUserId?: string, expectedToken?: number) => {
    const authenticatedUserId = getAuthenticatedUserId();
    if (!isCurrentSessionRequest(expectedUserId, expectedToken)) return;
    if (!authenticatedUserId) return;
    if (supporterLoadedForUserId === authenticatedUserId) return;
    try {
      let loaded = await supporter.subscribe(authenticatedUserId);
      if (!isCurrentSessionRequest(expectedUserId, expectedToken)) return;
      // An unclean channel leave can decline the subscription before any status
      // request runs. Supporter status remains available over the normal read.
      if (!loaded) loaded = await supporter.fetchStatus(authenticatedUserId);
      if (!isCurrentSessionRequest(expectedUserId, expectedToken)) return;
      if (loaded) supporterLoadedForUserId = authenticatedUserId;
    } catch (error) {
      logger.error('[useAppInitialization] Failed to load supporter status:', error);
    }
  };
  const isCurrentActivityRequest = (userId: string, token: number) =>
    !disposed && getAuthenticatedUserId() === userId && authChangeToken === token;
  const isActivityThrottled = (userId: string, token: number) =>
    Date.now() - (activityRecordedAt.get(userId) ?? -Infinity) < 86_400_000 ||
    activityRequests.get(userId) === token;
  const markRecordedActivity = (
    response: AccountActivityResponse,
    userId: string,
    token: number
  ) => {
    if (response.recorded && isCurrentActivityRequest(userId, token)) {
      activityRecordedAt.set(userId, Date.now());
    }
  };
  const sendAccountActivity = async (userId: string, authToken: number) => {
    const { data } = await $supabase.client.auth.getSession();
    if (!isCurrentActivityRequest(userId, authToken)) return;
    const token = data.session?.access_token;
    if (!token) return;
    const response = await $fetch<AccountActivityResponse>('/api/account/activity', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    markRecordedActivity(response, userId, authToken);
  };
  const finishActivityRequest = (userId: string, token: number) => {
    if (activityRequests.get(userId) === token) activityRequests.delete(userId);
  };
  const tryAccountActivity = async (userId: string, token: number) => {
    activityRequests.set(userId, token);
    try {
      await sendAccountActivity(userId, token);
    } catch (error) {
      logger.warn('[useAppInitialization] Failed to record account activity:', { userId, error });
    } finally {
      finishActivityRequest(userId, token);
    }
  };
  const canRecordActivity = (userId: string, token: number) =>
    isCurrentActivityRequest(userId, token) && !isActivityThrottled(userId, token);
  const recordAccountActivityIfNeeded = async (expectedUserId?: string, expectedToken?: number) => {
    const userId = getAuthenticatedUserId();
    if (!userId) return;
    if (isStaleInitialization(expectedUserId, expectedToken)) return;
    const token = authChangeToken;
    if (!canRecordActivity(userId, token)) return;
    await tryAccountActivity(userId, token);
  };
  const reconcileGuestProgress = () => {
    const ledger = metadataStore.taskIdAliases;
    if (ledger && !$supabase.user.loggedIn) void useTarkovStore().reconcileGuestTaskAliases(ledger);
  };
  const recordForegroundActivity = () => {
    if (document.visibilityState !== 'visible') return;
    const userId = getAuthenticatedUserId();
    if (userId) void recordAccountActivityIfNeeded(userId, authChangeToken);
    else reconcileGuestProgress();
  };
  if (import.meta.client) document.addEventListener('visibilitychange', recordForegroundActivity);
  onScopeDispose(() => {
    disposed = true;
    if (import.meta.client)
      document.removeEventListener('visibilitychange', recordForegroundActivity);
  });
  /** A sync started for the current session clears the failure state of earlier attempts. */
  const finishSyncStart = (isCurrent: () => boolean) => {
    // The replacement session owns syncStarted; stale completions must not clear it.
    if (!isCurrent()) return;
    activityLogStore.migrateLegacyManualEntries();
    payloadFailureReported = false;
    cancelSyncRetry();
    cancelProgressRecovery();
    syncRetryAttempts = 0;
    return true;
  };
  const failSyncStart = (error: unknown, expectedUserId?: string, expectedToken?: number) => {
    // Cancel silently rather than reporting failure or resetting a newer session.
    if (isStaleInitialization(expectedUserId, expectedToken)) return;
    syncStarted = false;
    logger.error('[useAppInitialization] Error initializing Supabase sync:', error);
    handleSyncFailure(error, expectedUserId, expectedToken);
  };
  const startSyncIfNeeded = async (expectedUserId?: string, expectedToken?: number) => {
    const authenticatedUserId = userForPendingStep(syncStarted, expectedUserId, expectedToken);
    if (!authenticatedUserId) return;
    syncStarted = true;
    const isCurrent = () => !isStaleInitialization(expectedUserId, expectedToken);
    try {
      await initializeProgressAuthority(authenticatedUserId, false, isCurrent);
      if (!isCurrent()) return;
      await initializeTarkovSync();
      return finishSyncStart(isCurrent);
    } catch (error) {
      failSyncStart(error, expectedUserId, expectedToken);
    }
  };
  /** A migration that finished for a superseded session must not block the next one. */
  const markMigrationAttempted = (expectedUserId?: string, expectedToken?: number) => {
    if (isCurrentSessionRequest(expectedUserId, expectedToken)) migrationAttempted = true;
  };
  const runMigrationIfNeeded = async (expectedUserId?: string, expectedToken?: number) => {
    if (!userForPendingStep(migrationAttempted, expectedUserId, expectedToken)) return;
    try {
      await useTarkovStore().migrateDataIfNeeded?.();
      markMigrationAttempted(expectedUserId, expectedToken);
    } catch (error) {
      migrationAttempted = false;
      logger.error('[useAppInitialization] Error running data migration:', error);
      showLoadFailed();
    }
  };
  // React to authentication changes so login-after-load users get sync/migration too.
  // The transition branches are named helpers: fallow's new-only gate attributes
  // complexity findings of anonymous arrows by position, and each helper also
  // stays below the CRAP threshold for uncovered code.
  const resetForPreviousUser = (loggedIn: boolean, prevUserId: string) => {
    return resetTarkovState(loggedIn ? 'user unavailable' : 'logout', prevUserId);
  };
  const resetForAuthLoss = (
    loggedIn: boolean,
    prevLoggedIn: boolean,
    prevUserId: string | null
  ) => {
    if (!prevLoggedIn) {
      resetInitializationState(loggedIn);
      return;
    }
    const pendingReset = prevUserId
      ? resetForPreviousUser(loggedIn, prevUserId)
      : !loggedIn
        ? resetTarkovState('logout')
        : undefined;
    resetInitializationState(loggedIn);
    return pendingReset;
  };
  const didSwitchUser = (previousUserId: string | null, currentUserId: string): boolean =>
    Boolean(previousUserId) && previousUserId !== currentUserId;
  const resolvePreviousAuthState = (previous?: readonly [boolean, string | null]) =>
    previous ?? ([false, null] as const);
  async function handleUnavailableAuthUser(
    loggedIn: boolean,
    prevLoggedIn: boolean,
    prevUserId: string | null,
    token: number
  ) {
    const reset = await resetForAuthLoss(loggedIn, prevLoggedIn, prevUserId);
    if (token === authChangeToken && reset !== false && !loggedIn) {
      progressReady.value = true;
      void eftLogLiveSyncStore.rehydrateForSession();
    }
  }
  async function prepareAuthenticatedProgress(
    prevUserId: string | null,
    userId: string,
    token: number
  ) {
    if (didSwitchUser(prevUserId, userId)) {
      resetInitializationState(true);
      if (!(await resetTarkovState('user switched', prevUserId))) {
        if (token === authChangeToken) showLoadFailed();
        return false;
      }
    } else if (hasPendingProgressHandoff()) {
      await settlePendingProgressHandoffs();
    }
    return token === authChangeToken;
  }
  watch(
    () => [$supabase.user.loggedIn, $supabase.user.id] as const,
    async ([loggedIn, userId], previous) => {
      progressReady.value = false;
      const token = ++authChangeToken;
      eftLogLiveSyncStore.suspendForSessionChange();
      const [prevLoggedIn, prevUserId] = resolvePreviousAuthState(previous);
      if (!userId || !loggedIn) {
        await handleUnavailableAuthUser(loggedIn, prevLoggedIn, prevUserId, token);
        return;
      }
      if (!(await prepareAuthenticatedProgress(prevUserId, userId, token))) return;
      await runAuthenticatedInitialization(userId, token);
    },
    { immediate: true }
  );
  watch(
    () =>
      [
        metadataStore.taskIdAliases,
        $supabase.user.loggedIn,
        progressSaveStatus.local,
        progressSaveStatus.localSavedAt,
      ] as const,
    reconcileGuestProgress,
    { immediate: true, flush: 'post' }
  );
  watch(
    () => preferencesStore.localeOverride,
    async (localeOverride) => {
      await applyLocaleOverride(localeOverride);
    },
    { immediate: true }
  );
  return progressReady;
}
