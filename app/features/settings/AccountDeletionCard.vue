<script setup lang="ts">
  import { writeToClipboard } from '@/composables/useCopyToClipboard';
  import {
    formatAccountField,
    getCopyAccountIdState,
    getRevealToggle,
    listAuthProviderBadges,
  } from '@/features/settings/accountDeletion';
  import AccountDeletionCompleteModal from '@/features/settings/AccountDeletionCompleteModal.vue';
  import AccountDeletionConfirmModal from '@/features/settings/AccountDeletionConfirmModal.vue';
  import { useAccountDeletion } from '@/features/settings/useAccountDeletion';
  import { logger } from '@/utils/logger';
  defineOptions({
    inheritAttrs: false,
  });
  const { $supabase } = useNuxtApp();
  const { t } = useI18n({ useScope: 'global' });
  const toast = useToast();
  const {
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
  } = useAccountDeletion();
  const accountIdCopied = ref(false);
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
  const providerBadges = computed(() => listAuthProviderBadges($supabase?.user));
  const authMethodLabel = computed(() =>
    providerBadges.value.length > 1
      ? t('settings.account_data.auth_methods_label')
      : t('settings.account_data.auth_method_label')
  );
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
  <AccountDeletionConfirmModal
    :key="confirmationModalKey"
    v-model:open="showConfirmationDialog"
    v-model:confirmation-text="confirmationText"
    v-model:confirmation-error="confirmationError"
    :delete-error="deleteError"
    :is-deleting="isDeleting"
    :deletion-disabled="deletionDisabled"
    :deletion-action="deletionAction"
  />
  <AccountDeletionCompleteModal
    v-model:open="showSuccessDialog"
    :is-same-deleted-session="isSameDeletedSession"
    :cleanup-scheduled="cleanupScheduled"
    :device-cleanup-failed="deviceCleanupFailed"
    :session-end-failed="sessionEndFailed"
    :is-retrying-device-cleanup="isRetryingDeviceCleanup"
    :redirect-to-home="redirectToHome"
    :retry-device-cleanup="retryDeviceCleanup"
  />
</template>
