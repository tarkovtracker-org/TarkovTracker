<script setup lang="ts">
  const props = defineProps<{
    isSameDeletedSession: boolean;
    cleanupScheduled: boolean;
    deviceCleanupFailed: boolean;
    sessionEndFailed: boolean;
    isRetryingDeviceCleanup: boolean;
    redirectToHome: (allowRemainingDeviceData?: boolean) => Promise<void>;
    retryDeviceCleanup: () => Promise<void>;
  }>();
  const open = defineModel<boolean>('open', { required: true });
  const successSrOnlyKey = computed(() =>
    props.deviceCleanupFailed
      ? 'settings.account_data.delete_success_cleanup_failed_sr_only'
      : 'settings.account_data.delete_success_sr_only'
  );
  const successDescriptionKey = computed(() =>
    props.isSameDeletedSession
      ? 'settings.account_data.delete_success_description'
      : 'settings.account_data.other_session_deleted_description'
  );
  const dashboardDisabled = computed(
    () => props.deviceCleanupFailed || props.isRetryingDeviceCleanup
  );
</script>
<template>
  <UModal v-model:open="open" :dismissible="false" :close="false">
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
          {{ $t(successDescriptionKey) }}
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
