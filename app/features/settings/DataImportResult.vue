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
  defineProps<{
    state: string;
    successTitle: string;
    successDescription: string;
    errorTitle: string;
    error: string | null;
  }>();
</script>
