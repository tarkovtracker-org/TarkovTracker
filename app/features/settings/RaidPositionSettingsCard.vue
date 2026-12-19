<template>
  <GenericCard
    v-if="session?.supported.value"
    icon="mdi-crosshairs-gps"
    icon-color="info"
    highlight-color="info"
    :fill-height="false"
    :title="$t('maps.raid_position.title')"
    title-classes="text-lg font-semibold"
  >
    <template #content>
      <div class="space-y-3 px-4 py-4" data-testid="raid-position-settings">
        <p class="text-surface-500 text-sm">
          {{ $t('settings.raid_position.description') }}
        </p>
        <AppBarRaidPositionSection :session="session" embedded />
        <div class="border-surface-800 border-t" />
        <AppBarMapAutoSwitchSection :session="session" :logs-status="liveSync.status" />
        <RaidScreenshotCleanupSettings :session="session" />
        <p class="text-surface-400 text-xs">
          <span>{{ $t('settings.raid_position.default_path_label') }}</span>
          <code class="text-surface-200 ml-1 font-mono break-all">
            {{ DEFAULT_SCREENSHOTS_PATH }}
          </code>
        </p>
      </div>
    </template>
  </GenericCard>
</template>
<script setup lang="ts">
  import GenericCard from '@/components/ui/GenericCard.vue';
  import AppBarMapAutoSwitchSection from '@/features/maps/AppBarMapAutoSwitchSection.vue';
  import AppBarRaidPositionSection from '@/features/maps/AppBarRaidPositionSection.vue';
  import { useOptionalAppRaidPosition } from '@/features/maps/composables/useAppRaidPosition';
  import RaidScreenshotCleanupSettings from '@/features/settings/RaidScreenshotCleanupSettings.vue';
  import { useEftLogLiveSyncStore } from '@/stores/useEftLogLiveSyncStore';
  const DEFAULT_SCREENSHOTS_PATH = String.raw`%USERPROFILE%\Documents\Escape from Tarkov\Screenshots`;
  const session = useOptionalAppRaidPosition();
  const liveSync = useEftLogLiveSyncStore();
</script>
