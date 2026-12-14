<template>
  <div
    :class="{ 'sr-only': !visible }"
    :role="error ? 'alert' : 'status'"
    :aria-live="error ? 'assertive' : 'polite'"
    aria-atomic="true"
  >
    <UAlert
      v-if="visible"
      :icon="error ? 'i-mdi-alert-circle' : 'i-mdi-check-circle'"
      :color="error ? 'error' : 'success'"
      variant="soft"
      :title="title"
      :description="description"
    />
  </div>
</template>
<script setup lang="ts">
  withDefaults(
    defineProps<{ error?: boolean; title: string; description: string; visible?: boolean }>(),
    { visible: true }
  );
</script>
