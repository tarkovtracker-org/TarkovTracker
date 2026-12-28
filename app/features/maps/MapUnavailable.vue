<template>
  <div class="bg-surface-900 flex w-full flex-col items-center justify-center rounded">
    <UIcon name="i-mdi-map-marker-off" class="text-surface-500 mb-4 h-16 w-16" />
    <h3 class="text-surface-300 mb-2 text-lg font-semibold">
      {{ t('maps.not_available_title') }}
    </h3>
    <p class="text-surface-500 max-w-md text-center text-sm">
      {{ t('maps.not_available_description', { mapName }) }}
    </p>
  </div>
</template>
<script setup lang="ts">
  /** Shown in place of a map that has no artwork. */
  defineProps<{ mapName: string }>();
  const { t } = useI18n({ useScope: 'global' });
</script>
