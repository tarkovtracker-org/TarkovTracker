<template>
  <div class="space-y-2">
    <output class="block">
      <span v-if="parsing" class="text-sm">
        {{ $t('settings.log_import.reading_logs') }}
      </span>
    </output>
    <template v-if="parsing">
      <progress
        :value="progress.bytesRead"
        :max="progress.totalBytes || 1"
        :aria-label="$t('settings.log_import.reading_logs')"
        class="w-full"
      />
      <UButton color="neutral" variant="soft" @click="emit('cancel')">
        {{ $t('common.cancel') }}
      </UButton>
    </template>
  </div>
</template>
<script setup lang="ts">
  import type { EftLogReadProgress } from '@/utils/eft-logs/sources';
  defineProps<{
    parsing: boolean;
    progress: EftLogReadProgress;
  }>();
  const emit = defineEmits<{ cancel: [] }>();
</script>
