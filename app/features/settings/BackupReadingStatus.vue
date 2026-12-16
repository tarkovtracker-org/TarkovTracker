<template>
  <div class="flex items-center gap-3">
    <output data-testid="backup-reading-status" class="text-surface-300 text-sm">
      {{ label }}
    </output>
    <template v-if="parsing">
      <UIcon name="i-mdi-loading" class="h-5 w-5 animate-spin" aria-hidden="true" />
      <UButton variant="soft" color="neutral" @click="emit('cancel')">
        {{ $t('common.cancel') }}
      </UButton>
    </template>
  </div>
</template>
<script setup lang="ts">
  defineProps<{
    label: string;
    parsing: boolean;
  }>();
  const emit = defineEmits<{ cancel: [] }>();
</script>
