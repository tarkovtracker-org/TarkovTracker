<template>
  <div v-if="status === 'active'" class="space-y-1.5">
    <p class="text-warning-400 text-xs" role="status">
      {{ $t('settings.raid_position.cleanup.active') }}
    </p>
    <UButton color="warning" size="xs" variant="soft" @click="session.disableScreenshotCleanup()">
      {{ $t('settings.raid_position.cleanup.disable') }}
    </UButton>
  </div>
  <p v-else-if="status === 'error'" class="text-warning-400 text-xs" role="alert">
    {{ $t('settings.raid_position.cleanup.cleanup_failed') }}
  </p>
</template>
<script setup lang="ts">
  import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
  const { session } = defineProps<{ session: RaidPositionSession }>();
  const status = computed(() => session.screenshotCleanupStatus.value);
</script>
