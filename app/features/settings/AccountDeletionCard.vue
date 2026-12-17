<script setup lang="ts">
  import { writeToClipboard } from '@/composables/useCopyToClipboard';
  import {
    ACCOUNT_DELETION_FALLBACK_ERROR,
    formatAccountField,
    getCopyAccountIdState,
    getRevealToggle,
    listAuthProviderBadges,
    resolveAccountDeletionFailure,
  } from '@/features/settings/accountDeletion';
  import {
    recordDeviceDataRemovalOutcome,
    removeAccountDeviceData,
    requestDeviceDataRemoval,
  } from '@/stores/tarkov/deviceData';
  import { resetTarkovSync } from '@/stores/useTarkov';
  import { logger } from '@/utils/logger';
  import { refreshSupabaseSession } from '@/utils/supabaseAuth';
  import { isSupabaseSessionChangedError } from '@/utils/supabaseAuthFence';
  import type { AuthError, Session } from '@supabase/supabase-js';
  defineOptions({
    inheritAttrs: false,
  });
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
  const accountIdCopied = ref(false);
  const cleanupScheduled = ref(false);
  const deviceCleanupFailed = ref(false);
  const sessionEndFailed = ref(false);
  const isRetryingDeviceCleanup = ref(false);
  const showUsername = ref(false);
  const showEmail = ref(false);
  const showAccountId = ref(false);
  const attrs = useAttrs();
  type CssClassValue = string | string[] | Record<string, boolean> | undefined;
  const rootClass = computed<CssClassValue>(() => attrs.class as CssClassValue);
  const maskedUsername = computed(() =>
    formatAccountField('username', $supabase?.user?.username, showUsername.value)
  );
  const maskedEmail = computed(() =>
    formatAccountField('email', $supabase?.user?.email, showEmail.value)
  );
  const maskedAccountId = computed(() =>
    formatAccountField('accountId', $supabase?.user?.id, showAccountId.value)
  );
  const usernameToggle = computed(() => getRevealToggle('username', showUsername.value));
  const emailToggle = computed(() => getRevealToggle('email', showEmail.value));
  const accountIdToggle = computed(() => getRevealToggle('accountId', showAccountId.value));
  const copyAccountIdState = computed(() => getCopyAccountIdState(accountIdCopied.value));
  const isLoggedIn = computed(() => {
    return Boolean($supabase?.user?.loggedIn);
  });
  const providerBadges = computed(() => listAuthProviderBadges($supabase?.user));
  const authMethodLabel = computed(() =>
    providerBadges.value.length > 1
      ? t('settings.account_data.auth_methods_label')
      : t('settings.account_data.auth_method_label')
  );
  const confirmationPhrase = computed(() => t('settings.account_data.confirm_phrase_value'));
  const canDelete = computed(() => {
    return (
      confirmationText.value.trim().toUpperCase() === confirmationPhrase.value.trim().toUpperCase()
    );
  });
  const confirmationModalKey = computed(() => confirmationOwner.value ?? 'closed');
  const confirmationInputColor = computed(() => (confirmationError.value ? 'error' : 'neutral'));
  const successSrOnlyKey = computed(() =>
    deviceCleanupFailed.value
      ? 'settings.account_data.delete_success_cleanup_failed_sr_only'
      : 'settings.account_data.delete_success_sr_only'
  );
  const successDescriptionKey = () =>
    $supabase.user.id === deletedAccountOwner.value
      ? 'settings.account_data.delete_success_description'
      : 'settings.account_data.other_session_deleted_description';
  const dashboardDisabled = computed(
    () => deviceCleanupFailed.value || isRetryingDeviceCleanup.value
  );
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
  const formatDate = (dateString: string | null | undefined) => {
    if (!dateString) return 'Unknown';
    return new Date(dateString).toLocaleDateString();
  };
  const copyAccountId = async () => {
    if (await writeToClipboard($supabase.user.id || '', { fallback: false })) {
      accountIdCopied.value = true;
      setTimeout(() => {
        accountIdCopied.value = false;
      }, 2000);
    } else {
      logger.error('Failed to copy account ID');
      toast.add({
        title: t('settings.account_data.copy_failed'),
        color: 'error',
      });
    }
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
</script>
<template>
  <div v-if="isLoggedIn" :class="rootClass">
    <GenericCard
      icon="mdi-account-circle"
      icon-color="info"
      highlight-color="info"
      :title="$t('settings.account_data.title')"
      title-classes="text-lg font-semibold"
    >
      <template #content>
        <div class="p-4">
          <div class="border-surface-700 bg-surface-800/50 mb-6 rounded-lg border p-4">
            <div class="mb-3 text-base font-bold">
              {{ $t('settings.account_data.account_info_title') }}
            </div>
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div class="mb-2 flex items-center">
                  <UIcon name="i-mdi-account" class="text-surface-400 mr-2 h-4.5 w-4.5" />
                  <span class="text-sm">
                    <span class="text-surface-400">
                      {{ $t('settings.account_data.username_label') }}:
                    </span>
                    <span class="ml-1 font-mono font-medium">{{ maskedUsername }}</span>
                  </span>
                  <AppTooltip :text="$t(usernameToggle.tooltipKey)">
                    <UButton
                      size="xs"
                      variant="ghost"
                      :icon="usernameToggle.icon"
                      color="neutral"
                      class="ml-1"
                      :aria-label="$t(usernameToggle.ariaLabelKey)"
                      @click="showUsername = !showUsername"
                    />
                  </AppTooltip>
                </div>
                <div class="mb-2 flex items-center">
                  <UIcon name="i-mdi-email" class="text-surface-400 mr-2 h-4.5 w-4.5" />
                  <span class="text-sm">
                    <span class="text-surface-400">
                      {{ $t('settings.account_data.email_label') }}:
                    </span>
                    <span class="ml-1 font-mono font-medium">{{ maskedEmail }}</span>
                  </span>
                  <AppTooltip :text="$t(emailToggle.tooltipKey)">
                    <UButton
                      size="xs"
                      variant="ghost"
                      :icon="emailToggle.icon"
                      color="neutral"
                      class="ml-1"
                      :aria-label="$t(emailToggle.ariaLabelKey)"
                      @click="showEmail = !showEmail"
                    />
                  </AppTooltip>
                </div>
              </div>
              <div>
                <div class="mb-2 flex items-center">
                  <UIcon name="i-mdi-login" class="text-surface-400 mr-2 h-4.5 w-4.5" />
                  <span class="flex flex-wrap items-center gap-1 text-sm">
                    <span class="text-surface-400 mr-1">{{ authMethodLabel }}:</span>
                    <template v-if="providerBadges.length > 0">
                      <UBadge
                        v-for="badge in providerBadges"
                        :key="badge.provider"
                        size="xs"
                        variant="solid"
                        :style="badge.badgeStyle"
                        :class="badge.badgeClass"
                      >
                        <UIcon :name="badge.icon" class="mr-1 h-4 w-4" />
                        {{ badge.label }}
                      </UBadge>
                    </template>
                    <span v-else class="text-surface-500">
                      {{ $t('common.unknown') }}
                    </span>
                  </span>
                </div>
                <div class="flex items-center">
                  <UIcon name="i-mdi-calendar" class="text-surface-400 mr-2 h-4.5 w-4.5" />
                  <span class="text-sm">
                    <span class="text-surface-400">
                      {{ $t('settings.account_data.member_since_label') }}:
                    </span>
                    <span class="ml-1 font-medium">
                      {{ formatDate($supabase.user.createdAt) }}
                    </span>
                  </span>
                </div>
              </div>
            </div>
            <div class="border-surface-700 my-3 border-t"></div>
            <div class="flex items-center">
              <UIcon name="i-mdi-identifier" class="text-surface-400 mr-2 h-4.5 w-4.5" />
              <span class="text-surface-400 mr-2 text-sm">
                {{ $t('settings.account_data.account_id_label') }}:
              </span>
              <code class="bg-surface-700 rounded px-2 py-1 text-xs">{{ maskedAccountId }}</code>
              <AppTooltip :text="$t(accountIdToggle.tooltipKey)">
                <UButton
                  size="xs"
                  variant="ghost"
                  :icon="accountIdToggle.icon"
                  color="neutral"
                  class="ml-1"
                  :aria-label="$t(accountIdToggle.ariaLabelKey)"
                  @click="showAccountId = !showAccountId"
                />
              </AppTooltip>
              <AppTooltip :text="$t(copyAccountIdState.labelKey)">
                <UButton
                  size="xs"
                  variant="ghost"
                  :icon="copyAccountIdState.icon"
                  :color="copyAccountIdState.color"
                  class="ml-1"
                  :aria-label="$t(copyAccountIdState.labelKey)"
                  @click="copyAccountId"
                />
              </AppTooltip>
            </div>
          </div>
          <div class="border-error-500/25 bg-error-950/15 mt-6 space-y-4 rounded-lg border p-4">
            <div class="flex items-start gap-2">
              <UIcon name="i-mdi-account-remove" class="text-error-400 mt-0.5 h-4 w-4 shrink-0" />
              <div class="space-y-0.5">
                <p class="text-error-300 text-sm font-semibold">
                  {{ $t('settings.account_data.account_deletion_title') }}
                </p>
              </div>
            </div>
            <div class="flex justify-center">
              <UButton
                color="error"
                variant="solid"
                size="lg"
                icon="i-mdi-delete-forever"
                :loading="isDeleting"
                :disabled="isDeleting"
                class="px-6 py-3 font-semibold shadow-lg transition-all hover:scale-105 hover:shadow-xl"
                @click="openDeletionConfirmation"
              >
                {{ $t('settings.account.begin_deletion') }}
              </UButton>
            </div>
          </div>
        </div>
      </template>
    </GenericCard>
  </div>
  <UModal
    :key="confirmationModalKey"
    v-model:open="showConfirmationDialog"
    :dismissible="false"
    :close="false"
  >
    <template #title>
      <div class="text-error-500 light:text-error-800 flex items-center text-xl font-medium">
        <UIcon name="i-mdi-alert-circle" class="text-error-500 light:text-error-800 mr-2 h-6 w-6" />
        {{ $t('settings.account_data.confirm_delete_title') }}
      </div>
    </template>
    <template #description>
      <span class="sr-only">
        {{ $t('settings.account_data.confirm_delete_sr_only') }}
      </span>
    </template>
    <template #body>
      <div class="space-y-4">
        <UAlert
          color="error"
          variant="solid"
          :title="$t('settings.account_data.irreversible_title')"
          :description="$t('settings.account_data.irreversible_description')"
        />
        <UAlert
          icon="i-mdi-alert-circle"
          color="error"
          variant="soft"
          :title="$t('settings.account_data.what_deleted_title')"
        >
          <template #description>
            <ul class="ml-4 list-disc text-sm">
              <li>
                {{ $t('settings.account_data.delete_item_progress') }}
              </li>
              <li>
                {{ $t('settings.account_data.delete_item_teams') }}
              </li>
              <li>
                {{ $t('settings.account_data.delete_item_tokens') }}
              </li>
              <li>
                {{ $t('settings.account_data.delete_item_personal') }}
              </li>
            </ul>
            <div class="mt-2 text-sm font-bold">
              {{ $t('settings.account_data.not_affect_tarkov') }}
            </div>
          </template>
        </UAlert>
        <UAlert
          icon="i-mdi-account-group"
          color="warning"
          variant="soft"
          :title="$t('settings.account_data.team_transfer_title')"
        >
          <template #description>
            <div class="text-sm">
              {{ $t('settings.account_data.team_transfer_description') }}
            </div>
          </template>
        </UAlert>
        <div>
          <div class="mb-2 text-base font-medium">
            {{ $t('settings.account_data.security_confirmation_title') }}
          </div>
          <div class="text-surface-400 mb-3 text-sm">
            {{ $t('settings.account_data.security_confirmation_description') }}
          </div>
        </div>
        <div>
          <div class="mb-2 text-base font-medium">
            {{
              $t('settings.account_data.confirm_phrase_label', {
                phrase: $t('settings.account_data.confirm_phrase_value'),
              })
            }}
          </div>
          <UInput
            v-model="confirmationText"
            :placeholder="$t('settings.account_data.confirm_phrase_value')"
            :color="confirmationInputColor"
            @input="confirmationError = false"
          />
          <div v-if="confirmationError" class="text-error-500 light:text-error-800 mt-1 text-xs">
            {{
              $t('settings.account_data.confirm_phrase_error', {
                phrase: $t('settings.account_data.confirm_phrase_value'),
              })
            }}
          </div>
        </div>
        <UAlert v-if="deleteError" color="error" variant="soft" :title="deleteError" />
        <UButton to="/login?redirect=%2Fsettings%23account" color="primary" :disabled="isDeleting">
          {{ $t('settings.account_data.sign_in_again') }}
        </UButton>
      </div>
    </template>
    <template #footer="{ close }">
      <div class="flex justify-end">
        <UButton variant="ghost" color="neutral" :disabled="isDeleting" @click="close">
          {{ $t('common.cancel') }}
        </UButton>
        <UButton
          color="error"
          variant="solid"
          :loading="isDeleting"
          :disabled="deletionDisabled"
          class="ml-3"
          @click="deletionAction"
        >
          {{ $t('settings.account_data.delete_forever') }}
        </UButton>
      </div>
    </template>
  </UModal>
  <UModal v-model:open="showSuccessDialog" :dismissible="false" :close="false">
    <template #title>
      <div class="text-success-500 light:text-success-800 flex items-center text-xl font-medium">
        <UIcon
          name="i-mdi-check-circle"
          class="text-success-500 light:text-success-800 mr-2 h-6 w-6"
        />
        {{ $t('settings.account_data.delete_success_title') }}
      </div>
    </template>
    <template #description>
      <span class="sr-only">
        {{ $t(successSrOnlyKey) }}
      </span>
    </template>
    <template #body>
      <div class="space-y-3">
        <div class="text-base">
          {{ $t(successDescriptionKey()) }}
        </div>
        <div v-if="cleanupScheduled" class="text-surface-400 text-sm">
          <UIcon name="i-mdi-information" class="mr-1 inline h-4 w-4" />
          {{ $t('settings.account_data.cleanup_pending') }}
        </div>
        <div v-if="deviceCleanupFailed" class="text-error-400 text-sm" role="alert">
          {{ $t('settings.account_data.device_cleanup_failed') }}
        </div>
        <div v-if="sessionEndFailed" class="text-error-400 text-sm" role="alert">
          {{ $t('settings.account_data.session_end_failed') }}
        </div>
        <div v-if="!deviceCleanupFailed" class="text-surface-400 text-sm">
          {{ $t('settings.account_data.redirect_message') }}
        </div>
      </div>
    </template>
    <template #footer>
      <div class="flex justify-end">
        <UButton
          v-if="deviceCleanupFailed"
          color="neutral"
          variant="outline"
          :loading="isRetryingDeviceCleanup"
          :disabled="isRetryingDeviceCleanup"
          @click="retryDeviceCleanup"
        >
          {{ $t('settings.account_data.retry_device_cleanup') }}
        </UButton>
        <UButton
          v-if="deviceCleanupFailed"
          color="warning"
          variant="solid"
          :disabled="isRetryingDeviceCleanup"
          @click="redirectToHome(true)"
        >
          {{ $t('settings.account_data.continue_with_device_data_remaining') }}
        </UButton>
        <UButton
          color="primary"
          variant="solid"
          :disabled="dashboardDisabled"
          @click="redirectToHome()"
        >
          {{ $t('settings.account_data.go_to_dashboard') }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>
