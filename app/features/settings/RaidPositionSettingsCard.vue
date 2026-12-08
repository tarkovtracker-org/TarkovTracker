<template>
  <GenericCard
    v-if="!restoreOnly && session?.supported.value"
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
        <AppBarRaidPositionSection :session="session" />
        <div class="border-surface-800 border-t" />
        <AppBarMapAutoSwitchSection
          :session="session"
          :logs-watching="liveSync.status === 'watching'"
          :raid-watching="session.watcherStatus.value === 'watching'"
        />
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
  import AppBarMapAutoSwitchSection from '@/shell/AppBarMapAutoSwitchSection.vue';
  import AppBarRaidPositionSection from '@/shell/AppBarRaidPositionSection.vue';
  import { useOptionalAppRaidPosition } from '@/shell/useAppRaidPosition';
  import { useEftLogLiveSyncStore } from '@/stores/useEftLogLiveSyncStore';
  const { restoreOnly = false } = defineProps<{ restoreOnly?: boolean }>();
  const DEFAULT_SCREENSHOTS_PATH = String.raw`%USERPROFILE%\Documents\Escape from Tarkov\Screenshots`;
  const session = useOptionalAppRaidPosition();
  const liveSync = useEftLogLiveSyncStore();
</script>
