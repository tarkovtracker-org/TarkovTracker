<template>
  <DataImportFeedback
    :visible="state === 'success'"
    :title="successTitle"
    :description="successDescription"
  />
  <DataImportFeedback
    v-if="state === 'error' && error"
    error
    :title="errorTitle"
    :description="error"
  />
</template>
<script setup lang="ts">
  import DataImportFeedback from '@/features/settings/DataImportFeedback.vue';
  import type { BackupImportState } from '@/composables/useDataBackup';
  import type { EftLogsImportState } from '@/features/settings/useEftLogsImport';
  defineProps<{
    state: BackupImportState | EftLogsImportState;
    successTitle: string;
    successDescription: string;
    errorTitle: string;
    error: string | null;
  }>();
</script>
