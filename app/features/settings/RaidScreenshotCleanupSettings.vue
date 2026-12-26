<template>
  <div
    v-if="session.status.value === 'watching'"
    class="border-surface-800 space-y-2 border-t pt-3"
  >
    <p class="text-surface-100 text-sm font-medium">
      {{ $t('settings.raid_position.cleanup.title') }}
    </p>
    <RaidScreenshotCleanupStatus :session="session" />
    <template v-if="confirming || authorizing">
      <p class="text-warning-400 text-xs">
        {{ $t('settings.raid_position.cleanup.deletion_warning') }}
      </p>
      <div class="flex flex-wrap gap-2">
        <UButton color="neutral" size="xs" variant="ghost" @click="cancel">
          {{ $t('common.cancel') }}
        </UButton>
        <UButton color="error" size="xs" variant="soft" :loading="authorizing" @click="enable">
          {{ $t('settings.raid_position.cleanup.enable') }}
        </UButton>
      </div>
    </template>
    <template v-else-if="status !== 'active'">
      <p class="text-surface-400 text-xs">{{ $t('settings.raid_position.cleanup.off') }}</p>
      <UButton color="neutral" size="xs" variant="soft" @click="confirming = true">
        {{ $t('settings.raid_position.cleanup.setup') }}
      </UButton>
    </template>
  </div>
</template>
<script setup lang="ts">
  import RaidScreenshotCleanupStatus from '@/features/maps/RaidScreenshotCleanupStatus.vue';
  import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
  const { session } = defineProps<{ session: RaidPositionSession }>();
  const status = computed(() => session.screenshotCleanupStatus.value);
  const authorizing = computed(() => status.value === 'authorizing');
  const confirming = ref(false);
  function enable() {
    confirming.value = false;
    void session.enableScreenshotCleanup();
  }
  function cancel() {
    confirming.value = false;
    session.disableScreenshotCleanup();
  }
  watch(
    () => session.status.value,
    () => {
      confirming.value = false;
    }
  );
</script>
