<template>
  <div v-if="hidden > 0" class="border-line-subtle shrink-0 border-t p-1.5">
    <UButton
      data-testid="map-layers-show-all"
      size="xs"
      color="neutral"
      variant="ghost"
      icon="i-mdi-eye-outline"
      block
      @click="emit('show-all')"
    >
      {{ t('maps.layers.show_all') }}
    </UButton>
  </div>
</template>
<script setup lang="ts">
  /** Stays under the scrolling layer list, so hidden layers are always one click from view. */
  defineProps<{ hidden: number }>();
  const emit = defineEmits<{ 'show-all': [] }>();
  const { t } = useI18n({ useScope: 'global' });
</script>
