import {
  ACCOUNT_DELETION_FALLBACK_ERROR,
  resolveAccountDeletionFailure,
} from '@/features/settings/accountDeletion';
import {
  recordDeviceDataRemovalOutcome,
  removeAccountDeviceData,
  requestDeviceDataRemoval,
} from '@/stores/tarkov/deviceData';
import { resetTarkovSync } from '@/stores/useTarkov';
import { logger } from '@/utils/logger';
import { refreshSupabaseSession, isSupabaseSessionChangedError } from '@/utils/supabaseAuth';
import type { AuthError, Session } from '@supabase/supabase-js';
/** Owns a settings instance's deletion confirmation, session fencing and device cleanup. */
export function useAccountDeletion() {
  const { $supabase } = useNuxtApp();
  const { t } = useI18n({ useScope: 'global' });
  const toast = useToast();
  const showConfirmationDialog = ref(false);
  const showSuccessDialog = ref(false);
  const confirmationOwner = ref<string | null>(null);
  const deletedAccountOwner = ref<string | null>(null);
  let accountRevision = 0;
  let confirmationRevision = 0;
  let deletedAccountRevision = 0;
  const confirmationText = ref('');
  const confirmationError = ref(false);
  const deleteError = ref('');
  const isDeleting = ref(false);
  const requiresRecentLogin = ref(false);
  const deletionDisabled = computed(() =>
    [!canDelete.value, isDeleting.value, requiresRecentLogin.value].some(Boolean)
  );
  const clearDeletionConfirmation = (): void => {
    showConfirmationDialog.value = false;
    confirmationOwner.value = null;
    confirmationText.value = '';
    confirmationError.value = false;
    deleteError.value = '';
    requiresRecentLogin.value = false;
  };
  watch(
    () => $supabase.user.id,
    () => {
      accountRevision += 1;
      if (!isDeleting.value) clearDeletionConfirmation();
    },
    { flush: 'sync' }
  );
  const ownsDeletionSession = (owner: string | null, revision: number): boolean =>
    Boolean(owner) && $supabase.user.id === owner && accountRevision === revision;
  const assertDeletionSession = (owner: string | null, revision: number): void => {
    if (!ownsDeletionSession(owner, revision))
      throw new Error(t('settings.account_data.session_changed'));
  };
  type RefreshedSession = NonNullable<Awaited<ReturnType<typeof refreshSupabaseSession>>>;
  type AccountDeletionResponse = {
    success?: boolean;
    cleanupScheduled?: boolean;
    message?: string;
  };
  type AccountDeletionResult = { data: AccountDeletionResponse | null; error: unknown };
  const assertRefreshedDeletionOwner = (session: RefreshedSession, owner: string | null): void => {
    if (session.user.id !== owner) throw new Error(t('settings.account_data.session_changed'));
  };
  const canResetDeletedSession = (owner: string, revision: number): boolean =>
    ownsDeletionSession(owner, revision) ||
    ($supabase.user.id === null && accountRevision === revision + 1);
  const cleanupScheduled = ref(false);
  const deviceCleanupFailed = ref(false);
  const sessionEndFailed = ref(false);
  const isRetryingDeviceCleanup = ref(false);
  const isLoggedIn = computed(() => {
    return Boolean($supabase?.user?.loggedIn);
  });
  const confirmationPhrase = computed(() => t('settings.account_data.confirm_phrase_value'));
  const canDelete = computed(() => {
    return (
      confirmationText.value.trim().toUpperCase() === confirmationPhrase.value.trim().toUpperCase()
    );
  });
  const confirmationModalKey = computed(() => confirmationOwner.value ?? 'closed');
  const isSameDeletedSession = computed(() => $supabase.user.id === deletedAccountOwner.value);
  const openDeletionConfirmation = (): void => {
    if (!isLoggedIn.value || !$supabase.user.id) return;
    clearDeletionConfirmation();
    confirmationOwner.value = $supabase.user.id;
    confirmationRevision = accountRevision;
    showConfirmationDialog.value = true;
  };
  /** Forgets the deleted account on this device before the success dialog opens. */
  const completeDeletion = async (
    owner: string,
    revision: number,
    data: AccountDeletionResponse
  ): Promise<void> => {
    deviceCleanupFailed.value = !(await forgetAccountOnDevice(owner));
    deletedAccountOwner.value = owner;
    deletedAccountRevision = revision;
    clearDeletionConfirmation();
    cleanupScheduled.value = Boolean(data.cleanupScheduled);
    if (data.cleanupScheduled) logger.info('Account deleted, cleanup scheduled:', data.message);
    showSuccessDialog.value = true;
  };
  const isCurrentConfirmation = (owner: string | null, revision: number): boolean =>
    owner === confirmationOwner.value && revision === confirmationRevision;
  const isDeletionDialogOwner = (owner: string | null, revision: number): boolean =>
    showConfirmationDialog.value && ownsDeletionSession(owner, revision);
  /** Settles a stale or unconfirmed request; true when this request may start deleting. */
  const acceptDeletionRequest = (owner: string | null, revision: number): owner is string => {
    if (!isCurrentConfirmation(owner, revision)) return false;
    if (!isDeletionDialogOwner(owner, revision)) {
      clearDeletionConfirmation();
      return false;
    }
    if (canDelete.value) return true;
    confirmationError.value = true;
    return false;
  };
  const assertStoredDeletionSession = (
    sessionData: { session: Session | null },
    sessionError: AuthError | null
  ): void => {
    if (sessionError) {
      logger.error('Session error:', sessionError);
      throw new Error(`Session error: ${sessionError.message}`);
    }
    if (!sessionData.session) {
      throw new Error('You must be logged in to delete your account.');
    }
  };
  const refreshDeletionSession = async (): Promise<RefreshedSession> => {
    let refreshedSession: Awaited<ReturnType<typeof refreshSupabaseSession>>;
    try {
      refreshedSession = await refreshSupabaseSession($supabase.client);
    } catch (error) {
      logger.error('Account deletion session refresh failed:', error);
      throw new Error('Your session has expired. Please refresh the page and try again.', {
        cause: error,
      });
    }
    if (!refreshedSession) {
      throw new Error('Unable to verify your session. Please refresh the page and try again.');
    }
    return refreshedSession;
  };
  const isDeletionSuccess = (
    data: AccountDeletionResponse | null
  ): data is AccountDeletionResponse => Boolean(data?.success);
  /** The account was deleted, but this browser switched sessions while the request ran. */
  const deletedAfterSessionChange = (
    data: AccountDeletionResponse | null,
    owner: string,
    revision: number
  ): data is AccountDeletionResponse =>
    isDeletionSuccess(data) && !ownsDeletionSession(owner, revision);
  /** Only a known failure code changes whether a recent sign-in is required. */
  const rejectDeletion = async (error: unknown): Promise<never> => {
    logger.error('Edge function error:', error);
    const failure = await resolveAccountDeletionFailure(error, t);
    if (failure.requiresRecentLogin !== undefined) {
      requiresRecentLogin.value = failure.requiresRecentLogin;
    }
    throw new Error(failure.message);
  };
  const settleDeletionResult = async (
    { data, error }: AccountDeletionResult,
    owner: string,
    revision: number
  ): Promise<void> => {
    if (deletedAfterSessionChange(data, owner, revision)) {
      return completeDeletion(owner, revision, data);
    }
    assertDeletionSession(owner, revision);
    if (error) return rejectDeletion(error);
    if (!isDeletionSuccess(data)) throw new Error('Failed to delete account.');
    return completeDeletion(owner, revision, data);
  };
  /** Each await is followed by a session check before the next request starts. */
  const requestAccountDeletion = async (owner: string, revision: number): Promise<void> => {
    assertDeletionSession(owner, revision);
    const { data: sessionData, error: sessionError } = await $supabase.client.auth.getSession();
    assertDeletionSession(owner, revision);
    assertStoredDeletionSession(sessionData, sessionError);
    const refreshedSession = await refreshDeletionSession();
    assertDeletionSession(owner, revision);
    assertRefreshedDeletionOwner(refreshedSession, owner);
    const result = await $supabase.client.functions.invoke('account-delete', {
      headers: { Authorization: `Bearer ${refreshedSession.access_token}` },
      body: { action: 'delete_account' },
    });
    await settleDeletionResult(result, owner, revision);
  };
  const handleDeletionFailure = (error: unknown, owner: string, revision: number): void => {
    logger.error('Account deletion error:', error);
    if (!ownsDeletionSession(owner, revision)) {
      clearDeletionConfirmation();
      toast.add({ title: t('settings.account_data.session_changed'), color: 'warning' });
      return;
    }
    deleteError.value = (error as Error).message || ACCOUNT_DELETION_FALLBACK_ERROR;
  };
  const deleteAccount = async (openingOwner: string | null, openingRevision: number) => {
    if (!acceptDeletionRequest(openingOwner, openingRevision)) return;
    isDeleting.value = true;
    deleteError.value = '';
    try {
      await requestAccountDeletion(openingOwner, openingRevision);
    } catch (error) {
      handleDeletionFailure(error, openingOwner, openingRevision);
    } finally {
      isDeleting.value = false;
    }
  };
  const deletionAction = computed(() => {
    const openingOwner = confirmationOwner.value;
    const openingRevision = confirmationRevision;
    return () => deleteAccount(openingOwner, openingRevision);
  });
  const resetClientState = () => {
    resetTarkovSync('account deleted');
  };
  /** A deleted account keeps no recovery copy on this device; other accounts keep theirs. */
  const forgetAccountOnDevice = async (userId: string | null): Promise<boolean> => {
    if (!userId) return false;
    let removed = false;
    try {
      removed = await removeAccountDeviceData(userId);
      if (!removed) logger.warn('Some deleted account data could not be removed from this device.');
    } catch (error) {
      logger.error('Failed to remove deleted account data from this device:', error);
    }
    recordDeviceDataRemovalOutcome(userId, removed);
    return removed;
  };
  /** The deleted account has no server session left; clear this browser's copy directly. */
  const endDeletedSession = async (owner: string): Promise<void> => {
    try {
      await $supabase.signOut(owner, 'local');
    } catch (error) {
      if (isSupabaseSessionChangedError(error) || $supabase.user.id !== owner) return;
      logger.warn('Local sign-out of the deleted account failed; clearing this device', error);
      await $supabase.signOutThisDevice(owner);
    }
  };
  const signOutDeletedSession = async (owner: string, revision: number): Promise<void> => {
    if (!ownsDeletionSession(owner, revision)) return;
    requestDeviceDataRemoval(owner);
    await endDeletedSession(owner);
  };
  const resetDeletedSession = (owner: string, revision: number): void => {
    if (canResetDeletedSession(owner, revision)) resetClientState();
  };
  const redirectToHome = async (allowRemainingDeviceData = false) => {
    const deletedUserId = deletedAccountOwner.value;
    if (!deletedUserId) return;
    // A may sign out and sign back in while deletion is in flight. If the deleted account is
    // current at redirect time, fence the sign-out against that current session revision.
    const revision = $supabase.user.id === deletedUserId ? accountRevision : deletedAccountRevision;
    logger.info('Signing out user and redirecting to dashboard...');
    try {
      await signOutDeletedSession(deletedUserId, revision);
      logger.info('Successfully signed out, performing hard reload...');
    } catch (error) {
      logger.error('Failed to sign out and redirect:', error);
    }
    // Never leave while this browser still holds the deleted account's session.
    sessionEndFailed.value = $supabase.user.id === deletedUserId;
    if (sessionEndFailed.value) return;
    deviceCleanupFailed.value = !(await forgetAccountOnDevice(deletedUserId));
    if (deviceCleanupFailed.value && !allowRemainingDeviceData) return;
    resetDeletedSession(deletedUserId, revision);
    showSuccessDialog.value = false;
    window.location.href = '/';
  };
  const retryDeviceCleanup = async () => {
    const deletedUserId = deletedAccountOwner.value;
    if (!deletedUserId) return;
    isRetryingDeviceCleanup.value = true;
    try {
      deviceCleanupFailed.value = !(await forgetAccountOnDevice(deletedUserId));
    } finally {
      isRetryingDeviceCleanup.value = false;
    }
  };
  return {
    isLoggedIn,
    showConfirmationDialog,
    showSuccessDialog,
    confirmationModalKey,
    confirmationText,
    confirmationError,
    deleteError,
    isDeleting,
    deletionDisabled,
    isSameDeletedSession,
    cleanupScheduled,
    deviceCleanupFailed,
    sessionEndFailed,
    isRetryingDeviceCleanup,
    openDeletionConfirmation,
    deletionAction,
    redirectToHome,
    retryDeviceCleanup,
  };
}
