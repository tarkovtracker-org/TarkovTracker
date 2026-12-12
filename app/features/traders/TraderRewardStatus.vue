<template>
  <div role="status" class="text-surface-300 flex flex-wrap items-center gap-2 text-sm">
    <template v-if="metadata.tasksRewardsError">
      {{ $t('page.traders.rewards_error') }}
      <button
        type="button"
        class="text-primary-400 light:text-primary-800 min-h-10 cursor-pointer font-semibold hover:underline"
        @click="metadata.fetchTaskRewardsData()"
      >
        {{ $t('common.retry') }}
      </button>
    </template>
    <template v-else>{{ $t('page.traders.rewards_loading') }}</template>
  </div>
</template>
<script setup lang="ts">
  import { useMetadataStore } from '@/stores/useMetadata';
  const metadata = useMetadataStore();
</script>
