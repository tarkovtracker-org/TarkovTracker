<template>
  <div
    :role="error ? 'alert' : 'status'"
    :aria-live="error ? 'assertive' : 'polite'"
    aria-atomic="true"
  >
    <UAlert
      :icon="error ? 'i-mdi-alert-circle' : 'i-mdi-check-circle'"
      :color="error ? 'error' : 'success'"
      variant="soft"
      :title="title"
      :description="description"
    />
  </div>
</template>
<script setup lang="ts">
  defineProps<{ error?: boolean; title: string; description: string }>();
</script>
