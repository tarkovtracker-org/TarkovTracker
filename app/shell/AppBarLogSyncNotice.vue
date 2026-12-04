<template>
  <div
    v-if="needsPermission"
    class="bg-warning-500/10 border-warning-500/30 space-y-2 rounded-md border p-2.5 text-xs"
  >
    <p class="text-warning-200">
      {{ t('app_bar.log_sync.permission_required_body') }}
    </p>
    <UButton
      size="xs"
      color="warning"
      variant="solid"
      icon="i-mdi-lock-open-outline"
      data-testid="app-bar-log-sync-resume"
      @click="emit('resume')"
    >
      {{ t('app_bar.log_sync.resume_button') }}
    </UButton>
  </div>
  <div
    v-if="reviewAccount"
    class="bg-warning-500/10 border-warning-500/30 space-y-2 rounded-md border p-2.5 text-xs"
  >
    <p class="text-warning-200 font-medium">
      {{ t('app_bar.log_sync.select_account_prompt') }}
    </p>
    <div class="flex flex-wrap gap-1.5">
      <UButton
        v-for="accountId in accountIds"
        :key="accountId"
        size="xs"
        color="neutral"
        variant="soft"
        @click="emit('select', accountId)"
      >
        {{ formatAccountName(accountId) }}
      </UButton>
    </div>
  </div>
  <div
    v-if="reviewMode"
    class="bg-warning-500/10 border-warning-500/30 rounded-md border p-2.5 text-xs"
  >
    <p class="text-warning-200">
      {{ t('app_bar.log_sync.unknown_mode_body') }}
    </p>
  </div>
  <div
    v-if="error"
    role="alert"
    class="bg-error-500/10 border-error-500/30 rounded-md border p-2.5 text-xs"
  >
    <p class="text-error-300">{{ error }}</p>
  </div>
</template>
<script setup lang="ts">
  const { t } = useI18n({ useScope: 'global' });
  defineProps<{
    needsPermission: boolean;
    reviewAccount: boolean;
    reviewMode: boolean;
    error: string | null;
    accountIds: string[];
    formatAccountName: (accountId: string) => string;
  }>();
  const emit = defineEmits<{ resume: []; select: [accountId: string] }>();
</script>
