<template>
  <div class="space-y-2" data-testid="app-bar-map-auto-switch">
    <UFormField :label="t('maps.raid_position.auto_switch')" :help="help" size="xs">
      <USelect v-model="autoSwitchMode" :items="autoSwitchItems" class="w-full" />
    </UFormField>
    <div
      v-if="hint"
      role="status"
      class="bg-warning-500/10 border-warning-500/30 rounded-md border p-2.5 text-xs"
      data-testid="app-bar-map-auto-switch-hint"
    >
      <p class="text-warning-200">{{ t(`app_bar.log_sync.auto_switch.${hint}`) }}</p>
    </div>
  </div>
</template>
<script setup lang="ts">
  import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
  import type { EftLogLiveSyncStatus } from '@/stores/useEftLogLiveSyncStore';
  const props = defineProps<{
    session: RaidPositionSession;
    logsStatus: EftLogLiveSyncStatus;
    compact?: boolean;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const autoSwitchMode = computed({
    get: () => props.session.autoSwitchMode.value,
    set: (value) => props.session.setAutoSwitchMode(value),
  });
  const autoSwitchItems = computed(() => [
    { value: 'off', label: t('maps.raid_position.auto_switch_off') },
    { value: 'raid_start', label: t('maps.raid_position.auto_switch_raid_start') },
    { value: 'screenshot', label: t('maps.raid_position.auto_switch_screenshot') },
  ]);
  const HINTS = [null, 'needs_screenshots', 'needs_logs', 'needs_both'] as const;
  const needsLogs = computed(
    () => autoSwitchMode.value !== 'off' && props.logsStatus !== 'watching'
  );
  const screenshotsAvailable = computed(() =>
    ['watching', 'connecting'].includes(props.session.watcherStatus.value)
  );
  const needsScreenshots = computed(
    () => autoSwitchMode.value === 'screenshot' && !screenshotsAvailable.value
  );
  const hint = computed(() => HINTS[Number(needsLogs.value) * 2 + Number(needsScreenshots.value)]);
  const help = computed(() => {
    if (!props.compact) return t('maps.raid_position.auto_switch_help');
    if (hint.value || autoSwitchMode.value === 'off') return undefined;
    return t('app_bar.log_sync.auto_switch.help');
  });
</script>
