<template>
  <div class="space-y-1.5" data-testid="app-bar-map-auto-switch">
    <div class="flex items-center gap-1">
      <label :for="selectId" class="text-surface-200 text-xs font-medium">
        {{ t('maps.raid_position.auto_switch') }}
      </label>
      <MapSettingHelp :name="t('maps.raid_position.auto_switch')" :lines="helpLines" />
    </div>
    <USelect
      :id="selectId"
      v-model="autoSwitchMode"
      size="xs"
      :items="autoSwitchItems"
      class="w-full"
    />
    <p v-if="modeDescription" class="text-surface-400 text-xs" data-testid="map-auto-switch-mode">
      {{ modeDescription }}
    </p>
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
  import MapSettingHelp from '@/features/maps/MapSettingHelp.vue';
  import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
  import type { EftLogLiveSyncStatus } from '@/stores/useEftLogLiveSyncStore';
  /**
   * When to open the raid map, shown wherever screenshot position is set up. A warning says what the
   * chosen mode still needs before it can work.
   */
  const props = defineProps<{ session: RaidPositionSession; logsStatus: EftLogLiveSyncStatus }>();
  const { t } = useI18n({ useScope: 'global' });
  const selectId = `map-auto-switch-${useId()}`;
  const autoSwitchMode = computed({
    get: () => props.session.autoSwitchMode.value,
    set: (value) => props.session.setAutoSwitchMode(value),
  });
  const autoSwitchItems = computed(() => [
    { value: 'off', label: t('maps.raid_position.auto_switch_off') },
    { value: 'raid_start', label: t('maps.raid_position.auto_switch_raid_start') },
    { value: 'screenshot', label: t('maps.raid_position.auto_switch_screenshot') },
  ]);
  const helpLines = computed(() => [
    t('maps.raid_position.auto_switch_help_raid_start'),
    t('maps.raid_position.auto_switch_help_screenshot'),
  ]);
  const modeDescription = computed(() => {
    const mode = autoSwitchMode.value;
    return mode === 'off' ? null : t(`maps.raid_position.auto_switch_${mode}_description`);
  });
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
</script>
