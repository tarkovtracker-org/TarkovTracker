<template>
  <div
    v-if="importState === 'success'"
    role="status"
    aria-live="polite"
    aria-atomic="true"
    class="space-y-3"
  >
    <UAlert
      icon="i-mdi-check-circle"
      color="success"
      variant="soft"
      :title="$t('settings.tarkov_dev_import.success_title')"
      :description="$t('settings.tarkov_dev_import.success_description')"
    />
    <div class="flex justify-start">
      <UButton
        size="xs"
        color="neutral"
        variant="soft"
        icon="i-mdi-refresh"
        @click="emit('importAnother')"
      >
        {{ $t('settings.tarkov_dev_import.import_another_mode') }}
      </UButton>
    </div>
  </div>
  <TarkovDevStaleAlert
    v-if="isStaleError"
    :age-days="errorMeta?.days ?? 0"
    :profile-url="staleRecoveryUrl"
    :loading="loading"
    :disabled="anyImportActive || !turnstileReady || !turnstileSolved"
    @retry-fresh="emit('retryFresh')"
    @allow-stale="emit('allowStale')"
  />
  <DataImportFeedback
    v-else-if="importState === 'error' && errorMessage"
    error
    :title="$t('common.import_failed')"
    :description="errorMessage"
  />
</template>
<script setup lang="ts">
  import DataImportFeedback from '@/features/settings/DataImportFeedback.vue';
  import TarkovDevStaleAlert from '@/features/settings/TarkovDevStaleAlert.vue';
  import type { ImportState } from '@/features/settings/useTarkovDevImport';
  defineProps<{
    importState: ImportState;
    isStaleError: boolean;
    errorMeta: Record<string, number> | null;
    errorMessage: string;
    staleRecoveryUrl?: string;
    loading: boolean;
    anyImportActive: boolean;
    turnstileReady: boolean;
    turnstileSolved: boolean;
  }>();
  const emit = defineEmits<{ importAnother: []; retryFresh: []; allowStale: [] }>();
</script>
