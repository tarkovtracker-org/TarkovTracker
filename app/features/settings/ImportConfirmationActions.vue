<template>
  <div class="flex gap-2">
    <UButton
      variant="soft"
      color="neutral"
      class="flex-1"
      :disabled="loading"
      @click="emit('cancel')"
    >
      {{ $t('common.cancel') }}
    </UButton>
    <UButton
      icon="i-mdi-check"
      color="primary"
      variant="solid"
      class="flex-1"
      :loading="loading"
      :disabled="disabled"
      :aria-describedby="describedBy"
      @click="emit('confirm')"
    >
      {{ $t(retry ? 'setup.retry_save' : 'common.confirm_import') }}
    </UButton>
  </div>
</template>
<script setup lang="ts">
  defineProps<{ loading?: boolean; disabled?: boolean; describedBy?: string; retry?: boolean }>();
  const emit = defineEmits<{ cancel: []; confirm: [] }>();
</script>
