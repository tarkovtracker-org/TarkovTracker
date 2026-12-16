<template>
  <div v-if="entries.length" class="space-y-2">
    <p class="text-surface-400 text-sm">
      {{ $t('settings.data_management.recovery_archive_select_entry') }}
    </p>
    <UButton
      v-for="(entry, index) in entries"
      :key="index"
      color="neutral"
      :variant="selected === index ? 'solid' : 'soft'"
      :aria-pressed="selected === index"
      :data-testid="`recovery-archive-entry-${index}`"
      :disabled="disabled"
      @click="emit('review', index)"
    >
      {{
        $t(`settings.data_management.recovery_archive_${entry.kind}`, {
          index: entry.index + 1,
        })
      }}
    </UButton>
  </div>
</template>
<script setup lang="ts">
  import type { RecoveryArchiveEntry } from '@/utils/backup/parsing';
  defineProps<{
    entries: RecoveryArchiveEntry[];
    selected: number | null;
    disabled: boolean;
  }>();
  const emit = defineEmits<{ review: [index: number] }>();
</script>
